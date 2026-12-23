import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpDown, Award, Download, Eye, Percent, Timer, TrendingDown, TrendingUp, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, download, errorMessage, withParams } from '@/lib/api';
import { formatDate, num, SECTIONS, SEMESTERS } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Badge, Button, Card, CardHeader, EmptyState, PageHeader, ProgressBar, QueryState, SearchInput, Segmented, Select, Skeleton, SkeletonCards, Spinner,
  Stat, Switch, Table, Td, Th, Tr,
} from '@/components/ui';
import { SimpleBarChart } from '@/components/charts';
import { audienceLabel, keys, KindBadge, percent, PhaseBadge, TypeBadge, type ExamBrief, type ExamDetail } from './assess/shared';
import { scorePercent } from './assess/exam-shared';

interface AttemptRow {
  attempt_id: number; attempt_no: number; status: 'submitted' | 'auto_submitted'; score: string; total_marks: string; passed: boolean;
  evaluated: boolean; mcq_correct: number; mcq_wrong: number; tab_switch_count: number; malpractice: boolean; needs_review: number; started_at: string; submitted_at: string | null;
  student: { id: number; full_name: string; usn: string | null; semester: number | null; section: string };
}
interface QuestionStat { number: number; type: 'mcq' | 'coding'; marks: string; title: string; answered: number; correct: number; attempts: number; average_marks: number }
interface ResultsData {
  exam: ExamBrief;
  summary: { students_attempted: number; in_progress: number; average: number; highest: number; lowest: number; pass_percentage: number };
  attempts: AttemptRow[];
  questions: QuestionStat[];
}

type SortKey = 'score' | 'name' | 'submitted';

export default function ExamResults() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  // Semester / division filters are applied by the server, so the summary cards, the table and
  // the Excel export always describe the same group of students.
  const [semester, setSemester] = useState('');
  const [division, setDivision] = useState('');
  const query = useQuery({
    queryKey: [...keys.examResults(id), semester, division],
    queryFn: () => api.get<ResultsData>(`/api/exams/faculty/${id}/results/`, { semester, section: division }),
    placeholderData: (previous) => previous,
    // Coding answers are judged in the background: keep polling until every attempt is evaluated.
    refetchInterval: (q) => (q.state.data?.attempts.some((a) => !a.evaluated) ? 5000 : false),
  });
  const detail = useQuery({ queryKey: keys.exam(id), queryFn: () => api.get<ExamDetail>(`/api/exams/faculty/${id}/`) });

  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<'all' | 'pass' | 'fail' | 'review'>('all');
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: 'score', asc: false });
  const [exporting, setExporting] = useState(false);

  const review = useMutation({
    mutationFn: (change: { allow_review?: boolean; results_released?: boolean }) => api.patch<ExamDetail>(`/api/exams/faculty/${id}/`, change),
    onSuccess: (saved, change) => {
      qc.setQueryData(keys.exam(id), saved);
      qc.invalidateQueries({ queryKey: keys.exams });
      if ('results_released' in change) toast.success(saved.results_released ? 'Results released: students can now see their marks' : 'Results hidden from students again');
      else toast.success(saved.allow_review ? 'Students can now review their answers' : 'Answer review is now withheld');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const exportXlsx = async () => {
    setExporting(true);
    try {
      const group = [semester && `Sem${semester}`, division && `Div${division}`].filter(Boolean).join('_');
      await download(withParams(`/api/exams/faculty/${id}/results/`, { export: 'xlsx', semester, section: division }),
        `results_exam_${id}${group ? `_${group}` : ''}.xlsx`);
      toast.success('Results exported');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const rows = useMemo(() => {
    const s = search.trim().toLowerCase();
    const list = (query.data?.attempts ?? []).filter((a) =>
      (outcome === 'all' || (outcome === 'review' ? a.needs_review > 0 : (outcome === 'pass') === a.passed)) &&
      (!s || a.student.full_name.toLowerCase().includes(s) || (a.student.usn || '').toLowerCase().includes(s)));
    const dir = sort.asc ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sort.key === 'name') return dir * a.student.full_name.localeCompare(b.student.full_name);
      if (sort.key === 'submitted') return dir * ((a.submitted_at || '').localeCompare(b.submitted_at || ''));
      return dir * (Number(a.score) - Number(b.score));
    });
  }, [query.data, search, outcome, sort]);

  const distribution = useMemo(() => {
    const buckets = ['0-20%', '20-40%', '40-60%', '60-80%', '80-100%'].map((range) => ({ range, students: 0 }));
    for (const a of query.data?.attempts ?? []) {
      const p = scorePercent(a.score, a.total_marks);
      buckets[Math.min(4, Math.floor(p / 20))].students++;
    }
    return buckets;
  }, [query.data]);

  const sortBy = (key: SortKey) => setSort((cur) => ({ key, asc: cur.key === key ? !cur.asc : key === 'name' }));
  const SortTh = ({ k, children, right }: { k: SortKey; children: string; right?: boolean }) => (
    <Th className={right ? 'text-right' : ''} aria-sort={sort.key === k ? (sort.asc ? 'ascending' : 'descending') : 'none'}>
      <button type="button" onClick={() => sortBy(k)} className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-fg">
        {children}<ArrowUpDown className={`h-3 w-3 ${sort.key === k ? 'text-fg' : ''}`} />
      </button>
    </Th>
  );

  return (
    <Page wide>
      <QueryState query={query} skeleton={<div className="space-y-6"><Skeleton className="h-8 w-80" /><SkeletonCards count={4} /><Skeleton className="h-72 w-full" /></div>}>
        {(data) => {
          const { exam, summary } = data;
          const pending = data.attempts.filter((a) => !a.evaluated).length;
          const toReview = data.attempts.filter((a) => a.needs_review > 0).length;
          return (
            <>
              <PageHeader
                back={<Link to="/faculty/results"><Button variant="ghost" size="sm" icon={ArrowLeft}>Results</Button></Link>}
                title={<span className="flex flex-wrap items-center gap-3">{exam.title}<KindBadge kind={exam.kind} /><PhaseBadge phase={exam.phase} /></span>}
                description={`${audienceLabel(exam)} - ${num(exam.total_marks)} marks, pass at ${num(exam.passing_marks)} - ${formatDate(exam.start_at)} to ${formatDate(exam.end_at)}`}
                actions={<>
                  <Link to={`/faculty/exams/${id}`}><Button icon={Eye}>Open examination</Button></Link>
                  <Button variant="primary" icon={Download} onClick={exportXlsx} loading={exporting} disabled={data.attempts.length === 0}>Export results (.xlsx)</Button>
                </>} />

              <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                <Stat label="Students attempted" value={summary.students_attempted} icon={Users} />
                <Stat label="Average marks" value={num(summary.average)} hint={`of ${num(exam.total_marks)}`} icon={Award} tone="accent" />
                <Stat label="Highest" value={num(summary.highest)} icon={TrendingUp} tone="success" />
                <Stat label="Lowest" value={num(summary.lowest)} icon={TrendingDown} tone="warning" />
                <Stat label="Pass percentage" value={`${num(summary.pass_percentage)}%`} icon={Percent} tone="info" />
                <Stat label="In progress" value={summary.in_progress} hint="Attempts not yet submitted" icon={Timer} />
              </div>
              <p className="mt-2 text-xs text-faint">Summary figures use each student's best attempt.</p>

              <Card className="mt-6">
                <div className="p-5">
                  {detail.isLoading ? <Skeleton className="h-10 w-full" /> : detail.data ? (
                    <div className="space-y-5">
                      <Switch checked={detail.data.results_released} disabled={review.isPending} onChange={(v) => review.mutate({ results_released: v })}
                        label={<span className="flex items-center gap-2">Show results to students
                          <Badge tone={detail.data.results_released ? 'success' : 'warning'}>{detail.data.results_released ? 'Released' : 'Hidden from students'}</Badge></span>}
                        description="While this is off, students cannot see their marks or whether they passed. Finish reviewing the code first, then switch it on to release the results to everyone." />
                      <Switch checked={detail.data.allow_review && detail.data.results_released} disabled={review.isPending || !detail.data.results_released}
                        onChange={(v) => review.mutate({ allow_review: v })}
                        label="Allow students to review answers"
                        description={detail.data.results_released
                          ? 'When on, students also see correct answers, explanations and per-question marks. Hidden test cases always stay hidden.'
                          : 'Available after the results are released.'} />
                    </div>
                  ) : <p className="text-sm text-dim">Could not load the review setting. <button type="button" className="font-medium text-accent-text hover:underline" onClick={() => detail.refetch()}>Retry</button></p>}
                </div>
              </Card>

              <Card className="mt-6 overflow-hidden">
                <CardHeader title="Attempts"
                  description={pending > 0
                    ? <span className="inline-flex items-center gap-2"><Spinner className="h-3.5 w-3.5" />Evaluating coding answers for {pending} attempt{pending === 1 ? '' : 's'}. This page refreshes automatically.</span>
                    : `${data.attempts.length} submitted attempt${data.attempts.length === 1 ? '' : 's'}`}
                  action={<>
                    <Select aria-label="Filter by semester" value={semester} onChange={(e) => setSemester(e.target.value)} className="h-8 w-36 text-[0.8125rem]">
                      <option value="">All semesters</option>
                      {SEMESTERS.map((n) => <option key={n} value={n}>Semester {n}</option>)}
                    </Select>
                    <Select aria-label="Filter by division" value={division} onChange={(e) => setDivision(e.target.value)} className="h-8 w-36 text-[0.8125rem]">
                      <option value="">All divisions</option>
                      {SECTIONS.map((d) => <option key={d} value={d}>Division {d}</option>)}
                    </Select>
                    <Segmented value={outcome} onChange={setOutcome} options={[{ value: 'all', label: 'All' }, { value: 'pass', label: 'Pass' }, { value: 'fail', label: 'Fail' }, { value: 'review', label: `To review${toReview ? ` (${toReview})` : ''}` }]} />
                    <SearchInput value={search} onChange={setSearch} placeholder="Search student..." className="hidden w-52 md:block" />
                  </>} />
                <div className="border-b px-5 py-3 md:hidden"><SearchInput value={search} onChange={setSearch} placeholder="Search student..." /></div>
                {data.attempts.length === 0 && !semester && !division ? (
                  <EmptyState icon={Users} title="No submitted attempts yet" description="Results appear here as soon as students submit this examination." />
                ) : rows.length === 0 ? (
                  <EmptyState icon={Users} title="No attempts match" description="Change the search, semester, division or pass / fail filter."
                    action={<Button onClick={() => { setSearch(''); setOutcome('all'); setSemester(''); setDivision(''); }}>Clear filters</Button>} />
                ) : (
                  <Table>
                    <thead><tr>
                      <SortTh k="name">Student</SortTh><Th>Attempt</Th><SortTh k="score" right>Score</SortTh><Th>Result</Th>
                      <Th className="text-right">MCQ right / wrong</Th><Th className="text-right">Violations</Th><Th>Status</Th><SortTh k="submitted" right>Submitted</SortTh>
                    </tr></thead>
                    <tbody>
                      {rows.map((a) => (
                        <Tr key={a.attempt_id} onClick={() => navigate(`/faculty/results/attempts/${a.attempt_id}`)}>
                          <Td>
                            <div className="flex items-center gap-2 font-medium">{a.student.full_name}
                              {a.needs_review > 0 && <Badge tone="warning">Code to review</Badge>}</div>
                            <div className="tabular text-xs text-faint">{a.student.usn || '-'} - Sem {a.student.semester ?? '-'} / {a.student.section || '-'}</div>
                          </Td>
                          <Td className="tabular text-dim">#{a.attempt_no}</Td>
                          <Td className="tabular whitespace-nowrap text-right"><span className="font-semibold">{num(a.score)}</span><span className="text-faint"> / {num(a.total_marks)}</span></Td>
                          <Td>{a.evaluated ? (a.malpractice ? <Badge tone="danger" dot>Malpractice</Badge> : <Badge tone={a.passed ? 'success' : 'danger'}>{a.passed ? 'Pass' : 'Fail'}</Badge>) : <Badge>Pending</Badge>}</Td>
                          <Td className="tabular text-right"><span className="text-success">{a.mcq_correct}</span><span className="text-faint"> / </span><span className="text-danger">{a.mcq_wrong}</span></Td>
                          <Td className="tabular whitespace-nowrap text-right">{a.malpractice ? <Badge tone="danger" dot>Malpractice{a.tab_switch_count ? ` (${a.tab_switch_count})` : ''}</Badge>
                            : a.tab_switch_count > 0 ? <Badge tone="warning">{a.tab_switch_count}</Badge> : <span className="text-faint">0</span>}</Td>
                          <Td>{!a.evaluated ? <Badge tone="info"><Spinner className="h-3 w-3 text-info" />Evaluating...</Badge>
                            : <Badge tone={a.status === 'auto_submitted' ? 'warning' : 'neutral'}>{a.status === 'auto_submitted' ? 'Auto-submitted' : 'Submitted'}</Badge>}</Td>
                          <Td className="whitespace-nowrap text-right text-dim">{formatDate(a.submitted_at)}</Td>
                        </Tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </Card>

              <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <Card>
                  <CardHeader title="Score distribution" description="Number of attempts in each score band." />
                  <div className="p-5">
                    {data.attempts.length === 0 ? <EmptyState title="No scores yet" className="py-10" />
                      : <SimpleBarChart data={distribution} xKey="range" yKey="students" name="Attempts" />}
                  </div>
                </Card>
                <Card className="overflow-hidden">
                  <CardHeader title="Question-wise analysis" description="How students performed on each question." />
                  {data.questions.length === 0 ? <EmptyState title="This examination has no questions" className="py-10" /> : (
                    <Table>
                      <thead><tr><Th className="w-10">#</Th><Th>Question</Th><Th className="text-right">Answered</Th><Th className="text-right">Correct</Th><Th className="w-40">Accuracy</Th><Th className="text-right">Avg marks</Th></tr></thead>
                      <tbody>
                        {data.questions.map((q) => {
                          const acc = percent(q.correct, q.attempts);
                          return (
                            <Tr key={q.number}>
                              <Td className="tabular text-dim">{q.number}</Td>
                              <Td><div className="flex items-center gap-2"><TypeBadge type={q.type} /><span className="max-w-[18rem] truncate">{q.title}</span></div></Td>
                              <Td className="tabular text-right">{q.answered}<span className="text-faint"> / {q.attempts}</span></Td>
                              <Td className="tabular text-right">{q.correct}</Td>
                              <Td><div className="flex items-center gap-2"><ProgressBar value={acc} tone={acc >= 70 ? 'success' : 'accent'} /><span className="tabular w-9 shrink-0 text-right text-xs text-dim">{acc}%</span></div></Td>
                              <Td className="tabular whitespace-nowrap text-right">{num(q.average_marks)}<span className="text-faint"> / {num(q.marks)}</span></Td>
                            </Tr>
                          );
                        })}
                      </tbody>
                    </Table>
                  )}
                </Card>
              </div>
            </>
          );
        }}
      </QueryState>
    </Page>
  );
}
