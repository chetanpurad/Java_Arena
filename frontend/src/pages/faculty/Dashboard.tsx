import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity, BookOpen, CalendarClock, ClipboardCheck, ClipboardList, Code2, Inbox, Layers, ListChecks, Plus, Trophy, UserCheck, UserPlus, Users,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDuration, num, timeAgo } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { VerdictBadge } from '@/components/ResultPanel';
import {
  Avatar, Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, Skeleton, SkeletonCards, SkeletonRows, Stat, Table, Td, Th, Tr,
} from '@/components/ui';

interface StudentRef { id: number; full_name: string; usn: string | null }
interface RecentSubmission {
  id: number; question: { id: number; title: string }; status: string; passed_count: number; total_count: number;
  submitted_at: string; student: StudentRef;
}
interface ExamBrief {
  id: number; title: string; semester: number | null; section: string; start_at: string; end_at: string; duration_minutes: number;
  total_marks: string | number; kind: string; phase: 'draft' | 'upcoming' | 'active' | 'completed'; question_count: number;
}
interface DashboardData {
  totals: {
    students: number; active_students: number; topics: number; published_topics: number; learning_materials: number;
    coding_questions: number; mcq_questions: number; active_exams: number; upcoming_exams: number; completed_exams: number; submissions: number;
  };
  acceptance_rate: number;
  verdicts: { status: string; count: number }[];
  activity: { date: string; submissions: number; accepted: number }[];
  recent_submissions: RecentSubmission[];
  top_students: { id: number; full_name: string; usn: string | null; solved: number }[];
  upcoming: ExamBrief[];
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function LoadingState() {
  return (
    <div className="space-y-6">
      <SkeletonCards count={4} />
      <SkeletonCards count={4} />
      <div className="grid gap-6 xl:grid-cols-3">
              </div>
      <Card><SkeletonRows rows={5} /></Card>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ['faculty-dashboard'], queryFn: () => api.get<DashboardData>('/api/analytics/faculty/dashboard/') });
  const data = query.data;
  const firstName = user?.full_name.replace(/^(dr|prof|mr|mrs|ms)\.?\s+/i, '').split(' ')[0] ?? '';
  const hasActivity = !!data && data.activity.some((d) => d.submissions > 0);

  return (
    <Page wide>
      <PageHeader title={`${greeting()}, ${firstName}`}
        description="An overview of your students, question bank and examinations."
        actions={<>
          <Link to="/faculty/exams/new"><Button variant="primary" icon={Plus}>Create examination</Button></Link>
        </>} />

      <div className="mb-6 flex flex-wrap gap-2">
        <Link to="/faculty/problems/new"><Button size="sm" icon={Code2}>New coding problem</Button></Link>
        <Link to="/faculty/question-bank/new"><Button size="sm" icon={ListChecks}>New MCQ</Button></Link>
        <Link to="/faculty/students?add=1"><Button size="sm" icon={UserPlus}>Add student</Button></Link>
      </div>

      {query.isLoading ? <LoadingState /> : query.isError || !data ? (
        <Card><ErrorState error={query.error} onRetry={() => query.refetch()} /></Card>
      ) : (
        <div className="space-y-6">
          <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Registered students" value={data.totals.students} icon={Users} hint="All student accounts" />
            <Stat label="Active students" value={data.totals.active_students} icon={UserCheck} tone="success" hint="Seen in the last 7 days" />
            <Stat label="Coding questions" value={data.totals.coding_questions} icon={Code2} tone="info" hint={`${data.totals.submissions} submissions so far`} />
            <Stat label="MCQ questions" value={data.totals.mcq_questions} icon={ListChecks} />
            <Stat label="Active examinations" value={data.totals.active_exams} icon={ClipboardList} tone="warning" hint={`${data.totals.upcoming_exams} upcoming`} />
            <Stat label="Completed examinations" value={data.totals.completed_exams} icon={ClipboardCheck} tone="success" />
          </div>

          <div className="grid gap-6 xl:grid-cols-3">
            <Card className="overflow-hidden xl:col-span-2">
              <CardHeader title="Recent submissions" description="Latest code submitted by students." />
              {data.recent_submissions.length === 0 ? (
                <EmptyState icon={Inbox} title="Nothing submitted yet" description="Publish coding problems and student submissions will be listed here." />
              ) : (
                <Table>
                  <thead><tr><Th>Student</Th><Th>Problem</Th><Th>Verdict</Th><Th>Tests</Th><Th className="text-right">When</Th></tr></thead>
                  <tbody>
                    {data.recent_submissions.map((s) => (
                      <Tr key={s.id} onClick={() => navigate(`/faculty/submissions/${s.id}`)}>
                        <Td>
                          <div className="font-medium">{s.student.full_name}</div>
                          <div className="text-xs text-faint">{s.student.usn || '-'}</div>
                        </Td>
                        <Td className="max-w-[16rem] truncate">{s.question.title}</Td>
                        <Td><VerdictBadge status={s.status} /></Td>
                        <Td className="tabular text-dim">{s.passed_count}/{s.total_count}</Td>
                        <Td className="whitespace-nowrap text-right text-dim">{timeAgo(s.submitted_at)}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>

            <Card>
              <CardHeader title="Top students" description="By distinct problems solved." />
              {data.top_students.length === 0 ? (
                <EmptyState icon={Trophy} title="No solved problems yet" description="Students appear here after their first accepted solution." />
              ) : (
                <ul className="divide-y">
                  {data.top_students.map((s, i) => (
                    <li key={s.id}>
                      <Link to={`/faculty/students/${s.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-subtle/50">
                        <span className="tabular w-4 text-xs font-semibold text-faint">{i + 1}</span>
                        <Avatar name={s.full_name} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{s.full_name}</span>
                          <span className="block text-xs text-faint">{s.usn || '-'}</span>
                        </span>
                        <Badge tone="success">{s.solved} solved</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader title="Upcoming and active examinations" description="Published examinations that have not ended."
              action={<Link to="/faculty/exams"><Button size="sm" variant="ghost">All examinations</Button></Link>} />
            {data.upcoming.length === 0 ? (
              <EmptyState icon={CalendarClock} title="No examinations scheduled" description="Create and publish an examination to see it here."
                action={<Link to="/faculty/exams/new"><Button variant="primary" size="sm" icon={Plus}>Create examination</Button></Link>} />
            ) : (
              <ul className="divide-y">
                {data.upcoming.map((e) => (
                  <li key={e.id}>
                    <Link to={`/faculty/exams/${e.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 transition-colors hover:bg-subtle/50">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{e.title}</span>
                        <span className="block text-xs text-dim">
                          {formatDate(e.start_at)} - {formatDate(e.end_at)} - {formatDuration(e.duration_minutes)} - {e.question_count} questions - {num(e.total_marks)} marks
                        </span>
                      </span>
                      <Badge>{e.semester ? `Sem ${e.semester}` : 'All semesters'}{e.section ? ` - ${e.section}` : ''}</Badge>
                      <Badge tone={e.phase === 'active' ? 'success' : 'info'} dot className="capitalize">{e.phase}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </Page>
  );
}
