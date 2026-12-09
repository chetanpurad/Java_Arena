import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight, BookOpen, CalendarClock, CheckCircle2, ClipboardList, Code2, GraduationCap, History, PartyPopper, Percent, Trophy,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDuration, num, timeAgo } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, ProgressBar, ProgressRing, Skeleton, SkeletonCards, Stat,
} from '@/components/ui';
import { ActivityChart } from '@/components/charts';
import { VerdictBadge } from '@/components/ResultPanel';

interface ExamRow {
  id: number; title: string; start_at: string; end_at: string; duration_minutes: number; total_marks: string;
  question_count: number; kind: string; max_attempts: number; attempts_used: number; in_progress_attempt: number | null;
}
interface SubmissionBrief { id: number; question: { id: number; title: string }; status: string; passed_count: number; total_count: number; submitted_at: string }
interface StudentResult {
  attempt_id: number; score: string; total_marks: string; passed: boolean; malpractice?: boolean; evaluated: boolean; submitted_at: string | null;
  exam: { id: number; title: string };
}
interface DashboardData {
  solved: number; solved_by_difficulty: Record<string, number>; total_problems: number; submissions: number; acceptance_rate: number;
  learning: { completed: number; in_progress: number; pending: number; total: number; percent: number };
  exams_taken: number; exam_average_percent: number | null;
  activity: { date: string; submissions: number; accepted: number }[];
  available_exams: ExamRow[]; upcoming_exams: ExamRow[]; recent_submissions: SubmissionBrief[]; recent_results: StudentResult[];
  continue_topic: { id: number; title: string; description: string; estimated_minutes: number; started: boolean } | null;
}

const DIFFICULTIES: { key: string; cls: string }[] = [
  { key: 'Easy', cls: 'bg-success' }, { key: 'Medium', cls: 'bg-warning' }, { key: 'Hard', cls: 'bg-danger' },
];

function LoadingView() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-64" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"><Skeleton className="h-44 w-full rounded-xl" /><Skeleton className="h-44 w-full rounded-xl" /></div>
      <SkeletonCards />
      <div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-72 w-full rounded-xl" /><Skeleton className="h-72 w-full rounded-xl" /></div>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ['student-dashboard'], queryFn: () => api.get<DashboardData>('/api/analytics/student/dashboard/') });
  const first = user?.full_name.split(' ')[0] ?? 'there';

  if (query.isLoading) return <Page><LoadingView /></Page>;
  if (query.isError || !query.data) return <Page><ErrorState error={query.error} onRetry={() => query.refetch()} /></Page>;
  const d = query.data;
  const hasActivity = d.activity.some((a) => a.submissions > 0);
  const solvedTotal = Math.max(1, d.solved);

  return (
    <Page>
      <PageHeader title={`Welcome back, ${first}`} description="Your Java practice and examinations at a glance."
        actions={<Link to="/student/challenges"><Button variant="primary" icon={Code2}>Practice coding</Button></Link>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Problems solved" value={<>{d.solved}<span className="text-base font-normal text-faint"> / {d.total_problems}</span></>} icon={CheckCircle2} tone="success" hint={`${d.submissions} submissions in total`} />
        <Stat label="Acceptance rate" value={`${d.acceptance_rate}%`} icon={Percent} tone="accent" hint="Accepted submissions" />
        <Stat label="Examinations taken" value={d.exams_taken} icon={ClipboardList} tone="info" />
        <Stat label="Average exam score" value={d.exam_average_percent === null ? '-' : `${d.exam_average_percent}%`} icon={Trophy} tone="warning"
          hint={d.exam_average_percent === null ? 'No examinations yet' : 'Across all attempts'} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Available examinations" description="Open now for you." action={<Link to="/student/exams"><Button size="sm" variant="ghost">All examinations</Button></Link>} />
          {d.available_exams.length === 0
            ? <EmptyState icon={ClipboardList} title="No examinations open" description="Examinations assigned to you appear here when they start." className="py-10" />
            : <ul className="divide-y">
              {d.available_exams.map((e) => (
                <li key={e.id} className="flex items-center gap-4 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{e.title}</div>
                    <div className="mt-0.5 text-xs text-dim">{formatDuration(e.duration_minutes)} - {num(e.total_marks)} marks - closes {formatDate(e.end_at)}</div>
                  </div>
                  <Button size="sm" variant={e.in_progress_attempt ? 'accent' : 'primary'}
                    onClick={() => navigate(e.in_progress_attempt ? `/student/exams/attempt/${e.in_progress_attempt}` : '/student/exams')}>
                    {e.in_progress_attempt ? 'Resume' : 'Start'}
                  </Button>
                </li>
              ))}
            </ul>}
        </Card>
        <Card>
          <CardHeader title="Upcoming examinations" description="Scheduled for later." />
          {d.upcoming_exams.length === 0
            ? <EmptyState icon={CalendarClock} title="Nothing scheduled" description="Upcoming examinations will be listed here." className="py-10" />
            : <ul className="divide-y">
              {d.upcoming_exams.map((e) => (
                <li key={e.id} className="flex items-center gap-4 px-5 py-3.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-info-soft text-info"><CalendarClock className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{e.title}</div>
                    <div className="mt-0.5 text-xs text-dim">Starts {formatDate(e.start_at)} - {formatDuration(e.duration_minutes)} - {e.question_count} questions</div>
                  </div>
                  <Badge tone="info">Upcoming</Badge>
                </li>
              ))}
            </ul>}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card>
          <CardHeader title="Recent coding activity" description="Your submissions over the last 14 days." />
          <div className="p-5">
            {hasActivity ? <ActivityChart data={d.activity} />
              : <EmptyState icon={Code2} title="No coding activity yet" description="Solve a challenge and your activity will show up here."
                action={<Link to="/student/challenges"><Button variant="primary" size="sm">Browse challenges</Button></Link>} className="py-8" />}
          </div>
        </Card>
        <Card>
          <CardHeader title="Solved by difficulty" description={`${d.solved} problem${d.solved === 1 ? '' : 's'} solved`} />
          <ul className="space-y-4 p-5">
            {DIFFICULTIES.map(({ key, cls }) => {
              const n = d.solved_by_difficulty[key] ?? 0;
              return (
                <li key={key}>
                  <div className="mb-1.5 flex justify-between text-[0.8125rem]"><span className="font-medium">{key}</span><span className="tabular text-dim">{n}</span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full transition-all duration-500 ${cls}`} style={{ width: `${d.solved ? (n / solvedTotal) * 100 : 0}%` }} /></div>
                </li>
              );
            })}
            <li className="border-t pt-4">
              <div className="mb-1.5 flex justify-between text-[0.8125rem]"><span className="text-dim">Library progress</span><span className="tabular text-dim">{d.solved}/{d.total_problems}</span></div>
              <ProgressBar value={d.total_problems ? (d.solved / d.total_problems) * 100 : 0} tone="success" />
            </li>
          </ul>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent submissions" action={<Link to="/student/submissions"><Button size="sm" variant="ghost">View all</Button></Link>} />
          {d.recent_submissions.length === 0
            ? <EmptyState icon={History} title="No submissions yet" description="Code you submit is saved here with its verdict." className="py-10" />
            : <ul className="divide-y">
              {d.recent_submissions.map((s) => (
                <li key={s.id}>
                  <Link to={`/student/submissions/${s.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-subtle/50">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{s.question.title}</div>
                      <div className="tabular mt-0.5 text-xs text-dim">{s.passed_count}/{s.total_count} test cases - {timeAgo(s.submitted_at)}</div>
                    </div>
                    <VerdictBadge status={s.status} />
                  </Link>
                </li>
              ))}
            </ul>}
        </Card>
        <Card>
          <CardHeader title="Recent examination results" action={<Link to="/student/results"><Button size="sm" variant="ghost">View all</Button></Link>} />
          {d.recent_results.length === 0
            ? <EmptyState icon={Trophy} title="No results yet" description="Your examination results appear here after you submit." className="py-10" />
            : <ul className="divide-y">
              {d.recent_results.map((r) => (
                <li key={r.attempt_id}>
                  <Link to={`/student/results/${r.attempt_id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-subtle/50">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{r.exam.title}</div>
                      <div className="mt-0.5 text-xs text-dim">{formatDate(r.submitted_at)}</div>
                    </div>
                    <span className="tabular text-sm font-semibold">{num(r.score)}<span className="font-normal text-faint"> / {num(r.total_marks)}</span></span>
                    {!r.evaluated ? <Badge tone="warning">Evaluating</Badge> : (r.malpractice ? <Badge tone="danger" dot>Malpractice</Badge> : <Badge tone={r.passed ? 'success' : 'danger'}>{r.passed ? 'Pass' : 'Fail'}</Badge>)}
                  </Link>
                </li>
              ))}
            </ul>}
        </Card>
      </div>
    </Page>
  );
}
