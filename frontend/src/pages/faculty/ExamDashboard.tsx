/** Dashboard of faculty who have access to examinations only: their own examinations, in any subject. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BarChart3, CalendarClock, ClipboardCheck, ClipboardList, FileSpreadsheet, ListChecks, PenLine, Plus, Radio, type LucideIcon } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatDate, formatDuration, num } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, QueryState, SkeletonRows, Stat } from '@/components/ui';
import { audienceLabel, keys, PhaseBadge, type ExamListRow, type Mcq } from './assess/shared';
import ImportMcqs from './assess/ImportMcqs';

function Action({ icon: Icon, title, text, to, onClick }: { icon: LucideIcon; title: string; text: string; to?: string; onClick?: () => void }) {
  const body = (
    <Card tilt className="flex h-full items-start gap-4 p-5 text-left transition-colors hover:border-accent">
      <span className="grad grid h-11 w-11 shrink-0 place-items-center rounded-xl text-accent-fg"><Icon className="h-5 w-5" aria-hidden /></span>
      <span><span className="block font-bold">{title}</span><span className="mt-0.5 block text-sm text-dim">{text}</span></span>
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : <button type="button" onClick={onClick}>{body}</button>;
}

export default function ExamDashboard() {
  const { user } = useAuth();
  const [importing, setImporting] = useState(false);
  const exams = useQuery({ queryKey: keys.exams, queryFn: () => api.get<ExamListRow[]>('/api/exams/faculty/'), refetchInterval: 60_000 });
  const mcqs = useQuery({ queryKey: [...keys.mcq, 'mine'], queryFn: () => api.get<Mcq[]>('/api/questions/faculty/mcq/') });
  const rows = exams.data ?? [];
  const of = (phase: string) => rows.filter((e) => e.phase === phase);
  const now = [...of('active'), ...of('upcoming')].sort((a, b) => a.start_at.localeCompare(b.start_at));
  const waiting = of('completed').filter((e) => e.attempt_count > 0 && !e.results_released);
  const value = (n: number) => (exams.isSuccess ? n : '-');

  return (
    <Page wide>
      <PageHeader title={`Welcome, ${user?.full_name ?? ''}`} description="Conduct examinations in any subject: add your questions, create the examination and see the results."
        actions={<Link to="/faculty/exams/new"><Button variant="primary" icon={Plus}>Create examination</Button></Link>} />
      <div className="stagger mb-6 grid gap-4 md:grid-cols-3">
        <Action icon={FileSpreadsheet} title="Upload MCQs from Excel" text="Many questions at once from one file." onClick={() => setImporting(true)} />
        <Action icon={PenLine} title="Write one MCQ" text="Type a question and its options here." to="/faculty/question-bank/new" />
        <Action icon={ClipboardList} title="Create examination" text="Choose students, time, questions and marks, step by step." to="/faculty/exams/new" />
      </div>
      <div className="stagger mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="My questions" value={mcqs.data?.length ?? '-'} icon={ListChecks} tone="info" />
        <Stat label="Running now" value={value(of('active').length)} icon={Radio} tone="warning" />
        <Stat label="Upcoming" value={value(of('upcoming').length)} icon={CalendarClock} hint={of('draft').length ? `${of('draft').length} not published yet` : undefined} />
        <Stat label="Completed" value={value(of('completed').length)} icon={ClipboardCheck} tone="success" />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHeader title="Running and upcoming" action={<Link to="/faculty/exams"><Button size="sm" variant="ghost">All examinations</Button></Link>} />
          <QueryState query={exams} skeleton={<SkeletonRows rows={3} />}>
            {() => now.length === 0 ? <EmptyState icon={CalendarClock} title="No examination is scheduled" description="Create one and publish it. Students then see it in their account." /> : (
              <ul className="divide-y divide-border">{now.map((e) => (
                <li key={e.id}><Link to={e.phase === 'active' ? `/faculty/results/exams/${e.id}` : `/faculty/exams/${e.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3.5 hover:bg-subtle/50">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{e.title}</span>
                    <span className="block text-xs text-dim">{[e.subject, audienceLabel(e), formatDate(e.start_at), formatDuration(e.duration_minutes), `${num(e.total_marks)} marks`].filter(Boolean).join(' · ')}</span></span>
                  <PhaseBadge phase={e.phase} />
                </Link></li>))}</ul>)}
          </QueryState>
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Results to release" description="Students see their marks only after you release them." />
          <QueryState query={exams} skeleton={<SkeletonRows rows={3} />}>
            {() => waiting.length === 0 ? <EmptyState icon={BarChart3} title="Nothing is waiting" description="Completed examinations appear here until you release their results." /> : (
              <ul className="divide-y divide-border">{waiting.map((e) => (
                <li key={e.id}><Link to={`/faculty/results/exams/${e.id}`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-subtle/50">
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{e.title}</span><span className="block text-xs text-dim">{[e.subject, `${e.attempt_count} submitted`].filter(Boolean).join(' · ')}</span></span>
                  <Badge tone="warning">Hidden</Badge>
                </Link></li>))}</ul>)}
          </QueryState>
        </Card>
      </div>
      <ImportMcqs open={importing} onClose={() => setImporting(false)} />
    </Page>
  );
}
