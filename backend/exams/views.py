from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import F
from django.http import HttpResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from openpyxl import Workbook
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsFaculty, IsStudent
from accounts.utils import audit, IPThrottle
from questions.models import MCQQuestion, Question
from questions.serializers import student_mcq, student_problem_detail, topic_brief
from submissions import judge
from submissions.views import read_code, raw_run, runner_down
from . import services
from .models import Exam, ExamQuestion, ExamAssignment, ExamAttempt, ExamRetake

User = get_user_model()


def exam_qs():
    return Exam.objects.prefetch_related('exam_questions')


def own(request, qs, path=''):
    """Faculty with access to examinations only see and manage the examinations they created."""
    return qs.filter(**{f'{path}created_by': request.user}) if request.user.exams_only else qs


def exam_brief(exam):
    return {
        'id': exam.id, 'title': exam.title, 'subject': exam.subject, 'instructions': exam.instructions, 'semester': exam.semester,
        'section': exam.section, 'start_at': exam.start_at, 'end_at': exam.end_at,
        'duration_minutes': exam.duration_minutes, 'total_marks': exam.total_marks,
        'passing_marks': exam.passing_marks, 'max_attempts': exam.max_attempts,
        'negative_marks': exam.negative_marks, 'kind': exam.kind, 'phase': exam.phase(),
        'question_count': exam.questions_per_student,       # what each student sees
        'pool_count': len(exam.exam_questions.all()),         # what faculty selected
        'mcq_pick': exam.mcq_pick, 'coding_pick': exam.coding_pick,
        'require_fullscreen': exam.require_fullscreen, 'max_violations': exam.max_violations,
        'results_released': exam.results_released,
    }


def _loaded_questions(exam):
    return (exam.exam_questions.select_related('mcq', 'coding', 'mcq__topic', 'coding__topic')
            .prefetch_related('mcq__options', 'coding__test_cases', 'coding__code_templates'))


def student_question(eq):
    """Student-safe exam question (no correct flags, explanations, hidden cases or driver code)."""
    data = {'id': eq.id, 'marks': eq.marks, 'type': 'mcq' if eq.mcq_id else 'coding'}
    if eq.mcq_id:
        data['mcq'] = student_mcq(eq.mcq)
    else:
        problem = student_problem_detail(eq.coding)
        problem['hints'] = []              # clues are for practice only, never in an examination
        problem.pop('status', None)
        data['coding'] = problem
    return data


# =========================== Faculty ====================================================
def _dec(value, field, minimum=Decimal('0')):
    try:
        d = Decimal(str(value))
    except (InvalidOperation, TypeError):
        raise ValidationError({field: 'Enter a valid number.'})
    if d < minimum or d > 9999:
        raise ValidationError({field: 'Value is out of range.'})
    return d


def _apply_exam_payload(exam, data, creating):
    errors = {}

    def text(key, limit, required=False):
        if key in data or (creating and required):
            value = str(data.get(key, '')).strip()
            if required and not value:
                errors[key] = 'This field is required.'
            setattr(exam, key, value[:limit])

    text('title', 200, required=True)
    text('instructions', 20000)
    text('subject', 80)
    if 'semester' in data:
        exam.semester = int(data['semester']) if data['semester'] not in (None, '') else None
    if 'section' in data:
        exam.section = str(data['section'] or '').strip().upper()[:5]
    for key in ('start_at', 'end_at'):
        if key in data or creating:
            dt = parse_datetime(str(data.get(key, '')))
            if dt is None:
                errors[key] = 'Enter a valid date and time.'
            else:
                setattr(exam, key, dt if timezone.is_aware(dt) else timezone.make_aware(dt))
    for key, lo, hi in (('duration_minutes', 1, 600), ('max_attempts', 1, 10), ('max_violations', 0, 20),
                        ('mcq_pick', 0, 500), ('coding_pick', 0, 100)):
        if key in data:
            try:
                value = int(data[key])
            except (TypeError, ValueError):
                value = -1
            if not lo <= value <= hi:
                errors[key] = f'Must be between {lo} and {hi}.'
            else:
                setattr(exam, key, value)
    if 'passing_marks' in data:
        exam.passing_marks = _dec(data['passing_marks'], 'passing_marks')
    if 'negative_marks' in data:
        exam.negative_marks = _dec(data['negative_marks'], 'negative_marks')
    for key in ('shuffle_questions', 'allow_review', 'require_fullscreen', 'results_released'):
        if key in data:
            setattr(exam, key, bool(data[key]))
    if not errors and exam.start_at and exam.end_at and exam.end_at <= exam.start_at:
        errors['end_at'] = 'End time must be after the start time.'
    if errors:
        raise ValidationError(errors)


def _write_questions(exam, items, user):
    if not isinstance(items, list):
        raise ValidationError({'questions': 'Expected a list.'})
    rows, seen = [], set()
    # Questions that are in the examination already may stay, whoever wrote them.
    present = {('mcq', q.mcq_id) if q.mcq_id else ('coding', q.coding_id) for q in exam.exam_questions.all()}
    for i, item in enumerate(items):
        kind, qid = item.get('type'), item.get('id')
        if kind not in ('mcq', 'coding') or (kind, qid) in seen:
            raise ValidationError({'questions': 'Invalid or duplicate question in selection.'})
        seen.add((kind, qid))
        model = MCQQuestion if kind == 'mcq' else Question
        obj = model.objects.filter(pk=qid).first()
        if obj is None:
            raise ValidationError({'questions': 'A selected question no longer exists.'})
        if user.exams_only and (kind, qid) not in present and (kind == 'coding' or obj.created_by_id != user.id):
            raise ValidationError({'questions': 'You can use only the MCQs you added yourself.'})
        # Marks live only on the examination: every selected question must be given marks here.
        if item.get('marks') in (None, ''):
            raise ValidationError({'questions': 'Enter the marks for every selected question.'})
        marks = _dec(item['marks'], 'questions', Decimal('0.25'))
        rows.append(ExamQuestion(exam=exam, order=i, marks=marks, **{kind: obj}))
    exam.exam_questions.all().delete()
    ExamQuestion.objects.bulk_create(rows)


def _write_assignments(exam, ids):
    if not isinstance(ids, list):
        raise ValidationError({'student_ids': 'Expected a list.'})
    students = User.objects.filter(pk__in=ids, role='student')
    exam.assignments.all().delete()
    ExamAssignment.objects.bulk_create([ExamAssignment(exam=exam, student=s) for s in students])


def faculty_exam_detail(exam):
    data = exam_brief(exam)
    data.update(status=exam.status, shuffle_questions=exam.shuffle_questions, allow_review=exam.allow_review,
                attempt_count=exam.attempts.count(), questions=[], created_at=exam.created_at)
    for eq in _loaded_questions(exam):
        q = eq.mcq or eq.coding
        data['questions'].append({
            'exam_question_id': eq.id, 'type': 'mcq' if eq.mcq_id else 'coding', 'id': q.id, 'marks': eq.marks,
            'title': q.statement[:160] if eq.mcq_id else q.title, 'difficulty': q.difficulty,
            'topic': topic_brief(q.topic)})
    data['students'] = [{'id': a.student_id, 'full_name': a.student.full_name, 'usn': a.student.roll_number}
                        for a in exam.assignments.select_related('student')]
    return data


class FacultyExamsView(APIView):
    permission_classes = [IsFaculty]

    def get(self, request):
        rows = []
        for exam in own(request, exam_qs()):
            row = exam_brief(exam)
            row.update(status=exam.status, attempt_count=exam.attempts.exclude(status='in_progress').count(),
                       allow_review=exam.allow_review)
            rows.append(row)
        return Response(rows)

    @transaction.atomic
    def post(self, request):
        exam = Exam(created_by=request.user)
        _apply_exam_payload(exam, request.data, creating=True)
        exam.save()
        _write_questions(exam, request.data.get('questions', []), request.user)
        _write_assignments(exam, request.data.get('student_ids', []))
        audit(request, 'exam.create', exam)
        return Response(faculty_exam_detail(exam), status=201)


class FacultyExamDetailView(APIView):
    permission_classes = [IsFaculty]

    def get(self, request, pk):
        return Response(faculty_exam_detail(get_object_or_404(own(request, exam_qs()), pk=pk)))

    @transaction.atomic
    def patch(self, request, pk):
        exam = get_object_or_404(own(request, Exam.objects.all()), pk=pk)
        before = (exam.mcq_pick, exam.coding_pick)
        _apply_exam_payload(exam, request.data, creating=False)
        if (exam.mcq_pick, exam.coding_pick) != before and exam.attempts.exists():
            raise ValidationError({'questions': 'The number of questions shown to each student cannot be changed after students have started.'})
        exam.save()
        if 'questions' in request.data:
            if exam.attempts.exists():
                raise ValidationError({'questions': 'Questions cannot be changed after students have started this examination.'})
            _write_questions(exam, request.data['questions'], request.user)
        if 'student_ids' in request.data:
            _write_assignments(exam, request.data['student_ids'])
        audit(request, 'exam.update', exam, fields=sorted(request.data.keys()))
        return Response(faculty_exam_detail(exam))

    def delete(self, request, pk):
        exam = get_object_or_404(own(request, Exam.objects.all()), pk=pk)
        if exam.attempts.exists() and not request.query_params.get('force'):
            return Response({'detail': 'This examination has student attempts. Deleting it removes their results.'},
                            status=409)
        audit(request, 'exam.delete', exam, attempts=exam.attempts.count())
        exam.delete()
        return Response(status=204)


class FacultyExamPublishView(APIView):
    permission_classes = [IsFaculty]

    def post(self, request, pk):
        exam = get_object_or_404(own(request, exam_qs()), pk=pk)
        publish = bool(request.data.get('publish', True))
        if publish:
            if not exam.exam_questions.exists():
                raise ValidationError({'detail': 'Add at least one question before publishing.'})
            if exam.end_at <= timezone.now():
                raise ValidationError({'detail': 'The end time is in the past. Update the schedule first.'})
            if exam.pool_problem():
                raise ValidationError({'detail': exam.pool_problem()})
            if exam.passing_marks > exam.total_marks:
                raise ValidationError({'detail': 'Passing marks cannot exceed total marks.'})
        exam.status = 'published' if publish else 'draft'
        exam.save(update_fields=['status'])
        audit(request, 'exam.publish' if publish else 'exam.unpublish', exam)
        return Response(faculty_exam_detail(exam))


class FacultyExamPreviewView(APIView):
    """The complete examination exactly as a student will see it."""
    permission_classes = [IsFaculty]

    def get(self, request, pk):
        exam = get_object_or_404(own(request, exam_qs()), pk=pk)
        data = exam_brief(exam)
        data['questions'] = [student_question(eq) for eq in _loaded_questions(exam)]
        return Response(data)


def attempt_row(a):
    return {'attempt_id': a.id, 'attempt_no': a.attempt_no, 'status': a.status, 'score': a.score,
            'total_marks': a.total_marks, 'passed': a.passed, 'evaluated': a.evaluated_at is not None,
            'mcq_correct': a.mcq_correct, 'mcq_wrong': a.mcq_wrong, 'tab_switch_count': a.tab_switch_count,
            'malpractice': a.malpractice, 'malpractice_note': a.malpractice_note,
            'started_at': a.started_at, 'submitted_at': a.submitted_at}


def results_workbook(exam, rows, semester='', section=''):
    """Excel result sheet: college / department / examination heading, then one row per attempt (USN first)."""
    from django.conf import settings
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    columns = ['Sl. No.', 'USN', 'Name', 'Semester', 'Division', 'Marks Obtained', 'Maximum Marks', 'Result',
               'MCQ Correct', 'MCQ Wrong', 'Violations', 'Malpractice', 'Attempt', 'Submitted At', 'Submission']
    last = get_column_letter(len(columns))
    wb = Workbook()
    ws = wb.active
    ws.title = 'Results'
    centre = Alignment(horizontal='center', vertical='center', wrap_text=True)

    def heading(row, text, size, bold=True):
        ws.merge_cells(f'A{row}:{last}{row}')
        cell = ws.cell(row=row, column=1, value=text)
        cell.font, cell.alignment = Font(size=size, bold=bold), centre
        ws.row_dimensions[row].height = size + 10

    semester_label = f'Semester {semester}' if semester else (f'Semester {exam.semester}' if exam.semester else 'All semesters')
    division_label = f'Division {section}' if section else (f'Division {exam.section}' if exam.section else 'All divisions')
    heading(1, settings.COLLEGE_NAME, 16)
    heading(2, settings.DEPARTMENT_NAME, 13)
    heading(3, f'Examination: {exam.title}' + (f' ({exam.subject})' if exam.subject else ''), 13)
    heading(4, f'{semester_label}    |    {division_label}    |    Maximum Marks: {float(exam.total_marks):g}    |    '
               f'Passing Marks: {float(exam.passing_marks):g}', 11)
    heading(5, f'Date: {timezone.localtime(exam.start_at).strftime("%d-%m-%Y")}    |    Duration: {exam.duration_minutes} minutes    |    '
               f'Students: {len({r["student"]["id"] for r in rows})}', 11, bold=False)

    header_row = 7
    thin = Side(style='thin', color='999999')
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for col, title in enumerate(columns, start=1):
        cell = ws.cell(row=header_row, column=col, value=title)
        cell.font, cell.alignment, cell.border = Font(bold=True), centre, border
        cell.fill = PatternFill('solid', fgColor='E5E7EB')
    ws.row_dimensions[header_row].height = 30

    ordered = sorted(rows, key=lambda r: ((r['student']['usn'] or '').upper(), r['attempt_no']))
    for n, r in enumerate(ordered, start=1):
        s = r['student']
        result = 'Malpractice' if r['malpractice'] else ('Evaluating' if not r['evaluated'] else ('Pass' if r['passed'] else 'Fail'))
        values = [n, s['usn'] or '', s['full_name'], s['semester'], s['section'], float(r['score']), float(r['total_marks']), result,
                  r['mcq_correct'], r['mcq_wrong'], r['tab_switch_count'], 'BOOKED' if r['malpractice'] else '', r['attempt_no'],
                  timezone.localtime(r['submitted_at']).strftime('%d-%m-%Y %H:%M') if r['submitted_at'] else '',
                  'Auto-submitted' if r['status'] == 'auto_submitted' else 'Submitted']
        for col, value in enumerate(values, start=1):
            cell = ws.cell(row=header_row + n, column=col, value=value)
            cell.border = border
            cell.alignment = Alignment(horizontal='left' if col in (2, 3) else 'center', vertical='center')
            if col == 8:
                cell.font = Font(bold=True, color={'Pass': '15803D', 'Fail': 'B91C1C', 'Malpractice': 'B91C1C'}.get(result, '000000'))
    if not ordered:
        ws.merge_cells(f'A{header_row + 1}:{last}{header_row + 1}')
        ws.cell(row=header_row + 1, column=1, value='No attempts match this selection.').alignment = centre

    for col, width in enumerate([8, 18, 30, 10, 10, 15, 15, 14, 12, 11, 11, 13, 9, 18, 16], start=1):
        ws.column_dimensions[get_column_letter(col)].width = width
    ws.freeze_panes = ws.cell(row=header_row + 1, column=1)
    ws.print_title_rows = f'{header_row}:{header_row}'
    ws.page_setup.orientation = 'landscape'
    ws.page_setup.fitToWidth = 1
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToHeight = 0

    name = f'{exam.title}_{semester_label}_{division_label}'.replace(' ', '_')
    name = ''.join(ch for ch in name if ch.isalnum() or ch in '_-')[:80] or f'exam_{exam.id}'
    resp = HttpResponse(content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    resp['Content-Disposition'] = f'attachment; filename="{name}_results.xlsx"'
    wb.save(resp)
    return resp


class FacultyExamResultsView(APIView):
    permission_classes = [IsFaculty]

    def get(self, request, pk):
        exam = get_object_or_404(own(request, exam_qs()), pk=pk)
        services.close_expired(exam.attempts.all())
        # Optional filters: ?semester=3&section=A (section = division). They apply to the table,
        # the summary figures and the Excel export alike.
        p = request.query_params
        semester = p.get('semester') if str(p.get('semester', '')).isdigit() else ''
        section = str(p.get('section', '')).strip().upper()[:5]
        qs = exam.attempts.exclude(status='in_progress').select_related('student')
        if semester:
            qs = qs.filter(student__semester=int(semester))
        if section:
            qs = qs.filter(student__section__iexact=section)
        attempts = list(qs.order_by('-score'))
        for a in attempts:
            services.ensure_evaluated(a)
        # Coding answers that lost marks and that no faculty member has looked at yet.
        waiting = {}
        from .models import StudentAnswer
        for ans in (StudentAnswer.objects.filter(attempt__in=attempts, exam_question__coding__isnull=False,
                                                 manual_marks__isnull=True).exclude(code='')
                    .select_related('exam_question')):
            if ans.code.strip() and ans.awarded_marks < ans.exam_question.marks:
                waiting[ans.attempt_id] = waiting.get(ans.attempt_id, 0) + 1
        rows = []
        for a in attempts:
            row = attempt_row(a)
            row['needs_review'] = 0 if a.malpractice else waiting.get(a.id, 0)
            row['student'] = {'id': a.student_id, 'full_name': a.student.full_name, 'usn': a.student.roll_number,
                              'semester': a.student.semester, 'section': a.student.section}
            rows.append(row)

        if request.query_params.get('export') == 'xlsx':
            audit(request, 'exam.export_results', exam)
            return results_workbook(exam, rows, semester, section)

        # Best attempt per student drives the summary statistics.
        best = {}
        for a in attempts:
            if a.student_id not in best or a.score > best[a.student_id].score:
                best[a.student_id] = a
        scores = [float(a.score) for a in best.values()]
        summary = {
            'students_attempted': len(best), 'in_progress': exam.attempts.filter(status='in_progress').count(),
            'average': round(sum(scores) / len(scores), 2) if scores else 0,
            'highest': max(scores) if scores else 0, 'lowest': min(scores) if scores else 0,
            'pass_percentage': round(100 * sum(1 for a in best.values() if a.passed) / len(best), 1) if best else 0,
        }
        # Question-wise accuracy
        stats = {}
        for ans in StudentAnswer.objects.filter(attempt__in=attempts):
            s = stats.setdefault(ans.exam_question_id, {'answered': 0, 'correct': 0, 'marks': Decimal('0')})
            s['answered'] += ans.answered
            s['correct'] += ans.is_correct is True
            s['marks'] += ans.awarded_marks
        questions = []
        for i, eq in enumerate(_loaded_questions(exam), start=1):
            s = stats.get(eq.id, {'answered': 0, 'correct': 0, 'marks': Decimal('0')})
            q = eq.mcq or eq.coding
            # With a question pool, a question is only seen by the students who drew it.
            seen = sum(1 for a in attempts if eq.id in a.question_order)
            questions.append({'number': i, 'type': 'mcq' if eq.mcq_id else 'coding', 'marks': eq.marks,
                              'title': q.statement[:120] if eq.mcq_id else q.title, 'answered': s['answered'],
                              'correct': s['correct'], 'attempts': seen,
                              'average_marks': round(float(s['marks']) / seen, 2) if seen else 0})
        return Response({'exam': exam_brief(exam), 'summary': summary, 'attempts': rows, 'questions': questions})


def attempt_review(attempt, reveal, faculty=False):
    """Per-question breakdown of an evaluated attempt. `reveal` adds answers/explanations;
    `faculty` adds what the automatic check found and the marks review for coding answers."""
    answers = {a.exam_question_id: a for a in attempt.answers.select_related('submission', 'reviewed_by')}
    eqs = {eq.id: eq for eq in _loaded_questions(attempt.exam)}
    order = [i for i in attempt.question_order if i in eqs] or list(eqs)
    items = []
    for number, eq_id in enumerate(order, start=1):
        eq, ans = eqs[eq_id], answers.get(eq_id)
        item = {'number': number, 'type': 'mcq' if eq.mcq_id else 'coding', 'marks': eq.marks,
                'awarded_marks': ans.awarded_marks if ans else Decimal('0'),
                'answered': bool(ans and ans.answered), 'is_correct': ans.is_correct if ans else None}
        if eq.mcq_id:
            item['statement'] = eq.mcq.statement
            item['code_snippet'] = eq.mcq.code_snippet
            item['selected_options'] = ans.selected_options if ans else []
            item['options'] = [{'id': o.id, 'text': o.text, **({'is_correct': o.is_correct} if reveal else {})}
                               for o in eq.mcq.options.all()]
            if reveal:
                item['explanation'] = eq.mcq.explanation
        else:
            item['title'] = eq.coding.title
            item['problem_id'] = eq.coding_id
            item['code'] = ans.code if ans else ''
            sub = ans.submission if ans else None
            item['submission'] = ({'id': sub.id, 'status': sub.status, 'passed_count': sub.passed_count,
                                   'total_count': sub.total_count} if sub else None)
            # Marks given by faculty after reading the code (shown to the student with the remark).
            item['reviewed'] = bool(ans and ans.manual_marks is not None)
            item['review_note'] = ans.review_note if ans else ''
            # Small slips the system corrected to test the logic (the student's own code, so safe to show).
            item['auto_fixes'] = (ans.auto_detail or {}).get('fixes', []) if ans and (ans.auto_detail or {}).get('repaired') else []
            if faculty:
                item['answer_id'] = ans.id if ans else None
                item['auto_marks'] = ans.auto_marks if ans else Decimal('0')
                item['reviewed_by'] = ans.reviewed_by.full_name if ans and ans.reviewed_by else ''
                item['reviewed_at'] = ans.reviewed_at if ans else None
                item['analysis'] = services.analyse_answer(ans, eq)
        items.append(item)
    return items


class FacultyAttemptDetailView(APIView):
    permission_classes = [IsFaculty]

    def get(self, request, pk):
        a = get_object_or_404(own(request, ExamAttempt.objects.select_related('exam', 'student'), 'exam__'), pk=pk)
        data = attempt_row(a)
        data['exam'] = {'id': a.exam_id, 'title': a.exam.title, 'passing_marks': a.exam.passing_marks}
        data['student'] = {'id': a.student_id, 'full_name': a.student.full_name, 'usn': a.student.roll_number}
        data['questions'] = attempt_review(a, reveal=True, faculty=True)
        data['violations'] = [{'kind': v.kind, 'label': v.get_kind_display(), 'counted': v.counted,
                               'ip_address': v.ip_address, 'created_at': v.created_at} for v in a.violations.all()]
        data['max_violations'] = a.exam.max_violations
        data['retakes'] = [retake_row(r) for r in
                           ExamRetake.objects.filter(exam=a.exam, student=a.student).select_related('granted_by')]
        return Response(data)

    def patch(self, request, pk):
        """
        Faculty decision on malpractice.
          {malpractice: true, note}  -> book the attempt (zero marks).
          {malpractice: false}       -> clear a booking. The booked attempt is removed together with all
                                        of its answers, so the student can take the examination again
                                        from the beginning.
        """
        a = get_object_or_404(own(request, ExamAttempt.objects.select_related('exam', 'student'), 'exam__'), pk=pk)
        if bool(request.data.get('malpractice')):
            a.malpractice = True
            a.malpractice_note = str(request.data.get('note', ''))[:255]
            a.save(update_fields=['malpractice', 'malpractice_note'])
            services.rescore(a)
            audit(request, 'exam.malpractice_book', a.exam, summary=f'{a.student.full_name} - attempt {a.id}',
                  note=a.malpractice_note)
            return Response(attempt_row(a))
        if not a.malpractice:
            raise ValidationError({'detail': 'This attempt is not booked for malpractice.'})
        exam, student = a.exam, a.student
        with transaction.atomic():
            from submissions.models import Submission
            violations = list(a.violations.values_list('kind', flat=True))
            # Remove the judged code submissions that belonged to this attempt, then the attempt itself
            # (its answers and violation records go with it).
            Submission.objects.filter(pk__in=a.answers.exclude(submission=None).values_list('submission_id', flat=True)).delete()
            audit(request, 'exam.malpractice_clear', exam,
                  summary=f'{student.full_name} ({student.roll_number}) - re-attempt granted',
                  removed_attempt=a.id, attempt_no=a.attempt_no, violations=violations, note=a.malpractice_note)
            a.delete()
        return Response({'reattempt': True, 'exam_id': exam.id, 'student': student.full_name,
                         'window_open': exam.phase() == 'active', 'end_at': exam.end_at})

    def post(self, request, pk):
        """Re-run evaluation of coding answers (e.g. after the runner was unavailable)."""
        a = get_object_or_404(own(request, ExamAttempt.objects.select_related('exam', 'student'), 'exam__'), pk=pk)
        if a.status == 'in_progress':
            raise ValidationError({'detail': 'This attempt is still in progress.'})
        complete = services.evaluate_coding(a)
        audit(request, 'exam.reevaluate', a.exam, summary=f'Re-evaluated attempt {a.id}')
        return Response({'evaluated': complete, 'score': a.score})


class FacultyAnswerMarksView(APIView):
    """Faculty marks for one coding answer, given after reading the code.
      {marks: 6.5, note: 'Logic correct, missing semicolon'}  -> these marks replace the automatic ones.
      {marks: null}                                           -> back to the automatic marks."""
    permission_classes = [IsFaculty]

    def patch(self, request, pk):
        from .models import StudentAnswer
        ans = get_object_or_404(own(request, StudentAnswer.objects.select_related('attempt__exam', 'attempt__student', 'exam_question'), 'attempt__exam__'),
                                pk=pk, exam_question__coding__isnull=False)
        attempt, eq = ans.attempt, ans.exam_question
        if attempt.status == 'in_progress':
            raise ValidationError({'detail': 'This attempt is still in progress.'})
        raw = request.data.get('marks')
        marks = None
        if raw is not None and raw != '':
            marks = _dec(raw, 'marks')
            if marks > eq.marks:
                raise ValidationError({'marks': f'This question carries {eq.marks} marks.'})
        services.review_answer(ans, marks, str(request.data.get('note', '')).strip(), request.user)
        audit(request, 'exam.review_marks', attempt.exam,
              summary=f'{attempt.student.full_name} - attempt {attempt.id} - question {eq.id}',
              marks=None if marks is None else str(marks), automatic=str(ans.auto_marks), note=ans.review_note)
        attempt.refresh_from_db()
        return Response({'awarded_marks': ans.awarded_marks, 'auto_marks': ans.auto_marks,
                         'reviewed': marks is not None, 'review_note': ans.review_note,
                         'score': attempt.score, 'passed': attempt.passed})


class FacultyRetakeView(APIView):
    """
    Re-attempts. POST /faculty/<exam>/retakes/ {student, start_at, end_at, note} lets one student take
    the examination again in that window, whatever the result of the earlier attempt. The earlier
    attempt and its marks are kept. DELETE /faculty/retakes/<id>/ withdraws one that is not used yet.
    """
    permission_classes = [IsFaculty]

    def post(self, request, pk):
        exam = get_object_or_404(own(request, Exam.objects.all()), pk=pk)
        if exam.status != 'published':
            raise ValidationError({'detail': 'Publish the examination before giving a re-attempt.'})
        student = get_object_or_404(get_user_model(), pk=request.data.get('student'), role='student')
        times = {}
        for key in ('start_at', 'end_at'):
            dt = parse_datetime(str(request.data.get(key, '')))
            if dt is None:
                raise ValidationError({key: 'Enter a valid date and time.'})
            times[key] = dt if timezone.is_aware(dt) else timezone.make_aware(dt)
        if times['end_at'] <= times['start_at']:
            raise ValidationError({'end_at': 'The closing time must be after the opening time.'})
        if times['end_at'] <= timezone.now():
            raise ValidationError({'end_at': 'The closing time is already in the past.'})
        if exam.attempts.filter(student=student, status='in_progress').exists():
            raise ValidationError({'detail': 'This student is taking the examination right now.'})
        # One pending re-attempt per student and examination: a new one replaces it.
        ExamRetake.pending(student, exam).delete()
        retake = ExamRetake.objects.create(exam=exam, student=student, granted_by=request.user,
                                           note=str(request.data.get('note', '')).strip()[:255], **times)
        audit(request, 'exam.retake_grant', exam, summary=f'{student.full_name} ({student.roll_number})',
              start_at=str(retake.start_at), end_at=str(retake.end_at), note=retake.note)
        return Response(retake_row(retake), status=201)

    def delete(self, request, pk):
        retake = get_object_or_404(own(request, ExamRetake.objects.select_related('exam', 'student'), 'exam__'), pk=pk)
        if retake.attempt_id:
            raise ValidationError({'detail': 'This re-attempt has already been used.'})
        audit(request, 'exam.retake_withdraw', retake.exam, summary=f'{retake.student.full_name} ({retake.student.roll_number})')
        retake.delete()
        return Response(status=204)


# =========================== Student ====================================================
def _own_attempt(request, pk):
    return get_object_or_404(ExamAttempt.objects.select_related('exam'), pk=pk, student=request.user)


def _guard(fn):
    def wrapper(self, request, *args, **kwargs):
        try:
            return fn(self, request, *args, **kwargs)
        except services.ExamError as exc:
            return Response({'detail': str(exc)}, status=exc.status)
    return wrapper


def student_result(a, staff=False):
    """Summary of a closed attempt. A student sees marks and pass / fail only once faculty have
    released the results of that examination; until then both are withheld (None)."""
    released = staff or a.exam.results_released
    return {'attempt_id': a.id, 'attempt_no': a.attempt_no, 'status': a.status,
            'released': released, 'score': a.score if released else None,
            'total_marks': a.total_marks, 'passed': a.passed if released else None,
            'evaluated': a.evaluated_at is not None,
            'submitted_at': a.submitted_at, 'started_at': a.started_at, 'malpractice': a.malpractice,
            'exam': {'id': a.exam_id, 'title': a.exam.title, 'passing_marks': a.exam.passing_marks,
                     'allow_review': a.exam.allow_review and a.exam.results_released}}


def retake_row(r):
    return {'id': r.id, 'start_at': r.start_at, 'end_at': r.end_at, 'note': r.note, 'state': r.state(),
            'attempt_id': r.attempt_id, 'granted_by': r.granted_by.full_name if r.granted_by else '',
            'created_at': r.created_at}


class StudentExamsView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        services.close_expired(ExamAttempt.objects.filter(student=request.user))
        mine = {}
        for a in ExamAttempt.objects.filter(student=request.user).select_related('exam'):
            mine.setdefault(a.exam_id, []).append(a)
        retakes = {}
        for r in ExamRetake.pending(request.user).order_by('-start_at'):
            retakes[r.exam_id] = r                      # the earliest pending one per examination wins
        rows = []
        for exam in Exam.visible_to(request.user).prefetch_related('exam_questions').order_by('start_at'):
            attempts = mine.get(exam.id, [])
            current = next((a for a in attempts if a.status == 'in_progress'), None)
            row = exam_brief(exam)
            retake = retakes.get(exam.id)
            retake_open = bool(retake and retake.state() == 'open')
            row.update(attempts_used=len(attempts), in_progress_attempt=current.id if current else None,
                       can_start=current is not None or retake_open
                       or (row['phase'] == 'active' and len(attempts) < exam.max_attempts),
                       retake=({'start_at': retake.start_at, 'end_at': retake.end_at, 'state': retake.state()}
                               if retake else None),
                       results=[student_result(a) for a in attempts if a.status != 'in_progress'])
            rows.append(row)
        return Response(rows)


class StudentExamStartView(APIView):
    permission_classes = [IsStudent]

    @_guard
    def post(self, request, pk):
        exam = get_object_or_404(Exam.visible_to(request.user), pk=pk)
        attempt = services.start_attempt(exam, request.user)
        return Response({'attempt_id': attempt.id}, status=201)


class StudentAttemptView(APIView):
    """Everything the exam screen needs. Safe to call repeatedly to restore state after a disconnect."""
    permission_classes = [IsStudent]

    def get(self, request, pk):
        attempt = _own_attempt(request, pk)
        if attempt.status == 'in_progress' and attempt.expired:
            attempt = services.finalize(attempt, auto=True)
        if attempt.status != 'in_progress':
            services.ensure_evaluated(attempt)
            return Response({'status': attempt.status, 'result': student_result(attempt)})
        exam = attempt.exam
        eqs = {eq.id: eq for eq in _loaded_questions(exam)}
        order = [i for i in attempt.question_order if i in eqs]
        answers = {a.exam_question_id: a for a in attempt.answers.all()}
        questions = []
        for eq_id in order:
            q = student_question(eqs[eq_id])
            ans = answers.get(eq_id)
            q['answer'] = {'selected_options': ans.selected_options if ans else [],
                           'code': ans.code if ans else '',
                           'marked_for_review': ans.marked_for_review if ans else False}
            questions.append(q)
        return Response({
            'status': 'in_progress', 'attempt_id': attempt.id,
            'exam': {'id': exam.id, 'title': exam.title, 'instructions': exam.instructions,
                     'negative_marks': exam.negative_marks, 'total_marks': attempt.total_marks,
                     'require_fullscreen': exam.require_fullscreen, 'max_violations': exam.max_violations},
            'violations': attempt.tab_switch_count,
            'server_now': timezone.now(), 'deadline_at': attempt.deadline_at, 'started_at': attempt.started_at,
            'questions': questions})


class StudentAnswerView(APIView):
    """Autosave one answer. Rejected by the server once the deadline has passed."""
    permission_classes = [IsStudent]

    @_guard
    def put(self, request, pk, eq_id):
        attempt = _own_attempt(request, pk)
        eq = get_object_or_404(ExamQuestion.objects.select_related('mcq', 'coding'), pk=eq_id, exam=attempt.exam)
        ans = services.save_answer(attempt, eq, request.data)
        return Response({'saved_at': ans.saved_at, 'server_now': timezone.now(), 'deadline_at': attempt.deadline_at})


class StudentAttemptRunView(APIView):
    """Run exam code against custom input or the public sample cases only."""
    permission_classes = [IsStudent]
    throttle_classes = [IPThrottle]
    throttle_scope = 'run'

    def post(self, request, pk):
        attempt = _own_attempt(request, pk)
        if not attempt.accepts_answers:
            return Response({'detail': 'Time is up. This attempt no longer accepts answers.'}, status=409)
        eq = get_object_or_404(_loaded_questions(attempt.exam), pk=request.data.get('exam_question'), coding__isnull=False)
        if eq.id not in attempt.question_order:
            return Response({'detail': 'This question is not part of your examination.'}, status=404)
        code = read_code(request)
        try:
            if request.data.get('custom_input') is not None:
                out = raw_run(code, str(request.data['custom_input'])[:100_000], eq.coding.time_limit_seconds,
                              eq.coding.memory_limit_mb, judge.driver_for(eq.coding))
                out['mode'] = 'custom'
                return Response(out)
            payload = judge.public_payload(judge.judge_question(eq.coding, code, include_hidden=False))
        except judge.RunnerUnavailable as exc:
            return runner_down(exc)
        payload['mode'] = 'samples'
        return Response(payload)


class StudentAttemptSubmitView(APIView):
    permission_classes = [IsStudent]

    def post(self, request, pk):
        attempt = _own_attempt(request, pk)
        attempt = services.finalize(attempt, auto=attempt.expired)
        return Response({'status': attempt.status, 'result': student_result(attempt)})


class StudentAttemptEventView(APIView):
    """
    Proctoring signal from the examination screen. The server keeps the malpractice log and
    decides when the limit is reached; the browser cannot lower the count.
    """
    permission_classes = [IsStudent]

    def post(self, request, pk):
        from accounts.utils import client_ip
        from .models import ExamViolation
        attempt = _own_attempt(request, pk)
        kind = str(request.data.get('type', 'tab_switch'))
        if kind not in dict(ExamViolation.KINDS):
            kind = 'tab_switch'
        count, limit, terminated = services.record_violation(attempt, kind, client_ip(request))
        return Response({'violations': count, 'limit': limit, 'terminated': terminated})


class StudentResultsView(APIView):
    permission_classes = [IsStudent]

    def get(self, request):
        services.close_expired(ExamAttempt.objects.filter(student=request.user))
        qs = (ExamAttempt.objects.filter(student=request.user).exclude(status='in_progress')
              .select_related('exam').order_by('-submitted_at'))
        return Response([student_result(a) for a in qs])


class StudentResultDetailView(APIView):
    permission_classes = [IsStudent]

    def get(self, request, pk):
        attempt = _own_attempt(request, pk)
        if attempt.status == 'in_progress':
            return Response({'detail': 'This attempt is still in progress.'}, status=409)
        services.ensure_evaluated(attempt)
        data = student_result(attempt)
        released = attempt.exam.results_released
        review = released and attempt.exam.allow_review
        data.update(mcq_correct=attempt.mcq_correct if released else None, mcq_wrong=attempt.mcq_wrong if released else None)
        # Correct answers, explanations and per-question marks only once faculty permit review.
        data['review_available'] = review
        items = attempt_review(attempt, reveal=review)
        if not released:
            # Results are withheld: only which questions were answered.
            items = [{'number': i['number'], 'type': i['type'], 'marks': i['marks'], 'answered': i['answered'],
                      **({'title': i['title']} if i['type'] == 'coding' else {})} for i in items]
        elif not review:
            # Before review is released: which questions were answered, coding verdicts and any remark
            # faculty left when they marked the code by hand. Nothing else.
            items = [{'number': i['number'], 'type': i['type'], 'marks': i['marks'], 'answered': i['answered'],
                      **({'title': i['title'], 'submission': i['submission'], 'reviewed': i['reviewed'],
                         'review_note': i['review_note'], 'auto_fixes': i['auto_fixes']} if i['type'] == 'coding' else {})}
                     for i in items]
        data['questions'] = items
        return Response(data)
