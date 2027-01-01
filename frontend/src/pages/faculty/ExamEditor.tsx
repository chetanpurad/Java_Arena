/**
 * Create / edit an examination, one small step at a time. What can be wrong in each step is decided in
 * assess/exam-check.ts; a mistake is shown when the faculty member tries to leave its step, next to the field it is in.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BarChart3, Check, CheckCircle2, CircleAlert, Eye, ListChecks, Pencil, Send, Undo2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import type { User } from '@/lib/auth';
import { cn, difficultyTone, formatDate, formatDuration, fromLocalInput, num, SECTIONS, SEMESTERS, toLocalInput } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Alert, Badge, Button, Card, EmptyState, ErrorState, Field, IconButton, Input, PageHeader, Select, Skeleton, Switch, Textarea,
} from '@/components/ui';
import { audienceLabel, fieldErrors, keys, newKey, PhaseBadge, StickyBar, TypeBadge, useUnsavedWarning, type ExamDetail, type Paged, type StudentRef } from './assess/shared';
import { SubjectInput } from './assess/ImportMcqs';
import { QuestionPicker, StudentPicker, type PickedQuestion } from './assess/exam-shared';
import { checkExam, FIELD_NAME, hasMarks, LAST_STEP, stepOf, STEPS, windowText, type ExamForm as FormState } from './assess/exam-check';

function defaults(): FormState {
  const start = new Date(Date.now() + 24 * 3600 * 1000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 2 * 3600 * 1000);
  return {
    title: '', subject: '', instructions: '', semester: '', section: '', start_at: toLocalInput(start.toISOString()), end_at: toLocalInput(end.toISOString()),
    duration_minutes: '60', max_attempts: '1', passing_marks: '0', negative_marks: '0', shuffle_questions: false, allow_review: false, require_fullscreen: true, max_violations: '1', mcq_pick: '', coding_pick: '',
  };
}

function fromDetail(d: ExamDetail): FormState {
  return {
    title: d.title, subject: d.subject, instructions: d.instructions, semester: d.semester ? String(d.semester) : '', section: d.section || '',
    start_at: toLocalInput(d.start_at), end_at: toLocalInput(d.end_at), duration_minutes: String(d.duration_minutes),
    max_attempts: String(d.max_attempts), passing_marks: num(d.passing_marks), negative_marks: num(d.negative_marks),
    shuffle_questions: d.shuffle_questions, allow_review: d.allow_review,
    require_fullscreen: d.require_fullscreen, max_violations: String(d.max_violations),
    mcq_pick: d.mcq_pick ? String(d.mcq_pick) : '', coding_pick: d.coding_pick ? String(d.coding_pick) : '',
  };
}

/** Progress through the steps. A step shows a tick when it is fine and a red mark when something in it must be fixed. */
function Stepper({ step, seen, problems, onGo }: { step: number; seen: Set<number>; problems: number[]; onGo: (i: number) => void }) {
  // On a phone the steps do not fit: keep the current one in view.
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const now = bar.current?.children[step] as HTMLElement | undefined;
    if (bar.current && now) bar.current.scrollTo({ left: now.offsetLeft - (bar.current.clientWidth - now.offsetWidth) / 2, behavior: 'smooth' });
  }, [step]);
  return (
    <nav ref={bar} aria-label="Steps" className="relative mb-6 flex gap-1.5 overflow-x-auto pb-2">
      {STEPS.map((s, i) => {
        const wrong = seen.has(i) && problems[i] > 0;
        const done = seen.has(i) && !wrong && i !== LAST_STEP;
        return (
          <button key={s.id} type="button" onClick={() => onGo(i)} aria-current={i === step ? 'step' : undefined}
            className={cn('flex shrink-0 items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 text-[0.8125rem] font-semibold transition-colors',
              i === step ? 'border-accent bg-accent-soft text-fg' : 'border-ink bg-surface text-dim hover:text-fg', wrong && 'border-danger/60 text-danger')}>
            <span className={cn('grid h-6 w-6 place-items-center rounded-full text-xs', wrong ? 'bg-danger text-[#2a0606]' : i === step ? 'grad text-accent-fg' : done ? 'bg-success-soft text-success' : 'bg-muted text-dim')}>
              {wrong ? '!' : done && i !== step ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
            </span>
            {s.label}{wrong && <span className="sr-only"> (needs fixing)</span>}
          </button>
        );
      })}
    </nav>
  );
}

/** One line of the final check, with the way back to the step it was entered in. */
function Row({ label, children, wrong, onEdit }: { label: string; children: ReactNode; wrong?: string[]; onEdit: () => void }) {
  return (
    <div className={cn('flex items-start gap-4 px-5 py-3.5', wrong?.length && 'bg-danger-soft/40')}>
      {wrong?.length ? <CircleAlert className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden /> : <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden />}
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-faint">{label}</div>
        <div className="text-sm">{children}</div>
        {wrong?.map((w) => <div key={w} className="mt-1 text-[0.8125rem] font-medium text-danger">{w}</div>)}
      </div>
      <Button size="sm" variant={wrong?.length ? 'danger' : 'ghost'} icon={Pencil} onClick={onEdit}>{wrong?.length ? 'Fix this' : 'Change'}</Button>
    </div>
  );
}

export default function ExamEditor() {
  const { id } = useParams();
  const isNew = !id;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: keys.exam(id ?? 'new'), enabled: !isNew, queryFn: () => api.get<ExamDetail>(`/api/exams/faculty/${id}/`) });

  const [form, setForm] = useState<FormState>(defaults);
  const [questions, setQuestions] = useState<PickedQuestion[]>([]);
  const [students, setStudents] = useState<StudentRef[]>([]);
  const [dirty, setDirty] = useState(false);
  const [pickStudents, setPickStudents] = useState(false);
  const [bulk, setBulk] = useState({ mcq: '', coding: '' });
  useUnsavedWarning(dirty);

  // The step is in the address, so a refresh or the browser's Back button keeps the place.
  const [params, setParams] = useSearchParams();
  const step = Math.min(LAST_STEP, Math.max(0, (Number(params.get('step')) || 1) - 1));
  const [backwards, setBackwards] = useState(false);
  /** Steps the faculty member has tried to leave: only there are mistakes pointed out. */
  const [seen, setSeen] = useState<Set<number>>(new Set());
  const [refused, setRefused] = useState<Record<string, string>>({});      // what the server did not accept
  const panel = useRef<HTMLDivElement>(null);

  const load = (d: ExamDetail) => {
    setForm(fromDetail(d));
    setQuestions(d.questions.map((q) => ({ key: newKey(), type: q.type, id: q.id, marks: num(q.marks), title: q.title, difficulty: q.difficulty, topic: q.topic })));
    setStudents(d.students);
    setDirty(false);
    setRefused({});
  };
  useEffect(() => { if (detail.data) load(detail.data); }, [detail.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // An examination that was saved before has been through every step.
  useEffect(() => { if (!isNew) setSeen(new Set(STEPS.keys())); }, [isNew]);

  const exam = detail.data;
  const locked = !!exam && exam.attempt_count > 0;
  const check = useMemo(() => checkExam(form, questions, locked), [form, questions, locked]);
  const { totals } = check;
  const wrong = useMemo<Record<string, string>>(() => ({ ...refused, ...check.blockers, ...check.errors }), [refused, check]);
  const mistakesIn = (i: number) => Object.keys(wrong).filter((f) => stepOf(f) === i);
  const problems = STEPS.map((_, i) => mistakesIn(i).length);
  /** The mistake in a field, once its step has been tried. */
  const error = (field: string) => (seen.has(stepOf(field)) ? wrong[field] ?? '' : '');

  const changed = (field: string) => { setRefused((r) => { const { [field]: _gone, ...rest } = r; return rest; }); setDirty(true); };
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => { setForm((f) => ({ ...f, [key]: value })); changed(key); };
  const changeQuestions = (fn: (q: PickedQuestion[]) => PickedQuestion[]) => { setQuestions(fn); changed('questions'); };
  const move = (i: number, by: number) => changeQuestions((qs) => {
    const j = i + by;
    if (j < 0 || j >= qs.length) return qs;
    const next = [...qs];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  const audience = useQuery({
    queryKey: ['faculty', 'students', 'count', form.semester, form.section], enabled: step === 1 || step === LAST_STEP,
    queryFn: () => api.get<Paged<User>>('/api/auth/students/', { semester: form.semester, section: form.section, status: 'active', page_size: 1 }),
  });

  const open = (i: number) => {
    setBackwards(i < step);
    setParams((p) => { p.set('step', String(i + 1)); return p; }, { replace: true });
    document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
  };
  /** Opens a step with its mistakes marked, and puts the cursor into the first wrong field. */
  const showMistakes = (i: number) => {
    setSeen((s) => new Set([...s, i]));
    if (i !== step) open(i);
    setTimeout(() => {
      const field = panel.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (field) { field.scrollIntoView({ block: 'center', behavior: 'smooth' }); field.focus({ preventScroll: true }); }
    }, 420);
  };
  /** Going forward is possible only through steps without mistakes; going back always is. */
  const go = (to: number) => {
    if (to <= step) { setSeen((s) => new Set([...s, step])); return open(to); }
    const stop = STEPS.findIndex((_, i) => i >= step && i < to && problems[i] > 0);
    setSeen((s) => new Set([...s, ...STEPS.keys()].filter((i) => s.has(i) || (i < to && i >= step && (stop < 0 || i <= stop)))));
    if (stop >= 0) return showMistakes(stop);
    open(to);
  };

  const save = useMutation({
    mutationFn: async (thenPublish: boolean) => {
      const payload: Record<string, unknown> = {
        title: form.title.trim(), subject: form.subject.trim(), instructions: form.instructions, semester: form.semester ? Number(form.semester) : null, section: form.section,
        start_at: fromLocalInput(form.start_at), end_at: fromLocalInput(form.end_at), duration_minutes: Number(form.duration_minutes),
        max_attempts: Number(form.max_attempts), passing_marks: form.passing_marks, negative_marks: form.negative_marks,
        shuffle_questions: form.shuffle_questions, allow_review: form.allow_review,
        require_fullscreen: form.require_fullscreen, max_violations: Number(form.max_violations) || 0,
        ...(locked ? {} : { mcq_pick: Number(form.mcq_pick) || 0, coding_pick: Number(form.coding_pick) || 0 }), student_ids: students.map((s) => s.id),
      };
      if (!locked) payload.questions = questions.map((q) => ({ type: q.type, id: q.id, marks: q.marks }));
      let saved = isNew ? await api.post<ExamDetail>('/api/exams/faculty/', payload) : await api.patch<ExamDetail>(`/api/exams/faculty/${id}/`, payload);
      let publishError: unknown = null;
      if (thenPublish) {
        try {
          saved = await api.post<ExamDetail>(`/api/exams/faculty/${saved.id}/publish/`, { publish: true });
        } catch (e) {
          publishError = e;
        }
      }
      return { saved, publishError, thenPublish };
    },
    onSuccess: ({ saved, publishError, thenPublish }) => {
      qc.invalidateQueries({ queryKey: keys.exams });
      qc.setQueryData(keys.exam(saved.id), saved);
      load(saved);
      if (publishError) toast.error(`Saved as draft, but not published: ${errorMessage(publishError)}`);
      else toast.success(thenPublish ? 'Examination published' : 'Examination saved');
      if (isNew) navigate(`/faculty/exams/${saved.id}?step=${step + 1}`, { replace: true });
    },
    onError: (e): void => {
      const fe = fieldErrors(e);
      if (!Object.keys(fe).length) { toast.error(errorMessage(e)); return; }
      setRefused(fe);
      showMistakes(stepOf(Object.keys(fe)[0]));
    },
  });

  const unpublish = useMutation({
    mutationFn: () => api.post<ExamDetail>(`/api/exams/faculty/${id}/publish/`, { publish: false }),
    onSuccess: (saved) => { qc.invalidateQueries({ queryKey: keys.exams }); qc.setQueryData(keys.exam(saved.id), saved); toast.success('Examination moved back to draft'); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (thenPublish: boolean) => {
    // A draft may still have no questions; an examination that students see must be right in everything.
    const stopping = Object.keys(thenPublish || exam?.status === 'published' ? { ...check.blockers, ...check.errors } : check.errors);
    if (stopping.length) {
      const first = Math.min(...stopping.map(stepOf));
      setSeen((s) => new Set([...s, ...stopping.map(stepOf)]));
      toast.error(`${thenPublish ? 'Not published' : 'Not saved'}. Fix the mistake in step ${first + 1}: ${STEPS[first].label}.`);
      return showMistakes(first);
    }
    save.mutate(thenPublish);
  };

  const goPreview = () => {
    if (dirty) return toast.info('Save your changes first to preview the latest version.');
    navigate(`/faculty/exams/${id}/preview`);
  };

  const back = <Link to="/faculty/exams"><Button variant="ghost" size="sm" icon={ArrowLeft}>Examinations</Button></Link>;
  if (!isNew && detail.isLoading) {
    return <Page><Skeleton className="h-8 w-72" /><Skeleton className="mt-6 h-96 w-full" /></Page>;
  }
  if (!isNew && (detail.isError || !exam)) return <Page>{back}<ErrorState error={detail.error} onRetry={() => detail.refetch()} /></Page>;

  const published = exam?.status === 'published';
  const here = STEPS[step];
  const mistakes = seen.has(step) && step !== LAST_STEP ? mistakesIn(step) : [];
  const everything = problems.every((n) => n === 0);
  const wrongIn = (...fields: string[]) => fields.map((f) => wrong[f]).filter(Boolean);
  const group = audienceLabel({ semester: form.semester ? Number(form.semester) : null, section: form.section });
  const matching = audience.data?.count;

  return (
    <Page wide={here.id === 'questions'} className="pb-0">
      <PageHeader back={back} title={isNew ? 'Create examination' : form.title || 'Edit examination'}
        actions={exam && <>
          <Badge tone={published ? 'success' : 'neutral'}>{published ? 'Published' : 'Draft'}</Badge>
          {published && <PhaseBadge phase={exam.phase} />}
          {exam.attempt_count > 0 && <Link to={`/faculty/results/exams/${exam.id}`}><Button size="sm" icon={BarChart3}>Results ({exam.attempt_count})</Button></Link>}
        </>} />
      <Stepper step={step} seen={seen} problems={problems} onGo={go} />

      <div className="overflow-x-clip">
        <div key={here.id} ref={panel} className={backwards ? 'slide-back' : 'slide-next'}>
          <div className="mb-5">
            <h2 className="text-xl font-bold">{here.title}</h2>
            <p className="mt-1 text-sm text-dim">{here.help}</p>
          </div>

          {mistakes.length > 0 && (
            <Alert tone="danger" className="mb-5" title={mistakes.length === 1 ? 'Fix this to continue' : `Fix these ${mistakes.length} mistakes to continue`}>
              <ul className="mt-1 space-y-1">{mistakes.map((f) => <li key={f}><strong className="text-fg">{FIELD_NAME[f] ?? 'Examination'}:</strong> {wrong[f]}</li>)}</ul>
            </Alert>
          )}
          {locked && (here.id === 'questions' || here.id === 'marks') && (
            <Alert tone="warning" className="mb-5" title="Questions are locked">Students have already started this examination, so its questions and their marks can no longer be changed.</Alert>
          )}

          {here.id === 'name' && (
            <Card className="space-y-5 p-5 sm:p-6">
              <Field label="Examination name" required error={error('title')}>
                <Input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="Internal Assessment 1" invalid={!!error('title')} maxLength={200} />
              </Field>
              <Field label="Subject" hint="Optional. Students see it with the examination." error={error('subject')}>
                <SubjectInput value={form.subject} onChange={(v) => set('subject', v)} invalid={!!error('subject')} />
              </Field>
              <Field label="Instructions" hint="Shown to students before they start and during the examination." error={error('instructions')}>
                <Textarea value={form.instructions} onChange={(e) => set('instructions', e.target.value)} rows={5} placeholder="Answer all questions. Your answers are saved automatically..." />
              </Field>
            </Card>
          )}

          {here.id === 'students' && (
            <Card className="space-y-5 p-5 sm:p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Semester">
                  <Select value={form.semester} onChange={(e) => set('semester', e.target.value)}>
                    <option value="">Any semester</option>{SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
                  </Select>
                </Field>
                <Field label="Section">
                  <Select value={form.section} onChange={(e) => set('section', e.target.value)}>
                    <option value="">Any section</option>{SECTIONS.map((s) => <option key={s} value={s}>Section {s}</option>)}
                  </Select>
                </Field>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[0.8125rem] font-medium">Only some students</div>
                    <div className="text-xs text-faint">{students.length ? 'Only these students can take the examination (semester and section are ignored).' : 'Optional. Leave empty to use the semester / section group.'}</div>
                  </div>
                  <Button size="sm" icon={UserPlus} onClick={() => setPickStudents(true)}>{students.length ? 'Change' : 'Select students'}</Button>
                </div>
                {students.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {students.map((s) => (
                      <span key={s.id} className="inline-flex items-center gap-1.5 rounded-full border bg-subtle py-0.5 pl-2.5 pr-1 text-xs">
                        {s.full_name}{s.usn && <span className="text-faint">{s.usn}</span>}
                        <button type="button" aria-label={`Remove ${s.full_name}`} className="grid h-4 w-4 place-items-center rounded-full text-faint hover:bg-muted hover:text-fg"
                          onClick={() => { setStudents((cur) => cur.filter((x) => x.id !== s.id)); setDirty(true); }}><X className="h-3 w-3" /></button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              {students.length > 0
                ? <Alert tone="success">{students.length} selected student{students.length === 1 ? '' : 's'} can take this examination.</Alert>
                : matching === undefined ? null
                  : matching > 0 ? <Alert tone="success">{matching} registered student{matching === 1 ? '' : 's'} can take this examination ({group}).</Alert>
                    : <Alert tone="warning" title="No student matches yet">Nobody is registered for {group}. Check the semester and section. You can continue if the students will register later.</Alert>}
            </Card>
          )}

          {here.id === 'time' && (
            <Card className="space-y-5 p-5 sm:p-6">
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Start date and time" required error={error('start_at')} hint="Students can start from this time.">
                  <Input type="datetime-local" value={form.start_at} onChange={(e) => set('start_at', e.target.value)} invalid={!!error('start_at')} />
                </Field>
                <Field label="End date and time" required error={error('end_at')} hint="The examination closes at this time.">
                  <Input type="datetime-local" value={form.end_at} onChange={(e) => set('end_at', e.target.value)} invalid={!!error('end_at')} />
                </Field>
                <Field label="Duration (minutes)" required error={error('duration_minutes')} hint="Time each student gets after pressing Start.">
                  <Input type="number" min={1} max={600} value={form.duration_minutes} onChange={(e) => set('duration_minutes', e.target.value)} invalid={!!error('duration_minutes')} />
                </Field>
                <Field label="Number of attempts" required error={error('max_attempts')} hint="1 = each student can take it once.">
                  <Input type="number" min={1} max={10} value={form.max_attempts} onChange={(e) => set('max_attempts', e.target.value)} invalid={!!error('max_attempts')} />
                </Field>
              </div>
              {!wrongIn('start_at', 'end_at', 'duration_minutes').length && (
                <Alert>Open for {windowText(form)}, from {formatDate(fromLocalInput(form.start_at))} to {formatDate(fromLocalInput(form.end_at))}. Each student gets {formatDuration(Number(form.duration_minutes))}.</Alert>
              )}
            </Card>
          )}

          {here.id === 'questions' && (
            <div className="grid items-start gap-6 xl:grid-cols-2">
              {!locked && <QuestionPicker selected={questions} subject={form.subject}
                onAdd={(...added) => changeQuestions((qs) => [...qs, ...added.map((q) => ({ ...q, key: newKey() }))])} />}
              <Card className={cn('overflow-hidden', error('questions') && 'border-danger ring-2 ring-danger/30')}>
                <div className="flex items-baseline justify-between gap-3 border-b px-5 py-4">
                  <h3 className="text-base font-bold">In this examination</h3>
                  <span className="tabular text-sm text-dim">{totals.mcq} MCQ, {totals.coding} coding</span>
                </div>
                {questions.length === 0 ? (
                  <EmptyState icon={ListChecks} title="No questions selected" description="Press Add in the question bank. The questions you add appear here." />
                ) : (
                  <ol className="max-h-[34rem] divide-y divide-border overflow-y-auto">
                    {questions.map((q, i) => (
                      <li key={q.key} className="flex items-center gap-3 px-5 py-2.5">
                        <span className="tabular w-6 shrink-0 text-right text-sm text-faint">{i + 1}.</span>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm">{q.title}</div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5"><TypeBadge type={q.type} /><Badge tone={difficultyTone(q.difficulty)}>{q.difficulty}</Badge>
                            {q.topic && <span className="truncate text-xs text-faint">{q.topic.title}</span>}</div>
                        </div>
                        {!locked && <span className="flex shrink-0">
                          <IconButton icon={ArrowUp} label="Move up" disabled={i === 0} onClick={() => move(i, -1)} />
                          <IconButton icon={ArrowDown} label="Move down" disabled={i === questions.length - 1} onClick={() => move(i, 1)} />
                          <IconButton icon={X} label="Remove question" onClick={() => changeQuestions((qs) => qs.filter((x) => x.key !== q.key))} />
                        </span>}
                      </li>
                    ))}
                  </ol>
                )}
              </Card>
            </div>
          )}

          {here.id === 'marks' && (
            <div className="space-y-6">
              {questions.length === 0
                ? <Card><EmptyState icon={ListChecks} title="No questions selected" description="Choose the questions first, then give them marks."
                  action={<Button variant="primary" onClick={() => open(3)}>Choose questions</Button>} /></Card>
                : (
                  <Card className={cn('overflow-hidden', error('marks') && 'border-danger ring-2 ring-danger/30')}>
                    {!locked && (
                      <div className="grid gap-4 border-b bg-subtle/40 px-5 py-4 sm:grid-cols-2">
                        {(['mcq', 'coding'] as const).filter((kind) => totals[kind] > 0).map((kind) => (
                          <Field key={kind} label={kind === 'mcq' ? 'Same marks for every MCQ' : 'Same marks for every coding question'}>
                            <div className="flex gap-2">
                              <Input type="number" min={0.25} step="0.25" placeholder="e.g. 2" value={bulk[kind]} className="max-w-[8rem]"
                                onChange={(e) => setBulk((b) => ({ ...b, [kind]: e.target.value }))} />
                              <Button disabled={!hasMarks({ marks: bulk[kind] })}
                                onClick={() => changeQuestions((qs) => qs.map((q) => (q.type === kind ? { ...q, marks: bulk[kind] } : q)))}>Fill all</Button>
                            </div>
                          </Field>
                        ))}
                      </div>
                    )}
                    <ol className="divide-y divide-border">
                      {questions.map((q, i) => {
                        const missing = !locked && seen.has(step) && !hasMarks(q);
                        return (
                          <li key={q.key} className={cn('flex items-center gap-3 px-5 py-2.5', missing && 'bg-danger-soft/40')}>
                            <span className="tabular w-6 shrink-0 text-right text-sm text-faint">{i + 1}.</span>
                            <TypeBadge type={q.type} />
                            <span className="min-w-0 flex-1 truncate text-sm">{q.title}</span>
                            {missing && <span className="hidden text-xs font-medium text-danger sm:block">Enter marks</span>}
                            <Input type="number" min={0.25} step="0.25" aria-label={`Marks for question ${i + 1}`} placeholder="Marks" className="tabular w-24 text-right"
                              value={q.marks} disabled={locked} invalid={missing}
                              onChange={(e) => changeQuestions((qs) => qs.map((x) => (x.key === q.key ? { ...x, marks: e.target.value } : x)))} />
                          </li>
                        );
                      })}
                    </ol>
                    <div className="tabular flex justify-between border-t bg-subtle/40 px-5 py-3 text-sm font-semibold">
                      <span>{totals.shown === questions.length ? 'Total marks' : `Total marks (each student gets ${totals.shown} of ${questions.length} questions)`}</span><span>{totals.total}</span>
                    </div>
                  </Card>
                )}
              <Card className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
                <Field label="Passing marks" required error={error('passing_marks')} hint={Number(form.passing_marks) > 0 ? `Out of ${totals.total}.` : 'With 0, every student passes.'}>
                  <Input type="number" min={0} step="0.5" value={form.passing_marks} onChange={(e) => set('passing_marks', e.target.value)} invalid={!!error('passing_marks')} />
                </Field>
                <Field label="Negative marks for a wrong MCQ" error={error('negative_marks')} hint="0 = no negative marking.">
                  <Input type="number" min={0} step="0.25" value={form.negative_marks} onChange={(e) => set('negative_marks', e.target.value)} invalid={!!error('negative_marks')} />
                </Field>
                {(['mcq', 'coding'] as const).filter((kind) => totals[kind] > 0).map((kind) => {
                  const field = kind === 'mcq' ? 'mcq_pick' as const : 'coding_pick' as const;
                  return (
                    <Field key={kind} label={kind === 'mcq' ? 'MCQs shown to each student' : 'Coding questions shown to each student'} error={error(field)}
                      hint={`Leave empty to show all ${totals[kind]}. With a smaller number, every student gets a different random selection.`}>
                      <Input type="number" min={0} max={totals[kind]} placeholder={`All ${totals[kind]}`} value={form[field]} disabled={locked}
                        onChange={(e) => set(field, e.target.value)} invalid={!!error(field)} />
                    </Field>
                  );
                })}
              </Card>
            </div>
          )}

          {here.id === 'rules' && (
            <Card className="space-y-6 p-5 sm:p-6">
              <Switch checked={form.require_fullscreen} onChange={(v) => set('require_fullscreen', v)} label="Require full-screen mode"
                description="Questions are hidden unless the student is in full screen. After pressing Esc the student has 5 seconds to return, otherwise malpractice is booked." />
              <Field label="Violations before automatic malpractice" hint="Switching tab or window, or opening the examination twice. 1 = no warnings: the first violation (Alt+Tab included) closes the attempt with zero marks. 0 = record only, also for Esc." error={error('max_violations')}>
                <Input type="number" min={0} max={20} value={form.max_violations} onChange={(e) => set('max_violations', e.target.value)} className="max-w-[8rem]" invalid={!!error('max_violations')} />
              </Field>
              <Switch checked={form.shuffle_questions} onChange={(v) => set('shuffle_questions', v)} label="Random question order" description="Each student gets the questions in a different order." />
              <Switch checked={form.allow_review} onChange={(v) => set('allow_review', v)} label="Allow students to review answers after submission"
                description="When off, students see only their score. Correct answers and explanations stay hidden." />
            </Card>
          )}

          {here.id === 'check' && (
            <div className="space-y-5">
              {refused.detail && <Alert tone="danger" title="The server did not accept this">{refused.detail}</Alert>}
              {!everything ? <Alert tone="danger" title="Not ready to publish">Fix the red lines below. Press Fix this to go to the right place.</Alert>
                : published && !dirty ? <Alert tone="success" title="This examination is published">Students in this group can see it now. They can start it from {formatDate(fromLocalInput(form.start_at))}.</Alert>
                  : <Alert tone="success" title={published ? 'Everything is filled in' : 'Ready to publish'}>{published ? 'Save to update the published examination.' : 'Press Publish examination to show it to the students.'}</Alert>}
              <Card className="divide-y divide-border overflow-hidden">
                <Row label="Name" wrong={wrongIn('title', 'subject', 'instructions')} onEdit={() => showMistakes(0)}>{form.title.trim() || 'No name'}{form.subject.trim() && ` (${form.subject.trim()})`}</Row>
                <Row label="Students" wrong={wrongIn('semester', 'section', 'student_ids')} onEdit={() => showMistakes(1)}>
                  {students.length ? `${students.length} selected student${students.length === 1 ? '' : 's'}` : `${group}${matching === undefined ? '' : ` (${matching} registered)`}`}
                </Row>
                <Row label="Date and time" wrong={wrongIn('start_at', 'end_at', 'duration_minutes', 'max_attempts')} onEdit={() => showMistakes(2)}>
                  {form.start_at ? formatDate(fromLocalInput(form.start_at)) : 'No start'} to {form.end_at ? formatDate(fromLocalInput(form.end_at)) : 'no end'}, {form.duration_minutes || '?'} minutes, {form.max_attempts || '?'} attempt{form.max_attempts === '1' ? '' : 's'}
                </Row>
                <Row label="Questions" wrong={wrongIn('questions')} onEdit={() => showMistakes(3)}>
                  {totals.mcq} MCQ, {totals.coding} coding{totals.shown !== questions.length && `. Each student gets ${totals.shown} at random`}
                </Row>
                <Row label="Marks" wrong={wrongIn('marks', 'mcq_pick', 'coding_pick', 'passing_marks', 'negative_marks')} onEdit={() => showMistakes(4)}>
                  Total {totals.total}, passing {form.passing_marks || '?'}{Number(form.negative_marks) > 0 && `, minus ${form.negative_marks} for a wrong MCQ`}
                </Row>
                <Row label="Rules" wrong={wrongIn('max_violations')} onEdit={() => showMistakes(5)}>
                  {[form.require_fullscreen ? 'Full screen' : 'No full screen', Number(form.max_violations) > 0 ? `closed after ${form.max_violations} violation${form.max_violations === '1' ? '' : 's'}` : 'violations only recorded',
                    ...(form.shuffle_questions ? ['random question order'] : []), ...(form.allow_review ? ['students can review answers'] : [])].join(', ')}
                </Row>
              </Card>
            </div>
          )}
        </div>
      </div>

      <StickyBar>
        <Button icon={ArrowLeft} onClick={() => go(step - 1)} disabled={step === 0}>Back</Button>
        <span className="hidden text-sm text-dim sm:block">Step {step + 1} of {STEPS.length}. {dirty ? 'Unsaved changes' : isNew ? 'Not saved yet' : 'All changes saved'}</span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {step === LAST_STEP && !isNew && <Button icon={Eye} onClick={goPreview}>Preview</Button>}
          {step === LAST_STEP && published && <Button icon={Undo2} onClick={() => unpublish.mutate()} loading={unpublish.isPending} disabled={save.isPending}>Unpublish</Button>}
          <Button variant={published && step === LAST_STEP ? 'primary' : 'secondary'} onClick={() => submit(false)} loading={save.isPending && !save.variables} disabled={save.isPending || (!dirty && !isNew)}>
            {published ? 'Save changes' : 'Save draft'}
          </Button>
          {step < LAST_STEP && <Button variant="primary" onClick={() => go(step + 1)}>Next: {STEPS[step + 1].label} <ArrowRight className="h-4 w-4" /></Button>}
          {step === LAST_STEP && !published && <Button variant="primary" icon={Send} onClick={() => submit(true)} loading={save.isPending && !!save.variables} disabled={save.isPending}>Publish examination</Button>}
        </span>
      </StickyBar>

      {pickStudents && <StudentPicker open onClose={() => setPickStudents(false)} selected={students}
        onChange={(s) => { setStudents(s); changed('student_ids'); }} defaultSemester={form.semester} defaultSection={form.section} />}
    </Page>
  );
}
