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
    subject = models.CharField(max_length=80, blank=True, default='')      # any subject, not only Java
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
    # Question pool: faculty select many questions; each student is shown a random few of them.
    # 0 = show every selected question of that kind.
    mcq_pick = models.PositiveSmallIntegerField(default=0)
    coding_pick = models.PositiveSmallIntegerField(default=0)
    # Proctoring: the attempt must be taken in full-screen mode, and every integrity
    # violation (leaving full screen, switching tab/window, copy/paste...) is recorded.
    require_fullscreen = models.BooleanField(default=True)
    # After this many violations the attempt is closed and booked as malpractice (default: the
    # very first one). 0 = record only.
    max_violations = models.PositiveSmallIntegerField(default=1)
    # When true, students may review correct answers / explanations after submitting.
    allow_review = models.BooleanField(default=False)
    # Students see their marks and pass / fail only after faculty release the results.
    results_released = models.BooleanField(default=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-start_at']

    def __str__(self):
        return self.title

    def pool(self):
        """(all MCQ exam-questions, all coding exam-questions) in display order."""
        qs = list(self.exam_questions.all())
        return [q for q in qs if q.mcq_id], [q for q in qs if q.coding_id]

    def drawn_count(self, kind_questions, pick):
        return pick if 0 < pick < len(kind_questions) else len(kind_questions)

    @property
    def questions_per_student(self):
        mcqs, coding = self.pool()
        return self.drawn_count(mcqs, self.mcq_pick) + self.drawn_count(coding, self.coding_pick)

    @property
    def total_marks(self):
        """Marks each student is examined for. When a random subset is drawn, every question of that
        kind carries the same marks (checked on publish), so the total is the same for everyone."""
        total = Decimal('0')
        for questions, pick in zip(self.pool(), (self.mcq_pick, self.coding_pick)):
            n = self.drawn_count(questions, pick)
            total += sum((q.marks for q in questions), Decimal('0')) if n == len(questions) else questions[0].marks * n
        return total

    def draw_questions(self):
        """Exam-question ids for one student's attempt: a random subset per kind, MCQs first."""
        import random
        order = []
        for questions, pick in zip(self.pool(), (self.mcq_pick, self.coding_pick)):
            n = self.drawn_count(questions, pick)
            chosen = questions if n == len(questions) else sorted(random.sample(questions, n), key=lambda q: (q.order, q.id))
            if self.shuffle_questions:
                chosen = random.sample(chosen, len(chosen))
            order += [q.id for q in chosen]
        return order

    def pool_problem(self):
        """Why this examination's random selection is not valid yet, or ''."""
        for label, questions, pick in zip(('MCQ', 'coding'), self.pool(), (self.mcq_pick, self.coding_pick)):
            if pick > len(questions):
                return f'You asked to show {pick} {label} questions per student but selected only {len(questions)}.'
            if 0 < pick < len(questions) and len({q.marks for q in questions}) > 1:
                return (f'When students get a random {pick} of {len(questions)} {label} questions, all {label} questions '
                        f'must carry the same marks so every student is examined for the same total.')
        return ''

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


class ExamRetake(models.Model):
    """Faculty permission for one student to take an examination again, in its own time window.
    It works whatever the examination's own dates and attempt limit are, and is used up by one attempt."""
    exam = models.ForeignKey(Exam, on_delete=models.CASCADE, related_name='retakes')
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='exam_retakes')
    start_at = models.DateTimeField()
    end_at = models.DateTimeField()
    note = models.CharField(max_length=255, blank=True, default='')
    granted_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    # The attempt taken under this permission (empty until the student starts it).
    attempt = models.OneToOneField(ExamAttempt, null=True, blank=True, on_delete=models.SET_NULL, related_name='retake')

    class Meta:
        ordering = ['-created_at']

    def state(self, now=None):
        now = now or timezone.now()
        if self.attempt_id:
            return 'used'
        if now < self.start_at:
            return 'scheduled'
        return 'open' if now <= self.end_at else 'missed'

    @staticmethod
    def pending(student, exam=None):
        """Permissions not used yet and not past their window."""
        qs = ExamRetake.objects.filter(student=student, attempt__isnull=True, end_at__gte=timezone.now())
        return qs.filter(exam=exam) if exam is not None else qs


class ExamViolation(models.Model):
    """One recorded integrity violation during an attempt (the malpractice log)."""
    KINDS = (
        ('fullscreen_exit', 'Left full-screen mode (countdown started)'),
        ('fullscreen_timeout', 'Did not return to full screen within 5 seconds'),
        ('tab_switch', 'Switched tab or minimised the window'),
        ('window_blur', 'Switched to another window or application'),
        ('copy_paste', 'Tried to copy, cut or paste'),
        ('context_menu', 'Opened the right-click menu'),
        ('shortcut', 'Used a blocked keyboard shortcut'),
        ('multiple_tabs', 'Opened the examination in more than one tab'),
    )
    # Minor events are logged but do not count towards the limit. Leaving full screen (Esc) is minor as long
    # as the student returns before the countdown in the browser ends.
    COUNTED = {'fullscreen_timeout', 'tab_switch', 'window_blur', 'multiple_tabs'}
    # Books malpractice at once, however many violations the examination allows (unless it only records them).
    FINAL = {'fullscreen_timeout'}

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
    # Marks from the automatic check (test cases passed). Kept so a faculty review can be undone.
    auto_marks = models.DecimalField(max_digits=6, decimal_places=2, default=0)
    # How the automatic marks were reached: small slips corrected to test the logic, tests passed, near misses.
    auto_detail = models.JSONField(default=dict, blank=True)
    # Faculty review of a coding answer: when set, these marks replace the automatic ones.
    manual_marks = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    review_note = models.CharField(max_length=300, blank=True, default='')
    reviewed_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                    related_name='+')
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['attempt', 'exam_question'], name='uniq_attempt_answer')]

    @property
    def answered(self):
        return bool(self.selected_options) or bool(self.code.strip())
