from django.conf import settings
from django.db import models

DIFFICULTY_CHOICES = (('Easy', 'Easy'), ('Medium', 'Medium'), ('Hard', 'Hard'))


class Question(models.Model):
    """A Java coding problem (CodeArena's original `Question`, extended)."""
    DIFFICULTY_CHOICES = DIFFICULTY_CHOICES

    title = models.CharField(max_length=200)
    description = models.TextField()                                  # problem statement
    input_format = models.TextField(blank=True, default='')
    output_format = models.TextField(blank=True, default='')
    constraints = models.TextField(blank=True, default='')
    sample_input = models.TextField(blank=True, default='')
    sample_output = models.TextField(blank=True, default='')
    sample_explanation = models.TextField(blank=True, default='')
    difficulty = models.CharField(max_length=10, choices=DIFFICULTY_CHOICES, default='Easy', db_index=True)
    # Marks are not stored on a question: they are given per examination (ExamQuestion.marks).
    topic = models.ForeignKey('learning.Topic', null=True, blank=True, on_delete=models.SET_NULL,
                              related_name='coding_problems')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='questions')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    # Per-test-case execution limits enforced by the isolated runner.
    time_limit_seconds = models.PositiveIntegerField(default=5)
    memory_limit_mb = models.PositiveIntegerField(default=256)
    # Published flag: only active problems appear in the student challenge library.
    is_active = models.BooleanField(default=True, db_index=True)
    # Practice-library visibility. Exam-only problems stay out of the library.
    in_library = models.BooleanField(default=True)
    # 'code'  : the student writes the program.
    # 'debug' : "Debug the code" - the program is already written (the starter code) but contains
    #           bugs; the student has to find and fix them. Judged with test cases like any problem.
    kind = models.CharField(max_length=10, choices=[('code', 'Write the code'), ('debug', 'Debug the code')],
                            default='code', db_index=True)
    bug_count = models.PositiveSmallIntegerField(default=0)           # debug: how many bugs are hidden (0 = not told)
    hints = models.JSONField(default=list, blank=True)                # clues a student may reveal in practice (never in exams)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return self.title


class TestCase(models.Model):
    question = models.ForeignKey(Question, related_name='test_cases', on_delete=models.CASCADE)
    input_data = models.TextField(blank=True, default='')
    expected_output = models.TextField()
    # Hidden cases (input AND expected output) are never serialised to students.
    is_hidden = models.BooleanField(default=False)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['order', 'id']

    def __str__(self):
        return f'TestCase for {self.question.title}'


class CodeTemplate(models.Model):
    """
    LeetCode-style templates: the student sees and edits `starter_code`; on
    run/submit the backend splices it into the hidden `driver_code` at the
    {{USER_CODE}} marker. Problems without a driver are full stdin/stdout programs.
    Keyed by language so more languages can be enabled later; only Java is enabled.
    """
    LANGUAGE_CHOICES = (('java', 'Java'),)

    question = models.ForeignKey(Question, related_name='code_templates', on_delete=models.CASCADE)
    language = models.CharField(max_length=20, default='java')
    starter_code = models.TextField(blank=True, default='')
    driver_code = models.TextField(blank=True, default='')

    class Meta:
        unique_together = ('question', 'language')


class MCQQuestion(models.Model):
    statement = models.TextField()
    code_snippet = models.TextField(blank=True, default='')           # optional Java snippet shown with the question
    explanation = models.TextField(blank=True, default='')            # confidential until review is allowed
    difficulty = models.CharField(max_length=10, choices=DIFFICULTY_CHOICES, default='Easy', db_index=True)
    topic = models.ForeignKey('learning.Topic', null=True, blank=True, on_delete=models.SET_NULL,
                              related_name='mcq_questions')
    subject = models.CharField(max_length=80, blank=True, default='', db_index=True)      # MCQs can be for any subject
    allow_multiple = models.BooleanField(default=False)               # multiple-answer question
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return self.statement[:60]


class MCQOption(models.Model):
    question = models.ForeignKey(MCQQuestion, related_name='options', on_delete=models.CASCADE)
    text = models.TextField()
    is_correct = models.BooleanField(default=False)                   # confidential
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['order', 'id']
