/**
 * MCQs from an Excel file: choose the file, see what was read and which rows have mistakes, then add the good ones.
 * Used in the question bank and while creating an examination (there the questions also bring their marks along).
 */
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { api, download, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { Alert, Badge, Button, Field, Input, Modal } from '@/components/ui';
import { keys, type Difficulty } from './shared';

export interface ImportedMcq {
  row: number; id: number | null; exists: boolean; statement: string; options: string[]; correct: number[]; marks: string; difficulty: Difficulty;
}
interface Reply { questions: ImportedMcq[]; errors: { row: number; message: string }[]; new: number; saved: boolean }

export function useSubjects() {
  return useQuery({ queryKey: [...keys.mcq, 'subjects'], queryFn: () => api.get<string[]>('/api/questions/faculty/mcq/subjects/') }).data ?? [];
}

/** A subject can be typed freely; the ones used before are suggested. */
export function SubjectInput({ value, onChange, invalid, placeholder = 'e.g. Accountancy' }: { value: string; onChange: (v: string) => void; invalid?: boolean; placeholder?: string }) {
  const subjects = useSubjects();
  return (<>
    <Input value={value} onChange={(e) => onChange(e.target.value)} list="subjects-used" maxLength={80} placeholder={placeholder} invalid={invalid} />
    <datalist id="subjects-used">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
  </>);
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function ImportMcqs({ open, onClose, defaultSubject = '', onAdded }: {
  open: boolean; onClose: () => void; defaultSubject?: string;
  /** In the examination editor: the questions are also put into the examination. */
  onAdded?: (questions: ImportedMcq[]) => void;
}) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [subject, setSubject] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const name = subject ?? defaultSubject;

  const send = (chosen: File, save: boolean) => {
    const body = new FormData();
    body.append('file', chosen);
    body.append('subject', name.trim());
    if (save) body.append('save', '1');
    return api.post<Reply>('/api/questions/faculty/mcq/import/', body);
  };
  const check = useMutation({ mutationFn: (chosen: File) => send(chosen, false) });
  const close = () => { setFile(null); setSubject(null); check.reset(); add.reset(); onClose(); };
  const add = useMutation({
    mutationFn: () => send(file!, true),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: keys.mcq });
      onAdded?.(r.questions);
      toast.success(onAdded ? `${plural(r.questions.length, 'question')} added to the examination` : r.new ? `${plural(r.new, 'question')} added` : 'These questions were in the question bank already');
      close();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const choose = (chosen?: File) => {
    if (!chosen) return;
    setFile(chosen);
    check.mutate(chosen);
    if (input.current) input.current.value = '';      // the same file can be chosen again after it was corrected
  };

  const read = check.data;
  const again = read ? read.questions.length - read.new : 0;
  const count = read ? (onAdded ? read.questions.length : read.new) : 0;
  return (
    <Modal open={open} onClose={close} size="lg" title="Upload MCQs from Excel" description="One question in each row. You see everything before it is added."
      footer={<>
        <Button variant="ghost" onClick={close} disabled={add.isPending}>Cancel</Button>
        <Button variant="primary" icon={CheckCircle2} disabled={!count || check.isPending} loading={add.isPending} onClick={() => add.mutate()}>
          {count ? `Add ${plural(count, 'question')}` : 'Add questions'}
        </Button>
      </>}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-subtle/50 px-4 py-3">
          <FileSpreadsheet className="h-6 w-6 shrink-0 text-accent-text" aria-hidden />
          <p className="min-w-[12rem] flex-1 text-sm text-dim">Columns: <strong className="text-fg">Question, Option A, Option B, Option C, Option D, Correct Answer</strong>. Marks, Difficulty and Explanation are optional.</p>
          <Button size="sm" icon={Download} onClick={() => download('/api/questions/faculty/mcq/import-sample/', 'mcq-sample.xlsx').catch((e) => toast.error(errorMessage(e)))}>Sample file</Button>
        </div>
        <Field label="Subject" hint="Any subject. It is saved with every question in this file."><SubjectInput value={name} onChange={setSubject} /></Field>

        <input ref={input} type="file" accept=".xlsx,.csv,.xls" className="hidden" aria-label="Excel file" onChange={(e) => choose(e.target.files?.[0])} />
        <button type="button" onClick={() => input.current?.click()} disabled={check.isPending}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); }}
          className={cn('flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-7 text-center transition-colors hover:border-accent hover:bg-accent-soft/40',
            over ? 'border-accent bg-accent-soft/40' : 'border-strong')}>
          <Upload className="h-6 w-6 text-accent-text" aria-hidden />
          <span className="text-sm font-semibold">{check.isPending ? 'Reading the file...' : file ? file.name : 'Choose the Excel file'}</span>
          <span className="text-xs text-faint">{file ? 'Press to choose another file, or the corrected one' : 'or drop it here (.xlsx or .csv, up to 500 questions)'}</span>
        </button>

        {check.isError && <Alert tone="danger" title="This file cannot be used">{errorMessage(check.error).replace(/^File: /, '')}</Alert>}
        {read && (<>
          <div className="flex flex-wrap gap-2">
            <Badge tone={read.questions.length ? 'success' : 'neutral'}>{plural(read.questions.length, 'question')} ready</Badge>
            {read.errors.length > 0 && <Badge tone="danger">{plural(read.errors.length, 'row')} with a mistake</Badge>}
            {again > 0 && <Badge tone="info">{again} already in the question bank</Badge>}
          </div>
          {read.errors.length > 0 && (
            <Alert tone="danger" title="These rows will not be added">
              <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">{read.errors.map((e) => <li key={e.row}><strong className="text-fg">Row {e.row}:</strong> {e.message}</li>)}</ul>
              <p className="mt-2">Correct them in Excel, save and choose the file again{read.questions.length ? ', or continue without them' : ''}.</p>
            </Alert>
          )}
          {read.questions.length > 0 && (
            <ol className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border">
              {read.questions.map((q) => (
                <li key={q.row} className="px-4 py-3 text-sm">
                  <div className="flex items-start gap-3">
                    <span className="tabular shrink-0 text-xs leading-5 text-faint">Row {q.row}</span>
                    <span className="min-w-0 flex-1 whitespace-pre-wrap font-medium">{q.statement}</span>
                    {q.marks && <Badge>{q.marks} mark{q.marks === '1' ? '' : 's'}</Badge>}
                  </div>
                  <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 pl-12 text-[0.8125rem]">
                    {q.options.map((o, i) => <li key={i} className={q.correct.includes(i) ? 'font-semibold text-success' : 'text-dim'}>{String.fromCharCode(65 + i)}. {o}{q.correct.includes(i) && ' ✓'}</li>)}
                  </ul>
                </li>
              ))}
            </ol>
          )}
          {onAdded && read.questions.some((q) => !q.marks) && (
            <p className="flex items-start gap-2 text-sm text-dim"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />Some questions have no marks in the file. You give them in the next step.</p>
          )}
        </>)}
      </div>
    </Modal>
  );
}
