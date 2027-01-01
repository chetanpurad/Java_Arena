import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.utils import timezone


def hash_token(raw: str) -> str:
    """Tokens (reset / invite) are stored only as SHA-256 digests."""
    return hashlib.sha256(raw.encode('utf-8')).hexdigest()


class Department(models.Model):
    name = models.CharField(max_length=120, unique=True)
    code = models.CharField(max_length=20, unique=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class User(AbstractUser):
    ROLE_CHOICES = (
        ('admin', 'Admin'),
        ('faculty', 'Faculty'),
        ('student', 'Student'),
    )

    role = models.CharField(max_length=10, choices=ROLE_CHOICES, default='student', db_index=True)

    # Legacy CodeArena flag. Faculty are now created by invitation, so every
    # account is approved on creation; deactivation uses `is_active`.
    is_approved = models.BooleanField(default=True)

    full_name = models.CharField(max_length=150, blank=True, default='')
    dept = models.ForeignKey(Department, null=True, blank=True, on_delete=models.SET_NULL, related_name='users')
    # Student ID / USN. Kept under its original column name.
    roll_number = models.CharField(max_length=50, blank=True, null=True, unique=True)
    semester = models.PositiveSmallIntegerField(null=True, blank=True)
    section = models.CharField(max_length=5, blank=True, default='')
    designation = models.CharField(max_length=100, blank=True, default='')
    last_seen_at = models.DateTimeField(null=True, blank=True)
    # Set by the administrator. Faculty: only MCQ examinations of their own, in any subject.
    # Students: only examinations and results, no coding practice.
    exams_only = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['role', 'semester', 'section'])]

    def save(self, *args, **kwargs):
        if self.is_superuser:
            self.role = 'admin'
            self.is_approved = True
        if self.email:
            self.email = self.email.strip().lower()
        if not self.full_name:
            self.full_name = f'{self.first_name} {self.last_name}'.strip()
        super().save(*args, **kwargs)

    @property
    def is_faculty(self):
        return self.role in ('faculty', 'admin')

    def __str__(self):
        return f'{self.email or self.username} ({self.role})'


class _HashedToken(models.Model):
    token_hash = models.CharField(max_length=64, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        abstract = True

    @property
    def is_valid(self):
        return self.used_at is None and self.expires_at > timezone.now()

    @classmethod
    def find_valid(cls, raw):
        obj = cls.objects.filter(token_hash=hash_token(raw or '')).first()
        return obj if obj and obj.is_valid else None


class PasswordResetToken(_HashedToken):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='reset_tokens')

    @classmethod
    def issue(cls, user):
        cls.objects.filter(user=user, used_at__isnull=True).update(used_at=timezone.now())
        raw = secrets.token_urlsafe(32)
        cls.objects.create(user=user, token_hash=hash_token(raw),
                           expires_at=timezone.now() + timedelta(minutes=30))
        return raw


class FacultyInvite(_HashedToken):
    email = models.EmailField()
    full_name = models.CharField(max_length=150, blank=True, default='')
    dept = models.ForeignKey(Department, null=True, blank=True, on_delete=models.SET_NULL)
    exams_only = models.BooleanField(default=False)
    invited_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL,
                                   related_name='sent_invites')

    class Meta:
        ordering = ['-created_at']

    @classmethod
    def issue(cls, email, invited_by, full_name='', dept=None, exams_only=False):
        cls.objects.filter(email=email, used_at__isnull=True).delete()
        raw = secrets.token_urlsafe(32)
        invite = cls.objects.create(email=email.lower(), full_name=full_name, dept=dept, invited_by=invited_by, exams_only=exams_only,
                                    token_hash=hash_token(raw), expires_at=timezone.now() + timedelta(days=7))
        return invite, raw


class PortalSettings(models.Model):
    """One row of choices the administrator makes for the whole portal."""
    new_students_exams_only = models.BooleanField(default=False)      # access given to students who register

    @classmethod
    def get(cls):
        return cls.objects.get_or_create(pk=1)[0]


class AuditLog(models.Model):
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL,
                              related_name='audit_logs')
    action = models.CharField(max_length=60, db_index=True)
    target_type = models.CharField(max_length=40, blank=True, default='')
    target_id = models.CharField(max_length=40, blank=True, default='')
    summary = models.CharField(max_length=255, blank=True, default='')
    metadata = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-created_at']
