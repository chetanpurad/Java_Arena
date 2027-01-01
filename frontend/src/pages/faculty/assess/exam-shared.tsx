/** Building blocks used only by the examination editor / results pages. */
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, FileSpreadsheet, ListChecks, PenLine, Plus, RefreshCw, Users } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth, type User } from '@/lib/auth';
import { difficultyTone, SECTIONS, SEMESTERS } from '@/lib/utils';
import { Badge, Button, Card, CardHeader, Checkbox, EmptyState, IconButton, Modal, QueryState, SearchInput, Select, SkeletonRows, Tabs } from '@/components/ui';
import {
  DIFFICULTIES, keys, useDebounced, useTopicOptions, type CodingProblem, type Difficulty, type Mcq, type Paged, type StudentRef,
} from './shared';

import ImportMcqs, { useSubjects, type ImportedMcq } from './ImportMcqs';

export interface PickedQuestion {
  key: string; type: 'mcq' | 'coding'; id: number; marks: string; title: string; difficulty: Difficulty;
  topic: { id: number; title: string } | null;
}

/** Browse the question bank and add questions to an examination. */
export function QuestionPicker({ selected, onAdd, subject: examSubject }: { selected: PickedQuestion[]; onAdd: (...q: Omit<PickedQuestion, 'key'>[]) => void; subject: string }) {
  const examsOnly = !!useAuth().user?.exams_only;
  const subjects = useSubjects();
  const [subject, setSubject] = useState('');
  const [importing, setImporting] = useState(false);
  const [tab, setTab] = useState<'mcq' | 'coding'>('mcq');
  const [search, setSearch] = useState('');
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const debounced = useDebounced(search);
  const topics = useTopicOptions();
  const params = { search: debounced, topic, difficulty, ...(tab === 'mcq' ? { subject } : {}) };
  const mcqs = useQuery({
    queryKey: [...keys.mcq, 'picker', params], enabled: tab === 'mcq', refetchOnWindowFocus: 'always',
    queryFn: () => api.get<Mcq[]>('/api/questions/faculty/mcq/', params),
  });
  const coding = useQuery({
    queryKey: [...keys.coding, 'picker', params], enabled: tab === 'coding', refetchOnWindowFocus: 'always',
    queryFn: () => api.get<CodingProblem[]>('/api/questions/faculty/coding/', params),
  });
  const has = (type: 'mcq' | 'coding', id: number) => selected.some((s) => s.type === type && s.id === id);

  const addImported = (rows: ImportedMcq[]) => onAdd(...rows.filter((q) => q.id && !has('mcq', q.id))
    .map((q) => ({ type: 'mcq' as const, id: q.id!, title: q.statement, difficulty: q.difficulty, marks: q.marks, topic: null })));
  const waiting = tab === 'mcq' ? (mcqs.data ?? []).filter((q) => q.is_active && !has('mcq', q.id)) : [];

  const row = (type: 'mcq' | 'coding', id: number, title: string, diff: Difficulty, topicTitle: string | null, topicId: number | null, inactive: boolean) => {
    const added = has(type, id);
    return (
      <li key={`${type}-${id}`} className="flex items-center gap-3 px-5 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm">{title}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-faint">
            <Badge tone={difficultyTone(diff)}>{diff}</Badge>
            {topicTitle && <span className="truncate">- {topicTitle}</span>}
            {inactive && <Badge tone="warning">Inactive</Badge>}
          </div>
        </div>
        <Button size="sm" variant={added ? 'ghost' : 'secondary'} icon={added ? Check : Plus} disabled={added}
          onClick={() => onAdd({ type, id, title, difficulty: diff, marks: '', topic: topicId && topicTitle ? { id: topicId, title: topicTitle } : null })}>
          {added ? 'Added' : 'Add'}
        </Button>
      </li>
    );
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader title="Question bank" description="Press Add to put a question into this examination."
        className="flex-wrap" action={<div className="flex flex-wrap items-center gap-1.5">
          <IconButton icon={RefreshCw} label="Show newly written questions" onClick={() => { mcqs.refetch(); coding.refetch(); }} />
          <a href={tab === 'mcq' ? '/faculty/question-bank/new' : '/faculty/problems/new'} target="_blank" rel="noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-strong px-3 text-[0.8125rem] font-semibold hover:bg-subtle">
            <PenLine className="h-4 w-4" />{tab === 'mcq' ? 'Write a new MCQ' : 'Write a new coding question'}</a>
          {tab === 'mcq' && <Button size="sm" variant="primary" icon={FileSpreadsheet} onClick={() => setImporting(true)}>Upload Excel</Button>}
        </div>} />
      <ImportMcqs open={importing} onClose={() => setImporting(false)} defaultSubject={examSubject || subject} onAdded={addImported} />
      <div className="space-y-3 border-b px-5 py-3">
        {!examsOnly && <Tabs value={tab} onChange={setTab} tabs={[{ value: 'mcq', label: 'MCQ' }, { value: 'coding', label: 'Coding questions' }]} />}
        <div className="grid gap-2 sm:grid-cols-2">
          <SearchInput value={search} onChange={setSearch} placeholder="Search questions..." />
          {tab === 'mcq' && <Select value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Filter by subject">
            <option value="">All subjects</option>
            {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>}
          {!examsOnly && <Select value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Filter by topic">
            <option value="">All topics</option>
            {topics.options.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </Select>}
          <Select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} aria-label="Filter by difficulty">
            <option value="">All difficulties</option>
            {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
          </Select>
        </div>
      </div>
      {waiting.length > 1 && (
        <div className="flex items-center justify-between gap-3 border-b bg-subtle/40 px-5 py-2 text-sm text-dim">
          <span>{waiting.length} questions in this list</span>
          <Button size="sm" icon={Plus} onClick={() => onAdd(...waiting.map((q) => ({ type: 'mcq' as const, id: q.id, title: q.statement, difficulty: q.difficulty, marks: '', topic: q.topic && q.topic_title ? { id: q.topic, title: q.topic_title } : null })))}>Add all</Button>
        </div>
      )}
      <div className="max-h-[26rem] overflow-y-auto">
        {tab === 'mcq' ? (
          <QueryState query={mcqs} skeleton={<SkeletonRows rows={4} />}>
            {(rows) => rows.length === 0
              ? <EmptyState icon={ListChecks} title="No MCQs found" description="Adjust the filters or create questions in the question bank first." />
              : <ul className="divide-y divide-border">{rows.map((q) => row('mcq', q.id, q.statement, q.difficulty, q.topic_title ?? (q.subject || null), q.topic, !q.is_active))}</ul>}
          </QueryState>
        ) : (
          <QueryState query={coding} skeleton={<SkeletonRows rows={4} />}>
            {(rows) => rows.length === 0
              ? <EmptyState icon={ListChecks} title="No coding problems found" description="Adjust the filters or create coding problems first." />
              : <ul className="divide-y divide-border">{rows.map((q) => row('coding', q.id, q.title, q.difficulty, q.topic_title, q.topic, false))}</ul>}
          </QueryState>
        )}
      </div>
    </Card>
  );
}

/** Modal to pick specific students for an examination. */
export function StudentPicker({ open, onClose, selected, onChange, defaultSemester, defaultSection }: {
  open: boolean; onClose: () => void; selected: StudentRef[]; onChange: (s: StudentRef[]) => void;
  defaultSemester: string; defaultSection: string;
}) {
  const [search, setSearch] = useState('');
  const [semester, setSemester] = useState(defaultSemester);
  const [section, setSection] = useState(defaultSection);
  const debounced = useDebounced(search);
  const params = { search: debounced, semester, section, status: 'active', page_size: 100 };
  const query = useQuery({
    queryKey: ['faculty', 'students', 'picker', params], enabled: open,
    queryFn: () => api.get<Paged<User>>('/api/auth/students/', params),
  });
  const ids = new Set(selected.map((s) => s.id));
  const toggle = (u: User) => onChange(ids.has(u.id) ? selected.filter((s) => s.id !== u.id) : [...selected, { id: u.id, full_name: u.full_name, usn: u.usn }]);

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Select students"
      description="When specific students are selected, only they can take this examination."
      footer={<>
        <span className="tabular mr-auto text-sm text-dim">{selected.length} selected</span>
        {selected.length > 0 && <Button variant="ghost" onClick={() => onChange([])}>Clear all</Button>}
        <Button variant="primary" onClick={onClose}>Done</Button>
      </>}>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem]">
        <SearchInput value={search} onChange={setSearch} placeholder="Search by name, USN or email..." />
        <Select value={semester} onChange={(e) => setSemester(e.target.value)} aria-label="Semester">
          <option value="">Any semester</option>{SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
        </Select>
        <Select value={section} onChange={(e) => setSection(e.target.value)} aria-label="Section">
          <option value="">Any section</option>{SECTIONS.map((s) => <option key={s} value={s}>Section {s}</option>)}
        </Select>
      </div>
      <div className="mt-3 max-h-80 overflow-y-auto rounded-lg border">
        <QueryState query={query} skeleton={<SkeletonRows rows={5} />}>
          {(data) => data.results.length === 0
            ? <EmptyState icon={Users} title="No students found" description="Try a different search or filter." />
            : (<>
              <ul className="divide-y divide-border">
                {data.results.map((u) => (
                  <li key={u.id} className="px-4 py-2.5">
                    <Checkbox className="flex w-full" checked={ids.has(u.id)} onChange={() => toggle(u)}
                      label={<span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-medium">{u.full_name}</span>
                        <span className="tabular text-xs text-faint">{u.usn || u.email} - Sem {u.semester ?? '-'} / {u.section || '-'}</span>
                      </span>} />
                  </li>
                ))}
              </ul>
              {data.count > data.results.length && (
                <p className="border-t px-4 py-2 text-xs text-faint">Showing the first {data.results.length} of {data.count} students. Search to narrow the list.</p>
              )}
            </>)}
        </QueryState>
      </div>
    </Modal>
  );
}

/** "62%" helper for score / total decimal strings. */
export function scorePercent(score: string | number, total: string | number) {
  const t = Number(total);
  return t > 0 ? Math.round((Number(score) / t) * 1000) / 10 : 0;
}
