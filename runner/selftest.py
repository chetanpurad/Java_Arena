"""
Runner self-test: exercises the live sandbox with correct, broken and hostile programs.

    python runner/selftest.py            (runner must be running; reads runner/.env)
"""
import json
import os
import sys
import time
import urllib.request
from pathlib import Path

for line in Path(__file__).with_name('.env').read_text().splitlines() if Path(__file__).with_name('.env').exists() else []:
    if '=' in line:
        k, v = line.split('=', 1)
        os.environ.setdefault(k.strip(), v.strip())

URL = os.environ.get('RUNNER_URL', 'http://127.0.0.1:8090')
SECRET = os.environ.get('RUNNER_SECRET', '')


def call(source, stdins=('',), time_limit=3, memory=128, secret=None):
    body = json.dumps({'language': 'java', 'source': source, 'stdins': list(stdins),
                       'time_limit_s': time_limit, 'memory_mb': memory}).encode()
    req = urllib.request.Request(f'{URL}/execute', body, {'Content-Type': 'application/json',
                                                           'X-Runner-Secret': SECRET if secret is None else secret})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b'{}')


def main_(body, imports='import java.util.*; import java.io.*; import java.net.*; import java.nio.file.*;'):
    return f'{imports}\npublic class Main {{ public static void main(String[] a) throws Exception {{ {body} }} }}'


failures = []


def check(name, cond, detail=''):
    print(f"  [{'PASS' if cond else 'FAIL'}] {name}" + (f'  -> {detail}' if not cond else ''))
    if not cond:
        failures.append(name)


t0 = time.time()
print('Runner self-test against', URL)

s, r = call(main_('System.out.println("x");'), secret='wrong')
check('rejects a bad shared secret', s == 401, s)

s, r = call(main_('Scanner sc = new Scanner(System.in); System.out.println(sc.nextInt() + sc.nextInt());'), ['3 4', '10 -2'])
runs = r.get('runs', [])
check('compiles and runs with stdin (2 runs)', s == 200 and r['compile']['ok'] and [x['stdout'].strip() for x in runs] == ['7', '8'], r)
check('reports time and peak memory', bool(runs) and runs[0]['time_ms'] > 0 and runs[0]['memory_kb'] > 1000, runs[:1])

s, r = call('public class Main { public static void main(String[] a) { int x = "s"; } }')
check('compilation error is captured', s == 200 and not r['compile']['ok'] and 'error' in r['compile']['output'], r)

s, r = call(main_('int[] x = new int[1]; System.out.println(x[5]);'))
x = r['runs'][0]
check('runtime error: non-zero exit + stack trace', x['exit_code'] != 0 and 'ArrayIndexOutOfBounds' in x['stderr'] and not x['timed_out'], x)

s, r = call(main_('while (true) {}'), time_limit=2)
x = r['runs'][0]
check('infinite loop is killed (CPU time limit)', x['timed_out'] and 1900 <= x['time_ms'] <= 4500, x)

s, r = call(main_('Thread.sleep(60000);'), time_limit=1)
x = r['runs'][0]
check('sleeping program is killed (wall-clock limit)', x['timed_out'] and not x['oom'], x)

s, r = call(main_('List<long[]> l = new ArrayList<>(); while (true) l.add(new long[1 << 20]);'), memory=64)
x = r['runs'][0]
check('memory bomb is stopped (memory limit)', x['oom'] and not x['timed_out'], {k: x[k] for k in ('exit_code', 'oom', 'timed_out')})

s, r = call(main_('try { new Socket("1.1.1.1", 80).close(); System.out.println("CONNECTED"); } '
                  'catch (Exception e) { System.out.println("BLOCKED " + e.getClass().getSimpleName()); }'), time_limit=6)
check('outbound network is disabled', 'BLOCKED' in r['runs'][0]['stdout'], r['runs'][0])

s, r = call(main_('String[] p = {"/etc/x.txt", "/usr/x.txt", "/x.txt", "/home/x.txt"}; int ok = 0; '
                  'for (String f : p) { try { Files.writeString(Path.of(f), "x"); ok++; } catch (Exception e) {} } '
                  'System.out.println("writes=" + ok);'))
check('root filesystem is read-only', r['runs'][0]['stdout'].strip() == 'writes=0', r['runs'][0])

s, r = call(main_('System.out.println(System.getProperty("user.name") + " uid-root=" + new File("/root").canRead() '
                  '+ " docker=" + new File("/var/run/docker.sock").exists() + " host=" + new File("/host").exists());'))
out = r['runs'][0]['stdout']
check('runs as non-root, no docker socket / host mounts', 'uid-root=false' in out and 'docker=false' in out and 'host=false' in out, out)

s, r = call(main_('StringBuilder sb = new StringBuilder(); for (int i = 0; i < 1000; i++) sb.append("0123456789"); '
                  'String s = sb.toString(); for (int i = 0; i < 100; i++) System.out.println(s);'))
x = r['runs'][0]
check('output is size-limited', x['output_truncated'] and len(x['stdout']) <= 70000, len(x['stdout']))

s, r = call(main_('for (int i = 0; i < 2000; i++) { try { new ProcessBuilder("sleep", "30").start(); } '
                  'catch (Exception e) { System.out.println("fork-capped at " + i); break; } }'), time_limit=8)
x = r['runs'][0]
check('process count is capped (fork bomb contained)', 'fork-capped' in x['stdout'] or x['exit_code'] != 0, x)

s, r = call('import java.util.*;\nclass Helper { static int twice(int n) { return 2 * n; } }\n'
            'class Solution { public static void main(String[] a) { System.out.println(Helper.twice(21)); } }')
check('detects the main class when it is not named Main', r['compile']['ok'] and r['runs'][0]['stdout'].strip() == '42', r)

s, r = call(main_('System.out.println(new Scanner(System.in).nextLine());'), ['unicode: café ✓'])
check('UTF-8 round-trips through stdin/stdout', 'caf' in r['runs'][0]['stdout'], r['runs'][0])

import subprocess
left = subprocess.run(['docker', 'ps', '-aq', '--filter', 'name=javaarena-run-'], capture_output=True, text=True).stdout.split()
check('all sandbox containers were cleaned up', left == [], left)

print(f'\n{len(failures)} failure(s) in {time.time() - t0:.1f}s')
sys.exit(1 if failures else 0)
