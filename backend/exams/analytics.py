"""Dashboards and analytics. Every number here is computed from the database."""
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Avg, Count, Max, Min, Q
from django.db.models.functions import TruncDate
from django.utils import timezone
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsFullFaculty, IsStudent
from accounts.serializers import UserSerializer
from learning.models import Topic
from questions.models import Question, MCQQuestion
from submissions.models import Submission
from submissions.views import submission_brief
from . import services
from .models import Exam, ExamAttempt, ExamRetake, StudentAnswer
from .views import exam_brief, student_result

User = get_user_model()


def pct(part, whole):
    return round(100 * part / whole, 1) if whole else 0


def daily_activity(qs, days=14):
    """[{date, submissions, accepted}] for the last `days` days, zero-filled."""
    today = timezone.localdate()
    start = today - timedelta(days=days - 1)
    rows = (qs.filter(submitted_at__date__gte=start).annotate(day=TruncDate('submitted_at')).values('day')
            .annotate(total=Count('id'), accepted=Count('id', filter=Q(status='Accepted'))))
    by_day = {r['day']: r for r in rows}
    out = []
    for i in range(days):
        d = start + timedelta(days=i)
        r = by_day.get(d, {})
        out.append({'date': d.isoformat(), 'submissions': r.get('total', 0), 'accepted': r.get('accepted', 0)})
    return out


def activity_board(student, weeks=26):
    """
    The student's activity board (like a contribution calendar): every day of the last `weeks`
    weeks that had activity, with streaks. Days without activity are left out.
    """
    today = timezone.localdate()
    # Start on the Sunday that begins the first column.
    start = today - timedelta(days=(today.weekday() + 1) % 7 + 7 * (weeks - 1))
    subs = Submission.objects.filter(student=student, kind='practice')
    rows = (subs.filter(submitted_at__date__gte=start).annotate(day=TruncDate('submitted_at')).values('day')
            .annotate(total=Count('id'), accepted=Count('id', filter=Q(status='Accepted')),
                      problems=Count('question_id', distinct=True)))
    days = {r['day']: {'date': r['day'].isoformat(), 'submissions': r['total'], 'accepted': r['accepted'],
                       'problems': r['problems'], 'exams': []} for r in rows}
    for a in (ExamAttempt.objects.filter(student=student, started_at__date__gte=start).exclude(status='in_progress')
              .select_related('exam')):
        d = timezone.localtime(a.started_at).date()
        entry = days.setdefault(d, {'date': d.isoformat(), 'submissions': 0, 'accepted': 0, 'problems': 0, 'exams': []})
        entry['exams'].append(a.exam.title)

    # Streaks count every active day the student has ever had, not only the days on the board.
    active = set(subs.annotate(day=TruncDate('submitted_at')).values_list('day', flat=True).distinct())
    active |= {timezone.localtime(t).date() for t in
               ExamAttempt.objects.filter(student=student).exclude(status='in_progress').values_list('started_at', flat=True)}
    longest = run = 0
    previous = None
    for d in sorted(active):
        run = run + 1 if previous and d - previous == timedelta(days=1) else 1
        longest = max(longest, run)
        previous = d
    current = 0
    cursor = today if today in active else today - timedelta(days=1)   # today not done yet keeps the streak alive
    while cursor in active:
        current += 1
        cursor -= timedelta(days=1)
    busiest = max(days.values(), key=lambda x: x['submissions'], default=None)
    return {
        'start': start.isoformat(), 'today': today.isoformat(), 'weeks': weeks,
        'days': sorted(days.values(), key=lambda x: x['date']),
        'current_streak': current, 'longest_streak': longest, 'active_days': len(active),
        'active_today': today in active,
        'busiest': ({'date': busiest['date'], 'submissions': busiest['submissions']}
                    if busiest and busiest['submissions'] else None),
    }


def verdict_breakdown(qs):
    return [{'status': r['status'], 'count': r['n']}
            for r in qs.values('status').annotate(n=Count('id')).order_by('-n')]


def topic_performance(sub_qs, answer_qs):
    """Per topic: coding acceptance and MCQ accuracy."""
    coding = {r['question__topic']: r for r in sub_qs.values('question__topic').annotate(
        total=Count('id'), accepted=Count('id', filter=Q(status='Accepted')))}
    mcq = {r['exam_question__mcq__topic']: r for r in answer_qs.filter(
        exam_question__mcq__isnull=False, is_correct__isnull=False).values('exam_question__mcq__topic').annotate(
        total=Count('id'), correct=Count('id', filter=Q(is_correct=True)))}
    rows = []
    for t in Topic.objects.filter(pk__in=[k for k in set(coding) | set(mcq) if k]):
        c, m = coding.get(t.id, {}), mcq.get(t.id, {})
        rows.append({'topic_id': t.id, 'topic': t.title, 'order': t.order,
                     'submissions': c.get('total', 0), 'accepted': c.get('accepted', 0),
                     'coding_success': pct(c.get('accepted', 0), c.get('total', 0)),
                     'mcq_answered': m.get('total', 0), 'mcq_accuracy': pct(m.get('correct', 0), m.get('total', 0))})
    return sorted(rows, key=lambda r: (r['order'], r['topic_id']))


def closed_attempts():
    return ExamAttempt.objects.exclude(status='in_progress')


# ---- Faculty ------------------------------------------------------------------------------
class FacultyDashboardView(APIView):
    permission_classes = [IsFullFaculty]

    def get(self, request):
        now = timezone.now()
        students = User.objects.filter(role='student')
        subs = Submission.objects.all()
        published = Exam.objects.filter(status='published')
        solved = (subs.filter(status='Accepted').values('student', 'student__full_name', 'student__roll_number')
                  .annotate(solved=Count('question', distinct=True)).order_by('-solved')[:5])
        recent = []
        for s in subs.select_related('question', 'student')[:8]:
            row = submission_brief(s)
            row['student'] = {'id': s.student_id, 'full_name': s.student.full_name, 'usn': s.student.roll_number}
            recent.append(row)
        total_subs = subs.count()
        return Response({
            'totals': {
                'students': students.count(),
                'active_students': students.filter(is_active=True, last_seen_at__gte=now - timedelta(days=7)).count(),
                'coding_questions': Question.objects.count(),
                'mcq_questions': MCQQuestion.objects.count(),
                'active_exams': published.filter(start_at__lte=now, end_at__gte=now).count(),
                'upcoming_exams': published.filter(start_at__gt=now).count(),
                'completed_exams': published.filter(end_at__lt=now).count(),
                'submissions': total_subs,
            },
            'acceptance_rate': pct(subs.filter(status='Accepted').count(), total_subs),
            'verdicts': verdict_breakdown(subs),
            'activity': daily_activity(subs),
            'recent_submissions': recent,
            'top_students': [{'id': r['student'], 'full_name': r['student__full_name'],
                              'usn': r['student__roll_number'], 'solved': r['solved']} for r in solved],
            'upcoming': [exam_brief(e) for e in published.filter(end_at__gte=now).prefetch_related('exam_questions').order_by('start_at')[:4]],
        })


def student_exam_history(student, staff=False):
    services.close_expired(ExamAttempt.objects.filter(student=student))
    return [student_result(a, staff) for a in
            closed_attempts().filter(student=student).select_related('exam').order_by('-submitted_at')]


def student_overview(student, staff=False):
    """`staff=False` is the student's own view: examinations whose results faculty have not
    released yet are left out of every figure, so nothing about them can be worked out."""
    subs = Submission.objects.filter(student=student)
    if not staff:
        subs = subs.exclude(pk__in=services.withheld_submission_ids(student))
    practice = subs.filter(kind='practice')
    solved_ids = set(practice.filter(status='Accepted').values_list('question_id', flat=True))
    by_diff = {d: 0 for d in ('Easy', 'Medium', 'Hard')}
    for q in Question.objects.filter(pk__in=solved_ids).values('difficulty'):
        by_diff[q['difficulty']] = by_diff.get(q['difficulty'], 0) + 1
    attempts = closed_attempts().filter(student=student)
    taken = attempts.count()
    if not staff:
        attempts = attempts.filter(exam__results_released=True)
    exam_pcts = [float(a.score) / float(a.total_marks) * 100 for a in attempts if a.total_marks]
    return {
        'solved': len(solved_ids), 'solved_by_difficulty': by_diff,
        'total_problems': Question.objects.filter(is_active=True, in_library=True).count(),
        'submissions': subs.count(),
        'acceptance_rate': pct(subs.filter(status='Accepted').count(), subs.count()),
        'exams_taken': taken,
        'exam_average_percent': round(sum(exam_pcts) / len(exam_pcts), 1) if exam_pcts else None,
        'activity': daily_activity(subs),
        'verdicts': verdict_breakdown(subs),
        'topic_performance': topic_performance(subs, StudentAnswer.objects.filter(attempt__in=attempts)),
    }


class FacultyStudentPerformanceView(APIView):
    permission_classes = [IsFullFaculty]

    def get(self, request, pk):
        student = get_object_or_404(User.objects.select_related('dept'), pk=pk, role='student')
        data = student_overview(student, staff=True)
        data['student'] = UserSerializer(student).data
        data['recent_submissions'] = [submission_brief(s) for s in
                                      Submission.objects.filter(student=student).select_related('question')[:25]]
        data['exam_history'] = student_exam_history(student, staff=True)
        return Response(data)


class FacultyTopicProgressView(APIView):
    """
    Topic-wise practice progress: for every topic (and each challenge in it) how many students have
    submitted and how many have solved it. Optional filters: ?semester=&section= (division).
    """
    permission_classes = [IsFullFaculty]

    def get(self, request):
        p = request.query_params
        students = User.objects.filter(role='student', is_active=True)
        if str(p.get('semester', '')).isdigit():
            students = students.filter(semester=int(p['semester']))
        if p.get('section'):
            students = students.filter(section__iexact=str(p['section']).strip())
        student_ids = set(students.values_list('id', flat=True))
        problems = list(Question.objects.filter(is_active=True, in_library=True).select_related('topic', 'topic__parent').order_by('id'))
        attempted, solved, submissions = {}, {}, {}
        rows = Submission.objects.filter(kind='practice', student_id__in=student_ids,
                                         question__in=problems).values_list('student_id', 'question_id', 'status')
        for student_id, question_id, status in rows:
            attempted.setdefault(question_id, set()).add(student_id)
            submissions[question_id] = submissions.get(question_id, 0) + 1
            if status == 'Accepted':
                solved.setdefault(question_id, set()).add(student_id)

        groups = {}
        for q in problems:
            t = q.topic
            key = t.id if t else 0
            if key not in groups:
                sort = ((t.parent.order, t.parent_id, 1, t.order, t.id) if t and t.parent_id
                        else (t.order, t.id, 0, 0, 0) if t else (10 ** 6, 0, 0, 0, 0))
                groups[key] = {'topic_id': t.id if t else None, 'topic': t.title if t else 'Other challenges',
                               'parent': t.parent.title if t and t.parent_id else None, 'sort': sort, 'problems': []}
            groups[key]['problems'].append(q)

        topics = []
        for g in sorted(groups.values(), key=lambda g: g['sort']):
            ids = [q.id for q in g['problems']]
            tried = set().union(*(attempted.get(i, set()) for i in ids))
            solved_any = set().union(*(solved.get(i, set()) for i in ids))
            completed = set.intersection(*(solved.get(i, set()) for i in ids)) if ids else set()
            topics.append({
                'topic_id': g['topic_id'], 'topic': g['topic'], 'parent': g['parent'], 'problem_count': len(ids),
                'students_submitted': len(tried), 'students_solved_any': len(solved_any), 'students_completed': len(completed),
                'submissions': sum(submissions.get(i, 0) for i in ids),
                'problems': [{'id': q.id, 'title': q.title, 'difficulty': q.difficulty,
                              'students_submitted': len(attempted.get(q.id, ())), 'students_solved': len(solved.get(q.id, ())),
                              'submissions': submissions.get(q.id, 0)} for q in g['problems']],
            })
        return Response({'total_students': len(student_ids), 'topics': topics})


class FacultyTopicStudentsView(APIView):
    """
    Who has submitted: one row per student for a topic (?topic=<id>, 0 = challenges without a topic)
    or for a single challenge (?question=<id>).
    Filters: ?semester=&section=&status=submitted|solved|completed|not_submitted. ?export=xlsx downloads the list.
    """
    permission_classes = [IsFullFaculty]
    STATUS_LABEL = {'completed': 'Completed', 'solved': 'Solved some', 'attempted': 'Submitted, not solved',
                    'not_submitted': 'Not submitted'}

    def get(self, request):
        p = request.query_params
        library = Question.objects.filter(is_active=True, in_library=True).select_related('topic')
        if p.get('question'):
            question = get_object_or_404(library, pk=p['question'])
            problems, scope = [question], {'kind': 'challenge', 'title': question.title,
                                           'topic': question.topic.title if question.topic else None}
        else:
            topic_id = int(p['topic']) if str(p.get('topic', '')).isdigit() else 0
            if topic_id:
                topic = get_object_or_404(Topic, pk=topic_id)
                problems, scope = list(library.filter(topic=topic)), {'kind': 'topic', 'title': topic.title, 'topic': topic.title}
            else:
                problems, scope = list(library.filter(topic__isnull=True)), {'kind': 'topic', 'title': 'Other challenges', 'topic': None}
        students = User.objects.filter(role='student', is_active=True)
        semester = p.get('semester') if str(p.get('semester', '')).isdigit() else ''
        section = str(p.get('section', '')).strip().upper()[:5]
        if semester:
            students = students.filter(semester=int(semester))
        if section:
            students = students.filter(section__iexact=section)
        students = list(students)

        stats = {}
        subs = Submission.objects.filter(kind='practice', question__in=problems, student__in=students).values_list(
            'student_id', 'question_id', 'status', 'submitted_at')
        for student_id, question_id, status, at in subs:
            s = stats.setdefault(student_id, {'attempted': set(), 'solved': set(), 'submissions': 0, 'last': at})
            s['attempted'].add(question_id)
            s['submissions'] += 1
            s['last'] = max(s['last'], at)
            if status == 'Accepted':
                s['solved'].add(question_id)

        total = len(problems)
        rows = []
        for u in students:
            s = stats.get(u.id)
            solved, attempted = (len(s['solved']), len(s['attempted'])) if s else (0, 0)
            status = ('not_submitted' if not attempted else 'completed' if total and solved == total
                      else 'solved' if solved else 'attempted')
            rows.append({'id': u.id, 'usn': u.roll_number, 'full_name': u.full_name, 'semester': u.semester, 'section': u.section,
                         'solved': solved, 'attempted': attempted, 'total': total, 'submissions': s['submissions'] if s else 0,
                         'last_submitted_at': s['last'] if s else None, 'status': status})
        counts = {'all': len(rows), 'submitted': sum(1 for r in rows if r['attempted']),
                  'solved': sum(1 for r in rows if r['solved']), 'completed': sum(1 for r in rows if r['status'] == 'completed'),
                  'not_submitted': sum(1 for r in rows if not r['attempted'])}
        wanted = p.get('status', '')
        keep = {'submitted': lambda r: r['attempted'] > 0, 'solved': lambda r: r['solved'] > 0,
                'completed': lambda r: r['status'] == 'completed', 'not_submitted': lambda r: r['attempted'] == 0}.get(wanted)
        if keep:
            rows = [r for r in rows if keep(r)]
        rows.sort(key=lambda r: ((r['usn'] or '').upper(), r['full_name']))

        if p.get('export') == 'xlsx':
            return self.workbook(scope, rows, total, semester, section, wanted)
        return Response({'scope': scope, 'total_challenges': total, 'counts': counts, 'students': rows})

    def workbook(self, scope, rows, total, semester, section, wanted):
        from django.conf import settings
        from django.http import HttpResponse
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
        from openpyxl.utils import get_column_letter

        single = scope['kind'] == 'challenge'
        columns = (['Sl. No.', 'USN', 'Name', 'Semester', 'Division', 'Status', 'Submissions', 'Last Submitted'] if single else
                   ['Sl. No.', 'USN', 'Name', 'Semester', 'Division', 'Challenges Solved', 'Challenges Attempted',
                    'Total Challenges', 'Submissions', 'Status', 'Last Submitted'])
        widths = [8, 18, 30, 10, 10, 24, 13, 20] if single else [8, 18, 30, 10, 10, 13, 13, 13, 13, 24, 20]
        last = get_column_letter(len(columns))
        wb = Workbook()
        ws = wb.active
        ws.title = 'Students'
        centre = Alignment(horizontal='center', vertical='center', wrap_text=True)

        def heading(row, text, size, bold=True):
            ws.merge_cells(f'A{row}:{last}{row}')
            cell = ws.cell(row=row, column=1, value=text)
            cell.font, cell.alignment = Font(size=size, bold=bold), centre
            ws.row_dimensions[row].height = size + 10

        group = {'submitted': 'Students who submitted', 'solved': 'Students who solved', 'completed': 'Students who completed',
                 'not_submitted': 'Students who have not submitted'}.get(wanted, 'All students')
        heading(1, settings.COLLEGE_NAME, 16)
        heading(2, settings.DEPARTMENT_NAME, 13)
        heading(3, (f'Coding Challenge: {scope["title"]}' + (f'  (Topic: {scope["topic"]})' if scope['topic'] else ''))
                if single else f'Topic: {scope["title"]}  ({total} coding challenges)', 13)
        heading(4, f'{"Semester " + semester if semester else "All semesters"}    |    '
                   f'{"Division " + section if section else "All divisions"}    |    {group}: {len(rows)}', 11)
        heading(5, f'Generated on {timezone.localtime().strftime("%d-%m-%Y %H:%M")}', 10, bold=False)

        head = 7
        thin = Side(style='thin', color='999999')
        border = Border(left=thin, right=thin, top=thin, bottom=thin)
        for col, title in enumerate(columns, start=1):
            cell = ws.cell(row=head, column=col, value=title)
            cell.font, cell.alignment, cell.border = Font(bold=True), centre, border
            cell.fill = PatternFill('solid', fgColor='E5E7EB')
        ws.row_dimensions[head].height = 30
        colours = {'completed': '15803D', 'solved': '1D4ED8', 'attempted': 'B45309', 'not_submitted': 'B91C1C'}
        for n, r in enumerate(rows, start=1):
            when = timezone.localtime(r['last_submitted_at']).strftime('%d-%m-%Y %H:%M') if r['last_submitted_at'] else ''
            label = ({'completed': 'Solved', 'attempted': 'Submitted, not solved', 'not_submitted': 'Not submitted'}[r['status']]
                     if single else self.STATUS_LABEL[r['status']])
            values = ([n, r['usn'] or '', r['full_name'], r['semester'], r['section'], label, r['submissions'], when] if single else
                      [n, r['usn'] or '', r['full_name'], r['semester'], r['section'], r['solved'], r['attempted'], r['total'],
                       r['submissions'], label, when])
            for col, value in enumerate(values, start=1):
                cell = ws.cell(row=head + n, column=col, value=value)
                cell.border = border
                cell.alignment = Alignment(horizontal='left' if col in (2, 3) else 'center', vertical='center')
                if value == label and col > 3:
                    cell.font = Font(bold=True, color=colours[r['status']])
        if not rows:
            ws.merge_cells(f'A{head + 1}:{last}{head + 1}')
            ws.cell(row=head + 1, column=1, value='No students match this selection.').alignment = centre
        for col, width in enumerate(widths, start=1):
            ws.column_dimensions[get_column_letter(col)].width = width
        ws.freeze_panes = ws.cell(row=head + 1, column=1)
        ws.print_title_rows = f'{head}:{head}'
        ws.page_setup.orientation = 'landscape'
        ws.sheet_properties.pageSetUpPr.fitToPage = True
        ws.page_setup.fitToHeight = 0

        name = ''.join(ch if ch.isalnum() else '_' for ch in scope['title'])[:50].strip('_') or 'topic'
        resp = HttpResponse(content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        resp['Content-Disposition'] = f'attachment; filename="{name}_students.xlsx"'
        wb.save(resp)
        return resp


# ---- Student --------------------------------------------------------------------------------
class StudentDashboardView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        student = request.user
        data = student_overview(student)
        now = timezone.now()
        exams = list(Exam.visible_to(student).prefetch_related('exam_questions').filter(end_at__gte=now).order_by('start_at'))
        used = dict(ExamAttempt.objects.filter(student=student).values_list('exam').annotate(n=Count('id')))
        open_attempts = dict(ExamAttempt.objects.filter(student=student, status='in_progress').values_list('exam_id', 'id'))

        def row(e):
            r = exam_brief(e)
            r.update(attempts_used=used.get(e.id, 0), in_progress_attempt=open_attempts.get(e.id))
            return r

        data['available_exams'] = [row(e) for e in exams if e.phase(now) == 'active'
                                   and (e.id in open_attempts or used.get(e.id, 0) < e.max_attempts)]
        # Re-attempts granted by faculty that are open now, with their own closing time.
        listed = {r['id'] for r in data['available_exams']}
        for r in ExamRetake.pending(student).filter(start_at__lte=now).select_related('exam').prefetch_related('exam__exam_questions'):
            if r.exam_id not in listed and r.exam.status == 'published':
                item = row(r.exam)
                item.update(end_at=r.end_at, retake=True)
                data['available_exams'].append(item)
                listed.add(r.exam_id)
        data['upcoming_exams'] = [row(e) for e in exams if e.phase(now) == 'upcoming']
        data['recent_submissions'] = [submission_brief(s) for s in
                                      Submission.objects.filter(student=student)
                                      .exclude(pk__in=services.withheld_submission_ids(student)).select_related('question')[:6]]
        data['recent_results'] = student_exam_history(student)[:4]
        data['board'] = activity_board(student)
        return Response(data)


class StudentPerformanceView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        return Response(student_overview(request.user))
