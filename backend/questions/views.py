from django.db.models import Count, Q
from django.db.models.deletion import ProtectedError
from rest_framework import viewsets
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsFaculty, IsStudent
from accounts.utils import audit
from submissions.models import Submission
from .models import Question, MCQQuestion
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


class FacultyQuestionViewSet(_BankViewSet):
    """Coding problems. The bank is shared across faculty; every change is audit-logged."""
    serializer_class = QuestionSerializer
    audit_name = 'coding_problem'

    def search_q(self, s):
        return Q(title__icontains=s) | Q(description__icontains=s)

    def get_queryset(self):
        return (Question.objects.select_related('topic', 'created_by')
                .prefetch_related('test_cases', 'code_templates')
                .annotate(n_cases=Count('test_cases', distinct=True),
                          n_hidden=Count('test_cases', filter=Q(test_cases__is_hidden=True), distinct=True),
                          n_subs=Count('submissions', distinct=True),
                          n_acc=Count('submissions', filter=Q(submissions__status='Accepted'), distinct=True)))


class FacultyMCQViewSet(_BankViewSet):
    serializer_class = MCQSerializer
    audit_name = 'mcq'

    def search_q(self, s):
        return Q(statement__icontains=s)

    def get_queryset(self):
        return MCQQuestion.objects.select_related('topic').prefetch_related('options')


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
    permission_classes = [IsStudent]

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
    permission_classes = [IsStudent]

    def get(self, request, pk):
        q = get_object_or_404(library_queryset(), pk=pk)
        solved, attempted = _student_sets(request.user)
        return Response(student_problem_detail(q, solved, attempted))
