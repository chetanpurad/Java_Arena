"""
Judge: turns a student's source + a problem's test cases into verdicts.

With RUNNER_MODE=docker (default) code is sent to the isolated runner service
(see /runner), which compiles and runs it inside a locked-down, network-less
container. With RUNNER_MODE=local (hosts without Docker, e.g. Render) it runs as
a restricted separate OS user on this host (see local_runner.py). Either way the
runner never receives expected outputs; comparison happens here.

Output comparison strategy
--------------------------
Both the program output and the expected output are normalised before an exact
comparison:
  1. Line endings: CRLF and CR are converted to LF.
  2. Trailing whitespace (spaces / tabs) at the end of every line is ignored.
  3. Trailing blank lines at the end of the output are ignored.
Leading whitespace, internal spacing, blank lines in the middle and letter case
are all significant.
"""
import logging
import threading
from dataclasses import dataclass, field

import requests
from django.conf import settings

log = logging.getLogger('javaarena.judge')

DEFAULT_TIME_LIMIT_SECONDS = 5
DEFAULT_MEMORY_MB = 256
MAX_STORED_OUTPUT = 8000

DEFAULT_STARTER = '''import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        // Write your code here

    }
}
'''


class RunnerUnavailable(Exception):
    pass


# Per-request context for the runner queue, set by the view that received the request:
#   ticket  - lets the browser ask where its run stands in the queue
#   patient - background evaluation that may wait and is never turned away as "busy"
_context = threading.local()


def set_context(ticket=None, patient=False):
    _context.ticket = str(ticket)[:64] if ticket else None
    _context.patient = patient


def normalize(text):
    lines = (text or '').replace('\r\n', '\n').replace('\r', '\n').split('\n')
    lines = [ln.rstrip(' \t') for ln in lines]
    while lines and lines[-1] == '':
        lines.pop()
    return '\n'.join(lines)


def outputs_match(actual, expected):
    return normalize(actual) == normalize(expected)


def compose_code(code, driver_code):
    """Splice the student's code into the hidden driver, if the problem has one."""
    if not (driver_code or '').strip():
        return code
    if '{{USER_CODE}}' in driver_code:
        return driver_code.replace('{{USER_CODE}}', code)
    return f'{code}\n\n{driver_code}'


def driver_for(question):
    tpl = next((t for t in question.code_templates.all() if t.language == 'java'), None)
    return tpl.driver_code if tpl else ''


def starter_for(question):
    tpl = next((t for t in question.code_templates.all() if t.language == 'java'), None)
    return (tpl.starter_code if tpl and tpl.starter_code.strip() else DEFAULT_STARTER)


def execute(source, stdins, time_limit=DEFAULT_TIME_LIMIT_SECONDS, memory_mb=DEFAULT_MEMORY_MB, language='java'):
    """Compile once and run against each stdin in the isolated runner. Returns the runner's JSON."""
    if language not in settings.ENABLED_LANGUAGES:
        raise ValueError(f'Language {language!r} is not enabled.')
    time_limit = max(1, min(int(time_limit or DEFAULT_TIME_LIMIT_SECONDS), 15))
    memory_mb = max(64, min(int(memory_mb or DEFAULT_MEMORY_MB), 512))
    if settings.RUNNER_MODE == 'local':
        # No Docker available on this host: use the built-in runner (see local_runner.py).
        from . import local_runner
        data = local_runner.execute(source, list(stdins), time_limit, memory_mb,
                                    ticket=getattr(_context, 'ticket', None), patient=getattr(_context, 'patient', False))
        if data.get('error'):
            raise RunnerUnavailable(data['error'])
        return data
    payload = {'language': language, 'source': source, 'stdins': list(stdins),
               'time_limit_s': time_limit, 'memory_mb': memory_mb}
    try:
        resp = requests.post(f'{settings.RUNNER_URL}/execute', json=payload,
                             headers={'X-Runner-Secret': settings.RUNNER_SECRET},
                             timeout=60 + len(payload['stdins']) * (time_limit + 3))
    except requests.RequestException as exc:
        log.error('Runner unreachable: %s', exc)
        raise RunnerUnavailable('The code execution service is not reachable. Please try again shortly.')
    if resp.status_code != 200:
        log.error('Runner error %s: %s', resp.status_code, resp.text[:500])
        try:
            msg = resp.json().get('error')
        except ValueError:
            msg = None
        raise RunnerUnavailable(msg or 'The code execution service is temporarily unavailable.')
    return resp.json()


def run_verdict(run):
    """Verdict for one raw run, before output comparison."""
    if run.get('timed_out'):
        return 'Time Limit Exceeded'
    if run.get('oom'):
        return 'Memory Limit Exceeded'
    if run.get('exit_code') != 0:
        return 'Runtime Error'
    if run.get('output_truncated'):
        return 'Runtime Error'   # output limit exceeded
    return None


@dataclass
class CaseResult:
    index: int
    verdict: str
    is_hidden: bool = False
    time_ms: int = 0
    memory_kb: int = 0
    stdin: str = ''
    expected: str = ''
    stdout: str = ''
    stderr: str = ''
    test_case_id: int | None = None


@dataclass
class JudgeResult:
    verdict: str
    passed: int = 0
    total: int = 0
    compile_output: str = ''
    time_ms: int = 0
    memory_kb: int = 0
    cases: list = field(default_factory=list)


def judge(code, cases, driver_code='', time_limit=None, memory_mb=None):
    """
    cases: list of dicts {input_data, expected_output, is_hidden?, id?}
    """
    total = len(cases)
    if total == 0:
        return JudgeResult('Internal Error', compile_output='This problem has no test cases configured.')
    data = execute(compose_code(code, driver_code), [c.get('input_data', '') for c in cases], time_limit, memory_mb)
    if data.get('error'):
        return JudgeResult('Internal Error', total=total, compile_output=str(data['error'])[:2000])
    compile_info = data.get('compile') or {}
    if not compile_info.get('ok'):
        return JudgeResult('Compilation Error', total=total,
                           compile_output=(compile_info.get('output') or '')[:MAX_STORED_OUTPUT])
    result = JudgeResult('Accepted', total=total, compile_output=(compile_info.get('output') or '')[:2000])
    for i, (case, run) in enumerate(zip(cases, data.get('runs', [])), start=1):
        verdict = run_verdict(run)
        if verdict is None:
            verdict = 'Accepted' if outputs_match(run.get('stdout', ''), case.get('expected_output', '')) else 'Wrong Answer'
        stderr = run.get('stderr', '')
        if run.get('output_truncated'):
            stderr = (stderr + '\nOutput limit exceeded.').strip()
        result.cases.append(CaseResult(
            index=i, verdict=verdict, is_hidden=bool(case.get('is_hidden')),
            time_ms=int(run.get('time_ms') or 0), memory_kb=int(run.get('memory_kb') or 0),
            stdin=case.get('input_data', ''), expected=case.get('expected_output', ''),
            stdout=(run.get('stdout') or '')[:MAX_STORED_OUTPUT], stderr=stderr[:MAX_STORED_OUTPUT],
            test_case_id=case.get('id'),
        ))
        if verdict == 'Accepted':
            result.passed += 1
        elif result.verdict == 'Accepted':
            result.verdict = verdict          # overall verdict = first failing case
        result.time_ms = max(result.time_ms, int(run.get('time_ms') or 0))
        result.memory_kb = max(result.memory_kb, int(run.get('memory_kb') or 0))
    if len(result.cases) < total and result.verdict == 'Accepted':
        result.verdict = 'Internal Error'
    return result


def question_cases(question, include_hidden=True):
    """Sample case + configured test cases. Hidden ones only when include_hidden."""
    cases = []
    if question.sample_output.strip():
        cases.append({'input_data': question.sample_input, 'expected_output': question.sample_output,
                      'is_hidden': False, 'id': None})
    for tc in question.test_cases.all():
        if tc.is_hidden and not include_hidden:
            continue
        cases.append({'input_data': tc.input_data, 'expected_output': tc.expected_output,
                      'is_hidden': tc.is_hidden, 'id': tc.id})
    return cases


def judge_question(question, code, include_hidden=True):
    return judge(code, question_cases(question, include_hidden), driver_for(question),
                 question.time_limit_seconds, question.memory_limit_mb)


def public_payload(result, reveal_hidden=False):
    """Student-safe view of a JudgeResult: hidden cases expose only verdict + timing."""
    cases = []
    for c in result.cases:
        row = {'index': c.index, 'verdict': c.verdict, 'is_hidden': c.is_hidden,
               'time_ms': c.time_ms, 'memory_kb': c.memory_kb}
        if reveal_hidden or not c.is_hidden:
            row.update(input=c.stdin, expected=c.expected, stdout=c.stdout, stderr=c.stderr)
        cases.append(row)
    return {'status': result.verdict, 'passed_count': result.passed, 'total_count': result.total,
            'compile_output': result.compile_output, 'execution_time_ms': result.time_ms,
            'memory_kb': result.memory_kb, 'cases': cases}


def store_submission(student, question, code, result, kind='practice'):
    from .models import Submission, ExecutionResult
    sub = Submission.objects.create(
        student=student, question=question, kind=kind, code=code, language='java', status=result.verdict,
        result_detail=result.compile_output, passed_count=result.passed, total_count=result.total,
        execution_time_ms=result.time_ms, memory_kb=result.memory_kb)
    ExecutionResult.objects.bulk_create([
        ExecutionResult(submission=sub, test_case_id=c.test_case_id, index=c.index, is_hidden=c.is_hidden,
                        verdict=c.verdict, time_ms=c.time_ms, memory_kb=c.memory_kb,
                        stdout=c.stdout, stderr=c.stderr)
        for c in result.cases])
    return sub
