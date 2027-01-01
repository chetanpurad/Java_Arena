"""
Checks examination code while the student is still writing, so that marks are ready at submission.

Judging a program needs real Java and the server runs one program at a time. Doing all of it after a
class submits together means a long queue. During the examination the server has little to do (Run Code
works in the students' browsers), so a single background thread judges saved code that has not changed
for a while. Evaluation after submission then finds the result here instead of running Java again.

A result is only ever reused for exactly the same code, question and test cases. Nothing found here is
shown to anyone or stored with the attempt before it is submitted. Results live in memory: after a
restart, evaluation simply runs the program itself.
"""
import collections
import hashlib
import json
import logging
import threading
import time

from django.conf import settings
from django.db import connection, transaction

from submissions import judge

log = logging.getLogger('javaarena.exams')

QUIET_SECONDS = 15                # code must be unchanged this long before it is worth checking
AGAIN_SECONDS = 45                # at most one check of the same answer in this time
MAX_BYTES = 12 * 1024 * 1024      # the free plan has little memory

_lock = threading.Lock()
_results = collections.OrderedDict()      # key -> (JudgeResult, size); oldest first
_size = 0
_busy = {}                                # key -> Event, while that program is being judged
_drafts = {}                              # answer id -> when it may be checked
_checked = {}                             # answer id -> when it was last checked
_worker = None


def _key(question, code):
    about = [question.id, code, judge.driver_for(question), question.time_limit_seconds, question.memory_limit_mb,
             [[c['id'], c['input_data'], c['expected_output'], c['is_hidden']] for c in judge.question_cases(question)]]
    return hashlib.sha256(json.dumps(about).encode()).hexdigest()


def _keep(key, result):
    global _size
    size = 500 + sum(300 + len(c.stdout) + len(c.stderr) for c in result.cases) + len(result.compile_output)
    with _lock:
        if key in _results:
            return
        _results[key] = (result, size)
        _size += size
        while _size > MAX_BYTES:
            _size -= _results.popitem(last=False)[1][1]


def judge_code(question, code):
    """Like judge.judge_question with all test cases, but the same program is never run twice."""
    key = _key(question, code)
    while True:
        with _lock:
            if key in _results:
                _results.move_to_end(key)
                return _results[key][0]
            other = _busy.get(key)
            if other is None:
                mine = _busy[key] = threading.Event()
                break
        other.wait(600)                   # being judged right now: use that result (or try ourselves if it failed)
    try:
        result = judge.judge_question(question, code, include_hidden=True)
        if result.verdict != 'Internal Error':
            _keep(key, result)
        return result
    finally:
        with _lock:
            _busy.pop(key, None)
        mine.set()


def clear():
    """Forget everything (used by tests)."""
    global _size
    with _lock:
        _results.clear()
        _drafts.clear()
        _checked.clear()
        _size = 0


def note(answer):
    """A coding answer was saved: check it once the student has stopped changing it."""
    if settings.PRECHECK_EXAM_CODE and answer.code.strip():
        transaction.on_commit(lambda: _note(answer.pk))


def _note(answer_id):
    global _worker
    with _lock:
        now = time.monotonic()
        _drafts[answer_id] = max(now + QUIET_SECONDS, _checked.get(answer_id, -AGAIN_SECONDS) + AGAIN_SECONDS)
        if _worker is None:
            _worker = threading.Thread(target=_work, daemon=True)
            _worker.start()


def check(answer_id):
    """Judge one answer of an examination in progress. Returns False when there was nothing to do."""
    from . import services
    from .models import StudentAnswer
    ans = (StudentAnswer.objects.select_related('attempt', 'exam_question__coding')
           .prefetch_related('exam_question__coding__test_cases', 'exam_question__coding__code_templates')
           .filter(pk=answer_id, attempt__status='in_progress').first())
    if not ans or not ans.code.strip() or not ans.exam_question.coding_id:
        return False
    question = ans.exam_question.coding
    result = judge_code(question, ans.code)
    if result.verdict == 'Compilation Error':
        services._repair_and_judge(question, ans.code, result.compile_output)
    return True


def _next():
    """The answer that has been left alone longest, if its time has come."""
    with _lock:
        if not _drafts:
            return None
        answer_id = min(_drafts, key=_drafts.get)
        if _drafts[answer_id] > time.monotonic():
            return None
        del _drafts[answer_id]
        _checked[answer_id] = time.monotonic()
        if len(_checked) > 5000:
            _checked.clear()
        return answer_id


def _server_is_busy():
    """Submitted examinations and students who are waiting for a run always come first."""
    from submissions import local_runner
    from . import services
    queue = local_runner.queue_status()
    return bool(services._evaluating) or queue['waiting'] > 0 or queue['running'] > 0


def _work():
    global _worker
    judge.set_context(patient=True)
    idle_since = time.monotonic()
    while True:
        took = 0
        answer_id = None if _server_is_busy() else _next()
        if answer_id is not None:
            began = idle_since = time.monotonic()
            try:
                check(answer_id)
            except judge.RunnerUnavailable:
                log.warning('Runner unavailable; answer %s will be checked after submission.', answer_id)
            except Exception:
                log.exception('Early check failed for answer %s', answer_id)
            took = time.monotonic() - began
        with _lock:
            if _drafts:
                idle_since = time.monotonic()
            elif time.monotonic() - idle_since > 60:
                _worker = None            # no examination is running
                break
        if answer_id is None:
            connection.close()
        # Leave at least a third of the (small) processor for the website itself.
        time.sleep(min(10, max(1, took / 2)))
    connection.close()
