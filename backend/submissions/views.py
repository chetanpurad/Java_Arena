from django.conf import settings
from django.http import HttpResponse
from openpyxl import Workbook
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsFaculty, IsStudent
from accounts.utils import IPThrottle
from questions.models import Question
from questions.views import library_queryset
from . import judge
from .models import Submission


def read_code(request):
    code = request.data.get('code')
    if not isinstance(code, str) or not code.strip():
        raise ValidationError({'detail': 'Write some code first.'})
    if len(code.encode('utf-8')) > settings.MAX_SOURCE_BYTES:
        raise ValidationError({'detail': 'Source code is too large (limit 64 KB).'})
    if request.data.get('language', 'java') not in settings.ENABLED_LANGUAGES:
        raise ValidationError({'detail': 'Only Java is supported.'})
    return code


def runner_down(exc):
    return Response({'detail': str(exc)}, status=503)


def raw_run(code, stdin, time_limit=None, memory_mb=None, driver=''):
    """Run once with arbitrary stdin and return the raw (uncompared) output."""
    data = judge.execute(judge.compose_code(code, driver), [stdin or ''], time_limit, memory_mb)
    comp = data.get('compile') or {}
    if data.get('error'):
        return {'status': 'Internal Error', 'compile_output': str(data['error'])[:2000]}
    if not comp.get('ok'):
        return {'status': 'Compilation Error', 'compile_output': comp.get('output', '')}
    run = (data.get('runs') or [{}])[0]
    stderr = run.get('stderr', '')
    if run.get('output_truncated'):
        stderr = (stderr + '\nOutput limit exceeded - output was truncated.').strip()
    return {'status': judge.run_verdict(run) or 'Finished', 'compile_output': comp.get('output', ''),
            'stdout': run.get('stdout', ''), 'stderr': stderr, 'exit_code': run.get('exit_code'),
            'execution_time_ms': run.get('time_ms', 0), 'memory_kb': run.get('memory_kb', 0)}


class _Exec(APIView):
    throttle_classes = [IPThrottle]
    throttle_scope = 'run'


class PlaygroundRunView(_Exec):
    """Free-form Java scratchpad: compile and run with custom stdin. Nothing is stored."""

    def post(self, request):
        code = read_code(request)
        try:
            return Response(raw_run(code, str(request.data.get('stdin', ''))[:100_000]))
        except judge.RunnerUnavailable as exc:
            return runner_down(exc)


class RunCodeView(_Exec):
    """RUN: custom input, or the sample + public test cases. Hidden cases are never used. Not stored."""
    permission_classes = [IsStudent]

    def post(self, request):
        code = read_code(request)
        question = get_object_or_404(library_queryset(), pk=request.data.get('question'))
        try:
            if request.data.get('custom_input') is not None:
                out = raw_run(code, str(request.data['custom_input'])[:100_000], question.time_limit_seconds,
                              question.memory_limit_mb, judge.driver_for(question))
                out['mode'] = 'custom'
                return Response(out)
            result = judge.judge_question(question, code, include_hidden=False)
        except judge.RunnerUnavailable as exc:
            return runner_down(exc)
        payload = judge.public_payload(result)
        payload['mode'] = 'samples'
        return Response(payload)


def submission_brief(s):
    return {'id': s.id, 'question': {'id': s.question_id, 'title': s.question.title}, 'status': s.status,
            'kind': s.kind, 'passed_count': s.passed_count, 'total_count': s.total_count,
            'execution_time_ms': s.execution_time_ms, 'memory_kb': s.memory_kb, 'submitted_at': s.submitted_at}


def submission_detail(s, reveal_hidden=False):
    """Stored submission. Hidden test cases expose only their verdict unless reveal_hidden (faculty)."""
    cases_by_id = {tc.id: tc for tc in s.question.test_cases.all()}
    data = submission_brief(s)
    data.update(code=s.code, compile_output=s.result_detail, cases=[])
    for r in s.results.all():
        row = {'index': r.index, 'verdict': r.verdict, 'is_hidden': r.is_hidden,
               'time_ms': r.time_ms, 'memory_kb': r.memory_kb}
        if reveal_hidden or not r.is_hidden:
            tc = cases_by_id.get(r.test_case_id)
            if tc is None and r.test_case_id is None and r.index == 1:
                row.update(input=s.question.sample_input, expected=s.question.sample_output)
            elif tc is not None:
                row.update(input=tc.input_data, expected=tc.expected_output)
            row.update(stdout=r.stdout, stderr=r.stderr)
        data['cases'].append(row)
    return data


class SubmitCodeView(APIView):
    """SUBMIT: evaluated against every configured test case, hidden ones included, and stored."""
    permission_classes = [IsStudent]
    throttle_classes = [IPThrottle]
    throttle_scope = 'submit'

    def post(self, request):
        code = read_code(request)
        question = get_object_or_404(library_queryset(), pk=request.data.get('question'))
        try:
            result = judge.judge_question(question, code, include_hidden=True)
        except judge.RunnerUnavailable as exc:
            return runner_down(exc)
        sub = judge.store_submission(request.user, question, code, result)
        payload = judge.public_payload(result)
        payload.update(id=sub.id, submitted_at=sub.submitted_at)
        return Response(payload, status=201)


class MySubmissionsView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        qs = Submission.objects.filter(student=request.user).select_related('question')
        if request.query_params.get('question'):
            qs = qs.filter(question_id=request.query_params['question'])
        if request.query_params.get('status'):
            qs = qs.filter(status=request.query_params['status'])
        return Response([submission_brief(s) for s in qs[:200]])


class SubmissionDetailView(APIView):
    """Students can open only their own submissions; faculty can open any (with hidden-case detail)."""

    def get(self, request, pk):
        qs = Submission.objects.select_related('question', 'student').prefetch_related('results', 'question__test_cases')
        if not request.user.is_faculty:
            qs = qs.filter(student=request.user)
        s = get_object_or_404(qs, pk=pk)
        data = submission_detail(s, reveal_hidden=request.user.is_faculty)
        if request.user.is_faculty:
            data['student'] = {'id': s.student_id, 'full_name': s.student.full_name, 'usn': s.student.roll_number}
        return Response(data)


# ---- Faculty ---------------------------------------------------------------------------
class FacultySubmissionsView(APIView):
    permission_classes = [IsFaculty]

    def get(self, request):
        p = request.query_params
        qs = Submission.objects.select_related('question', 'student')
        if p.get('student'):
            qs = qs.filter(student_id=p['student'])
        if p.get('question'):
            qs = qs.filter(question_id=p['question'])
        if p.get('status'):
            qs = qs.filter(status=p['status'])
        try:
            limit = min(200, max(1, int(p.get('limit', 50))))
        except ValueError:
            limit = 50
        rows = []
        for s in qs[:limit]:
            row = submission_brief(s)
            row['student'] = {'id': s.student_id, 'full_name': s.student.full_name, 'usn': s.student.roll_number}
            rows.append(row)
        return Response(rows)


class FacultyTestRunView(_Exec):
    """
    Test-before-publish: faculty run a reference solution against the DRAFT test
    cases and driver sent in the request. Nothing is stored.
    """
    permission_classes = [IsFaculty]

    def post(self, request):
        code = read_code(request)
        cases = [{'input_data': str(tc.get('input_data', '')), 'expected_output': str(tc.get('expected_output', '')),
                  'is_hidden': bool(tc.get('is_hidden'))}
                 for tc in request.data.get('test_cases', [])
                 if isinstance(tc, dict) and str(tc.get('expected_output', '')).strip()][:50]
        if not cases:
            raise ValidationError({'detail': 'Add at least one test case with an expected output before testing.'})
        try:
            result = judge.judge(code, cases, str(request.data.get('driver_code') or ''),
                                 request.data.get('time_limit_seconds'), request.data.get('memory_limit_mb'))
        except (judge.RunnerUnavailable, ValueError, TypeError) as exc:
            return runner_down(exc)
        return Response(judge.public_payload(result, reveal_hidden=True))


class RunnerHealthView(APIView):
    permission_classes = [IsFaculty]

    def get(self, request):
        import requests
        if settings.RUNNER_MODE == 'local':
            from . import local_runner
            ok = local_runner.available()
            return Response({'ok': ok, 'docker': 'not used (built-in runner)', 'max_concurrency': 1,
                             'languages': {'java': {'image': 'server JDK', 'ready': ok}},
                             **({} if ok else {'error': 'Java (JDK) is not installed on this server.'})},
                            status=200 if ok else 503)
        try:
            r = requests.get(f'{settings.RUNNER_URL}/health', timeout=20)
            return Response(r.json(), status=200 if r.ok else 503)
        except (requests.RequestException, ValueError):
            return Response({'ok': False, 'error': 'Runner service is not reachable.'}, status=503)


class LeaderboardView(APIView):
    """Ranks students by distinct problems solved (ties: who got there first), or by first solve of one problem."""
    permission_classes = [IsFaculty]

    def rows(self, question_id=None):
        accepted = Submission.objects.filter(status='Accepted', kind='practice').select_related('student').order_by('submitted_at')
        if question_id:
            accepted = accepted.filter(question_id=question_id)
        first, info = {}, {}
        for s in accepted:
            first.setdefault((s.student_id, s.question_id), s.submitted_at)
            info[s.student_id] = s.student
        per = {}
        for (sid, _q), at in first.items():
            e = per.setdefault(sid, {'solved_count': 0, 'last_solved_at': at})
            e['solved_count'] += 1
            e['last_solved_at'] = max(e['last_solved_at'], at)
        rows = [{'student_id': sid, 'student': info[sid].full_name, 'usn': info[sid].roll_number,
                 'semester': info[sid].semester, 'section': info[sid].section, **d} for sid, d in per.items()]
        rows.sort(key=lambda r: (-r['solved_count'], r['last_solved_at']))
        for i, r in enumerate(rows, start=1):
            r['rank'] = i
        return rows

    def get(self, request):
        question_id = request.query_params.get('question')
        rows = self.rows(question_id)
        if request.query_params.get('export') != 'xlsx':
            return Response({'scope': 'question' if question_id else 'overall', 'rows': rows})
        wb = Workbook()
        ws = wb.active
        ws.title = 'Leaderboard'
        ws.append(['Rank', 'Student', 'USN', 'Semester', 'Section', 'Problems solved', 'Last solved at'])
        for r in rows:
            ws.append([r['rank'], r['student'], r['usn'], r['semester'], r['section'], r['solved_count'],
                       r['last_solved_at'].strftime('%d-%m-%Y %H:%M')])
        resp = HttpResponse(content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        resp['Content-Disposition'] = 'attachment; filename="javaarena_leaderboard.xlsx"'
        wb.save(resp)
        return resp
