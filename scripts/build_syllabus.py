"""
Builds backend/questions/syllabus/outputs.json: the expected output of every test case of the
syllabus challenges, produced by running each reference solution in real Java.

    python scripts/build_syllabus.py            (needs javac and java on PATH)

It also checks the content:
  * every reference solution compiles and runs cleanly on every input;
  * every "Debug the code" program really is broken (fails to compile, crashes or gives a wrong
    answer on at least one test case) and differs from its repaired version;
  * titles are unique, every MCQ has distinct options and a valid answer.
Run it again whenever a challenge, an input or a solution changes.
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, 'backend'))

from questions import syllabus  # noqa: E402

WORK = os.environ.get('SYLLABUS_WORK') or os.path.join(ROOT, '.tmp', 'syllabus')
# Challenges already verified, so an interrupted or repeated run only does what changed.
CACHE = os.path.join(ROOT, '.tmp', 'syllabus-verified.json')


def fingerprint(p):
    return hashlib.sha256(json.dumps([p['solution'], p['starter'], p['inputs'], p['kind']]).encode()).hexdigest()


def compile_java(source, directory):
    os.makedirs(os.path.join(directory, 'out'), exist_ok=True)
    with open(os.path.join(directory, 'Main.java'), 'w', encoding='utf-8', newline='\n') as f:
        f.write(source)
    r = subprocess.run(['javac', '-encoding', 'UTF-8', '-nowarn', '-d', 'out', 'Main.java'], cwd=directory,
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    return r.returncode == 0, (r.stdout + r.stderr).strip()


def run_java(directory, stdin, timeout=30):
    try:
        r = subprocess.run(['java', '-Xmx128m', '-XX:+UseSerialGC', '-XX:TieredStopAtLevel=1', '-cp', 'out', 'Main'], cwd=directory,
                           input=stdin.encode(), capture_output=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return None, '', 'timed out'
    clean = lambda b: b.decode('utf-8', 'replace').replace('\r\n', '\n').replace('\r', '\n')   # noqa: E731
    return r.returncode, clean(r.stdout), clean(r.stderr)


def normal(text):
    lines = [line.rstrip(' \t') for line in text.split('\n')]
    while lines and lines[-1] == '':
        lines.pop()
    return '\n'.join(lines)


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else None
    problems, mcqs = syllabus.problems(), syllabus.mcqs()
    errors = []
    titles = [p['title'] for p in problems]
    errors += [f'duplicate title: {t}' for t in set(titles) if titles.count(t) > 1]
    topic_names = {t[0] for t in syllabus.TOPICS}
    for p in problems:
        if p['topic'] not in topic_names:
            errors.append(f"{p['title']}: unknown topic {p['topic']}")
        if len(p['inputs']) < 3:
            errors.append(f"{p['title']}: needs at least 3 inputs")
        if p['kind'] == 'debug' and (p['starter'].strip() == p['solution'].strip() or not p['bugs'] or not p['hints']):
            errors.append(f"{p['title']}: debug challenge needs a different buggy program, a bug count and hints")
    seen = set()
    for m in mcqs:
        key = (m['statement'], m['snippet'])
        if key in seen:
            errors.append(f"duplicate MCQ: {m['statement']}")
        seen.add(key)
        if m['topic'] not in topic_names or len(set(m['options'])) != len(m['options']) or len(m['options']) != 4 \
                or not m['correct'] or any(not 0 <= c < 4 for c in m['correct']):
            errors.append(f"bad MCQ: {m['statement']}")
    if errors:
        print('\n'.join(errors))
        return 1

    outputs = {}
    if only and os.path.exists(syllabus.OUTPUTS_FILE):
        outputs = syllabus.outputs()
    shutil.rmtree(WORK, ignore_errors=True)
    os.makedirs(WORK, exist_ok=True)
    try:
        with open(CACHE, encoding='utf-8') as f:
            cache = json.load(f)
    except (OSError, ValueError):
        cache = {}
    for number, p in enumerate(problems, start=1):
        if only and only.lower() not in p['title'].lower():
            continue
        if fingerprint(p) in cache:
            outputs[p['title']] = cache[fingerprint(p)]
            continue
        before = len(errors)
        directory = tempfile.mkdtemp(prefix=f'{number:02d}-', dir=WORK)
        ok, log = compile_java(p['solution'], directory)
        if not ok:
            errors.append(f"{p['title']}: reference solution does not compile\n{log}")
            print(f'[FAIL] {p["title"]}', flush=True)
            continue
        results = []
        for stdin in p['inputs']:
            code, out, err = run_java(directory, stdin)
            if code != 0 or err.strip():
                errors.append(f"{p['title']}: reference solution failed on input {stdin!r} (exit {code})\n{err[:600]}")
            if not normal(out):
                errors.append(f"{p['title']}: no output for input {stdin!r}")
            results.append(normal(out))
        outputs[p['title']] = results
        note = ''
        if p['kind'] == 'debug':
            broken = tempfile.mkdtemp(prefix=f'{number:02d}-bug-', dir=WORK)
            ok, log = compile_java(p['starter'], broken)
            if not ok:
                note = 'buggy version: does not compile'
            else:
                failing = 0
                for stdin, expected in zip(p['inputs'], results):
                    code, out, err = run_java(broken, stdin, timeout=10)
                    if code != 0 or normal(out) != expected:
                        failing += 1
                note = f'buggy version fails {failing} of {len(results)} test cases'
                if failing == 0:
                    errors.append(f"{p['title']}: the buggy program passes every test case")
                if normal(run_java(broken, p['inputs'][0], timeout=10)[1]) == results[0] and code == 0:
                    note += ' (passes the sample)'
        if len(errors) == before:
            cache[fingerprint(p)] = results
            with open(CACHE, 'w', encoding='utf-8') as f:
                json.dump(cache, f)
        print(f'[{"ok" if len(errors) == before else "FAIL"}] {p["kind"]:5} {p["topic"]:26} {p["title"]}  {note}', flush=True)

    if errors:
        print('\n' + '\n\n'.join(errors))
        return 1
    with open(syllabus.OUTPUTS_FILE, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(outputs, f, indent=1, ensure_ascii=False, sort_keys=True)
        f.write('\n')
    coding = sum(1 for p in problems if p['kind'] == 'code')
    print(f'\n{coding} coding challenges, {len(problems) - coding} debug challenges, {len(mcqs)} MCQs. Wrote {syllabus.OUTPUTS_FILE}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
