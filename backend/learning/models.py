import os
import uuid

from django.conf import settings
from django.db import models


class Topic(models.Model):
    """A unit of the Java curriculum. A topic with a `parent` is a subtopic."""
    DIFFICULTY = (('Beginner', 'Beginner'), ('Intermediate', 'Intermediate'), ('Advanced', 'Advanced'))

    parent = models.ForeignKey('self', null=True, blank=True, on_delete=models.CASCADE, related_name='subtopics')
    title = models.CharField(max_length=160)
    description = models.TextField(blank=True, default='')
    objectives = models.JSONField(default=list, blank=True)          # list[str]
    difficulty = models.CharField(max_length=12, choices=DIFFICULTY, default='Beginner')
    order = models.PositiveIntegerField(default=0, db_index=True)
    prerequisites = models.ManyToManyField('self', symmetrical=False, blank=True, related_name='unlocks')
    estimated_minutes = models.PositiveIntegerField(default=30)
    is_published = models.BooleanField(default=False, db_index=True)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['order', 'id']

    def __str__(self):
        return self.title

    @property
    def visible_to_students(self):
        return self.is_published and (self.parent_id is None or self.parent.is_published)


class Lesson(models.Model):
    topic = models.ForeignKey(Topic, on_delete=models.CASCADE, related_name='lessons')
    title = models.CharField(max_length=160)
    order = models.PositiveIntegerField(default=0)
    # Sanitised HTML from the rich-text editor: explanations, definitions, syntax,
    # code examples (<pre><code>) with expected output, images and diagrams.
    content = models.TextField(blank=True, default='')
    key_points = models.JSONField(default=list, blank=True)          # list[str]
    common_mistakes = models.JSONField(default=list, blank=True)     # list[str]
    is_published = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['order', 'id']

    def __str__(self):
        return self.title


def material_path(instance, filename):
    ext = os.path.splitext(filename)[1].lower()
    return f'materials/{uuid.uuid4().hex}{ext}'


class LearningMaterial(models.Model):
    KINDS = (('pdf', 'PDF'), ('image', 'Image / diagram'), ('notes', 'Notes'), ('link', 'Link'),
             ('inline', 'Inline lesson image'))

    topic = models.ForeignKey(Topic, null=True, blank=True, on_delete=models.CASCADE, related_name='materials')
    title = models.CharField(max_length=160)
    kind = models.CharField(max_length=10, choices=KINDS, default='pdf')
    file = models.FileField(upload_to=material_path, blank=True, null=True)
    original_name = models.CharField(max_length=255, blank=True, default='')
    size_bytes = models.PositiveIntegerField(default=0)
    url = models.URLField(blank=True, default='')
    is_published = models.BooleanField(default=True)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']


class StudentProgress(models.Model):
    """Topic-level learning progress for a student."""
    STATUS = (('in_progress', 'In progress'), ('completed', 'Completed'))

    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='topic_progress')
    topic = models.ForeignKey(Topic, on_delete=models.CASCADE, related_name='progress')
    status = models.CharField(max_length=12, choices=STATUS, default='in_progress')
    started_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    last_accessed_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['student', 'topic'], name='uniq_student_topic_progress')]


class LessonCompletion(models.Model):
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='lesson_completions')
    lesson = models.ForeignKey(Lesson, on_delete=models.CASCADE, related_name='completions')
    completed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['student', 'lesson'], name='uniq_student_lesson_completion')]
