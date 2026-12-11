"""
In-process Java runner for hosts where Docker containers cannot be started
(for example a single Render web service). Selected with RUNNER_MODE=local.

It returns exactly the same structure as the Docker runner service (see /runner),
so the judge does not care which one is in use.

Isolation here is weaker than the Docker sandbox. What it does provide:
  * student programs run as a separate, unprivileged OS user (when the app runs as
    root inside its container) that cannot read the application's files or its
    environment (database URL, secret key);
  * a scrubbed environment and a private temporary working directory, removed afterwards;
  * CPU-time, wall-clock, heap, output-size, file-size and process-count limits;
  * one execution at a time by default, so a small host is not overwhelmed.
What it does NOT provide: network isolation or a read-only filesystem.
"""
import collections
import logging
import os
import re
import select
import shlex
import shutil
import signal
import struct
import subprocess
import tempfile
import threading
import time

log = logging.getLogger('javaarena.runner')

SANDBOX_UID = int(os.environ.get('SANDBOX_UID', '10001'))
MAX_HEAP_MB = int(os.environ.get('LOCAL_RUNNER_MAX_HEAP_MB', '128'))
COMPILE_TIMEOUT = int(os.environ.get('LOCAL_RUNNER_COMPILE_TIMEOUT_S', '60'))
OUTPUT_LIMIT = 64 * 1024
STDERR_LIMIT = 8 * 1024
# Speed: an always-running compiler and Java startup data prepared in advance (see java/build.sh).
JAVA_SUPPORT_DIR = os.environ.get('JAVAARENA_JAVA_DIR', '/opt/javaarena')
COMPILER_DIR = os.path.join(JAVA_SUPPORT_DIR, 'compiler')
COMPILER_ON = os.environ.get('LOCAL_RUNNER_COMPILE_SERVER', '1') == '1'
COMPILER_HEAP_MB = int(os.environ.get('LOCAL_RUNNER_COMPILER_HEAP_MB', '64'))
COMPILER_UID = int(os.environ.get('COMPILER_UID', '10002'))
STARTUP_ARCHIVE = os.path.join(JAVA_SUPPORT_DIR, 'startup.jsa')
STARTUP_ON = os.environ.get('LOCAL_RUNNER_STARTUP_ARCHIVE', '1') == '1'
CLASS_NAME = re.compile(r'^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$')
CLEAN_ENV = {'PATH': os.environ.get('PATH', '/usr/bin:/bin'), 'LANG': 'C.UTF-8', 'HOME': '/tmp',
             'JAVA_HOME': os.environ.get('JAVA_HOME', '')}

# ---- Queue ---------------------------------------------------------------------------------
# Programs run a few at a time (LOCAL_RUNNER_CONCURRENCY); the rest wait in arrival order.
# The queue is bounded so that waiting programs can never tie up the whole web server.
CONCURRENCY = max(1, int(os.environ.get('LOCAL_RUNNER_CONCURRENCY', '1')))
MAX_QUEUE = int(os.environ.get('LOCAL_RUNNER_MAX_QUEUE', '20'))          # waiting interactive runs before "busy"
QUEUE_WAIT = int(os.environ.get('LOCAL_RUNNER_QUEUE_WAIT_S', '70'))      # below typical proxy timeouts (~100 s)
BUSY = 'Many students are running code right now. Please wait a few seconds and press Run again.'

_slots = threading.BoundedSemaphore(CONCURRENCY)
_state = threading.Lock()
_waiting = []            # tickets in arrival order
_running = 0
_recent = collections.deque(maxlen=15)      # seconds taken by recent executions


def queue_status(ticket=None):
    """How busy the runner is, and where a given ticket stands (0 = it is running or next)."""
    with _state:
        ahead = None
        if ticket is not None and ticket in _waiting:
            ahead = _waiting.index(ticket) + max(0, _running - CONCURRENCY + 1)
        average = round(sum(_recent) / len(_recent), 1) if _recent else None
        return {'waiting': len(_waiting), 'running': _running, 'concurrency': CONCURRENCY,
                'ahead': ahead, 'average_seconds': average,
                'estimated_wait_seconds': (round((ahead + 1) * average / CONCURRENCY) if ahead is not None and average else None)}


def available():
    return os.name == 'posix' and shutil.which('javac') is not None and shutil.which('java') is not None


def layout(source):
    """(file name, fully-qualified main class) for a Java source file."""
    stripped = re.sub(r'//[^\n]*|/\*.*?\*/|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])\'', ' ', source, flags=re.S)
    public = re.search(r'\bpublic\s+(?:final\s+|abstract\s+)*(?:class|interface|enum|record)\s+([A-Za-z_]\w*)', stripped)
    main_at = re.search(r'\bstatic\s+(?:public\s+)?void\s+main\s*\(', stripped)
    # The class that holds main is the one whose braces enclose it - not simply the last class
    # written above it (a small helper class above main must not be mistaken for the program).
    enclosing, pending = [], None
    if main_at:
        for m in re.finditer(r'\b(?:class|interface|enum|record)\s+([A-Za-z_]\w*)|[{}]', stripped[:main_at.start()]):
            if m.group(1):
                pending = m.group(1)
            elif m.group() == '{':
                enclosing.append(pending)
                pending = None
            elif enclosing:
                enclosing.pop()
    enclosing = [name for name in enclosing if name]
    main_class = '$'.join(enclosing) or (public.group(1) if public else 'Main')
    file_class = public.group(1) if public else (enclosing[0] if enclosing else main_class)
    package = re.search(r'^\s*package\s+([A-Za-z_][\w.]*)\s*;', stripped, flags=re.M)
    return f'{file_class}.java', (f'{package.group(1)}.{main_class}' if package else main_class)


def _as_sandbox_user():
    """Drop to the unprivileged user when we are able to (app running as root in its container)."""
    if hasattr(os, 'geteuid') and os.geteuid() == 0:
        return {'user': SANDBOX_UID, 'group': SANDBOX_UID, 'extra_groups': []}
    return {}


def _run(script, cwd, stdin=b'', wall=30):
    """Run a shell script in its own process group; kill the whole group on timeout."""
    proc = subprocess.Popen(['bash', '-c', script], cwd=cwd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                            stderr=subprocess.DEVNULL, env=CLEAN_ENV, start_new_session=True, **_as_sandbox_user())
    try:
        proc.communicate(stdin, timeout=wall)
        return proc.returncode, False
    except subprocess.TimeoutExpired:
        return 137, True
    finally:
        # Kill whatever this run left behind (background threads, child processes). Only this run's
        # own process group is touched, so programs of other students running alongside are safe.
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
        proc.wait()


def _read(path, limit):
    try:
        with open(path, 'rb') as f:
            return f.read(limit).decode('utf-8', 'replace')
    except OSError:
        return ''


class _CompileServer:
    """
    Client for the always-running compiler (java/CompileServer.java). Starting the Java compiler
    is far more expensive than compiling a student program, so one compiler is kept running and
    every program is handed to it. It runs as its own unprivileged user, never touches the disk
    and never executes student code. Any trouble (crash, timeout, not installed) makes compile()
    return None, and the caller falls back to starting the compiler the ordinary way.
    """

    def __init__(self):
        self._lock = threading.Lock()
        self._proc = None

    def enabled(self):
        return COMPILER_ON and os.path.isfile(os.path.join(COMPILER_DIR, 'CompileServer.class'))

    def _start(self):
        user = {'user': COMPILER_UID, 'group': COMPILER_UID, 'extra_groups': []} if _as_sandbox_user() else {}
        self._proc = subprocess.Popen(
            ['java', f'-Xmx{COMPILER_HEAP_MB}m', '-XX:+UseSerialGC', '-XX:TieredStopAtLevel=1', '-XX:MaxMetaspaceSize=96m',
             '-XX:-UsePerfData', '-XX:+ExitOnOutOfMemoryError', '-Xshare:auto', '-cp', COMPILER_DIR, 'CompileServer'],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0, env=CLEAN_ENV, cwd='/',
            start_new_session=True, **user)

    def _stop(self):
        proc, self._proc = self._proc, None
        if proc is None:
            return
        try:
            proc.kill()
        except OSError:
            pass
        for stream in (proc.stdin, proc.stdout):
            try:
                stream.close()
            except OSError:
                pass
        proc.wait()

    def _read(self, count, deadline):
        fd, chunks = self._proc.stdout.fileno(), []
        while count:
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not select.select([fd], [], [], remaining)[0]:
                raise TimeoutError('compiler did not answer in time')
            chunk = os.read(fd, min(count, 1 << 16))
            if not chunk:
                raise EOFError('compiler exited')
            chunks.append(chunk)
            count -= len(chunk)
        return b''.join(chunks)

    def _read_block(self, deadline, limit):
        (size,) = struct.unpack('>i', self._read(4, deadline))
        if not 0 <= size <= limit:
            raise ValueError('unexpected reply from the compiler')
        return self._read(size, deadline)

    def compile(self, filename, source, timeout=None):
        """(ok, compiler messages, {class name: bytes}) - or None when the caller should compile the ordinary way."""
        if not self.enabled():
            return None
        deadline = time.monotonic() + (timeout or COMPILE_TIMEOUT)
        with self._lock:
            try:
                if self._proc is None or self._proc.poll() is not None:
                    self._stop()
                    self._start()
                name, code = filename.encode(), source.encode()
                self._proc.stdin.write(struct.pack('>i', len(name)) + name + struct.pack('>i', len(code)) + code)
                ok = self._read(1, deadline) == b'\x01'
                messages = self._read_block(deadline, 1 << 20).decode('utf-8', 'replace')
                (count,) = struct.unpack('>i', self._read(4, deadline))
                if not 0 <= count <= 2000:
                    raise ValueError('unexpected reply from the compiler')
                classes = {}
                for _ in range(count):
                    class_name = self._read_block(deadline, 1024).decode()
                    if not CLASS_NAME.match(class_name):
                        raise ValueError('unexpected class name from the compiler')
                    classes[class_name] = self._read_block(deadline, 8 << 20)
                return ok, messages, classes
            except (OSError, EOFError, ValueError, struct.error, UnicodeError) as exc:      # TimeoutError is an OSError
                log.warning('Always-running compiler unavailable (%s: %s); compiling the ordinary way.', type(exc).__name__, exc)
                self._stop()
                return None


_compiler = _CompileServer()

WARM_UP_SOURCE = '''import java.util.*;
public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        List<Integer> list = new ArrayList<>();
        for (int i = 0; i < n; i++) list.add(i * 2);
        String s = "Total: " + list.size();
        System.out.printf("%s %d %.2f%n", s, n, n / 2.0);
    }
}
'''


def warm_up():
    """Start the always-running compiler and exercise it, so the first student does not pay for it."""
    if not (available() and _compiler.enabled()):
        return
    for _ in range(3):
        if _compiler.compile('Main.java', WARM_UP_SOURCE, timeout=180) is None:
            return


def _give_to_sandbox_user(workdir):
    if _as_sandbox_user():
        for root, dirs, files in os.walk(workdir):
            for name in [root] + [os.path.join(root, n) for n in files]:
                os.chown(name, SANDBOX_UID, SANDBOX_UID)
    os.chmod(workdir, 0o700)


def _compile(workdir, filename, source):
    """Compile into workdir/out. Returns (ok, compiler messages, timed out)."""
    warm = _compiler.compile(filename, source)
    if warm is not None:
        ok, messages, classes = warm
        for class_name, data in classes.items():
            path = os.path.join(workdir, 'out', *class_name.split('.')) + '.class'
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, 'wb') as f:
                f.write(data)
        _give_to_sandbox_user(workdir)
        return ok, messages, False
    _give_to_sandbox_user(workdir)
    code, timed_out = _run(
        f'{LIMITS}exec javac -J-Xmx{max(MAX_HEAP_MB, 128)}m -J-XX:+UseSerialGC -J-XX:TieredStopAtLevel=1 -J-Xshare:auto '
        f'-proc:none -XDstringConcat=inline -encoding UTF-8 -nowarn -d out {filename} > compile.log 2>&1',
        workdir, wall=COMPILE_TIMEOUT)
    return code == 0, _read(os.path.join(workdir, 'compile.log'), 16000), timed_out


def _cleanup(workdir):
    with _state:
        alone = _running <= 1
    if alone and _as_sandbox_user():
        # Sweep up anything that escaped its process group - but only when no other student's
        # program is running, because this kills every process of the sandbox user.
        subprocess.run(['pkill', '-KILL', '-u', str(SANDBOX_UID)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    shutil.rmtree(workdir, ignore_errors=True)


LIMITS = 'ulimit -c 0; ulimit -f 32768; ulimit -n 256; ulimit -u 256 2>/dev/null; '


def _startup_flags():
    """Use Java's startup data prepared when the site was built (java/build.sh), if it is there."""
    if STARTUP_ON and os.path.isfile(STARTUP_ARCHIVE):
        return f'-Xshare:auto -XX:SharedArchiveFile={STARTUP_ARCHIVE}'
    return '-Xshare:auto'


def execute(source, stdins, time_limit, memory_mb, ticket=None, patient=False):
    """
    ticket : identifies this request so the browser can ask for its place in the queue.
    patient: background work (examination evaluation) that may wait a long time and is never turned away.
    """
    global _running
    if not available():
        return {'error': 'Java is not installed on this server.'}
    token = ticket or object()
    with _state:
        if not patient and len(_waiting) >= MAX_QUEUE:
            return {'error': BUSY}
        _waiting.append(token)
    acquired = _slots.acquire(timeout=1800 if patient else QUEUE_WAIT)
    with _state:
        _waiting.remove(token)
        if acquired:
            _running += 1
    if not acquired:
        return {'error': BUSY}
    began = time.monotonic()
    try:
        return _execute(source, stdins, time_limit, memory_mb)
    finally:
        with _state:
            _running -= 1
            _recent.append(time.monotonic() - began)
        _slots.release()


def _execute(source, stdins, time_limit, memory_mb):
    heap = max(32, min(int(memory_mb), MAX_HEAP_MB))
    wall_limit = time_limit * 3 + 10          # generous: small hosts have a fraction of a CPU
    filename, main_class = layout(source)
    workdir = tempfile.mkdtemp(prefix='javaarena-')
    try:
        os.makedirs(os.path.join(workdir, 'out'))
        with open(os.path.join(workdir, filename), 'w', encoding='utf-8') as f:
            f.write(source)
        started = time.monotonic()
        compiled, compile_out, timed_out = _compile(workdir, filename, source)
        compile_ms = int((time.monotonic() - started) * 1000)
        if not compiled:
            if timed_out:
                compile_out = (compile_out + '\nCompilation timed out.').strip()
            return {'compile': {'ok': False, 'output': compile_out or 'Compilation failed.', 'time_ms': compile_ms}, 'runs': []}

        runs = []
        for stdin in stdins:
            for name in ('stdout', 'stderr', 'meta'):
                try:
                    os.remove(os.path.join(workdir, name))
                except OSError:
                    pass
            script = (
                f'{LIMITS}ulimit -t {time_limit}; '
                f'/usr/bin/time -f "%e %U %S %M" -o meta timeout -k 1 {wall_limit} '
                f'java -Xmx{heap}m -Xss8m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:MaxMetaspaceSize=64m {_startup_flags()} '
                f'-cp out {shlex.quote(main_class)} > stdout 2> stderr')
            code, killed = _run(script, workdir, stdin=stdin.encode(), wall=wall_limit + 10)
            try:
                elapsed, user, system, max_rss = _read(os.path.join(workdir, 'meta'), 400).strip().split('\n')[-1].split()
                wall_ms, cpu_ms, memory_kb = int(float(elapsed) * 1000), int((float(user) + float(system)) * 1000), int(max_rss)
            except (ValueError, IndexError):
                wall_ms, cpu_ms, memory_kb = (wall_limit * 1000 if killed else 0), 0, 0
            stderr = _read(os.path.join(workdir, 'stderr'), STDERR_LIMIT)
            try:
                out_size = os.path.getsize(os.path.join(workdir, 'stdout'))
            except OSError:
                out_size = 0
            timed_out = (killed or cpu_ms >= time_limit * 1000 - 100
                         or (code in (124, 137) and wall_ms >= wall_limit * 1000 - 300))
            time_ms = cpu_ms
            if timed_out:
                time_ms = max(cpu_ms, time_limit * 1000) if cpu_ms >= time_limit * 1000 - 100 else wall_ms
            oom = (not timed_out) and (code == 137 or 'java.lang.OutOfMemoryError' in stderr)
            runs.append({'stdout': _read(os.path.join(workdir, 'stdout'), OUTPUT_LIMIT), 'stderr': stderr, 'exit_code': code,
                         'time_ms': time_ms, 'memory_kb': memory_kb, 'timed_out': timed_out, 'oom': oom,
                         'output_truncated': out_size > OUTPUT_LIMIT})
        return {'compile': {'ok': True, 'output': compile_out, 'time_ms': compile_ms}, 'runs': runs}
    finally:
        _cleanup(workdir)

