/**
 * UI smoke test: opens every route of both portals in headless Edge/Chrome and reports
 * JavaScript exceptions, console errors, failed API calls and error screens.
 *
 *   node scripts/ui_smoke.mjs        (frontend on :5173, API on :8000, database seeded)
 *
 * Uses the Chrome DevTools Protocol directly - no extra dependencies (Node 22+).
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.UI_BASE || 'http://localhost:5173';
const PASSWORD = 'JavaArena#2026';
const FACULTY_PAGE = `/portal/${process.env.FACULTY_LOGIN_KEY || 'kletech-staff'}`;   // hidden faculty sign-in address
const PORT = 9333;
const browser = [
  process.env.BROWSER_BIN,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find((p) => p && existsSync(p));
if (!browser) { console.error('No Edge/Chrome found. Set BROWSER_BIN.'); process.exit(2); }

// The temporary browser profile lives inside the project (not the system temp folder) and is removed afterwards.
const tmpRoot = join(import.meta.dirname, '..', '.tmp');
mkdirSync(tmpRoot, { recursive: true });
const profile = mkdtempSync(join(tmpRoot, 'smoke-'));
// Full-screen mode cannot be granted in headless browsers; set SMOKE_HEADED=1 to test it in a visible window.
const proc = spawn(browser, [...(process.env.SMOKE_HEADED ? [] : ['--headless=new']), `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--disable-gpu', '--disable-extensions', '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let target;
for (let i = 0; i < 40 && !target; i++) {
  await sleep(500);
  try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page'); } catch { /* not up yet */ }
}
if (!target) { console.error('Browser did not start.'); proc.kill(); process.exit(2); }

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let seq = 0;
const pending = new Map();
let problems = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result ?? msg); pending.delete(msg.id); return; }
  if (msg.method === 'Page.javascriptDialogOpening') {   // e.g. the "leave examination?" prompt: accept so navigation continues
    ws.send(JSON.stringify({ id: ++seq, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
    return;
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const d = msg.params.exceptionDetails;
    problems.push(`exception: ${d.exception?.description?.split('\n')[0] || d.text}`);
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300);
    if (!/favicon|fonts\.g/.test(text)) problems.push(`console.error: ${text}`);
  } else if (msg.method === 'Network.responseReceived') {
    const { url, status } = msg.params.response;
    if (url.includes('/api/') && status >= 400 && !ignore401(url, status)) problems.push(`HTTP ${status} ${url.replace(BASE, '')}`);
  }
});
let expectAnon = false;
const ignore401 = (url, status) => expectAnon && status === 403 && url.endsWith('/api/auth/me/');
const send = (method, params = {}) => new Promise((resolve) => { const id = ++seq; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression, userGesture = false) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture })).result?.value;
const QUICK = !!process.env.SMOKE_QUICK;      // only sign-in and the examination screen

await send('Runtime.enable');
await send('Network.enable');
await send('Page.enable');

async function open(path, settle = 3500) {
  problems = [];
  await send('Page.navigate', { url: BASE + path });
  await sleep(settle);
  // Wait a little longer while skeletons / spinners are still on screen.
  for (let i = 0; i < 12; i++) {
    if (!(await evaluate(`!!document.querySelector('.skeleton, .animate-spin')`))) break;
    await sleep(700);
  }
  if (process.env.SHOTS) {   // optional: save a screenshot of every page into this folder
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const name = (path.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'home') + '.png';
    if (shot.data) (await import('node:fs')).writeFileSync(join(process.env.SHOTS, name), Buffer.from(shot.data, 'base64'));
  }
  const text = (await evaluate('document.body.innerText')) || '';
  const issues = [...new Set(problems)];
  if (text.trim().length < 40) issues.push('page is (nearly) blank');
  if (/Couldn't load this/.test(text)) issues.push('error state shown');
  if (/Page not found/.test(text)) issues.push('"Page not found" shown');
  if (await evaluate(`!!document.querySelector('.skeleton')`)) issues.push('still showing a loading skeleton');
  return { issues, text };
}

const apiCall = (method, path, body) => evaluate(`(async () => {
  const csrf = () => (document.cookie.match(/csrftoken=([^;]+)/) || [])[1] || '';
  if (!csrf()) await fetch('/api/auth/csrf/');
  const r = await fetch(${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrf() }, ${body ? `body: ${JSON.stringify(JSON.stringify(body))}` : ''} });
  try { return await r.json(); } catch { return null; }
})()`);

let failed = 0;
let total = 0;
function report(label, path, issues) {
  total += 1;
  if (issues.length) failed += 1;
  console.log(`  [${issues.length ? 'FAIL' : 'PASS'}] ${label.padEnd(8)} ${path}`);
  issues.forEach((i) => console.log(`           - ${i}`));
}

async function signIn(email, portal) {
  expectAnon = true;
  await open('/', 2000);
  await apiCall('POST', '/api/auth/logout/');
  const user = await apiCall('POST', '/api/auth/login/', { [portal === 'student' ? 'usn' : 'email']: email, password: PASSWORD, portal, gate: FACULTY_PAGE.split('/').pop() });
  expectAnon = false;
  if (!user?.id) throw new Error(`login failed for ${email}: ${JSON.stringify(user)}`);
}

try {
  console.log(`UI smoke test against ${BASE}`);
  expectAnon = true;
  for (const path of QUICK ? [] : ['/', '/login', '/register', FACULTY_PAGE, '/forgot-password', '/reset-password?token=x', '/faculty/accept-invite']) {
    const { issues } = await open(path, 2500);
    report('public', path, issues.filter((i) => !/HTTP 404 .*invite/.test(i)));
  }

  // ---- Real sign-in through the form (type, click, expect to land on the dashboard) ----
  for (const [page, email, home] of [['/login', '01FE25BCS001', '/student'], [FACULTY_PAGE, 'faculty@javaarena.local', '/faculty']]) {
    await open('/', 1500);
    await apiCall('POST', '/api/auth/logout/');
    await open(page, 2500);
    await evaluate(`(() => {
      const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
      set(document.querySelector('input[name=identifier]'), ${JSON.stringify(email)});
      set(document.querySelector('input[type=password]'), ${JSON.stringify(PASSWORD)});
      document.querySelector('button[type=submit]').click();
    })()`);
    let at = '', text = '';
    for (let i = 0; i < 40; i++) {          // wait until the dashboard has really rendered (slow machines)
      await sleep(1000);
      at = await evaluate('location.pathname');
      text = (await evaluate('document.body.innerText')) || '';
      if (at === home && /Dashboard/.test(text) && text.trim().length >= 200 && !(await evaluate(`!!document.querySelector('.skeleton, .animate-spin')`))) break;
    }
    const issues = [...new Set(problems)];
    if (at !== home) issues.push(`after signing in the app is at ${at}, expected ${home}`);
    if (!/Dashboard/.test(text) || text.trim().length < 200) issues.push('dashboard content did not appear');
    report('sign-in', `${page} form -> ${home}`, issues);
    // Sign out through the app's own menu path as well: session must end and guard must kick in.
  }
  expectAnon = false;

  // ---- Faculty (admin account sees every faculty screen, including Team) ----
  await signIn('admin@javaarena.local', 'faculty');
  const first = async (path, pick = (d) => d[0]?.id) => pick(await apiCall('GET', path));
  const mcqId = await first('/api/questions/faculty/mcq/');
  const codingId = await first('/api/questions/faculty/coding/');
  const examId = await first('/api/exams/faculty/');
  const studentId = await first('/api/auth/students/', (d) => d.results[0]?.id);
  const attemptId = await first(`/api/exams/faculty/${examId}/results/`, (d) => d.attempts[0]?.attempt_id);
  const submissionId = await first('/api/submissions/faculty/');
  const facultyRoutes = [
    '/faculty', '/faculty/students', `/faculty/students/${studentId}`, '/faculty/question-bank',
    '/faculty/question-bank/new', `/faculty/question-bank/${mcqId}`, '/faculty/problems', '/faculty/problems/new', `/faculty/problems/${codingId}`, '/faculty/topic-progress',
    '/faculty/exams', '/faculty/exams/new', `/faculty/exams/${examId}`, `/faculty/exams/${examId}/preview`, '/faculty/results',
    `/faculty/results/exams/${examId}`, attemptId && `/faculty/results/attempts/${attemptId}`, submissionId && `/faculty/submissions/${submissionId}`,
    '/faculty/team', '/faculty/profile', '/faculty/settings',
  ].filter(Boolean);
  for (const path of QUICK ? [] : facultyRoutes) report('faculty', path, (await open(path)).issues);

  // ---- Student ----
  await signIn(process.env.SMOKE_STUDENT || '01FE25BCS002', 'student');
  const exams = await apiCall('GET', '/api/exams/');
  const startable = exams.find((e) => e.can_start && (!process.env.SMOKE_EXAM || e.title.includes(process.env.SMOKE_EXAM)));
  const liveAttempt = startable ? (await apiCall('POST', `/api/exams/${startable.id}/start/`)).attempt_id : null;
  const problemList = await apiCall('GET', '/api/questions/problems/');
  // Open a "Debug the code" challenge when there is one, so that screen is covered too.
  const problemId = (problemList?.results?.find((p) => p.kind === 'debug') ?? problemList?.results?.[0])?.id;
  if (!problemId) console.log('  (problem list response was unexpected:', JSON.stringify(problemList)?.slice(0, 200), ')');
  const studentRoutes = ['/student', '/student/practice', '/student/challenges', `/student/challenges/${problemId}`,
    '/student/exams', '/student/submissions', '/student/results', '/student/profile', '/student/settings'];
  for (const path of QUICK || !problemId ? [] : studentRoutes) report('student', path, (await open(path)).issues);
  if (liveAttempt) {
    const { issues, text } = await open(`/student/exams/attempt/${liveAttempt}`, 4500);
    if (!/full screen/i.test(text)) issues.push('full-screen gate was not shown');
    if (/Question 1 of/.test(text)) issues.push('questions are visible outside full screen');
    // A real (trusted) click on the button enters full screen and reveals the questions.
    const box = await evaluate(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /full screen/i.test(x.innerText)); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    if (box) {
      await send('Page.bringToFront');
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
      for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', buttons: 1, clickCount: 1 });
      await sleep(3500);
      const after = (await evaluate('document.body.innerText')) || '';
      const fs = await evaluate('!!document.fullscreenElement');
      if (!fs) {
        const probe = await evaluate(`document.documentElement.requestFullscreen().then(() => 'granted', (e) => 'refused: ' + e.message)`, true);
        const toastText = await evaluate(`[...document.querySelectorAll('[data-sonner-toast]')].map((t) => t.innerText).join(' | ')`);
        issues.push(`clicking the button did not enter full screen (enabled=${await evaluate('document.fullscreenEnabled')}, direct request: ${probe}, toast: ${toastText})`);
      }
      else if (!/Question 1/.test(after)) issues.push('exam question was not rendered in full screen');
      await evaluate('document.exitFullscreen && document.fullscreenElement && document.exitFullscreen()');
      await sleep(3000);
      const warned = (await evaluate('document.body.innerText')) || '';
      // Leaving full screen is a violation. With the default limit of 1 the attempt is closed as malpractice.
      if (fs && !/Return to full screen|malpractice/i.test(warned)) issues.push('leaving full screen neither hid the questions nor booked malpractice');
    }
    report('student', `/student/exams/attempt/${liveAttempt} (in progress)`, issues);
  }

  // A student who has finished work: result and submission detail pages.
  await signIn('01FE25BCS001', 'student');
  const results = await apiCall('GET', '/api/exams/results/');
  const mine = await apiCall('GET', '/api/submissions/mine/');
  for (const path of [results[0] && `/student/results/${results[0].attempt_id}`, results[0] && `/student/exams/attempt/${results[0].attempt_id}`,
    mine[0] && `/student/submissions/${mine[0].id}`].filter(Boolean)) report('student', path, (await open(path)).issues);

  // Role guard: a student opening a faculty URL must land back in the student portal.
  await open('/faculty/students', 2500);
  const landed = await evaluate('location.pathname');
  report('guard', '/faculty/students as student', landed.startsWith('/student') ? [] : [`was not redirected (at ${landed})`]);

  console.log(`\n${total - failed}/${total} routes clean, ${failed} with issues`);
} catch (e) {
  console.error('Smoke test aborted:', e.message);
  failed += 1;
} finally {
  ws.close();
  proc.kill();
  await sleep(800);
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* browser may still hold files */ }
  process.exit(failed ? 1 : 0);
}
