import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Activity, ArrowLeft, ClipboardList, Code2, GraduationCap, Inbox, Pencil, Target, Trophy, UserCheck, UserX } from 'lucide-react';
import { api } from '@/lib/api';
import type { User } from '@/lib/auth';
import { formatDate, formatMemory, num, timeAgo } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { ActivityChart, BarList, VerdictDonut } from '@/components/charts';
import { VerdictBadge } from '@/components/ResultPanel';
import {
  Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, ProgressBar, Skeleton, SkeletonCards, SkeletonRows, Stat, Table,
  Tabs, Td, Th, Tr,
} from '@/components/ui';
import { StudentFormModal, StudentStatusDialog } from './Students';

interface SubmissionBrief {
  id: number; question: { id: number; title: string }; status: string; kind: 'practice' | 'exam'; passed_count: number; total_count: number;
  execution_time_ms: number; memory_kb: number; submitted_at: string;
}
interface ExamResult {
  attempt_id: number; attempt_no: number; status: string; score: string; total_marks: string; passed: boolean; malpractice?: boolean; evaluated: boolean;
  submitted_at: string | null; exam: { id: number; title: string; passing_marks: string };
}
interface TopicRow { topic_id: number; topic: string; submissions: number; accepted: number; coding_success: number; mcq_answered: number; mcq_accuracy: number }
interface Performance {
  student: User;
  solved: number; solved_by_difficulty: Record<string, number>; total_problems: number; submissions: number; acceptance_rate: number;
  learning: { completed: number; in_progress: number; pending: number; total: number; percent: number };
  exams_taken: number; exam_average_percent: number | null;
  activity: { date: string; submissions: number; accepted: number }[];
  verdicts: { status: string; count: number }[];
  topic_performance: TopicRow[];
  recent_submissions: SubmissionBrief[];
  exam_history: ExamResult[];
}

const DIFFICULTY_TONE: Record<string, 'success' | 'warning' | 'danger'> = { Easy: 'success', Medium: 'warning', Hard: 'danger' };

export default function StudentDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'submissions' | 'exams'>('submissions');
  const [editOpen, setEditOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const query = useQuery({
    queryKey: ['student-performance', Number(id)],
    queryFn: () => api.get<Performance>(`/api/analytics/faculty/students/${id}/`),
  });

  const back = <Link to="/faculty/students"><Button variant="ghost" size="sm" icon={ArrowLeft}>Students</Button></Link>;

  if (query.isLoading) {
    return (
      <Page wide>
        <div className="mb-6 space-y-3"><Skeleton className="h-8 w-24" /><Skeleton className="h-7 w-64" /><Skeleton className="h-4 w-80" /></div>
        <SkeletonCards count={5} />
        <Card className="mt-6"><SkeletonRows rows={6} /></Card>
      </Page>
    );
  }
  if (query.isError || !query.data) {
    return <Page wide><div className="mb-3">{back}</div><Card><ErrorState error={query.error} onRetry={() => query.refetch()} /></Card></Page>;
  }

  const d = query.data;
  const s = d.student;
  const hasActivity = d.activity.some((a) => a.submissions > 0);
  const codingTopics = d.topic_performance.filter((t) => t.submissions > 0);
  const mcqTopics = d.topic_performance.filter((t) => t.mcq_answered > 0);
  const solvedTotal = Object.values(d.solved_by_difficulty).reduce((a, b) => a + b, 0);

  return (
    <Page wide>
      <PageHeader back={back}
        title={<span className="flex flex-wrap items-center gap-3">
          <Avatar name={s.full_name} className="h-10 w-10 text-sm" />
          {s.full_name}
          <Badge tone={s.is_active ? 'success' : 'neutral'} dot>{s.is_active ? 'Active' : 'Deactivated'}</Badge>
        </span>}
        description={<span className="flex flex-wrap gap-x-4 gap-y-1">
          <span>{s.email}</span>
          <span className="font-mono text-[0.8rem]">{s.usn || 'No USN'}</span>
          <span>{s.department?.name ?? 'No department'}</span>
          <span>Semester {s.semester ?? '-'}, Section {s.section || '-'}</span>
          <span>Last seen {s.last_seen_at ? timeAgo(s.last_seen_at) : 'never'}</span>
        </span>}
        actions={<>
          <Button icon={Pencil} onClick={() => setEditOpen(true)}>Edit</Button>
          <Button icon={s.is_active ? UserX : UserCheck} onClick={() => setStatusTarget(s)}>{s.is_active ? 'Deactivate' : 'Activate'}</Button>
        </>} />

      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <Stat label="Problems solved" value={<>{d.solved}<span className="text-base font-normal text-faint"> / {d.total_problems}</span></>} icon={Code2} tone="success" hint={`${d.submissions} submissions`} />
          <Stat label="Acceptance rate" value={`${num(d.acceptance_rate)}%`} icon={Target} tone="accent" hint="Accepted of all submissions" />
          <Stat label="Examinations taken" value={d.exams_taken} icon={ClipboardList} />
          <Stat label="Examination average" value={d.exam_average_percent === null ? '-' : `${num(d.exam_average_percent)}%`} icon={Trophy} tone="warning"
            hint={d.exam_average_percent === null ? 'No examinations yet' : 'Across all attempts'} />
        </div>

        <div className="grid gap-6 xl:grid-cols-3">
          <Card className="xl:col-span-2">
            <CardHeader title="Coding activity" description="Submissions over the last 14 days." />
            {hasActivity ? <div className="p-5"><ActivityChart data={d.activity} /></div>
              : <EmptyState icon={Activity} title="No recent activity" description="This student has not submitted code in the last 14 days." />}
          </Card>
          <Card>
            <CardHeader title="Solved by difficulty" description={`${solvedTotal} problem${solvedTotal === 1 ? '' : 's'} solved in practice.`} />
            <ul className="space-y-4 p-5">
              {(['Easy', 'Medium', 'Hard'] as const).map((level) => {
                const n = d.solved_by_difficulty[level] ?? 0;
                return (
                  <li key={level}>
                    <div className="mb-1.5 flex items-center justify-between text-[0.8125rem]">
                      <Badge tone={DIFFICULTY_TONE[level]}>{level}</Badge>
                      <span className="tabular font-medium">{n}</span>
                    </div>
                    <ProgressBar value={solvedTotal ? (100 * n) / solvedTotal : 0} tone={level === 'Easy' ? 'success' : 'accent'} />
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>

        <div className="grid gap-6 xl:grid-cols-3">
          <Card>
            <CardHeader title="Coding success by topic" description="Accepted share of submissions." />
            {codingTopics.length ? (
              <BarList className="p-5" items={codingTopics.map((t) => ({ label: t.topic, value: t.coding_success, hint: `${num(t.coding_success)}% - ${t.accepted}/${t.submissions}` }))} />
            ) : <EmptyState icon={Code2} title="No coding data" description="Topic-wise results appear after the first submissions." />}
          </Card>
          <Card>
            <CardHeader title="MCQ accuracy by topic" description="From examination answers." />
            {mcqTopics.length ? (
              <BarList className="p-5" items={mcqTopics.map((t) => ({ label: t.topic, value: t.mcq_accuracy, hint: `${num(t.mcq_accuracy)}% of ${t.mcq_answered}` }))} />
            ) : <EmptyState icon={ClipboardList} title="No MCQ data" description="Appears once the student has answered MCQs in an examination." />}
          </Card>
          <Card>
            <CardHeader title="Submission outcomes" description="All verdicts for this student." />
            {d.verdicts.length ? <div className="p-5"><VerdictDonut data={d.verdicts} size={150} /></div>
              : <EmptyState icon={Trophy} title="No submissions yet" />}
          </Card>
        </div>

        <Card className="overflow-hidden">
          <Tabs className="px-3" value={tab} onChange={setTab} tabs={[
            { value: 'submissions', label: 'Coding submissions', count: d.recent_submissions.length },
            { value: 'exams', label: 'Examination history', count: d.exam_history.length },
          ]} />
          {tab === 'submissions' ? (
            d.recent_submissions.length === 0
              ? <EmptyState icon={Inbox} title="No submissions" description="This student has not submitted any code yet." />
              : (
                <Table>
                  <thead><tr><Th>Problem</Th><Th>Verdict</Th><Th>Tests</Th><Th>Time</Th><Th>Memory</Th><Th>Type</Th><Th className="text-right">Submitted</Th></tr></thead>
                  <tbody>
                    {d.recent_submissions.map((sub) => (
                      <Tr key={sub.id} onClick={() => navigate(`/faculty/submissions/${sub.id}`)}>
                        <Td className="max-w-[18rem] truncate font-medium">{sub.question.title}</Td>
                        <Td><VerdictBadge status={sub.status} /></Td>
                        <Td className="tabular text-dim">{sub.passed_count}/{sub.total_count}</Td>
                        <Td className="tabular whitespace-nowrap text-dim">{sub.execution_time_ms ? `${sub.execution_time_ms} ms` : '-'}</Td>
                        <Td className="tabular whitespace-nowrap text-dim">{formatMemory(sub.memory_kb)}</Td>
                        <Td><Badge tone={sub.kind === 'exam' ? 'info' : 'neutral'}>{sub.kind === 'exam' ? 'Examination' : 'Practice'}</Badge></Td>
                        <Td className="whitespace-nowrap text-right text-dim">{formatDate(sub.submitted_at)}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              )
          ) : (
            d.exam_history.length === 0
              ? <EmptyState icon={ClipboardList} title="No examinations taken" description="Results appear here after the student submits an examination." />
              : (
                <Table>
                  <thead><tr><Th>Examination</Th><Th>Attempt</Th><Th>Score</Th><Th>Result</Th><Th>Status</Th><Th className="text-right">Submitted</Th></tr></thead>
                  <tbody>
                    {d.exam_history.map((r) => (
                      <Tr key={r.attempt_id} onClick={() => navigate(`/faculty/results/attempts/${r.attempt_id}`)}>
                        <Td className="max-w-[20rem] truncate font-medium">{r.exam.title}</Td>
                        <Td className="tabular text-dim">#{r.attempt_no}</Td>
                        <Td className="tabular whitespace-nowrap"><span className="font-medium">{num(r.score)}</span><span className="text-faint"> / {num(r.total_marks)}</span></Td>
                        <Td>{r.evaluated ? (r.malpractice ? <Badge tone="danger" dot>Malpractice</Badge> : <Badge tone={r.passed ? 'success' : 'danger'}>{r.passed ? 'Pass' : 'Fail'}</Badge>) : <Badge tone="warning">Evaluating</Badge>}</Td>
                        <Td className="text-dim">{r.status === 'auto_submitted' ? 'Auto-submitted' : 'Submitted'}</Td>
                        <Td className="whitespace-nowrap text-right text-dim">{formatDate(r.submitted_at)}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              )
          )}
        </Card>
      </div>

      <StudentFormModal open={editOpen} onClose={() => setEditOpen(false)} student={s} />
      <StudentStatusDialog student={statusTarget} onClose={() => setStatusTarget(null)} />
    </Page>
  );
}
