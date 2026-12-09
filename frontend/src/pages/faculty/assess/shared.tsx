/**
 * Shared types, hooks and small building blocks for the faculty "Assess" pages
 * (question bank, coding problems, examinations, results, analytics).
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Download, EyeOff, Lock, Trophy } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, download, errorMessage } from '@/lib/api';
import { cn, formatDate, num, type Tone } from '@/lib/utils';
import { Badge, Button, Card, CardHeader, EmptyState, Modal, QueryState, SkeletonRows, Table, Tabs, Td, Th, Tr } from '@/components/ui';
import { CodeBlockView, Prose } from '@/components/RichText';

// ---- Types ---------------------------------------------------------------------------
export type Difficulty = 'Easy' | 'Medium' | 'Hard';
export const DIFFICULTIES: Difficulty[] = ['Easy', 'Medium', 'Hard'];

export interface TopicNode { id: number; parent: number | null; title: string; subtopics?: TopicNode[] }
export interface TopicOption { id: number; label: string }

export interface McqOption { id?: number; text: string; is_correct: boolean }
export interface Mcq {
  id: number; statement: string; code_snippet: string; explanation: string; marks: number; difficulty: Difficulty;
  topic: number | null; topic_title: string | null; allow_multiple: boolean; is_active: boolean; options: McqOption[]; created_at: string;
}

export interface TestCase { id?: number; input_data: string; expected_output: string; is_hidden: boolean }
export interface ProblemStats { test_cases: number | null; hidden: number | null; submissions: number | null; accepted: number | null }
export interface CodingProblem {
  id: number; title: string; description: string; input_format: string; output_format: string; constraints: string;
  sample_input: string; sample_output: string; sample_explanation: string; difficulty: Difficulty; marks: number;
  topic: number | null; topic_title: string | null; time_limit_seconds: number; memory_limit_mb: number;
  is_active: boolean; in_library: boolean; starter_code: string; driver_code: string; test_cases: TestCase[];
  created_by_name: string; created_at: string; updated_at: string; stats: ProblemStats;
}

export type ExamKind = 'mcq' | 'coding' | 'mixed' | 'empty';
export type ExamPhase = 'draft' | 'upcoming' | 'active' | 'completed';
export interface ExamBrief {
  mcq_pick: number; coding_pick: number; pool_count: number;      // question pool: pool_count selected, question_count shown per student
  id: number; title: string; instructions: string; semester: number | null; section: string; start_at: string; end_at: string;
  duration_minutes: number; total_marks: string | number; passing_marks: string | number; max_attempts: number;
  negative_marks: string | number; kind: ExamKind; phase: ExamPhase; question_count: number;
}
export interface ExamListRow extends ExamBrief { status: 'draft' | 'published'; attempt_count: number; allow_review: boolean }
export interface ExamQuestionRef {
  exam_question_id?: number; type: 'mcq' | 'coding'; id: number; marks: string | number; title: string;
  difficulty: Difficulty; topic: { id: number; title: string } | null;
}
export interface StudentRef { id: number; full_name: string; usn: string | null }
export interface ExamDetail extends ExamListRow {
  require_fullscreen: boolean; max_violations: number;
  shuffle_questions: boolean; created_at: string; questions: ExamQuestionRef[]; students: StudentRef[];
}

/** Coding problem as a student sees it (never includes hidden cases or driver code). */
export interface StudentProblemView {
  title?: string; description: string; input_format: string; output_format: string; constraints: string;
  sample_input: string; sample_output: string; sample_explanation: string;
  time_limit_seconds: number; memory_limit_mb: number; starter_code?: string;
  public_test_cases: { input: string; expected: string }[]; hidden_test_case_count: number;
}

export interface Paged<T> { count: number; page: number; page_size: number; results: T[] }

// ---- Query keys ----------------------------------------------------------------------
export const keys = {
  topics: ['faculty', 'topic-options'] as const,
  mcq: ['faculty', 'mcq'] as const,
  coding: ['faculty', 'coding'] as const,
  exams: ['faculty', 'exams'] as const,
  exam: (id: string | number) => ['faculty', 'exams', 'detail', String(id)] as const,
  examPreview: (id: string | number) => ['faculty', 'exams', 'preview', String(id)] as const,
  examResults: (id: string | number) => ['faculty', 'exams', 'results', String(id)] as const,
  attempt: (id: string | number) => ['faculty', 'exams', 'attempt', String(id)] as const,
  leaderboard: ['faculty', 'leaderboard'] as const,
  analytics: ['faculty', 'analytics-overview'] as const,
};

// ---- Hooks ---------------------------------------------------------------------------
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

/** Topics flattened for <select> filters ("Parent / Subtopic"). */
export function useTopicOptions() {
  const query = useQuery({ queryKey: keys.topics, queryFn: () => api.get<TopicNode[]>('/api/learning/faculty/topics/'), staleTime: 60_000 });
  const options = useMemo<TopicOption[]>(() => {
    const out: TopicOption[] = [];
    for (const t of query.data ?? []) {
      out.push({ id: t.id, label: t.title });
      for (const s of t.subtopics ?? []) out.push({ id: s.id, label: `${t.title} / ${s.title}` });
    }
    return out;
  }, [query.data]);
  return { options, isLoading: query.isLoading, isError: query.isError };
}

/** Browser "leave site?" prompt while there are unsaved changes. */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);
}

/** Field-level messages from an API validation error (empty object if none). */
export function fieldErrors(e: unknown): Record<string, string> {
  return e instanceof ApiError && e.status === 400 ? { ...e.fields } : {};
}

let keySeq = 0;
/** Stable client-side key for dynamic list rows. */
export const newKey = () => `k${++keySeq}`;

export function percent(part: number | null | undefined, whole: number | null | undefined) {
  return whole ? Math.round((100 * (part ?? 0)) / whole) : 0;
}

// ---- Labels / badges -----------------------------------------------------------------
const PHASE: Record<ExamPhase, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' }, upcoming: { label: 'Upcoming', tone: 'info' },
  active: { label: 'Active', tone: 'success' }, completed: { label: 'Completed', tone: 'neutral' },
};
export function PhaseBadge({ phase }: { phase: ExamPhase }) {
  return <Badge tone={PHASE[phase].tone} dot={phase === 'active'}>{PHASE[phase].label}</Badge>;
}

const KIND: Record<ExamKind, { label: string; tone: Tone }> = {
  mcq: { label: 'MCQ', tone: 'info' }, coding: { label: 'Coding', tone: 'accent' },
  mixed: { label: 'Mixed', tone: 'warning' }, empty: { label: 'No questions', tone: 'neutral' },
};
export function KindBadge({ kind }: { kind: ExamKind }) {
  return <Badge tone={KIND[kind].tone}>{KIND[kind].label}</Badge>;
}

export function TypeBadge({ type }: { type: 'mcq' | 'coding' }) {
  return <Badge tone={type === 'mcq' ? 'info' : 'accent'}>{type === 'mcq' ? 'MCQ' : 'Coding'}</Badge>;
}

export function audienceLabel(exam: { semester: number | null; section: string }) {
  if (!exam.semester && !exam.section) return 'All students';
  return [exam.semester ? `Semester ${exam.semester}` : 'All semesters', exam.section ? `Section ${exam.section}` : 'All sections'].join(', ');
}

// ---- Layout helpers ------------------------------------------------------------------
/** The MCQ bank and the coding problems are two halves of one question bank. */
export function BankTabs({ active }: { active: 'mcq' | 'coding' }) {
  const navigate = useNavigate();
  return (
    <Tabs className="mb-5" value={active}
      onChange={(v) => v !== active && navigate(v === 'mcq' ? '/faculty/question-bank' : '/faculty/problems')}
      tabs={[{ value: 'mcq', label: 'Multiple choice questions' }, { value: 'coding', label: 'Coding problems' }]} />
  );
}

/** Action bar that stays visible at the bottom of long editor forms. */
export function StickyBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('sticky bottom-0 z-20 -mx-4 mt-6 flex flex-wrap items-center gap-3 border-t bg-surface/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8', className)}>
      {children}
    </div>
  );
}

export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('mb-1.5 text-2xs font-semibold uppercase tracking-wider text-faint', className)}>{children}</div>;
}

/** Whitespace-preserving block for inputs / outputs. */
export function MonoBlock({ text, className }: { text: string; className?: string }) {
  return (
    <pre className={cn('max-h-64 overflow-auto whitespace-pre rounded-md border bg-subtle px-3 py-2 font-mono text-[0.8rem] leading-5', className)}>
      {text === '' ? <span className="text-faint">(empty)</span> : text}
    </pre>
  );
}

/** Shown when the server refuses to delete a question because an examination uses it (409). */
export function InUseDialog({ message, onClose, onAlternative, alternativeLabel, loading }: {
  message: string | null; onClose: () => void; onAlternative?: () => void; alternativeLabel?: string; loading?: boolean;
}) {
  return (
    <Modal open={message !== null} onClose={onClose} title="This question can't be deleted" size="sm"
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={loading}>Close</Button>
        {onAlternative && <Button variant="primary" onClick={onAlternative} loading={loading}>{alternativeLabel}</Button>}
      </>}>
      <p className="text-sm text-dim">{message}</p>
    </Modal>
  );
}

// ---- Student-view renderers (previews) -------------------------------------------------
/** An MCQ exactly as a student sees it: no correct flags, controls disabled. */
export function McqStudentView({ statement, codeSnippet, allowMultiple, options }: {
  statement: string; codeSnippet?: string; allowMultiple: boolean; options: { id?: number | string; text: string }[];
}) {
  return (
    <div className="space-y-3">
      {statement.trim() ? <Prose text={statement} /> : <p className="text-sm text-faint">The question statement appears here.</p>}
      {codeSnippet?.trim() ? <CodeBlockView code={codeSnippet} className="max-h-80" /> : null}
      <p className="text-xs text-faint">{allowMultiple ? 'Select all answers that apply.' : 'Select one answer.'}</p>
      <ul className="space-y-2">
        {options.map((o, i) => (
          <li key={o.id ?? i} className="flex items-start gap-3 rounded-lg border px-3 py-2.5 text-sm">
            <input type={allowMultiple ? 'checkbox' : 'radio'} disabled checked={false} readOnly aria-label={`Option ${i + 1}`}
              className="mt-0.5 h-4 w-4 shrink-0" />
            <span className={cn('min-w-0 whitespace-pre-wrap break-words', !o.text.trim() && 'text-faint')}>{o.text.trim() ? o.text : `Option ${i + 1}`}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A coding problem exactly as a student sees it. */
export function ProblemStudentView({ problem }: { problem: StudentProblemView }) {
  const p = problem;
  return (
    <div className="space-y-5">
      {p.description.trim() ? <Prose text={p.description} /> : <p className="text-sm text-faint">The problem statement appears here.</p>}
      {p.input_format.trim() && <div><SectionLabel>Input format</SectionLabel><Prose text={p.input_format} /></div>}
      {p.output_format.trim() && <div><SectionLabel>Output format</SectionLabel><Prose text={p.output_format} /></div>}
      {p.constraints.trim() && <div><SectionLabel>Constraints</SectionLabel><Prose text={p.constraints} /></div>}
      {(p.sample_input || p.sample_output.trim()) && (
        <div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><SectionLabel>Sample input</SectionLabel><MonoBlock text={p.sample_input} /></div>
            <div><SectionLabel>Sample output</SectionLabel><MonoBlock text={p.sample_output} /></div>
          </div>
          {p.sample_explanation.trim() && <div className="mt-3"><SectionLabel>Explanation</SectionLabel><Prose text={p.sample_explanation} /></div>}
        </div>
      )}
      {p.public_test_cases.map((c, i) => (
        <div key={i} className="grid gap-3 sm:grid-cols-2">
          <div><SectionLabel>Test case {i + 1} - input</SectionLabel><MonoBlock text={c.input} /></div>
          <div><SectionLabel>Test case {i + 1} - expected output</SectionLabel><MonoBlock text={c.expected} /></div>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 text-xs text-dim">
        <Badge>Time limit {p.time_limit_seconds}s</Badge>
        <Badge>Memory limit {p.memory_limit_mb} MB</Badge>
        <Badge><Lock className="h-3 w-3" />{p.hidden_test_case_count} hidden test case{p.hidden_test_case_count === 1 ? '' : 's'}</Badge>
      </div>
      {p.hidden_test_case_count > 0 && (
        <p className="flex items-center gap-2 text-xs text-faint"><EyeOff className="h-3.5 w-3.5 shrink-0" />Hidden test cases are used when the answer is submitted. Students only see their verdicts.</p>
      )}
      {p.starter_code?.trim() ? <div><SectionLabel>Starter code</SectionLabel><CodeBlockView code={p.starter_code} className="max-h-80" /></div> : null}
    </div>
  );
}

// ---- Practice leaderboard ---------------------------------------------------------------
export interface LeaderboardRow {
  rank: number; student_id: number; student: string; usn: string | null; semester: number | null; section: string;
  solved_count: number; last_solved_at: string;
}

export function LeaderboardCard({ limit = 10 }: { limit?: number }) {
  const [exporting, setExporting] = useState(false);
  const [all, setAll] = useState(false);
  const query = useQuery({
    queryKey: keys.leaderboard,
    queryFn: () => api.get<{ scope: string; rows: LeaderboardRow[] }>('/api/submissions/faculty/leaderboard/'),
  });
  const exportXlsx = async () => {
    setExporting(true);
    try {
      await download('/api/submissions/faculty/leaderboard/?export=xlsx', 'javaarena_leaderboard.xlsx');
      toast.success('Leaderboard exported');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };
  const total = query.data?.rows.length ?? 0;
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Practice leaderboard" description="Students ranked by distinct practice problems solved. Ties go to whoever got there first."
        action={<Button size="sm" icon={Download} onClick={exportXlsx} loading={exporting} disabled={!total}>Export .xlsx</Button>} />
      <QueryState query={query} skeleton={<SkeletonRows rows={5} />}>
        {(data) => data.rows.length === 0
          ? <EmptyState icon={Trophy} title="No solved problems yet" description="Students appear here as soon as they get a practice submission accepted." />
          : (<>
            <Table>
              <thead><tr><Th className="w-16">Rank</Th><Th>Student</Th><Th>USN</Th><Th>Sem / Sec</Th><Th className="text-right">Solved</Th><Th className="text-right">Last solved</Th></tr></thead>
              <tbody>
                {(all ? data.rows : data.rows.slice(0, limit)).map((r) => (
                  <Tr key={r.student_id}>
                    <Td className="tabular font-medium">{r.rank <= 3 ? <Badge tone={r.rank === 1 ? 'accent' : 'neutral'}>#{r.rank}</Badge> : <span className="pl-2 text-dim">{r.rank}</span>}</Td>
                    <Td><Link to={`/faculty/students/${r.student_id}`} className="font-medium hover:text-accent-text hover:underline">{r.student}</Link></Td>
                    <Td className="tabular text-dim">{r.usn || '-'}</Td>
                    <Td className="tabular text-dim">{r.semester ?? '-'} / {r.section || '-'}</Td>
                    <Td className="tabular text-right font-medium">{num(r.solved_count)}</Td>
                    <Td className="whitespace-nowrap text-right text-dim">{formatDate(r.last_solved_at)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            {data.rows.length > limit && (
              <div className="border-t px-5 py-2.5 text-center">
                <Button variant="ghost" size="sm" onClick={() => setAll((v) => !v)}>{all ? 'Show top students only' : `Show all ${data.rows.length} students`}</Button>
              </div>
            )}
          </>)}
      </QueryState>
    </Card>
  );
}
