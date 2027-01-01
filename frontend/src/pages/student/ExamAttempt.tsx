/**
 * Distraction-free examination screen.
 *  - The countdown is derived from the server (deadline_at - server_now) and re-synced on every save.
 *    The server independently rejects answers after the deadline; the browser timer is only a display.
 *  - Proctoring: the attempt runs in full-screen mode. Leaving full screen, switching tab or window,
 *    copy / paste, the right-click menu and developer shortcuts are blocked where possible and reported
 *    to the server, which keeps the malpractice log and closes the attempt when the limit is reached.
 *  - Answers autosave. Unsynced answers are mirrored to localStorage and retried, so a network
 *    drop or page refresh does not lose work.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlignLeft, ArrowLeft, ArrowRight, CheckCircle2, Cloud, CloudOff, Flag, LayoutGrid, Loader2, Maximize, Play, Send, ShieldAlert,
  Lock, Timer, WifiOff, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { cn, formatClock, formatDate, num } from '@/lib/utils';
import { Alert, Badge, Button, Card, Checkbox, ConfirmDialog, ErrorState, IconButton, Spinner, Tabs, Textarea } from '@/components/ui';
import { Logo } from '@/components/AppShell';
import { CodeBlockView, Prose } from '@/components/RichText';
import ResultPanel, { type ExecResult } from '@/components/ResultPanel';
import Celebration from '@/components/Celebration';
import { AlarmFlash, MonitorChip, MonitorIntro, ShieldSpin } from '@/components/motion';
import { useRunQueue } from '@/lib/runQueue';
import { prepareJava, runJava } from '@/lib/java';
import type { CodeEditorHandle } from '@/components/CodeEditor';
import ProblemDescription, { visibleCases, type ProblemDetail } from './ProblemDescription';
import { execErrorText } from './Workspace';

const CodeEditor = lazy(() => import('@/components/CodeEditor'));

interface Answer { selected_options: number[]; code: string; marked_for_review: boolean }
interface Question {
  id: number; marks: string; type: 'mcq' | 'coding'; answer: Answer;
  mcq?: { id: number; statement: string; code_snippet: string; allow_multiple: boolean; options: { id: number; text: string }[] };
  coding?: ProblemDetail;
}
interface Result {
  attempt_id: number; status: string; released?: boolean; score: string | null; total_marks: string; passed: boolean | null; evaluated: boolean; submitted_at: string; malpractice?: boolean;
  exam: { id: number; title: string; passing_marks: string; allow_review: boolean };
}
interface AttemptState {
  status: string; result?: Result; attempt_id?: number; server_now?: string; deadline_at?: string; violations?: number;
  exam?: { id: number; title: string; instructions: string; negative_marks: string; total_marks: string;
    require_fullscreen: boolean; max_violations: number };
  questions?: Question[];
}

/** Seconds to come back after leaving full screen (Esc) before malpractice is booked. */
const RETURN_SECONDS = 5;

type ViolationKind = 'fullscreen_exit' | 'fullscreen_timeout' | 'tab_switch' | 'window_blur' | 'copy_paste' | 'context_menu' | 'shortcut' | 'multiple_tabs';
const fullscreenSupported = () => typeof document !== 'undefined' && !!document.documentElement.requestFullscreen && document.fullscreenEnabled !== false;
const exitFullscreen = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined); };

const isAnswered = (q: Question, a: Answer) => (q.type === 'mcq' ? a.selected_options.length > 0 : a.code.trim() !== '' && a.code !== q.coding?.starter_code);

function Finished({ attemptId, initial }: { attemptId: string; initial: Result }) {
  const poll = useQuery({
    queryKey: ['attempt-result', attemptId], initialData: initial,
    queryFn: async () => (await api.get<AttemptState>(`/api/exams/attempts/${attemptId}/`)).result ?? initial,
    refetchInterval: (q) => (q.state.data?.evaluated || q.state.data?.malpractice || q.state.data?.released === false ? false : 1500),
  });
  const r = poll.data;
  const awaited = r.released === false && !r.malpractice;
  useEffect(() => { exitFullscreen(); }, []);
  return (
    <div className="grid min-h-screen place-items-center bg-bg p-4">
      <Card className="w-full max-w-md animate-scale-in p-8 text-center">
        {r.malpractice
          ? <span className="coin-in mx-auto inline-block rounded-full bg-danger px-4 py-1.5 text-sm font-extrabold uppercase tracking-widest text-[#2a0606]">Malpractice</span>
          : <span className="coin-in grad mx-auto grid h-14 w-14 place-items-center rounded-full text-accent-fg shadow-pop"><CheckCircle2 className="h-6 w-6" /></span>}
        <h1 className="mt-4 text-lg font-semibold">Examination submitted</h1>
        <p className="mt-1 text-sm text-dim">{r.exam.title}</p>
        {r.malpractice ? (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-left text-xs text-danger">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>This attempt was booked for <strong>malpractice</strong> because you left the examination screen. It has been given zero marks and reported to your faculty.</span>
          </div>
        ) : r.status === 'auto_submitted' && <p className="mt-2 text-xs text-faint">Time ran out, so your saved answers were submitted automatically.</p>}
        <div className="mt-6 rounded-lg border bg-subtle/60 p-5">
          {awaited ? (
            <div className="flex flex-col items-center gap-2 text-sm text-dim">
              <Lock className="h-5 w-5 text-accent-text" />
              <span className="font-semibold text-fg">Your answers are safely submitted</span>
              <span>Marks and result will be shown here once your faculty releases them.</span>
            </div>
          ) : r.evaluated || r.malpractice ? (<>
            <div className="tabular text-3xl font-semibold">{num(r.score ?? '0')}<span className="text-lg font-normal text-faint"> / {num(r.total_marks)}</span></div>
            <div className="mt-2">{r.malpractice ? <Badge tone="danger" dot>Malpractice - zero marks</Badge>
              : <Badge tone={r.passed ? 'success' : 'danger'} dot>{r.passed ? 'Passed' : 'Not passed'}</Badge>}</div>
            <p className="mt-2 text-xs text-faint">Passing marks: {num(r.exam.passing_marks)}</p>
          </>) : (
            <div className="flex flex-col items-center gap-2 text-sm text-dim"><Spinner className="h-5 w-5" />Evaluating your coding answers against the test cases...</div>
          )}
        </div>
        <p className="mt-3 text-xs text-faint">Submitted {formatDate(r.submitted_at)}</p>
        <div className="mt-6 flex justify-center gap-2">
          <Link to="/student/exams"><Button>Back to examinations</Button></Link>
          <Link to={`/student/results/${attemptId}`}><Button variant="primary">View result</Button></Link>
        </div>
      </Card>
    </div>
  );
}

export default function ExamAttempt() {
  const { attemptId = '' } = useParams();
  const qc = useQueryClient();
  const storageKey = `javaarena:exam:${attemptId}`;

  const attempt = useQuery({
    queryKey: ['attempt', attemptId], queryFn: () => api.get<AttemptState>(`/api/exams/attempts/${attemptId}/`),
    staleTime: Infinity, gcTime: 0, refetchOnReconnect: false,
  });

  const [answers, setAnswers] = useState<Record<number, Answer>>({});
  const answersRef = useRef<Record<number, Answer>>({});
  const [current, setCurrent] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'offline'>('saved');
  const [finished, setFinished] = useState<Result | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [results, setResults] = useState<Record<number, ExecResult | null>>({});
  const [runError, setRunError] = useState<Record<number, string>>({});
  const [running, setRunning] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [useCustom, setUseCustom] = useState(false);
  const [codeTab, setCodeTab] = useState<'output' | 'input'>('output');
  const [isFullscreen, setIsFullscreen] = useState(() => !!document.fullscreenElement);
  const [violations, setViolations] = useState(0);
  const [duplicateTab, setDuplicateTab] = useState(false);
  const [celebrate, setCelebrate] = useState<number | null>(null);
  const [watchIntro, setWatchIntro] = useState<'waiting' | 'playing' | 'done'>('waiting');      // "Monitoring is on" screen
  const [alarm, setAlarm] = useState(0);      // red flash each time a violation is recorded
  const [returnIn, setReturnIn] = useState<number | null>(null);      // countdown after leaving full screen; 0 = too late
  const leftAt = useRef<number | null>(null);
  const tooLate = useRef(false);
  const leftKey = `${storageKey}:left`;      // remembered, so closing or refreshing the page does not stop the countdown
  const queue = useRunQueue();
  const armed = useRef(false);            // proctoring starts once the student has entered the examination
  const lastMinor = useRef<Record<string, number>>({});

  const clock = useRef({ remainingMs: 0, at: 0 });
  const versions = useRef(new Map<number, number>());
  const dirty = useRef(new Set<number>());
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const failures = useRef(0);
  const inflight = useRef(0);
  const closed = useRef(false);
  const lastEvent = useRef(0);
  const editorRef = useRef<CodeEditorHandle>(null);

  const questions = attempt.data?.questions ?? [];
  // Start the Java compiler while the student reads the first question.
  const needsJava = questions.some((x) => x.coding?.problem_type === 'program');
  useEffect(() => { if (needsJava) prepareJava(); }, [needsJava]);
  const byId = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);

  const syncClock = (serverNow?: string, deadline?: string) => {
    if (!serverNow || !deadline) return;
    clock.current = { remainingMs: new Date(deadline).getTime() - new Date(serverNow).getTime(), at: performance.now() };
  };
  const persistLocal = () => {
    const pending: Record<number, Answer> = {};
    dirty.current.forEach((id) => { pending[id] = answersRef.current[id]; });
    try {
      if (dirty.current.size) localStorage.setItem(storageKey, JSON.stringify(pending));
      else localStorage.removeItem(storageKey);
    } catch { /* storage unavailable */ }
  };
  const refreshSaveState = () => setSaveState(failures.current > 0 ? 'offline' : inflight.current > 0 || dirty.current.size > 0 ? 'saving' : 'saved');

  const finalize = useCallback(async () => {
    if (closed.current) return;
    closed.current = true;
    setSubmitting(true);
    try {
      const res = await api.post<{ status: string; result: Result }>(`/api/exams/attempts/${attemptId}/submit/`);
      localStorage.removeItem(storageKey);
      exitFullscreen();
      setFinished(res.result);
      for (const key of ['student-exams', 'student-results', 'student-dashboard']) qc.invalidateQueries({ queryKey: [key] });
    } catch (e) {
      closed.current = false;
      toast.error(`Could not submit: ${errorMessage(e)}. Check your connection and try again.`);
    } finally {
      setSubmitting(false);
    }
  }, [attemptId, qc, storageKey]);

  const save = useCallback(async (id: number): Promise<void> => {
    const q = byId.get(id);
    if (!q || closed.current) return;
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    const version = versions.current.get(id) ?? 0;
    const a = answersRef.current[id];
    inflight.current += 1;
    refreshSaveState();
    try {
      const res = await api.put<{ server_now: string; deadline_at: string }>(`/api/exams/attempts/${attemptId}/answers/${id}/`,
        q.type === 'mcq' ? { selected_options: a.selected_options, marked_for_review: a.marked_for_review } : { code: a.code, marked_for_review: a.marked_for_review });
      syncClock(res.server_now, res.deadline_at);
      failures.current = 0;
      if ((versions.current.get(id) ?? 0) === version) dirty.current.delete(id);
      persistLocal();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {           // the server says time is up
        dirty.current.clear();
        persistLocal();
        toast.info('Time is up. Submitting your examination.');
        finalize();
      } else if (e instanceof ApiError && (e.status === 0 || e.status >= 500 || e.status === 429)) {
        failures.current += 1;                                    // keep it queued and retry with backoff
        const delay = Math.min(30_000, 2000 * 2 ** Math.min(failures.current, 4));
        timers.current.set(id, setTimeout(() => save(id), delay));
      } else {
        dirty.current.delete(id);
        persistLocal();
        toast.error(errorMessage(e));
      }
    } finally {
      inflight.current -= 1;
      refreshSaveState();
    }
  }, [attemptId, byId, finalize]); // eslint-disable-line react-hooks/exhaustive-deps

  const flush = useCallback(() => Promise.all([...dirty.current].map((id) => save(id))), [save]);

  const update = (id: number, patch: Partial<Answer>, delay: number) => {
    if (closed.current) return;
    const next = { ...answersRef.current[id], ...patch };
    answersRef.current = { ...answersRef.current, [id]: next };
    setAnswers(answersRef.current);
    versions.current.set(id, (versions.current.get(id) ?? 0) + 1);
    dirty.current.add(id);
    persistLocal();
    refreshSaveState();
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => save(id), delay));
  };

  // Initialise from the server, then merge any answers that never reached it (offline / refresh).
  useEffect(() => {
    const data = attempt.data;
    if (!data) return;
    if (data.status !== 'in_progress') {
      if (data.result) setFinished(data.result);
      localStorage.removeItem(storageKey);
      return;
    }
    syncClock(data.server_now, data.deadline_at);
    setViolations(data.violations ?? 0);
    const initial: Record<number, Answer> = {};
    for (const q of data.questions ?? []) {
      initial[q.id] = { ...q.answer, code: q.type === 'coding' && !q.answer.code ? q.coding!.starter_code : q.answer.code };
    }
    let unsynced: Record<string, Answer> = {};
    try { unsynced = JSON.parse(localStorage.getItem(storageKey) || '{}'); } catch { /* ignore corrupt cache */ }
    const restored: number[] = [];
    for (const [key, value] of Object.entries(unsynced)) {
      const id = Number(key);
      if (initial[id] && value) { initial[id] = { ...initial[id], ...value }; restored.push(id); }
    }
    answersRef.current = initial;
    setAnswers(initial);
    restored.forEach((id) => { dirty.current.add(id); versions.current.set(id, 1); });
    if (restored.length) { toast.info('Restored answers that had not been saved yet.'); setTimeout(() => restored.forEach((id) => save(id)), 300); }
  }, [attempt.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // Countdown tick (monotonic clock, immune to changes of the computer's time).
  useEffect(() => {
    if (attempt.data?.status !== 'in_progress' || finished) return;
    const tick = () => {
      const left = (clock.current.remainingMs - (performance.now() - clock.current.at)) / 1000;
      setRemaining(left);
      if (left <= 0 && !closed.current) {
        toast.info('Time is up. Submitting your examination.');
        flush().finally(finalize);
      }
    };
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [attempt.data?.status, finished, flush, finalize]);

  // ---- Proctoring -------------------------------------------------------------------------
  const needFullscreen = !!attempt.data?.exam?.require_fullscreen && fullscreenSupported();
  const limit = attempt.data?.exam?.max_violations ?? 0;

  const closeForMalpractice = useCallback(async () => {
    closed.current = true;
    localStorage.removeItem(storageKey);
    localStorage.removeItem(leftKey);
    toast.error('Malpractice booked. The examination has been closed with zero marks.');
    const state = await api.get<AttemptState>(`/api/exams/attempts/${attemptId}/`);
    if (state.result) setFinished(state.result);
  }, [attemptId, storageKey, leftKey]);

  const report = useCallback(async (kind: ViolationKind) => {
    if (closed.current || !armed.current) return;
    const minor = kind === 'copy_paste' || kind === 'context_menu' || kind === 'shortcut';
    const now = Date.now();
    if (now - (lastMinor.current[kind] ?? 0) < (minor ? 4000 : 1500)) return;      // de-duplicate bursts
    lastMinor.current[kind] = now;
    try {
      const res = await api.post<{ violations: number; limit: number; terminated: boolean }>(`/api/exams/attempts/${attemptId}/event/`, { type: kind });
      setViolations(res.violations);
      if (kind === 'fullscreen_exit') return;      // only noted for faculty: the countdown decides
      setAlarm((n) => n + 1);
      if (res.terminated) await closeForMalpractice();
      else if (minor) {
        toast.warning(kind === 'copy_paste' ? 'Copy and paste are disabled during the examination.' : 'That action is disabled during the examination.');
      } else {
        toast.warning(res.limit
          ? `Warning ${res.violations} of ${res.limit}: leaving the examination screen is recorded. At ${res.limit} the examination is closed and reported.`
          : 'You left the examination screen. This has been recorded and is visible to your faculty.');
      }
    } catch { /* offline: the next violation will be reported when the connection returns */ }
  }, [attemptId, closeForMalpractice]);

  /** The student did not come back in time. Repeated until the server has answered. */
  const returnedTooLate = useCallback(async () => {
    if (tooLate.current || closed.current) return;
    tooLate.current = true;
    setReturnIn(0);
    while (!closed.current) {
      try {
        const res = await api.post<{ violations: number; terminated: boolean }>(`/api/exams/attempts/${attemptId}/event/`, { type: 'fullscreen_timeout' });
        setViolations(res.violations);
        if (res.terminated) { await closeForMalpractice(); return; }
        break;      // this examination only records violations
      } catch (e) {
        if (closed.current) { attempt.refetch(); return; }
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) break;
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
    localStorage.removeItem(leftKey);
    leftAt.current = null;
    tooLate.current = false;
    setReturnIn(null);
  }, [attemptId, closeForMalpractice, leftKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const counting = returnIn !== null && returnIn > 0;
  useEffect(() => {
    if (!counting) return;
    const t = setInterval(() => {
      if (leftAt.current === null || closed.current) return;
      const seconds = RETURN_SECONDS - (performance.now() - leftAt.current) / 1000;
      if (seconds <= 0) returnedTooLate();
      else setReturnIn(Math.ceil(seconds));
    }, 100);
    return () => clearInterval(t);
  }, [counting, returnedTooLate]);
  // The page was closed or refreshed during the countdown.
  useEffect(() => {
    if (attempt.data?.status === 'in_progress' && localStorage.getItem(leftKey) && leftAt.current === null) returnedTooLate();
  }, [attempt.data?.status, leftKey, returnedTooLate]);

  const enterFullscreen = useCallback(async () => {
    try {
      await document.documentElement.requestFullscreen();
      armed.current = true;
    } catch {
      toast.error('Your browser blocked full-screen mode. Allow it for this site and try again.');
    }
  }, []);

  useEffect(() => {
    if (attempt.data?.status !== 'in_progress' || finished) return;
    if (!needFullscreen) armed.current = true;
    const onFullscreen = () => {
      const on = !!document.fullscreenElement;
      setIsFullscreen(on);
      if (on) {
        armed.current = true;
        if (tooLate.current) return;
        leftAt.current = null;
        localStorage.removeItem(leftKey);
        setReturnIn(null);
      } else if (armed.current && !closed.current && !tooLate.current) {
        leftAt.current = performance.now();
        localStorage.setItem(leftKey, '1');
        setConfirm(false);
        setCelebrate(null);
        setReturnIn(RETURN_SECONDS);
        report('fullscreen_exit');
      }
    };
    const onVisibility = () => document.hidden && report('tab_switch');
    const onBlur = () => report('window_blur');
    const onClipboard = (e: Event) => { e.preventDefault(); e.stopPropagation(); report('copy_paste'); };
    const onContext = (e: Event) => { e.preventDefault(); report('context_menu'); };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const ctrl = e.ctrlKey || e.metaKey;
      const blocked = k === 'f12' || k === 'printscreen' || (ctrl && e.shiftKey && ['i', 'j', 'c', 'k'].includes(k)) || (ctrl && ['u', 'p', 's'].includes(k));
      if (blocked) { e.preventDefault(); e.stopPropagation(); report('shortcut'); }
    };
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    const onOnline = () => { failures.current = 0; flush(); };
    const onOffline = () => { failures.current = Math.max(1, failures.current); refreshSaveState(); };

    // The same attempt opened in a second tab: block the newcomer and log it.
    let channel: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      channel = new BroadcastChannel(`javaarena-exam-${attemptId}`);
      channel.onmessage = (ev) => {
        if (ev.data === 'hello') { channel?.postMessage('present'); report('multiple_tabs'); }
        if (ev.data === 'present') setDuplicateTab(true);
      };
      channel.postMessage('hello');
    }

    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    for (const type of ['copy', 'cut', 'paste']) document.addEventListener(type, onClipboard, true);
    document.addEventListener('contextmenu', onContext, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      channel?.close();
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      for (const type of ['copy', 'cut', 'paste']) document.removeEventListener(type, onClipboard, true);
      document.removeEventListener('contextmenu', onContext, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [attempt.data?.status, finished, attemptId, flush, needFullscreen, report]); // eslint-disable-line react-hooks/exhaustive-deps

  // The first time the questions are on screen, show that monitoring has started.
  const onScreen = attempt.data?.status === 'in_progress' && !finished && (!needFullscreen || isFullscreen);
  useEffect(() => { if (onScreen) setWatchIntro((w) => (w === 'waiting' ? 'playing' : w)); }, [onScreen]);

  if (attempt.isLoading) return <div className="grid h-screen place-items-center"><Spinner className="h-6 w-6" /></div>;
  if (attempt.isError || !attempt.data) {
    return <div className="grid h-screen place-items-center"><div><ErrorState error={attempt.error} onRetry={() => attempt.refetch()} />
      <div className="text-center"><Link to="/student/exams" className="text-sm font-medium text-accent-text hover:underline">Back to examinations</Link></div></div></div>;
  }
  if (finished) return <Finished attemptId={attemptId} initial={finished} />;
  if (attempt.data.status !== 'in_progress' || !questions.length || !Object.keys(answers).length) {
    return <div className="grid h-screen place-items-center"><Spinner className="h-6 w-6" /></div>;
  }

  const exam = attempt.data.exam!;
  if (duplicateTab) {
    return (
      <div className="grid h-screen place-items-center bg-bg p-4">
        <Card className="max-w-md p-8 text-center">
          <ShieldAlert className="mx-auto h-8 w-8 text-danger" />
          <h1 className="mt-4 text-lg font-semibold">Examination already open</h1>
          <p className="mt-2 text-sm text-dim">This examination is open in another tab or window. Close this tab and continue there. Opening it twice has been recorded.</p>
        </Card>
      </div>
    );
  }
  const q = questions[Math.min(current, questions.length - 1)];
  const a = answers[q.id];
  const answeredCount = questions.filter((x) => isAnswered(x, answers[x.id])).length;
  const reviewCount = questions.filter((x) => answers[x.id].marked_for_review).length;
  const left = remaining ?? 0;
  const gated = (needFullscreen && !isFullscreen) || returnIn === 0;
  // Coding questions get the whole width: the question list moves behind the grid button.
  const wide = q.type === 'coding';

  const goTo = (i: number) => {
    if (dirty.current.has(q.id)) save(q.id);      // save immediately when leaving a question
    setCurrent(Math.max(0, Math.min(questions.length - 1, i)));
    setNavOpen(false);
    setCodeTab('output');
  };

  const toggleOption = (optionId: number) => {
    const multi = q.mcq!.allow_multiple;
    const has = a.selected_options.includes(optionId);
    const next = multi ? (has ? a.selected_options.filter((o) => o !== optionId) : [...a.selected_options, optionId]) : has ? [] : [optionId];
    update(q.id, { selected_options: next }, 0);
  };

  const runCode = async () => {
    if (running || !a.code.trim()) return;
    setRunning(true);
    setCodeTab('output');
    setRunError((e) => ({ ...e, [q.id]: '' }));
    try {
      const server = () => api.post<ExecResult>(`/api/exams/attempts/${attemptId}/run/`,
        { exam_question: q.id, code: a.code, ticket: queue.begin(), ...(useCustom ? { custom_input: customInput } : {}) });
      const p = q.coding!;
      const res = p.problem_type === 'function' ? await server()
        : await runJava({ code: a.code, timeLimitSeconds: p.time_limit_seconds, ...(useCustom ? { stdin: customInput } : { cases: visibleCases(p) }) }, server);
      setResults((r) => ({ ...r, [q.id]: res }));
      if (!useCustom && res.status === 'Accepted') setCelebrate(res.total_count ?? 0);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) { toast.info('Time is up. Submitting your examination.'); finalize(); }
      else setRunError((er) => ({ ...er, [q.id]: execErrorText(e) }));
    } finally {
      queue.end();
      setRunning(false);
    }
  };

  const submitNow = async () => {
    setSubmitting(true);
    await flush();
    if (dirty.current.size > 0) {
      setSubmitting(false);
      setConfirm(false);
      toast.error('Some answers could not be saved because you are offline. They are kept on this device - reconnect and submit again.');
      return;
    }
    setConfirm(false);
    await finalize();
  };

  const navigator_ = (
    <div className="flex h-full flex-col">
      <div className="shrink-0 border-b p-4">
        <h2 className="text-sm font-semibold">Questions</h2>
        <p className="tabular mt-1 text-xs text-dim">{answeredCount} of {questions.length} answered{reviewCount ? ` - ${reviewCount} marked for review` : ''}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid grid-cols-5 gap-2">
          {questions.map((x, i) => {
            const ans = answers[x.id];
            const done = isAnswered(x, ans);
            return (
              <button key={x.id} type="button" onClick={() => goTo(i)} aria-label={`Question ${i + 1}${done ? ', answered' : ', not answered'}${ans.marked_for_review ? ', marked for review' : ''}`}
                aria-current={i === current ? 'true' : undefined}
                className={cn('tabular relative grid h-9 place-items-center rounded-md border text-[0.8125rem] font-medium transition-colors',
                  done ? 'pop border-success/40 bg-success-soft text-success' : 'border-strong bg-surface text-dim hover:bg-subtle',
                  i === current && 'border-accent ring-2 ring-accent ring-offset-1 ring-offset-surface')}>
                {i + 1}
                {ans.marked_for_review && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-surface bg-warning" />}
              </button>
            );
          })}
        </div>
      </div>
      <ul className="shrink-0 space-y-1.5 border-t p-4 text-xs text-dim">
        <li className="flex items-center gap-2"><span className="h-3 w-3 rounded border border-success/40 bg-success-soft" />Answered</li>
        <li className="flex items-center gap-2"><span className="h-3 w-3 rounded border border-strong bg-surface" />Not answered</li>
        <li className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-warning" />Marked for review</li>
      </ul>
    </div>
  );

  return (
    <div className="flex h-screen flex-col">
      {watchIntro === 'playing' && !gated && <MonitorIntro onDone={() => setWatchIntro('done')} />}
      {alarm > 0 && <AlarmFlash key={alarm} />}
      <header className="glass flex h-14 shrink-0 items-center gap-3 border-b border-ink px-4">
        <Logo className="hidden sm:inline-flex" />
        <span className="hidden h-5 w-px bg-border sm:block" />
        <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{exam.title}</h1>
        <span className={cn('hidden items-center gap-1.5 text-xs md:flex', saveState === 'offline' ? 'text-danger' : 'text-dim')} role="status">
          {saveState === 'saved' && <><Cloud className="h-3.5 w-3.5" />All answers saved</>}
          {saveState === 'saving' && <><Loader2 className="h-3.5 w-3.5 animate-spin" />Saving...</>}
          {saveState === 'offline' && <><CloudOff className="h-3.5 w-3.5" />Offline - will retry</>}
        </span>
        <MonitorChip />
        {violations > 0 && (
          <span className="flex items-center gap-1.5 rounded-md border border-danger/40 bg-danger-soft px-2 py-1 text-xs font-semibold text-danger" title="Recorded rule violations">
            <ShieldAlert className="h-3.5 w-3.5" />{limit ? `Warnings ${violations}/${limit}` : `Warnings ${violations}`}
          </span>
        )}
        <span role="timer" aria-label="Time remaining"
          className={cn('tabular flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-sm font-semibold',
            left < 60 ? 'heartbeat border-danger/40 bg-danger-soft text-danger' : left < 300 ? 'border-warning/40 bg-warning-soft text-warning' : 'border-strong bg-subtle')}>
          <Timer className="h-4 w-4" />{formatClock(left)}
        </span>
        <IconButton icon={LayoutGrid} label="Question navigator" className={wide ? '' : 'lg:hidden'} onClick={() => setNavOpen(true)} />
        <Button variant="accent" size="sm" icon={Send} onClick={() => setConfirm(true)} disabled={submitting}>Submit</Button>
      </header>

      {saveState === 'offline' && (
        <div className="flex shrink-0 items-center justify-center gap-2 bg-danger-soft px-4 py-1.5 text-xs font-medium text-danger">
          <WifiOff className="h-3.5 w-3.5" />Connection problem. Your answers are kept on this device and will be saved automatically when you are back online.
        </div>
      )}

      {gated && returnIn !== null ? (
        <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto bg-danger-soft/40 p-4">
          <Card className="w-full max-w-lg animate-scale-in border-danger p-8 text-center" role="alertdialog" aria-label="You left full screen">
            {returnIn > 0 ? (<>
              <h2 className="text-2xl font-extrabold">You left full screen</h2>
              <div key={returnIn} role="timer" aria-live="assertive" className="pop tabular mx-auto mt-5 grid h-32 w-32 place-items-center rounded-full border-4 border-danger text-7xl font-extrabold text-danger">{returnIn}</div>
              <p className="mt-5 text-sm text-dim">{limit > 0
                ? <>Return within <strong className="text-fg">{RETURN_SECONDS} seconds</strong>. Otherwise the examination is closed, booked as <strong className="text-danger">malpractice</strong> and given zero marks.</>
                : <>Return within <strong className="text-fg">{RETURN_SECONDS} seconds</strong>. Otherwise this is recorded as a violation and shown to your faculty.</>}</p>
              <Button autoFocus variant="accent" size="lg" icon={Maximize} className="mt-6 w-full" onClick={enterFullscreen}>Return to full screen</Button>
            </>) : (<>
              <ShieldAlert className="mx-auto h-10 w-10 text-danger" />
              <h2 className="mt-4 text-2xl font-extrabold">You did not return in time</h2>
              <p className="mt-2 flex items-center justify-center gap-2 text-sm text-dim"><Spinner className="h-4 w-4" />Reporting this to your faculty...</p>
            </>)}
          </Card>
        </div>
      ) : gated ? (
        <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto p-4">
          <Card className="w-full max-w-lg animate-scale-in p-8">
            <ShieldSpin size={56} className="mb-2" />
            <h2 className="mt-4 text-2xl font-extrabold">{armed.current ? 'Return to full screen to continue' : 'This examination runs in full screen'}</h2>
            <p className="mt-1.5 text-sm text-dim">
              {armed.current ? 'You left full-screen mode and did not return in time. This has been recorded. The timer is still running.' : 'The questions appear once you enter full-screen mode. The timer has already started.'}
            </p>
            <ul className="stagger mt-5 space-y-2 text-[0.8125rem] text-dim">
              <li className="flex gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />Switching tabs or windows, and opening this examination twice, are recorded as violations.</li>
              <li className="flex gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" /><span><strong>Do not press Esc.</strong> If you leave full screen you have {RETURN_SECONDS} seconds to return{limit > 0 ? ', otherwise malpractice is booked' : ''}.</span></li>
              <li className="flex gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />Copy, paste, right-click and developer tools are disabled.</li>
              {limit > 0 && <li className="flex gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                <span>{limit === 1
                  ? <><strong>There are no warnings.</strong> The first violation (including Alt+Tab) closes the examination, books it as malpractice and gives you <strong>zero marks</strong>.</>
                  : <>After <strong>{limit}</strong> violations the examination is closed, booked as malpractice and given <strong>zero marks</strong>.{violations > 0 && <> You have <strong>{violations}</strong> so far.</>}</>}</span></li>}
            </ul>
            <Button variant="accent" size="lg" icon={Maximize} className="mt-6 w-full" onClick={enterFullscreen}>
              {armed.current ? 'Return to full screen' : 'Enter full screen and begin'}
            </Button>
          </Card>
        </div>
      ) : (
      <div className="flex min-h-0 flex-1 select-none">
        <aside className={cn('hidden w-64 shrink-0 border-r bg-surface', !wide && 'lg:block')}>{navigator_}</aside>
        {navOpen && (
          <div className={cn('fixed inset-0 z-40', !wide && 'lg:hidden')}>
            <div className="absolute inset-0 animate-fade-in bg-black/50" onClick={() => setNavOpen(false)} />
            <aside className="absolute inset-y-0 right-0 w-72 max-w-[85vw] border-l bg-surface shadow-pop">
              <IconButton icon={X} label="Close" className="absolute right-2 top-3 z-10" onClick={() => setNavOpen(false)} />
              {navigator_}
            </aside>
          </div>
        )}

        <main className="flex min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-surface px-4 py-2.5">
            <span className="text-sm font-semibold">Question {current + 1} <span className="font-normal text-faint">of {questions.length}</span></span>
            <Badge tone={q.type === 'mcq' ? 'info' : 'accent'}>{q.type === 'mcq' ? 'Multiple choice' : 'Coding'}</Badge>
            <Badge>{num(q.marks)} mark{Number(q.marks) === 1 ? '' : 's'}</Badge>
            {q.type === 'mcq' && Number(exam.negative_marks) > 0 && <span className="text-xs text-faint">-{num(exam.negative_marks)} for a wrong answer</span>}
            <button type="button" onClick={() => update(q.id, { marked_for_review: !a.marked_for_review }, 0)} aria-pressed={a.marked_for_review}
              className={cn('ml-auto flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                a.marked_for_review ? 'border-warning/40 bg-warning-soft text-warning' : 'border-strong text-dim hover:bg-subtle')}>
              <Flag className="h-3.5 w-3.5" />{a.marked_for_review ? 'Marked for review' : 'Mark for review'}
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {q.type === 'mcq' && q.mcq ? (
              <div className="mx-auto max-w-3xl animate-fade-in space-y-5 px-4 py-8 sm:px-8" key={q.id}>
                <Prose text={q.mcq.statement} className="text-base leading-7" />
                {q.mcq.code_snippet && <CodeBlockView code={q.mcq.code_snippet} />}
                <p className="text-xs font-medium uppercase tracking-wider text-faint">{q.mcq.allow_multiple ? 'Select all that apply' : 'Select one answer'}</p>
                <div className="space-y-2.5" role={q.mcq.allow_multiple ? 'group' : 'radiogroup'} aria-label="Answer options">
                  {q.mcq.options.map((o, i) => {
                    const selected = a.selected_options.includes(o.id);
                    return (
                      <button key={o.id} type="button" role={q.mcq!.allow_multiple ? 'checkbox' : 'radio'} aria-checked={selected} onClick={() => toggleOption(o.id)}
                        className={cn('flex w-full items-start gap-3 rounded-lg border px-4 py-3.5 text-left text-[0.9rem] transition-colors',
                          selected ? 'select-pop border-accent bg-accent-soft ring-2 ring-accent/30' : 'border-strong bg-surface hover:bg-subtle')}>
                        <span className={cn('mt-0.5 grid h-5 w-5 shrink-0 place-items-center border text-2xs font-semibold',
                          q.mcq!.allow_multiple ? 'rounded' : 'rounded-full', selected ? 'pop grad border-transparent text-accent-fg' : 'border-strong text-faint')}>
                          {String.fromCharCode(65 + i)}
                        </span>
                        <span className="whitespace-pre-wrap">{o.text}</span>
                      </button>
                    );
                  })}
                </div>
                {a.selected_options.length > 0 && (
                  <button type="button" className="text-xs font-medium text-dim hover:text-fg" onClick={() => update(q.id, { selected_options: [] }, 0)}>Clear response</button>
                )}
              </div>
            ) : q.coding ? (
              <div className="flex h-full min-h-[36rem] flex-col lg:flex-row" key={q.id}>
                <section className="overflow-y-auto border-b bg-surface p-5 lg:w-[30%] lg:border-b-0 lg:border-r">
                  <ProblemDescription problem={q.coding} />
                </section>
                <section className="flex min-h-0 min-w-0 flex-1 flex-col">
                  <div className="flex shrink-0 items-center gap-2 border-b border-zinc-800 bg-editor px-3 py-1.5 text-zinc-300">
                    <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono text-xs">Java 21</span>
                    <span className="hidden text-xs text-zinc-500 sm:block">Paste is disabled during examinations</span>
                    <div className="ml-auto flex items-center gap-1">
                      <IconButton icon={AlignLeft} label="Format code" className="text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100" onClick={() => editorRef.current?.format()} />
                      <Button size="sm" icon={Play} onClick={runCode} loading={running}>Run Code</Button>
                    </div>
                  </div>
                  <div className="min-h-[20rem] flex-1 bg-editor">
                    <Suspense fallback={<div className="grid h-full place-items-center"><Spinner className="h-5 w-5" /></div>}>
                      <CodeEditor ref={editorRef} value={a.code} onChange={(code) => update(q.id, { code }, 1500)} onRun={runCode} fontSize={16} blockPaste
                        onBlockedPaste={() => toast.warning('Pasting is disabled during the examination.')} />
                    </Suspense>
                  </div>
                  <div className="flex h-[30%] min-h-[10rem] shrink-0 flex-col border-t bg-surface">
                    <Tabs className="shrink-0 px-3" value={codeTab} onChange={setCodeTab} tabs={[{ value: 'output', label: 'Output' }, { value: 'input', label: 'Custom input' }]} />
                    <div className="min-h-0 flex-1 overflow-y-auto">
                      {codeTab === 'input' ? (
                        <div className="space-y-3 p-4">
                          <Checkbox label="Run with my own input instead of the sample test cases" checked={useCustom} onChange={(e) => setUseCustom(e.target.checked)} />
                          <Textarea mono rows={4} value={customInput} onChange={(e) => setCustomInput(e.target.value)} disabled={!useCustom} aria-label="Custom input" />
                        </div>
                      ) : runError[q.id] ? <div className="p-4"><Alert tone="danger" title="Could not run your code">{runError[q.id]}</Alert></div>
                        : <ResultPanel result={results[q.id] ?? null} running={running} runningLabel={queue.label('Compiling and running...')}
                            idleHint="Run Code checks the sample cases only. Your saved code is judged against hidden test cases when you submit the examination." />}
                    </div>
                  </div>
                </section>
              </div>
            ) : null}
          </div>

          <footer className="flex shrink-0 items-center justify-between border-t bg-surface px-4 py-2.5">
            <Button icon={ArrowLeft} onClick={() => goTo(current - 1)} disabled={current === 0}>Previous</Button>
            {current < questions.length - 1
              ? <Button variant="primary" onClick={() => goTo(current + 1)}>Save and next <ArrowRight className="h-4 w-4" /></Button>
              : <Button variant="accent" icon={Send} onClick={() => setConfirm(true)}>Finish and submit</Button>}
          </footer>
        </main>
      </div>
      )}

      <Celebration open={celebrate !== null} onClose={() => setCelebrate(null)} title="Well done!" actionLabel="Continue"
        message={<>Your code passed all {celebrate} sample test case{celebrate === 1 ? '' : 's'}. It is saved, and the hidden test cases are checked when you submit the examination.</>} />
      <ConfirmDialog open={confirm} onClose={() => !submitting && setConfirm(false)} onConfirm={submitNow} loading={submitting}
        title="Submit examination?" confirmLabel="Submit examination"
        description={<>
          <span className="block">You answered <strong>{answeredCount}</strong> of <strong>{questions.length}</strong> questions
            {questions.length - answeredCount > 0 && <> ({questions.length - answeredCount} unanswered)</>}{reviewCount > 0 && <>, with {reviewCount} marked for review</>}.</span>
          <span className="mt-2 block">You cannot change your answers after submitting. Time remaining: {formatClock(left)}.</span>
        </>} />
    </div>
  );
}
