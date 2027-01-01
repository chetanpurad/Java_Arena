import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, ClipboardList, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth, type User } from '@/lib/auth';
import { formatDate, num, timeAgo } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Avatar, Badge, Button, Card, CardHeader, EmptyState, PageHeader, Pagination, QueryState, SearchInput, SkeletonRows, Table, Tabs, Td, Th, Tr,
} from '@/components/ui';
import { audienceLabel, keys, KindBadge, PhaseBadge, useDebounced, type ExamListRow, type Paged } from './assess/shared';

function ExamsTab() {
  const navigate = useNavigate();
  const query = useQuery({ queryKey: keys.exams, queryFn: () => api.get<ExamListRow[]>('/api/exams/faculty/') });
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Examination-wise results" description="Open an examination to see scores, question analysis and export reports." />
      <QueryState query={query} skeleton={<SkeletonRows rows={5} />}>
        {(all) => {
          const exams = all.filter((e) => e.status === 'published');
          if (exams.length === 0) {
            return <EmptyState icon={ClipboardList} title="No published examinations yet" description="Results appear here once an examination is published and students attempt it."
              action={<Link to="/faculty/exams"><Button variant="primary">Go to examinations</Button></Link>} />;
          }
          return (
            <Table>
              <thead><tr><Th>Examination</Th><Th>Audience</Th><Th>Window</Th><Th className="text-right">Total marks</Th><Th className="text-right">Attempts</Th><Th>Phase</Th><Th>Results</Th><Th className="w-10" /></tr></thead>
              <tbody>
                {exams.map((e) => (
                  <Tr key={e.id} onClick={() => navigate(`/faculty/results/exams/${e.id}`)}>
                    <Td><div className="max-w-xs truncate font-medium">{e.title}</div><div className="mt-1 flex items-center gap-2"><KindBadge kind={e.kind} />{e.subject && <span className="text-xs text-dim">{e.subject}</span>}</div></Td>
                    <Td className="whitespace-nowrap text-dim">{audienceLabel(e)}</Td>
                    <Td className="whitespace-nowrap text-dim">{formatDate(e.start_at)}<span className="text-faint"> to </span>{formatDate(e.end_at)}</Td>
                    <Td className="tabular text-right">{num(e.total_marks)}</Td>
                    <Td className="tabular text-right font-medium">{e.attempt_count}</Td>
                    <Td><PhaseBadge phase={e.phase} /></Td>
                    <Td><Badge tone={e.results_released ? 'success' : 'warning'}>{e.results_released ? (e.allow_review ? 'Released with review' : 'Released') : 'Hidden'}</Badge></Td>
                    <Td><ChevronRight className="h-4 w-4 text-faint" /></Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          );
        }}
      </QueryState>
    </Card>
  );
}

function StudentsTab() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);
  const params = { search: debounced, page: debounced === search ? page : 1, page_size: 15 };
  const query = useQuery({ queryKey: ['faculty', 'students', 'results', params], queryFn: () => api.get<Paged<User>>('/api/auth/students/', params), placeholderData: (prev) => prev });
  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <CardHeader title="Student-wise results" description="Open a student to see their coding submissions, examination history and topic performance."
          action={<SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Search name, USN or email..." className="w-64 max-w-full" />} />
        <QueryState query={query} skeleton={<SkeletonRows rows={6} />}>
          {(data) => data.results.length === 0
            ? <EmptyState icon={Users} title={debounced ? 'No students match your search' : 'No students registered yet'}
                description={debounced ? 'Try a different name, USN or email.' : 'Students appear here after they register or are added by faculty.'} />
            : (<>
              <Table>
                <thead><tr><Th>Student</Th><Th>USN</Th><Th>Sem / Sec</Th><Th>Status</Th><Th>Last seen</Th><Th className="w-10" /></tr></thead>
                <tbody>
                  {data.results.map((u) => (
                    <Tr key={u.id} onClick={() => navigate(`/faculty/students/${u.id}`)}>
                      <Td><div className="flex items-center gap-3"><Avatar name={u.full_name} />
                        <div className="min-w-0"><div className="truncate font-medium">{u.full_name}</div><div className="truncate text-xs text-faint">{u.email}</div></div></div></Td>
                      <Td className="tabular text-dim">{u.usn || '-'}</Td>
                      <Td className="tabular text-dim">{u.semester ?? '-'} / {u.section || '-'}</Td>
                      <Td><Badge tone={u.is_active ? 'success' : 'neutral'}>{u.is_active ? 'Active' : 'Inactive'}</Badge></Td>
                      <Td className="whitespace-nowrap text-dim">{u.last_seen_at ? timeAgo(u.last_seen_at) : 'Never'}</Td>
                      <Td><ChevronRight className="h-4 w-4 text-faint" /></Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={data.page} pageSize={data.page_size} count={data.count} onPage={setPage} />
            </>)}
        </QueryState>
      </Card>
    </div>
  );
}

export default function Results() {
  const examsOnly = !!useAuth().user?.exams_only;      // student pages also show coding practice
  const [params, setParams] = useSearchParams();
  const tab = !examsOnly && params.get('view') === 'students' ? 'students' : 'exams';
  return (
    <Page wide>
      <PageHeader title="Results" description="Examination-wise and student-wise results, with exportable reports." />
      {!examsOnly && <Tabs className="mb-5" value={tab} onChange={(v) => setParams(v === 'students' ? { view: 'students' } : {}, { replace: true })}
        tabs={[{ value: 'exams', label: 'Examinations' }, { value: 'students', label: 'Students' }]} />}
      {tab === 'exams' ? <ExamsTab /> : <StudentsTab />}
    </Page>
  );
}
