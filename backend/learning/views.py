import mimetypes
import os

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Max, Q
from django.http import FileResponse
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsFaculty, IsStudent
from accounts.utils import audit, clean_html
from questions.models import Question
from questions.serializers import student_problem_brief
from submissions.models import Submission
from .models import Topic, Lesson, LearningMaterial, StudentProgress, LessonCompletion

ALLOWED_EXT = {
    '.pdf': 'pdf', '.png': 'image', '.jpg': 'image', '.jpeg': 'image', '.gif': 'image', '.webp': 'image',
    '.txt': 'notes', '.md': 'notes', '.docx': 'notes', '.pptx': 'notes', '.java': 'notes', '.zip': 'notes',
}
INLINE_TYPES = {'.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp'}


def str_list(value, limit=30):
    if not isinstance(value, list):
        raise serializers.ValidationError('Expected a list.')
    return [str(v).strip()[:500] for v in value if str(v).strip()][:limit]


# ---- Serializers ----------------------------------------------------------------------
class TopicSerializer(serializers.ModelSerializer):
    prerequisites = serializers.PrimaryKeyRelatedField(queryset=Topic.objects.all(), many=True, required=False)
    parent = serializers.PrimaryKeyRelatedField(queryset=Topic.objects.filter(parent__isnull=True),
                                                allow_null=True, required=False)

    class Meta:
        model = Topic
        fields = ['id', 'parent', 'title', 'description', 'objectives', 'difficulty', 'order', 'prerequisites',
                  'estimated_minutes', 'is_published', 'created_at', 'updated_at']
        read_only_fields = ['order']

    def validate_objectives(self, value):
        return str_list(value)

    def validate(self, attrs):
        inst = self.instance
        parent = attrs.get('parent', inst.parent if inst else None)
        if inst and parent and (parent.pk == inst.pk or inst.subtopics.exists()):
            raise serializers.ValidationError({'parent': 'A topic that has subtopics cannot become a subtopic.'})
        if inst and any(p.pk == inst.pk for p in attrs.get('prerequisites', [])):
            raise serializers.ValidationError({'prerequisites': 'A topic cannot be its own prerequisite.'})
        return attrs


class LessonSerializer(serializers.ModelSerializer):
    class Meta:
        model = Lesson
        fields = ['id', 'topic', 'title', 'order', 'content', 'key_points', 'common_mistakes', 'is_published',
                  'created_at', 'updated_at']
        read_only_fields = ['order', 'topic']
        extra_kwargs = {'content': {'trim_whitespace': False}}

    def validate_content(self, value):
        return clean_html(value)        # XSS protection for faculty-authored HTML

    def validate_key_points(self, value):
        return str_list(value)

    def validate_common_mistakes(self, value):
        return str_list(value)


def material_json(m):
    return {'id': m.id, 'title': m.title, 'kind': m.kind, 'is_published': m.is_published,
            'original_name': m.original_name, 'size_bytes': m.size_bytes,
            'url': m.url if m.kind == 'link' else f'/api/learning/files/{m.id}/', 'created_at': m.created_at}


def topic_tree(topics, extra=None):
    """Nest subtopics under parents. `extra(topic) -> dict` adds per-topic fields."""
    nodes, roots = {}, []
    for t in topics:
        node = TopicSerializer(t).data
        node['subtopics'] = []
        if extra:
            node.update(extra(t))
        nodes[t.id] = node
    for t in topics:
        if t.parent_id and t.parent_id in nodes:
            nodes[t.parent_id]['subtopics'].append(nodes[t.id])
        elif not t.parent_id:
            roots.append(nodes[t.id])
    return roots


def next_order(qs):
    return (qs.aggregate(m=Max('order'))['m'] or 0) + 1


# ---- Faculty: curriculum management ------------------------------------------------------
class FacultyTopicsView(APIView):
    permission_classes = [IsFaculty]

    def get(self, request):
        topics = list(Topic.objects.prefetch_related('prerequisites').annotate(
            n_lessons=Count('lessons', distinct=True),
            n_published_lessons=Count('lessons', filter=Q(lessons__is_published=True), distinct=True),
            n_materials=Count('materials', filter=~Q(materials__kind='inline'), distinct=True),
            n_problems=Count('coding_problems', distinct=True),
            n_mcqs=Count('mcq_questions', distinct=True)))
        return Response(topic_tree(topics, lambda t: {
            'lesson_count': t.n_lessons, 'published_lesson_count': t.n_published_lessons,
            'material_count': t.n_materials, 'problem_count': t.n_problems, 'mcq_count': t.n_mcqs}))

    def post(self, request):
        ser = TopicSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        parent = ser.validated_data.get('parent')
        topic = ser.save(created_by=request.user, order=next_order(Topic.objects.filter(parent=parent)))
        audit(request, 'topic.create', topic)
        return Response(TopicSerializer(topic).data, status=201)


class FacultyTopicDetailView(APIView):
    permission_classes = [IsFaculty]

    def get(self, request, pk):
        topic = get_object_or_404(Topic.objects.prefetch_related('prerequisites', 'lessons', 'materials', 'subtopics'), pk=pk)
        data = TopicSerializer(topic).data
        data['lessons'] = LessonSerializer(topic.lessons.all(), many=True).data
        data['materials'] = [material_json(m) for m in topic.materials.all() if m.kind != 'inline']
        data['subtopics'] = TopicSerializer(topic.subtopics.all(), many=True).data
        data['parent_title'] = topic.parent.title if topic.parent_id else None
        return Response(data)

    def patch(self, request, pk):
        topic = get_object_or_404(Topic, pk=pk)
        ser = TopicSerializer(topic, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        was = topic.is_published
        topic = ser.save()
        action = 'topic.update' if was == topic.is_published else ('topic.publish' if topic.is_published else 'topic.unpublish')
        audit(request, action, topic)
        return Response(TopicSerializer(topic).data)

    def delete(self, request, pk):
        topic = get_object_or_404(Topic, pk=pk)
        audit(request, 'topic.delete', topic)
        topic.delete()
        return Response(status=204)


class ReorderView(APIView):
    """POST {ids: [...]} - persists a new display order for topics or lessons."""
    permission_classes = [IsFaculty]
    model = Topic

    def post(self, request):
        ids = request.data.get('ids')
        if not isinstance(ids, list) or not all(isinstance(i, int) for i in ids):
            raise ValidationError({'ids': 'Expected a list of ids.'})
        with transaction.atomic():
            for position, pk in enumerate(ids, start=1):
                self.model.objects.filter(pk=pk).update(order=position)
        audit(request, f'{self.model.__name__.lower()}.reorder', summary=f'Reordered {len(ids)} items')
        return Response({'detail': 'Order saved.'})


class LessonReorderView(ReorderView):
    model = Lesson


class FacultyLessonsView(APIView):
    permission_classes = [IsFaculty]

    def post(self, request, topic_id):
        topic = get_object_or_404(Topic, pk=topic_id)
        ser = LessonSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        lesson = ser.save(topic=topic, order=next_order(topic.lessons.all()))
        audit(request, 'lesson.create', lesson)
        return Response(LessonSerializer(lesson).data, status=201)


class FacultyLessonDetailView(APIView):
    permission_classes = [IsFaculty]

    def get(self, request, pk):
        lesson = get_object_or_404(Lesson.objects.select_related('topic'), pk=pk)
        data = LessonSerializer(lesson).data
        data['topic_title'] = lesson.topic.title
        return Response(data)

    def patch(self, request, pk):
        lesson = get_object_or_404(Lesson, pk=pk)
        ser = LessonSerializer(lesson, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        was = lesson.is_published
        lesson = ser.save()
        action = 'lesson.update' if was == lesson.is_published else ('lesson.publish' if lesson.is_published else 'lesson.unpublish')
        audit(request, action, lesson)
        return Response(LessonSerializer(lesson).data)

    def delete(self, request, pk):
        lesson = get_object_or_404(Lesson, pk=pk)
        audit(request, 'lesson.delete', lesson)
        lesson.delete()
        return Response(status=204)


def _save_upload(request, topic=None, inline=False):
    f = request.FILES.get('file')
    if not f:
        raise ValidationError({'file': 'Choose a file to upload.'})
    ext = os.path.splitext(f.name)[1].lower()
    if ext not in ALLOWED_EXT or (inline and ALLOWED_EXT[ext] != 'image'):
        raise ValidationError({'file': 'This file type is not allowed.'})
    if f.size > settings.MAX_UPLOAD_BYTES:
        raise ValidationError({'file': f'File is too large (limit {settings.MAX_UPLOAD_BYTES // (1024 * 1024)} MB).'})
    return LearningMaterial.objects.create(
        topic=topic, title=str(request.data.get('title') or os.path.splitext(f.name)[0])[:160],
        kind='inline' if inline else ALLOWED_EXT[ext], file=f, original_name=f.name[:255], size_bytes=f.size,
        uploaded_by=request.user)


class FacultyMaterialsView(APIView):
    permission_classes = [IsFaculty]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request, topic_id):
        topic = get_object_or_404(Topic, pk=topic_id)
        if request.data.get('url'):
            url = str(request.data['url']).strip()
            if not url.startswith(('http://', 'https://')):
                raise ValidationError({'url': 'Enter a valid http(s) link.'})
            m = LearningMaterial.objects.create(topic=topic, title=str(request.data.get('title') or url)[:160],
                                                kind='link', url=url[:200], uploaded_by=request.user)
        else:
            m = _save_upload(request, topic)
        audit(request, 'material.create', m, summary=m.title)
        return Response(material_json(m), status=201)


class FacultyMaterialDetailView(APIView):
    permission_classes = [IsFaculty]

    def patch(self, request, pk):
        m = get_object_or_404(LearningMaterial, pk=pk)
        if 'title' in request.data:
            m.title = str(request.data['title'])[:160] or m.title
        if 'is_published' in request.data:
            m.is_published = bool(request.data['is_published'])
        m.save()
        return Response(material_json(m))

    def delete(self, request, pk):
        m = get_object_or_404(LearningMaterial, pk=pk)
        audit(request, 'material.delete', m, summary=m.title)
        if m.file:
            m.file.delete(save=False)
        m.delete()
        return Response(status=204)


class FacultyAllMaterialsView(APIView):
    """Every lesson and uploaded file across the curriculum (Learning Materials screen)."""
    permission_classes = [IsFaculty]

    def get(self, request):
        lessons = [{'id': l.id, 'title': l.title, 'is_published': l.is_published, 'updated_at': l.updated_at,
                    'topic': {'id': l.topic_id, 'title': l.topic.title}}
                   for l in Lesson.objects.select_related('topic').order_by('topic__order', 'order')]
        files = []
        for m in LearningMaterial.objects.exclude(kind='inline').select_related('topic').order_by('-created_at'):
            row = material_json(m)
            row['topic'] = {'id': m.topic_id, 'title': m.topic.title} if m.topic_id else None
            files.append(row)
        return Response({'lessons': lessons, 'files': files})


class EditorImageUploadView(APIView):
    """Image upload for the lesson rich-text editor."""
    permission_classes = [IsFaculty]
    parser_classes = [MultiPartParser]

    def post(self, request):
        m = _save_upload(request, inline=True)
        return Response({'url': f'/api/learning/files/{m.id}/'}, status=201)


class FileView(APIView):
    """Authenticated file delivery. Students only get published material of visible topics."""

    def get(self, request, pk):
        m = get_object_or_404(LearningMaterial.objects.select_related('topic', 'topic__parent'), pk=pk)
        if not request.user.is_faculty and m.kind != 'inline':
            if not (m.is_published and m.topic and m.topic.visible_to_students):
                return Response({'detail': 'Not found.'}, status=404)
        if not m.file:
            return Response({'detail': 'Not found.'}, status=404)
        ext = os.path.splitext(m.file.name)[1].lower()
        resp = FileResponse(m.file.open('rb'), content_type=mimetypes.guess_type(m.file.name)[0] or 'application/octet-stream')
        disposition = 'inline' if ext in INLINE_TYPES else 'attachment'
        safe = (m.original_name or f'file{ext}').replace('"', '')
        resp['Content-Disposition'] = f'{disposition}; filename="{safe}"'
        resp['X-Content-Type-Options'] = 'nosniff'
        resp['Cache-Control'] = 'private, max-age=3600'
        return resp


# ---- Student: learn Java ---------------------------------------------------------------------
def visible_topics():
    return Topic.objects.filter(is_published=True).filter(Q(parent__isnull=True) | Q(parent__is_published=True))


def progress_maps(student):
    prog = {p.topic_id: p for p in StudentProgress.objects.filter(student=student)}
    done = set(LessonCompletion.objects.filter(student=student).values_list('lesson_id', flat=True))
    return prog, done


def topic_status(topic_id, prog):
    p = prog.get(topic_id)
    return p.status if p else 'pending'


class SyllabusView(APIView):
    """Left-panel syllabus: published topics, their published lessons and the student's progress."""
    permission_classes = [IsStudent]

    def get(self, request):
        topics = list(visible_topics().prefetch_related('prerequisites'))
        lessons = {}
        for l in Lesson.objects.filter(is_published=True, topic__in=topics).values('id', 'title', 'topic_id'):
            lessons.setdefault(l['topic_id'], []).append(l)
        prog, done = progress_maps(request.user)

        def extra(t):
            ls = lessons.get(t.id, [])
            return {'status': topic_status(t.id, prog),
                    'lessons': [{'id': l['id'], 'title': l['title'], 'completed': l['id'] in done} for l in ls],
                    'completed_lessons': sum(1 for l in ls if l['id'] in done)}

        tree = topic_tree(topics, extra)
        counts = {'completed': 0, 'in_progress': 0, 'pending': 0}
        for t in topics:
            counts[topic_status(t.id, prog)] += 1
        total = len(topics)
        return Response({'topics': tree, 'total_topics': total, **counts,
                         'percent': round(100 * counts['completed'] / total) if total else 0})


class StudentTopicView(APIView):
    permission_classes = [IsStudent]

    def get(self, request, pk):
        topic = get_object_or_404(visible_topics().prefetch_related('prerequisites'), pk=pk)
        # Opening a topic starts it.
        progress, _ = StudentProgress.objects.get_or_create(student=request.user, topic=topic)
        StudentProgress.objects.filter(pk=progress.pk).update(last_accessed_at=timezone.now())
        _prog, done = progress_maps(request.user)
        data = TopicSerializer(topic).data
        data['prerequisites'] = [{'id': p.id, 'title': p.title} for p in topic.prerequisites.all() if p.is_published]
        data['status'] = progress.status
        data['lessons'] = [{
            'id': l.id, 'title': l.title, 'content': l.content, 'key_points': l.key_points,
            'common_mistakes': l.common_mistakes, 'completed': l.id in done,
        } for l in topic.lessons.filter(is_published=True)]
        data['materials'] = [material_json(m) for m in topic.materials.filter(is_published=True).exclude(kind='inline')]
        problems = (Question.objects.filter(topic=topic, is_active=True, in_library=True)
                    .select_related('topic').prefetch_related('code_templates'))
        subs = Submission.objects.filter(student=request.user, kind='practice', question__in=problems)
        solved = set(subs.filter(status='Accepted').values_list('question_id', flat=True))
        attempted = set(subs.values_list('question_id', flat=True))
        data['problems'] = [student_problem_brief(q, solved, attempted) for q in problems]
        return Response(data)


class TopicProgressView(APIView):
    """POST {completed: bool} - mark a topic completed (or reopen it)."""
    permission_classes = [IsStudent]

    def post(self, request, pk):
        topic = get_object_or_404(visible_topics(), pk=pk)
        completed = bool(request.data.get('completed', True))
        progress, _ = StudentProgress.objects.get_or_create(student=request.user, topic=topic)
        progress.status = 'completed' if completed else 'in_progress'
        progress.completed_at = timezone.now() if completed else None
        progress.save()
        if completed:
            LessonCompletion.objects.bulk_create(
                [LessonCompletion(student=request.user, lesson=l) for l in topic.lessons.filter(is_published=True)],
                ignore_conflicts=True)
        return Response({'status': progress.status})


class LessonProgressView(APIView):
    permission_classes = [IsStudent]

    def post(self, request, pk):
        lesson = get_object_or_404(Lesson.objects.filter(is_published=True, topic__in=visible_topics()), pk=pk)
        if bool(request.data.get('completed', True)):
            LessonCompletion.objects.get_or_create(student=request.user, lesson=lesson)
            StudentProgress.objects.get_or_create(student=request.user, topic=lesson.topic)
        else:
            LessonCompletion.objects.filter(student=request.user, lesson=lesson).delete()
        return Response({'completed': bool(request.data.get('completed', True))})
