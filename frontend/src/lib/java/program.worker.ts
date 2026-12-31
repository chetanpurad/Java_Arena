/** Runs one compiled program once, with one input, and is then thrown away. An endless loop is stopped by ending this worker. */
import { load } from './vendor/teavm-runtime.js';
import type { ProgramReply } from './types';

const OUTPUT_LIMIT = 64 * 1024;      // the same limits as the server
const ERROR_LIMIT = 8 * 1024;
const FAILED = '@@EXIT1';

// The program is over when main() has returned and no other thread is left waiting (TeaVM runs Java threads on timers).
let timers = 0;
let mainReturned = false;
let finish: () => void;
const finished = new Promise<void>((r) => { finish = r; });
const settle = () => queueMicrotask(() => { if (mainReturned && timers === 0) finish(); });
const scope = self as any;
const realSet = scope.setTimeout.bind(scope);
const realClear = scope.clearTimeout.bind(scope);
const live = new Set<number>();
scope.setTimeout = (f: (...a: unknown[]) => void, ms?: number, ...args: unknown[]) => {
  timers++;
  const id: number = realSet(() => { live.delete(id); try { f(...args); } finally { timers--; settle(); } }, ms);
  live.add(id);
  return id;
};
scope.clearTimeout = (id: number) => { if (live.delete(id)) { timers--; settle(); } realClear(id); };

let out = '';
let err = '';
let truncated = false;
let began = 0;
let sent = false;
const reply = (exit: number) => {
  if (sent) return;
  sent = true;
  const clean = (t: string) => t.replaceAll('arena.utl.', 'java.util.');
  const failed = err.includes(FAILED);
  const message: ProgramReply = {
    stdout: clean(out), exit: exit || (failed ? 1 : 0), truncated, ms: Math.max(1, Math.round(performance.now() - began)),
    stderr: clean(err).replace(/@@EXIT1\n?/g, '').replace(/^\tat java\.lang\.Throwable\$FakeClass.*\n?/gm, ''),
  };
  scope.postMessage(message);
};
const failure = (e: any) => {
  const code = /terminated with exit code (-?\d+)/.exec(e?.message ?? '');      // System.exit(n)
  if (code) return reply(Number(code[1]));
  if (!truncated) err += e instanceof RangeError && /stack/i.test(e.message) ? 'Exception in thread "main" java.lang.StackOverflowError\n' : `${e?.message ?? e}\n`;
  reply(1);
};
// Errors of Java threads other than main arrive here, because they run from timers.
scope.addEventListener('error', (e: ErrorEvent) => { e.preventDefault(); failure(e.error ?? e); });
scope.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => { e.preventDefault(); failure(e.reason); });

scope.onmessage = async ({ data }: MessageEvent<{ wasm: Int8Array<ArrayBuffer>; stdin: string }>) => {
  try {
    const app = await load(data.wasm, {
      installImports(imports) {
        imports.teavmConsole = {
          putcharStdout(c: number) {
            if (out.length < OUTPUT_LIMIT) { out += String.fromCharCode(c); return; }
            truncated = true;
            reply(1);
          },
          putcharStderr(c: number) { if (err.length < ERROR_LIMIT) err += String.fromCharCode(c); },
        };
      },
    });
    began = performance.now();
    scope.postMessage({ started: true });
    app.exports.main([data.stdin]);
    mainReturned = true;
    settle();
    await finished;
    reply(0);
  } catch (e) { failure(e); }
};
