"""End-to-end API tests: authentication, RBAC, confidentiality, judging and exam rules."""
import json
from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.core import mail
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Department, User, PasswordResetToken
from exams import precheck, services
from exams.models import Exam, ExamQuestion, ExamAttempt
from learning.models import Topic
from questions.models import Question, TestCase as Case, CodeTemplate, MCQQuestion, MCQOption
from submissions import judge
from submissions.models import Submission

PW = 'Str0ng#Passw0rd'


def fake_runner(outputs=None, compile_ok=True):
    """Stand-in for the isolated runner: echoes canned stdout per stdin."""
    def run(source, stdins, *a, **k):
        if not compile_ok:
            return {'compile': {'ok': False, 'output': 'Main.java:1: error'}, 'runs': []}
        return {'compile': {'ok': True, 'output': ''}, 'runs': [
            {'stdout': (outputs or {}).get(s, ''), 'stderr': '', 'exit_code': 0, 'time_ms': 40, 'memory_kb': 30000,
             'timed_out': False, 'oom': False, 'output_truncated': False} for s in stdins]}
    return mock.patch('submissions.judge.execute', side_effect=run)


class Base(TestCase):
    def setUp(self):
        cache.clear()
        precheck.clear()
        self.dept = Department.objects.create(name='Computer Science', code='CSE')
        self.faculty = self.make('fac@x.edu', 'faculty')
        self.student = self.make('stu@x.edu', 'student', roll_number='USN1', semester=3, section='A')
        self.other = self.make('other@x.edu', 'student', roll_number='USN2', semester=3, section='A')
        self.topic = Topic.objects.create(title='Loops', is_published=True, order=1)
        self.problem = Question.objects.create(title='Sum', description='add', sample_input='1 2', sample_output='3',
                                               created_by=self.faculty, topic=self.topic)
        Case.objects.create(question=self.problem, input_data='2 2', expected_output='4', is_hidden=False)
        Case.objects.create(question=self.problem, input_data='SECRET-IN', expected_output='SECRET-OUT', is_hidden=True)
        CodeTemplate.objects.create(question=self.problem, starter_code='// start', driver_code='DRIVER {{USER_CODE}}')
        self.mcq = MCQQuestion.objects.create(statement='2+2?', explanation='SECRET-EXPLANATION', topic=self.topic)
        self.right = MCQOption.objects.create(question=self.mcq, text='4', is_correct=True)
        self.wrong = MCQOption.objects.create(question=self.mcq, text='5')

    def make(self, email, role, **kw):
        u = User(username=email, email=email, full_name=email.split('@')[0], role=role, dept=self.dept, **kw)
        u.set_password(PW)
        u.save()
        return u

    def client_for(self, user=None):
        c = APIClient()
        if user:
            c.force_login(user)
        return c

    def exam(self, **kw):
        now = timezone.now()
        defaults = dict(title='IA1', start_at=now - timedelta(minutes=5), end_at=now + timedelta(hours=2),
                        duration_minutes=30, status='published', passing_marks=2, negative_marks=Decimal('0.5'),
                        results_released=True)
        defaults.update(kw)
        exam = Exam.objects.create(**defaults)
        self.eq_mcq = ExamQuestion.objects.create(exam=exam, mcq=self.mcq, marks=2, order=0)
        self.eq_code = ExamQuestion.objects.create(exam=exam, coding=self.problem, marks=10, order=1)
        return exam


class AuthTests(Base):
    def test_passwords_are_argon2_hashed(self):
        self.assertTrue(self.student.password.startswith('argon2'))
        self.assertIn('m=19456,t=2,p=1', self.student.password)      # small memory cost: a class signing in together is safe
        # A hash made with Django's heavier default still verifies and is upgraded on the next sign-in.
        from django.contrib.auth.hashers import Argon2PasswordHasher
        self.student.password = Argon2PasswordHasher().encode(PW, Argon2PasswordHasher().salt())
        self.student.save()
        self.assertIn('m=102400', self.student.password)
        ok = APIClient().post('/api/auth/login/', {'usn': 'USN1', 'password': PW, 'portal': 'student'}, format='json')
        self.assertEqual(ok.status_code, 200)
        self.student.refresh_from_db()
        self.assertIn('m=19456', self.student.password)
        self.assertNotIn(PW, self.student.password)

    def test_login_requires_csrf_token(self):
        c = APIClient(enforce_csrf_checks=True)
        r = c.post('/api/auth/login/', {'usn': 'USN1', 'password': PW, 'portal': 'student'}, format='json')
        self.assertEqual(r.status_code, 403)

    def test_login_logout_and_portal_separation(self):
        c = APIClient()
        bad = c.post('/api/auth/login/', {'usn': 'USN1', 'password': 'nope', 'portal': 'student'}, format='json')
        self.assertEqual(bad.status_code, 401)
        wrong_portal = c.post('/api/auth/login/', {'email': 'stu@x.edu', 'password': PW, 'portal': 'faculty'}, format='json')
        self.assertEqual(wrong_portal.status_code, 401)        # a student account cannot enter the faculty portal
        by_email = c.post('/api/auth/login/', {'email': 'stu@x.edu', 'password': PW, 'portal': 'student'}, format='json')
        self.assertEqual(by_email.status_code, 401)             # students sign in with their USN, not email
        ok = c.post('/api/auth/login/', {'usn': 'usn1', 'password': PW, 'portal': 'student'}, format='json')
        self.assertEqual(ok.status_code, 200)
        self.assertNotIn('password', json.dumps(ok.json()))
        self.assertTrue(c.cookies['javaarena_session']['httponly'])
        self.assertEqual(c.get('/api/auth/me/').json()['role'], 'student')
        c.post('/api/auth/logout/')
        self.assertEqual(c.get('/api/auth/me/').status_code, 403)

    def test_faculty_sign_in_needs_the_hidden_address_key(self):
        c = APIClient()
        creds = {'email': 'fac@x.edu', 'password': PW, 'portal': 'faculty'}
        self.assertEqual(c.post('/api/auth/login/', creds, format='json').status_code, 401)
        self.assertEqual(c.post('/api/auth/login/', {**creds, 'gate': 'guess'}, format='json').status_code, 401)
        self.assertEqual(c.get('/api/auth/faculty-gate/?key=guess').status_code, 404)
        self.assertEqual(c.get('/api/auth/faculty-gate/?key=kletech-staff').status_code, 200)
        ok = c.post('/api/auth/login/', {**creds, 'gate': 'kletech-staff'}, format='json')
        self.assertEqual((ok.status_code, ok.json()['role']), (200, 'faculty'))

    def test_deactivated_account_cannot_sign_in(self):
        self.student.is_active = False
        self.student.save()
        r = APIClient().post('/api/auth/login/', {'usn': 'USN1', 'password': PW, 'portal': 'student'}, format='json')
        self.assertEqual(r.status_code, 403)

    @override_settings(REST_FRAMEWORK={'DEFAULT_AUTHENTICATION_CLASSES': ('rest_framework.authentication.SessionAuthentication',),
                                       'DEFAULT_THROTTLE_RATES': {'login': '3/min'}})
    def test_login_is_rate_limited(self):
        from accounts.utils import LoginThrottle
        with mock.patch.object(LoginThrottle, 'THROTTLE_RATES', {'login': '3/min'}):
            c = APIClient()
            codes = [c.post('/api/auth/login/', {'usn': 'USN1', 'password': 'x', 'portal': 'student'},
                            format='json').status_code for _ in range(5)]
        self.assertEqual(codes[-1], 429)

    def test_registration_validates_and_never_grants_faculty(self):
        c = APIClient()
        other_domain = c.post('/api/auth/register/', {'full_name': 'New Student', 'usn': 'usn9', 'email': 'usn9@gmail.com',
                                                      'semester': 3, 'section': 'a', 'password': PW}, format='json')
        mismatch = c.post('/api/auth/register/', {'full_name': 'New Student', 'usn': 'usn9', 'email': 'usn8@kletech.ac.in',
                                                   'semester': 3, 'section': 'a', 'password': PW}, format='json')
        self.assertEqual((other_domain.status_code, mismatch.status_code), (400, 400))
        self.assertIn('email', other_domain.json())
        payload = {'full_name': 'New Student', 'usn': 'usn9', 'email': 'USN9@kletech.ac.in', 'department': self.dept.id,
                   'semester': 3, 'section': 'a', 'password': PW, 'role': 'faculty', 'is_active': False}
        r = c.post('/api/auth/register/', payload, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        user = User.objects.get(email='usn9@kletech.ac.in')
        self.assertEqual((user.role, user.is_active, user.roll_number, user.section), ('student', True, 'USN9', 'A'))
        dup = c.post('/api/auth/register/', payload, format='json')
        self.assertEqual(dup.status_code, 400)
        weak = c.post('/api/auth/register/', {**payload, 'email': 'u10@kletech.ac.in', 'usn': 'U10', 'password': '12345678'}, format='json')
        self.assertEqual(weak.status_code, 400)

    def test_password_reset_token_is_single_use_and_hashed(self):
        c = APIClient()
        self.assertEqual(c.post('/api/auth/password/forgot/', {'email': 'nobody@x.edu'}, format='json').status_code, 200)
        self.assertEqual(len(mail.outbox), 0)
        c.post('/api/auth/password/forgot/', {'email': 'stu@x.edu'}, format='json')
        raw = mail.outbox[0].body.split('token=')[1].split()[0]
        self.assertFalse(PasswordResetToken.objects.filter(token_hash=raw).exists())   # only the digest is stored
        ok = c.post('/api/auth/password/reset/', {'token': raw, 'password': 'An0ther#Secret'}, format='json')
        self.assertEqual(ok.status_code, 200)
        again = c.post('/api/auth/password/reset/', {'token': raw, 'password': 'Third#Secret1'}, format='json')
        self.assertEqual(again.status_code, 400)
        self.student.refresh_from_db()
        self.assertTrue(self.student.check_password('An0ther#Secret'))

    def test_faculty_join_by_invitation_only(self):
        admin = self.make('admin@x.edu', 'admin')
        self.assertEqual(self.client_for(self.faculty).post('/api/auth/team/invites/', {'email': 'n@x.edu'}, format='json').status_code, 403)
        r = self.client_for(admin).post('/api/auth/team/invites/', {'email': 'n@x.edu', 'full_name': 'New Fac'}, format='json')
        self.assertEqual(r.status_code, 201)
        token = r.json()['invite_link'].split('token=')[1]
        c = APIClient()
        self.assertEqual(c.post('/api/auth/invite/', {'token': 'bogus', 'password': PW}, format='json').status_code, 400)
        self.assertEqual(c.post('/api/auth/invite/', {'token': token, 'password': PW}, format='json').status_code, 201)
        self.assertEqual(User.objects.get(email='n@x.edu').role, 'faculty')
        self.assertEqual(c.post('/api/auth/invite/', {'token': token, 'password': PW}, format='json').status_code, 400)


class RBACTests(Base):
    FACULTY_GETS = [
        '/api/auth/students/', '/api/auth/audit/', '/api/learning/faculty/topics/', '/api/questions/faculty/coding/',
        '/api/questions/faculty/mcq/', '/api/exams/faculty/', '/api/submissions/faculty/',
        '/api/analytics/faculty/dashboard/', '/api/analytics/faculty/topic-progress/',
    ]

    def test_student_and_anonymous_are_blocked_from_every_faculty_endpoint(self):
        exam = self.exam()
        urls = self.FACULTY_GETS + [
            f'/api/questions/faculty/coding/{self.problem.id}/', f'/api/questions/faculty/mcq/{self.mcq.id}/',
            f'/api/exams/faculty/{exam.id}/', f'/api/exams/faculty/{exam.id}/results/',
            f'/api/exams/faculty/{exam.id}/preview/', f'/api/analytics/faculty/students/{self.other.id}/']
        student, anon, faculty = self.client_for(self.student), APIClient(), self.client_for(self.faculty)
        for url in urls:
            self.assertEqual(student.get(url).status_code, 403, url)
            self.assertEqual(anon.get(url).status_code, 403, url)
            self.assertEqual(faculty.get(url).status_code, 200, url)

    def test_student_cannot_mutate_faculty_resources(self):
        exam = self.exam()
        c = self.client_for(self.student)
        attempts = [
            c.patch(f'/api/questions/faculty/coding/{self.problem.id}/', {'title': 'Hacked'}, format='json'),
            c.delete(f'/api/questions/faculty/mcq/{self.mcq.id}/'),
            c.patch(f'/api/exams/faculty/{exam.id}/', {'passing_marks': 0, 'allow_review': True}, format='json'),
            c.patch(f'/api/auth/students/{self.student.id}/', {'semester': 8}, format='json'),
            c.post('/api/submissions/faculty/test-run/', {'code': 'x', 'test_cases': []}, format='json'),
        ]
        self.assertTrue(all(r.status_code == 403 for r in attempts), [r.status_code for r in attempts])
        self.problem.refresh_from_db()
        self.assertEqual(self.problem.title, 'Sum')

    def test_role_cannot_be_escalated_through_profile_update(self):
        c = self.client_for(self.student)
        c.patch('/api/auth/me/', {'full_name': 'Hacker', 'role': 'faculty', 'is_staff': True, 'is_superuser': True}, format='json')
        self.student.refresh_from_db()
        self.assertEqual((self.student.role, self.student.is_staff, self.student.is_superuser), ('student', False, False))

    def test_faculty_actions_are_audited(self):
        c = self.client_for(self.faculty)
        c.patch(f'/api/questions/faculty/coding/{self.problem.id}/', {'difficulty': 'Medium'}, format='json')
        c.patch(f'/api/auth/students/{self.student.id}/', {'is_active': False}, format='json')
        actions = [a['action'] for a in c.get('/api/auth/audit/').json()]
        self.assertIn('coding_problem.update', actions)
        self.assertIn('student.deactivate', actions)


class JudgeTests(Base):
    def test_runner_queue_is_bounded_and_reports_position(self):
        import threading
        import time
        from submissions import local_runner as lr
        release, results = threading.Event(), {}

        def slow(*args):
            release.wait(10)
            return {'compile': {'ok': True, 'output': '', 'time_ms': 1}, 'runs': []}

        def run(name, **kw):
            results[name] = lr.execute('class Main {}', [''], 2, 64, **kw)

        with mock.patch.object(lr, 'available', return_value=True), mock.patch.object(lr, '_execute', side_effect=slow),                 mock.patch.object(lr, 'MAX_QUEUE', 2), mock.patch.object(lr, 'QUEUE_WAIT', 10),                 mock.patch.object(lr, 'CONCURRENCY', 1), mock.patch.object(lr, '_slots', threading.BoundedSemaphore(1)):
            threads = [threading.Thread(target=run, args=(n,), kwargs={'ticket': n}) for n in ('first', 'second', 'third')]
            for t in threads:
                t.start()
                time.sleep(0.15)
            status = lr.queue_status('third')
            self.assertEqual((status['running'], status['waiting'], status['ahead']), (1, 2, 2))
            self.assertEqual(lr.queue_status('second')['ahead'], 1)
            self.assertIsNone(lr.queue_status('unknown')['ahead'])
            # The queue is full: another interactive run is turned away at once instead of tying up the server...
            self.assertEqual(lr.execute('class Main {}', [''], 2, 64, ticket='fourth'), {'error': lr.BUSY})
            # ...but background examination evaluation is never refused.
            patient = threading.Thread(target=run, args=('evaluation',), kwargs={'patient': True})
            patient.start()
            time.sleep(0.15)
            self.assertEqual(lr.queue_status()['waiting'], 3)
            release.set()
            for t in threads + [patient]:
                t.join(10)
        self.assertTrue(all(results[n].get('compile', {}).get('ok') for n in ('first', 'second', 'third', 'evaluation')), results)
        self.assertEqual((lr.queue_status()['running'], lr.queue_status()['waiting']), (0, 0))
        self.assertIsNotNone(lr.queue_status()['average_seconds'])
        self.assertEqual(self.client_for(self.student).get('/api/submissions/queue/?ticket=x').status_code, 200)

    def test_operator_starter_problems_are_consistent(self):
        from learning.models import Topic as T
        from questions import starter_operators as ops
        built = {p['title']: p for p in ops.build()}
        self.assertEqual(built['Arithmetic Operators']['sample_output'], '22\n12\n85\n3\n2')
        self.assertIn(('-17 5', '-12\n-22\n-85\n-3\n-2', True), built['Arithmetic Operators']['cases'])     # Java division / remainder signs
        self.assertEqual(built['Post-Increment and Pre-Increment']['sample_output'], '5\n7\n7')
        self.assertEqual(built['Post-Decrement and Pre-Decrement']['sample_output'], '10\n8\n8')
        self.assertEqual(built['Increment Inside an Expression']['sample_output'], '8\n5')
        self.assertEqual(built['Mixed Increment and Decrement']['sample_output'], '15\n2\n3')
        self.assertEqual(built['Compound Assignment Operators']['sample_output'], '0')
        self.assertEqual(built['Seconds to Hours, Minutes, Seconds']['sample_output'], '1 2 5')
        self.assertTrue(all(any(not hidden for _, _, hidden in p['cases']) and any(hidden for _, _, hidden in p['cases']) for p in built.values()))
        self.assertEqual(ops.install(Question, Case, T, self.faculty), len(built))
        self.assertEqual(ops.install(Question, Case, T, self.faculty), 0)                 # safe to run twice
        listed = self.client_for(self.student).get('/api/questions/problems/', {'search': 'Increment'}).json()['results']
        self.assertEqual({p['topic']['title'] for p in listed}, {'Operators'})

    def test_inputs_and_casting_starter_problems(self):
        from learning.models import Topic as T
        from questions import starter_inputs_casting as st
        parent = T.objects.create(title='Basic Java Programs', is_published=True)
        old = T.objects.create(title='Reading Input', parent=parent, is_published=True)
        total = sum(len(problems) for _, problems in st.GROUPS)
        self.assertEqual(st.install(Question, Case, T, self.faculty), total)
        self.assertEqual(st.install(Question, Case, T, self.faculty), 0)                  # safe to run twice
        old.refresh_from_db()
        self.assertEqual((old.title, old.parent_id), ('Reading User Inputs', parent.id))  # renamed in place, not duplicated
        self.assertEqual(T.objects.filter(title__in=['Reading Input', 'Reading User Inputs']).count(), 1)
        self.assertEqual(Question.objects.filter(topic=old).count(), len(st.INPUT_PROBLEMS))
        self.assertEqual(Question.objects.filter(topic__title='Type Casting').count(), len(st.CASTING_PROBLEMS))
        byte = Question.objects.get(title='Narrowing an Int to a Byte')
        self.assertEqual((byte.sample_input, byte.sample_output), ('130', '-126'))
        trunc = Question.objects.get(title='Double to Int: Truncation')
        self.assertTrue(trunc.test_cases.filter(input_data='-4.7', expected_output='-4', is_hidden=True).exists())
        self.assertTrue(all(q.test_cases.filter(is_hidden=True).exists() and q.sample_output for q in Question.objects.filter(topic__in=[old])))

    def test_syllabus_content_installs_once_and_is_complete(self):
        from learning.models import Topic as T
        from questions import syllabus
        models = (Question, Case, CodeTemplate, MCQQuestion, MCQOption, T)
        problems, mcqs = syllabus.problems(), syllabus.mcqs()
        added = syllabus.install(*models, self.faculty)
        hunts = [p for p in problems if p['kind'] == 'debug']
        self.assertEqual(added, {'challenges': len(problems) - len(hunts), 'debug': len(hunts), 'mcqs': len(mcqs)})
        self.assertEqual(syllabus.install(*models, self.faculty), {'challenges': 0, 'debug': 0, 'mcqs': 0})      # safe to run twice
        # Every chapter of the syllabus has a topic, in teaching order; the topic that already existed was kept.
        titles = list(T.objects.filter(parent=None).order_by('order').values_list('title', flat=True))
        self.assertEqual(titles, [t[0] for t in syllabus.TOPICS])
        self.assertEqual(T.objects.filter(title='Loops').count(), 1)
        for title in ('Packages and Interfaces', 'Multithreading', 'Constructors', 'Static and Nested Classes'):
            topic = T.objects.get(title=title)
            self.assertTrue(topic.is_published)
            self.assertGreaterEqual(Question.objects.filter(topic=topic, kind='code').count(), 3, title)
            self.assertGreaterEqual(Question.objects.filter(topic=topic, kind='debug').count(), 1, title)
            self.assertGreaterEqual(MCQQuestion.objects.filter(topic=topic).count(), 4, title)
        for q in Question.objects.filter(title__in=[p['title'] for p in problems]).prefetch_related('test_cases', 'code_templates'):
            self.assertTrue(q.sample_output.strip(), q.title)
            self.assertTrue(any(c.is_hidden for c in q.test_cases.all()), q.title)
            self.assertTrue(all(c.expected_output.strip() for c in q.test_cases.all()), q.title)
        hunt = Question.objects.get(title='The Canteen Discount That Never Comes')
        self.assertEqual((hunt.kind, hunt.bug_count, len(hunt.hints)), ('debug', 2, 2))
        self.assertIn('bill > 500', hunt.code_templates.get().starter_code)          # students are given the broken program
        self.assertEqual((hunt.sample_input, hunt.sample_output), ('1000', '800'))
        # MCQ answers are not always the first option.
        firsts = [m.options.order_by('order').first().is_correct for m in MCQQuestion.objects.exclude(id=self.mcq.id)]
        self.assertTrue(0.1 < sum(firsts) / len(firsts) < 0.5, sum(firsts))
        self.assertTrue(all(m.options.count() == 4 and m.options.filter(is_correct=True).exists() for m in MCQQuestion.objects.exclude(id=self.mcq.id)))

    def test_debug_challenges_reach_students_with_clues_but_examinations_hide_them(self):
        fac = self.client_for(self.faculty)
        body = dict(title='Broken Sum', description='It adds wrongly.', sample_input='1 2', sample_output='3', kind='debug',
                    bug_count=1, hints=['Look at the operator.', '  '], starter_code='', is_active=True,
                    test_cases=[dict(input_data='2 2', expected_output='4', is_hidden=True)])
        r = fac.post('/api/questions/faculty/coding/', body, format='json')
        self.assertEqual(r.status_code, 400, r.content)                              # a debug challenge needs the broken program
        self.assertIn('starter_code', r.json())
        body['starter_code'] = 'class Main { /* a - b */ }'
        r = fac.post('/api/questions/faculty/coding/', body, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        pid = r.json()['id']
        self.assertEqual((r.json()['kind'], r.json()['bug_count'], r.json()['hints']), ('debug', 1, ['Look at the operator.']))
        student = self.client_for(self.student)
        row = next(p for p in student.get('/api/questions/problems/').json()['results'] if p['id'] == pid)
        self.assertEqual((row['kind'], row['bug_count']), ('debug', 1))
        detail = student.get(f'/api/questions/problems/{pid}/').json()
        self.assertEqual((detail['hints'], detail['starter_code']), (['Look at the operator.'], 'class Main { /* a - b */ }'))
        plain = student.get(f'/api/questions/problems/{self.problem.id}/').json()
        self.assertEqual((plain['kind'], plain['bug_count'], plain['hints']), ('code', 0, []))
        # In an examination the same challenge is shown without its clues.
        exam = self.exam()
        ExamQuestion.objects.create(exam=exam, coding_id=pid, marks=5, order=2)
        attempt_id = student.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
        paper = student.get(f'/api/exams/attempts/{attempt_id}/').json()
        shown =[q['coding'] for q in paper['questions'] if q['type'] == 'coding' and q['coding']['id'] == pid]
        self.assertEqual(len(shown), 1, paper)
        self.assertEqual((shown[0]['kind'], shown[0]['hints']), ('debug', []))

    def test_output_normalisation_rules(self):
        self.assertTrue(judge.outputs_match('a  \r\nb\r\n\r\n', 'a\nb'))
        self.assertFalse(judge.outputs_match(' a', 'a'))
        self.assertFalse(judge.outputs_match('a b', 'a  b'))
        self.assertFalse(judge.outputs_match('A', 'a'))

    def test_student_problem_payload_hides_confidential_data(self):
        body = json.dumps(self.client_for(self.student).get(f'/api/questions/problems/{self.problem.id}/').json())
        for secret in ('SECRET-IN', 'SECRET-OUT', 'DRIVER', 'driver_code'):
            self.assertNotIn(secret, body)
        self.assertIn('// start', body)

    def test_run_uses_only_public_cases_and_submit_uses_all(self):
        c = self.client_for(self.student)
        outputs = {'1 2': '3', '2 2': '4\n', 'SECRET-IN': 'wrong'}
        with fake_runner(outputs) as runner:
            run = c.post('/api/submissions/run/', {'question': self.problem.id, 'code': 'class Main{}'}, format='json')
            self.assertEqual(runner.call_args[0][1], ['1 2', '2 2'])          # hidden input never sent on RUN
            self.assertIn('DRIVER class Main{}', runner.call_args[0][0])       # spliced into the hidden driver
        self.assertEqual((run.json()['status'], run.json()['total_count']), ('Accepted', 2))
        self.assertEqual(Submission.objects.count(), 0)

        with fake_runner(outputs):
            sub = c.post('/api/submissions/submit/', {'question': self.problem.id, 'code': 'class Main{}'}, format='json')
        data = sub.json()
        self.assertEqual((data['status'], data['passed_count'], data['total_count']), ('Wrong Answer', 2, 3))
        hidden = [x for x in data['cases'] if x['is_hidden']][0]
        self.assertEqual(set(hidden), {'index', 'verdict', 'is_hidden', 'time_ms', 'memory_kb'})
        self.assertNotIn('SECRET', json.dumps(data))
        detail = c.get(f"/api/submissions/{data['id']}/")
        self.assertNotIn('SECRET', json.dumps(detail.json()))
        self.assertEqual(self.client_for(self.other).get(f"/api/submissions/{data['id']}/").status_code, 404)
        self.assertIn('SECRET-OUT', json.dumps(self.client_for(self.faculty).get(f"/api/submissions/{data['id']}/").json()))

    def test_verdict_mapping(self):
        base = {'stdout': '', 'stderr': '', 'exit_code': 0, 'time_ms': 1, 'memory_kb': 1, 'timed_out': False,
                'oom': False, 'output_truncated': False}
        self.assertEqual(judge.run_verdict({**base, 'timed_out': True, 'exit_code': 124}), 'Time Limit Exceeded')
        self.assertEqual(judge.run_verdict({**base, 'oom': True, 'exit_code': 1}), 'Memory Limit Exceeded')
        self.assertEqual(judge.run_verdict({**base, 'exit_code': 1}), 'Runtime Error')
        self.assertIsNone(judge.run_verdict(base))
        with fake_runner(compile_ok=False):
            r = self.client_for(self.student).post('/api/submissions/submit/', {'question': self.problem.id, 'code': 'x'}, format='json')
        self.assertEqual(r.json()['status'], 'Compilation Error')

    @override_settings(RUNNER_MODE='docker')
    def test_runner_outage_is_reported_not_faked(self):
        with mock.patch('submissions.judge.requests.post', side_effect=judge.requests.ConnectionError):
            r = self.client_for(self.student).post('/api/submissions/run/', {'question': self.problem.id, 'code': 'x'}, format='json')
        self.assertEqual(r.status_code, 503)


class ExamTests(Base):
    def test_exam_payload_hides_answers_and_flow_is_scored_server_side(self):
        exam = self.exam()
        c = self.client_for(self.student)
        listing = c.get('/api/exams/').json()
        self.assertTrue(listing[0]['can_start'])
        attempt_id = c.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
        self.assertEqual(c.post(f'/api/exams/{exam.id}/start/').json()['attempt_id'], attempt_id)   # resumes, no 2nd attempt
        state = c.get(f'/api/exams/attempts/{attempt_id}/').json()
        body = json.dumps(state)
        for secret in ('is_correct', 'SECRET-EXPLANATION', 'SECRET-IN', 'SECRET-OUT', 'DRIVER'):
            self.assertNotIn(secret, body)
        self.assertEqual(self.client_for(self.other).get(f'/api/exams/attempts/{attempt_id}/').status_code, 404)

        save = c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_mcq.id}/',
                     {'selected_options': [self.wrong.id, 999999], 'awarded_marks': 100, 'is_correct': True}, format='json')
        self.assertEqual(save.status_code, 200)
        c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_code.id}/', {'code': 'class Main{}'}, format='json')
        restored = c.get(f'/api/exams/attempts/{attempt_id}/').json()['questions']
        self.assertEqual(restored[0]['answer']['selected_options'], [self.wrong.id])
        self.assertEqual(restored[1]['answer']['code'], 'class Main{}')

        done = c.post(f'/api/exams/attempts/{attempt_id}/submit/').json()
        self.assertEqual(done['status'], 'submitted')
        attempt = ExamAttempt.objects.get(pk=attempt_id)
        with fake_runner({'1 2': '3', '2 2': '4', 'SECRET-IN': 'SECRET-OUT'}):
            services.evaluate_coding(attempt)
        attempt.refresh_from_db()
        self.assertEqual(attempt.score, Decimal('9.50'))      # 10 for code, -0.5 negative marking
        self.assertEqual((attempt.mcq_correct, attempt.mcq_wrong, attempt.passed), (0, 1, True))

        # Answers can no longer be changed, and a second attempt is refused.
        late = c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_mcq.id}/', {'selected_options': [self.right.id]}, format='json')
        self.assertEqual(late.status_code, 409)
        self.assertEqual(c.post(f'/api/exams/{exam.id}/start/').status_code, 403)

        result = c.get(f'/api/exams/results/{attempt_id}/').json()
        self.assertFalse(result['review_available'])
        self.assertNotIn('is_correct', json.dumps(result['questions']))
        self.assertNotIn('SECRET-EXPLANATION', json.dumps(result))
        exam.allow_review = True
        exam.save()
        reviewed = json.dumps(c.get(f'/api/exams/results/{attempt_id}/').json())
        self.assertIn('SECRET-EXPLANATION', reviewed)
        self.assertNotIn('SECRET-OUT', reviewed)              # hidden test data stays hidden even in review

    def test_faculty_review_marks_replace_automatic_marks(self):
        exam = self.exam(allow_review=True)
        c, f = self.client_for(self.student), self.client_for(self.faculty)
        attempt_id = c.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
        c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_code.id}/', {'code': 'class Main{}'}, format='json')
        c.post(f'/api/exams/attempts/{attempt_id}/submit/')
        attempt = ExamAttempt.objects.get(pk=attempt_id)
        # Sample case right, visible case right apart from capitals/spacing, hidden case wrong.
        with fake_runner({'1 2': '3', '2 2': ' 4 ', 'SECRET-IN': 'secret-out'}):
            services.evaluate_coding(attempt)
        attempt.refresh_from_db()
        self.assertEqual(attempt.score, Decimal('8.67'))          # 10 x (1 passed + 0.8 x 2 near misses) / 3

        row = f.get(f'/api/exams/faculty/{exam.id}/results/').json()['attempts'][0]
        self.assertEqual(row['needs_review'], 1)
        item = f.get(f'/api/exams/faculty/attempts/{attempt_id}/').json()['questions'][1]
        analysis = item['analysis']
        self.assertEqual((analysis['state'], analysis['passed'], analysis['near']), ('partial', 1, 2))
        self.assertEqual(Decimal(str(item['auto_marks'])), Decimal('8.67'))
        url = f'/api/exams/faculty/answers/{item["answer_id"]}/marks/'

        self.assertEqual(c.patch(url, {'marks': 10}, format='json').status_code, 403)          # students cannot mark
        self.assertEqual(f.patch(url, {'marks': 11}, format='json').status_code, 400)          # above the question's marks
        self.assertEqual(f.patch(url, {'marks': -1}, format='json').status_code, 400)
        saved = f.patch(url, {'marks': 8, 'note': 'Logic is correct'}, format='json').json()
        self.assertEqual((Decimal(str(saved['awarded_marks'])), Decimal(str(saved['score'])), saved['reviewed']), (Decimal('8'), Decimal('8'), True))
        self.assertEqual(f.get(f'/api/exams/faculty/{exam.id}/results/').json()['attempts'][0]['needs_review'], 0)

        with fake_runner({'1 2': '3'}):                           # a later re-evaluation keeps the faculty marks
            f.post(f'/api/exams/faculty/attempts/{attempt_id}/')
        attempt.refresh_from_db()
        self.assertEqual(attempt.score, Decimal('8.00'))

        seen = c.get(f'/api/exams/results/{attempt_id}/').json()
        self.assertEqual((seen['questions'][1]['reviewed'], seen['questions'][1]['review_note']), (True, 'Logic is correct'))
        self.assertNotIn('analysis', json.dumps(seen))
        self.assertNotIn('SECRET-OUT', json.dumps(seen))

        undone = f.patch(url, {'marks': None}, format='json').json()
        self.assertEqual((Decimal(str(undone['score'])), undone['reviewed']), (Decimal('8.67'), False))

        # A compile error scores 0 automatically and is flagged for a human to read.
        other = self.client_for(self.other)
        second = other.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
        other.put(f'/api/exams/attempts/{second}/answers/{self.eq_code.id}/', {'code': 'class Main{'}, format='json')
        other.post(f'/api/exams/attempts/{second}/submit/')
        with fake_runner(compile_ok=False):
            services.evaluate_coding(ExamAttempt.objects.get(pk=second))
        broken = f.get(f'/api/exams/faculty/attempts/{second}/').json()['questions'][1]
        self.assertEqual((broken['analysis']['state'], broken['analysis']['suggested_marks']), ('compile_error', None))
        # Marks given to an attempt booked for malpractice never raise its total above zero.
        f.patch(f'/api/exams/faculty/attempts/{second}/', {'malpractice': True, 'note': 'phone'}, format='json')
        self.assertEqual(Decimal(str(f.patch(f'/api/exams/faculty/answers/{broken["answer_id"]}/marks/', {'marks': 6}, format='json').json()['score'])), Decimal('0'))

    def test_small_slips_are_corrected_and_marked_with_a_deduction(self):
        from exams import repair
        broken = 'public class Main {\n    public static void main(String[] a) {\n        int s = 3\n        system.out.println(s);\n    }\n}\n'
        errors = {
            "int s = 3\n": "Main.java:3: error: ';' expected\n        int s = 3\n                 ^\n1 error\n",
            "system.out": "Main.java:4: error: package system does not exist\n        system.out.println(s);\n              ^\n1 error\n",
        }
        step = repair.suggest(broken, errors["int s = 3\n"])
        self.assertEqual(step[1], "added a missing ';' on line 3")
        self.assertIn('int s = 3;', step[0])
        self.assertIsNone(repair.suggest(broken, 'Main.java:3: error: incompatible types: String cannot be converted to int\n        int s = 3\n        ^\n'))
        self.assertIsNone(repair.suggest('String s = "Public";', 'Main.java:1: error: not a statement\nString s = "Public";\n^\n'))   # text inside quotes is never touched

        def run(source, stdins, *a, **k):          # a stand-in compiler: complains until both slips are gone
            for marker, message in errors.items():
                if marker in source:
                    return {'compile': {'ok': False, 'output': message}, 'runs': []}
            return {'compile': {'ok': True, 'output': ''}, 'runs': [
                {'stdout': {'1 2': '3', '2 2': '4', 'SECRET-IN': 'SECRET-OUT'}[s], 'stderr': '', 'exit_code': 0, 'time_ms': 40,
                 'memory_kb': 30000, 'timed_out': False, 'oom': False, 'output_truncated': False} for s in stdins]}

        exam = self.exam(allow_review=True)
        CodeTemplate.objects.filter(question=self.problem).update(driver_code='')
        c, f = self.client_for(self.student), self.client_for(self.faculty)
        attempt_id = c.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
        c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_code.id}/', {'code': broken}, format='json')
        c.post(f'/api/exams/attempts/{attempt_id}/submit/')
        with mock.patch('submissions.judge.execute', side_effect=run):
            services.evaluate_coding(ExamAttempt.objects.get(pk=attempt_id))
        attempt = ExamAttempt.objects.get(pk=attempt_id)
        self.assertEqual(attempt.score, Decimal('8.00'))          # all tests pass after 2 slips: 10 less 2 x 10%
        answer = attempt.answers.get(exam_question=self.eq_code)
        self.assertEqual(answer.code, broken)                     # the student's own code is never changed
        self.assertEqual(answer.submission.status, 'Compilation Error')
        item = f.get(f'/api/exams/faculty/attempts/{attempt_id}/').json()['questions'][1]
        self.assertEqual((item['analysis']['state'], len(item['analysis']['fixes'])), ('repaired', 2))
        self.assertEqual(len(c.get(f'/api/exams/results/{attempt_id}/').json()['questions'][1]['auto_fixes']), 2)

    def test_results_stay_hidden_until_faculty_release_them(self):
        exam = self.exam(results_released=False, allow_review=True)
        c, f = self.client_for(self.student), self.client_for(self.faculty)
        attempt_id = c.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
        c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_mcq.id}/', {'selected_options': [self.right.id]}, format='json')
        c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_code.id}/', {'code': 'class Main{}'}, format='json')
        done = c.post(f'/api/exams/attempts/{attempt_id}/submit/').json()['result']
        self.assertEqual((done['released'], done['score'], done['passed']), (False, None, None))
        with fake_runner({'1 2': '3', '2 2': '4', 'SECRET-IN': 'SECRET-OUT'}):
            services.evaluate_coding(ExamAttempt.objects.get(pk=attempt_id))
        sub_id = ExamAttempt.objects.get(pk=attempt_id).answers.get(exam_question=self.eq_code).submission_id

        def student_view():
            return json.dumps([c.get(url).json() for url in (
                '/api/exams/', '/api/exams/results/', f'/api/exams/results/{attempt_id}/', f'/api/exams/attempts/{attempt_id}/',
                '/api/analytics/student/dashboard/', '/api/submissions/mine/')])

        hidden = student_view()
        for leak in ('"score": 12', '"passed": true', 'Accepted', '"is_correct"', 'SECRET-EXPLANATION', '"awarded_marks"', '"mcq_correct": 1'):
            self.assertNotIn(leak, hidden)
        self.assertEqual(c.get(f'/api/submissions/{sub_id}/').status_code, 404)
        self.assertIsNone(c.get('/api/analytics/student/dashboard/').json()['exam_average_percent'])
        # Faculty always see the marks.
        row = f.get(f'/api/exams/faculty/{exam.id}/results/').json()['attempts'][0]
        self.assertEqual((Decimal(str(row['score'])), row['passed']), (Decimal('12'), True))
        self.assertEqual(c.patch(f'/api/exams/faculty/{exam.id}/', {'results_released': True}, format='json').status_code, 403)

        self.assertEqual(f.patch(f'/api/exams/faculty/{exam.id}/', {'results_released': True}, format='json').status_code, 200)
        shown = c.get(f'/api/exams/results/{attempt_id}/').json()
        self.assertEqual((shown['released'], Decimal(str(shown['score'])), shown['passed'], shown['review_available']), (True, Decimal('12'), True, True))
        self.assertEqual(c.get(f'/api/submissions/{sub_id}/').status_code, 200)

    def test_faculty_can_give_a_re_attempt_in_its_own_window(self):
        now = timezone.now()
        exam = self.exam(start_at=now - timedelta(days=3), end_at=now - timedelta(days=2))     # the examination is over
        ExamAttempt.objects.create(exam=exam, student=self.student, attempt_no=1, status='submitted', submitted_at=now - timedelta(days=2),
                                   deadline_at=now - timedelta(days=2), question_order=[self.eq_mcq.id, self.eq_code.id], score=1, total_marks=12)
        c, f = self.client_for(self.student), self.client_for(self.faculty)
        self.assertEqual(c.post(f'/api/exams/{exam.id}/start/').status_code, 403)
        url = f'/api/exams/faculty/{exam.id}/retakes/'
        body = {'student': self.student.id, 'start_at': (now + timedelta(hours=1)).isoformat(), 'end_at': (now + timedelta(hours=3)).isoformat()}
        self.assertEqual(c.post(url, body, format='json').status_code, 403)                     # students cannot grant themselves one
        self.assertEqual(f.post(url, {**body, 'end_at': body['start_at']}, format='json').status_code, 400)
        self.assertEqual(f.post(url, {**body, 'start_at': (now - timedelta(days=2)).isoformat(), 'end_at': (now - timedelta(days=1)).isoformat()}, format='json').status_code, 400)
        scheduled = f.post(url, body, format='json').json()
        self.assertEqual(scheduled['state'], 'scheduled')
        listing = next(e for e in c.get('/api/exams/').json() if e['id'] == exam.id)
        self.assertEqual((listing['can_start'], listing['retake']['state']), (False, 'scheduled'))
        self.assertEqual(c.post(f'/api/exams/{exam.id}/start/').status_code, 403)             # not before its opening time

        # A new permission replaces the pending one; this one is open now and closes in 10 minutes.
        opened = f.post(url, {**body, 'start_at': (now - timedelta(minutes=1)).isoformat(), 'end_at': (now + timedelta(minutes=10)).isoformat()}, format='json').json()
        self.assertEqual(opened['state'], 'open')
        self.assertTrue(next(e for e in c.get('/api/exams/').json() if e['id'] == exam.id)['can_start'])
        self.assertEqual(self.client_for(self.other).post(f'/api/exams/{exam.id}/start/').status_code, 403)   # only the named student
        self.assertTrue(any(e['id'] == exam.id for e in c.get('/api/analytics/student/dashboard/').json()['available_exams']))
        second = c.post(f'/api/exams/{exam.id}/start/')
        self.assertEqual(second.status_code, 201)
        attempt = ExamAttempt.objects.get(pk=second.json()['attempt_id'])
        self.assertEqual(attempt.attempt_no, 2)
        self.assertLessEqual(attempt.deadline_at, now + timedelta(minutes=10, seconds=5))       # ends with the re-attempt window
        self.assertEqual(ExamAttempt.objects.filter(exam=exam, student=self.student).count(), 2)  # the first attempt is kept
        self.assertEqual(f.delete(f'/api/exams/faculty/retakes/{opened["id"]}/').status_code, 400)  # used: cannot be withdrawn
        c.post(f'/api/exams/attempts/{attempt.id}/submit/')
        self.assertEqual(c.post(f'/api/exams/{exam.id}/start/').status_code, 403)             # one permission, one attempt
        detail = f.get(f'/api/exams/faculty/attempts/{attempt.id}/').json()
        self.assertEqual([r['state'] for r in detail['retakes']], ['used'])

    def test_server_enforces_the_deadline(self):
        exam = self.exam()
        c = self.client_for(self.student)
        attempt_id = c.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
        c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_mcq.id}/', {'selected_options': [self.right.id]}, format='json')
        ExamAttempt.objects.filter(pk=attempt_id).update(deadline_at=timezone.now() - timedelta(minutes=2))
        late = c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_mcq.id}/', {'selected_options': [self.wrong.id]}, format='json')
        self.assertEqual(late.status_code, 409)
        state = c.get(f'/api/exams/attempts/{attempt_id}/').json()
        self.assertEqual(state['status'], 'auto_submitted')
        attempt = ExamAttempt.objects.get(pk=attempt_id)
        self.assertEqual(attempt.score, Decimal('2.00'))      # the answer saved before the deadline counts
        self.assertLessEqual(attempt.submitted_at, attempt.deadline_at)

    def test_violations_are_logged_and_limit_books_malpractice(self):
        exam = self.exam(max_violations=2)
        c = self.client_for(self.student)
        attempt_id = c.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
        state = c.get(f'/api/exams/attempts/{attempt_id}/').json()
        self.assertEqual((state['exam']['require_fullscreen'], state['exam']['max_violations'], state['violations']), (True, 2, 0))
        c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_mcq.id}/', {'selected_options': [self.right.id]}, format='json')
        minor = c.post(f'/api/exams/attempts/{attempt_id}/event/', {'type': 'copy_paste'}, format='json').json()
        self.assertEqual((minor['violations'], minor['terminated']), (0, False))            # logged, not counted
        first = c.post(f'/api/exams/attempts/{attempt_id}/event/', {'type': 'multiple_tabs'}, format='json').json()
        burst = c.post(f'/api/exams/attempts/{attempt_id}/event/', {'type': 'window_blur'}, format='json').json()
        self.assertEqual((first['violations'], burst['violations'], burst['terminated']), (1, 1, False))  # burst collapsed
        from exams.models import ExamViolation
        ExamViolation.objects.update(created_at=timezone.now() - timedelta(seconds=30))
        second = c.post(f'/api/exams/attempts/{attempt_id}/event/', {'type': 'tab_switch'}, format='json').json()
        self.assertEqual((second['violations'], second['terminated']), (2, True))
        attempt = ExamAttempt.objects.get(pk=attempt_id)
        self.assertEqual((attempt.status, attempt.malpractice, attempt.score, attempt.passed), ('auto_submitted', True, Decimal('0.00'), False))
        late = c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_mcq.id}/', {'selected_options': [self.wrong.id]}, format='json')
        self.assertEqual(late.status_code, 409)
        mine = c.get(f'/api/exams/results/{attempt_id}/').json()
        self.assertEqual((mine['malpractice'], mine['passed'], Decimal(mine['score'])), (True, False, Decimal('0')))
        # The other student cannot report against (or read) this attempt.
        self.assertEqual(self.client_for(self.other).post(f'/api/exams/attempts/{attempt_id}/event/', {}, format='json').status_code, 404)
        f = self.client_for(self.faculty)
        detail = f.get(f'/api/exams/faculty/attempts/{attempt_id}/').json()
        self.assertEqual([v['kind'] for v in detail['violations']], ['copy_paste', 'multiple_tabs', 'tab_switch'])
        self.assertTrue(f.get(f'/api/exams/faculty/{exam.id}/results/').json()['attempts'][0]['malpractice'])
        self.assertEqual(c.patch(f'/api/exams/faculty/attempts/{attempt_id}/', {'malpractice': False}, format='json').status_code, 403)
        self.assertEqual(c.post(f'/api/exams/{exam.id}/start/').status_code, 403)          # no attempts left while booked
        # Faculty clear the booking: the attempt and its answers are removed and the student may start again.
        cleared = f.patch(f'/api/exams/faculty/attempts/{attempt_id}/', {'malpractice': False}, format='json').json()
        self.assertEqual((cleared['reattempt'], cleared['window_open']), (True, True))
        self.assertFalse(ExamAttempt.objects.filter(pk=attempt_id).exists())
        self.assertEqual(f.get(f'/api/exams/faculty/{exam.id}/results/').json()['attempts'], [])
        self.assertEqual(c.get('/api/exams/results/').json(), [])
        again = c.post(f'/api/exams/{exam.id}/start/')
        self.assertEqual(again.status_code, 201)
        fresh = c.get(f"/api/exams/attempts/{again.json()['attempt_id']}/").json()
        self.assertEqual(fresh['violations'], 0)
        self.assertTrue(all(q['answer'] == {'selected_options': [], 'code': '', 'marked_for_review': False} for q in fresh['questions']))
        # Booking by hand still gives zero marks, and an attempt that is not booked cannot be "cleared".
        new_id = again.json()['attempt_id']
        self.assertEqual(f.patch(f'/api/exams/faculty/attempts/{new_id}/', {'malpractice': False}, format='json').status_code, 400)
        booked = f.patch(f'/api/exams/faculty/attempts/{new_id}/', {'malpractice': True, 'note': 'phone'}, format='json').json()
        self.assertEqual((booked['malpractice'], Decimal(booked['score']), booked['passed']), (True, Decimal('0'), False))

    def test_leaving_full_screen_books_malpractice_only_when_the_countdown_runs_out(self):
        for limit, booked in ((1, True), (5, True), (0, False)):           # 0 = violations are only recorded
            exam = self.exam(max_violations=limit)
            c = self.client_for(self.student)
            attempt_id = c.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
            send = lambda kind: c.post(f'/api/exams/attempts/{attempt_id}/event/', {'type': kind}, format='json').json()
            for _ in range(2):                                            # Esc, and back in time
                self.assertEqual(send('fullscreen_exit'), {'violations': 0, 'limit': limit, 'terminated': False})
            if limit == 5:
                send('window_blur')                                       # a violation just before must not hide the next one
            self.assertEqual(send('fullscreen_timeout')['terminated'], booked)
            attempt = ExamAttempt.objects.get(pk=attempt_id)
            self.assertEqual((attempt.malpractice, attempt.status), (booked, 'auto_submitted' if booked else 'in_progress'))

    def test_malpractice_result_is_final_at_once_without_running_java(self):
        exam = self.exam(max_violations=1, results_released=False)
        c = self.client_for(self.student)
        attempt_id = c.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
        c.put(f'/api/exams/attempts/{attempt_id}/answers/{self.eq_code.id}/', {'code': 'class Main{}'}, format='json')
        with fake_runner() as runner, self.captureOnCommitCallbacks() as later:
            self.assertTrue(c.post(f'/api/exams/attempts/{attempt_id}/event/', {'type': 'tab_switch'}, format='json').json()['terminated'])
        self.assertEqual((runner.call_count, later), (0, []))
        result = c.get(f'/api/exams/attempts/{attempt_id}/').json()['result']
        self.assertEqual((result['evaluated'], result['malpractice']), (True, True))
        # Booked by faculty while the code is still waiting to be judged: also final at once.
        d = self.client_for(self.other)
        second = d.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
        d.post(f'/api/exams/attempts/{second}/submit/')
        self.client_for(self.faculty).patch(f'/api/exams/faculty/attempts/{second}/', {'malpractice': True}, format='json')
        self.assertIsNotNone(ExamAttempt.objects.get(pk=second).evaluated_at)

    def test_code_checked_during_the_examination_is_not_run_again_at_submission(self):
        from exams.models import StudentAnswer
        exam = self.exam()
        c, d = self.client_for(self.student), self.client_for(self.other)
        ids = [x.post(f'/api/exams/{exam.id}/start/').json()['attempt_id'] for x in (c, d)]
        save = lambda x, i, code: x.put(f'/api/exams/attempts/{i}/answers/{self.eq_code.id}/', {'code': code}, format='json')
        save(c, ids[0], 'class Main{}')
        answer = StudentAnswer.objects.get(attempt_id=ids[0], exam_question=self.eq_code)
        outputs = {'1 2': '3', '2 2': '4', 'SECRET-IN': 'SECRET-OUT'}
        with fake_runner(outputs) as runner:
            self.assertTrue(precheck.check(answer.pk))
            self.assertEqual(runner.call_count, 1)
            answer.refresh_from_db()
            self.assertEqual((answer.submission_id, answer.awarded_marks), (None, 0))      # nothing is recorded early
            c.post(f'/api/exams/attempts/{ids[0]}/submit/')
            services.evaluate_coding(ExamAttempt.objects.get(pk=ids[0]))
            self.assertEqual(runner.call_count, 1)                                         # the result was ready
            first = ExamAttempt.objects.get(pk=ids[0])
            self.assertEqual((first.score, first.evaluated_at is not None), (Decimal('10.00'), True))
            self.assertFalse(precheck.check(answer.pk))                                    # submitted: nothing more to do
            # Different code, and the same code after the test cases were changed, are judged afresh.
            save(d, ids[1], 'class Main{ }')
            d.post(f'/api/exams/attempts/{ids[1]}/submit/')
            services.evaluate_coding(ExamAttempt.objects.get(pk=ids[1]))
            self.assertEqual(runner.call_count, 2)
            Case.objects.filter(question=self.problem, is_hidden=True).update(expected_output='OTHER')
            self.assertEqual(precheck.judge_code(Question.objects.get(pk=self.problem.pk), 'class Main{}').verdict, 'Wrong Answer')
            self.assertEqual(runner.call_count, 3)

    def test_student_has_one_active_session(self):
        first, second = APIClient(), APIClient()
        creds = {'usn': 'USN1', 'password': PW, 'portal': 'student'}
        self.assertEqual(first.post('/api/auth/login/', creds, format='json').status_code, 200)
        self.assertEqual(first.get('/api/auth/me/').status_code, 200)
        self.assertEqual(second.post('/api/auth/login/', creds, format='json').status_code, 200)
        self.assertEqual(first.get('/api/auth/me/').status_code, 403)     # the earlier device is signed out
        self.assertEqual(second.get('/api/auth/me/').status_code, 200)

    def test_question_pool_gives_each_student_a_random_subset(self):
        now = timezone.now()
        exam = Exam.objects.create(title='Pool', start_at=now - timedelta(minutes=5), end_at=now + timedelta(hours=2),
                                   duration_minutes=30, status='draft', mcq_pick=2, max_attempts=10)
        pool = []
        for i in range(6):
            m = MCQQuestion.objects.create(statement=f'Q{i}')
            good = MCQOption.objects.create(question=m, text='yes', is_correct=True)
            MCQOption.objects.create(question=m, text='no')
            pool.append((ExamQuestion.objects.create(exam=exam, mcq=m, marks=2, order=i), good))
        f = self.client_for(self.faculty)
        # Unequal marks inside a randomly drawn group are refused, so every student has the same total.
        ExamQuestion.objects.filter(pk=pool[0][0].pk).update(marks=5)
        self.assertEqual(f.post(f'/api/exams/faculty/{exam.id}/publish/', {'publish': True}, format='json').status_code, 400)
        ExamQuestion.objects.filter(pk=pool[0][0].pk).update(marks=2)
        self.assertEqual(f.patch(f'/api/exams/faculty/{exam.id}/', {'mcq_pick': 9}, format='json').status_code, 200)
        self.assertEqual(f.post(f'/api/exams/faculty/{exam.id}/publish/', {'publish': True}, format='json').status_code, 400)   # 9 of 6
        f.patch(f'/api/exams/faculty/{exam.id}/', {'mcq_pick': 2}, format='json')
        published = f.post(f'/api/exams/faculty/{exam.id}/publish/', {'publish': True}, format='json').json()
        self.assertEqual((published['question_count'], published['pool_count'], Decimal(published['total_marks'])), (2, 6, Decimal('4')))

        draws = set()
        for student in (self.student, self.other):
            c = self.client_for(student)
            listed = [e for e in c.get('/api/exams/').json() if e['id'] == exam.id][0]
            self.assertEqual((listed['question_count'], Decimal(listed['total_marks'])), (2, Decimal('4')))
            attempt_id = c.post(f'/api/exams/{exam.id}/start/').json()['attempt_id']
            state = c.get(f'/api/exams/attempts/{attempt_id}/').json()
            ids = [q['id'] for q in state['questions']]
            self.assertEqual((len(ids), Decimal(state['exam']['total_marks'])), (2, Decimal('4')))
            draws.add(tuple(ids))
            # A question outside this student's draw cannot be answered.
            outside = next(eq for eq, _ in pool if eq.id not in ids)
            self.assertEqual(c.put(f'/api/exams/attempts/{attempt_id}/answers/{outside.id}/', {'selected_options': [1]}, format='json').status_code, 404)
            for eq, good in pool:
                if eq.id in ids:
                    c.put(f'/api/exams/attempts/{attempt_id}/answers/{eq.id}/', {'selected_options': [good.id]}, format='json')
            c.post(f'/api/exams/attempts/{attempt_id}/submit/')
            attempt = ExamAttempt.objects.get(pk=attempt_id)
            self.assertEqual((attempt.score, attempt.total_marks), (Decimal('4.00'), Decimal('4.00')))
        # Draws are random: over several starts the same student does not always get the same pair.
        seen = {tuple(exam.draw_questions()) for _ in range(40)}
        self.assertGreater(len(seen), 3)
        self.assertEqual(f.patch(f'/api/exams/faculty/{exam.id}/', {'mcq_pick': 3}, format='json').status_code, 400)       # locked after attempts
        analysis = f.get(f'/api/exams/faculty/{exam.id}/results/').json()['questions']
        self.assertEqual(sum(q['attempts'] for q in analysis), 4)       # 2 students x 2 drawn questions

    def test_exam_visibility_and_window(self):
        other_section = self.exam(title='B only', section='B')
        upcoming = self.exam(title='Later', start_at=timezone.now() + timedelta(days=1), end_at=timezone.now() + timedelta(days=2))
        draft = self.exam(title='Draft', status='draft')
        c = self.client_for(self.student)
        titles = {e['title'] for e in c.get('/api/exams/').json()}
        self.assertEqual(titles, {'Later'})
        self.assertEqual(c.post(f'/api/exams/{other_section.id}/start/').status_code, 404)
        self.assertEqual(c.post(f'/api/exams/{draft.id}/start/').status_code, 404)
        self.assertEqual(c.post(f'/api/exams/{upcoming.id}/start/').status_code, 403)

    def test_faculty_builds_publishes_and_reads_results(self):
        c = self.client_for(self.faculty)
        now = timezone.now()
        r = c.post('/api/exams/faculty/', {
            'title': 'Quiz', 'start_at': (now - timedelta(minutes=1)).isoformat(), 'end_at': (now + timedelta(hours=1)).isoformat(),
            'duration_minutes': 20, 'passing_marks': 1, 'semester': 3,
            'questions': [{'type': 'mcq', 'id': self.mcq.id, 'marks': 4}]}, format='json')
        self.assertEqual(r.status_code, 201, r.content)
        # Marks belong to the examination: a question selected without marks is refused.
        base = {'title': 'No marks', 'start_at': now.isoformat(), 'end_at': (now + timedelta(hours=1)).isoformat(), 'duration_minutes': 20}
        for bad in ({'type': 'mcq', 'id': self.mcq.id}, {'type': 'coding', 'id': self.problem.id, 'marks': ''}, {'type': 'mcq', 'id': self.mcq.id, 'marks': 0}):
            refused = c.post('/api/exams/faculty/', {**base, 'questions': [bad]}, format='json')
            self.assertEqual((refused.status_code, 'questions' in refused.json()), (400, True), bad)
        self.assertFalse(Exam.objects.filter(title='No marks').exists())
        for path in (f'/api/questions/faculty/coding/{self.problem.id}/', f'/api/questions/faculty/mcq/{self.mcq.id}/'):
            self.assertNotIn('marks', c.get(path).json())
        self.assertNotIn('marks', self.client_for(self.student).get(f'/api/questions/problems/{self.problem.id}/').json())
        exam_id = r.json()['id']
        self.assertEqual(Decimal(str(r.json()['total_marks'])), Decimal('4'))
        self.assertEqual(self.client_for(self.student).get('/api/exams/').json(), [])       # draft is invisible
        self.assertEqual(c.post(f'/api/exams/faculty/{exam_id}/publish/', {'publish': True}, format='json').status_code, 200)
        s = self.client_for(self.student)
        attempt_id = s.post(f'/api/exams/{exam_id}/start/').json()['attempt_id']
        eq_id = s.get(f'/api/exams/attempts/{attempt_id}/').json()['questions'][0]['id']
        s.put(f'/api/exams/attempts/{attempt_id}/answers/{eq_id}/', {'selected_options': [self.right.id]}, format='json')
        s.post(f'/api/exams/attempts/{attempt_id}/submit/')
        results = c.get(f'/api/exams/faculty/{exam_id}/results/').json()
        self.assertEqual(results['summary']['students_attempted'], 1)
        self.assertEqual(results['summary']['pass_percentage'], 100)
        blocked = c.patch(f'/api/exams/faculty/{exam_id}/', {'questions': []}, format='json')
        self.assertEqual(blocked.status_code, 400)
        xlsx = c.get(f'/api/exams/faculty/{exam_id}/results/?export=xlsx&semester=3&section=A')
        self.assertEqual(xlsx.status_code, 200)
        self.assertIn('spreadsheetml', xlsx['Content-Type'])
        import io
        from openpyxl import load_workbook
        ws = load_workbook(io.BytesIO(xlsx.content)).active
        top = [ws.cell(row=r, column=1).value for r in range(1, 6)]
        self.assertEqual(top[0], 'KLE Technological University')
        self.assertIn('Computer Applications', top[1])
        self.assertEqual(top[2], 'Examination: Quiz')
        self.assertIn('Semester 3', top[3]); self.assertIn('Division A', top[3]); self.assertIn('Maximum Marks: 4', top[3])
        self.assertEqual([ws.cell(row=7, column=c_).value for c_ in (1, 2, 3)], ['Sl. No.', 'USN', 'Name'])
        self.assertEqual([ws.cell(row=8, column=c_).value for c_ in (2, 3, 6, 7)], ['USN1', 'stu', 4, 4])
        self.assertIn(ws.cell(row=8, column=8).value, ('Pass', 'Evaluating'))   # background judging does not run inside tests
        # Division / semester filters apply to the table and the summary as well.
        self.assertEqual(c.get(f'/api/exams/faculty/{exam_id}/results/?section=B').json()['summary']['students_attempted'], 0)
        self.assertEqual(c.get(f'/api/exams/faculty/{exam_id}/results/?section=a&semester=3').json()['summary']['students_attempted'], 1)
        self.assertEqual(len(c.get(f'/api/exams/faculty/{exam_id}/results/?semester=5').json()['attempts']), 0)

    def test_topic_progress_counts_students_per_topic(self):
        arrays = Topic.objects.create(title='Arrays', is_published=True, order=2)
        second = Question.objects.create(title='Max', description='m', sample_output='1', created_by=self.faculty, topic=self.topic)
        third = Question.objects.create(title='Rev', description='r', sample_output='1', created_by=self.faculty, topic=arrays)
        def sub(student, question, status):
            Submission.objects.create(student=student, question=question, code='x', status=status)
        sub(self.student, self.problem, 'Wrong Answer'); sub(self.student, self.problem, 'Accepted'); sub(self.student, second, 'Accepted')
        sub(self.other, self.problem, 'Wrong Answer')
        Submission.objects.create(student=self.other, question=third, code='x', status='Accepted', kind='exam')    # exam work is not practice
        f = self.client_for(self.faculty)
        data = f.get('/api/analytics/faculty/topic-progress/').json()
        self.assertEqual((data['total_students'], [t['topic'] for t in data['topics']]), (2, ['Loops', 'Arrays']))
        loops, arr = data['topics']
        self.assertEqual((loops['problem_count'], loops['students_submitted'], loops['students_solved_any'], loops['students_completed'], loops['submissions']),
                         (2, 2, 1, 1, 4))
        self.assertEqual({p['title']: (p['students_submitted'], p['students_solved']) for p in loops['problems']}, {'Sum': (2, 1), 'Max': (1, 1)})
        self.assertEqual([p['title'] for p in loops['problems']], ['Sum', 'Max'])            # in the order they were created
        # A solved challenge that is later unpublished no longer counts towards the student's progress.
        mine = self.client_for(self.student)
        self.assertEqual(mine.get('/api/questions/problems/').json()['solved_count'], 2)
        Question.objects.filter(pk=second.pk).update(is_active=False)
        after = mine.get('/api/questions/problems/').json()
        self.assertEqual((after['solved_count'], after['total_count']), (1, 2))
        Question.objects.filter(pk=second.pk).update(is_active=True)
        self.assertEqual((arr['students_submitted'], arr['students_completed']), (0, 0))
        self.other.section = 'B'; self.other.save()
        only_a = f.get('/api/analytics/faculty/topic-progress/?section=A&semester=3').json()
        self.assertEqual((only_a['total_students'], only_a['topics'][0]['students_submitted']), (1, 1))
        self.assertEqual(self.client_for(self.student).get('/api/analytics/faculty/topic-progress/').status_code, 403)
        # Who submitted: per-student rows for a topic and for one challenge, with status filters and Excel export.
        self.other.section = 'A'; self.other.save()
        url = '/api/analytics/faculty/topic-progress/students/'
        topic_rows = f.get(url, {'topic': self.topic.id}).json()
        self.assertEqual((topic_rows['total_challenges'], topic_rows['counts']), (2, {'all': 2, 'submitted': 2, 'solved': 1, 'completed': 1, 'not_submitted': 0}))
        self.assertEqual([(r['usn'], r['solved'], r['attempted'], r['status']) for r in topic_rows['students']],
                         [('USN1', 2, 2, 'completed'), ('USN2', 0, 1, 'attempted')])
        self.assertEqual([r['usn'] for r in f.get(url, {'topic': self.topic.id, 'status': 'solved'}).json()['students']], ['USN1'])
        one = f.get(url, {'question': second.id}).json()
        self.assertEqual({r['usn']: r['status'] for r in one['students']}, {'USN1': 'completed', 'USN2': 'not_submitted'})
        self.assertEqual([r['usn'] for r in f.get(url, {'question': second.id, 'status': 'not_submitted'}).json()['students']], ['USN2'])
        self.assertEqual(f.get(url, {'topic': arrays.id, 'status': 'submitted'}).json()['students'], [])
        import io
        from openpyxl import load_workbook
        sheet = f.get(url, {'topic': self.topic.id, 'section': 'A', 'export': 'xlsx'})
        self.assertIn('spreadsheetml', sheet['Content-Type'])
        ws = load_workbook(io.BytesIO(sheet.content)).active
        self.assertEqual((ws['A1'].value, ws['A3'].value), ('KLE Technological University', 'Topic: Loops  (2 coding challenges)'))
        self.assertIn('Division A', ws['A4'].value)
        self.assertEqual([ws.cell(row=7, column=c_).value for c_ in (2, 3, 6)], ['USN', 'Name', 'Challenges Solved'])
        self.assertEqual([ws.cell(row=8, column=c_).value for c_ in (2, 6, 10)], ['USN1', 2, 'Completed'])
        self.assertEqual(self.client_for(self.student).get(url, {'topic': self.topic.id}).status_code, 403)

    def test_dashboards_reflect_database_state(self):
        Submission.objects.create(student=self.student, question=self.problem, code='x', status='Accepted', passed_count=3, total_count=3)
        fac = self.client_for(self.faculty).get('/api/analytics/faculty/dashboard/').json()
        self.assertEqual((fac['totals']['students'], fac['totals']['coding_questions'], fac['totals']['submissions']), (2, 1, 1))
        stu = self.client_for(self.student).get('/api/analytics/student/dashboard/').json()
        self.assertEqual(stu['solved'], 1)
        self.assertNotIn('learning', stu)
        self.assertEqual(self.client_for(self.other).get('/api/analytics/student/dashboard/').json()['solved'], 0)


class ExamsOnlyTests(Base):
    """Access given by the administrator: examinations only, or everything."""

    def setUp(self):
        super().setUp()
        self.admin = self.make('admin@x.edu', 'admin')
        self.examiner = self.make('acc@x.edu', 'faculty', exams_only=True)

    def sheet(self, *rows, head=('Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Marks'), name='q.xlsx'):
        import io
        from django.core.files.uploadedfile import SimpleUploadedFile
        from openpyxl import Workbook
        wb, out = Workbook(), io.BytesIO()
        for row in (head, *rows):
            wb.active.append(row)
        wb.save(out)
        return SimpleUploadedFile(name, out.getvalue())

    def upload(self, client, file, **data):
        return client.post('/api/questions/faculty/mcq/import/', {'file': file, **data}, format='multipart')

    def test_one_action_for_many_questions(self):
        from questions.models import MCQQuestion, Question
        self.exam()                                     # uses self.mcq and self.problem
        mine, other = (MCQQuestion.objects.create(statement=f'Q {n}', created_by=u) for n, u in enumerate((self.examiner, self.faculty)))
        ids = [self.mcq.id, mine.id, other.id]
        url = '/api/questions/faculty/mcq/bulk/'
        e, f = self.client_for(self.examiner), self.client_for(self.faculty)
        # Faculty with examinations only change their own questions, whatever ids they send.
        self.assertEqual(e.post(url, {'action': 'deactivate', 'ids': ids}, format='json').json(), {'done': 1, 'in_use': 0})
        self.assertEqual(set(MCQQuestion.objects.filter(is_active=False, id__in=ids).values_list('id', flat=True)), {mine.id})
        self.assertEqual(e.post('/api/questions/faculty/coding/bulk/', {'action': 'delete', 'ids': [self.problem.id]}, format='json').status_code, 403)
        self.assertEqual(f.post(url, {'action': 'activate', 'ids': ids}, format='json').json(), {'done': 1, 'in_use': 0})
        # A question of an examination survives; the others go.
        self.assertEqual(f.post(url, {'action': 'delete', 'ids': ids}, format='json').json(), {'done': 2, 'in_use': 1})
        self.assertEqual(list(MCQQuestion.objects.filter(id__in=ids).values_list('id', flat=True)), [self.mcq.id])
        self.assertEqual(f.post('/api/questions/faculty/coding/bulk/', {'action': 'delete', 'ids': [self.problem.id]}, format='json').json(), {'done': 0, 'in_use': 1})
        self.assertTrue(Question.objects.filter(id=self.problem.id).exists())
        for bad in ({'action': 'delete', 'ids': []}, {'action': 'delete'}, {'action': 'x', 'ids': ids}, {'action': 'delete', 'ids': ['1']}):
            self.assertEqual(f.post(url, bad, format='json').status_code, 400)
        self.assertEqual(self.client_for(self.student).post(url, {'action': 'delete', 'ids': ids}, format='json').status_code, 403)

    def test_faculty_with_exams_only_reach_only_their_own_examinations(self):
        f = self.client_for(self.examiner)
        theirs = self.exam()
        c = self.client_for(self.student)
        attempt = c.post(f'/api/exams/{theirs.id}/start/').json()['attempt_id']
        c.put(f'/api/exams/attempts/{attempt}/answers/{self.eq_code.id}/', {'code': 'class Main{}'}, format='json')
        c.post(f'/api/exams/attempts/{attempt}/submit/')
        from exams.models import StudentAnswer
        answer = StudentAnswer.objects.get(attempt_id=attempt, exam_question=self.eq_code)
        for method, url in (
                ('get', f'/api/exams/faculty/{theirs.id}/'), ('patch', f'/api/exams/faculty/{theirs.id}/'),
                ('delete', f'/api/exams/faculty/{theirs.id}/'), ('post', f'/api/exams/faculty/{theirs.id}/publish/'),
                ('get', f'/api/exams/faculty/{theirs.id}/preview/'), ('get', f'/api/exams/faculty/{theirs.id}/results/'),
                ('post', f'/api/exams/faculty/{theirs.id}/retakes/'), ('get', f'/api/exams/faculty/attempts/{attempt}/'),
                ('patch', f'/api/exams/faculty/attempts/{attempt}/'), ('post', f'/api/exams/faculty/attempts/{attempt}/'),
                ('patch', f'/api/exams/faculty/answers/{answer.id}/marks/'), ('get', f'/api/questions/faculty/mcq/{self.mcq.id}/')):
            self.assertEqual(getattr(f, method)(url, format='json').status_code, 404, (method, url))
        for method, url in (
                ('get', '/api/questions/faculty/coding/'), ('get', '/api/analytics/faculty/dashboard/'),
                ('get', '/api/analytics/faculty/topic-progress/'), ('get', f'/api/analytics/faculty/students/{self.student.id}/'),
                ('get', '/api/submissions/faculty/'), ('post', '/api/submissions/faculty/test-run/'), ('post', '/api/auth/students/'),
                ('patch', f'/api/auth/students/{self.student.id}/'), ('post', '/api/auth/students/access/'), ('get', '/api/auth/team/faculty/')):
            self.assertEqual(getattr(f, method)(url, {}, format='json').status_code, 403, (method, url))
        self.assertEqual((f.get('/api/exams/faculty/').json(), f.get('/api/questions/faculty/mcq/').json()), ([], []))
        self.assertEqual(f.get('/api/auth/students/').status_code, 200)             # needed to choose who takes the examination
        now = timezone.now()
        body = {'title': 'Accounts IA1', 'subject': 'Accountancy', 'start_at': (now - timedelta(minutes=1)).isoformat(), 'end_at': (now + timedelta(hours=1)).isoformat(),
                'duration_minutes': 30}
        for question in ({'type': 'coding', 'id': self.problem.id, 'marks': 1}, {'type': 'mcq', 'id': self.mcq.id, 'marks': 1}):
            self.assertEqual(f.post('/api/exams/faculty/', {**body, 'questions': [question]}, format='json').status_code, 400)
        # Upload, build, publish, and a student takes it.
        rows = self.upload(f, self.sheet(['Debit what comes in?', 'Yes', 'No', None, None, 'A', 2]), subject='Accountancy', save='1').json()['questions']
        made = f.post('/api/exams/faculty/', {**body, 'questions': [{'type': 'mcq', 'id': rows[0]['id'], 'marks': rows[0]['marks']}]}, format='json').json()
        self.assertEqual((made['subject'], f.post(f"/api/exams/faculty/{made['id']}/publish/", {'publish': True}, format='json').status_code), ('Accountancy', 200))
        self.assertEqual([e['id'] for e in f.get('/api/exams/faculty/').json()], [made['id']])
        taken = c.post(f"/api/exams/{made['id']}/start/").json()['attempt_id']
        question = c.get(f'/api/exams/attempts/{taken}/').json()['questions'][0]
        yes = next(o['id'] for o in question['mcq']['options'] if o['text'] == 'Yes')
        c.put(f"/api/exams/attempts/{taken}/answers/{question['id']}/", {'selected_options': [yes]}, format='json')
        c.post(f'/api/exams/attempts/{taken}/submit/')
        self.assertEqual(Decimal(str(f.get(f'/api/exams/faculty/attempts/{taken}/').json()['score'])), Decimal('2'))
        # Everybody else still sees everything.
        self.assertEqual(len(self.client_for(self.faculty).get('/api/exams/faculty/').json()), 2)

    def test_administrator_decides_what_faculty_and_students_can_use(self):
        a, c = self.client_for(self.admin), self.client_for(self.student)
        practice = [('get', '/api/questions/problems/'), ('get', f'/api/questions/problems/{self.problem.id}/'), ('post', '/api/submissions/playground/'),
                    ('post', '/api/submissions/run/'), ('post', '/api/submissions/submit/'), ('get', '/api/submissions/mine/')]
        state = a.post('/api/auth/students/access/', {'exams_only': True, 'semester': 3, 'section': 'A'}, format='json').json()
        self.assertEqual((state['changed'], state['exams_only'], state['new_students_exams_only']), (2, 2, False))
        self.assertTrue(c.get('/api/auth/me/').json()['exams_only'])
        for method, url in practice:
            self.assertEqual(getattr(c, method)(url, {}, format='json').status_code, 403, url)
        exam = self.exam()
        self.assertEqual(c.post(f'/api/exams/{exam.id}/start/').status_code, 201)
        self.assertEqual(a.post('/api/auth/students/access/', {'exams_only': False, 'ids': [self.student.id]}, format='json').json()['exams_only'], 1)
        self.assertEqual(c.get('/api/questions/problems/').status_code, 200)
        # The choice can also apply to students who register later; they cannot change it themselves.
        a.post('/api/auth/students/access/', {'exams_only': True, 'new_students': True}, format='json')
        body = {'full_name': 'New One', 'usn': 'USN9', 'email': 'usn9@kletech.ac.in', 'semester': 3, 'section': 'A', 'password': PW, 'exams_only': False}
        with override_settings(STUDENT_EMAIL_DOMAIN='kletech.ac.in'):
            self.assertTrue(self.client_for().post('/api/auth/register/', body, format='json').json()['exams_only'])
        c.patch('/api/auth/me/', {'exams_only': False}, format='json')
        self.assertTrue(c.get('/api/auth/me/').json()['exams_only'])
        for user in (self.faculty, self.student):
            self.assertEqual(self.client_for(user).post('/api/auth/students/access/', {'exams_only': False}, format='json').status_code, 403)
        # Faculty: an existing account, and a new one through an invitation.
        url = f'/api/auth/team/faculty/{self.faculty.id}/'
        self.assertEqual([a.patch(url, {'exams_only': v}, format='json').json()[k] for v, k in ((True, 'exams_only'), (True, 'is_active'), (False, 'exams_only'))], [True, True, False])
        link = a.post('/api/auth/team/invites/', {'email': 'eco@x.edu', 'full_name': 'Eco', 'exams_only': True}, format='json').json()['invite_link']
        self.client_for().post('/api/auth/invite/', {'token': link.split('token=')[1], 'password': PW}, format='json')
        self.assertTrue(User.objects.get(email='eco@x.edu').exams_only)

    def test_mcqs_are_read_from_excel(self):
        f = self.client_for(self.examiner)
        rows = [
            ['Capital of India?', 'Mumbai', 'New Delhi', 'Chennai', None, 'B', 1],                 # 2: letter
            ['Primes?', 2, 4, 5, 9, 'A, C', 1.5],                                                  # 3: two letters, numbers as options
            ['Capital of France?', 'Paris', 'Rome', None, None, 'paris', None],                    # 4: the text of the option
            [None, None, None, None, None, None, None],                                            # 5: empty
            ['No answer?', 'a1', 'b1', None, None, None, 1],                                       # 6
            ['Wrong letter?', 'a1', 'b1', None, None, 'D', 1],                                     # 7
            ['One option?', 'a1', None, None, None, 'A', 1],                                       # 8
            ['Bad marks?', 'a1', 'b1', None, None, 'A', 'two'],                                    # 9
            ['Date?', timezone.now().replace(tzinfo=None), 'b1', None, None, 'B', 1],              # 10
            ['Two meanings?', '2', '1', '7', None, '2', 1],                                        # 11: option "2" or second option
            ['Blood group?', 'O', 'A', 'B', None, 'A', 1],                                         # 12: letter A or the text "A"
            ['capital of  india?', 'New Delhi', 'Mumbai', 'Chennai', None, 'A', 1],                # 13: same as row 2
        ]
        checked = self.upload(f, self.sheet(*rows), subject='GK').json()
        self.assertEqual([(q['row'], q['correct'], q['marks']) for q in checked['questions']], [(2, [1], '1'), (3, [0, 2], '1.5'), (4, [0], '')])
        self.assertEqual([e['row'] for e in checked['errors']], [6, 7, 8, 9, 10, 11, 12, 13])
        self.assertEqual((checked['saved'], f.get('/api/questions/faculty/mcq/').json()), (False, []))       # only checked so far
        saved = self.upload(f, self.sheet(*rows), subject=' GK ', save='1').json()
        bank = {m['id']: m for m in f.get('/api/questions/faculty/mcq/', {'subject': 'gk'}).json()}
        primes = bank[saved['questions'][1]['id']]
        self.assertEqual((len(bank), primes['allow_multiple'], [o['text'] for o in primes['options'] if o['is_correct']]), (3, True, ['2', '5']))
        self.assertEqual(f.get('/api/questions/faculty/mcq/subjects/').json(), ['GK'])
        again = self.upload(f, self.sheet(*rows), subject='GK', save='1').json()                      # the same file twice
        self.assertEqual((again['new'], [q['id'] for q in again['questions']], len(f.get('/api/questions/faculty/mcq/').json())),
                         (0, [q['id'] for q in saved['questions']], 3))
        # The sample file is valid itself; unusable files are explained.
        from django.core.files.uploadedfile import SimpleUploadedFile as Up
        sample = f.get('/api/questions/faculty/mcq/import-sample/').content
        self.assertEqual(len(self.upload(f, Up('s.xlsx', sample)).json()['questions']), 2)
        csv_file = Up('q.csv', 'Question,A,B,Answer\n"Café, yes?",Oui,Non,A\n'.encode('utf-8-sig'))
        self.assertEqual(self.upload(f, csv_file).json()['questions'][0]['statement'], 'Café, yes?')
        for bad in (Up('q.xlsx', b'not excel'), Up('q.xls', b'x'), Up('q.pdf', b'x'), self.sheet(['a', 'b'], head=('Name', 'Roll'))):
            self.assertIn('file', self.upload(f, bad).json(), bad.name)
        self.assertEqual(self.upload(self.client_for(self.student), self.sheet(*rows)).status_code, 403)


class DatabaseSettingsTests(TestCase):
    def test_closed_connections_are_noticed(self):
        from django.db import connection
        self.assertTrue(connection.settings_dict['CONN_HEALTH_CHECKS'])


class LoadTestTests(Base):
    """Pretend students for a load test never mix with real ones and disappear completely."""
    URL = '/api/auth/loadtest/'

    def test_pretend_students_are_separate_and_removed(self):
        from django.contrib.sessions.models import Session
        from questions.models import MCQQuestion
        a = self.client_for(self.make('admin@x.edu', 'admin'))
        before = (User.objects.count(), Exam.objects.count(), MCQQuestion.objects.count())
        for who in (self.faculty, self.student):
            for call in ('get', 'post', 'delete'):
                self.assertEqual(getattr(self.client_for(who), call)(self.URL).status_code, 403)
        for bad in (0, 501, '5', True):
            self.assertEqual(a.post(self.URL, {'students': bad}, format='json').status_code, 400)

        data = a.post(self.URL, {'students': 3}, format='json').json()
        self.assertEqual((len(data['students']), len(data['answers'])), (3, 30))
        real = self.client_for(self.student)
        self.assertEqual(real.get('/api/exams/').json(), [])                       # no real student sees the examination
        self.assertEqual(real.post(f"/api/exams/{data['exam']}/start/").status_code, 404)

        c = APIClient()
        self.assertEqual(c.post('/api/auth/login/', {'usn': 'LOADTEST002', 'password': data['password'], 'portal': 'student'}, format='json').status_code, 200)
        attempt = c.post(f"/api/exams/{data['exam']}/start/").json()['attempt_id']
        for eq in list(data['answers'])[:4]:
            c.put(f'/api/exams/attempts/{attempt}/answers/{eq}/', {'selected_options': [data['answers'][eq]]}, format='json')
        c.post(f'/api/exams/attempts/{attempt}/submit/')
        self.assertEqual(float(a.get(self.URL).json()['LOADTEST002']['score']), 4)

        sessions = Session.objects.count()
        self.assertEqual(a.delete(self.URL).json(), {'removed': 3})
        self.assertEqual((User.objects.count(), Exam.objects.count(), MCQQuestion.objects.count()), before)
        self.assertEqual(Session.objects.count(), sessions - 1)                    # only the pretend student was signed out
        self.assertEqual(a.get(self.URL).status_code, 200)

    def test_not_during_a_real_examination(self):
        a = self.client_for(self.make('admin@x.edu', 'admin'))
        exam = self.exam()
        r = a.post(self.URL, {'students': 1}, format='json')
        self.assertEqual((r.status_code, r.json()['can_confirm']), (409, True))
        self.client_for(self.student).post(f'/api/exams/{exam.id}/start/')
        r = a.post(self.URL, {'students': 1, 'confirm': True}, format='json')      # somebody is writing: no way around it
        self.assertEqual((r.status_code, 'can_confirm' in r.json()), (409, False))
