from rest_framework import serializers

from learning.models import Topic
from submissions.judge import starter_for
from .models import Question, TestCase, CodeTemplate, MCQQuestion, MCQOption


def topic_brief(topic):
    return {'id': topic.id, 'title': topic.title} if topic else None


# ---- Faculty: coding problems ---------------------------------------------------
class TestCaseSerializer(serializers.ModelSerializer):
    class Meta:
        model = TestCase
        fields = ['id', 'input_data', 'expected_output', 'is_hidden']
        extra_kwargs = {'expected_output': {'trim_whitespace': False}, 'input_data': {'trim_whitespace': False}}


class QuestionSerializer(serializers.ModelSerializer):
    """Full faculty view of a coding problem, including hidden test cases and driver code."""
    test_cases = TestCaseSerializer(many=True, required=False)
    starter_code = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False, write_only=True)
    driver_code = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False, write_only=True)
    topic = serializers.PrimaryKeyRelatedField(queryset=Topic.objects.all(), allow_null=True, required=False)
    topic_title = serializers.CharField(source='topic.title', read_only=True, default=None)
    created_by_name = serializers.CharField(source='created_by.full_name', read_only=True)
    time_limit_seconds = serializers.IntegerField(min_value=1, max_value=15, required=False)
    memory_limit_mb = serializers.IntegerField(min_value=64, max_value=512, required=False)
    stats = serializers.SerializerMethodField()

    class Meta:
        model = Question
        fields = ['id', 'title', 'description', 'input_format', 'output_format', 'constraints',
                  'sample_input', 'sample_output', 'sample_explanation', 'difficulty', 'topic',
                  'topic_title', 'time_limit_seconds', 'memory_limit_mb', 'is_active', 'in_library',
                  'kind', 'bug_count', 'hints',
                  'starter_code', 'driver_code', 'test_cases', 'created_by_name', 'created_at', 'updated_at', 'stats']
        extra_kwargs = {f: {'trim_whitespace': False} for f in ('sample_input', 'sample_output')}

    def get_stats(self, obj):
        return {'test_cases': getattr(obj, 'n_cases', None), 'hidden': getattr(obj, 'n_hidden', None)}

    def to_representation(self, instance):
        data = super().to_representation(instance)
        tpl = next((t for t in instance.code_templates.all() if t.language == 'java'), None)
        data['starter_code'] = tpl.starter_code if tpl else ''
        data['driver_code'] = tpl.driver_code if tpl else ''
        return data

    def validate(self, attrs):
        kind = attrs.get('kind', getattr(self.instance, 'kind', 'code'))
        if kind == 'debug':
            starter = attrs.get('starter_code')
            if starter is None and self.instance:
                tpl = self.instance.code_templates.filter(language='java').first()
                starter = tpl.starter_code if tpl else ''
            if not (starter or '').strip():
                raise serializers.ValidationError({'starter_code': 'A "Debug the code" challenge needs the program with the bugs in it.'})
        hints = attrs.get('hints')
        if hints is not None:
            if not isinstance(hints, list) or len(hints) > 5 or any(not isinstance(h, str) or len(h) > 300 for h in hints):
                raise serializers.ValidationError({'hints': 'Give at most 5 short clues.'})
            attrs['hints'] = [h.strip() for h in hints if h.strip()]
        if 'bug_count' in attrs and not 0 <= attrs['bug_count'] <= 20:
            raise serializers.ValidationError({'bug_count': 'Enter a number from 0 to 20.'})
        cases = attrs.get('test_cases')
        if cases is not None and len(cases) > 50:
            raise serializers.ValidationError({'test_cases': 'A problem can have at most 50 test cases.'})
        if not self.instance or cases is not None or 'sample_output' in attrs:
            sample = attrs.get('sample_output', getattr(self.instance, 'sample_output', ''))
            existing = self.instance.test_cases.count() if self.instance and cases is None else 0
            if not (cases or existing or (sample or '').strip()):
                raise serializers.ValidationError({'test_cases': 'Add a sample output or at least one test case.'})
        return attrs

    def _write_children(self, question, cases, starter, driver):
        if cases is not None:
            question.test_cases.all().delete()
            TestCase.objects.bulk_create([TestCase(question=question, order=i, **tc) for i, tc in enumerate(cases)])
        if starter is not None or driver is not None:
            tpl, _ = CodeTemplate.objects.get_or_create(question=question, language='java')
            if starter is not None:
                tpl.starter_code = starter
            if driver is not None:
                tpl.driver_code = driver
            tpl.save()

    def create(self, validated_data):
        cases = validated_data.pop('test_cases', [])
        starter = validated_data.pop('starter_code', '')
        driver = validated_data.pop('driver_code', '')
        question = Question.objects.create(**validated_data)
        self._write_children(question, cases, starter, driver)
        return question

    def update(self, instance, validated_data):
        cases = validated_data.pop('test_cases', None)
        starter = validated_data.pop('starter_code', None)
        driver = validated_data.pop('driver_code', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        self._write_children(instance, cases, starter, driver)
        return instance


# ---- Faculty: MCQs -----------------------------------------------------------------
class MCQOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = MCQOption
        fields = ['id', 'text', 'is_correct']


class MCQSerializer(serializers.ModelSerializer):
    options = MCQOptionSerializer(many=True)
    topic = serializers.PrimaryKeyRelatedField(queryset=Topic.objects.all(), allow_null=True, required=False)
    topic_title = serializers.CharField(source='topic.title', read_only=True, default=None)

    class Meta:
        model = MCQQuestion
        fields = ['id', 'subject', 'statement', 'code_snippet', 'explanation', 'difficulty', 'topic', 'topic_title',
                  'allow_multiple', 'is_active', 'options', 'created_at']
        extra_kwargs = {'code_snippet': {'trim_whitespace': False}}

    def validate(self, attrs):
        options = attrs.get('options')
        if options is not None or not self.instance:
            options = options or []
            if len(options) < 2:
                raise serializers.ValidationError({'options': 'Add at least two answer options.'})
            if len(options) > 8:
                raise serializers.ValidationError({'options': 'A question can have at most eight options.'})
            correct = sum(1 for o in options if o.get('is_correct'))
            multiple = attrs.get('allow_multiple', getattr(self.instance, 'allow_multiple', False))
            if correct == 0:
                raise serializers.ValidationError({'options': 'Mark at least one option as correct.'})
            if not multiple and correct != 1:
                raise serializers.ValidationError({'options': 'A single-answer question must have exactly one correct option.'})
        return attrs

    def _write_options(self, question, options):
        question.options.all().delete()
        MCQOption.objects.bulk_create([MCQOption(question=question, order=i, **o) for i, o in enumerate(options)])

    def create(self, validated_data):
        options = validated_data.pop('options')
        question = MCQQuestion.objects.create(**validated_data)
        self._write_options(question, options)
        return question

    def update(self, instance, validated_data):
        options = validated_data.pop('options', None)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if options is not None:
            self._write_options(instance, options)
        return instance


# ---- Student-facing (confidential fields deliberately absent) ------------------------
def problem_type(question):
    tpl = next((t for t in question.code_templates.all() if t.language == 'java'), None)
    return 'function' if tpl and tpl.driver_code.strip() else 'program'


def student_problem_brief(q, solved_ids=(), attempted_ids=()):
    return {
        'id': q.id, 'title': q.title, 'difficulty': q.difficulty,
        'topic': topic_brief(q.topic), 'problem_type': problem_type(q),
        'kind': q.kind, 'bug_count': q.bug_count if q.kind == 'debug' else 0,
        'status': 'solved' if q.id in solved_ids else ('attempted' if q.id in attempted_ids else 'unsolved'),
    }


def student_problem_detail(q, solved_ids=(), attempted_ids=()):
    """No hidden test cases, no expected outputs of hidden cases, no driver code."""
    data = student_problem_brief(q, solved_ids, attempted_ids)
    cases = list(q.test_cases.all())
    data.update({
        'description': q.description, 'input_format': q.input_format, 'output_format': q.output_format,
        'constraints': q.constraints, 'sample_input': q.sample_input, 'sample_output': q.sample_output,
        'sample_explanation': q.sample_explanation, 'time_limit_seconds': q.time_limit_seconds,
        'memory_limit_mb': q.memory_limit_mb, 'starter_code': starter_for(q),
        'hints': list(q.hints or []) if q.kind == 'debug' else [],
        'public_test_cases': [{'input': c.input_data, 'expected': c.expected_output} for c in cases if not c.is_hidden],
        'hidden_test_case_count': sum(1 for c in cases if c.is_hidden),
    })
    return data


def student_mcq(q):
    """MCQ as shown during an exam: no correctness flags, no explanation."""
    return {'id': q.id, 'statement': q.statement, 'code_snippet': q.code_snippet,
            'allow_multiple': q.allow_multiple,
            'options': [{'id': o.id, 'text': o.text} for o in q.options.all()]}
