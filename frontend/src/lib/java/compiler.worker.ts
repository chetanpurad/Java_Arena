/** Compiles Java inside the browser: javac + TeaVM, both running as WebAssembly. One of these lives as long as the page. */
import { load } from './vendor/teavm-runtime.js';
import compilerUrl from './vendor/compiler.wasm?url';
import sdkUrl from './vendor/compile-classlib-teavm.bin?url';
import runtimeUrl from './vendor/runtime-classlib-teavm.bin?url';
import classes from './runtime/classes.json';
import arena0 from './runtime/Arena0.java?raw';
import arena1 from './runtime/Arena1.java?raw';
import { adapt, plain } from './source';
import type { CompileReply, CompileRequest, Diagnostic } from './types';

const WARM_UP = 'import java.util.*;\npublic class Main { public static void main(String[] a) { Scanner s = new Scanner(System.in); System.out.printf("%d%n", s.nextInt()); } }';
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
const bytes = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return new Int8Array(await r.arrayBuffer());
};
const ours: [string, Int8Array][] = Object.entries(classes as Record<string, string>)
  .map(([name, b64]) => [name, Int8Array.from(atob(b64), (c) => c.charCodeAt(0))]);

let compiler: any;
let diagnostics: Diagnostic[] = [];

async function compile(code: string, mainClass: string): Promise<Omit<CompileReply, 'id'>> {
  diagnostics = [];
  compiler.clearSourceFiles();
  compiler.clearOutputFiles();
  for (const [name, data] of ours) compiler.addOutputClassFile(name, data);
  compiler.addSourceFile('Arena0.java', arena0.replace('MainClass0', mainClass));
  compiler.addSourceFile('Arena1.java', arena1);
  compiler.addSourceFile(`${mainClass}.java`, adapt(code));
  if (!compiler.compile()) return { ok: false, diagnostics };
  const done = await compiler.generateWebAssembly({ outputName: 'app', mainClass: 'Arena0' });
  return done ? { ok: true, diagnostics, wasm: compiler.getWebAssemblyOutputFile('app.wasm') } : { ok: false, diagnostics };
}

const ready = (async () => {
  const [module, sdk, runtime] = await Promise.all([bytes(compilerUrl).then((b) => load(b)), bytes(sdkUrl), bytes(runtimeUrl)]);
  compiler = module.exports.createCompiler();
  compiler.setSdk(sdk);
  compiler.setTeaVMClasslib(runtime);
  compiler.onDiagnostic((d: any) => diagnostics.push({
    type: d.type, severity: d.severity, line: d.lineNumber, column: d.type === 'javac' ? d.columnNumber : -1, message: plain(d.message || ''),
  }));
  for (const [name, data] of ours) compiler.addClassFile(name, data);
  // The first program is the slow one, so the student does not have to wait for it.
  if (!(await compile(WARM_UP, 'Main')).ok) throw new Error('The browser compiler does not work here.');
})();
ready.then(() => post({ ready: true }), (e) => post({ ready: false, error: String(e) }));

self.onmessage = async ({ data }: MessageEvent<CompileRequest>) => {
  try {
    await ready;
    post({ id: data.id, ...(await compile(data.code, data.mainClass)) });
  } catch (e) {
    post({ id: data.id, ok: false, crashed: true, diagnostics, error: String(e) });
  }
};
