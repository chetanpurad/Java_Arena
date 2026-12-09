from django.conf import settings
from django.db import models

from questions.models import Question, TestCase

VERDICTS = ['Accepted', 'Wrong Answer', 'Compilation Error', 'Runtime Error',
            'Time Limit Exceeded', 'Memory Limit Exceeded', 'Internal Error']


class Submission(models.Model):
    STATUS_CHOICES = tuple((v, v) for v in ['Pending'] + VERDICTS)
    KIND_CHOICES = (('practice', 'Practice'), ('exam', 'Examination'))

    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='submissions')
    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name='submissions')
    kind = models.CharField(max_length=10, choices=KIND_CHOICES, default='practice', db_index=True)
    code = models.TextField()
    language = models.CharField(max_length=20, default='java')
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default='Pending', db_index=True)
    result_detail = models.TextField(blank=True, default='')      # compiler output / summary
    passed_count = models.IntegerField(default=0)
    total_count = models.IntegerField(default=0)
    execution_time_ms = models.PositiveIntegerField(default=0)    # slowest test case
    memory_kb = models.PositiveIntegerField(default=0)            # peak across test cases
    submitted_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-submitted_at']
        indexes = [models.Index(fields=['student', 'question', 'status'])]

    def __str__(self):
        return f'{self.student_id} - {self.question_id} - {self.status}'


class ExecutionResult(models.Model):
    """Outcome of one test case within a submission."""
    submission = models.ForeignKey(Submission, on_delete=models.CASCADE, related_name='results')
    test_case = models.ForeignKey(TestCase, null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    index = models.PositiveIntegerField()
    is_hidden = models.BooleanField(default=False)
    verdict = models.CharField(max_length=24)
    time_ms = models.PositiveIntegerField(default=0)
    memory_kb = models.PositiveIntegerField(default=0)
    stdout = models.TextField(blank=True, default='')
    stderr = models.TextField(blank=True, default='')

    class Meta:
        ordering = ['index']
