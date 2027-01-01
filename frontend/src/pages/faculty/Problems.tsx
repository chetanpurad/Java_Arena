import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Code2, Eye, EyeOff, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { difficultyTone } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, PageHeader, Pagination, ProgressBar, QueryState, SearchInput, Select,
  SkeletonRows, Table, Td, Th, Tr,
} from '@/components/ui';
import {
  BankTabs, DIFFICULTIES, InUseDialog, keys, useDebounced, useTopicOptions, type CodingProblem,
} from './assess/shared';
import { BulkBar, RowCheckbox, useSelection } from './assess/bulk';

const PAGE_SIZE = 25;

export default function Problems() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { options: topics } = useTopicOptions();
  const [search, setSearch] = useState('');
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState<CodingProblem | null>(null);
  const [inUse, setInUse] = useState<{ problem: CodingProblem; message: string } | null>(null);
  const debounced = useDebounced(search.trim());
  const filters = { search: debounced, topic, difficulty, active: status };
  const filtered = !!(debounced || topic || difficulty || status);

  const selection = useSelection(filters);

  useEffect(() => setPage(1), [debounced, topic, difficulty, status]);

  const query = useQuery({
    queryKey: [...keys.coding, 'list', filters],
    queryFn: () => api.get<CodingProblem[]>('/api/questions/faculty/coding/', filters),
    placeholderData: keepPreviousData,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: keys.coding });

  const toggle = useMutation({
    mutationFn: (p: CodingProblem) => api.patch<CodingProblem>(`/api/questions/faculty/coding/${p.id}/`, { is_active: !p.is_active }),
    onSuccess: (p) => { toast.success(p.is_active ? 'Problem published' : 'Problem unpublished'); setInUse(null); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (p: CodingProblem) => api.delete(`/api/questions/faculty/coding/${p.id}/`),
    onSuccess: () => { toast.success('Problem deleted'); setToDelete(null); refresh(); },
    onError: (e, p) => {
      setToDelete(null);
      if (e instanceof ApiError && e.status === 409) setInUse({ problem: p, message: e.message });
      else toast.error(errorMessage(e));
    },
  });

  const summary = useMemo(() => {
    const rows = query.data ?? [];
    return {
      total: rows.length, published: rows.filter((r) => r.is_active).length,
      library: rows.filter((r) => r.is_active && r.in_library).length,
      fn: rows.filter((r) => r.driver_code.trim()).length,
    };
  }, [query.data]);

  const clear = () => { setSearch(''); setTopic(''); setDifficulty(''); setStatus(''); };

  return (
    <Page wide>
      <PageHeader title="Coding Problems" description="Java problems judged automatically against public and hidden test cases."
        actions={<Link to="/faculty/problems/new"><Button variant="primary" icon={Plus}>New coding problem</Button></Link>} />
      <BankTabs active="coding" />

      <div className="space-y-6">
        <Card className="overflow-hidden">
          <div className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_14rem_10rem_10rem]">
            <SearchInput value={search} onChange={setSearch} placeholder="Search problems..." />
            <Select aria-label="Filter by topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">All topics</option>
              {topics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </Select>
            <Select aria-label="Filter by difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="">All difficulties</option>
              {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
            <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">Any status</option>
              <option value="true">Published</option>
              <option value="false">Hidden</option>
            </Select>
          </div>

          <QueryState query={query} skeleton={<SkeletonRows rows={8} />}>
            {(rows) => rows.length === 0 ? (
              filtered
                ? <EmptyState icon={Code2} title="No problems match these filters" description="Try a different search term or clear the filters."
                    action={<Button size="sm" onClick={clear}>Clear filters</Button>} />
                : <EmptyState icon={Code2} title="No coding problems yet" description="Create a problem with sample and hidden test cases. Students can then solve it in the online Java editor."
                    action={<Link to="/faculty/problems/new"><Button variant="primary" size="sm" icon={Plus}>New coding problem</Button></Link>} />
            ) : (<>
              <div className="tabular flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-subtle/40 px-5 py-2.5 text-[0.8125rem] text-dim">
                <span><span className="font-medium text-fg">{summary.total}</span> problem{summary.total === 1 ? '' : 's'}{filtered ? ' match' : ''}</span>
                <span>{summary.published} published</span>
                <span>{summary.library} in practice library</span>
                <span>{summary.fn} function-style</span>
                {query.isFetching && <span className="text-faint">Updating...</span>}
              </div>
              <BulkBar url="/api/questions/faculty/coding/bulk/" queryKey={keys.coding} rows={rows} selection={selection} busy={query.isPlaceholderData} noun="problem"
                words={{ activate: 'Publish', deactivate: 'Unpublish', activated: 'published', deactivated: 'unpublished' }}
                deleteNote="This permanently removes the selected problems, their test cases and all student submissions for them." />
              <Table>
                <thead>
                  <tr>
                    <Th className="w-px pr-0"><span className="sr-only">Select</span></Th><Th>Problem</Th><Th>Topic</Th><Th>Difficulty</Th><Th>Test cases</Th>
                    <Th>Type</Th><Th>Status</Th><Th className="text-right">Actions</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((p) => {
                    return (
                      <Tr key={p.id} className={selection.ids.has(p.id) ? 'bg-accent-soft/40' : undefined}>
                        <Td className="w-px pr-0"><RowCheckbox checked={selection.ids.has(p.id)} onChange={() => selection.toggle(p.id)} label={p.title} /></Td>
                        <Td className="max-w-xs">
                          <Link to={`/faculty/problems/${p.id}`} className="block truncate font-medium hover:text-accent-text hover:underline" title={p.title}>{p.title}</Link>
                          {p.kind === 'debug' && <Badge tone="warning" className="mt-1">Debug the code{p.bug_count > 0 ? ` - ${p.bug_count} ${p.bug_count === 1 ? 'bug' : 'bugs'}` : ''}</Badge>}
                        </Td>
                        <Td className="max-w-[11rem] truncate text-dim">{p.topic_title || '-'}</Td>
                        <Td><Badge tone={difficultyTone(p.difficulty)}>{p.difficulty}</Badge></Td>
                        <Td className="tabular whitespace-nowrap text-dim">
                          {p.stats.test_cases ?? p.test_cases.length} total
                          <span className="ml-2 inline-flex items-center gap-1 text-faint"><Lock className="h-3 w-3" />{p.stats.hidden ?? p.test_cases.filter((c) => c.is_hidden).length}</span>
                        </Td>
                        <Td className="whitespace-nowrap text-dim">{p.driver_code.trim() ? 'Function-style' : 'Full program'}</Td>
                        <Td>
                          <div className="flex flex-wrap gap-1">
                            <Badge tone={p.is_active ? 'success' : 'neutral'} dot>{p.is_active ? 'Published' : 'Hidden'}</Badge>
                            {!p.in_library && <Badge tone="info">Exam only</Badge>}
                          </div>
                        </Td>
                        <Td className="whitespace-nowrap text-right">
                          <div className="inline-flex items-center">
                            <IconButton icon={Pencil} label="Edit problem" onClick={() => navigate(`/faculty/problems/${p.id}`)} />
                            <IconButton icon={p.is_active ? EyeOff : Eye} label={p.is_active ? 'Unpublish problem' : 'Publish problem'}
                              disabled={toggle.isPending} onClick={() => toggle.mutate(p)} />
                            <IconButton icon={Trash2} label="Delete problem" className="hover:text-danger" onClick={() => setToDelete(p)} />
                          </div>
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
              <Pagination page={page} pageSize={PAGE_SIZE} count={rows.length} onPage={setPage} />
            </>)}
          </QueryState>
        </Card>

      </div>

      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} onConfirm={() => toDelete && remove.mutate(toDelete)}
        title="Delete this problem?" danger confirmLabel="Delete" loading={remove.isPending}
        description={<>This permanently removes <span className="font-medium text-fg">{toDelete?.title}</span>, its test cases and all student submissions for it.</>} />
      <InUseDialog message={inUse?.message ?? null} onClose={() => setInUse(null)} loading={toggle.isPending}
        onAlternative={inUse?.problem.is_active ? () => inUse && toggle.mutate(inUse.problem) : undefined} alternativeLabel="Unpublish instead" />
    </Page>
  );
}
