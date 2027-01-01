from django.db import transaction
from django.db.models import Count, Q
from django.db.models.deletion import ProtectedError
from django.http import HttpResponse
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import CanPractise, IsFaculty, IsFullFaculty
from accounts.utils import audit
from exams.models import ExamQuestion
from submissions.models import Submission
from . import importer
from .models import Question, MCQOption, MCQQuestion
from .serializers import (QuestionSerializer, MCQSerializer, student_problem_brief, student_problem_detail)


class _BankViewSet(viewsets.ModelViewSet):
    """Shared question-bank behaviour: faculty-only, filterable, audited."""
    permission_classes = [IsFaculty]
    audit_name = 'question'

    def filter_queryset(self, qs):
        p = self.request.query_params
        if p.get('topic'):
            qs = qs.filter(topic_id=p['topic'])
        if p.get('difficulty'):
            qs = qs.filter(difficulty=p['difficulty'])
        if p.get('subject') and hasattr(qs.model, 'subject'):
            qs = qs.filter(subject__iexact=p['subject'].strip())
        if p.get('active') in ('true', 'false'):
            qs = qs.filter(is_active=p['active'] == 'true')
        if p.get('search'):
            qs = qs.filter(self.search_q(p['search'].strip()))
        return qs

    def perform_create(self, serializer):
        obj = serializer.save(created_by=self.request.user)
        audit(self.request, f'{self.audit_name}.create', obj)

    def perform_update(self, serializer):
        obj = serializer.save()
        audit(self.request, f'{self.audit_name}.update', obj, fields=sorted(self.request.data.keys()))

    def destroy(self, request, *args, **kwargs):
        obj = self.get_object()
        try:
            audit(request, f'{self.audit_name}.delete', obj)
            obj.delete()
        except ProtectedError:
            return Response({'detail': 'This question is used in an examination. Remove it from the '
                                       'examination first, or unpublish it instead.'}, status=409)
        return Response(status=204)

    @action(detail=False, methods=['post'])
    def bulk(self, request):
        """
        One action for many questions: {action: activate|deactivate|delete, ids: [..]} -> {done, in_use}.
        Questions used in an examination are never deleted; in_use says how many were kept for that reason.
        """
        ids, what = request.data.get('ids'), request.data.get('action')
        if what not in ('activate', 'deactivate', 'delete'):
            raise ValidationError({'action': 'Choose activate, deactivate or delete.'})
        if not isinstance(ids, list) or not ids or len(ids) > 5000 or any(type(i) is not int for i in ids):
            raise ValidationError({'ids': 'Select at least one question.'})
        model = self.get_queryset().model
        allowed = list(self.get_queryset().filter(pk__in=ids).values_list('pk', flat=True))     # only what this person can see
        rows, kept = model.objects.filter(pk__in=allowed), 0
        if what == 'delete':
            used = set(ExamQuestion.objects.filter(**{f'{self.exam_field}__in': allowed}).values_list(self.exam_field, flat=True))
            kept = len(used)
            try:
                with transaction.atomic():
                    rows.exclude(pk__in=used).delete()
            except ProtectedError:          # put into an examination at this very moment
                return Response({'detail': 'Some of these questions were just added to an examination. Please try again.'}, status=409)
            done = len(allowed) - kept
        else:
            value = what == 'activate'
            done = rows.exclude(is_active=value).update(is_active=value)
        audit(request, f'{self.audit_name}.bulk_{what}', summary=f'{done} questions', ids=allowed[:200])
        return Response({'done': done, 'in_use': kept})


class FacultyQuestionViewSet(_BankViewSet):
    """Coding problems. The bank is shared across faculty; every change is audit-logged."""
    permission_classes = [IsFullFaculty]
    serializer_class = QuestionSerializer
    audit_name = 'coding_problem'
    exam_field = 'coding_id'

    def search_q(self, s):
        return Q(title__icontains=s) | Q(description__icontains=s)

    def get_queryset(self):
        return (Question.objects.select_related('topic', 'created_by')
                .prefetch_related('test_cases', 'code_templates')
                .annotate(n_cases=Count('test_cases', distinct=True),
                          n_hidden=Count('test_cases', filter=Q(test_cases__is_hidden=True), distinct=True)))


def visible_mcqs(user):
    """Faculty with access to examinations only work with their own questions."""
    qs = MCQQuestion.objects.all()
    return qs.filter(created_by=user) if user.exams_only else qs


class FacultyMCQViewSet(_BankViewSet):
    serializer_class = MCQSerializer
    audit_name = 'mcq'
    exam_field = 'mcq_id'

    def search_q(self, s):
        return Q(statement__icontains=s)

    def get_queryset(self):
        return visible_mcqs(self.request.user).select_related('topic').prefetch_related('options')

    @action(detail=False)
    def subjects(self, request):
        """Subjects already in use, for filters and suggestions."""
        return Response(list(visible_mcqs(request.user).exclude(subject='').order_by('subject')
                             .values_list('subject', flat=True).distinct()))

    @action(detail=False, url_path='import-sample')
    def import_sample(self, request):
        response = HttpResponse(importer.sample(), content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        response['Content-Disposition'] = 'attachment; filename="mcq-sample.xlsx"'
        return response

    @action(detail=False, methods=['post'], url_path='import', parser_classes=[MultiPartParser])
    def import_file(self, request):
        """
        MCQs from an Excel file (multipart: file, subject). Without save=1 the file is only checked.
        Questions that are in the bank already are not added a second time; their id is returned instead.
        """
        upload = request.FILES.get('file')
        if not upload:
            raise ValidationError({'file': 'Choose an Excel file.'})
        try:
            rows, errors = importer.read(upload)
        except importer.ImportProblem as exc:
            raise ValidationError({'file': str(exc)})
        subject = ' '.join(str(request.data.get('subject', '')).split())[:80]
        known = {}
        for q in (visible_mcqs(request.user).filter(is_active=True, subject__iexact=subject, statement__in=[r['statement'] for r in rows])
                  .prefetch_related('options')):
            options = list(q.options.all())
            known[importer.same(q.statement, [o.text for o in options])] = (q.id, {o.text for o in options if o.is_correct})
        fresh = []
        for r in rows:
            found = known.get(importer.same(r['statement'], r['options']))
            # Only when the answer is the same too; otherwise it is a corrected question and is added.
            r['id'] = found[0] if found and found[1] == {r['options'][i] for i in r['correct']} else None
            r['exists'] = r['id'] is not None
            if not r['exists']:
                fresh.append(r)
        save = str(request.data.get('save', '')) == '1'
        if save and fresh:
            with transaction.atomic():
                created = MCQQuestion.objects.bulk_create([
                    MCQQuestion(subject=subject, statement=r['statement'], explanation=r['explanation'], difficulty=r['difficulty'],
                                allow_multiple=len(r['correct']) > 1, created_by=request.user) for r in fresh])
                MCQOption.objects.bulk_create([
                    MCQOption(question=q, text=text, order=i, is_correct=i in r['correct'])
                    for q, r in zip(created, fresh) for i, text in enumerate(r['options'])])
            for q, r in zip(created, fresh):
                r['id'] = q.id
            audit(request, 'mcq.import', summary=f'{len(created)} questions {subject}'.strip(), file=(upload.name or '')[:120])
        return Response({'questions': rows, 'errors': errors, 'new': len(fresh), 'saved': save})


# ---- Student challenge library -----------------------------------------------------
def _student_sets(user):
    subs = Submission.objects.filter(student=user, kind='practice')
    solved = set(subs.filter(status='Accepted').values_list('question_id', flat=True))
    attempted = set(subs.values_list('question_id', flat=True))
    return solved, attempted


def library_queryset():
    return (Question.objects.filter(is_active=True, in_library=True)
            .select_related('topic', 'topic__parent').prefetch_related('test_cases', 'code_templates'))


class StudentProblemListView(APIView):
    permission_classes = [CanPractise]

    def get(self, request):
        p = request.query_params
        qs = library_queryset().order_by('id')
        if p.get('topic'):
            qs = qs.filter(topic_id=p['topic'])
        if p.get('difficulty'):
            qs = qs.filter(difficulty=p['difficulty'])
        if p.get('search'):
            qs = qs.filter(title__icontains=p['search'].strip())
        solved, attempted = _student_sets(request.user)
        def syllabus_order(q):
            t = q.topic
            if t is None:
                return (10 ** 6, 0, 0, 0, 0, q.id)
            return (t.parent.order, t.parent_id, 1, t.order, t.id, q.id) if t.parent_id else (t.order, t.id, 0, 0, 0, q.id)
        rows = [student_problem_brief(q, solved, attempted) for q in sorted(qs, key=syllabus_order)]
        if p.get('type') in ('program', 'function'):
            rows = [r for r in rows if r['problem_type'] == p['type']]
        if p.get('status') in ('solved', 'unsolved', 'attempted'):
            want = p['status']
            rows = [r for r in rows if (r['status'] == want if want != 'unsolved' else r['status'] != 'solved')]
        # Progress counts only challenges that are currently published.
        published = set(library_queryset().values_list('id', flat=True))
        return Response({'results': rows, 'solved_count': len(solved & published), 'total_count': len(published)})


class StudentProblemDetailView(APIView):
    permission_classes = [CanPractise]

    def get(self, request, pk):
        q = get_object_or_404(library_queryset(), pk=pk)
        solved, attempted = _student_sets(request.user)
        return Response(student_problem_detail(q, solved, attempted))
