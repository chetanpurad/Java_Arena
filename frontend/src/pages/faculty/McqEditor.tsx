import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Alert, Badge, Button, Card, CardHeader, ErrorState, Field, IconButton, Input, PageHeader, Select, Skeleton, Switch, Textarea,
} from '@/components/ui';
import { CodeBlockView } from '@/components/RichText';
import {
  DIFFICULTIES, fieldErrors, keys, McqStudentView, newKey, StickyBar, useTopicOptions, useUnsavedWarning, type Difficulty, type Mcq,
} from './assess/shared';

interface OptionRow { key: string; text: string; is_correct: boolean }
interface FormState {
  statement: string; code_snippet: string; explanation: string; marks: string; difficulty: Difficulty; topic: string;
  allow_multiple: boolean; is_active: boolean; options: OptionRow[];
}

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 8;

const blank = (): FormState => ({
  statement: '', code_snippet: '', explanation: '', marks: '1', difficulty: 'Easy', topic: '', allow_multiple: false, is_active: true,
  options: Array.from({ length: 4 }, () => ({ key: newKey(), text: '', is_correct: false })),
});

const fromMcq = (m: Mcq): FormState => ({
  statement: m.statement, code_snippet: m.code_snippet, explanation: m.explanation, marks: String(m.marks), difficulty: m.difficulty,
  topic: m.topic ? String(m.topic) : '', allow_multiple: m.allow_multiple, is_active: m.is_active,
  options: m.options.map((o) => ({ key: newKey(), text: o.text, is_correct: o.is_correct })),
});

const snapshot = (f: FormState) => JSON.stringify({ ...f, options: f.options.map((o) => [o.text, o.is_correct]) });

export default function McqEditor() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { options: topics } = useTopicOptions();
  const [form, setForm] = useState<FormState>(blank);
  const [saved, setSaved] = useState(() => snapshot(form));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const query = useQuery({
    queryKey: [...keys.mcq, 'detail', id], enabled: editing,
    queryFn: () => api.get<Mcq>(`/api/questions/faculty/mcq/${id}/`),
  });

  useEffect(() => {
    if (query.data) {
      const f = fromMcq(query.data);
      setForm(f);
      setSaved(snapshot(f));
    }
  }, [query.data]);

  const dirty = useMemo(() => snapshot(form) !== saved, [form, saved]);
  useUnsavedWarning(dirty);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  };
  const setOption = (key: string, patch: Partial<OptionRow>) => {
    setForm((f) => ({ ...f, options: f.options.map((o) => (o.key === key ? { ...o, ...patch } : o)) }));
    setErrors((e) => ({ ...e, options: '' }));
  };
  const markCorrect = (key: string, checked: boolean) => {
    setForm((f) => ({
      ...f,
      options: f.options.map((o) => (f.allow_multiple
        ? (o.key === key ? { ...o, is_correct: checked } : o)
        : { ...o, is_correct: o.key === key })),
    }));
    setErrors((e) => ({ ...e, options: '' }));
  };
  const toggleMultiple = (on: boolean) => {
    setForm((f) => {
      if (on) return { ...f, allow_multiple: true };
      // Back to single answer: keep only the first correct option.
      let kept = false;
      return { ...f, allow_multiple: false, options: f.options.map((o) => {
        if (o.is_correct && !kept) { kept = true; return o; }
        return { ...o, is_correct: false };
      }) };
    });
    setErrors((e) => ({ ...e, options: '' }));
  };

  const validate = () => {
    const er: Record<string, string> = {};
    if (!form.statement.trim()) er.statement = 'Enter the question statement.';
    const marks = Number(form.marks);
    if (!Number.isInteger(marks) || marks < 1 || marks > 100) er.marks = 'Marks must be a whole number between 1 and 100.';
    const correct = form.options.filter((o) => o.is_correct).length;
    if (form.options.length < MIN_OPTIONS) er.options = 'Add at least two answer options.';
    else if (form.options.some((o) => !o.text.trim())) er.options = 'Every option needs some text. Remove the ones you do not need.';
    else if (correct === 0) er.options = 'Mark at least one option as correct.';
    else if (!form.allow_multiple && correct !== 1) er.options = 'A single-answer question must have exactly one correct option.';
    return er;
  };

  const save = useMutation({
    mutationFn: () => {
      const body = {
        statement: form.statement.trim(), code_snippet: form.code_snippet, explanation: form.explanation.trim(), marks: Number(form.marks),
        difficulty: form.difficulty, topic: form.topic ? Number(form.topic) : null, allow_multiple: form.allow_multiple,
        is_active: form.is_active, options: form.options.map((o) => ({ text: o.text.trim(), is_correct: o.is_correct })),
      };
      return editing ? api.patch<Mcq>(`/api/questions/faculty/mcq/${id}/`, body) : api.post<Mcq>('/api/questions/faculty/mcq/', body);
    },
    onSuccess: () => {
      setSaved(snapshot(form));
      qc.invalidateQueries({ queryKey: keys.mcq });
      toast.success(editing ? 'Question saved' : 'Question created');
      navigate('/faculty/question-bank');
    },
    onError: (e) => {
      const fe = fieldErrors(e);
      if (Object.keys(fe).length) { setErrors(fe); toast.error('Please fix the highlighted fields.'); } else toast.error(errorMessage(e));
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const er = validate();
    setErrors(er);
    if (Object.keys(er).length) { toast.error('Please fix the highlighted fields.'); return; }
    save.mutate();
  };

  const back = <Link to="/faculty/question-bank"><Button variant="ghost" size="sm" icon={ArrowLeft}>Question Bank</Button></Link>;

  if (editing && query.isLoading) {
    return <Page><Skeleton className="h-8 w-64" /><div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]"><Skeleton className="h-96" /><Skeleton className="h-64" /></div></Page>;
  }
  if (editing && query.isError) return <Page>{back}<ErrorState error={query.error} onRetry={() => query.refetch()} /></Page>;

  const correctCount = form.options.filter((o) => o.is_correct).length;
  return (
    <Page>
      <PageHeader back={back} title={editing ? 'Edit MCQ' : 'New MCQ'}
        description="Multiple choice questions can be added to any examination. Correct answers and explanations are never shown to students during an attempt." />
      <form onSubmit={submit} noValidate>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-6">
            <Card>
              <CardHeader title="Question" />
              <div className="space-y-4 p-5">
                <Field label="Question statement" required error={errors.statement} hint="Wrap text in `backticks` to show it as inline code.">
                  <Textarea value={form.statement} onChange={(e) => set('statement', e.target.value)} rows={4} invalid={!!errors.statement} autoFocus={!editing} />
                </Field>
                <Field label="Java code snippet" hint="Optional. Shown below the statement with syntax highlighting." error={errors.code_snippet}>
                  <Textarea mono value={form.code_snippet} onChange={(e) => set('code_snippet', e.target.value)} rows={5} spellCheck={false}
                    placeholder={'int a = 7, b = 2;\nSystem.out.println(a / b);'} />
                </Field>
                {form.code_snippet.trim() && <CodeBlockView code={form.code_snippet} className="max-h-64" />}
              </div>
            </Card>

            <Card>
              <CardHeader title="Answer options"
                description={form.allow_multiple ? 'Tick every correct option.' : 'Select the one correct option.'}
                action={<Badge tone={correctCount ? 'success' : 'neutral'}>{correctCount} correct</Badge>} />
              <div className="space-y-4 p-5">
                <Switch checked={form.allow_multiple} onChange={toggleMultiple} label="Allow multiple correct answers"
                  description="Students must select exactly the set of correct options to earn the marks." />
                <ul className="space-y-2.5">
                  {form.options.map((o, i) => (
                    <li key={o.key} className={cn('flex items-start gap-3 rounded-lg border p-3 transition-colors', o.is_correct && 'border-success/40 bg-success-soft/40')}>
                      <label className="mt-2 flex shrink-0 cursor-pointer items-center" title="Mark as correct">
                        <input type={form.allow_multiple ? 'checkbox' : 'radio'} name="correct-option" checked={o.is_correct}
                          onChange={(e) => markCorrect(o.key, e.target.checked)} aria-label={`Option ${i + 1} is correct`}
                          className="h-4 w-4 accent-[rgb(var(--success))]" />
                      </label>
                      <Textarea value={o.text} onChange={(e) => setOption(o.key, { text: e.target.value })} rows={1} className="min-h-[36px]"
                        placeholder={`Option ${i + 1}`} aria-label={`Option ${i + 1} text`} invalid={!!errors.options && !o.text.trim()} />
                      <IconButton icon={Trash2} label={`Remove option ${i + 1}`} className="mt-0.5 hover:text-danger"
                        disabled={form.options.length <= MIN_OPTIONS}
                        onClick={() => { setForm((f) => ({ ...f, options: f.options.filter((x) => x.key !== o.key) })); setErrors((e) => ({ ...e, options: '' })); }} />
                    </li>
                  ))}
                </ul>
                {errors.options && <Alert tone="danger">{errors.options}</Alert>}
                <div className="flex items-center justify-between">
                  <Button size="sm" icon={Plus} disabled={form.options.length >= MAX_OPTIONS}
                    onClick={() => setForm((f) => ({ ...f, options: [...f.options, { key: newKey(), text: '', is_correct: false }] }))}>Add option</Button>
                  <span className="tabular text-xs text-faint">{form.options.length} of {MAX_OPTIONS} options</span>
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader title="Explanation and settings" />
              <div className="space-y-4 p-5">
                <Field label="Explanation" hint="Shown to students only after faculty allow answer review for an examination." error={errors.explanation}>
                  <Textarea value={form.explanation} onChange={(e) => set('explanation', e.target.value)} rows={3} />
                </Field>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Marks" required error={errors.marks}>
                    <Input type="number" min={1} max={100} value={form.marks} onChange={(e) => set('marks', e.target.value)} invalid={!!errors.marks} />
                  </Field>
                  <Field label="Difficulty" error={errors.difficulty}>
                    <Select value={form.difficulty} onChange={(e) => set('difficulty', e.target.value as Difficulty)}>
                      {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
                    </Select>
                  </Field>
                  <Field label="Java topic" error={errors.topic}>
                    <Select value={form.topic} onChange={(e) => set('topic', e.target.value)}>
                      <option value="">No topic</option>
                      {topics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </Select>
                  </Field>
                </div>
                <Switch checked={form.is_active} onChange={(v) => set('is_active', v)} label="Active"
                  description="Inactive questions stay in the bank but are flagged so they are not picked for new examinations." />
              </div>
            </Card>
          </div>

          <div className="lg:sticky lg:top-6 lg:self-start">
            <Card>
              <CardHeader title="Student preview" description="How the question appears in an examination."
                action={<Badge>{form.marks || 0} mark{Number(form.marks) === 1 ? '' : 's'}</Badge>} />
              <div className="p-5">
                <McqStudentView statement={form.statement} codeSnippet={form.code_snippet} allowMultiple={form.allow_multiple}
                  options={form.options.map((o) => ({ id: o.key, text: o.text }))} />
              </div>
            </Card>
          </div>
        </div>

        <StickyBar>
          <span className="text-[0.8125rem] text-dim">{dirty ? 'Unsaved changes' : editing ? 'All changes saved' : 'Fill in the question, then save.'}</span>
          <span className="ml-auto flex items-center gap-2">
            <Button variant="ghost" onClick={() => navigate('/faculty/question-bank')} disabled={save.isPending}>Cancel</Button>
            <Button type="submit" variant="primary" loading={save.isPending}>{editing ? 'Save question' : 'Create question'}</Button>
          </span>
        </StickyBar>
      </form>
    </Page>
  );
}
