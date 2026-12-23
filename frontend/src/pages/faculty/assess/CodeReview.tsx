import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CaseSensitive, Check, ChevronDown, CircleAlert, ClipboardCheck, RotateCcw, Sparkles, Wrench, X } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { cn, formatDate, num } from '@/lib/utils';
import { Badge, Button, Input } from '@/components/ui';
import { keys } from './shared';

export interface CaseCheck {
  index: number; verdict: string; kind: 'pass' | 'near' | 'fail'; is_hidden: boolean;
  input: string; expected: string; stdout: string; stderr: string;
}
export interface Analysis {
  state: 'empty' | 'pending' | 'compile_error' | 'repaired' | 'accepted' | 'partial'; fixes?: string[];
  passed: number; total: number; near: number; compile_error: string; compile_output?: string; error_count: number;
  suggested_marks: string | number | null; points: string[]; cases: CaseCheck[];
}
export interface ReviewFields {
  answer_id?: number | null; auto_marks?: string; reviewed?: boolean; review_note?: string;
  reviewed_by?: string; reviewed_at?: string | null; analysis?: Analysis;
}

const QUICK_NOTES = ['Logic is correct', 'Small syntax mistake', 'Only capital letters or spacing differ', 'Ran out of time', 'Partly correct logic'];

function CaseRow({ c }: { c: CaseCheck }) {
  const [open, setOpen] = useState(c.kind === 'near');
  const tone = c.kind === 'pass' ? 'text-success' : c.kind === 'near' ? 'text-warning' : 'text-danger';
  return (
    <li className="rounded-lg border">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm">
        <span className={cn('grid h-5 w-5 shrink-0 place-items-center rounded-full bg-subtle', tone)}>
          {c.kind === 'pass' ? <Check className="h-3 w-3" strokeWidth={3} /> : c.kind === 'near' ? <CaseSensitive className="h-3.5 w-3.5" /> : <X className="h-3 w-3" strokeWidth={3} />}
        </span>
        <span className="font-medium">Test {c.index}</span>
        {c.is_hidden && <Badge>Hidden</Badge>}
        <span className={cn('text-[0.8125rem]', tone)}>
          {c.kind === 'pass' ? 'Passed' : c.kind === 'near' ? 'Right answer, different capitals or spacing' : c.verdict}
        </span>
        <ChevronDown className={cn('ml-auto h-4 w-4 text-faint transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="grid gap-3 border-t p-3 sm:grid-cols-3">
          {([['Input', c.input || '(no input)'], ['Expected output', c.expected], ['Student output', c.stdout || c.stderr || '(nothing printed)']] as const).map(([label, text]) => (
            <div key={label} className="min-w-0">
              <div className="mb-1 text-2xs font-semibold uppercase tracking-wider text-faint">{label}</div>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-md bg-editor px-2.5 py-2 font-mono text-xs leading-5">{text}</pre>
            </div>
          ))}
        </div>
      )}
    </li>
  );
}

/** What the automatic check found in a coding answer, and the marks the faculty member gives after reading it. */
export default function CodeReview({ attemptId, marks, awarded, q, locked }: {
  attemptId: number; marks: string; awarded: string; q: ReviewFields; locked?: boolean;
}) {
  const qc = useQueryClient();
  const a = q.analysis;
  const full = Number(marks);
  const [value, setValue] = useState(q.reviewed ? String(Number(awarded)) : '');
  const [note, setNote] = useState(q.review_note ?? '');
  const [showLog, setShowLog] = useState(false);

  const save = useMutation({
    mutationFn: (body: { marks: number | null; note?: string }) =>
      api.patch<{ awarded_marks: string; score: string; reviewed: boolean }>(`/api/exams/faculty/answers/${q.answer_id}/marks/`, body),
    onSuccess: (r) => {
      toast.success(r.reviewed ? `Marks saved: ${num(r.awarded_marks)} / ${num(marks)}. New total: ${num(r.score)}` : `Back to the automatic marks. Total: ${num(r.score)}`);
      if (!r.reviewed) { setValue(''); setNote(''); }
      qc.invalidateQueries({ queryKey: keys.attempt(String(attemptId)) });
      qc.invalidateQueries({ queryKey: ['faculty', 'exams', 'results'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!a || !q.answer_id) return null;
  const typed = value.trim() === '' ? NaN : Number(value);
  const valid = Number.isFinite(typed) && typed >= 0 && typed <= full;
  const suggested = a.suggested_marks === null ? null : Number(a.suggested_marks);
  const stateTone = a.state === 'accepted' ? 'border-success/40 bg-success-soft' : a.state === 'compile_error' ? 'border-danger/40 bg-danger-soft' : 'border-warning/40 bg-warning-soft';

  return (
    <div className="space-y-4">
      <div className={cn('rounded-xl border px-4 py-3', stateTone)}>
        <div className="flex items-center gap-2 text-sm font-semibold">
          {a.state === 'repaired' ? <Wrench className="h-4 w-4" /> : <CircleAlert className="h-4 w-4" />}{a.state === 'repaired' ? 'Small mistakes corrected, logic tested' : 'What the automatic check found'}
          <span className="tabular ml-auto text-[0.8125rem] font-medium text-dim">Automatic marks: {num(q.auto_marks ?? '0')} / {num(marks)}</span>
        </div>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6">
          {a.points.map((p) => <li key={p}>{p}</li>)}
        </ul>
        {(a.state === 'compile_error' || a.state === 'repaired') && a.compile_error && (
          <div className="mt-3">
            <div className="rounded-md bg-editor px-3 py-2 font-mono text-xs leading-5 text-danger">{a.compile_error}</div>
            {a.compile_output && (
              <button type="button" onClick={() => setShowLog(!showLog)} className="mt-2 text-xs font-medium text-accent-text hover:underline">
                {showLog ? 'Hide' : 'Show'} the full compiler message
              </button>
            )}
            {showLog && <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-editor px-3 py-2 font-mono text-xs leading-5">{a.compile_output}</pre>}
          </div>
        )}
      </div>

      {a.cases.length > 0 && a.state !== 'accepted' && (
        <ul className="space-y-2">{a.cases.map((c) => <CaseRow key={c.index} c={c} />)}</ul>
      )}

      <div className="rounded-xl border border-accent/30 bg-accent-soft/40 p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <ClipboardCheck className="h-4 w-4 text-accent-text" />Marks after your review
          {q.reviewed && <Badge tone="accent">Reviewed{q.reviewed_by ? ` by ${q.reviewed_by}` : ''}{q.reviewed_at ? ` - ${formatDate(q.reviewed_at)}` : ''}</Badge>}
        </div>
        {locked ? <p className="mt-2 text-sm text-dim">This attempt is booked for malpractice, so its total stays zero whatever marks are given here.</p> : null}
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-dim">Marks out of {num(marks)}</span>
            <Input type="number" inputMode="decimal" min={0} max={full} step="0.5" value={value} onChange={(e) => setValue(e.target.value)}
              placeholder={num(q.auto_marks ?? '0')} className="tabular w-28" invalid={value.trim() !== '' && !valid} />
          </label>
          <div className="flex flex-wrap gap-1.5 pb-0.5">
            {suggested !== null && a.state !== 'accepted' && suggested !== Number(q.auto_marks) && (
              <button type="button" onClick={() => setValue(String(suggested))}
                className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-text hover:brightness-110">
                <Sparkles className="h-3.5 w-3.5" />Suggested {num(String(suggested))}
              </button>
            )}
            {[1, 0.75, 0.5, 0.25, 0].map((f) => {
              const m = Math.round(full * f * 4) / 4;
              return (
                <button key={f} type="button" onClick={() => setValue(String(m))}
                  className={cn('tabular rounded-full border px-3 py-1.5 text-xs font-medium hover:bg-subtle', typed === m && 'border-accent text-accent-text')}>
                  {f === 1 ? 'Full' : f === 0 ? 'Zero' : `${f * 100}%`} ({num(String(m))})
                </button>
              );
            })}
          </div>
        </div>
        <label className="mt-3 block">
          <span className="mb-1 block text-xs font-medium text-dim">Remark for the student (optional)</span>
          <Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Logic is correct, one semicolon was missing" />
        </label>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {QUICK_NOTES.map((n) => (
            <button key={n} type="button" onClick={() => setNote(n)} className="rounded-full bg-subtle px-2.5 py-1 text-xs text-dim hover:text-fg">{n}</button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="accent" disabled={!valid} loading={save.isPending && save.variables?.marks !== null}
            onClick={() => save.mutate({ marks: typed, note })}>Save marks</Button>
          {q.reviewed && (
            <Button variant="ghost" icon={RotateCcw} loading={save.isPending && save.variables?.marks === null}
              onClick={() => save.mutate({ marks: null })}>Use automatic marks ({num(q.auto_marks ?? '0')})</Button>
          )}
          {value.trim() !== '' && !valid && <span className="text-xs text-danger">Enter a number from 0 to {num(marks)}.</span>}
        </div>
      </div>
    </div>
  );
}
