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
# All test cases of a run share one start of Java (see java/Harness.java).
HARNESS_DIR = os.path.join(JAVA_SUPPORT_DIR, 'harness')
SHARED_ON = os.environ.get('LOCAL_RUNNER_SHARED_JAVA', '1') == '1'
HARNESS_START_TIMEOUT = int(os.environ.get('LOCAL_RUNNER_JAVA_START_TIMEOUT_S', '60'))
CLOCK_TICKS = os.sysconf('SC_CLK_TCK') if hasattr(os, 'sysconf') else 100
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
        if SHARED_ON and os.path.isfile(os.path.join(HARNESS_DIR, 'Harness.class')):
            try:
                _run_cases_together(workdir, main_class, stdins, runs, heap, time_limit, wall_limit)
            except _HarnessFailed as exc:
                log.warning('Shared Java start unavailable (%s); running the remaining test cases one start each.', exc)
        for stdin in stdins[len(runs):]:
            runs.append(_run_case_alone(workdir, main_class, stdin, heap, time_limit, wall_limit))
        return {'compile': {'ok': True, 'output': compile_out, 'time_ms': compile_ms}, 'runs': runs}
    finally:
        _cleanup(workdir)


def _java_flags(heap):
    return f'-Xmx{heap}m -Xss8m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -XX:MaxMetaspaceSize=64m {_startup_flags()}'


def _outcome(workdir, code, killed, cpu_ms, wall_ms, memory_kb, time_limit, wall_limit):
    """One test case's result, from what was measured and what the program left in stdout / stderr."""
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
    return {'stdout': _read(os.path.join(workdir, 'stdout'), OUTPUT_LIMIT), 'stderr': stderr, 'exit_code': code,
            'time_ms': time_ms, 'memory_kb': memory_kb, 'timed_out': timed_out, 'oom': oom,
            'output_truncated': out_size > OUTPUT_LIMIT}


def _clear_outputs(workdir):
    for name in ('stdout', 'stderr', 'meta'):
        try:
            os.remove(os.path.join(workdir, name))
        except OSError:
            pass


def _run_case_alone(workdir, main_class, stdin, heap, time_limit, wall_limit):
    """One test case in its own start of Java (the fallback when the shared start cannot be used)."""
    _clear_outputs(workdir)
    script = (
        f'{LIMITS}ulimit -t {time_limit}; '
        f'/usr/bin/time -f "%e %U %S %M" -o meta timeout -k 1 {wall_limit} '
        f'java {_java_flags(heap)} -cp out {shlex.quote(main_class)} > stdout 2> stderr')
    code, killed = _run(script, workdir, stdin=stdin.encode(), wall=wall_limit + 10)
    try:
        elapsed, user, system, max_rss = _read(os.path.join(workdir, 'meta'), 400).strip().splitlines()[-1].split()
        wall_ms, cpu_ms, memory_kb = int(float(elapsed) * 1000), int((float(user) + float(system)) * 1000), int(max_rss)
    except (ValueError, IndexError):
        wall_ms, cpu_ms, memory_kb = (wall_limit * 1000 if killed else 0), 0, 0
    return _outcome(workdir, code, killed, cpu_ms, wall_ms, memory_kb, time_limit, wall_limit)


class _HarnessFailed(Exception):
    pass


def _usage(pid):
    """(CPU milliseconds used so far, peak memory in KB) of a process; either may be None when unknown."""
    cpu = peak = None
    try:
        with open(f'/proc/{pid}/stat') as f:
            fields = f.read().rsplit(')', 1)[1].split()
        cpu = (int(fields[11]) + int(fields[12])) * 1000 // CLOCK_TICKS
        with open(f'/proc/{pid}/status') as f:
            for line in f:
                if line.startswith('VmHWM:'):
                    peak = int(line.split()[1])
                    break
    except (OSError, ValueError, IndexError):
        pass
    return cpu, peak


def _run_cases_together(workdir, main_class, stdins, runs, heap, time_limit, wall_limit):
    """
    Run the test cases in as few starts of Java as possible (java/Harness.java), appending to `runs`.
    A start of Java is reused until a test case ends it - the program called System.exit, was killed
    for exceeding a limit, or left the process in a doubtful state - and then a fresh one takes over
    with the next test case. Time and memory are measured and enforced here, from outside the program.
    """
    while len(runs) < len(stdins):
        done_before = len(runs)
        _harness_session(workdir, main_class, stdins, runs, heap, time_limit, wall_limit)
        if len(runs) == done_before:
            raise _HarnessFailed('no test case completed')


def _harness_session(workdir, main_class, stdins, runs, heap, time_limit, wall_limit):
    remaining = len(stdins) - len(runs)
    script = (f'{LIMITS}ulimit -t {time_limit * remaining + 10}; exec java {_java_flags(heap)} '
              f'-cp {shlex.quote(HARNESS_DIR)} Harness {shlex.quote(main_class)} 2> /dev/null')
    proc = subprocess.Popen(['bash', '-c', script], cwd=workdir, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.DEVNULL, bufsize=0, env=CLEAN_ENV, start_new_session=True, **_as_sandbox_user())
    fd = proc.stdout.fileno()
    pending = b''

    def next_line(must_stop):
        """The harness's next message; or 'timeout' (must_stop said so), 'eof' (Java ended) or 'garbage'."""
        nonlocal pending
        while b'\n' not in pending:
            if must_stop():
                return 'timeout'
            if select.select([fd], [], [], 0.05)[0]:
                chunk = os.read(fd, 4096)
                if not chunk:
                    return 'eof'
                pending += chunk
                if len(pending) > 256:
                    return 'garbage'
        line, pending = pending.split(b'\n', 1)
        return line.decode('ascii', 'replace')

    def ready(seconds):
        deadline = time.monotonic() + seconds
        return next_line(lambda: time.monotonic() > deadline) == 'R'

    try:
        if not ready(HARNESS_START_TIMEOUT):
            raise _HarnessFailed('Java did not start')
        while len(runs) < len(stdins):
            data = stdins[len(runs)].encode()
            _clear_outputs(workdir)
            cpu_start, peak = _usage(proc.pid)
            seen = {'cpu': cpu_start or 0, 'peak': peak or 0}
            cpu_start = cpu_start or 0
            began = time.monotonic()

            def measure():
                cpu, peak = _usage(proc.pid)
                if cpu is not None:
                    seen['cpu'] = max(seen['cpu'], cpu)
                if peak is not None:
                    seen['peak'] = max(seen['peak'], peak)

            def over_limit():
                measure()
                return seen['cpu'] - cpu_start >= time_limit * 1000 or time.monotonic() - began >= wall_limit

            try:
                message = struct.pack('>i', len(data)) + data
                while message:
                    message = message[proc.stdin.write(message):]
            except OSError:
                pass                                   # Java has gone; next_line reports it as 'eof'
            line = next_line(over_limit)
            measure()                                  # still readable just after the process ends
            wall_ms = int((time.monotonic() - began) * 1000)
            cpu_ms = seen['cpu'] - cpu_start
            finished = re.fullmatch(r'D (-?\d{1,5})', line)
            killed = False
            if finished:
                code = int(finished.group(1))
            elif line == 'timeout':
                code, killed = 137, True
            elif line == 'eof':
                # The program ended Java itself (System.exit) or Java was killed (out of memory, CPU limit).
                try:
                    status = proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    status = 1
                code = 128 - status if status < 0 else status
            else:
                code = 1                               # the program wrote to the harness's own channel
            runs.append(_outcome(workdir, code, killed, cpu_ms, wall_ms, seen['peak'], time_limit, wall_limit))
            if not finished or (len(runs) < len(stdins) and not ready(HARNESS_START_TIMEOUT)):
                return                                 # this start of Java is over; the caller starts another if needed
    finally:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
        for stream in (proc.stdin, proc.stdout):
            try:
                stream.close()
            except OSError:
                pass
        proc.wait()

