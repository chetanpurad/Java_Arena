import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Award, BarChart3, ClipboardList, History, Percent, Trophy } from 'lucide-react';
import { api } from '@/lib/api';
import { formatDate, num } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Badge, Button, Card, CardHeader, EmptyState, ErrorState, PageHeader, QueryState, Skeleton, SkeletonCards, SkeletonRows, Stat, Table, Td, Th, Tr,
} from '@/components/ui';
import { BarList } from '@/components/charts';

interface StudentResult {
  attempt_id: number; attempt_no: number; status: 'submitted' | 'auto_submitted' | 'in_progress'; score: string; total_marks: string;
  passed: boolean; malpractice?: boolean; evaluated: boolean; submitted_at: string | null; exam: { id: number; title: string; passing_marks: string };
}
interface TopicRow { topic_id: number; topic: string; submissions: number; accepted: number; coding_success: number; mcq_answered: number; mcq_accuracy: number }
interface Performance { solved: number; total_problems: number; acceptance_rate: number; submissions: number; topic_performance: TopicRow[] }

const percentOf = (r: StudentResult) => (Number(r.total_marks) ? (Number(r.score) / Number(r.total_marks)) * 100 : 0);

export default function Results() {
  const navigate = useNavigate();
  const results = useQuery({
    queryKey: ['my-results'], queryFn: () => api.get<StudentResult[]>('/api/exams/results/'),
    // Keep refreshing while any attempt is still being evaluated.
    refetchInterval: (q) => (q.state.data?.some((r) => !r.evaluated) ? 5000 : false),
  });
  const performance = useQuery({ queryKey: ['student-performance'], queryFn: () => api.get<Performance>('/api/analytics/student/performance/') });

  const rows = results.data ?? [];
  const done = rows.filter((r) => r.evaluated);
  const pcts = done.map(percentOf);
  const avg = pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null;
  const best = pcts.length ? Math.max(...pcts) : null;

  return (
    <Page>
      <PageHeader title="My Results" description="Your examination results and topic-wise performance."
        actions={<Link to="/student/submissions"><Button icon={History}>Coding submission history</Button></Link>} />

      {results.isLoading ? <SkeletonCards count={4} /> : results.data && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Examinations taken" value={rows.length} icon={ClipboardList} />
          <Stat label="Average score" value={avg === null ? '-' : `${Math.round(avg)}%`} icon={Percent} tone="accent" />
          <Stat label="Best score" value={best === null ? '-' : `${Math.round(best)}%`} icon={Trophy} tone="warning" />
          <Stat label="Passed" value={<>{done.filter((r) => r.passed).length}<span className="text-base font-normal text-faint"> / {done.length}</span></>} icon={Award} tone="success" />
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Card className="h-fit">
          <CardHeader title="Examination results" description="Select a result to see the question-wise breakdown." />
          {results.isLoading ? <SkeletonRows rows={5} />
            : results.isError ? <ErrorState error={results.error} onRetry={() => results.refetch()} />
            : rows.length === 0 ? (
              <EmptyState icon={ClipboardList} title="No results yet" description="Results appear here as soon as you submit an examination."
                action={<Link to="/student/exams"><Button variant="primary">View examinations</Button></Link>} />
            ) : (
              <Table>
                <thead><tr><Th>Examination</Th><Th>Marks obtained</Th><Th>Percentage</Th><Th>Result</Th><Th className="text-right">Submitted</Th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <Tr key={r.attempt_id} onClick={() => navigate(`/student/results/${r.attempt_id}`)} tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/student/results/${r.attempt_id}`); }}>
                      <Td>
                        <div className="font-medium">{r.exam.title}</div>
                        <div className="text-xs text-faint">Attempt {r.attempt_no}{r.status === 'auto_submitted' ? ' - auto-submitted' : ''}</div>
                      </Td>
                      <Td className="tabular"><span className="font-semibold">{num(r.score)}</span><span className="text-faint"> / {num(r.total_marks)}</span></Td>
                      <Td className="tabular text-dim">{r.evaluated ? `${Math.round(percentOf(r))}%` : '-'}</Td>
                      <Td>{!r.evaluated ? <Badge tone="warning" dot>Evaluating</Badge> : (r.malpractice ? <Badge tone="danger" dot>Malpractice</Badge> : <Badge tone={r.passed ? 'success' : 'danger'}>{r.passed ? 'Pass' : 'Fail'}</Badge>)}</Td>
                      <Td className="whitespace-nowrap text-right text-dim">{formatDate(r.submitted_at)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
        </Card>

        <Card className="h-fit">
          <CardHeader title="Topic-wise performance" description="From your coding submissions and examination MCQs." />
          <QueryState query={performance} skeleton={<div className="space-y-4 p-5"><Skeleton className="h-8" /><Skeleton className="h-8" /><Skeleton className="h-8" /></div>}>
            {(p) => {
              const coding = p.topic_performance.filter((t) => t.submissions > 0);
              const mcq = p.topic_performance.filter((t) => t.mcq_answered > 0);
              if (!coding.length && !mcq.length) {
                return <EmptyState icon={BarChart3} title="No performance data yet" description="Solve challenges or take an examination to see how you do in each topic." className="py-10" />;
              }
              return (
                <div className="space-y-6 p-5">
                  {coding.length > 0 && (
                    <div>
                      <h3 className="mb-3 text-2xs font-semibold uppercase tracking-wider text-faint">Coding success rate</h3>
                      <BarList items={coding.map((t) => ({ label: t.topic, value: t.coding_success, hint: `${t.coding_success}% - ${t.accepted}/${t.submissions}` }))} />
                    </div>
                  )}
                  {mcq.length > 0 && (
                    <div>
                      <h3 className="mb-3 text-2xs font-semibold uppercase tracking-wider text-faint">MCQ accuracy</h3>
                      <BarList items={mcq.map((t) => ({ label: t.topic, value: t.mcq_accuracy, hint: `${t.mcq_accuracy}% of ${t.mcq_answered}` }))} />
                    </div>
                  )}
                  <p className="border-t pt-4 text-xs text-dim">
                    Overall: {p.solved} of {p.total_problems} problems solved, {p.acceptance_rate}% of {p.submissions} submissions accepted.
                  </p>
                </div>
              );
            }}
          </QueryState>
        </Card>
      </div>
    </Page>
  );
}
