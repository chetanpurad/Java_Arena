import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { BarChart3, ClipboardList, Copy, Eye, MoreHorizontal, Pencil, Plus, Send, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { formatDate, formatDuration, num } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Button, Card, ConfirmDialog, EmptyState, IconButton, Menu, MenuItem, PageHeader, QueryState, SearchInput, SkeletonRows,
  Table, Tabs, Td, Th, Tr,
} from '@/components/ui';
import { audienceLabel, keys, KindBadge, PhaseBadge, type ExamDetail, type ExamListRow, type ExamPhase } from './assess/shared';

type Filter = 'all' | ExamPhase;

export default function Exams() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: keys.exams, queryFn: () => api.get<ExamListRow[]>('/api/exams/faculty/') });
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [toDelete, setToDelete] = useState<ExamListRow | null>(null);
  const [forceDelete, setForceDelete] = useState<{ exam: ExamListRow; message: string } | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: keys.exams });

  const publish = useMutation({
    mutationFn: ({ exam, publish: p }: { exam: ExamListRow; publish: boolean }) => api.post(`/api/exams/faculty/${exam.id}/publish/`, { publish: p }),
    onSuccess: (_d, v) => { toast.success(v.publish ? 'Examination published' : 'Examination moved back to draft'); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const duplicate = useMutation({
    mutationFn: async (exam: ExamListRow) => {
      const d = await api.get<ExamDetail>(`/api/exams/faculty/${exam.id}/`);
      return api.post<ExamDetail>('/api/exams/faculty/', {
        title: `${d.title} (copy)`.slice(0, 200), subject: d.subject, instructions: d.instructions, semester: d.semester, section: d.section,
        start_at: d.start_at, end_at: d.end_at, duration_minutes: d.duration_minutes, passing_marks: d.passing_marks,
        negative_marks: d.negative_marks, max_attempts: d.max_attempts, shuffle_questions: d.shuffle_questions,
        allow_review: d.allow_review, require_fullscreen: d.require_fullscreen, max_violations: d.max_violations,
        mcq_pick: d.mcq_pick, coding_pick: d.coding_pick, questions: d.questions.map((q) => ({ type: q.type, id: q.id, marks: q.marks })),
        student_ids: d.students.map((s) => s.id),
      });
    },
    onSuccess: (created) => { toast.success('Copy created as a draft'); refresh(); navigate(`/faculty/exams/${created.id}`); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const remove = useMutation({
    mutationFn: ({ exam, force }: { exam: ExamListRow; force: boolean }) => api.delete(`/api/exams/faculty/${exam.id}/`, force ? { force: 1 } : undefined),
    onSuccess: () => { toast.success('Examination deleted'); setToDelete(null); setForceDelete(null); refresh(); },
    onError: (e, v) => {
      if (e instanceof ApiError && e.status === 409 && !v.force) {
        setToDelete(null);
        setForceDelete({ exam: v.exam, message: e.message });
      } else toast.error(errorMessage(e));
    },
  });

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: 0, draft: 0, upcoming: 0, active: 0, completed: 0 };
    for (const e of query.data ?? []) { c.all++; c[e.phase]++; }
    return c;
  }, [query.data]);

  return (
    <Page wide>
      <PageHeader title="Examinations" description="Create, schedule and publish examinations (MCQ, coding or mixed)."
        actions={<Link to="/faculty/exams/new"><Button variant="primary" icon={Plus}>Create examination</Button></Link>} />
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <Tabs className="flex-1" value={filter} onChange={setFilter} tabs={[
          { value: 'all', label: 'All', count: counts.all }, { value: 'draft', label: 'Draft', count: counts.draft },
          { value: 'upcoming', label: 'Upcoming', count: counts.upcoming }, { value: 'active', label: 'Active', count: counts.active },
          { value: 'completed', label: 'Completed', count: counts.completed },
        ]} />
        <SearchInput value={search} onChange={setSearch} placeholder="Search examinations..." className="w-full sm:w-64" />
      </div>
      <Card className="overflow-hidden">
        <QueryState query={query} skeleton={<SkeletonRows rows={6} />}>
          {(exams) => {
            const s = search.trim().toLowerCase();
            const rows = exams.filter((e) => (filter === 'all' || e.phase === filter) && (!s || e.title.toLowerCase().includes(s)));
            if (exams.length === 0) {
              return <EmptyState icon={ClipboardList} title="No examinations yet" description="Create your first examination by choosing questions from the question bank and setting a schedule."
                action={<Link to="/faculty/exams/new"><Button variant="primary" icon={Plus}>Create examination</Button></Link>} />;
            }
            if (rows.length === 0) {
              return <EmptyState icon={ClipboardList} title="No examinations match" description="Try a different tab or search term."
                action={<Button onClick={() => { setFilter('all'); setSearch(''); }}>Clear filters</Button>} />;
            }
            return (
              <Table>
                <thead><tr>
                  <Th>Examination</Th><Th>Audience</Th><Th>Schedule</Th><Th className="text-right">Duration</Th><Th className="text-right">Marks</Th>
                  <Th className="text-right">Questions</Th><Th className="text-right">Attempts</Th><Th>Status</Th><Th className="w-12" />
                </tr></thead>
                <tbody>
                  {rows.map((e) => (
                    <Tr key={e.id} onClick={() => navigate(`/faculty/exams/${e.id}`)}>
                      <Td>
                        <div className="max-w-xs truncate font-medium">{e.title}</div>
                        <div className="mt-1 flex items-center gap-2"><KindBadge kind={e.kind} />{e.subject && <span className="text-xs text-dim">{e.subject}</span>}</div>
                      </Td>
                      <Td className="whitespace-nowrap text-dim">{audienceLabel(e)}</Td>
                      <Td className="whitespace-nowrap text-dim"><div>{formatDate(e.start_at)}</div><div className="text-faint">to {formatDate(e.end_at)}</div></Td>
                      <Td className="tabular whitespace-nowrap text-right">{formatDuration(e.duration_minutes)}</Td>
                      <Td className="tabular text-right">{num(e.total_marks)}</Td>
                      <Td className="tabular whitespace-nowrap text-right">{e.question_count}{e.pool_count > e.question_count && <span className="text-faint"> of {e.pool_count}</span>}</Td>
                      <Td className="tabular text-right">{e.attempt_count}</Td>
                      <Td><PhaseBadge phase={e.phase} /></Td>
                      <Td onClick={(ev) => ev.stopPropagation()}>
                        <Menu trigger={<IconButton icon={MoreHorizontal} label={`Actions for ${e.title}`} />}>
                          {(close) => (<>
                            <MenuItem icon={Pencil} onClick={() => { close(); navigate(`/faculty/exams/${e.id}`); }}>Edit</MenuItem>
                            <MenuItem icon={Eye} onClick={() => { close(); navigate(`/faculty/exams/${e.id}/preview`); }}>Preview</MenuItem>
                            <MenuItem icon={BarChart3} onClick={() => { close(); navigate(`/faculty/results/exams/${e.id}`); }}>Results</MenuItem>
                            <MenuItem icon={e.status === 'published' ? Undo2 : Send} disabled={publish.isPending}
                              onClick={() => { close(); publish.mutate({ exam: e, publish: e.status !== 'published' }); }}>
                              {e.status === 'published' ? 'Unpublish' : 'Publish'}
                            </MenuItem>
                            <MenuItem icon={Copy} disabled={duplicate.isPending} onClick={() => { close(); duplicate.mutate(e); }}>Duplicate</MenuItem>
                            <MenuItem icon={Trash2} danger onClick={() => { close(); setToDelete(e); }}>Delete</MenuItem>
                          </>)}
                        </Menu>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            );
          }}
        </QueryState>
      </Card>

      <ConfirmDialog open={!!toDelete} onClose={() => setToDelete(null)} danger confirmLabel="Delete examination" loading={remove.isPending}
        title="Delete this examination?" description={<>"{toDelete?.title}" will be permanently removed. This cannot be undone.</>}
        onConfirm={() => toDelete && remove.mutate({ exam: toDelete, force: false })} />
      <ConfirmDialog open={!!forceDelete} onClose={() => setForceDelete(null)} danger confirmLabel="Delete with all results" loading={remove.isPending}
        title="Students have attempted this examination"
        description={<>{forceDelete?.message} Every attempt, answer and score for "{forceDelete?.exam.title}" will be lost permanently.</>}
        onConfirm={() => forceDelete && remove.mutate({ exam: forceDelete.exam, force: true })} />
    </Page>
  );
}
