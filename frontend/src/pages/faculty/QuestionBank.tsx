import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Code2, Copy, Eye, EyeOff, FileSpreadsheet, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { cn, difficultyTone } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, PageHeader, Pagination, QueryState, SearchInput, Select, SkeletonRows,
  Table, Td, Th, Tr,
} from '@/components/ui';
import { BankTabs, DIFFICULTIES, InUseDialog, keys, useDebounced, useTopicOptions, type Mcq } from './assess/shared';
import { BulkBar, RowCheckbox, useSelection } from './assess/bulk';
import ImportMcqs, { useSubjects } from './assess/ImportMcqs';

const PAGE_SIZE = 25;

export default function QuestionBank() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { options: topics } = useTopicOptions();
  const [search, setSearch] = useState('');
  const examsOnly = !!useAuth().user?.exams_only;
  const subjects = useSubjects();
  const [subject, setSubject] = useState('');
  const [importing, setImporting] = useState(false);
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState<Mcq | null>(null);
  const [inUse, setInUse] = useState<{ mcq: Mcq; message: string } | null>(null);
  const debounced = useDebounced(search.trim());
  const filters = { search: debounced, subject, topic, difficulty, active: status };
  const filtered = !!(debounced || subject || topic || difficulty || status);

  const selection = useSelection(filters);

  useEffect(() => setPage(1), [debounced, subject, topic, difficulty, status]);

  const query = useQuery({
    queryKey: [...keys.mcq, 'list', filters],
    queryFn: () => api.get<Mcq[]>('/api/questions/faculty/mcq/', filters),
    placeholderData: keepPreviousData,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: keys.mcq });

  const toggle = useMutation({
    mutationFn: (m: Mcq) => api.patch<Mcq>(`/api/questions/faculty/mcq/${m.id}/`, { is_active: !m.is_active }),
    onSuccess: (m) => { toast.success(m.is_active ? 'Question activated' : 'Question deactivated'); setInUse(null); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const duplicate = useMutation({
    mutationFn: (m: Mcq) => api.post<Mcq>('/api/questions/faculty/mcq/', {
      subject: m.subject, statement: m.statement, code_snippet: m.code_snippet, explanation: m.explanation, difficulty: m.difficulty,
      topic: m.topic, allow_multiple: m.allow_multiple, is_active: m.is_active,
      options: m.options.map((o) => ({ text: o.text, is_correct: o.is_correct })),
    }),
    onSuccess: (copy) => {
      refresh();
      toast.success('Question duplicated', { action: { label: 'Edit copy', onClick: () => navigate(`/faculty/question-bank/${copy.id}`) } });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: (m: Mcq) => api.delete(`/api/questions/faculty/mcq/${m.id}/`),
    onSuccess: () => { toast.success('Question deleted'); setToDelete(null); refresh(); },
    onError: (e, m) => {
      setToDelete(null);
      if (e instanceof ApiError && e.status === 409) setInUse({ mcq: m, message: e.message });
      else toast.error(errorMessage(e));
    },
  });

  const summary = useMemo(() => {
    const rows = query.data ?? [];
    return {
      total: rows.length, active: rows.filter((r) => r.is_active).length,
      multiple: rows.filter((r) => r.allow_multiple).length,
    };
  }, [query.data]);

  const clear = () => { setSearch(''); setSubject(''); setTopic(''); setDifficulty(''); setStatus(''); };

  return (
    <Page>
      <PageHeader title="Question Bank" description={examsOnly ? 'Your multiple choice questions, in any subject.' : 'Multiple choice questions in any subject and coding problems.'}
        actions={<>
          <Button icon={FileSpreadsheet} onClick={() => setImporting(true)}>Upload Excel</Button>
          <Link to="/faculty/question-bank/new"><Button variant="primary" icon={Plus}>New MCQ</Button></Link>
        </>} />
      <BankTabs active="mcq" />

      <Card className="overflow-hidden">
        <div className={cn('grid gap-3 border-b p-4 sm:grid-cols-2', examsOnly ? 'lg:grid-cols-[minmax(0,1fr)_11rem_10rem_10rem]' : 'lg:grid-cols-[minmax(0,1fr)_10rem_12rem_9rem_9rem]')}>
          <SearchInput value={search} onChange={setSearch} placeholder="Search question statements..." />
          <Select aria-label="Filter by subject" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">All subjects</option>
            {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          {!examsOnly && <Select aria-label="Filter by topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">All topics</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </Select>}
          <Select aria-label="Filter by difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="">All difficulties</option>
            {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
          <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Any status</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </Select>
        </div>

        <QueryState query={query} skeleton={<SkeletonRows rows={8} />}>
          {(rows) => rows.length === 0 ? (
            filtered
              ? <EmptyState icon={ListChecks} title="No questions match these filters" description="Try a different search term or clear the filters."
                  action={<Button size="sm" onClick={clear}>Clear filters</Button>} />
              : <EmptyState icon={ListChecks} title="No multiple choice questions yet" description="Create your first question. It can then be added to any examination."
                  action={<Link to="/faculty/question-bank/new"><Button variant="primary" size="sm" icon={Plus}>New MCQ</Button></Link>} />
          ) : (<>
            <div className="tabular flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-subtle/40 px-5 py-2.5 text-[0.8125rem] text-dim">
              <span><span className="font-medium text-fg">{summary.total}</span> question{summary.total === 1 ? '' : 's'}{filtered ? ' match' : ''}</span>
              <span>{summary.active} active</span>
              <span>{summary.total - summary.active} inactive</span>
              <span>{summary.multiple} multiple-answer</span>
              {query.isFetching && <span className="text-faint">Updating...</span>}
            </div>
            <BulkBar url="/api/questions/faculty/mcq/bulk/" queryKey={keys.mcq} rows={rows} selection={selection} busy={query.isPlaceholderData} noun="question"
              words={{ activate: 'Activate', deactivate: 'Deactivate', activated: 'activated', deactivated: 'deactivated' }}
              deleteNote="This permanently removes the selected questions and their answer options." />
            <Table>
              <thead>
                <tr><Th className="w-px pr-0"><span className="sr-only">Select</span></Th><Th>Question</Th><Th>Subject</Th><Th>Difficulty</Th><Th>Type</Th><Th className="text-right">Options</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr>
              </thead>
              <tbody>
                {rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((m) => (
                  <Tr key={m.id} className={selection.ids.has(m.id) ? 'bg-accent-soft/40' : undefined}>
                    <Td className="w-px pr-0"><RowCheckbox checked={selection.ids.has(m.id)} onChange={() => selection.toggle(m.id)} label={m.statement} /></Td>
                    <Td className="max-w-md">
                      <div className="flex items-center gap-2">
                        <Link to={`/faculty/question-bank/${m.id}`} className="block min-w-0 truncate font-medium hover:text-accent-text hover:underline" title={m.statement}>{m.statement}</Link>
                        {m.code_snippet.trim() && <Badge className="shrink-0"><Code2 className="h-3 w-3" />code</Badge>}
                      </div>
                    </Td>
                    <Td className="max-w-[12rem] text-dim"><div className="truncate">{m.subject || '-'}</div>{m.topic_title && <div className="truncate text-xs text-faint">{m.topic_title}</div>}</Td>
                    <Td><Badge tone={difficultyTone(m.difficulty)}>{m.difficulty}</Badge></Td>
                    <Td className="whitespace-nowrap text-dim">{m.allow_multiple ? 'Multiple answer' : 'Single answer'}</Td>
                    <Td className="tabular text-right text-dim">{m.options.length}</Td>
                    <Td><Badge tone={m.is_active ? 'success' : 'neutral'} dot>{m.is_active ? 'Active' : 'Inactive'}</Badge></Td>
                    <Td className="whitespace-nowrap text-right">
                      <div className="inline-flex items-center">
                        <IconButton icon={Pencil} label="Edit question" onClick={() => navigate(`/faculty/question-bank/${m.id}`)} />
                        <IconButton icon={Copy} label="Duplicate question" disabled={duplicate.isPending} onClick={() => duplicate.mutate(m)} />
                        <IconButton icon={m.is_active ? EyeOff : Eye} label={m.is_active ? 'Deactivate question' : 'Activate question'}
                          disabled={toggle.isPending} onClick={() => toggle.mutate(m)} />
                        <IconButton icon={Trash2} label="Delete question" className="hover:text-danger" onClick={() => setToDelete(m)} />
                      </div>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={PAGE_SIZE} count={rows.length} onPage={setPage} />
          </>)}
        </QueryState>
      </Card>

      <ImportMcqs open={importing} onClose={() => setImporting(false)} defaultSubject={subject} />
      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} onConfirm={() => toDelete && remove.mutate(toDelete)}
        title="Delete this question?" danger confirmLabel="Delete" loading={remove.isPending}
        description={<>This permanently removes the question and its answer options. <span className="mt-2 block truncate font-medium text-fg">{toDelete?.statement}</span></>} />
      <InUseDialog message={inUse?.message ?? null} onClose={() => setInUse(null)} loading={toggle.isPending}
        onAlternative={inUse?.mcq.is_active ? () => inUse && toggle.mutate(inUse.mcq) : undefined} alternativeLabel="Deactivate instead" />
    </Page>
  );
}
