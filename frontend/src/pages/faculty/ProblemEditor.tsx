import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Copy, Eye, FlaskConical, Lock, Play, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { cn, difficultyTone } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Alert, Badge, Button, Card, CardHeader, ErrorState, Field, IconButton, Input, Modal, PageHeader, Select, Skeleton, Spinner, Switch,
  Tabs, Textarea,
} from '@/components/ui';
import ResultPanel, { type ExecResult } from '@/components/ResultPanel';
import {
  DIFFICULTIES, fieldErrors, keys, newKey, ProblemStudentView, StickyBar, useTopicOptions, useUnsavedWarning,
  type CodingProblem, type Difficulty,
} from './assess/shared';

const CodeEditor = lazy(() => import('@/components/CodeEditor'));

const MARKER = '{{USER_CODE}}';
const MAX_CASES = 50;

const DEFAULT_STARTER = `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        // Write your code here

    }
}
`;

const DRIVER_TEMPLATE = `import java.util.*;

public class Main {
${MARKER}

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        // Read the input, call the student's method and print the result.

    }
}
`;

type TabKey = 'details' | 'sample' | 'code' | 'tests' | 'try';
interface CaseRow { key: string; input_data: string; expected_output: string; is_hidden: boolean }
interface FormState {
  title: string; description: string; input_format: string; output_format: string; constraints: string;
  sample_input: string; sample_output: string; sample_explanation: string; difficulty: Difficulty; topic: string;
  time_limit_seconds: string; memory_limit_mb: string; is_active: boolean; in_library: boolean;
  starter_code: string; function_style: boolean; driver_code: string; cases: CaseRow[];
  kind: 'code' | 'debug'; bug_count: string; hints: string;      // hints: one clue per line
}

const blank = (): FormState => ({
  title: '', description: '', input_format: '', output_format: '', constraints: '', sample_input: '', sample_output: '',
  sample_explanation: '', difficulty: 'Easy', topic: '', time_limit_seconds: '5', memory_limit_mb: '256',
  is_active: false, in_library: true, starter_code: DEFAULT_STARTER, function_style: false, driver_code: '', cases: [],
  kind: 'code', bug_count: '', hints: '',
});

const fromProblem = (p: CodingProblem): FormState => ({
  title: p.title, description: p.description, input_format: p.input_format, output_format: p.output_format, constraints: p.constraints,
  sample_input: p.sample_input, sample_output: p.sample_output, sample_explanation: p.sample_explanation, difficulty: p.difficulty,
  topic: p.topic ? String(p.topic) : '', time_limit_seconds: String(p.time_limit_seconds),
  memory_limit_mb: String(p.memory_limit_mb), is_active: p.is_active, in_library: p.in_library, starter_code: p.starter_code,
  function_style: !!p.driver_code.trim(), driver_code: p.driver_code,
  kind: p.kind ?? 'code', bug_count: p.bug_count ? String(p.bug_count) : '', hints: (p.hints ?? []).join('\n'),
  cases: p.test_cases.map((c) => ({ key: newKey(), input_data: c.input_data, expected_output: c.expected_output, is_hidden: c.is_hidden })),
});

const snapshot = (f: FormState) => JSON.stringify({ ...f, cases: f.cases.map((c) => [c.input_data, c.expected_output, c.is_hidden]) });

/** Which tab holds each field, so validation can jump to the first problem. */
const FIELD_TAB: Record<string, TabKey> = {
  title: 'details', description: 'details', time_limit_seconds: 'details', memory_limit_mb: 'details', topic: 'details',
  difficulty: 'details', input_format: 'details', output_format: 'details', constraints: 'details',
  sample_input: 'sample', sample_output: 'sample', sample_explanation: 'sample',
  starter_code: 'code', driver_code: 'code', test_cases: 'tests',
};

function EditorBox({ value, onChange, height = 'h-80', label }: { value: string; onChange: (v: string) => void; height?: string; label: string }) {
  return (
    <div className={cn('overflow-hidden rounded-lg border border-strong bg-editor', height)}>
      <Suspense fallback={<div className="grid h-full place-items-center"><Spinner className="h-5 w-5" /></div>}>
        <CodeEditor value={value} onChange={onChange} ariaLabel={label} />
      </Suspense>
    </div>
  );
}

export default function ProblemEditor() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { options: topics } = useTopicOptions();
  const [tab, setTab] = useState<TabKey>('details');
  const [form, setForm] = useState<FormState>(blank);
  const [saved, setSaved] = useState(() => snapshot(form));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState(false);
  const [solution, setSolution] = useState('');
  const [testResult, setTestResult] = useState<ExecResult | null>(null);
  const [testError, setTestError] = useState('');

  const query = useQuery({
    queryKey: [...keys.coding, 'detail', id], enabled: editing,
    queryFn: () => api.get<CodingProblem>(`/api/questions/faculty/coding/${id}/`),
  });

  useEffect(() => {
    if (query.data) {
      const f = fromProblem(query.data);
      setForm(f);
      setSaved(snapshot(f));
    }
  }, [query.data]);

  const dirty = useMemo(() => snapshot(form) !== saved, [form, saved]);
  useUnsavedWarning(dirty);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: '' } : e));
  };
  const text = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    set(key, e.target.value as never);
  const setCase = (key: string, patch: Partial<CaseRow>) => {
    setForm((f) => ({ ...f, cases: f.cases.map((c) => (c.key === key ? { ...c, ...patch } : c)) }));
    setErrors((e) => (e.test_cases ? { ...e, test_cases: '' } : e));
  };
  const addCase = (from?: CaseRow) => setForm((f) => {
    if (f.cases.length >= MAX_CASES) return f;
    const row: CaseRow = from ? { ...from, key: newKey() } : { key: newKey(), input_data: '', expected_output: '', is_hidden: true };
    if (!from) return { ...f, cases: [...f.cases, row] };
    const at = f.cases.findIndex((c) => c.key === from.key);
    return { ...f, cases: [...f.cases.slice(0, at + 1), row, ...f.cases.slice(at + 1)] };
  });

  const driver = form.function_style ? form.driver_code : '';
  const hiddenCount = form.cases.filter((c) => c.is_hidden).length;
  const publicCount = form.cases.length - hiddenCount;
  const driverMissingMarker = form.function_style && !!form.driver_code.trim() && !form.driver_code.includes(MARKER);

  const validate = () => {
    const er: Record<string, string> = {};
    if (!form.title.trim()) er.title = 'Enter a title.';
    if (!form.description.trim()) er.description = 'Enter the problem statement.';
    const tl = Number(form.time_limit_seconds);
    if (!Number.isInteger(tl) || tl < 1 || tl > 15) er.time_limit_seconds = 'Between 1 and 15 seconds.';
    const ml = Number(form.memory_limit_mb);
    if (!Number.isInteger(ml) || ml < 64 || ml > 512) er.memory_limit_mb = 'Between 64 and 512 MB.';
    if (!form.sample_output.trim() && form.cases.length === 0) er.test_cases = 'Add a sample output or at least one test case.';
    else if (form.cases.some((c) => !c.expected_output.trim())) er.test_cases = 'Every test case needs an expected output.';
    if (form.function_style && !form.driver_code.trim()) er.driver_code = 'Add the driver code, or turn off function-style.';
    return er;
  };

  const showErrors = (er: Record<string, string>) => {
    setErrors(er);
    const first = Object.keys(er).find((k) => er[k]);
    if (first && FIELD_TAB[first]) setTab(FIELD_TAB[first]);
    toast.error('Please fix the highlighted fields.');
  };

  const save = useMutation({
    mutationFn: () => {
      const body = {
        title: form.title.trim(), description: form.description.trim(), input_format: form.input_format.trim(),
        output_format: form.output_format.trim(), constraints: form.constraints.trim(), sample_input: form.sample_input,
        sample_output: form.sample_output, sample_explanation: form.sample_explanation.trim(), difficulty: form.difficulty,
        topic: form.topic ? Number(form.topic) : null, time_limit_seconds: Number(form.time_limit_seconds),
        memory_limit_mb: Number(form.memory_limit_mb), is_active: form.is_active, in_library: form.in_library,
        starter_code: form.starter_code, driver_code: driver,
        kind: form.kind, bug_count: form.kind === 'debug' ? Number(form.bug_count) || 0 : 0,
        hints: form.kind === 'debug' ? form.hints.split('\n').map((h) => h.trim()).filter(Boolean) : [],
        test_cases: form.cases.map((c) => ({ input_data: c.input_data, expected_output: c.expected_output, is_hidden: c.is_hidden })),
      };
      return editing ? api.patch<CodingProblem>(`/api/questions/faculty/coding/${id}/`, body) : api.post<CodingProblem>('/api/questions/faculty/coding/', body);
    },
    onSuccess: (p) => {
      const f = fromProblem(p);
      setForm(f);
      setSaved(snapshot(f));
      qc.invalidateQueries({ queryKey: keys.coding });
      toast.success(editing ? 'Problem saved' : 'Problem created');
      if (!editing) navigate(`/faculty/problems/${p.id}`, { replace: true });
    },
    onError: (e) => {
      const fe = fieldErrors(e);
      if (Object.keys(fe).length) showErrors(fe); else toast.error(errorMessage(e));
    },
  });

  const submit = () => {
    const er = validate();
    if (Object.keys(er).length) return showErrors(er);
    setErrors({});
    save.mutate();
  };

  const draftCases = useMemo(() => [
    ...(form.sample_output.trim() ? [{ input_data: form.sample_input, expected_output: form.sample_output, is_hidden: false }] : []),
    ...form.cases.filter((c) => c.expected_output.trim()).map((c) => ({ input_data: c.input_data, expected_output: c.expected_output, is_hidden: c.is_hidden })),
  ], [form.sample_input, form.sample_output, form.cases]);

  const testRun = useMutation({
    mutationFn: () => api.post<ExecResult>('/api/submissions/faculty/test-run/', {
      code: solution, driver_code: driver, time_limit_seconds: Number(form.time_limit_seconds) || 5,
      memory_limit_mb: Number(form.memory_limit_mb) || 256, test_cases: draftCases,
    }),
    onMutate: () => { setTestError(''); setTestResult(null); },
    onSuccess: (r) => setTestResult(r),
    onError: (e) => setTestError(e instanceof ApiError && e.status === 503
      ? `The Java execution service is unavailable. ${e.message}`
      : errorMessage(e)),
  });

  const back = <Link to="/faculty/problems"><Button variant="ghost" size="sm" icon={ArrowLeft}>Coding Problems</Button></Link>;

  if (editing && query.isLoading) {
    return <Page><Skeleton className="h-8 w-72" /><Skeleton className="mt-6 h-10 w-full" /><Skeleton className="mt-4 h-96 w-full" /></Page>;
  }
  if (editing && query.isError) return <Page>{back}<ErrorState error={query.error} onRetry={() => query.refetch()} /></Page>;

  const tabErrors = (t: TabKey) => Object.keys(errors).some((k) => errors[k] && FIELD_TAB[k] === t);
  const tabLabel = (t: TabKey, label: string) => <span className="flex items-center gap-1.5">{label}{tabErrors(t) && <span className="h-1.5 w-1.5 rounded-full bg-danger" />}</span>;

  return (
    <Page>
      <PageHeader back={back}
        title={<span className="flex flex-wrap items-center gap-3">{editing ? (form.title || 'Edit coding problem') : 'New coding problem'}
          <Badge tone={form.is_active ? 'success' : 'neutral'} dot>{form.is_active ? 'Published' : 'Hidden'}</Badge></span>}
        description="Students write Java that is compiled and run in an isolated sandbox against these test cases."
        actions={<Button icon={Eye} onClick={() => setPreview(true)}>Preview as student</Button>} />

      <Tabs className="mb-6" value={tab} onChange={setTab} tabs={[
        { value: 'details', label: tabLabel('details', 'Details') },
        { value: 'sample', label: tabLabel('sample', 'Sample') },
        { value: 'code', label: tabLabel('code', 'Code') },
        { value: 'tests', label: tabLabel('tests', 'Test cases'), count: form.cases.length },
        { value: 'try', label: 'Test before publishing' },
      ]} />

      {tab === 'details' && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card>
            <CardHeader title="Problem" description="Wrap text in `backticks` to show it as inline code." />
            <div className="space-y-4 p-5">
              <Field label="Problem title" required error={errors.title}>
                <Input value={form.title} onChange={text('title')} invalid={!!errors.title} maxLength={200} />
              </Field>
              <Field label="Problem statement" required error={errors.description}>
                <Textarea value={form.description} onChange={text('description')} rows={7} invalid={!!errors.description} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Input description" error={errors.input_format}><Textarea value={form.input_format} onChange={text('input_format')} rows={3} /></Field>
                <Field label="Output description" error={errors.output_format}><Textarea value={form.output_format} onChange={text('output_format')} rows={3} /></Field>
              </div>
              <Field label="Constraints" hint="One per line, e.g. 1 <= n <= 10^5" error={errors.constraints}>
                <Textarea mono value={form.constraints} onChange={text('constraints')} rows={3} spellCheck={false} />
              </Field>
            </div>
          </Card>
          <div className="space-y-6">
            <Card>
              <CardHeader title="Classification" />
              <div className="space-y-4 p-5">
                <Field label="Challenge type" hint={form.kind === 'debug' ? 'Students get a program that is already written but has bugs, and repair it.' : 'Students write the program themselves.'}>
                  <Select value={form.kind} onChange={(e) => set('kind', e.target.value as FormState['kind'])}>
                    <option value="code">Write the code</option>
                    <option value="debug">Debug the code</option>
                  </Select>
                </Field>
                {form.kind === 'debug' && (
                  <>
                    <Field label="Number of bugs" hint="Shown to students, e.g. '3 bugs are hiding'. Leave empty to not tell them." error={errors.bug_count}>
                      <Input type="number" min={0} max={20} value={form.bug_count} onChange={text('bug_count')} />
                    </Field>
                    <Field label="Clues" hint="One per line, at most 5. A student can open them one at a time in practice. They are never shown in an examination." error={errors.hints}>
                      <Textarea value={form.hints} onChange={text('hints')} rows={3} />
                    </Field>
                  </>
                )}
                <Field label="Difficulty">
                  <Select value={form.difficulty} onChange={text('difficulty')}>{DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}</Select>
                </Field>
                <Field label="Java topic" error={errors.topic}>
                  <Select value={form.topic} onChange={text('topic')}>
                    <option value="">No topic</option>
                    {topics.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </Select>
                </Field>
              </div>
            </Card>
            <Card>
              <CardHeader title="Execution limits" description="Applied to every test case." />
              <div className="grid grid-cols-2 gap-4 p-5">
                <Field label="Time limit (s)" error={errors.time_limit_seconds}>
                  <Input type="number" min={1} max={15} value={form.time_limit_seconds} onChange={text('time_limit_seconds')} invalid={!!errors.time_limit_seconds} />
                </Field>
                <Field label="Memory (MB)" error={errors.memory_limit_mb}>
                  <Input type="number" min={64} max={512} step={32} value={form.memory_limit_mb} onChange={text('memory_limit_mb')} invalid={!!errors.memory_limit_mb} />
                </Field>
              </div>
            </Card>
            <Card>
              <CardHeader title="Visibility" />
              <div className="space-y-4 p-5">
                <Switch checked={form.is_active} onChange={(v) => set('is_active', v)} label="Published" description="Unpublished problems are hidden from students." />
                <Switch checked={form.in_library} onChange={(v) => set('in_library', v)} label="Show in practice library"
                  description="Turn off to keep this problem for examinations only." />
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === 'sample' && (
        <Card>
          <CardHeader title="Sample test case" description="Shown to students in the problem description and used when they press Run. Whitespace is preserved exactly." />
          <div className="space-y-4 p-5">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Sample input" error={errors.sample_input}>
                <Textarea mono value={form.sample_input} onChange={text('sample_input')} rows={6} spellCheck={false} className="whitespace-pre" />
              </Field>
              <Field label="Sample output" error={errors.sample_output}>
                <Textarea mono value={form.sample_output} onChange={text('sample_output')} rows={6} spellCheck={false} className="whitespace-pre" />
              </Field>
            </div>
            <Field label="Sample explanation" hint="Optional. Explain why the sample output is correct." error={errors.sample_explanation}>
              <Textarea value={form.sample_explanation} onChange={text('sample_explanation')} rows={3} />
            </Field>
            <Alert tone="info" title="How output is compared">
              Line endings are normalised, trailing spaces on each line and trailing blank lines are ignored. Everything else, including letter case and spacing inside a line, must match exactly.
            </Alert>
          </div>
        </Card>
      )}

      {tab === 'code' && (
        <div className="space-y-6">
          <Card>
            <CardHeader title={form.kind === 'debug' ? 'Program with the bugs in it' : 'Starter Java code'}
              description={form.kind === 'debug'
                ? 'The broken program students are given. It should compile and run but give wrong answers (or, for a harder challenge, fail to compile). Check on the Try it tab that it fails, and that your repaired version passes.'
                : 'What students see in the editor when they open the problem.'}
              action={<Button size="sm" onClick={() => set('starter_code', form.function_style ? '    // Write your method here\n' : DEFAULT_STARTER)}>Reset to template</Button>} />
            <div className="p-5">
              <EditorBox value={form.starter_code} onChange={(v) => set('starter_code', v)} label="Starter code" />
              {errors.starter_code && <p className="mt-2 text-xs text-danger">{errors.starter_code}</p>}
            </div>
          </Card>
          <Card>
            <CardHeader title="Function-style problem" description="Students write only a method; your hidden driver reads the input, calls it and prints the result." />
            <div className="space-y-4 p-5">
              <Switch checked={form.function_style} label="Use hidden driver code"
                description="Students never see the driver. Leave off for classic problems where students write the whole program."
                onChange={(v) => { set('function_style', v); if (v && !form.driver_code.trim()) set('driver_code', DRIVER_TEMPLATE); }} />
              {form.function_style && (<>
                <Alert tone="info" title={`The ${MARKER} marker`}>
                  When a student runs or submits, their code replaces the <code className="font-mono">{MARKER}</code> marker inside this driver and the combined program is compiled. Place the marker inside the class body where the student's method should go.
                </Alert>
                <EditorBox value={form.driver_code} onChange={(v) => set('driver_code', v)} label="Hidden driver code" />
                {errors.driver_code && <Alert tone="danger">{errors.driver_code}</Alert>}
                {driverMissingMarker && (
                  <Alert tone="warning" title="The driver has no marker">
                    Without <code className="font-mono">{MARKER}</code> the driver is simply appended after the student's code, which rarely compiles in Java. Add the marker where the student's code belongs.
                  </Alert>
                )}
              </>)}
            </div>
          </Card>
        </div>
      )}

      {tab === 'tests' && (
        <Card>
          <CardHeader title="Test cases"
            description="Public cases are shown to students and used by Run. Hidden cases are used only on Submit and are never sent to students."
            action={<>
              <Badge>{publicCount} public</Badge>
              <Badge tone="accent"><Lock className="h-3 w-3" />{hiddenCount} hidden</Badge>
              <Button size="sm" variant="primary" icon={Plus} disabled={form.cases.length >= MAX_CASES} onClick={() => addCase()}>Add test case</Button>
            </>} />
          <div className="space-y-4 p-5">
            {errors.test_cases && <Alert tone="danger">{errors.test_cases}</Alert>}
            {form.sample_output.trim() && (
              <p className="text-[0.8125rem] text-dim">The sample from the Sample tab is always judged as the first (public) test case, so you do not need to repeat it here.</p>
            )}
            {form.cases.length === 0 ? (
              <div className="rounded-lg border border-dashed px-6 py-10 text-center">
                <FlaskConical className="mx-auto h-5 w-5 text-faint" />
                <p className="mt-3 text-sm font-medium">No test cases yet</p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-dim">Add hidden test cases covering edge cases and large inputs so that only correct solutions are accepted.</p>
                <Button size="sm" icon={Plus} className="mt-4" onClick={() => addCase()}>Add test case</Button>
              </div>
            ) : form.cases.map((c, i) => (
              <div key={c.key} className="rounded-lg border">
                <div className="flex flex-wrap items-center gap-3 border-b bg-subtle/50 px-4 py-2">
                  <span className="text-[0.8125rem] font-medium">Test case {i + 1}</span>
                  <Badge tone={c.is_hidden ? 'accent' : 'neutral'}>{c.is_hidden ? 'Hidden' : 'Public'}</Badge>
                  <span className="ml-auto flex items-center gap-3">
                    <Switch checked={c.is_hidden} onChange={(v) => setCase(c.key, { is_hidden: v })} label="Hidden" />
                    <IconButton icon={Copy} label={`Duplicate test case ${i + 1}`} disabled={form.cases.length >= MAX_CASES} onClick={() => addCase(c)} />
                    <IconButton icon={Trash2} label={`Remove test case ${i + 1}`} className="hover:text-danger"
                      onClick={() => setForm((f) => ({ ...f, cases: f.cases.filter((x) => x.key !== c.key) }))} />
                  </span>
                </div>
                <div className="grid gap-4 p-4 md:grid-cols-2">
                  <Field label="Input (stdin)">
                    <Textarea mono value={c.input_data} onChange={(e) => setCase(c.key, { input_data: e.target.value })} rows={4} spellCheck={false} className="whitespace-pre" />
                  </Field>
                  <Field label="Expected output" required>
                    <Textarea mono value={c.expected_output} onChange={(e) => setCase(c.key, { expected_output: e.target.value })} rows={4} spellCheck={false}
                      className="whitespace-pre" invalid={!!errors.test_cases && !c.expected_output.trim()} />
                  </Field>
                </div>
              </div>
            ))}
            {form.cases.length > 0 && <p className="tabular text-right text-xs text-faint">{form.cases.length} of {MAX_CASES} test cases</p>}
          </div>
        </Card>
      )}

      {tab === 'try' && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Card className="overflow-hidden">
            <CardHeader title="Reference solution"
              description={form.function_style ? 'Write only the method, exactly as a student would. It is spliced into your driver.' : 'Write a complete program that solves the problem.'}
              action={<>
                <Button size="sm" onClick={() => setSolution(form.starter_code)}>Load starter</Button>
                <Button size="sm" variant="accent" icon={Play} loading={testRun.isPending} disabled={!solution.trim() || draftCases.length === 0}
                  onClick={() => testRun.mutate()}>Run against test cases</Button>
              </>} />
            <div className="h-[26rem] bg-editor">
              <Suspense fallback={<div className="grid h-full place-items-center"><Spinner className="h-5 w-5" /></div>}>
                <CodeEditor value={solution} onChange={setSolution} onRun={() => solution.trim() && draftCases.length > 0 && !testRun.isPending && testRun.mutate()} ariaLabel="Reference solution" />
              </Suspense>
            </div>
            <p className="border-t px-5 py-2.5 text-xs text-faint">
              Runs against the current, unsaved form: {draftCases.length} test case{draftCases.length === 1 ? '' : 's'} (sample included). Nothing is stored. The solution is not saved with the problem.
            </p>
          </Card>
          <Card className="overflow-hidden">
            <CardHeader title="Result" description="Hidden test cases are shown in full here because you are faculty." />
            {draftCases.length === 0 && <div className="p-4"><Alert tone="warning">Add a sample output or a test case with an expected output before testing.</Alert></div>}
            {testError && <div className="p-4"><Alert tone="danger" title="Could not run the solution">{testError}</Alert></div>}
            <div className="min-h-[16rem]">
              {!testError && <ResultPanel result={testResult} running={testRun.isPending} runningLabel="Compiling and running in the sandbox..."
                idleHint="Write a reference solution and run it to verify your test cases before publishing." />}
            </div>
          </Card>
        </div>
      )}

      <StickyBar>
        <span className="text-[0.8125rem] text-dim">{dirty ? 'Unsaved changes' : editing ? 'All changes saved' : 'Not saved yet'}</span>
        <span className="ml-auto flex items-center gap-2">
          <Button variant="ghost" onClick={() => navigate('/faculty/problems')} disabled={save.isPending}>{dirty ? 'Cancel' : 'Close'}</Button>
          <Button variant="primary" loading={save.isPending} disabled={editing && !dirty} onClick={submit}>{editing ? 'Save problem' : 'Create problem'}</Button>
        </span>
      </StickyBar>

      <Modal open={preview} onClose={() => setPreview(false)} size="xl"
        title={<span className="flex flex-wrap items-center gap-2">{form.title || 'Untitled problem'}
          <Badge tone={difficultyTone(form.difficulty)}>{form.difficulty}</Badge></span>}
        description="This is what a student sees. Hidden test cases and driver code are never included."
        footer={<Button onClick={() => setPreview(false)}>Close preview</Button>}>
        <ProblemStudentView problem={{
          description: form.description, input_format: form.input_format, output_format: form.output_format, constraints: form.constraints,
          sample_input: form.sample_input, sample_output: form.sample_output, sample_explanation: form.sample_explanation,
          time_limit_seconds: Number(form.time_limit_seconds) || 0, memory_limit_mb: Number(form.memory_limit_mb) || 0,
          starter_code: form.starter_code,
          public_test_cases: form.cases.filter((c) => !c.is_hidden).map((c) => ({ input: c.input_data, expected: c.expected_output })),
          hidden_test_case_count: hiddenCount,
        }} />
      </Modal>
    </Page>
  );
}
