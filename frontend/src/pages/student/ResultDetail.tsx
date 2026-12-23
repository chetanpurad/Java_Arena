import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, CheckCircle2, ClipboardCheck, Code2, Lock, ListChecks, MinusCircle, Wrench, X, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, formatDate, num } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { Alert, Badge, Button, Card, CardHeader, EmptyState, PageHeader, ProgressRing, QueryState, Skeleton } from '@/components/ui';
import { VerdictBadge } from '@/components/ResultPanel';
import { CodeBlockView } from '@/components/RichText';

interface SubmissionRef { id: number; status: string; passed_count: number; total_count: number }
interface Item {
  number: number; type: 'mcq' | 'coding'; marks: string; answered: boolean;
  // Present only once faculty release the review:
  awarded_marks?: string; is_correct?: boolean | null;
  statement?: string; code_snippet?: string; selected_options?: number[];
  options?: { id: number; text: string; is_correct?: boolean }[]; explanation?: string;
  // Coding:
  title?: string; problem_id?: number; code?: string; submission?: SubmissionRef | null;
  reviewed?: boolean; review_note?: string; auto_fixes?: string[];
}
interface Detail {
  attempt_id: number; attempt_no: number; status: 'submitted' | 'auto_submitted'; released?: boolean; score: string | null; total_marks: string; passed: boolean | null; malpractice?: boolean;
  evaluated: boolean; submitted_at: string | null; started_at: string;
  exam: { id: number; title: string; passing_marks: string; allow_review: boolean };
  mcq_correct: number | null; mcq_wrong: number | null; review_available: boolean; questions: Item[] | null;
}

function Marks({ item }: { item: Item }) {
  if (item.awarded_marks === undefined) return <span className="tabular text-xs text-dim">{num(item.marks)} marks</span>;
  const awarded = Number(item.awarded_marks);
  return (
    <span className={cn('tabular text-sm font-semibold', awarded < 0 ? 'text-danger' : awarded > 0 ? 'text-success' : 'text-dim')}>
      {num(item.awarded_marks)}<span className="font-normal text-faint"> / {num(item.marks)}</span>
    </span>
  );
}

function Outcome({ item }: { item: Item }) {
  if (!item.answered) return <Badge><MinusCircle className="h-3 w-3" />Not answered</Badge>;
  if (item.is_correct === true) return <Badge tone="success"><CheckCircle2 className="h-3 w-3" />Correct</Badge>;
  if (item.is_correct === false) return <Badge tone="danger"><XCircle className="h-3 w-3" />{item.type === 'coding' ? 'Not fully correct' : 'Incorrect'}</Badge>;
  return <Badge tone="info">Answered</Badge>;
}

function CodingSummary({ item }: { item: Item }) {
  if (!item.answered) return <p className="text-sm text-dim">You did not submit code for this question.</p>;
  if (item.submission === undefined) return <p className="text-sm text-dim">Your code is submitted. Its result is shown when your faculty releases the results.</p>;
  if (!item.submission) return <p className="text-sm text-dim">Your code has not been evaluated yet.</p>;
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <VerdictBadge status={item.submission.status} />
      <span className="tabular text-dim">{item.submission.passed_count} / {item.submission.total_count} test cases passed</span>
      <Link to={`/student/submissions/${item.submission.id}`} className="ml-auto text-[0.8125rem] font-medium text-accent-text hover:underline">View submission</Link>
    </div>
  );
}

function QuestionCard({ item, review }: { item: Item; review: boolean }) {
  const selected = new Set(item.selected_options ?? []);
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b bg-subtle/40 px-5 py-3">
        <span className="tabular grid h-6 min-w-6 place-items-center rounded-md bg-fg px-1.5 text-xs font-semibold text-bg">{item.number}</span>
        <Badge tone={item.type === 'coding' ? 'accent' : 'neutral'}>{item.type === 'coding' ? 'Coding' : 'MCQ'}</Badge>
        {review ? <Outcome item={item} /> : <Badge tone={item.answered ? 'info' : 'neutral'}>{item.answered ? 'Answered' : 'Not answered'}</Badge>}
        <span className="ml-auto"><Marks item={item} /></span>
      </div>
      <div className="space-y-4 p-5">
        {item.type === 'mcq' ? (
          review ? (
            <>
              <p className="whitespace-pre-wrap text-sm leading-6">{item.statement}</p>
              {item.code_snippet ? <CodeBlockView code={item.code_snippet} /> : null}
              <ul className="space-y-2">
                {(item.options ?? []).map((o) => {
                  const chosen = selected.has(o.id);
                  return (
                    <li key={o.id} className={cn('flex items-start gap-3 rounded-lg border px-3.5 py-2.5 text-sm',
                      o.is_correct ? 'border-success/40 bg-success-soft' : chosen ? 'border-danger/40 bg-danger-soft' : 'border-border')}>
                      <span className={cn('mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full',
                        o.is_correct ? 'bg-success text-[#04220f]' : chosen ? 'bg-danger text-[#2a0606]' : 'border border-strong')}>
                        {o.is_correct ? <Check className="h-3 w-3" /> : chosen ? <X className="h-3 w-3" /> : null}
                      </span>
                      <span className="min-w-0 flex-1 whitespace-pre-wrap">{o.text}</span>
                      <span className="flex shrink-0 gap-1.5">
                        {chosen && <Badge tone={o.is_correct ? 'success' : 'danger'}>Your answer</Badge>}
                        {o.is_correct && !chosen && <Badge tone="success">Correct answer</Badge>}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {item.explanation?.trim() && (
                <div className="rounded-lg border bg-subtle/50 px-4 py-3">
                  <div className="text-2xs font-semibold uppercase tracking-wider text-faint">Explanation</div>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-6">{item.explanation}</p>
                </div>
              )}
            </>
          ) : <p className="text-sm text-dim">The question, your answer and the correct answer will be visible once your faculty releases the review.</p>
        ) : (
          <>
            <div className="flex items-center gap-2 text-sm font-medium"><Code2 className="h-4 w-4 text-dim" />{item.title}</div>
            <CodingSummary item={item} />
            {item.auto_fixes && item.auto_fixes.length > 0 && (
              <div className="flex items-start gap-3 rounded-xl border border-warning/30 bg-warning-soft/60 px-4 py-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-warning text-[#2a1400]"><Wrench className="h-4 w-4" /></span>
                <div className="min-w-0 text-sm">
                  <div className="font-semibold">Your code did not compile, but the mistake was small, so your logic was still tested</div>
                  <ul className="mt-1 list-disc pl-5 text-dim">{item.auto_fixes.map((f) => <li key={f}>Corrected for testing: {f}</li>)}</ul>
                  <p className="mt-1 text-dim">A few marks are taken off for each small mistake. Check your semicolons and capital letters next time.</p>
                </div>
              </div>
            )}
            {item.reviewed && (
              <div className="pop flex items-start gap-3 rounded-xl border border-accent/30 bg-accent-soft/50 px-4 py-3">
                <span className="grad grid h-8 w-8 shrink-0 place-items-center rounded-full text-accent-fg"><ClipboardCheck className="h-4 w-4" /></span>
                <div className="min-w-0 text-sm">
                  <div className="font-semibold">{item.awarded_marks !== undefined ? `Your faculty read your code and gave ${num(item.awarded_marks)} of ${num(item.marks)} marks` : 'Your faculty read your code and gave the marks for this question'}</div>
                  {item.review_note?.trim() ? <p className="mt-0.5 text-dim">Remark: {item.review_note}</p> : null}
                </div>
              </div>
            )}
            {review && item.code?.trim() ? <CodeBlockView code={item.code} className="max-h-96" /> : null}
          </>
        )}
      </div>
    </Card>
  );
}

export default function ResultDetail() {
  const { attemptId } = useParams();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ['my-result', attemptId],
    queryFn: () => api.get<Detail>(`/api/exams/results/${attemptId}/`),
    // Coding answers are judged in the background; poll until the score is final.
    refetchInterval: (q) => (q.state.data && !q.state.data.evaluated && q.state.data.released !== false ? 4000 : false),
  });

  return (
    <Page>
      <QueryState query={query} skeleton={<div className="space-y-6"><Skeleton className="h-8 w-72" /><Skeleton className="h-44 w-full rounded-xl" /><Skeleton className="h-64 w-full rounded-xl" /></div>}>
        {(r) => {
          const total = Number(r.total_marks);
          const percent = total ? Math.max(0, (Number(r.score) / total) * 100) : 0;
          const items = r.questions ?? [];
          const answered = items.filter((i) => i.answered).length;
          const awaited = r.released === false && !r.malpractice;
          return (
            <>
              <PageHeader
                back={<Button variant="ghost" size="sm" icon={ArrowLeft} onClick={() => navigate('/student/results')}>All results</Button>}
                title={r.exam.title}
                description={<>Attempt {r.attempt_no} - submitted {formatDate(r.submitted_at)}{r.status === 'auto_submitted' ? ' - submitted automatically when time ran out' : ''}</>} />

              {r.malpractice && (
                <Alert tone="danger" title="Booked for malpractice" className="mb-6">
                  This attempt was booked for malpractice because the examination rules were broken. It has been given zero marks and reported to your faculty.
                </Alert>
              )}

              {!r.evaluated && !awaited && (
                <Alert tone="warning" title="Evaluating your coding answers" className="mb-6">
                  Your code is being run against the test cases. The score below updates automatically and may still increase.
                </Alert>
              )}

              {awaited ? (
                <Card className="flex flex-wrap items-center gap-6 p-6">
                  <span className="float grad grid h-16 w-16 shrink-0 place-items-center rounded-2xl text-accent-fg shadow-card"><Lock className="h-7 w-7" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="text-lg font-semibold">Results awaited</div>
                    <p className="mt-1 text-sm text-dim">Your examination is submitted and saved. Your marks and result will appear here once your faculty releases them.</p>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm">
                    <div><dt className="text-xs text-faint">Answered</dt><dd className="tabular mt-0.5 font-semibold">{answered} / {items.length}</dd></div>
                    <div><dt className="text-xs text-faint">Total marks</dt><dd className="tabular mt-0.5 font-semibold">{num(r.total_marks)}</dd></div>
                  </dl>
                </Card>
              ) : (
              <Card className="flex flex-wrap items-center gap-8 p-6">
                <ProgressRing value={percent} size={112} stroke={9} />
                <div>
                  <div className="text-xs font-medium uppercase tracking-wider text-faint">Marks obtained</div>
                  <div className="tabular mt-1 text-4xl font-semibold tracking-tight">{num(r.score ?? '0')}<span className="text-xl font-normal text-faint"> / {num(r.total_marks)}</span></div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {r.evaluated ? (r.malpractice ? <Badge tone="danger" dot>Malpractice</Badge> : <Badge tone={r.passed ? 'success' : 'danger'} dot>{r.passed ? 'Pass' : 'Fail'}</Badge>) : <Badge tone="warning" dot>Evaluating</Badge>}
                    <span className="text-xs text-dim">Passing marks: {num(r.exam.passing_marks)}</span>
                  </div>
                </div>
                <dl className="ml-auto grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:grid-cols-4">
                  <div><dt className="text-xs text-faint">MCQ correct</dt><dd className="tabular mt-0.5 font-semibold text-success">{r.mcq_correct}</dd></div>
                  <div><dt className="text-xs text-faint">MCQ incorrect</dt><dd className="tabular mt-0.5 font-semibold text-danger">{r.mcq_wrong}</dd></div>
                  <div><dt className="text-xs text-faint">Answered</dt><dd className="tabular mt-0.5 font-semibold">{answered} / {items.length}</dd></div>
                  <div><dt className="text-xs text-faint">Started</dt><dd className="mt-0.5 font-medium">{formatDate(r.started_at)}</dd></div>
                </dl>
              </Card>
              )}

              {!r.review_available && !awaited && (
                <Alert tone="info" title="Answer review has not been released" className="mt-6">
                  Your faculty has not yet permitted review of correct answers and explanations for this examination. You can see which questions you answered and the status of your coding submissions.
                </Alert>
              )}

              <div className="mt-6">
                <CardHeader className="border-b-0 px-0 pt-0" title={r.review_available ? 'Question-wise review' : 'Your responses'}
                  description={r.review_available ? 'Your answers, the correct answers and marks awarded.' : awaited ? 'The questions you answered. Marks are shown once results are released.' : 'Marks per question are shown once the review is released.'} />
                {items.length === 0
                  ? <Card><EmptyState icon={ListChecks} title="No questions to show" /></Card>
                  : <div className="space-y-4">{items.map((item) => <QuestionCard key={item.number} item={item} review={r.review_available} />)}</div>}
              </div>
            </>
          );
        }}
      </QueryState>
    </Page>
  );
}
