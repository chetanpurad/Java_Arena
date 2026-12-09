import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Circle, CircleDot, Code2, SearchX, X } from 'lucide-react';
import { api } from '@/lib/api';
import { difficultyTone } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Badge, Button, Card, EmptyState, ErrorState, PageHeader, ProgressBar, SearchInput, Select, SkeletonRows, Table, Td, Th, Tr,
} from '@/components/ui';

interface Problem {
  id: number; title: string; difficulty: string; marks: number; topic: { id: number; title: string } | null;
  problem_type: 'program' | 'function'; status: 'solved' | 'attempted' | 'unsolved';
}
interface ProblemList { results: Problem[]; solved_count: number; total_count: number }
interface SyllabusTopic { id: number; title: string; subtopics?: SyllabusTopic[] }

const FILTER_KEYS = ['search', 'topic', 'difficulty', 'status', 'type'] as const;

function StatusIcon({ status }: { status: Problem['status'] }) {
  if (status === 'solved') return <CheckCircle2 className="h-4 w-4 text-success" aria-label="Solved" />;
  if (status === 'attempted') return <CircleDot className="h-4 w-4 text-warning" aria-label="Attempted" />;
  return <Circle className="h-4 w-4 text-faint" aria-label="Not attempted" />;
}

export default function Challenges() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ''])) as Record<(typeof FILTER_KEYS)[number], string>;
  const [search, setSearch] = useState(filters.search);
  const active = FILTER_KEYS.some((k) => filters[k]);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

  // Debounce the search box into the URL.
  useEffect(() => {
    if (search === filters.search) return;
    const t = setTimeout(() => setFilter('search', search.trim()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const problems = useQuery({
    queryKey: ['problems', filters],
    queryFn: () => api.get<ProblemList>('/api/questions/problems/', filters),
    placeholderData: (prev) => prev,
  });
  const syllabus = useQuery({ queryKey: ['syllabus'], queryFn: () => api.get<{ topics: SyllabusTopic[] }>('/api/learning/syllabus/') });

  const categories = useMemo(() => {
    const out: { id: number; label: string }[] = [];
    for (const t of syllabus.data?.topics ?? []) {
      out.push({ id: t.id, label: t.title });
      for (const s of t.subtopics ?? []) out.push({ id: s.id, label: `${t.title} / ${s.title}` });
    }
    return out;
  }, [syllabus.data]);

  const clear = () => { setSearch(''); setParams(new URLSearchParams(), { replace: true }); };
  const data = problems.data;
  const percent = data && data.total_count ? (data.solved_count / data.total_count) * 100 : 0;

  return (
    <Page>
      <PageHeader title="Coding Challenges" description="Solve Java problems by topic. Your solutions are judged against public and hidden test cases."
        actions={data && (
          <div className="w-56">
            <div className="mb-1.5 flex justify-between text-xs"><span className="text-dim">Solved</span><span className="tabular font-medium">{data.solved_count} / {data.total_count}</span></div>
            <ProgressBar value={percent} tone="success" />
          </div>
        )} />

      <Card>
        <div className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))_auto]">
          <SearchInput value={search} onChange={setSearch} placeholder="Search problems..." />
          <Select aria-label="Topic" value={filters.topic} onChange={(e) => setFilter('topic', e.target.value)}>
            <option value="">All topics</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
          <Select aria-label="Difficulty" value={filters.difficulty} onChange={(e) => setFilter('difficulty', e.target.value)}>
            <option value="">All difficulties</option><option>Easy</option><option>Medium</option><option>Hard</option>
          </Select>
          <Select aria-label="Status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
            <option value="">All statuses</option><option value="solved">Solved</option><option value="unsolved">Unsolved</option><option value="attempted">Attempted</option>
          </Select>
          <Select aria-label="Problem type" value={filters.type} onChange={(e) => setFilter('type', e.target.value)}>
            <option value="">All types</option><option value="program">Full program</option><option value="function">Function</option>
          </Select>
          <Button variant="ghost" icon={X} onClick={clear} disabled={!active && !search}>Clear</Button>
        </div>

        {problems.isLoading ? <SkeletonRows rows={8} />
          : problems.isError || !data ? <ErrorState error={problems.error} onRetry={() => problems.refetch()} />
          : data.results.length === 0 ? (
            data.total_count === 0
              ? <EmptyState icon={Code2} title="No challenges yet" description="Your faculty hasn't published any coding problems. Meanwhile, try the practice playground."
                action={<Button variant="primary" onClick={() => navigate('/student/practice')}>Open playground</Button>} />
              : <EmptyState icon={SearchX} title="No problems match these filters" description="Try a different topic, difficulty or status."
                action={<Button onClick={clear}>Clear filters</Button>} />
          ) : (
            <div className={problems.isFetching ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
              <Table>
                <thead><tr><Th className="w-12">Status</Th><Th>Title</Th><Th>Topic</Th><Th>Difficulty</Th><Th>Type</Th><Th className="text-right">Marks</Th></tr></thead>
                <tbody>
                  {data.results.map((p) => (
                    <Tr key={p.id} onClick={() => navigate(`/student/challenges/${p.id}`)} tabIndex={0}
                      onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/student/challenges/${p.id}`); }}>
                      <Td><StatusIcon status={p.status} /></Td>
                      <Td className="font-medium">{p.title}</Td>
                      <Td className="text-dim">{p.topic?.title ?? '-'}</Td>
                      <Td><Badge tone={difficultyTone(p.difficulty)}>{p.difficulty}</Badge></Td>
                      <Td className="text-dim">{p.problem_type === 'function' ? 'Function' : 'Full program'}</Td>
                      <Td className="tabular text-right">{p.marks}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              <div className="border-t px-5 py-2.5 text-xs text-faint">Showing {data.results.length} of {data.total_count} problems</div>
            </div>
          )}
      </Card>
    </Page>
  );
}
