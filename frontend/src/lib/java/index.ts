/**
 * "Run Code" on the student's own computer. Sixty students pressing Run then need no Java on the server.
 *
 * The browser is tried first. The server runs the program instead when the browser cannot (old browser, a library it
 * does not have), and checks it again when the browser's answer may not be exactly what real Java says - above all for
 * programs that crash, because only the server gives the full message with its line number. If the server is then busy
 * or unreachable, the browser's answer is shown.
 *
 * Submitting is not affected: marks always come from real Java on the server, never from the student's computer.
 */
import { ApiError } from '@/lib/api';
import compilerUrl from './vendor/compiler.wasm?url';
import sdkUrl from './vendor/compile-classlib-teavm.bin?url';
import runtimeUrl from './vendor/runtime-classlib-teavm.bin?url';
import type { CaseResult, ExecResult } from '@/components/ResultPanel';
import { examine, type Examined } from './source';
import type { CompileReply, Diagnostic, ProgramReply } from './types';

const LOAD_PATIENCE = 20_000;        // how long a Run waits for the compiler before the server is used
const COMPILE_PATIENCE = 30_000;
const START_PATIENCE = 15_000;
const STORED_OUTPUT = 8000;          // as on the server
const MAX_SOURCE = 64 * 1024;

type Engine = { worker: Worker; ready: Promise<boolean>; waiting: Map<number, (r: CompileReply | null) => void> };
let engine: Engine | null = null;
let failures = 0;                    // after a few, this browser is left alone until the page is reloaded
let loadError = '';
let sequence = 0;
let last: { code: string; reply: CompileReply } | null = null;

const timeout = <T,>(promise: Promise<T>, ms: number, otherwise: T) =>
  new Promise<T>((resolve) => { const t = setTimeout(() => resolve(otherwise), ms); promise.then((v) => { clearTimeout(t); resolve(v); }); });

const enoughMemory = () => ((navigator as { deviceMemory?: number }).deviceMemory ?? 2) >= 2;
const supported = () => typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined' && enoughMemory();

function discard(e: Engine) {
  failures++;
  e.worker.terminate();
  e.waiting.forEach((done) => done(null));
  if (engine === e) engine = null;
}

/** Only fetches the compiler's files into the browser's cache, so that an examination started later opens faster. */
export function downloadJava() {
  if (!supported() || engine) return;
  for (const url of [compilerUrl, sdkUrl, runtimeUrl]) fetch(url, { priority: 'low' } as RequestInit).then((r) => r.arrayBuffer()).catch(() => undefined);
}

/** Downloads and starts the compiler in the background. Safe to call often. */
export function prepareJava(): Engine | null {
  if (engine) return engine;
  if (failures >= 3 || !supported()) return null;
  let worker: Worker;
  try { worker = new Worker(new URL('./compiler.worker.ts', import.meta.url), { type: 'module' }); } catch { failures = 3; return null; }
  const waiting: Engine['waiting'] = new Map();
  let settle: (ok: boolean) => void;
  const created: Engine = { worker, waiting, ready: new Promise((r) => { settle = r; }) };
  worker.onmessage = ({ data }: MessageEvent<CompileReply | { ready: boolean; error?: string }>) => {
    if ('ready' in data) {
      if (!data.ready) { loadError = data.error ?? ''; console.warn('Java in the browser is off:', loadError); discard(created); }
      settle(data.ready);
      return;
    }
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  // An error without a message means that the worker's file could not be downloaded.
  worker.onerror = (e) => { loadError = e.message || 'network'; discard(created); settle(false); };
  engine = created;
  return created;
}

async function compile(code: string, mainClass: string): Promise<CompileReply | null> {
  if (last?.code === code) return last.reply;
  const e = prepareJava();
  if (!e || !(await timeout(e.ready, LOAD_PATIENCE, false))) return null;
  const id = ++sequence;
  const reply = await timeout(new Promise<CompileReply | null>((resolve) => { e.waiting.set(id, resolve); e.worker.postMessage({ id, code, mainClass }); }), COMPILE_PATIENCE, null);
  if (!reply || reply.crashed) { if (engine === e) discard(e); return null; }
  failures = 0;
  last = { code, reply };
  return reply;
}

function execute(wasm: Int8Array<ArrayBuffer>, stdin: string, limit: number): Promise<ProgramReply | null> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./program.worker.ts', import.meta.url), { type: 'module' });
    const done = (r: ProgramReply | null) => { clearTimeout(timer); worker.terminate(); resolve(r); };
    let timer = setTimeout(() => done(null), START_PATIENCE);
    worker.onmessage = ({ data }: MessageEvent<ProgramReply | { started: true }>) => {
      if (!('started' in data)) { done(data); return; }
      clearTimeout(timer);
      timer = setTimeout(() => done({ stdout: '', stderr: '', exit: 1, truncated: false, ms: limit, timedOut: true }), limit);
    };
    worker.onerror = () => done(null);
    worker.postMessage({ wasm, stdin });
  });
}

/** javac's own layout: message, source line, caret, details. */
function compilerOutput(code: string, file: string, errors: Diagnostic[]) {
  const lines = code.split('\n');
  const text = errors.map((d) => {
    const [first, ...details] = d.message.split('\n');
    const source = lines[d.line - 1];
    return [`${file}.java:${d.line}: error: ${first}`, ...(source === undefined ? [] : [source.trimEnd(), `${' '.repeat(Math.max(0, d.column - 1))}^`]), ...details].join('\n');
  });
  return `${text.join('\n')}\n${errors.length} error${errors.length === 1 ? '' : 's'}`;
}

/** An unknown name that starts with a capital, or anything about a java.* class, could be a gap in the browser's library. */
const libraryRelated = (d: Diagnostic) => d.type !== 'javac'
  || /class file for|cannot access|package java|(?:class|interface|package|enum) java[.x]|of type [A-Z]|symbol:\s+(?:class|variable) [A-Z]/.test(d.message);

const normalize = (text: string) => {
  const lines = text.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/[ \t]+$/, ''));
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
};
const verdict = (r: ProgramReply) => (r.timedOut ? 'Time Limit Exceeded' : r.exit !== 0 || r.truncated ? 'Runtime Error' : null);
const errorText = (r: ProgramReply) => (r.truncated ? `${r.stderr}\nOutput limit exceeded.`.trim() : r.stderr);
/** Crashes are explained better by the server; endless loops and endless output are not worth its time. */
const crashed = (r: ProgramReply, about: Examined) => !r.timedOut && !r.truncated && (r.exit !== 0 || (r.stderr !== '' && !about.writesErrors));

export interface RunRequest {
  code: string;
  /** Sample cases to check, or ... */
  cases?: { input: string; expected: string }[];
  /** ... one free input whose output is just shown. */
  stdin?: string;
  timeLimitSeconds?: number;
}

/** null = the browser could not run it. `sure` = no need to ask the server. */
export async function runHere(request: RunRequest): Promise<{ result: ExecResult; sure: boolean } | null> {
  const { code, cases, stdin = '' } = request;
  const about = code.length <= MAX_SOURCE ? examine(code) : null;
  if (!about || (cases && !cases.length)) return null;
  const built = await compile(code, about.mainClass);
  if (!built) return null;
  const mode = cases ? 'samples' as const : 'custom' as const;
  if (!built.ok) {
    const errors = built.diagnostics.filter((d) => d.severity === 'error');
    if (!errors.length || errors.some(libraryRelated)) return null;
    return { sure: true, result: { status: 'Compilation Error', mode, compile_output: compilerOutput(code, about.mainClass, errors), local: true } };
  }

  const limit = (request.timeLimitSeconds ?? 5) * 1000;
  if (!cases) {
    const r = await execute(built.wasm!, stdin, limit);
    if (!r) return null;
    return {
      sure: !about.mayDiffer && !crashed(r, about),
      result: { status: verdict(r) ?? 'Finished', mode, compile_output: '', stdout: r.stdout, stderr: errorText(r), exit_code: r.exit, execution_time_ms: r.ms, memory_kb: 0, local: true },
    };
  }

  const rows: CaseResult[] = [];
  let sure = true;
  let late = false;
  for (const [i, c] of cases.entries()) {
    const r = await execute(built.wasm!, c.input, late ? Math.min(limit, 1500) : limit);
    if (!r) return null;
    late ||= !!r.timedOut;
    const v = verdict(r) ?? (normalize(r.stdout) === normalize(c.expected) ? 'Accepted' : 'Wrong Answer');
    if (crashed(r, about) || (about.mayDiffer && v !== 'Accepted')) sure = false;
    rows.push({ index: i + 1, verdict: v, is_hidden: false, time_ms: r.ms, memory_kb: 0, input: c.input, expected: c.expected, stdout: r.stdout.slice(0, STORED_OUTPUT), stderr: errorText(r).slice(0, STORED_OUTPUT) });
  }
  return {
    sure,
    result: {
      status: rows.find((r) => r.verdict !== 'Accepted')?.verdict ?? 'Accepted', mode, compile_output: '', cases: rows, local: true,
      passed_count: rows.filter((r) => r.verdict === 'Accepted').length, total_count: rows.length,
      execution_time_ms: Math.max(...rows.map((r) => r.time_ms)), memory_kb: 0,
    },
  };
}

/** Runs in the browser when possible, otherwise (or to be sure) through `server`. */
export async function runJava(request: RunRequest, server: () => Promise<ExecResult>): Promise<ExecResult> {
  const here = await runHere(request).catch(() => null);
  if (!here) return server();
  if (here.sure) return here.result;
  try {
    return await server();
  } catch (e) {
    const unavailable = !(e instanceof ApiError) || e.status === 0 || e.status === 429 || e.status >= 500;
    if (unavailable) return here.result;
    throw e;
  }
}

export type BrowserResult = 'ready' | 'browser' | 'memory' | 'network' | 'slow';

/** Really compiles and runs a program here, so "ready" means that Run Code works in this browser. */
export async function checkBrowser(): Promise<BrowserResult> {
  if (!enoughMemory()) return 'memory';
  if (!supported()) return 'browser';
  failures = 0;                      // the student may have fixed the cause since the last try
  loadError = '';
  const e = prepareJava();
  if (!e) return 'browser';
  const loaded = await timeout<boolean | null>(e.ready, 90_000, null);
  if (loaded === null) return 'slow';
  if (!loaded) return !navigator.onLine || /fetch|network|: \d{3}$/i.test(loadError) ? 'network' : 'browser';
  // The number changes every time, so an earlier check is never simply repeated from memory.
  const n = Date.now() % 100_000;
  const r = await runHere({
    code: 'import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    Scanner sc = new Scanner(System.in);\n'
      + `    List<Integer> list = new ArrayList<>(List.of(sc.nextInt(), ${n}));\n    System.out.printf("%d %.2f%n", list.get(0) + list.get(1), 0.125);\n  }\n}\n`,
    cases: [{ input: '7', expected: `${n + 7} 0.13` }],
  });
  if (!r || r.result.status === 'Time Limit Exceeded') return 'slow';
  return r.result.status === 'Accepted' ? 'ready' : 'browser';
}
