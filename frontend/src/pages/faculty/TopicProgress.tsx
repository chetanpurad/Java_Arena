/**
 * Topic-wise practice progress for faculty: for every topic, how many students have submitted
 * and how many have solved, with the same breakdown for each challenge inside the topic.
 */
import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, ChevronDown, Code2, Layers, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, difficultyTone, SECTIONS, SEMESTERS } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, ProgressBar, QueryState, Select, SkeletonCards, SkeletonRows, Stat, Table, Td, Th, Tr } from '@/components/ui';

interface ProblemRow { id: number; title: string; difficulty: string; students_submitted: number; students_solved: number; submissions: number }
interface TopicRow {
  topic_id: number | null; topic: string; parent: string | null; problem_count: number;
  students_submitted: number; students_solved_any: number; students_completed: number; submissions: number; problems: ProblemRow[];
}
interface Progress { total_students: number; topics: TopicRow[] }

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

function Meter({ value, total, tone }: { value: number; total: number; tone?: 'accent' | 'success' }) {
  return (
    <div className="flex min-w-[9rem] items-center gap-2.5">
      <ProgressBar value={pct(value, total)} tone={tone} className="h-2 flex-1" />
      <span className="tabular w-[4.5rem] shrink-0 text-right text-xs text-dim"><span className="font-semibold text-fg">{value}</span> / {total}</span>
    </div>
  );
}

export default function TopicProgress() {
  const [semester, setSemester] = useState('');
  const [division, setDivision] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const query = useQuery({
    queryKey: ['faculty', 'topic-progress', semester, division],
    queryFn: () => api.get<Progress>('/api/analytics/faculty/topic-progress/', { semester, section: division }),
    placeholderData: (previous) => previous,
  });
  const key = (t: TopicRow) => String(t.topic_id ?? 'other');
  const toggle = (k: string) => setOpen((cur) => { const next = new Set(cur); if (next.has(k)) next.delete(k); else next.add(k); return next; });

  return (
    <Page wide>
      <PageHeader title="Topic Progress" description="How many students have submitted and solved the coding challenges, topic by topic."
        actions={<>
          <Select aria-label="Filter by semester" value={semester} onChange={(e) => setSemester(e.target.value)} className="w-40">
            <option value="">All semesters</option>
            {SEMESTERS.map((n) => <option key={n} value={n}>Semester {n}</option>)}
          </Select>
          <Select aria-label="Filter by division" value={division} onChange={(e) => setDivision(e.target.value)} className="w-40">
            <option value="">All divisions</option>
            {SECTIONS.map((d) => <option key={d} value={d}>Division {d}</option>)}
          </Select>
        </>} />

      <QueryState query={query} skeleton={<div className="space-y-6"><SkeletonCards count={4} /><Card><SkeletonRows rows={6} /></Card></div>}>
        {(data) => {
          const total = data.total_students;
          const challenges = data.topics.reduce((s, t) => s + t.problem_count, 0);
          const submissions = data.topics.reduce((s, t) => s + t.submissions, 0);
          const allOpen = data.topics.length > 0 && data.topics.every((t) => open.has(key(t)));
          return (
            <>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Stat label="Students" value={total} icon={Users} hint={semester || division ? 'In the selected group' : 'Active student accounts'} />
                <Stat label="Topics" value={data.topics.length} icon={Layers} tone="accent" hint="With published challenges" />
                <Stat label="Challenges" value={challenges} icon={Code2} tone="info" />
                <Stat label="Submissions" value={submissions} icon={BarChart3} tone="success" hint="Practice submissions by these students" />
              </div>

              <Card className="mt-6 overflow-hidden">
                <CardHeader title="Topic-wise submissions" description="Click a topic to see each challenge in it."
                  action={data.topics.length > 0 && (
                    <Button size="sm" onClick={() => setOpen(allOpen ? new Set() : new Set(data.topics.map(key)))}>{allOpen ? 'Collapse all' : 'Expand all'}</Button>
                  )} />
                {data.topics.length === 0 ? (
                  <EmptyState icon={Layers} title="No published challenges" description="Publish coding problems to see topic-wise progress here." />
                ) : total === 0 ? (
                  <EmptyState icon={Users} title="No students in this group" description="Change the semester or division filter." />
                ) : (
                  <Table>
                    <thead>
                      <tr>
                        <Th>Topic</Th><Th className="text-right">Challenges</Th><Th>Students submitted</Th><Th>Solved at least one</Th>
                        <Th>Completed whole topic</Th><Th className="text-right">Submissions</Th><Th />
                      </tr>
                    </thead>
                    <tbody>
                      {data.topics.map((t, i) => {
                        const expanded = open.has(key(t));
                        return (
                          <Fragment key={key(t)}>
                            <Tr onClick={() => toggle(key(t))} aria-expanded={expanded}>
                              <Td className="min-w-[16rem]">
                                <div className="flex items-center gap-3">
                                  <span className="tabular grid h-7 w-7 shrink-0 place-items-center rounded-full border border-strong bg-subtle text-xs font-semibold text-dim">{i + 1}</span>
                                  <div className="min-w-0">
                                    <div className="font-medium">{t.topic}</div>
                                    {t.parent && <div className="text-xs text-faint">in {t.parent}</div>}
                                  </div>
                                </div>
                              </Td>
                              <Td className="tabular text-right">{t.problem_count}</Td>
                              <Td><Meter value={t.students_submitted} total={total} /></Td>
                              <Td><Meter value={t.students_solved_any} total={total} /></Td>
                              <Td><Meter value={t.students_completed} total={total} tone="success" /></Td>
                              <Td className="tabular text-right text-dim">{t.submissions}</Td>
                              <Td className="w-10"><ChevronDown className={cn('h-4 w-4 text-faint transition-transform', expanded && 'rotate-180')} /></Td>
                            </Tr>
                            {expanded && t.problems.map((p) => (
                              <tr key={p.id} className="bg-subtle/40">
                                <Td className="pl-[4.25rem]">
                                  <Link to={`/faculty/problems/${p.id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-accent-text hover:underline">{p.title}</Link>
                                </Td>
                                <Td className="text-right"><Badge tone={difficultyTone(p.difficulty)}>{p.difficulty}</Badge></Td>
                                <Td><Meter value={p.students_submitted} total={total} /></Td>
                                <Td><Meter value={p.students_solved} total={total} tone="success" /></Td>
                                <Td className="text-xs text-faint">{p.students_submitted - p.students_solved > 0 ? `${p.students_submitted - p.students_solved} tried, not solved yet` : ''}</Td>
                                <Td className="tabular text-right text-dim">{p.submissions}</Td>
                                <Td />
                              </tr>
                            ))}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </Table>
                )}
              </Card>
              <p className="mt-3 text-xs text-faint">Counts are students, not submissions: a student who submits a challenge five times is counted once. Examination answers are not included.</p>
            </>
          );
        }}
      </QueryState>
    </Page>
  );
}
