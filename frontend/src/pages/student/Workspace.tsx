/** Coding workspace: problem on the left, Java editor on the right, run / submit output below. */
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlignLeft, ArrowLeft, ChevronDown, ChevronUp, Play, RotateCcw, Send } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, formatMemory, timeAgo } from '@/lib/utils';
import { Alert, Button, Checkbox, ConfirmDialog, EmptyState, ErrorState, IconButton, Segmented, Select, Skeleton, Spinner, Tabs, Textarea } from '@/components/ui';
import ResultPanel, { VerdictBadge, type ExecResult } from '@/components/ResultPanel';
import Celebration from '@/components/Celebration';
import { ChallengeIntro } from '@/components/motion';
import { useRunQueue } from '@/lib/runQueue';
import { prepareJava, runJava } from '@/lib/java';
import type { CodeEditorHandle } from '@/components/CodeEditor';
import ProblemDescription, { IOBlock, visibleCases, type ProblemDetail } from './ProblemDescription';

const CodeEditor = lazy(() => import('@/components/CodeEditor'));

interface SubmissionBrief {
  id: number; status: string; passed_count: number; total_count: number;
  execution_time_ms: number; memory_kb: number; submitted_at: string;
}

export function execErrorText(e: unknown) {
  // 503 = the runner is busy (queue full) or down; the server's message says which.
  if (e instanceof ApiError && e.status === 503) return e.message || 'The Java execution service is unavailable right now. Your code was not run. Please try again shortly.';
  if (e instanceof ApiError && e.status === 429) return 'You are running code too frequently. Wait a few seconds and try again.';
  return errorMessage(e);
}

function History({ problemId, onLoad }: { problemId: number; onLoad: (code: string) => void }) {
  const list = useQuery({ queryKey: ['my-submissions', problemId], queryFn: () => api.get<SubmissionBrief[]>('/api/submissions/mine/', { question: problemId }) });
  const [loading, setLoading] = useState<number | null>(null);
  if (list.isLoading) return <div className="space-y-2"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => list.refetch()} />;
  if (!list.data?.length) return <EmptyState icon={Send} title="No submissions yet" description="Submit your solution to have it judged against all test cases." />;
  const load = async (id: number) => {
    setLoading(id);
    try {
      const s = await api.get<{ code: string }>(`/api/submissions/${id}/`);
      onLoad(s.code);
    } catch (e) { toast.error(errorMessage(e)); } finally { setLoading(null); }
  };
  return (
    <ul className="space-y-2">
      {list.data.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2.5 text-[0.8125rem]">
          <VerdictBadge status={s.status} />
          <span className="tabular text-dim">{s.passed_count}/{s.total_count} passed</span>
          <span className="tabular text-faint">{s.execution_time_ms} ms - {formatMemory(s.memory_kb)}</span>
          <span className="ml-auto text-faint">{timeAgo(s.submitted_at)}</span>
          <span className="flex w-full gap-3 sm:w-auto">
            <button type="button" className="font-medium text-accent-text hover:underline" onClick={() => load(s.id)} disabled={loading === s.id}>
              {loading === s.id ? 'Loading...' : 'Load code'}
            </button>
            <Link className="font-medium text-accent-text hover:underline" to={`/student/submissions/${s.id}`}>Details</Link>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function Workspace() {
  const { id } = useParams();
  const problemId = Number(id);
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const draftKey = `javaarena:draft:${user?.id}:${problemId}`;

  const problem = useQuery({ queryKey: ['problem', problemId], queryFn: () => api.get<ProblemDetail>(`/api/questions/problems/${problemId}/`) });

  const [code, setCode] = useState<string | null>(null);
  const [fontSize, setFontSize] = useState(() => Number(localStorage.getItem('javaarena:font2')) || 16);
  const [leftTab, setLeftTab] = useState<'description' | 'submissions'>('description');
  const [bottomTab, setBottomTab] = useState<'cases' | 'custom' | 'result'>('cases');
  const [bottomOpen, setBottomOpen] = useState(true);
  const [mobileView, setMobileView] = useState<'problem' | 'code'>('problem');
  const [useCustom, setUseCustom] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [result, setResult] = useState<ExecResult | null>(null);
  const [wasSubmit, setWasSubmit] = useState(false);
  const [execError, setExecError] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [pendingLoad, setPendingLoad] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState<number | null>(null);
  // A card for the challenge flies in before the editor opens (Enter starts at once).
  const [intro, setIntro] = useState(true);
  useEffect(() => setIntro(true), [problemId]);
  const queue = useRunQueue();
  const [split, setSplit] = useState(32);      // the editor gets about two thirds of the width
  const editorRef = useRef<CodeEditorHandle>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Restore the saved draft, or start from the starter code.
  useEffect(() => {
    if (!problem.data) return;
    setCode(localStorage.getItem(draftKey) ?? problem.data.starter_code);
    setResult(null);
    setExecError('');
  }, [problem.data, draftKey]);

  useEffect(() => { if (problem.data?.problem_type === 'program') prepareJava(); }, [problem.data?.problem_type]);

  // Auto-save the draft locally.
  useEffect(() => {
    if (code === null) return;
    const t = setTimeout(() => { try { localStorage.setItem(draftKey, code); } catch { /* storage full */ } }, 400);
    return () => clearTimeout(t);
  }, [code, draftKey]);

  useEffect(() => { localStorage.setItem('javaarena:font2', String(fontSize)); }, [fontSize]);

  const finish = (data: ExecResult, submitted: boolean) => {
    setResult(data);
    setWasSubmit(submitted);
    setExecError('');
    setBottomTab('result');
    setBottomOpen(true);
  };
  const fail = (e: unknown) => { setExecError(execErrorText(e)); setResult(null); setBottomTab('result'); setBottomOpen(true); };

  const run = useMutation({
    mutationFn: () => {
      const server = () => api.post<ExecResult>('/api/submissions/run/', { question: problemId, code, ticket: queue.begin(), ...(useCustom ? { custom_input: customInput } : {}) });
      const p = problem.data;
      if (!p || !code || p.problem_type === 'function') return server();      // the hidden part of these programs stays on the server
      return runJava({ code, timeLimitSeconds: p.time_limit_seconds, ...(useCustom ? { stdin: customInput } : { cases: visibleCases(p) }) }, server);
    },
    onSuccess: (d) => finish(d, false), onError: fail, onSettled: () => queue.end(),
  });
  const submit = useMutation({
    mutationFn: () => api.post<ExecResult>('/api/submissions/submit/', { question: problemId, code, ticket: queue.begin() }),
    onSettled: () => queue.end(),
    onSuccess: (d) => {
      finish(d, true);
      if (d.status === 'Accepted') setCelebrate(d.total_count ?? 0);      // congratulations + confetti
      else toast.error(`${d.status} - ${d.passed_count ?? 0}/${d.total_count ?? 0} test cases passed`);
      for (const key of ['problem', 'problems', 'my-submissions', 'student-dashboard', 'syllabus', 'topic']) qc.invalidateQueries({ queryKey: [key] });
    },
    onError: fail,
  });
  const busy = run.isPending || submit.isPending;
  const runNow = useCallback(() => { if (!busy && code?.trim()) run.mutate(); }, [busy, code, run]);

  // Draggable divider between problem and editor.
  const startDrag = (e: React.PointerEvent) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => {
      const box = containerRef.current?.getBoundingClientRect();
      if (box) setSplit(Math.min(60, Math.max(20, ((ev.clientX - box.left) / box.width) * 100)));
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  if (problem.isLoading) {
    return <div className="grid h-full gap-px lg:grid-cols-2"><div className="space-y-4 p-6"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-40" /><Skeleton className="h-24" /></div><div className="skeleton h-full min-h-[20rem] rounded-none" /></div>;
  }
  if (problem.isError || !problem.data) {
    return <ErrorState error={problem.error} onRetry={() => problem.refetch()} className="h-full" />;
  }
  const p = problem.data;
  const cases = visibleCases(p);
  const hunt = p.kind === 'debug';

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
      {intro && <ChallengeIntro key={problemId} number={p.id} title={p.title} hunt={hunt} bugs={p.bug_count}
        meta={[p.difficulty, p.topic?.title, `${cases.length + p.hidden_test_case_count} test cases`].filter((m): m is string => !!m)}
        onDone={() => { setIntro(false); editorRef.current?.focus?.(); }} />}
      <div className="flex shrink-0 items-center gap-2 border-b bg-surface px-3 py-2">
        <Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => navigate('/student/challenges')}>Challenges</Button>
        <span className="hidden truncate text-sm font-medium sm:block">{p.title}</span>
        <Segmented className="ml-2 lg:hidden" value={mobileView} onChange={setMobileView} options={[{ value: 'problem', label: 'Problem' }, { value: 'code', label: 'Code' }]} />
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" icon={Play} onClick={runNow} loading={run.isPending} disabled={busy} title="Run against sample test cases (Ctrl+Enter)">Run Code</Button>
          <Button size="sm" variant="accent" icon={Send} onClick={() => submit.mutate()} loading={submit.isPending} disabled={busy || !code?.trim()}
            title="Judge against all test cases, including hidden ones">Submit</Button>
        </div>
      </div>

      <div ref={containerRef} className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* LEFT: problem */}
        <section className={cn('min-h-0 flex-col bg-surface lg:flex lg:flex-none lg:[flex-basis:var(--split)]', mobileView === 'problem' ? 'flex flex-1' : 'hidden')}
          style={{ '--split': `${split}%` } as React.CSSProperties}>
          <Tabs className="shrink-0 px-3" value={leftTab} onChange={setLeftTab} tabs={[{ value: 'description', label: 'Description' }, { value: 'submissions', label: 'Submissions' }]} />
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {leftTab === 'description' ? <ProblemDescription problem={p} /> : <History problemId={problemId} onLoad={setPendingLoad} />}
          </div>
        </section>

        <div onPointerDown={startDrag} role="separator" aria-orientation="vertical" aria-label="Resize panels"
          className="hidden w-1 shrink-0 cursor-col-resize bg-border transition-colors hover:bg-accent lg:block" />

        {/* RIGHT: editor + output */}
        <section className={cn('min-h-0 min-w-0 flex-1 flex-col lg:flex', mobileView === 'code' ? 'flex' : 'hidden')}>
          <div className="flex shrink-0 items-center gap-1 border-b border-zinc-800 bg-editor px-3 py-1.5 text-zinc-300">
            <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs">Java 21</span>
            <span className="ml-2 hidden text-xs text-zinc-500 sm:block">{hunt ? 'Main.java - this program has bugs. Find them and fix them.' : p.problem_type === 'function' ? 'Complete the method below' : 'Main.java - read from standard input'}</span>
            <div className="ml-auto flex items-center gap-1">
              <Select aria-label="Editor font size" value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))}
                className="h-7 w-[4.5rem] border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-200 shadow-none">
                {[14, 16, 18, 20, 22].map((s) => <option key={s} value={s}>{s}px</option>)}
              </Select>
              <IconButton icon={AlignLeft} label="Format code" className="text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100" onClick={() => editorRef.current?.format()} />
              <IconButton icon={RotateCcw} label={hunt ? 'Start again from the broken program' : 'Reset to starter code'} className="text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100" onClick={() => setConfirmReset(true)} />
            </div>
          </div>
          <div className="min-h-[14rem] flex-1 bg-editor">
            <Suspense fallback={<div className="grid h-full place-items-center"><Spinner className="h-5 w-5" /></div>}>
              {code !== null && <CodeEditor ref={editorRef} value={code} onChange={setCode} onRun={runNow} fontSize={fontSize} blockPaste />}
            </Suspense>
          </div>

          <div className={cn('flex shrink-0 flex-col border-t bg-surface', bottomOpen ? 'h-[34%] min-h-[11rem]' : 'h-10')}>
            <div className="flex shrink-0 items-center pr-2">
              <Tabs className="flex-1 border-b-0 px-3" value={bottomTab} onChange={(t) => { setBottomTab(t); setBottomOpen(true); }}
                tabs={[{ value: 'cases', label: 'Test cases', count: cases.length }, { value: 'custom', label: 'Custom input' }, { value: 'result', label: 'Result' }]} />
              <IconButton icon={bottomOpen ? ChevronDown : ChevronUp} label={bottomOpen ? 'Collapse panel' : 'Expand panel'} onClick={() => setBottomOpen((o) => !o)} />
            </div>
            {bottomOpen && (
              <div className="min-h-0 flex-1 overflow-y-auto border-t">
                {bottomTab === 'cases' && (
                  cases.length ? (
                    <div className="space-y-4 p-4">
                      <p className="text-xs text-dim">Run Code checks your program against these visible cases. Submit also runs the hidden ones.</p>
                      {cases.map((c, i) => (
                        <div key={i} className="grid gap-3 sm:grid-cols-2"><IOBlock label={`Case ${i + 1} input`} text={c.input} /><IOBlock label="Expected output" text={c.expected} /></div>
                      ))}
                    </div>
                  ) : <EmptyState title="No visible test cases" description="Use custom input to try your program, then submit." className="py-8" />
                )}
                {bottomTab === 'custom' && (
                  <div className="space-y-3 p-4">
                    <Checkbox label="Run with my own input instead of the sample test cases" checked={useCustom} onChange={(e) => setUseCustom(e.target.checked)} />
                    <Textarea mono rows={5} value={customInput} onChange={(e) => setCustomInput(e.target.value)} disabled={!useCustom}
                      placeholder="Type the input your program should read from standard input..." aria-label="Custom input" />
                    <p className="text-xs text-faint">With custom input the raw output is shown without comparing it to an expected answer.</p>
                  </div>
                )}
                {bottomTab === 'result' && (
                  execError ? <div className="p-4"><Alert tone="danger" title="Could not run your code">{execError}</Alert></div>
                    : <ResultPanel result={result} running={busy} submitted={wasSubmit}
                        runningLabel={queue.label(submit.isPending ? 'Judging against all test cases...' : 'Compiling and running...')}
                        idleHint={hunt ? 'Run Code first and look at what the program prints: the wrong output is your first clue.' : 'Run Code to test against the sample cases, or Submit to be judged on all test cases.'} />
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      <Celebration open={celebrate !== null} onClose={() => setCelebrate(null)}
        title={hunt ? 'All bugs squashed!' : undefined}
        message={hunt
          ? <>You repaired <strong className="text-fg">{p.title}</strong>. It now passes all {celebrate} test cases, including the hidden ones.</>
          : <>Your solution to <strong className="text-fg">{p.title}</strong> passed all {celebrate} test cases, including the hidden ones.</>}
        actionLabel="Keep going"
        secondary={<Button size="lg" onClick={() => navigate('/student/challenges')}>More challenges</Button>} />
      <ConfirmDialog open={confirmReset} onClose={() => setConfirmReset(false)} danger title={hunt ? 'Start again?' : 'Reset your code?'}
        description={hunt ? 'Your changes will be thrown away and the original broken program will be put back.' : 'Your current code for this problem will be replaced with the starter code.'} confirmLabel="Reset code"
        onConfirm={() => { setCode(p.starter_code); setConfirmReset(false); toast.success('Code reset to the starter template'); }} />
      <ConfirmDialog open={pendingLoad !== null} onClose={() => setPendingLoad(null)} title="Load this submission?"
        description="The code in the editor will be replaced with the code from this submission." confirmLabel="Load code"
        onConfirm={() => { setCode(pendingLoad); setPendingLoad(null); setMobileView('code'); }} />
    </div>
  );
}
