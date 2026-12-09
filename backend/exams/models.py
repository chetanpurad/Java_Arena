from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from questions.models import MCQQuestion, Question


class Exam(models.Model):
    STATUS = (('draft', 'Draft'), ('published', 'Published'))

    title = models.CharField(max_length=200)
    instructions = models.TextField(blank=True, default='')
    # Audience: semester/section group (blank = any) and/or explicitly assigned students.
    semester = models.PositiveSmallIntegerField(null=True, blank=True)
    section = models.CharField(max_length=5, blank=True, default='')
    start_at = models.DateTimeField()
    end_at = models.DateTimeField()
    duration_minutes = models.PositiveIntegerField(default=60)
    passing_marks = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    shuffle_questions = models.BooleanField(default=False)
    # Marks deducted for each wrong MCQ answer (0 = no negative marking).
    negative_marks = models.DecimalField(max_digits=5, decimal_places=2, default=0)
    max_attempts = models.PositiveSmallIntegerField(default=1)
    status = models.CharField(max_length=10, choices=STATUS, default='draft', db_index=True)
    # Proctoring: the attempt must be taken in full-screen mode, and every integrity
    # violation (leaving full screen, switching tab/window, copy/paste...) is recorded.
    require_fullscreen = models.BooleanField(default=True)
    # After this many violations the attempt is closed and booked as malpractice (default: the
    # very first one). 0 = record only.
    max_violations = models.PositiveSmallIntegerField(default=1)
    # When true, students may review correct answers / explanations after submitting.
    allow_review = models.BooleanField(default=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-start_at']

    def __str__(self):
        return self.title

    @property
    def total_marks(self):
        return sum((q.marks for q in self.exam_questions.all()), Decimal('0'))

    @property
    def kind(self):
        kinds = {('mcq' if q.mcq_id else 'coding') for q in self.exam_questions.all()}
        return 'mixed' if len(kinds) > 1 else (kinds.pop() if kinds else 'empty')

    def phase(self, now=None):
        now = now or timezone.now()
        if self.status != 'published':
            return 'draft'
        if now < self.start_at:
            return 'upcoming'
        return 'active' if now <= self.end_at else 'completed'

    @staticmethod
    def visible_to(student):
        """Published exams this student is eligible for."""
        group = (Q(semester__isnull=True) | Q(semester=student.semester)) & (Q(section='') | Q(section__iexact=student.section))
        return Exam.objects.filter(status='published').filter(
            Q(assignments__student=student) | (Q(assignments__isnull=True) & group)).distinct()


class ExamQuestion(models.Model):
    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name='exam_questions')
    mcq = models.ForeignKey(MCQQuestion, null=True, blank=True, on_delete=models.PROTECT, related_name='+')
    coding = models.ForeignKey(Question, null=True, blank=True, on_delete=models.PROTECT, related_name='+')
    order = models.PositiveIntegerField(default=0)
    marks = models.DecimalField(max_digits=6, decimal_places=2, default=1)

    class Meta:
        ordering = ['order', 'id']
        constraints = [
            models.CheckConstraint(
                check=(Q(mcq__isnull=False) & Q(coding__isnull=True)) | (Q(mcq__isnull=True) & Q(coding__isnull=False)),
                name='exam_question_exactly_one_kind'),
        ]


class ExamAssignment(models.Model):
    """Explicitly selected students. If an exam has any, only they may take it."""
    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name='assignments')
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='exam_assignments')

    class Meta:
        constraints = [models.UniqueConstraint(fields=['exam', 'student'], name='uniq_exam_assignment')]


class ExamAttempt(models.Model):
    """One sitting of an exam. Also holds the evaluated result."""
    STATUS = (('in_progress', 'In progress'), ('submitted', 'Submitted'), ('auto_submitted', 'Auto-submitted'))

    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name='attempts')
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='exam_attempts')
    attempt_no = models.PositiveSmallIntegerField(default=1)
    status = models.CharField(max_length=15, choices=STATUS, default='in_progress', db_index=True)
    started_at = models.DateTimeField(auto_now_add=True)
    # Server-side deadline = min(started + duration, exam.end_at). The browser timer is only a display.
    deadline_at = models.DateTimeField()
    submitted_at = models.DateTimeField(null=True, blank=True)
    question_order = models.JSONField(default=list)              # ExamQuestion ids in this student's order
    tab_switch_count = models.PositiveIntegerField(default=0)     # total integrity violations recorded
    # Booked for malpractice: set by the server when the violation limit is reached, or by faculty.
    malpractice = models.BooleanField(default=False, db_index=True)
    malpractice_note = models.CharField(max_length=255, blank=True, default='')

    # Result (written only by server-side evaluation)
    score = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    total_marks = models.DecimalField(max_digits=7, decimal_places=2, default=0)
    passed = models.BooleanField(default=False)
    mcq_correct = models.PositiveIntegerField(default=0)
    mcq_wrong = models.PositiveIntegerField(default=0)
    evaluated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-started_at']
        constraints = [models.UniqueConstraint(fields=['exam', 'student', 'attempt_no'], name='uniq_exam_attempt')]

    GRACE = timedelta(seconds=20)   # tolerance for the final autosave / network latency

    @property
    def expired(self):
        return timezone.now() > self.deadline_at

    @property
    def accepts_answers(self):
        return self.status == 'in_progress' and timezone.now() <= self.deadline_at + self.GRACE


class ExamViolation(models.Model):
    """One recorded integrity violation during an attempt (the malpractice log)."""
    KINDS = (
        ('fullscreen_exit', 'Left full-screen mode'),
        ('tab_switch', 'Switched tab or minimised the window'),
        ('window_blur', 'Switched to another window or application'),
        ('copy_paste', 'Tried to copy, cut or paste'),
        ('context_menu', 'Opened the right-click menu'),
        ('shortcut', 'Used a blocked keyboard shortcut'),
        ('multiple_tabs', 'Opened the examination in more than one tab'),
    )
    # Minor events are logged but do not count towards the limit.
    COUNTED = {'fullscreen_exit', 'tab_switch', 'window_blur', 'multiple_tabs'}

    attempt = models.ForeignKey(ExamAttempt, on_delete=models.CASCADE, related_name='violations')
    kind = models.CharField(max_length=20, choices=KINDS)
    counted = models.BooleanField(default=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']


class StudentAnswer(models.Model):
    attempt = models.ForeignKey(ExamAttempt, on_delete=models.CASCADE, related_name='answers')
    exam_question = models.ForeignKey(ExamQuestion, on_delete=models.CASCADE, related_name='answers')
    selected_options = models.JSONField(default=list, blank=True)    # MCQOption ids
    code = models.TextField(blank=True, default='')
    marked_for_review = models.BooleanField(default=False)
    saved_at = models.DateTimeField(auto_now=True)

    # Evaluation (server-side only)
    is_correct = models.BooleanField(null=True)
    awarded_marks = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    submission = models.ForeignKey('submissions.Submission', null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name='+')

    class Meta:
        constraints = [models.UniqueConstraint(fields=['attempt', 'exam_question'], name='uniq_attempt_answer')]

    @property
    def answered(self):
        return bool(self.selected_options) or bool(self.code.strip())
