from django.conf import settings
from django.db import models


class Topic(models.Model):
    """A Java topic used to organise coding challenges and MCQs. A topic with a `parent` is a subtopic."""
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
