"""
Live end-to-end check through the real stack: API server -> runner -> Docker sandbox.

    python scripts/e2e_api.py        (API on :8000, runner on :8090, database seeded)

Signs in as the seeded student and faculty, runs and submits real Java, and
walks through a complete examination attempt.
"""
import sys
import time

import requests

API = 'http://127.0.0.1:8000/api'
PASSWORD = 'JavaArena#2026'
FACULTY_KEY = 'kletech-staff'      # hidden faculty sign-in key (FACULTY_LOGIN_KEY)
failures = []


def check(name, cond, detail=''):
    print(f"  [{'PASS' if cond else 'FAIL'}] {name}" + (f'  -> {detail}' if not cond else ''))
    if not cond:
        failures.append(name)


class Client(requests.Session):
    def __init__(self, email, portal):
        super().__init__()
        self.get(f'{API}/auth/csrf/')
        r = self.call('post', '/auth/login/', {('usn' if portal == 'student' else 'email'): email, 'password': PASSWORD, 'portal': portal, 'gate': FACULTY_KEY})
        assert r.status_code == 200, r.text
        self.user = r.json()

    def call(self, method, path, body=None, **kw):
        headers = {'X-CSRFToken': self.cookies.get('csrftoken', ''), 'Referer': API}
        return self.request(method, f'{API}{path}', json=body, headers=headers, timeout=180, **kw)


SUM_OK = '''import java.util.*;
public class Main { public static void main(String[] a) { Scanner s = new Scanner(System.in); System.out.println(s.nextLong() + s.nextLong()); } }'''
SUM_WRONG = SUM_OK.replace('s.nextLong() + s.nextLong()', 's.nextLong() - s.nextLong()')
EVEN_ODD = '''import java.util.*;
public class Main { public static void main(String[] a) { long n = new Scanner(System.in).nextLong(); System.out.println(n % 2 == 0 ? "Even" : "Odd"); } }'''
PRIME_FN = '''    static boolean isPrime(int n) {
        if (n < 2) return false;
        for (long i = 2; i * i <= n; i++) if (n % i == 0) return false;
        return true;
    }'''

print('Live end-to-end test')
student = Client('01FE25BCS001', 'student')     # students sign in with their USN
faculty = Client('faculty@javaarena.local', 'faculty')
check('student and faculty can sign in', student.user['role'] == 'student' and faculty.user['role'] == 'faculty')
check('student is refused faculty APIs', student.call('get', '/questions/faculty/coding/').status_code == 403)

problems = {p['title']: p for p in student.call('get', '/questions/problems/').json()['results']}
sum_id, prime_id = problems['Sum of Two Numbers']['id'], problems['Prime Check (complete the method)']['id']

r = student.call('post', '/submissions/playground/', {'code': SUM_OK, 'stdin': '40 2'})
check('playground compiles and runs real Java', r.status_code == 200 and r.json().get('stdout', '').strip() == '42', r.text[:300])

r = student.call('post', '/submissions/run/', {'question': sum_id, 'code': SUM_OK}).json()
check('RUN judges sample + public cases only', r.get('status') == 'Accepted' and all(not c['is_hidden'] for c in r['cases']), r)

r = student.call('post', '/submissions/run/', {'question': sum_id, 'code': SUM_OK, 'custom_input': '5 6'}).json()
check('RUN with custom input returns raw output', r.get('mode') == 'custom' and r.get('stdout', '').strip() == '11', r)

r = student.call('post', '/submissions/submit/', {'question': sum_id, 'code': SUM_WRONG}).json()
check('SUBMIT wrong solution -> Wrong Answer', r.get('status') == 'Wrong Answer' and r['passed_count'] < r['total_count'], r.get('status'))

r = student.call('post', '/submissions/submit/', {'question': sum_id, 'code': SUM_OK}).json()
hidden = [c for c in r.get('cases', []) if c['is_hidden']]
check('SUBMIT correct solution -> Accepted on all cases', r.get('status') == 'Accepted' and r['passed_count'] == r['total_count'] == 5, r)
check('hidden cases expose no input / expected output', hidden and all('input' not in c and 'expected' not in c for c in hidden))

r = student.call('post', '/submissions/submit/', {'question': sum_id, 'code': 'public class Main { void x() { int a = ; } }'}).json()
check('SUBMIT broken code -> Compilation Error with compiler output', r.get('status') == 'Compilation Error' and 'error' in r.get('compile_output', ''), r)

r = student.call('post', '/submissions/submit/', {'question': prime_id, 'code': PRIME_FN}).json()
check('function-style problem is spliced into the hidden driver', r.get('status') == 'Accepted', r)

detail = student.call('get', f"/submissions/{r['id']}/").json()
check('stored submission is retrievable with per-case results', detail.get('code') == PRIME_FN and len(detail['cases']) == r['total_count'])
check('problem now shows as solved', {p['id']: p for p in student.call('get', '/questions/problems/').json()['results']}[sum_id]['status'] == 'solved')

# ---- Examination ----
exams = student.call('get', '/exams/').json()
exam = next((e for e in exams if e['can_start']), None)
if exam is None:
    print('  (no startable examination for this student - skipping the exam walk-through)')
else:
    attempt_id = student.call('post', f"/exams/{exam['id']}/start/").json()['attempt_id']
    state = student.call('get', f'/exams/attempts/{attempt_id}/').json()
    check('exam attempt opens with a server deadline', state['status'] == 'in_progress' and state['deadline_at'] > state['server_now'])
    preview = faculty.call('get', f"/exams/faculty/{exam['id']}/").json()
    full = {q['id']: q for q in faculty.call('get', '/questions/faculty/mcq/').json()}
    for q in state['questions']:
        if q['type'] == 'mcq':
            correct = [o['id'] for o in full[q['mcq']['id']]['options'] if o['is_correct']]
            student.call('put', f"/exams/attempts/{attempt_id}/answers/{q['id']}/", {'selected_options': correct})
        elif q['coding']['title'] == 'Even or Odd':
            run = student.call('post', f'/exams/attempts/{attempt_id}/run/', {'exam_question': q['id'], 'code': EVEN_ODD}).json()
            check('exam RUN works against public cases', run.get('status') == 'Accepted', run)
            student.call('put', f"/exams/attempts/{attempt_id}/answers/{q['id']}/", {'code': EVEN_ODD})
    restored = student.call('get', f'/exams/attempts/{attempt_id}/').json()
    check('saved answers are restored from the server', sum(1 for q in restored['questions'] if q['answer']['selected_options'] or q['answer']['code']) >= 2)
    done = student.call('post', f'/exams/attempts/{attempt_id}/submit/').json()
    check('exam submits', done['status'] == 'submitted')
    result = {}
    for _ in range(40):
        result = student.call('get', f'/exams/results/{attempt_id}/').json()
        if result.get('evaluated'):
            break
        time.sleep(3)
    mcq_marks = sum(float(q['marks']) for q in preview['questions'] if q['type'] == 'mcq')
    check('coding answers were judged in the sandbox and scored', result.get('evaluated') and float(result['score']) == mcq_marks + 10,
          {k: result.get(k) for k in ('score', 'total_marks', 'evaluated')})
    check('answer review is withheld until faculty allow it', result.get('review_available') is False and 'is_correct' not in str(result['questions']))
    rows = faculty.call('get', f"/exams/faculty/{exam['id']}/results/").json()
    check('faculty sees the attempt in exam results', rows['summary']['students_attempted'] >= 1)

dash = faculty.call('get', '/analytics/faculty/dashboard/').json()
check('faculty dashboard counts real submissions', dash['totals']['submissions'] >= 5, dash['totals'])
print(f'\n{len(failures)} failure(s)')
sys.exit(1 if failures else 0)
