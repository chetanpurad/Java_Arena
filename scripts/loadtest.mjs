/**
 * Load test: many pretend students take an MCQ examination at the same time on the real website.
 *
 *   node scripts/loadtest.mjs            asks for everything it needs (or double-click scripts\loadtest.bat)
 *   node scripts/loadtest.mjs --clean    only removes what an interrupted test left behind
 *
 * Options: --url  --email  --students 300  --minutes 4. The password is always asked for and never stored.
 * Each pretend student does what the website does for a real one: opens the page, signs in, looks at the
 * examinations, starts, saves answers, and submits. In the end all marks are compared with the expected marks,
 * and the pretend students are removed again.
 */
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf('--' + name); return i < 0 ? undefined : args[i + 1]; };
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const between = (a, b) => a + Math.random() * (b - a);

const lines = [];
const say = (text = '') => { console.log(text); lines.push(text); };

// ---- Questions to the person running it -----------------------------------------------------
function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
    if (hidden && process.stdin.isTTY) {
      const write = rl._writeToOutput.bind(rl);
      rl._writeToOutput = (s) => { if (s.includes(question)) write(question); else if (/[\r\n]/.test(s)) write('\n'); };
    }
    rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); });
  });
}

// ---- One browser ------------------------------------------------------------------------------
const stats = new Map();          // step -> { times: [], failed: n }
let bytes = 0;
const problems = new Map();

class Failure extends Error { constructor(status, text) { super(text); this.status = status; } }

class Browser {
  constructor(base) { this.base = base; this.jar = new Map(); }

  async request(step, method, path, body) {
    const headers = { Accept: 'application/json', Origin: this.base, Referer: this.base + '/',
      Cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ') };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers['X-CSRFToken'] = this.jar.get('csrftoken') ?? '';
    const stat = step && (stats.get(step) ?? stats.set(step, { times: [], failed: 0 }).get(step));
    const from = performance.now();
    let status = 0, text = '', data = null;
    try {
      const res = await fetch(this.base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'manual', signal: AbortSignal.timeout(90_000) });
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(';'); const i = pair.indexOf('=');
        this.jar.set(pair.slice(0, i), pair.slice(i + 1));
      }
      status = res.status;
      text = await res.text();
      bytes += text.length;
      if (res.headers.get('content-type')?.includes('json')) data = JSON.parse(text);
    } catch (e) { text = e.name === 'TimeoutError' ? 'no answer within 90 seconds' : e.cause?.code ?? e.message; status = 0; }
    stat?.times.push(performance.now() - from);
    if (status < 200 || status >= 300) {
      const why = status === 0 ? text : `${status} ${data?.detail ?? (data ? JSON.stringify(data) : 'error page')}`.slice(0, 160);
      if (stat) { stat.failed += 1; const k = `${step}: ${why}`; problems.set(k, (problems.get(k) ?? 0) + 1); }
      const error = new Failure(status, status === 401 ? why : `${why} (${method} ${path})`); error.data = data;
      throw error;
    }
    return data ?? text;
  }

  /** Like the website: when the server is busy or unreachable, wait a little and try again. */
  async retry(step, method, path, body, until) {
    for (let n = 1; ; n++) {
      try { return await this.request(step, method, path, body); } catch (e) {
        if (!(e.status === 0 || e.status >= 500 || e.status === 429) || Date.now() > until) throw e;
        await sleep(Math.min(30_000, 1000 * 2 ** Math.min(n, 4)) * between(0.7, 1.3));
      }
    }
  }
}

// ---- One pretend student ------------------------------------------------------------------------
async function student(usn, plan, assets) {
  const b = new Browser(plan.base);
  const giveUp = plan.end + 180_000;
  await sleep(between(0, plan.arrive));
  const page = await b.retry('Open the page', 'GET', '/', undefined, giveUp);
  if (assets.length === 0) assets.push(...new Set([...page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])));
  await Promise.all(assets.map((a) => b.retry('Open the page', 'GET', a, undefined, giveUp)));
  await b.retry('Open the page', 'GET', '/api/auth/csrf/', undefined, giveUp);
  await b.retry('Sign in', 'POST', '/api/auth/login/', { usn, password: plan.password, portal: 'student' }, giveUp);
  await b.retry('See examinations', 'GET', '/api/exams/', undefined, giveUp);
  plan.count.in += 1;

  await sleep(plan.start - Date.now() + between(0, 10_000));                 // everybody presses Start together
  const { attempt_id: id } = await b.retry('Start the examination', 'POST', `/api/exams/${plan.exam}/start/`, {}, giveUp);
  const state = await b.retry('Load the questions', 'GET', `/api/exams/attempts/${id}/`, undefined, giveUp);
  plan.count.started += 1;

  let expected = 0;
  await sleep(between(0, 15_000));
  for (const q of state.questions) {
    if (Date.now() > plan.end) break;
    const right = plan.answers[q.id];
    const choice = Math.random() < 0.7 ? right : q.mcq.options.find((o) => o.id !== right).id;
    const from = Date.now();
    await b.retry('Save an answer', 'PUT', `/api/exams/attempts/${id}/answers/${q.id}/`, { selected_options: [choice], marked_for_review: false }, giveUp);
    if (choice === right) expected += 1;
    plan.count.answers += 1;
    await sleep(between(10_000, 30_000) - (Date.now() - from));             // about one answer every 20 seconds
  }
  await sleep(plan.end - Date.now() + between(0, 15_000));                   // and everybody submits together
  await b.retry('Submit', 'POST', `/api/exams/attempts/${id}/submit/`, undefined, giveUp);
  plan.count.submitted += 1;
  return expected;
}

// ---- The whole test -----------------------------------------------------------------------------
const at = (times, share) => { const t = [...times].sort((a, b) => a - b); return (t[Math.min(t.length - 1, Math.floor(t.length * share))] ?? 0) / 1000; };
const sec = (n) => `${n < 10 ? n.toFixed(1) : Math.round(n)} s`;

async function main() {
  console.log('\nJavaArena load test\n-------------------');
  const typed = option('url') ?? await ask('Website link (for example https://javaarena.onrender.com): ');
  const base = new URL(/^https?:/.test(typed) ? typed : 'https://' + typed).origin;
  const email = option('email') ?? await ask('Administrator email: ');
  const gate = process.env.LOADTEST_GATE ?? await ask('Secret word of the faculty address (/portal/...): ', { hidden: true });
  const password = process.env.LOADTEST_PASSWORD ?? await ask('Administrator password (not shown while typing): ', { hidden: true });
  const count = args.includes('--clean') ? 0 : Number(option('students') ?? (await ask('How many students? [300]: ') || 300));
  const minutes = Number(option('minutes') ?? 4);
  if (!args.includes('--clean') && !(Number.isInteger(count) && count >= 1 && count <= 500 && minutes > 0 && minutes <= 30)) throw new Error('Choose 1 to 500 students and at most 30 minutes.');

  console.log('\nContacting the website (a sleeping free website needs about a minute)...');
  const admin = new Browser(base);
  await admin.retry(null, 'GET', '/api/health/', undefined, Date.now() + 150_000);
  const soon = () => Date.now() + 60_000;
  await admin.retry(null, 'GET', '/api/auth/csrf/', undefined, soon());
  await admin.retry(null, 'POST', '/api/auth/login/', { email, password, gate, portal: 'faculty' }, soon());

  const clean = async () => {
    for (let n = 1; ; n++) {
      try { const r = await admin.request(null, 'DELETE', '/api/auth/loadtest/'); return say(`Pretend students removed: ${r.removed}`); }
      catch (e) { if (n === 5) return say(`COULD NOT REMOVE the pretend students (${e.message}). Run again with --clean.`); await sleep(5000 * n); }
    }
  };
  if (args.includes('--clean')) return clean();

  let setup;                                                                 // trying again is safe: the server starts afresh each time
  try { setup = await admin.retry(null, 'POST', '/api/auth/loadtest/', { students: count }, soon()); } catch (e) {
    if (!e.data?.can_confirm) throw e;
    console.log('\n' + e.data.detail + '\nThe website can be slow for real students during the test.');
    if (!/^y/i.test(await ask('Continue? (y/n): '))) return;
    setup = await admin.retry(null, 'POST', '/api/auth/loadtest/', { students: count, confirm: true }, soon());
  }
  try { await run(base, admin, setup, count, minutes, clean); } finally { await clean(); }
  const file = fileURLToPath(new URL('../loadtest-result.txt', import.meta.url));
  writeFileSync(file, lines.join('\r\n') + '\r\n');
  console.log(`Saved in ${file}`);
}

async function run(base, admin, setup, count, minutes, clean) {
  let stopping = false;
  process.on('SIGINT', async () => { if (stopping) return; stopping = true; console.log('\nStopping. Removing the pretend students...'); await clean(); process.exit(1); });

  const arrive = Math.max(5, count * 0.3) * 1000;                            // 300 students arrive within 90 seconds
  const now = Date.now(), start = now + arrive + 20_000;
  const plan = { base, arrive, start, end: start + 10_000 + minutes * 60_000, exam: setup.exam, answers: setup.answers, password: setup.password,
    count: { in: 0, started: 0, answers: 0, submitted: 0 } };
  say(`\n${new Date().toLocaleString()}  ${base}`);
  say(`${count} pretend students, about ${Math.ceil((plan.end - now) / 60_000) + 1} minutes. Press Ctrl+C to stop.\n`);

  let lag = 0, last = performance.now();                                     // is this computer itself keeping up?
  const watch = setInterval(() => { const t = performance.now(); lag = Math.max(lag, t - last - 250); last = t; }, 250);
  const show = setInterval(() => console.log(`  signed in ${plan.count.in}  started ${plan.count.started}  answers saved ${plan.count.answers}  submitted ${plan.count.submitted}`), 15_000);
  const assets = [], lost = [];
  const expected = new Map();
  await Promise.all(setup.students.map((usn) => student(usn, plan, assets).then((n) => expected.set(usn, n), (e) => lost.push(`${usn}: ${e.message}`))));
  clearInterval(show); clearInterval(watch);

  // Marks: every submitted student must have exactly the marks of the answers that were saved.
  let marks = {}, wrong = [], wait = Date.now();
  do {
    await sleep(2000);
    marks = await admin.retry(null, 'GET', '/api/auth/loadtest/', undefined, Date.now() + 120_000);
    wrong = [...expected].filter(([usn, n]) => !marks[usn]?.evaluated || Number(marks[usn].score) !== n);
  } while (wrong.length && Date.now() - wait < 180_000);
  const marking = (Date.now() - wait) / 1000;

  say('\nRESULT                     times     normal   slowest 5%    worst   failed');
  for (const [step, s] of stats) say(`${step.padEnd(24)}${String(s.times.length).padStart(8)}${sec(at(s.times, 0.5)).padStart(11)}${sec(at(s.times, 0.95)).padStart(13)}${sec(at(s.times, 1)).padStart(9)}${String(s.failed).padStart(9)}`);
  say(`\nFinished the examination: ${plan.count.submitted} of ${count}`);
  say(`Answers saved: ${plan.count.answers}. Marks correct: ${expected.size - wrong.length} of ${expected.size}, all ready after ${sec(marking)}.`);
  say(`Data received: ${(bytes / 1e6).toFixed(0)} MB before compression.`);
  for (const [why, n] of [...problems].sort((a, b) => b[1] - a[1]).slice(0, 8)) say(`  ${n} x ${why}`);
  for (const l of lost.slice(0, 5)) say(`  did not finish: ${l}`);
  if (wrong.length) say(`  wrong or missing marks: ${wrong.slice(0, 5).map(([u, n]) => `${u} expected ${n}, got ${marks[u]?.score ?? 'nothing'}`).join('; ')}`);
  if (lag > 1500) say(`\nThis computer was busy itself (stopped for ${sec(lag / 1000)}), so the real times are better than shown. Close other programs and try again.`);

  const p = (step) => at(stats.get(step)?.times ?? [0], 0.95);
  const failed = [...stats.values()].reduce((n, s) => n + s.failed, 0), total = [...stats.values()].reduce((n, s) => n + s.times.length, 0);
  const safe = plan.count.submitted === count && wrong.length === 0;
  const fast = p('Save an answer') <= 2 && p('Sign in') <= 5 && p('Start the examination') <= 5 && p('Load the questions') <= 5 && p('Submit') <= 5;
  say(!safe ? `\nVERDICT: NOT READY for ${count} students. Some could not finish, or their marks were not right.`
    : fast && failed <= total * 0.005 ? `\nVERDICT: GOOD. ${count} students can take an MCQ examination together.`
      : `\nVERDICT: WORKS, BUT SLOW for ${count} students. Nothing was lost, but students have to wait. Use a larger plan or smaller batches.`);
  say();
}

main().then(() => process.exit(0), (e) => {
  console.log(`\nStopped: ${e.status === 404 ? 'this website does not have the load test yet. Deploy the latest version first.' : e.message}`);
  process.exit(1);
});
