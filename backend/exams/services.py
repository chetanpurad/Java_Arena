"""Exam lifecycle: starting attempts, saving answers, and server-side evaluation."""
import logging
import random
import threading
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.db import connection, transaction
from django.utils import timezone

from submissions import judge
from . import precheck
from .models import Exam, ExamAttempt, ExamRetake, StudentAnswer

log = logging.getLogger('javaarena.exams')
TWO = Decimal('0.01')


class ExamError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def start_attempt(exam: Exam, student):
    """Return the student's in-progress attempt, or create a new one if they are allowed to."""
    with transaction.atomic():
        attempts = list(ExamAttempt.objects.select_for_update().filter(exam=exam, student=student))
        current = next((a for a in attempts if a.status == 'in_progress'), None)
        if current and not current.expired:
            return current
        if current:
            finalize(current, auto=True)
        now = timezone.now()
        # A re-attempt granted by faculty has its own window and does not count against the attempt limit.
        retake = (ExamRetake.objects.select_for_update()
                  .filter(exam=exam, student=student, attempt__isnull=True, start_at__lte=now, end_at__gte=now)
                  .order_by('start_at').first())
        closes_at = retake.end_at if retake else exam.end_at
        if not retake:
            if exam.phase(now) != 'active':
                raise ExamError('This examination is not open right now.', 403)
            if len(attempts) >= exam.max_attempts:
                raise ExamError('You have used all your attempts for this examination.', 403)
        # Each student gets their own random draw from the question pool.
        order = exam.draw_questions()
        if not order:
            raise ExamError('This examination has no questions.', 409)
        deadline = min(now + timedelta(minutes=exam.duration_minutes), closes_at)
        attempt = ExamAttempt.objects.create(exam=exam, student=student,
                                             attempt_no=max((a.attempt_no for a in attempts), default=0) + 1,
                                             deadline_at=deadline, question_order=order, total_marks=exam.total_marks)
        if retake:
            retake.attempt = attempt
            retake.save(update_fields=['attempt'])
        return attempt


def _score_mcq(answer, eq, negative):
    correct = {o.id for o in eq.mcq.options.all() if o.is_correct}
    chosen = set(answer.selected_options or [])
    if not chosen:
        return None, Decimal('0')
    if chosen == correct:
        return True, eq.marks
    return False, -negative


def finalize(attempt: ExamAttempt, auto=False):
    """
    Close an attempt and evaluate it. Idempotent. MCQs are scored immediately;
    coding answers are judged against all (incl. hidden) test cases in the background.
    """
    with transaction.atomic():
        locked = ExamAttempt.objects.select_for_update().get(pk=attempt.pk)
        if locked.status != 'in_progress':
            return locked
        locked.status = 'auto_submitted' if auto else 'submitted'
        # An auto-submitted attempt is stamped with its deadline, never later.
        locked.submitted_at = min(timezone.now(), locked.deadline_at) if auto else timezone.now()
        locked.save(update_fields=['status', 'submitted_at'])
    attempt.status, attempt.submitted_at = locked.status, locked.submitted_at
    score_mcqs(locked)
    if locked.malpractice:
        # Zero marks whatever the code does: the result is final now, nothing has to be judged.
        _total(locked, evaluated=True)
        return locked
    # Start after the surrounding transaction (if any) commits so the worker sees the data.
    transaction.on_commit(
        lambda: threading.Thread(target=_evaluate_coding_thread, args=(locked.pk,), daemon=True).start())
    return locked


def score_mcqs(attempt):
    exam = attempt.exam
    eqs = {q.id: q for q in exam.exam_questions.select_related('mcq').prefetch_related('mcq__options')}
    answers = {a.exam_question_id: a for a in attempt.answers.all()}
    correct = wrong = 0
    scored = []
    for eq in eqs.values():
        if not eq.mcq_id:
            continue
        ans = answers.get(eq.id)
        if not ans:
            continue
        ans.is_correct, ans.awarded_marks = _score_mcq(ans, eq, exam.negative_marks)
        scored.append(ans)
        correct += ans.is_correct is True
        wrong += ans.is_correct is False
    # One database round trip for all of them: the database is on another computer.
    StudentAnswer.objects.bulk_update(scored, ['is_correct', 'awarded_marks'])
    attempt.mcq_correct, attempt.mcq_wrong = correct, wrong
    attempt.save(update_fields=['mcq_correct', 'mcq_wrong'])
    _total(attempt)


def _total(attempt, evaluated=False):
    total = sum((a.awarded_marks for a in attempt.answers.all()), Decimal('0'))
    attempt.score = max(total, Decimal('0')).quantize(TWO, rounding=ROUND_HALF_UP)
    attempt.passed = attempt.score >= attempt.exam.passing_marks
    if attempt.malpractice:
        # An attempt booked for malpractice scores zero and cannot pass.
        attempt.score, attempt.passed = Decimal('0.00'), False
    fields = ['score', 'passed']
    if evaluated:
        attempt.evaluated_at = timezone.now()
        fields.append('evaluated_at')
    attempt.save(update_fields=fields)


RULES = 2                         # version of the automatic marking rules below
NEAR_CREDIT = Decimal('0.8')      # share of a test's marks when only capital letters / spacing differ
SLIP_PENALTY = Decimal('0.1')     # share of the question's marks taken off for each small slip corrected
MAX_SLIPS = 3                     # more than this is not a "small mistake": faculty read the code instead


def _loose(text):
    """Output with capital letters and spacing ignored."""
    return ' '.join((text or '').lower().split())


def _is_near(verdict, stdout, expected):
    return verdict == 'Wrong Answer' and bool(_loose(stdout)) and _loose(stdout) == _loose(expected)


def _marks(full, passed, near, total, slips=0):
    if not total:
        return Decimal('0.00')
    share = (Decimal(passed) + NEAR_CREDIT * near) / Decimal(total)
    factor = max(Decimal('0'), Decimal('1') - SLIP_PENALTY * slips)
    return (full * share * factor).quantize(TWO, rounding=ROUND_HALF_UP)


def _repair_and_judge(question, code, compile_output):
    """
    The program does not compile. Correct up to MAX_SLIPS small slips, one at a time, and judge
    the corrected program. Returns (fixes, result); result is None when it still does not compile.
    """
    from . import repair
    fixes, result = [], None
    for _ in range(MAX_SLIPS):
        step = repair.suggest(code, compile_output)
        if not step:
            return fixes, None
        code = step[0]
        fixes.append(step[1])
        result = precheck.judge_code(question, code)
        if result.verdict != 'Compilation Error':
            return fixes, result
        compile_output = result.compile_output
    return fixes, None


def _auto_mark(ans, eq, result=None):
    """
    Automatic marks for one coding answer, written to ans.auto_marks / ans.auto_detail.
      - marks in proportion to the test cases passed;
      - a test whose output is right apart from capitals or spacing earns NEAR_CREDIT of its share;
      - a program that fails to compile only because of small slips is corrected, tested, and
        marked with SLIP_PENALTY taken off per slip.
    `result` is the fresh JudgeResult, or None to re-mark an answer judged earlier.
    """
    sub = ans.submission
    detail = {'rules': RULES, 'fixes': [], 'repaired': False}
    if (result.verdict if result else sub.status) == 'Compilation Error':
        fixes, fixed = _repair_and_judge(eq.coding, ans.code, result.compile_output if result else sub.result_detail)
        detail['fixes'] = fixes
        if fixed is None:
            ans.auto_marks, ans.auto_detail = Decimal('0.00'), detail
            return
        near = sum(1 for c in fixed.cases if _is_near(c.verdict, c.stdout, c.expected))
        detail.update(repaired=True, passed=fixed.passed, near=near, total=fixed.total, verdict=fixed.verdict)
        ans.auto_marks, ans.auto_detail = _marks(eq.marks, fixed.passed, near, fixed.total, len(fixes)), detail
        return
    if result:
        passed, total = result.passed, result.total
        near = sum(1 for c in result.cases if _is_near(c.verdict, c.stdout, c.expected))
    else:
        passed, total = sub.passed_count, sub.total_count
        near = sum(1 for r in sub.results.select_related('test_case')
                   if _is_near(r.verdict, r.stdout, r.test_case.expected_output if r.test_case else eq.coding.sample_output))
    detail.update(passed=passed, near=near, total=total)
    ans.auto_marks, ans.auto_detail = _marks(eq.marks, passed, near, total), detail


def evaluate_coding(attempt):
    """Judge every coding answer and give it automatic marks (see _auto_mark for the rules)."""
    eqs = (attempt.exam.exam_questions.filter(coding__isnull=False)
           .select_related('coding').prefetch_related('coding__test_cases', 'coding__code_templates'))
    answers = {a.exam_question_id: a for a in attempt.answers.select_related('submission')}
    complete = True
    for eq in eqs:
        ans = answers.get(eq.id)
        if not ans or not ans.code.strip():
            continue
        if ans.submission_id and (ans.auto_detail or {}).get('rules') == RULES:
            continue                                   # already judged and marked under the current rules
        try:
            if ans.submission_id:
                _auto_mark(ans, eq)                    # judged before these rules existed: mark it again
            else:
                result = precheck.judge_code(eq.coding, ans.code)      # often judged already, during the examination
                ans.submission = judge.store_submission(attempt.student, eq.coding, ans.code, result, kind='exam')
                ans.is_correct = result.verdict == 'Accepted'
                _auto_mark(ans, eq, result)
        except judge.RunnerUnavailable:
            log.error('Runner unavailable while evaluating attempt %s', attempt.pk)
            complete = False
            if ans.submission_id:                      # keep what was judged; the small-slip check runs next time
                ans.save(update_fields=['submission', 'is_correct'])
            continue
        # Marks given by faculty on review are never overwritten by the automatic check.
        ans.awarded_marks = ans.auto_marks if ans.manual_marks is None else ans.manual_marks
        ans.save(update_fields=['submission', 'is_correct', 'auto_marks', 'auto_detail', 'awarded_marks'])
    attempt.refresh_from_db(fields=['malpractice'])        # faculty may have booked it in the meantime
    _total(attempt, evaluated=complete or attempt.malpractice)
    return complete


_evaluating = set()
_lock = threading.Lock()


def _evaluate_coding_thread(attempt_id):
    with _lock:
        if attempt_id in _evaluating:
            return
        _evaluating.add(attempt_id)
    try:
        judge.set_context(patient=True)      # evaluation waits its turn; it is never turned away as "busy"
        attempt = ExamAttempt.objects.select_related('exam', 'student').get(pk=attempt_id)
        if attempt.malpractice:
            _total(attempt, evaluated=True)
        else:
            evaluate_coding(attempt)
    except Exception:
        log.exception('Evaluation failed for attempt %s', attempt_id)
    finally:
        with _lock:
            _evaluating.discard(attempt_id)
        connection.close()


def ensure_evaluated(attempt):
    """Re-trigger evaluation for a closed attempt that is still pending (e.g. the server was restarted)."""
    if (attempt.status != 'in_progress' and attempt.evaluated_at is None and attempt.pk not in _evaluating
            and attempt.submitted_at and attempt.submitted_at < timezone.now() - timedelta(seconds=20)):
        transaction.on_commit(
            lambda: threading.Thread(target=_evaluate_coding_thread, args=(attempt.pk,), daemon=True).start())


def close_expired(queryset):
    """Finalize in-progress attempts whose server deadline has passed."""
    for attempt in queryset.filter(status='in_progress', deadline_at__lt=timezone.now()).select_related('exam'):
        finalize(attempt, auto=True)


def record_violation(attempt, kind, ip=None):
    """
    Log an integrity violation. The decision to close the attempt is made here, on the
    server: once the counted violations reach the examination's limit the attempt is
    auto-submitted and booked as malpractice.
    Returns (count, limit, terminated).
    """
    from .models import ExamViolation
    exam = attempt.exam
    if attempt.status != 'in_progress':
        return attempt.tab_switch_count, exam.max_violations, attempt.malpractice
    counted = kind in ExamViolation.COUNTED
    with transaction.atomic():
        locked = ExamAttempt.objects.select_for_update().get(pk=attempt.pk)
        # Collapse bursts: one physical action often fires several browser events.
        recent = locked.violations.filter(counted=True, created_at__gte=timezone.now() - timedelta(seconds=2)).exists()
        if counted and recent and kind not in ExamViolation.FINAL:
            return locked.tab_switch_count, exam.max_violations, False
        ExamViolation.objects.create(attempt=locked, kind=kind, counted=counted, ip_address=ip)
        if counted:
            locked.tab_switch_count += 1
            locked.save(update_fields=['tab_switch_count'])
        count = locked.tab_switch_count
    terminated = bool(exam.max_violations) and (count >= exam.max_violations or kind in ExamViolation.FINAL)
    if terminated:
        ExamAttempt.objects.filter(pk=attempt.pk).update(
            malpractice=True,
            malpractice_note=f'Closed automatically: {ExamViolation(kind=kind).get_kind_display()}.')
        finalize(attempt, auto=True)
    return count, exam.max_violations, terminated


def _first_compile_error(output):
    for line in (output or '').splitlines():
        if 'error:' in line:
            return line.split('error:', 1)[1].strip()[:200]
    return ''


def analyse_answer(ans, eq):
    """
    What the automatic check found in one coding answer and how its automatic marks were
    reached, in words faculty can act on.
    """
    full = eq.marks
    out = {'state': 'empty', 'passed': 0, 'total': 0, 'near': 0, 'compile_error': '', 'error_count': 0,
           'suggested_marks': Decimal('0.00'), 'points': [], 'cases': []}
    if not ans or not ans.code.strip():
        out['points'].append('Nothing was written for this question.')
        return out
    sub = ans.submission
    if not sub:
        out['state'] = 'pending'
        out['suggested_marks'] = None
        out['points'].append('The code was not checked, because this attempt is booked for malpractice and has zero marks.'
                             if ans.attempt.malpractice else
                             'The code has not been checked yet. Use "Re-evaluate" at the top of this page.')
        return out
    out['total'] = sub.total_count
    detail = ans.auto_detail or {}
    out['fixes'] = detail.get('fixes', [])
    if sub.status == 'Compilation Error':
        out['compile_error'] = _first_compile_error(sub.result_detail)
        out['compile_output'] = sub.result_detail[:4000]
        count = sub.result_detail.count('error:')
        out['error_count'] = count
        if detail.get('repaired'):
            n = len(out['fixes'])
            out.update(state='repaired', passed=detail.get('passed', 0), near=detail.get('near', 0),
                       total=detail.get('total', 0), suggested_marks=ans.auto_marks)
            out['points'].append('As written, the program does not compile.')
            out['points'].append(
                f'{n} small mistake{"" if n == 1 else "s"} {"was" if n == 1 else "were"} corrected automatically '
                f'to test the logic: {"; ".join(out["fixes"])}.')
            out['points'].append(
                f'With {"that correction" if n == 1 else "those corrections"} it passed {out["passed"]} of {out["total"]} test cases'
                + (f', and {out["near"]} more differed only in capital letters or spacing' if out['near'] else '') + '.')
            out['points'].append(
                f'Automatic marks: the marks for those test cases, less {int(SLIP_PENALTY * 100)}% of the question for each small mistake.')
            return out
        out['state'] = 'compile_error'
        out['suggested_marks'] = None
        out['points'].append(
            'The program does not compile and the mistake is not one the system can safely correct, '
            'so no test could run and the automatic mark is 0.'
            + (f' There {"is" if count == 1 else "are"} only {count} compiler error{"" if count == 1 else "s"}.'
               if 0 < count <= 2 else f' The compiler reported {count} errors.' if count else ''))
        out['points'].append('Read the code and give marks for the logic that is correct.')
        return out
    sample_expected = eq.coding.sample_output
    near = 0
    for r in sub.results.select_related('test_case'):
        expected = r.test_case.expected_output if r.test_case else sample_expected
        kind = 'pass' if r.verdict == 'Accepted' else 'fail'
        if _is_near(r.verdict, r.stdout, expected):
            kind = 'near'
            near += 1
        out['cases'].append({'index': r.index, 'verdict': r.verdict, 'kind': kind, 'is_hidden': r.is_hidden,
                             'input': r.test_case.input_data if r.test_case else eq.coding.sample_input,
                             'expected': expected, 'stdout': r.stdout, 'stderr': r.stderr[:600]})
    passed, total = sub.passed_count, sub.total_count
    out.update(passed=passed, near=near, state='accepted' if sub.status == 'Accepted' else 'partial')
    out['suggested_marks'] = _marks(full, passed, near, total)
    if sub.status == 'Accepted':
        out['points'].append('All test cases passed.')
        return out
    out['points'].append(f'{passed} of {total} test cases passed.')
    if near:
        out['points'].append(
            f'{near} more test case{"" if near == 1 else "s"} printed the right answer but with different capital letters '
            f'or spacing. The logic is correct, so each of these earns {int(NEAR_CREDIT * 100)}% of its share automatically.')
    other = total - passed - near
    slow = sum(1 for c in out['cases'] if c['verdict'] == 'Time Limit Exceeded')
    crashed = sum(1 for c in out['cases'] if c['verdict'] == 'Runtime Error')
    if slow:
        out['points'].append(f'{slow} test case{"" if slow == 1 else "s"} ran out of time (possibly an endless loop).')
    if crashed:
        out['points'].append(f'{crashed} test case{"" if crashed == 1 else "s"} crashed while running.')
    if other - slow - crashed > 0:
        n = other - slow - crashed
        out['points'].append(f'{n} test case{"" if n == 1 else "s"} printed a wrong answer.')
    return out


def review_answer(ans, marks, note, by):
    """Faculty marks for one coding answer. `marks=None` goes back to the automatic marks."""
    ans.manual_marks = marks
    ans.review_note = (note or '')[:300] if marks is not None else ''
    ans.reviewed_by = by if marks is not None else None
    ans.reviewed_at = timezone.now() if marks is not None else None
    ans.awarded_marks = ans.auto_marks if marks is None else marks
    ans.save(update_fields=['manual_marks', 'review_note', 'reviewed_by', 'reviewed_at', 'awarded_marks'])
    _total(ans.attempt)
    return ans


def withheld_submission_ids(student):
    """Judged exam code whose examination results are not released yet: hidden from the student."""
    return list(StudentAnswer.objects.filter(attempt__student=student, attempt__exam__results_released=False,
                                             submission__isnull=False).values_list('submission_id', flat=True))


def rescore(attempt):
    """Recompute the total after a malpractice booking is made. Zero marks are final, so nothing is left to evaluate."""
    _total(attempt, evaluated=attempt.malpractice and attempt.status != 'in_progress' and attempt.evaluated_at is None)


def save_answer(attempt, exam_question, data):
    if not attempt.accepts_answers:
        raise ExamError('Time is up. This attempt no longer accepts answers.', 409)
    if exam_question.id not in attempt.question_order:
        raise ExamError('This question is not part of your examination.', 404)   # not in this student's draw
    ans, _ = StudentAnswer.objects.get_or_create(attempt=attempt, exam_question=exam_question)
    if exam_question.mcq_id and 'selected_options' in data:
        valid = set(exam_question.mcq.options.values_list('id', flat=True))
        chosen = [o for o in (data.get('selected_options') or []) if isinstance(o, int) and o in valid]
        if not exam_question.mcq.allow_multiple:
            chosen = chosen[:1]
        ans.selected_options = sorted(set(chosen))
    if exam_question.coding_id and 'code' in data:
        code = data.get('code') or ''
        if not isinstance(code, str) or len(code.encode('utf-8')) > 64 * 1024:
            raise ExamError('Source code is too large (limit 64 KB).')
        ans.code = code
    if 'marked_for_review' in data:
        ans.marked_for_review = bool(data['marked_for_review'])
    ans.save()
    if exam_question.coding_id and 'code' in data:
        precheck.note(ans)
    return ans
