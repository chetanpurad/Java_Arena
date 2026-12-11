"""Exam lifecycle: starting attempts, saving answers, and server-side evaluation."""
import logging
import random
import threading
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.db import connection, transaction
from django.utils import timezone

from submissions import judge
from .models import Exam, ExamAttempt, StudentAnswer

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
        if exam.phase(now) != 'active':
            raise ExamError('This examination is not open right now.', 403)
        if len(attempts) >= exam.max_attempts:
            raise ExamError('You have used all your attempts for this examination.', 403)
        # Each student gets their own random draw from the question pool.
        order = exam.draw_questions()
        if not order:
            raise ExamError('This examination has no questions.', 409)
        deadline = min(now + timedelta(minutes=exam.duration_minutes), exam.end_at)
        return ExamAttempt.objects.create(exam=exam, student=student, attempt_no=len(attempts) + 1,
                                          deadline_at=deadline, question_order=order,
                                          total_marks=exam.total_marks)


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
    # Start after the surrounding transaction (if any) commits so the worker sees the data.
    transaction.on_commit(
        lambda: threading.Thread(target=_evaluate_coding_thread, args=(locked.pk,), daemon=True).start())
    return locked


def score_mcqs(attempt):
    exam = attempt.exam
    eqs = {q.id: q for q in exam.exam_questions.select_related('mcq').prefetch_related('mcq__options')}
    answers = {a.exam_question_id: a for a in attempt.answers.all()}
    correct = wrong = 0
    for eq in eqs.values():
        if not eq.mcq_id:
            continue
        ans = answers.get(eq.id)
        if not ans:
            continue
        ans.is_correct, ans.awarded_marks = _score_mcq(ans, eq, exam.negative_marks)
        ans.save(update_fields=['is_correct', 'awarded_marks'])
        correct += ans.is_correct is True
        wrong += ans.is_correct is False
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


def evaluate_coding(attempt):
    """Judge every coding answer. Partial credit = marks x (passed test cases / total)."""
    eqs = (attempt.exam.exam_questions.filter(coding__isnull=False)
           .select_related('coding').prefetch_related('coding__test_cases', 'coding__code_templates'))
    answers = {a.exam_question_id: a for a in attempt.answers.all()}
    complete = True
    for eq in eqs:
        ans = answers.get(eq.id)
        if not ans or not ans.code.strip() or ans.submission_id:
            continue
        try:
            result = judge.judge_question(eq.coding, ans.code, include_hidden=True)
        except judge.RunnerUnavailable:
            log.error('Runner unavailable while evaluating attempt %s', attempt.pk)
            complete = False
            continue
        sub = judge.store_submission(attempt.student, eq.coding, ans.code, result, kind='exam')
        ratio = Decimal(result.passed) / Decimal(result.total) if result.total else Decimal('0')
        ans.submission = sub
        ans.is_correct = result.verdict == 'Accepted'
        ans.awarded_marks = (eq.marks * ratio).quantize(TWO, rounding=ROUND_HALF_UP)
        ans.save(update_fields=['submission', 'is_correct', 'awarded_marks'])
    _total(attempt, evaluated=complete)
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
        evaluate_coding(ExamAttempt.objects.select_related('exam', 'student').get(pk=attempt_id))
    except Exception:
        log.exception('Evaluation failed for attempt %s', attempt_id)
    finally:
        with _lock:
            _evaluating.discard(attempt_id)
        connection.close()


def ensure_evaluated(attempt):
    """Re-trigger evaluation for a closed attempt that is still pending (e.g. runner was down)."""
    if attempt.status != 'in_progress' and attempt.evaluated_at is None:
        threading.Thread(target=_evaluate_coding_thread, args=(attempt.pk,), daemon=True).start()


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
        if counted and recent:
            return locked.tab_switch_count, exam.max_violations, False
        ExamViolation.objects.create(attempt=locked, kind=kind, counted=counted, ip_address=ip)
        if counted:
            locked.tab_switch_count += 1
            locked.save(update_fields=['tab_switch_count'])
        count = locked.tab_switch_count
    terminated = bool(exam.max_violations) and count >= exam.max_violations
    if terminated:
        ExamAttempt.objects.filter(pk=attempt.pk).update(
            malpractice=True,
            malpractice_note=f'Closed automatically: {ExamViolation(kind=kind).get_kind_display()}.')
        finalize(attempt, auto=True)
    return count, exam.max_violations, terminated


def rescore(attempt):
    """Recompute the total after a malpractice booking is made or cleared."""
    _total(attempt)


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
    return ans
