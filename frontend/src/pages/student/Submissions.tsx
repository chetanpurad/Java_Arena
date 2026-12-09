import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Code2, History, Percent, SearchX, Send } from 'lucide-react';
import { api } from '@/lib/api';
import { formatMemory, timeAgo } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Badge, Button, Card, EmptyState, ErrorState, PageHeader, SearchInput, Segmented, Select, SkeletonCards, SkeletonRows, Stat, Table, Td, Th, Tr,
} from '@/components/ui';
import { VerdictBadge } from '@/components/ResultPanel';

interface Submission {
  id: number; question: { id: number; title: string }; status: string; kind: 'practice' | 'exam';
  passed_count: number; total_count: number; execution_time_ms: number; memory_kb: number; submitted_at: string;
}

const VERDICTS = ['Accepted', 'Wrong Answer', 'Compilation Error', 'Runtime Error', 'Time Limit Exceeded', 'Memory Limit Exceeded', 'Internal Error'];
type Kind = 'all' | 'practice' | 'exam';

export default function Submissions() {
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [search, setSearch] = useState('');

  // The unfiltered list drives the summary; the status filter is applied by the server.
  const all = useQuery({ queryKey: ['my-submissions', ''], queryFn: () => api.get<Submission[]>('/api/submissions/mine/') });
  const filtered = useQuery({
    queryKey: ['my-submissions', status], enabled: !!status,
    queryFn: () => api.get<Submission[]>('/api/submissions/mine/', { status }),
  });
  const source = status ? filtered : all;

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (source.data ?? []).filter((s) => (kind === 'all' || s.kind === kind) && (!q || s.question.title.toLowerCase().includes(q)));
  }, [source.data, kind, search]);

  const total = all.data?.length ?? 0;
  const accepted = all.data?.filter((s) => s.status === 'Accepted').length ?? 0;
  const solved = new Set(all.data?.filter((s) => s.status === 'Accepted').map((s) => s.question.id)).size;
  const clear = () => { setStatus(''); setKind('all'); setSearch(''); };

  return (
    <Page>
      <PageHeader title="My Submissions" description="Every solution you have submitted, with its verdict and test-case results."
        actions={<Link to="/student/challenges"><Button variant="primary" icon={Code2}>Solve a challenge</Button></Link>} />

      {all.isLoading ? <SkeletonCards count={4} /> : all.data && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Submissions" value={total} icon={Send} hint={total >= 200 ? 'Showing your latest 200' : undefined} />
          <Stat label="Accepted" value={accepted} icon={CheckCircle2} tone="success" />
          <Stat label="Acceptance rate" value={total ? `${Math.round((accepted / total) * 100)}%` : '-'} icon={Percent} tone="accent" />
          <Stat label="Distinct problems solved" value={solved} icon={Code2} tone="info" />
        </div>
      )}

      <Card className="mt-6">
        <div className="flex flex-wrap items-center gap-3 border-b p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by problem..." className="w-full sm:w-64" />
          <Select aria-label="Verdict" value={status} onChange={(e) => setStatus(e.target.value)} className="w-full sm:w-52">
            <option value="">All verdicts</option>
            {VERDICTS.map((v) => <option key={v}>{v}</option>)}
          </Select>
          <Segmented<Kind> value={kind} onChange={setKind}
            options={[{ value: 'all', label: 'All' }, { value: 'practice', label: 'Practice' }, { value: 'exam', label: 'Examination' }]} />
        </div>

        {source.isLoading ? <SkeletonRows rows={8} />
          : source.isError || !source.data ? <ErrorState error={source.error} onRetry={() => source.refetch()} />
          : total === 0 && !status ? (
            <EmptyState icon={History} title="No submissions yet" description="Submit a solution to a coding challenge and it will be saved here."
              action={<Link to="/student/challenges"><Button variant="primary">Browse challenges</Button></Link>} />
          ) : rows.length === 0 ? (
            <EmptyState icon={SearchX} title="No submissions match these filters" action={<Button onClick={clear}>Clear filters</Button>} />
          ) : (
            <Table>
              <thead><tr><Th>Problem</Th><Th>Verdict</Th><Th>Test cases</Th><Th>Time</Th><Th>Memory</Th><Th>Type</Th><Th className="text-right">Submitted</Th></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <Tr key={s.id} onClick={() => navigate(`/student/submissions/${s.id}`)} tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/student/submissions/${s.id}`); }}>
                    <Td className="font-medium">{s.question.title}</Td>
                    <Td><VerdictBadge status={s.status} /></Td>
                    <Td className="tabular text-dim">{s.passed_count} / {s.total_count}</Td>
                    <Td className="tabular text-dim">{s.execution_time_ms ? `${s.execution_time_ms} ms` : '-'}</Td>
                    <Td className="tabular text-dim">{formatMemory(s.memory_kb)}</Td>
                    <Td><Badge tone={s.kind === 'exam' ? 'info' : 'neutral'}>{s.kind === 'exam' ? 'Examination' : 'Practice'}</Badge></Td>
                    <Td className="whitespace-nowrap text-right text-dim">{timeAgo(s.submitted_at)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
      </Card>
    </Page>
  );
}
