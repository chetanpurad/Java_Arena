"""
Load test support: pretend students with their own MCQ examination, used by scripts/loadtest.mjs.

Everything made here is marked, is never mixed with real students, and is removed again by `clear()`:
  * accounts: USN LOADTEST001... with an address ending in @loadtest.invalid (no real person can register with it);
  * one examination, assigned to exactly these accounts, so no real student ever sees it;
  * its questions, with MARK as their subject.
"""
import secrets
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import make_password
from django.contrib.sessions.models import Session
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from exams.models import Exam, ExamAssignment, ExamAttempt, ExamQuestion
from questions.models import MCQOption, MCQQuestion
from .permissions import IsAdmin
from .utils import audit

User = get_user_model()
MARK = 'LOAD TEST (not real)'
DOMAIN = '@loadtest.invalid'
MAX_STUDENTS, QUESTIONS = 500, 30


def pretend_students():
    return User.objects.filter(role='student', email__endswith=DOMAIN, roll_number__startswith='LOADTEST')


def _exams():
    return Exam.objects.filter(title=MARK, subject=MARK)


def clear():
    """Removes everything a load test made. Returns how many pretend students were removed."""
    ids = {str(i) for i in pretend_students().values_list('pk', flat=True)}
    if ids:
        old = [s.pk for s in Session.objects.iterator() if s.get_decoded().get('_auth_user_id') in ids]
        Session.objects.filter(pk__in=old).delete()
    with transaction.atomic():
        _exams().delete()
        MCQQuestion.objects.filter(subject=MARK, statement__startswith='Load test question ').delete()
        pretend_students().delete()
    return len(ids)


def students_writing():
    return ExamAttempt.objects.filter(status='in_progress', deadline_at__gt=timezone.now()).exclude(exam__in=_exams()).exists()


def open_exams():
    """Real examinations students could start now or within 30 minutes."""
    now = timezone.now()
    return list(Exam.objects.filter(status='published', start_at__lte=now + timedelta(minutes=30), end_at__gte=now)
                .exclude(pk__in=_exams()).values_list('title', flat=True)[:5])


def create(count, user):
    password = secrets.token_urlsafe(12)
    hashed = make_password(password)            # one password for all of them: hashing 300 would take a while
    now = timezone.now()
    with transaction.atomic():
        students = User.objects.bulk_create([
            User(username=f'loadtest{n:03}{DOMAIN}', email=f'loadtest{n:03}{DOMAIN}', roll_number=f'LOADTEST{n:03}',
                 full_name=f'Load Test {n:03}', role='student', exams_only=True, password=hashed)
            for n in range(1, count + 1)])
        mcqs = MCQQuestion.objects.bulk_create([
            MCQQuestion(subject=MARK, statement=f'Load test question {n}: choose the option marked correct for number {n}.',
                        is_active=False, created_by=user) for n in range(1, QUESTIONS + 1)])
        options = MCQOption.objects.bulk_create([
            MCQOption(question=q, text=f'Option {i + 1} of question {n}', order=i, is_correct=i == n % 4)
            for n, q in enumerate(mcqs) for i in range(4)])
        exam = Exam.objects.create(title=MARK, subject=MARK, start_at=now - timedelta(minutes=1), end_at=now + timedelta(hours=1),
                                   duration_minutes=60, status='published', shuffle_questions=True, created_by=user)
        eqs = ExamQuestion.objects.bulk_create([ExamQuestion(exam=exam, mcq=q, marks=1, order=i) for i, q in enumerate(mcqs)])
        ExamAssignment.objects.bulk_create([ExamAssignment(exam=exam, student=s) for s in students])
    right = {o.question_id: o.pk for o in options if o.is_correct}
    return {'exam': exam.pk, 'password': password, 'students': [s.roll_number for s in students],
            'answers': {str(eq.pk): right[eq.mcq_id] for eq in eqs}}


class LoadTestView(APIView):
    """Administrator only. POST {students} prepares a load test, GET reads its marks, DELETE removes everything."""
    permission_classes = [IsAdmin]

    def post(self, request):
        count = request.data.get('students')
        if type(count) is not int or not 1 <= count <= MAX_STUDENTS:
            raise ValidationError({'students': f'Choose 1 to {MAX_STUDENTS}.'})
        if students_writing():
            return Response({'detail': 'A student is writing a real examination now. Run the load test later.'}, status=409)
        if open_exams() and request.data.get('confirm') is not True:
            return Response({'detail': 'These real examinations are open or start within 30 minutes: ' + ', '.join(open_exams()),
                             'can_confirm': True}, status=409)
        clear()
        data = create(count, request.user)
        audit(request, 'loadtest.start', summary=f'{count} pretend students')
        return Response(data, status=201)

    def get(self, request):
        rows = ExamAttempt.objects.filter(exam__in=_exams()).values_list('student__roll_number', 'status', 'score', 'evaluated_at')
        return Response({usn: {'status': status, 'score': score, 'evaluated': at is not None} for usn, status, score, at in rows})

    def delete(self, request):
        removed = clear()
        audit(request, 'loadtest.clear', summary=f'{removed} pretend students removed')
        return Response({'removed': removed})
