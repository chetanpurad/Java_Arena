from django.db.models import Count
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsFaculty
from .models import Topic


class FacultyTopicsView(APIView):
    """Topics as a tree (subtopics one level deep), used to categorise and filter questions."""
    permission_classes = [IsFaculty]

    def get(self, request):
        topics = list(Topic.objects.annotate(n_problems=Count('coding_problems', distinct=True),
                                             n_mcqs=Count('mcq_questions', distinct=True)))
        nodes, roots = {}, []
        for t in topics:
            nodes[t.id] = {'id': t.id, 'parent': t.parent_id, 'title': t.title, 'difficulty': t.difficulty, 'order': t.order,
                           'is_published': t.is_published, 'problem_count': t.n_problems, 'mcq_count': t.n_mcqs, 'subtopics': []}
        for t in topics:
            if t.parent_id and t.parent_id in nodes:
                nodes[t.parent_id]['subtopics'].append(nodes[t.id])
            elif not t.parent_id:
                roots.append(nodes[t.id])
        return Response(roots)
