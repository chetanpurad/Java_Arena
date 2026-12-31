import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Code2, Minus, Play, Plus, RotateCcw, WandSparkles } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { Alert, Button, ConfirmDialog, IconButton, Spinner, Tabs, Textarea } from '@/components/ui';
import ResultPanel, { type ExecResult } from '@/components/ResultPanel';
import { useRunQueue } from '@/lib/runQueue';
import { prepareJava, runJava } from '@/lib/java';
import type { CodeEditorHandle } from '@/components/CodeEditor';

const CodeEditor = lazy(() => import('@/components/CodeEditor'));

const TEMPLATE = `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        System.out.println("Hello, Java!");
    }
}
`;

function load(key: string, fallback: string) {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function save(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* storage full or blocked - the draft just isn't persisted */ }
}

export default function Practice() {
  const { user } = useAuth();
  const base = `javaarena:playground:${user?.id ?? 'anon'}`;
  const [code, setCode] = useState(() => load(`${base}:code`, TEMPLATE));
  const [stdin, setStdin] = useState(() => load(`${base}:stdin`, ''));
  const [fontSize, setFontSize] = useState(() => Number(load('javaarena:editor-font', '14')) || 14);
  const [tab, setTab] = useState<'input' | 'output'>('input');
  const [result, setResult] = useState<ExecResult | null>(null);
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState<{ tone: 'warning' | 'danger'; title: string; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const editor = useRef<CodeEditorHandle>(null);
  const latest = useRef({ code, stdin, running });
  latest.current = { code, stdin, running };

  // Persist the scratchpad (debounced) so it survives reloads.
  useEffect(() => {
    const t = setTimeout(() => { save(`${base}:code`, code); save(`${base}:stdin`, stdin); }, 400);
    return () => clearTimeout(t);
  }, [code, stdin, base]);
  useEffect(() => save('javaarena:editor-font', String(fontSize)), [fontSize]);

  useEffect(() => { prepareJava(); }, []);

  const queue = useRunQueue();
  const run = async () => {
    const now = latest.current;
    if (now.running) return;
    if (!now.code.trim()) { toast.error('Write some code first.'); return; }
    setRunning(true);
    setProblem(null);
    setTab('output');
    try {
      setResult(await runJava({ code: now.code, stdin: now.stdin },
        () => api.post<ExecResult>('/api/submissions/playground/', { code: now.code, stdin: now.stdin, ticket: queue.begin() })));
    } catch (e) {
      setResult(null);
      if (e instanceof ApiError && e.status === 503) {
        setProblem({ tone: 'warning', title: 'Could not run right now', text: `${e.message} Your code is saved in this browser.` });
      } else if (e instanceof ApiError && e.status === 429) {
        setProblem({ tone: 'warning', title: 'Slow down a little', text: 'You are running code too frequently. Wait a few seconds and run again.' });
      } else {
        setProblem({ tone: 'danger', title: 'Could not run your code', text: errorMessage(e) });
      }
    } finally {
      queue.end();
      setRunning(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b bg-surface px-4 py-2.5">
        <div className="min-w-0">
          <h1 className="text-sm font-semibold">Java Practice Playground</h1>
          <p className="truncate text-xs text-dim">Write any Java program, give it input and run it in an isolated sandbox. Nothing here is graded.</p>
        </div>
        <Link to="/student/challenges" className="flex items-center gap-1.5 rounded-md border bg-subtle px-3 py-1.5 text-xs font-medium text-dim transition-colors hover:text-fg">
          <Code2 className="h-3.5 w-3.5" />Ready for graded problems? Open Coding Challenges<ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section className="flex min-h-[20rem] min-w-0 flex-1 flex-col border-b lg:border-b-0 lg:border-r" aria-label="Editor">
          <div className="flex shrink-0 items-center gap-1 border-b bg-surface px-3 py-1.5">
            <span className="mr-auto flex items-center gap-2 font-mono text-xs text-dim"><span className="grad h-2 w-2 rounded-full" />Main.java</span>
            <IconButton icon={Minus} label="Decrease font size" disabled={fontSize <= 11} onClick={() => setFontSize((f) => Math.max(11, f - 1))} />
            <span className="tabular w-6 text-center text-xs text-dim" aria-label="Font size">{fontSize}</span>
            <IconButton icon={Plus} label="Increase font size" disabled={fontSize >= 22} onClick={() => setFontSize((f) => Math.min(22, f + 1))} />
            <span className="mx-1 h-5 w-px bg-border" />
            <Button size="sm" variant="ghost" icon={WandSparkles} onClick={() => editor.current?.format()}>Format</Button>
            <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => setConfirmReset(true)}>Reset</Button>
            <Button size="sm" variant="accent" icon={Play} loading={running} onClick={run} title="Ctrl + Enter">Run</Button>
          </div>
          <div className="min-h-0 flex-1">
            <Suspense fallback={<div className="grid h-full place-items-center bg-editor"><Spinner className="h-5 w-5" /></div>}>
              <CodeEditor ref={editor} value={code} onChange={setCode} onRun={run} fontSize={fontSize} blockPaste />
            </Suspense>
          </div>
          <div className="shrink-0 border-t bg-surface px-3 py-1 text-2xs text-faint">Java 21 - Press Ctrl + Enter to run - Your code is saved in this browser</div>
        </section>

        <section className="flex h-[22rem] shrink-0 flex-col bg-surface lg:h-auto lg:w-[26rem] xl:w-[30rem]" aria-label="Input and output">
          <Tabs value={tab} onChange={setTab} className="shrink-0 px-3"
            tabs={[{ value: 'input', label: 'Input (stdin)' }, { value: 'output', label: 'Output' }]} />
          <div className={cn('min-h-0 flex-1 overflow-y-auto', tab === 'input' && 'flex flex-col p-4')}>
            {tab === 'input' ? (
              <>
                <label htmlFor="playground-stdin" className="mb-1.5 text-[0.8125rem] font-medium">Standard input</label>
                <Textarea id="playground-stdin" mono value={stdin} onChange={(e) => setStdin(e.target.value)} spellCheck={false}
                  placeholder="Anything typed here is passed to your program on System.in" className="min-h-[10rem] flex-1 resize-none" />
                <p className="mt-2 text-xs text-faint">Read it with Scanner or BufferedReader. Leave empty if your program takes no input.</p>
              </>
            ) : problem ? (
              <div className="p-4"><Alert tone={problem.tone} title={problem.title}>{problem.text}</Alert></div>
            ) : (
              <ResultPanel result={result} running={running} runningLabel={queue.label('Compiling and running...')} idleHint="Run your program to see its output here." />
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog open={confirmReset} onClose={() => setConfirmReset(false)} danger title="Reset the playground?"
        description="Your current code is replaced with the starter template. This cannot be undone." confirmLabel="Reset code"
        onConfirm={() => { setCode(TEMPLATE); setResult(null); setProblem(null); setConfirmReset(false); toast.success('Playground reset'); }} />
    </div>
  );
}
