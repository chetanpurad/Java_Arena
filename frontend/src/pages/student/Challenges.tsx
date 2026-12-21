/**
 * Coding challenges, topic by topic. Each topic opens to show its challenges and carries a
 * progress bar; an overall bar at the top shows how much of the whole library is solved.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bug, CheckCircle2, ChevronDown, Circle, CircleDot, Code2, SearchX, Trophy } from 'lucide-react';
import { api } from '@/lib/api';
import { cn, difficultyTone } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, ProgressBar, SearchInput, Select, Skeleton } from '@/components/ui';

interface Problem {
  id: number; title: string; difficulty: 'Easy' | 'Medium' | 'Hard';
  topic: { id: number; title: string } | null;
  problem_type: 'program' | 'function'; status: 'solved' | 'attempted' | 'unsolved';
  /** 'debug' = the program is already written but has bugs to find and fix. */
  kind: 'code' | 'debug'; bug_count: number;
}
interface Library { results: Problem[]; solved_count: number; total_count: number }
interface Group { id: number; title: string; problems: Problem[]; solved: number; attempted: number }

const OPEN_KEY = 'javaarena:challenge-topics';

function StatusIcon({ status }: { status: Problem['status'] }) {
  if (status === 'solved') return <CheckCircle2 className="h-[1.125rem] w-[1.125rem] shrink-0 text-success" aria-label="Solved" />;
  if (status === 'attempted') return <CircleDot className="h-[1.125rem] w-[1.125rem] shrink-0 text-warning" aria-label="Attempted" />;
  return <Circle className="h-[1.125rem] w-[1.125rem] shrink-0 text-faint" aria-label="Not started" />;
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export default function Challenges() {
  const navigate = useNavigate();
  const library = useQuery({ queryKey: ['problems'], queryFn: () => api.get<Library>('/api/questions/problems/') });
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');
  const [open, setOpen] = useState<Set<number> | null>(null);

  // Topics arrive in syllabus order; group the challenges under them.
  const groups = useMemo<Group[]>(() => {
    const map = new Map<number, Group>();
    for (const p of library.data?.results ?? []) {
      const id = p.topic?.id ?? 0;
      if (!map.has(id)) map.set(id, { id, title: p.topic?.title ?? 'Other challenges', problems: [], solved: 0, attempted: 0 });
      const g = map.get(id)!;
      g.problems.push(p);
      if (p.status === 'solved') g.solved += 1;
      else if (p.status === 'attempted') g.attempted += 1;
    }
    return [...map.values()];
  }, [library.data]);

  // First visit: open the first topic that is not finished yet. Afterwards remember what was open.
  useEffect(() => {
    if (open !== null || !groups.length) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(OPEN_KEY) || 'null');
      if (Array.isArray(saved)) return setOpen(new Set(saved));
    } catch { /* ignore */ }
    const next = groups.find((g) => g.solved < g.problems.length) ?? groups[0];
    setOpen(new Set([next.id]));
  }, [groups, open]);

  const toggle = (id: number) => {
    setOpen((current) => {
      const next = new Set(current ?? []);
      if (next.has(id)) next.delete(id); else next.add(id);
      try { sessionStorage.setItem(OPEN_KEY, JSON.stringify([...next])); } catch { /* ignore */ }
      return next;
    });
  };

  const filtering = !!(search.trim() || difficulty || status || kind);
  const matches = (p: Problem) =>
    (!search.trim() || p.title.toLowerCase().includes(search.trim().toLowerCase())) &&
    (!difficulty || p.difficulty === difficulty) &&
    (!kind || p.kind === kind) &&
    (!status || (status === 'unsolved' ? p.status !== 'solved' : p.status === status));
  const visible = groups.map((g) => ({ ...g, shown: g.problems.filter(matches) })).filter((g) => g.shown.length > 0);
  const clear = () => { setSearch(''); setDifficulty(''); setStatus(''); setKind(''); };

  if (library.isLoading) {
    return <Page><Skeleton className="h-8 w-64" /><Skeleton className="mt-6 h-24 w-full rounded-xl" />
      <div className="mt-6 space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}</div></Page>;
  }
  if (library.isError || !library.data) return <Page><ErrorState error={library.error} onRetry={() => library.refetch()} /></Page>;

  const { solved_count: solved, total_count: total } = library.data;
  const topicsDone = groups.filter((g) => g.solved === g.problems.length).length;
  const hunts = library.data.results.filter((p) => p.kind === 'debug');
  const squashed = hunts.filter((p) => p.status === 'solved').length;

  return (
    <Page>
      <PageHeader title="Coding Challenges" description="Work through the topics in order. Open a topic to see its challenges." />

      {total === 0 ? (
        <Card><EmptyState icon={Code2} title="No challenges yet" description="Your faculty hasn't published any coding challenges yet. Check back soon." /></Card>
      ) : (
        <>
          <Card className="p-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold"><Trophy className="h-4 w-4 text-accent-text" />Overall progress</div>
                <div className="tabular mt-2 text-[2rem] font-extrabold leading-none tracking-tight">{solved}<span className="text-base font-normal text-faint"> / {total} challenges solved</span></div>
              </div>
              <div className="tabular text-right text-sm text-dim">
                <div className="text-2xl font-semibold text-fg">{pct(solved, total)}%</div>
                {topicsDone} of {groups.length} topics completed
                {hunts.length > 0 && <div className="mt-0.5 flex items-center justify-end gap-1"><Bug className="h-3.5 w-3.5 text-warning" />{squashed} of {hunts.length} bug hunts solved</div>}
              </div>
            </div>
            <ProgressBar value={pct(solved, total)} className="mt-4 h-2.5" tone={solved === total ? 'success' : 'accent'} />
          </Card>

          <div className="mt-6 flex flex-wrap items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Search challenges..." className="w-full sm:w-64" />
            <Select aria-label="Filter by difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="w-auto">
              <option value="">All levels</option><option value="Easy">Easy</option><option value="Medium">Medium</option><option value="Hard">Hard</option>
            </Select>
            <Select aria-label="Filter by type" value={kind} onChange={(e) => setKind(e.target.value)} className="w-auto">
              <option value="">All types</option><option value="code">Write the code</option><option value="debug">Debug the code</option>
            </Select>
            <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} className="w-auto">
              <option value="">All</option><option value="unsolved">Not solved</option><option value="attempted">Attempted</option><option value="solved">Solved</option>
            </Select>
            {filtering && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
          </div>

          {visible.length === 0 ? (
            <Card className="mt-4"><EmptyState icon={SearchX} title="No challenges match" description="Try a different search or filter." action={<Button onClick={clear}>Clear filters</Button>} /></Card>
          ) : (
            <ol className="stagger mt-4 space-y-3">
              {visible.map((g) => {
                const number = groups.findIndex((x) => x.id === g.id) + 1;
                const done = g.solved === g.problems.length;
                const expanded = filtering || !!open?.has(g.id);
                const percent = pct(g.solved, g.problems.length);
                return (
                  <li key={g.id}>
                    <Card className="overflow-hidden">
                      <button type="button" onClick={() => toggle(g.id)} aria-expanded={expanded} aria-controls={`topic-${g.id}`}
                        className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-subtle/50">
                        <span className={cn('tabular grid h-9 w-9 shrink-0 place-items-center rounded-full border text-sm font-semibold',
                          done ? 'border-success/40 bg-success-soft text-success' : 'border-strong bg-subtle text-dim')}>
                          {done ? <CheckCircle2 className="pop h-5 w-5" /> : number}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-[0.95rem] font-semibold">{g.title}</span>
                            {done ? <Badge tone="success">Completed</Badge> : g.solved + g.attempted > 0 ? <Badge tone="accent">In progress</Badge> : null}
                          </span>
                          <span className="mt-2 flex items-center gap-3">
                            <ProgressBar value={percent} tone={done ? 'success' : 'accent'} className="h-2 max-w-md flex-1" />
                            <span className="tabular shrink-0 text-xs text-dim">{g.solved} / {g.problems.length} solved - {percent}%</span>
                          </span>
                        </span>
                        <ChevronDown className={cn('h-5 w-5 shrink-0 text-faint transition-transform', expanded && 'rotate-180')} />
                      </button>
                      {expanded && (
                        <ul id={`topic-${g.id}`} className="stagger border-t">
                          {g.shown.map((p, i) => (
                            <li key={p.id} className="border-b last:border-b-0">
                              <button type="button" onClick={() => navigate(`/student/challenges/${p.id}`)}
                                className="row-hover flex w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/60">
                                <StatusIcon status={p.status} />
                                <span className="tabular w-6 shrink-0 text-xs text-faint">{g.problems.indexOf(p) + 1 || i + 1}.</span>
                                <span className="row-title min-w-0 flex-1 truncate text-sm font-medium">{p.title}</span>
                                {p.kind === 'debug' && (
                                  <Badge tone="warning" className="hidden sm:inline-flex"><Bug className="h-3 w-3" />
                                    {p.bug_count > 0 ? `${p.bug_count} ${p.bug_count === 1 ? 'bug' : 'bugs'}` : 'Debug'}</Badge>
                                )}
                                {p.problem_type === 'function' && <Badge tone="info" className="hidden sm:inline-flex">Method</Badge>}
                                <Badge tone={difficultyTone(p.difficulty)}>{p.difficulty}</Badge>
                                <span className={cn('hidden w-24 shrink-0 text-right text-xs font-medium md:block',
                                  p.status === 'solved' ? 'text-success' : p.status === 'attempted' ? 'text-warning' : 'text-accent-text')}>
                                  {p.kind === 'debug'
                                    ? (p.status === 'solved' ? 'Fixed' : p.status === 'attempted' ? 'Keep hunting' : 'Find the bugs')
                                    : (p.status === 'solved' ? 'Solved' : p.status === 'attempted' ? 'Try again' : 'Solve')}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </Card>
                  </li>
                );
              })}
            </ol>
          )}
        </>
      )}
    </Page>
  );
}
