import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, BarChart3, Eye, ListChecks, Send, Undo2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { difficultyTone, fromLocalInput, num, SECTIONS, SEMESTERS, toLocalInput } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Alert, Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, IconButton, Input, PageHeader, Select, Skeleton, Switch, Textarea,
} from '@/components/ui';
import { fieldErrors, keys, newKey, PhaseBadge, StickyBar, TypeBadge, useUnsavedWarning, type ExamDetail, type StudentRef } from './assess/shared';
import { QuestionPicker, StudentPicker, type PickedQuestion } from './assess/exam-shared';

interface FormState {
  title: string; instructions: string; semester: string; section: string; start_at: string; end_at: string;
  duration_minutes: string; max_attempts: string; passing_marks: string; negative_marks: string;
  shuffle_questions: boolean; allow_review: boolean; require_fullscreen: boolean; max_violations: string; mcq_pick: string; coding_pick: string;
}

function defaults(): FormState {
  const start = new Date(Date.now() + 24 * 3600 * 1000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 2 * 3600 * 1000);
  return {
    title: '', instructions: '', semester: '', section: '', start_at: toLocalInput(start.toISOString()), end_at: toLocalInput(end.toISOString()),
    duration_minutes: '60', max_attempts: '1', passing_marks: '0', negative_marks: '0', shuffle_questions: false, allow_review: false, require_fullscreen: true, max_violations: '1', mcq_pick: '', coding_pick: '',
  };
}

function fromDetail(d: ExamDetail): FormState {
  return {
    title: d.title, instructions: d.instructions, semester: d.semester ? String(d.semester) : '', section: d.section || '',
    start_at: toLocalInput(d.start_at), end_at: toLocalInput(d.end_at), duration_minutes: String(d.duration_minutes),
    max_attempts: String(d.max_attempts), passing_marks: num(d.passing_marks), negative_marks: num(d.negative_marks),
    shuffle_questions: d.shuffle_questions, allow_review: d.allow_review,
    require_fullscreen: d.require_fullscreen, max_violations: String(d.max_violations),
    mcq_pick: d.mcq_pick ? String(d.mcq_pick) : '', coding_pick: d.coding_pick ? String(d.coding_pick) : '',
  };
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
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [pickStudents, setPickStudents] = useState(false);
  useUnsavedWarning(dirty);

  const load = (d: ExamDetail) => {
    setForm(fromDetail(d));
    setQuestions(d.questions.map((q) => ({ key: newKey(), type: q.type, id: q.id, marks: num(q.marks), title: q.title, difficulty: q.difficulty, topic: q.topic })));
    setStudents(d.students);
    setDirty(false);
    setErrors({});
  };
  useEffect(() => { if (detail.data) load(detail.data); }, [detail.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const exam = detail.data;
  const locked = !!exam && exam.attempt_count > 0;
  const [bulk, setBulk] = useState({ mcq: '', coding: '' });

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
    setDirty(true);
  };
  const changeQuestions = (fn: (q: PickedQuestion[]) => PickedQuestion[]) => { setQuestions(fn); setErrors((e) => ({ ...e, questions: '' })); setDirty(true); };
  const move = (i: number, by: number) => changeQuestions((qs) => {
    const j = i + by;
    if (j < 0 || j >= qs.length) return qs;
    const next = [...qs];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  // Question pool: when "shown to each student" is smaller than the number selected, every student
  // gets a different random selection of that size.
  const totals = useMemo(() => {
    let total = 0, shown = 0, problem = '';
    const counts = { mcq: 0, coding: 0 };
    for (const kind of ['mcq', 'coding'] as const) {
      const group = questions.filter((q) => q.type === kind);
      const pick = Number(kind === 'mcq' ? form.mcq_pick : form.coding_pick) || 0;
      const label = kind === 'mcq' ? 'MCQ' : 'coding';
      counts[kind] = group.length;
      if (pick > group.length) problem ||= `You asked to show ${pick} ${label} questions per student but selected only ${group.length}.`;
      if (pick > 0 && pick < group.length) {
        if (new Set(group.map((q) => Number(q.marks))).size > 1) {
          problem ||= `Give every ${label} question the same marks: students get a random ${pick} of ${group.length}, and everyone must be examined for the same total.`;
        }
        total += pick * (Number(group[0].marks) || 0);
        shown += pick;
      } else {
        total += group.reduce((s, q) => s + (Number(q.marks) || 0), 0);
        shown += group.length;
      }
    }
    return { ...counts, shown, problem, total: Math.round(total * 100) / 100 };
  }, [questions, form.mcq_pick, form.coding_pick]);
  const passingTooHigh = questions.length > 0 && Number(form.passing_marks) > totals.total;

  const validate = () => {
    const er: Record<string, string> = {};
    if (!form.title.trim()) er.title = 'Enter the examination name.';
    if (!form.start_at) er.start_at = 'Choose a start date and time.';
    if (!form.end_at) er.end_at = 'Choose an end date and time.';
    if (form.start_at && form.end_at && new Date(form.end_at) <= new Date(form.start_at)) er.end_at = 'End time must be after the start time.';
    const dur = Number(form.duration_minutes);
    if (!Number.isInteger(dur) || dur < 1 || dur > 600) er.duration_minutes = 'Must be between 1 and 600 minutes.';
    const att = Number(form.max_attempts);
    if (!Number.isInteger(att) || att < 1 || att > 10) er.max_attempts = 'Must be between 1 and 10.';
    if (form.passing_marks === '' || Number.isNaN(Number(form.passing_marks)) || Number(form.passing_marks) < 0) er.passing_marks = 'Enter a valid number.';
    if (form.negative_marks === '' || Number.isNaN(Number(form.negative_marks)) || Number(form.negative_marks) < 0) er.negative_marks = 'Enter a valid number.';
    // Marks exist only in examinations, so every selected question must be given marks here.
    const unmarked = questions.filter((q) => !(Number(q.marks) >= 0.25)).length;
    if (!locked && unmarked) er.questions = `Enter the marks for every selected question (${unmarked} still ${unmarked === 1 ? 'has' : 'have'} no marks).`;
    if (!locked && !er.questions && totals.problem) er.questions = totals.problem;
    return er;
  };

  const save = useMutation({
    mutationFn: async (thenPublish: boolean) => {
      const payload: Record<string, unknown> = {
        title: form.title.trim(), instructions: form.instructions, semester: form.semester ? Number(form.semester) : null, section: form.section,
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
      if (isNew) navigate(`/faculty/exams/${saved.id}`, { replace: true });
    },
    onError: (e) => {
      const fe = fieldErrors(e);
      if (Object.keys(fe).length) { setErrors(fe); toast.error('Please fix the highlighted fields.'); } else toast.error(errorMessage(e));
    },
  });

  const unpublish = useMutation({
    mutationFn: () => api.post<ExamDetail>(`/api/exams/faculty/${id}/publish/`, { publish: false }),
    onSuccess: (saved) => { qc.invalidateQueries({ queryKey: keys.exams }); qc.setQueryData(keys.exam(saved.id), saved); toast.success('Examination moved back to draft'); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (thenPublish: boolean) => {
    const er = validate();
    setErrors(er);
    if (Object.keys(er).length) return toast.error('Please fix the highlighted fields.');
    if (thenPublish && questions.length === 0) return setErrors({ questions: 'Add at least one question before publishing.' });
    save.mutate(thenPublish);
  };

  const goPreview = () => {
    if (dirty) return toast.info('Save your changes first to preview the latest version.');
    navigate(`/faculty/exams/${id}/preview`);
  };

  const back = <Link to="/faculty/exams"><Button variant="ghost" size="sm" icon={ArrowLeft}>Examinations</Button></Link>;
  if (!isNew && detail.isLoading) {
    return <Page wide><Skeleton className="h-8 w-72" /><div className="mt-6 grid gap-6 xl:grid-cols-2"><Skeleton className="h-96 w-full" /><Skeleton className="h-96 w-full" /></div></Page>;
  }
  if (!isNew && (detail.isError || !exam)) return <Page>{back}<ErrorState error={detail.error} onRetry={() => detail.refetch()} /></Page>;

  const published = exam?.status === 'published';
  return (
    <Page wide className="pb-0">
      <PageHeader back={back} title={isNew ? 'Create examination' : form.title || 'Edit examination'}
        description={isNew ? 'New examinations are saved as drafts until you publish them.' : 'Students see this examination only while it is published.'}
        actions={exam && <>
          <Badge tone={published ? 'success' : 'neutral'}>{published ? 'Published' : 'Draft'}</Badge>
          {published && <PhaseBadge phase={exam.phase} />}
          {exam.attempt_count > 0 && <Link to={`/faculty/results/exams/${exam.id}`}><Button size="sm" icon={BarChart3}>Results ({exam.attempt_count})</Button></Link>}
        </>} />

      {errors.detail && <Alert tone="danger" className="mb-5">{errors.detail}</Alert>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Basics" />
            <div className="space-y-4 p-5">
              <Field label="Examination name" required error={errors.title}>
                <Input value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="Java Fundamentals - Internal Assessment 1" invalid={!!errors.title} maxLength={200} />
              </Field>
              <Field label="Instructions" hint="Shown to students before they start and during the examination." error={errors.instructions}>
                <Textarea value={form.instructions} onChange={(e) => set('instructions', e.target.value)} rows={5} placeholder="Answer all questions. Your answers are saved automatically..." />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Audience" description="Who can take this examination." />
            <div className="space-y-4 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Assigned semester">
                  <Select value={form.semester} onChange={(e) => set('semester', e.target.value)}>
                    <option value="">Any semester</option>{SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
                  </Select>
                </Field>
                <Field label="Assigned section">
                  <Select value={form.section} onChange={(e) => set('section', e.target.value)}>
                    <option value="">Any section</option>{SECTIONS.map((s) => <option key={s} value={s}>Section {s}</option>)}
                  </Select>
                </Field>
              </div>
              <div>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-[0.8125rem] font-medium">Selected students</div>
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
            </div>
          </Card>

          <Card>
            <CardHeader title="Schedule" description="Students can start any time inside the window. The timer is enforced by the server." />
            <div className="grid gap-4 p-5 sm:grid-cols-2">
              <Field label="Start date and time" required error={errors.start_at}>
                <Input type="datetime-local" value={form.start_at} onChange={(e) => set('start_at', e.target.value)} invalid={!!errors.start_at} />
              </Field>
              <Field label="End date and time" required error={errors.end_at}>
                <Input type="datetime-local" value={form.end_at} onChange={(e) => set('end_at', e.target.value)} invalid={!!errors.end_at} />
              </Field>
              <Field label="Duration (minutes)" required error={errors.duration_minutes} hint="Time each student gets once they start.">
                <Input type="number" min={1} max={600} value={form.duration_minutes} onChange={(e) => set('duration_minutes', e.target.value)} invalid={!!errors.duration_minutes} />
              </Field>
              <Field label="Number of attempts" required error={errors.max_attempts}>
                <Input type="number" min={1} max={10} value={form.max_attempts} onChange={(e) => set('max_attempts', e.target.value)} invalid={!!errors.max_attempts} />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Marking" />
            <div className="space-y-5 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Passing marks" error={errors.passing_marks || (passingTooHigh ? `Passing marks exceed the total of ${totals.total}.` : '')}>
                  <Input type="number" min={0} step="0.5" value={form.passing_marks} onChange={(e) => set('passing_marks', e.target.value)} invalid={!!errors.passing_marks || passingTooHigh} />
                </Field>
                <Field label="Negative marks per wrong MCQ" error={errors.negative_marks} hint="0 = no negative marking.">
                  <Input type="number" min={0} step="0.25" value={form.negative_marks} onChange={(e) => set('negative_marks', e.target.value)} invalid={!!errors.negative_marks} />
                </Field>
              </div>
              <Switch checked={form.require_fullscreen} onChange={(v) => set('require_fullscreen', v)} label="Require full-screen mode"
                description="Questions are hidden unless the student is in full screen. Leaving it is recorded as a violation." />
              <Field label="Violations before automatic malpractice" hint="Leaving full screen, switching tab or window. 1 = no warnings: the first violation (Alt+Tab included) closes the attempt with zero marks. 0 = record only." error={errors.max_violations}>
                <Input type="number" min={0} max={20} value={form.max_violations} onChange={(e) => set('max_violations', e.target.value)} className="max-w-[8rem]" />
              </Field>
              <Switch checked={form.shuffle_questions} onChange={(v) => set('shuffle_questions', v)} label="Random question order" description="Each student gets the questions in a different order." />
              <Switch checked={form.allow_review} onChange={(v) => set('allow_review', v)} label="Allow students to review answers after submission"
                description="When off, students see only their score. Correct answers and explanations stay hidden." />
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="overflow-hidden">
            <CardHeader title="Selected questions"
              description={<span className="tabular">{questions.length} selected ({totals.mcq} MCQ, {totals.coding} coding)
                {totals.shown !== questions.length && <> - each student gets <strong className="text-fg">{totals.shown}</strong> at random</>} - {totals.total} total marks</span>} />
            <div className="grid gap-4 border-b bg-subtle/40 px-5 py-4 sm:grid-cols-2">
              <Field label="MCQs shown to each student" hint={`Of the ${totals.mcq} selected. Leave empty to show all.`}>
                <Input type="number" min={0} max={totals.mcq || undefined} placeholder="All" value={form.mcq_pick} disabled={locked}
                  onChange={(e) => set('mcq_pick', e.target.value)} className="max-w-[8rem]" />
              </Field>
              <Field label="Coding questions shown to each student" hint={`Of the ${totals.coding} selected. Leave empty to show all.`}>
                <Input type="number" min={0} max={totals.coding || undefined} placeholder="All" value={form.coding_pick} disabled={locked}
                  onChange={(e) => set('coding_pick', e.target.value)} className="max-w-[8rem]" />
              </Field>
              {!locked && (['mcq', 'coding'] as const).map((kind) => (
                <Field key={kind} label={kind === 'mcq' ? 'Marks for every MCQ' : 'Marks for every coding question'} hint="Fills the marks of all selected questions of this kind.">
                  <div className="flex gap-2">
                    <Input type="number" min={0.25} step="0.25" placeholder="e.g. 2" value={bulk[kind]} className="max-w-[8rem]"
                      onChange={(e) => setBulk((b) => ({ ...b, [kind]: e.target.value }))} />
                    <Button disabled={!(Number(bulk[kind]) >= 0.25) || !questions.some((q) => q.type === kind)}
                      onClick={() => changeQuestions((qs) => qs.map((q) => (q.type === kind ? { ...q, marks: bulk[kind] } : q)))}>Apply</Button>
                  </div>
                </Field>
              ))}
              <p className="text-xs text-dim sm:col-span-2">Questions carry no marks of their own: enter the marks for each one below, or fill them all at once here.</p>
              <p className="text-xs text-dim sm:col-span-2">Select more questions than you show, and every student receives a different random selection.
                For example, select 10 MCQs and show 3.</p>
            </div>
            {!locked && totals.problem && !errors.questions && <Alert tone="warning" className="m-5 mb-0">{totals.problem}</Alert>}
            {locked && <Alert tone="warning" className="m-5 mb-0" title="Questions are locked">Students have already started this examination, so its questions and marks can no longer be changed.</Alert>}
            {errors.questions && <Alert tone="danger" className="m-5 mb-0">{errors.questions}</Alert>}
            {questions.length === 0 ? (
              <EmptyState icon={ListChecks} title="No questions selected" description="Add MCQs and coding problems from the question bank below." />
            ) : (
              <ol className="divide-y divide-border">
                {questions.map((q, i) => (
                  <li key={q.key} className="flex items-center gap-3 px-5 py-2.5">
                    <span className="tabular w-6 shrink-0 text-right text-sm text-faint">{i + 1}.</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm">{q.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5"><TypeBadge type={q.type} /><Badge tone={difficultyTone(q.difficulty)}>{q.difficulty}</Badge>
                        {q.topic && <span className="truncate text-xs text-faint">{q.topic.title}</span>}</div>
                    </div>
                    <Input type="number" min={0.25} step="0.25" aria-label={`Marks for question ${i + 1}`} placeholder="Marks" className="tabular w-24 text-right"
                      value={q.marks} disabled={locked} invalid={!locked && !(Number(q.marks) >= 0.25)}
                      onChange={(e) => changeQuestions((qs) => qs.map((x) => (x.key === q.key ? { ...x, marks: e.target.value } : x)))} />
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
          {!locked && <QuestionPicker selected={questions} onAdd={(q) => changeQuestions((qs) => [...qs, { ...q, key: newKey() }])} />}
        </div>
      </div>

      <StickyBar>
        <span className="text-sm text-dim">{dirty ? 'Unsaved changes' : isNew ? 'Not saved yet' : 'All changes saved'}</span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {!isNew && <Button icon={Eye} onClick={goPreview}>Preview</Button>}
          {published && <Button icon={Undo2} onClick={() => unpublish.mutate()} loading={unpublish.isPending} disabled={save.isPending}>Unpublish</Button>}
          <Button variant={published ? 'primary' : 'secondary'} onClick={() => submit(false)} loading={save.isPending && !save.variables} disabled={save.isPending || (!dirty && !isNew)}>
            {isNew ? 'Save draft' : 'Save'}
          </Button>
          {!published && <Button variant="primary" icon={Send} onClick={() => submit(true)} loading={save.isPending && !!save.variables} disabled={save.isPending}>Save and publish</Button>}
        </span>
      </StickyBar>

      {pickStudents && <StudentPicker open onClose={() => setPickStudents(false)} selected={students}
        onChange={(s) => { setStudents(s); setDirty(true); }} defaultSemester={form.semester} defaultSection={form.section} />}
    </Page>
  );
}
