import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, CircleDashed, ExternalLink, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, formatDate, num } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { Alert, Badge, Button, Card, ConfirmDialog, EmptyState, PageHeader, ProgressRing, QueryState, Skeleton } from '@/components/ui';
import { CodeBlockView, Prose } from '@/components/RichText';
import { VerdictBadge } from '@/components/ResultPanel';
import { keys, SectionLabel, TypeBadge } from './assess/shared';
import { scorePercent } from './assess/exam-shared';

import MalpracticeCard, { type Violation } from './assess/Malpractice';
import CodeReview, { type ReviewFields } from './assess/CodeReview';
import RetakeCard, { type Retake } from './assess/Retake';
interface ReviewItem extends ReviewFields {
  number: number; type: 'mcq' | 'coding'; marks: string; awarded_marks: string; answered: boolean; is_correct: boolean | null;
  statement?: string; code_snippet?: string; selected_options?: number[]; options?: { id: number; text: string; is_correct: boolean }[]; explanation?: string;
  title?: string; problem_id?: number; code?: string;
  submission?: { id: number; status: string; passed_count: number; total_count: number } | null;
}
interface AttemptData {
  attempt_id: number; attempt_no: number; status: 'submitted' | 'auto_submitted' | 'in_progress'; score: string; total_marks: string; passed: boolean;
  evaluated: boolean; mcq_correct: number; mcq_wrong: number; tab_switch_count: number; started_at: string; submitted_at: string | null;
  malpractice: boolean; malpractice_note: string; violations: Violation[]; max_violations: number; retakes: Retake[];
  exam: { id: number; title: string; passing_marks: string };
  student: { id: number; full_name: string; usn: string | null };
  questions: ReviewItem[];
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-xs font-medium uppercase tracking-wider text-faint">{label}</dt><dd className="mt-1 text-sm">{children}</dd></div>;
}

function McqReview({ q }: { q: ReviewItem }) {
  const selected = new Set(q.selected_options ?? []);
  return (
    <div className="space-y-3">
      <Prose text={q.statement} />
      {q.code_snippet?.trim() ? <CodeBlockView code={q.code_snippet} className="max-h-80" /> : null}
      <ul className="space-y-2">
        {(q.options ?? []).map((o) => {
          const chosen = selected.has(o.id);
          return (
            <li key={o.id} className={cn('flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm',
              o.is_correct ? 'border-success/40 bg-success-soft' : chosen ? 'border-danger/40 bg-danger-soft' : '')}>
              <span className={cn('mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full', o.is_correct ? 'bg-success text-[#04220f]' : chosen ? 'bg-danger text-[#2a0606]' : 'border border-strong')}>
                {o.is_correct ? <Check className="h-3 w-3" /> : chosen ? <X className="h-3 w-3" /> : null}
              </span>
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{o.text}</span>
              <span className="flex shrink-0 gap-1.5">
                {chosen && <Badge tone={o.is_correct ? 'success' : 'danger'}>Student's answer</Badge>}
                {o.is_correct && !chosen && <Badge tone="success">Correct answer</Badge>}
              </span>
            </li>
          );
        })}
      </ul>
      {!q.answered && <p className="text-sm text-faint">The student did not answer this question.</p>}
      {q.explanation?.trim() ? <div className="rounded-lg border bg-subtle/60 px-4 py-3"><SectionLabel>Explanation</SectionLabel><Prose text={q.explanation} /></div> : null}
    </div>
  );
}

function CodingReview({ q, evaluated, attemptId, locked }: { q: ReviewItem; evaluated: boolean; attemptId: number; locked: boolean }) {
  if (!q.answered) return <p className="text-sm text-faint">The student did not submit any code for this problem.</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        {q.submission ? (<>
          <VerdictBadge status={q.submission.status} />
          <span className="tabular text-sm text-dim">{q.submission.passed_count}/{q.submission.total_count} test cases passed</span>
          <Link to={`/faculty/submissions/${q.submission.id}`} className="ml-auto inline-flex items-center gap-1.5 text-sm font-medium text-accent-text hover:underline">
            Full test-case detail<ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </>) : (
          <Badge tone="warning"><CircleDashed className="h-3 w-3" />{locked ? 'Not checked (malpractice, zero marks)' : evaluated ? 'Not evaluated' : 'Not evaluated yet'}</Badge>
        )}
      </div>
      <div><SectionLabel>Submitted code</SectionLabel><CodeBlockView code={q.code ?? ''} className="max-h-[28rem]" /></div>
      <CodeReview key={`${q.answer_id}-${q.reviewed}-${q.awarded_marks}`} attemptId={attemptId} marks={q.marks} awarded={q.awarded_marks} q={q} locked={locked} />
    </div>
  );
}

export default function AttemptDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const examsOnly = !!useAuth().user?.exams_only;
  const query = useQuery({
    queryKey: keys.attempt(id),
    queryFn: () => api.get<AttemptData>(`/api/exams/faculty/attempts/${id}/`),
    refetchInterval: (q) => (q.state.data && !q.state.data.evaluated && q.state.data.status !== 'in_progress' ? 5000 : false),
  });

  const reevaluate = useMutation({
    mutationFn: () => api.post<{ evaluated: boolean; score: string }>(`/api/exams/faculty/attempts/${id}/`),
    onSuccess: (r) => {
      setConfirm(false);
      if (r.evaluated) toast.success(`Evaluation complete. Score: ${num(r.score)}`);
      else toast.warning('Some coding answers could not be evaluated because the execution service is unavailable. Try again once it is running.');
      qc.invalidateQueries({ queryKey: keys.attempt(id) });
      qc.invalidateQueries({ queryKey: ['faculty', 'exams', 'results'] });
    },
    onError: (e) => { setConfirm(false); toast.error(errorMessage(e)); },
  });

  return (
    <Page>
      <QueryState query={query} skeleton={<div className="space-y-4"><Skeleton className="h-8 w-80" /><Skeleton className="h-36 w-full" /><Skeleton className="h-64 w-full" /></div>}>
        {(a) => {
          const hasCoding = a.questions.some((q) => q.type === 'coding' && q.answered);
          return (
            <>
              <PageHeader
                back={<Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => navigate(`/faculty/results/exams/${a.exam.id}`)}>{a.exam.title}</Button>}
                title={<span className="flex flex-wrap items-center gap-3">{a.student.full_name}
                  {a.status === 'in_progress' ? <Badge tone="info">In progress</Badge> : a.evaluated ? (a.malpractice ? <Badge tone="danger" dot>Malpractice</Badge> : <Badge tone={a.passed ? 'success' : 'danger'}>{a.passed ? 'Pass' : 'Fail'}</Badge>) : <Badge>Evaluating</Badge>}</span>}
                description={<>Attempt #{a.attempt_no} of <Link className="font-medium text-accent-text hover:underline" to={`/faculty/exams/${a.exam.id}`}>{a.exam.title}</Link>
                  {!examsOnly && <>{' - '}<Link className="font-medium text-accent-text hover:underline" to={`/faculty/students/${a.student.id}`}>Student profile</Link></>}</>}
                actions={hasCoding && a.status !== 'in_progress' && <Button icon={RefreshCw} onClick={() => setConfirm(true)}>Re-evaluate coding answers</Button>} />

              {!a.evaluated && a.status !== 'in_progress' && (
                <Alert tone="info" title="Evaluation in progress" className="mb-6">Coding answers are still being judged in the sandbox. The score updates automatically. If it stays pending, the execution service may be down - use "Re-evaluate coding answers".</Alert>
              )}

              <Card className="mb-6 p-5">
                <div className="flex flex-wrap items-center gap-6">
                  <ProgressRing value={scorePercent(a.score, a.total_marks)} size={92}>
                    <div><div className="tabular text-lg font-semibold leading-5">{num(a.score)}</div><div className="tabular text-xs text-faint">/ {num(a.total_marks)}</div></div>
                  </ProgressRing>
                  <dl className="grid flex-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                    <Meta label="Student ID / USN">{a.student.usn || '-'}</Meta>
                    <Meta label="Passing marks">{num(a.exam.passing_marks)}</Meta>
                    <Meta label="MCQ correct / wrong"><span className="tabular"><span className="text-success">{a.mcq_correct}</span> / <span className="text-danger">{a.mcq_wrong}</span></span></Meta>
                    <Meta label="Violations">{a.malpractice ? <Badge tone="danger" dot>Malpractice</Badge> : a.tab_switch_count > 0 ? <Badge tone="warning">{a.tab_switch_count} recorded</Badge> : 'None'}</Meta>
                    <Meta label="Started">{formatDate(a.started_at)}</Meta>
                    <Meta label="Submitted">{formatDate(a.submitted_at)}</Meta>
                    <Meta label="Submission">{a.status === 'auto_submitted' ? (a.malpractice ? 'Closed automatically (violations)' : 'Auto-submitted at time-up') : a.status === 'submitted' ? 'Submitted by student' : 'In progress'}</Meta>
                  </dl>
                </div>
              </Card>

              <MalpracticeCard attemptId={a.attempt_id} malpractice={a.malpractice} note={a.malpractice_note} violations={a.violations}
                count={a.tab_switch_count} limit={a.max_violations} />

              {a.status !== 'in_progress' && (
                <RetakeCard attemptId={a.attempt_id} examId={a.exam.id} studentId={a.student.id} studentName={a.student.full_name} retakes={a.retakes ?? []} />
              )}

              {a.questions.length === 0 ? <Card><EmptyState title="This examination has no questions" /></Card> : (
                <div className="space-y-5">
                  {a.questions.map((q) => (
                    <Card key={q.number} className="overflow-hidden">
                      <div className="flex flex-wrap items-center gap-2 border-b bg-subtle/50 px-5 py-3">
                        <span className="text-sm font-semibold">Question {q.number}</span>
                        <TypeBadge type={q.type} />
                        {q.type === 'coding' && q.title && (
                          <Link to={`/faculty/problems/${q.problem_id}`} className="truncate text-sm text-dim hover:text-accent-text hover:underline">{q.title}</Link>
                        )}
                        <span className="ml-auto flex items-center gap-2">
                          {q.reviewed && <Badge tone="accent">Reviewed</Badge>}
                          {!q.answered ? <Badge>Not answered</Badge>
                            : q.is_correct === true ? <Badge tone="success">Correct</Badge>
                            : q.is_correct === false ? <Badge tone="danger">{q.type === 'coding' && Number(q.awarded_marks) > 0 ? 'Partially correct' : 'Incorrect'}</Badge>
                            : <Badge tone="warning">Pending</Badge>}
                          <span className={cn('tabular text-sm font-semibold', Number(q.awarded_marks) < 0 && 'text-danger')}>{num(q.awarded_marks)}<span className="font-normal text-faint"> / {num(q.marks)}</span></span>
                        </span>
                      </div>
                      <div className="p-5">{q.type === 'mcq' ? <McqReview q={q} /> : <CodingReview q={q} evaluated={a.evaluated} attemptId={a.attempt_id} locked={a.malpractice} />}</div>
                    </Card>
                  ))}
                </div>
              )}
            </>
          );
        }}
      </QueryState>

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => reevaluate.mutate()} loading={reevaluate.isPending}
        title="Re-evaluate coding answers?" confirmLabel="Re-evaluate"
        description="Coding answers that have not been judged yet are run against all test cases in the sandbox and the score is recalculated. This can take a little while." />
    </Page>
  );
}
