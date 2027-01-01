import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, ClipboardCheck, ClipboardList, Clock, FileQuestion, ListChecks, Play, RotateCw, ShieldAlert, Target } from 'lucide-react';
import { toast } from 'sonner';
import { downloadJava } from '@/lib/java';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDuration, num } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import BrowserCheck from '@/components/BrowserCheck';
import { ResultBadge, ScoreText } from '@/components/ResultStatus';
import { Alert, Badge, Button, Card, Checkbox, EmptyState, ErrorState, Modal, PageHeader, Skeleton } from '@/components/ui';

interface StudentResult {
  attempt_id: number; attempt_no: number; status: string; released?: boolean; score: string | null; total_marks: string; passed: boolean | null; malpractice?: boolean; evaluated: boolean;
  submitted_at: string | null;
}
interface Exam {
  id: number; title: string; subject: string; instructions: string; start_at: string; end_at: string; duration_minutes: number; total_marks: string;
  passing_marks: string; max_attempts: number; negative_marks: string; kind: 'mcq' | 'coding' | 'mixed' | 'empty';
  phase: 'upcoming' | 'active' | 'completed' | 'draft'; question_count: number;
  attempts_used: number; in_progress_attempt: number | null; can_start: boolean; require_fullscreen: boolean; max_violations: number; results: StudentResult[];
  retake: { start_at: string; end_at: string; state: 'scheduled' | 'open' } | null;
}

const KIND_LABEL: Record<Exam['kind'], string> = { mcq: 'MCQ', coding: 'Coding', mixed: 'MCQ + Coding', empty: 'No questions' };

function startsIn(iso: string, now: number) {
  const s = Math.max(0, Math.round((new Date(iso).getTime() - now) / 1000));
  if (s < 60) return 'Starts in less than a minute';
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return `Starts in ${d ? `${d}d ` : ''}${d || h ? `${h}h ` : ''}${d ? '' : `${m}m`}`.trim();
}

function Meta({ exam }: { exam: Exam }) {
  const items = [
    { icon: Clock, text: formatDuration(exam.duration_minutes) },
    { icon: Target, text: `${num(exam.total_marks)} marks` },
    { icon: FileQuestion, text: `${exam.question_count} question${exam.question_count === 1 ? '' : 's'}` },
    { icon: RotateCw, text: `${exam.attempts_used}/${exam.max_attempts} attempt${exam.max_attempts === 1 ? '' : 's'} used` },
  ];
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-dim">
      {items.map((i) => <li key={i.text} className="flex items-center gap-1.5"><i.icon className="h-3.5 w-3.5 text-faint" />{i.text}</li>)}
    </ul>
  );
}

function ResultLinks({ results }: { results: StudentResult[] }) {
  if (!results.length) return null;
  return (
    <ul className="mt-4 space-y-1.5 border-t pt-3">
      {results.map((r) => (
        <li key={r.attempt_id}>
          <Link to={`/student/results/${r.attempt_id}`} className="flex items-center gap-3 rounded-md px-2 py-1.5 text-[0.8125rem] transition-colors hover:bg-subtle">
            <span className="text-dim">Attempt {r.attempt_no}</span>
            <ScoreText r={r} className="tabular" />
            <ResultBadge r={r} />
            <span className="ml-auto text-xs font-medium text-accent-text">View result</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">{title}<span className="tabular rounded-full bg-subtle px-1.5 text-xs font-medium text-dim">{count}</span></h2>
      {children}
    </section>
  );
}

export default function Exams() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const query = useQuery({ queryKey: ['student-exams'], queryFn: () => api.get<Exam[]>('/api/exams/'), refetchInterval: 60_000 });
  const [selected, setSelected] = useState<Exam | null>(null);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  // Fetch the Java compiler ahead of the examination, not in the minute everybody starts.
  const needsJava = !!query.data?.some((e) => (e.kind === 'coding' || e.kind === 'mixed') && (e.phase !== 'completed' || e.can_start));
  useEffect(() => { if (needsJava) downloadJava(); }, [needsJava]);

  const start = useMutation({
    mutationFn: (exam: Exam) => api.post<{ attempt_id: number }>(`/api/exams/${exam.id}/start/`),
    onSuccess: ({ attempt_id }) => {
      qc.invalidateQueries({ queryKey: ['student-exams'] });
      qc.invalidateQueries({ queryKey: ['student-dashboard'] });
      navigate(`/student/exams/attempt/${attempt_id}`);
    },
    onError: (e) => { toast.error(errorMessage(e)); qc.invalidateQueries({ queryKey: ['student-exams'] }); },
  });

  const open = (exam: Exam) => {
    if (exam.in_progress_attempt) return navigate(`/student/exams/attempt/${exam.in_progress_attempt}`);
    setReady(false);
    setSelected(exam);
  };

  if (query.isLoading) {
    return <Page><Skeleton className="mb-6 h-8 w-56" /><div className="stagger grid gap-4 lg:grid-cols-2"><Skeleton className="h-40 rounded-xl" /><Skeleton className="h-40 rounded-xl" /></div></Page>;
  }
  if (query.isError || !query.data) return <Page><ErrorState error={query.error} onRetry={() => query.refetch()} /></Page>;

  const exams = query.data;
  // A re-attempt given by faculty has its own window: it can open an examination that has already closed.
  const available = exams.filter((e) => e.can_start && (e.phase === 'active' || e.retake?.state === 'open' || e.in_progress_attempt));
  const upcoming = exams.filter((e) => e.phase === 'upcoming' && !available.includes(e));
  const completed = exams.filter((e) => !available.includes(e) && !upcoming.includes(e) && e.phase !== 'draft');

  return (
    <Page>
      <PageHeader title="Examinations" description="Timed examinations assigned to you. The timer is kept by the server and your answers are saved automatically." />
      {(needsJava || !user?.exams_only) && <BrowserCheck />}

      {exams.length === 0 ? (
        <Card><EmptyState icon={ClipboardList} title="No examinations yet" description="When your faculty schedules an examination for your semester and section, it will appear here." /></Card>
      ) : (
        <>
          <Section title="Available now" count={available.length}>
            {available.length === 0
              ? <Card><EmptyState icon={ClipboardCheck} title="Nothing to take right now" description="There are no open examinations at the moment." className="py-10" /></Card>
              : <div className="stagger grid gap-4 lg:grid-cols-2">
                {available.map((e) => (
                  <Card tilt key={e.id} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-[0.95rem] font-semibold">{e.title}</h3>
                        {e.subject && <p className="text-xs font-semibold text-accent-text">{e.subject}</p>}
                        <p className="mt-0.5 text-xs text-dim">{e.retake?.state === 'open' ? `Re-attempt open until ${formatDate(e.retake.end_at)}` : `${formatDate(e.start_at)} to ${formatDate(e.end_at)}`}</p>
                      </div>
                      <div className="flex shrink-0 gap-1.5"><Badge>{KIND_LABEL[e.kind]}</Badge>{e.retake?.state === 'open' && <Badge tone="accent">Re-attempt</Badge>}<Badge tone="success" dot>Open</Badge></div>
                    </div>
                    <Meta exam={e} />
                    <div className="mt-4 flex items-center gap-3">
                      <Button variant={e.in_progress_attempt ? 'accent' : 'primary'} icon={Play} className="glow-pulse" onClick={() => open(e)}>
                        {e.in_progress_attempt ? 'Resume examination' : 'Start examination'}
                      </Button>
                      {e.in_progress_attempt && <span className="text-xs text-warning">Attempt in progress - the timer is running</span>}
                    </div>
                    <ResultLinks results={e.results} />
                  </Card>
                ))}
              </div>}
          </Section>

          <Section title="Upcoming" count={upcoming.length}>
            {upcoming.length === 0
              ? <Card><EmptyState icon={CalendarClock} title="No upcoming examinations" className="py-10" /></Card>
              : <div className="stagger grid gap-4 lg:grid-cols-2">
                {upcoming.map((e) => (
                  <Card tilt key={e.id} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-[0.95rem] font-semibold">{e.title}</h3>
                        {e.subject && <p className="text-xs font-semibold text-accent-text">{e.subject}</p>}
                        <p className="mt-0.5 text-xs text-dim">Starts {formatDate(e.start_at)} - closes {formatDate(e.end_at)}</p>
                      </div>
                      <div className="flex shrink-0 gap-1.5"><Badge>{KIND_LABEL[e.kind]}</Badge><Badge tone="info">{startsIn(e.start_at, now)}</Badge></div>
                    </div>
                    <Meta exam={e} />
                  </Card>
                ))}
              </div>}
          </Section>

          <Section title="Completed" count={completed.length}>
            {completed.length === 0
              ? <Card><EmptyState icon={ListChecks} title="No completed examinations" description="Examinations you finish, and ones that have closed, are listed here with your results." className="py-10" /></Card>
              : <div className="stagger grid gap-4 lg:grid-cols-2">
                {completed.map((e) => (
                  <Card tilt key={e.id} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-[0.95rem] font-semibold">{e.title}</h3>
                        {e.subject && <p className="text-xs font-semibold text-accent-text">{e.subject}</p>}
                        <p className="mt-0.5 text-xs text-dim">{e.phase === 'completed' ? `Closed ${formatDate(e.end_at)}` : `Open until ${formatDate(e.end_at)} - all attempts used`}</p>
                      </div>
                      <div className="flex shrink-0 gap-1.5"><Badge>{KIND_LABEL[e.kind]}</Badge>{e.results.length === 0 && <Badge tone="warning">Not attempted</Badge>}</div>
                    </div>
                    <div>
                      {e.retake?.state === 'scheduled' && (
                        <div className="mt-3 flex items-center gap-2 rounded-lg border border-accent/30 bg-accent-soft/50 px-3 py-2 text-[0.8125rem]">
                          <CalendarClock className="h-4 w-4 shrink-0 text-accent-text" />
                          <span>Your faculty has given you a <strong>re-attempt</strong>. It opens {formatDate(e.retake.start_at)} and closes {formatDate(e.retake.end_at)}.</span>
                        </div>
                      )}
                    </div>
                    <Meta exam={e} />
                    <ResultLinks results={e.results} />
                  </Card>
                ))}
              </div>}
          </Section>
        </>
      )}

      <Modal open={!!selected} onClose={() => !start.isPending && setSelected(null)} size="lg" title={selected?.title ?? ''} description="Read the instructions before you begin."
        footer={<>
          <Button variant="ghost" onClick={() => setSelected(null)} disabled={start.isPending}>Cancel</Button>
          <Button variant="accent" icon={Play} disabled={!ready} loading={start.isPending} onClick={() => selected && start.mutate(selected)}>Begin examination</Button>
        </>}>
        {selected && (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[['Duration', formatDuration(selected.duration_minutes)], ['Total marks', num(selected.total_marks)],
                ['Passing marks', num(selected.passing_marks)], ['Questions', String(selected.question_count)]].map(([k, v]) => (
                <div key={k} className="rounded-lg border bg-subtle/50 px-3 py-2.5">
                  <dt className="text-2xs font-semibold uppercase tracking-wider text-faint">{k}</dt><dd className="tabular mt-0.5 text-sm font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            {Number(selected.negative_marks) > 0 && (
              <Alert tone="warning" title="Negative marking applies">{num(selected.negative_marks)} mark(s) are deducted for every wrong MCQ answer. Unanswered questions are not penalised.</Alert>
            )}
            {selected.instructions.trim() && (
              <div>
                <h3 className="mb-1.5 text-[0.8125rem] font-semibold">Instructions from your faculty</h3>
                <p className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg border bg-subtle/50 px-3 py-2.5 text-sm leading-6">{selected.instructions}</p>
              </div>
            )}
            <div>
              <h3 className="mb-1.5 flex items-center gap-1.5 text-[0.8125rem] font-semibold"><ShieldAlert className="h-4 w-4 text-dim" />Examination rules</h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-dim">
                <li>The timer starts when you begin and is controlled by the server. It keeps running if you close the page.</li>
                <li>Your answers are saved automatically. If your connection drops, reopen the examination to continue.</li>
                <li>The examination is submitted automatically when time runs out{' '}(or when the examination window closes at {formatDate(selected.end_at)}).</li>
                {selected.require_fullscreen && <li>The examination runs in <strong>full-screen mode</strong>. Do not press Esc: if you leave full screen you have <strong>5 seconds</strong> to return{selected.max_violations > 0 ? ', otherwise the examination is closed, booked as malpractice and given zero marks' : ', otherwise it is recorded as a violation'}.</li>}
                <li>Switching tabs or windows, or opening the examination twice, is recorded as a violation and shown to your faculty.</li>
                {selected.max_violations === 1 && <li><strong>There are no warnings.</strong> The first violation, including pressing Alt+Tab, closes the examination, books it as malpractice and gives you zero marks.</li>}
                {selected.max_violations > 1 && <li>After <strong>{selected.max_violations}</strong> violations the examination is closed, booked as malpractice and given zero marks.</li>}
                <li>Copy, paste, right-click and developer tools are disabled. Signing in on another device signs this one out.</li>
                <li>This will use attempt {selected.attempts_used + 1} of {selected.max_attempts}.</li>
              </ul>
            </div>
            <Checkbox checked={ready} onChange={(e) => setReady(e.target.checked)} label="I have read the instructions and I am ready to begin." />
          </div>
        )}
      </Modal>
    </Page>
  );
}
