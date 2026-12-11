"""
JavaArena isolated code-execution service.

A small HTTP service (Python standard library only) that compiles and runs
UNTRUSTED source code. Every request gets its own throw-away Docker container:

  * no network (--network none)
  * read-only root filesystem; only small tmpfs scratch mounts are writable
  * hard memory limit, no swap, 1 CPU, capped process count and open files
  * all Linux capabilities dropped, no-new-privileges, non-root user
  * wall-clock timeouts for compilation and for every test run
  * captured output is size-limited
  * the container is force-removed when the request finishes (and it
    self-terminates even if this service dies, because its PID 1 is `sleep N`)

The host filesystem is never mounted. Source code and stdin are streamed in
over `docker exec -i`; nothing from the request touches the host disk.

The service never sees expected outputs - judging happens in the API server.

API
  GET  /health
  POST /execute   (header X-Runner-Secret)
       {"language": "java", "source": "...", "stdins": ["..."], "time_limit_s": 5, "memory_mb": 256}
    -> {"compile": {"ok": bool, "output": str, "time_ms": int},
        "runs": [{"stdout", "stderr", "exit_code", "time_ms", "memory_kb",
                  "timed_out", "oom", "output_truncated"}]}
"""
import hmac
import json
import logging
import os
import re
import secrets
import shlex
import subprocess
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def _load_env_file():
    env = Path(__file__).with_name('.env')
    if env.exists():
        for line in env.read_text().splitlines():
            if '=' in line and not line.strip().startswith('#'):
                key, value = line.split('=', 1)
                os.environ.setdefault(key.strip(), value.strip())


_load_env_file()

HOST = os.environ.get('RUNNER_HOST', '127.0.0.1')
PORT = int(os.environ.get('RUNNER_PORT', '8090'))
SECRET = os.environ.get('RUNNER_SECRET', '')
DOCKER = os.environ.get('DOCKER_BIN', 'docker')
# Each sandbox may use ~0.5 GB. Keep this low on small hosts; raise it on a real server.
MAX_CONCURRENCY = int(os.environ.get('RUNNER_MAX_CONCURRENCY', '2'))
OUTPUT_LIMIT = int(os.environ.get('RUNNER_OUTPUT_LIMIT_BYTES', str(64 * 1024)))
STDERR_LIMIT = 8 * 1024
COMPILE_TIMEOUT = int(os.environ.get('RUNNER_COMPILE_TIMEOUT_S', '20'))
MAX_SOURCE = 64 * 1024
MAX_STDIN = 1024 * 1024
MAX_RUNS = 50

logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s runner: %(message)s')
log = logging.getLogger('runner')
slots = threading.BoundedSemaphore(MAX_CONCURRENCY)


class BadRequest(Exception):
    pass


class SandboxError(Exception):
    pass


# ---- Language registry --------------------------------------------------------------
# Adding a language = adding an entry here plus a sandbox image. Only Java is enabled.
class Java:
    image = os.environ.get('SANDBOX_IMAGE_JAVA', 'javaarena-sandbox:java21')

    @staticmethod
    def layout(source):
        """Return (file name, fully-qualified main class) for a source file."""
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
        qualified = f'{package.group(1)}.{main_class}' if package else main_class
        return f'{file_class}.java', qualified

    @classmethod
    def compile_cmd(cls, filename):
        return (f'timeout -k 1 {COMPILE_TIMEOUT} javac -J-Xmx192m -J-XX:+UseSerialGC -J-XX:TieredStopAtLevel=1 '
                f'-encoding UTF-8 -nowarn -d /work/out /work/src/{filename}')

    @classmethod
    def run_cmd(cls, main_class, memory_mb):
        return (f'java -Xmx{memory_mb}m -Xss16m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 '
                f'-XX:MaxMetaspaceSize=96m -Djava.security.egd=file:/dev/urandom -cp /work/out {shlex.quote(main_class)}')

    @staticmethod
    def is_oom(stderr):
        return 'java.lang.OutOfMemoryError' in stderr


LANGUAGES = {'java': Java}


# ---- Docker helpers -------------------------------------------------------------------
def docker(*args, stdin=None, timeout=30):
    return subprocess.run([DOCKER, *args], input=stdin, capture_output=True, timeout=timeout)


class Sandbox:
    """One locked-down container for one request."""

    def __init__(self, image, memory_mb, lifetime_s):
        self.name = f'javaarena-run-{uuid.uuid4().hex[:16]}'
        container_mem = max(memory_mb + 256, 512)   # JVM overhead above the Java heap limit
        result = docker(
            'run', '-d', '--rm', '--name', self.name,
            '--network', 'none',
            '--memory', f'{container_mem}m', '--memory-swap', f'{container_mem}m',
            '--cpus', '1', '--pids-limit', '128',
            '--read-only',
            '--tmpfs', '/work:rw,exec,nosuid,nodev,size=64m,mode=1777',
            '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777',
            '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
            '--user', '10001:10001', '--ulimit', 'nofile=256:256', '--ulimit', 'core=0',
            '--workdir', '/work', '--env', 'HOME=/tmp', '--hostname', 'sandbox',
            image, 'sleep', str(int(lifetime_s)), timeout=60)
        if result.returncode != 0:
            raise SandboxError(result.stderr.decode('utf-8', 'replace').strip()[:300] or 'could not start sandbox')

    def sh(self, script, stdin=b'', timeout=30):
        return docker('exec', '-i', self.name, 'sh', '-c', script, stdin=stdin, timeout=timeout)

    def destroy(self):
        try:
            docker('rm', '-f', self.name, timeout=30)
        except Exception:
            log.exception('failed to remove %s', self.name)


def text(b, limit):
    return b[:limit].decode('utf-8', 'replace')


def execute(req):
    lang = LANGUAGES.get(req.get('language'))
    if lang is None:
        raise BadRequest('Unsupported language.')
    source, stdins = req.get('source'), req.get('stdins', [''])
    if not isinstance(source, str) or not source.strip() or len(source.encode()) > MAX_SOURCE:
        raise BadRequest('Source is empty or too large.')
    if not isinstance(stdins, list) or not 1 <= len(stdins) <= MAX_RUNS or \
            any(not isinstance(s, str) or len(s.encode()) > MAX_STDIN for s in stdins):
        raise BadRequest('Invalid stdin list.')
    try:
        time_limit = min(max(int(req.get('time_limit_s', 5)), 1), 15)
        memory_mb = min(max(int(req.get('memory_mb', 256)), 64), 512)
    except (TypeError, ValueError):
        raise BadRequest('Invalid limits.')

    filename, main_class = lang.layout(source)
    # The time limit is enforced on CPU time (fair regardless of how busy the host is).
    # A looser wall-clock limit catches programs that sleep or block instead of computing.
    wall_limit = time_limit * 2 + 3
    lifetime = COMPILE_TIMEOUT + len(stdins) * (wall_limit + 4) + 60
    box = Sandbox(lang.image, memory_mb, lifetime)
    try:
        box.sh(f'mkdir -p /work/src /work/out && cat > /work/src/{filename}', stdin=source.encode(), timeout=30)

        started = time.monotonic()
        comp = box.sh(f'{lang.compile_cmd(filename)} > /work/compile.log 2>&1; code=$?; '
                      f'head -c 16000 /work/compile.log; exit $code', timeout=COMPILE_TIMEOUT + 20)
        compile_ms = int((time.monotonic() - started) * 1000)
        compile_out = text(comp.stdout, 16000).replace('/work/src/', '')
        if comp.returncode != 0:
            if comp.returncode in (124, 137):
                compile_out = (compile_out + '\nCompilation timed out.').strip()
            return {'compile': {'ok': False, 'output': compile_out or 'Compilation failed.', 'time_ms': compile_ms},
                    'runs': []}

        runs = []
        for stdin in stdins:
            boundary = secrets.token_hex(16)   # unpredictable frame marker; the program cannot forge it
            script = (
                f'cd /work && rm -f stdout stderr meta; ulimit -t {time_limit}; '
                f'/usr/bin/time -f "%e %U %S %M" -o /work/meta timeout -k 1 {wall_limit} '
                f'{lang.run_cmd(main_class, memory_mb)} > /work/stdout 2> /work/stderr; code=$?; '
                f'head -c {OUTPUT_LIMIT} /work/stdout; printf "\\n{boundary}\\n"; '
                f'head -c {STDERR_LIMIT} /work/stderr; printf "\\n{boundary}\\n"; '
                f'echo $code; tail -n 1 /work/meta; wc -c < /work/stdout')
            try:
                proc = box.sh(script, stdin=stdin.encode(), timeout=wall_limit + 20)
            except subprocess.TimeoutExpired:
                runs.append({'stdout': '', 'stderr': '', 'exit_code': 137, 'time_ms': time_limit * 1000,
                             'memory_kb': 0, 'timed_out': True, 'oom': False, 'output_truncated': False})
                break   # the sandbox is in an unknown state; remaining runs are not attempted
            parts = proc.stdout.split(f'\n{boundary}\n'.encode())
            if len(parts) != 3:
                raise SandboxError('sandbox returned malformed output')
            meta = parts[2].decode('utf-8', 'replace').split('\n')
            try:
                code = int(meta[0])
                elapsed, user, system, max_rss = meta[1].split()
                wall_ms = int(float(elapsed) * 1000)
                time_ms, memory_kb = int((float(user) + float(system)) * 1000), int(max_rss)
                out_size = int(meta[2])
            except (ValueError, IndexError):
                code, wall_ms, time_ms, memory_kb, out_size = 1, 0, 0, 0, 0
            stderr = text(parts[1], STDERR_LIMIT)
            timed_out = (time_ms >= time_limit * 1000 - 100                       # CPU limit hit
                         or (code in (124, 137) and wall_ms >= wall_limit * 1000 - 300))  # wall limit hit
            if timed_out:
                time_ms = max(time_ms, time_limit * 1000) if time_ms >= time_limit * 1000 - 100 else wall_ms
            oom = (not timed_out) and (code == 137 or lang.is_oom(stderr))
            runs.append({'stdout': text(parts[0], OUTPUT_LIMIT), 'stderr': stderr, 'exit_code': code,
                         'time_ms': time_ms, 'memory_kb': memory_kb, 'timed_out': timed_out, 'oom': oom,
                         'output_truncated': out_size > OUTPUT_LIMIT})
        while len(runs) < len(stdins):   # only after a hard sandbox timeout
            runs.append({'stdout': '', 'stderr': 'Not executed.', 'exit_code': 137, 'time_ms': 0, 'memory_kb': 0,
                         'timed_out': True, 'oom': False, 'output_truncated': False})
        return {'compile': {'ok': True, 'output': compile_out, 'time_ms': compile_ms}, 'runs': runs}
    finally:
        box.destroy()


def health():
    info = {'ok': False, 'languages': {}, 'max_concurrency': MAX_CONCURRENCY}
    try:
        v = docker('version', '--format', '{{.Server.Version}}', timeout=15)
        if v.returncode != 0:
            info['error'] = 'Docker daemon is not running.'
            return info
        info['docker'] = v.stdout.decode().strip()
        for name, lang in LANGUAGES.items():
            img = docker('image', 'inspect', lang.image, '--format', '{{.Id}}', timeout=8)
            info['languages'][name] = {'image': lang.image, 'ready': img.returncode == 0}
        info['ok'] = all(l['ready'] for l in info['languages'].values())
        if not info['ok']:
            info['error'] = 'Sandbox image is not built. Run: docker build -t javaarena-sandbox:java21 runner/sandbox'
    except (OSError, subprocess.TimeoutExpired):
        info['error'] = 'Docker is not available.'
    return info


class Handler(BaseHTTPRequestHandler):
    server_version = 'JavaArenaRunner/1.0'

    def _send(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        if self.path == '/health':
            h = health()
            return self._send(200 if h['ok'] else 503, h)
        self._send(404, {'error': 'Not found.'})

    def do_POST(self):
        if self.path != '/execute':
            return self._send(404, {'error': 'Not found.'})
        if not hmac.compare_digest(self.headers.get('X-Runner-Secret', ''), SECRET):
            return self._send(401, {'error': 'Unauthorized.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 64 * 1024 * 1024:
                raise BadRequest('Invalid body size.')
            req = json.loads(self.rfile.read(length))
        except (ValueError, BadRequest) as exc:
            return self._send(400, {'error': str(exc) or 'Invalid JSON.'})
        if not slots.acquire(timeout=45):
            return self._send(503, {'error': 'The execution service is busy. Please retry in a moment.'})
        started = time.monotonic()
        try:
            result = execute(req)
            log.info('execute lang=%s runs=%d compile_ok=%s %.0fms', req.get('language'), len(result['runs']),
                     result['compile']['ok'], (time.monotonic() - started) * 1000)
            self._send(200, result)
        except BadRequest as exc:
            self._send(400, {'error': str(exc)})
        except (SandboxError, subprocess.TimeoutExpired, OSError) as exc:
            log.error('sandbox failure: %s', exc)
            self._send(503, {'error': 'The code execution sandbox is unavailable. Is Docker running and the '
                                      'sandbox image built?'})
        except Exception:
            log.exception('unexpected failure')
            self._send(500, {'error': 'Internal runner error.'})
        finally:
            slots.release()


if __name__ == '__main__':
    if not SECRET:
        raise SystemExit('RUNNER_SECRET must be set (environment or runner/.env).')
    log.info('listening on http://%s:%d  (max %d concurrent sandboxes)', HOST, PORT, MAX_CONCURRENCY)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
