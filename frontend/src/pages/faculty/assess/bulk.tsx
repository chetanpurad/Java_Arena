/** Tick many questions in a list and use one action on all of them. Shared by the MCQ and the coding list. */
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { Button, ConfirmDialog } from '@/components/ui';

type Action = 'activate' | 'deactivate' | 'delete';
interface Reply { done: number; in_use: number }

const BOX = 'h-4 w-4 shrink-0 cursor-pointer rounded border-strong accent-[rgb(var(--accent))]';

export function RowCheckbox({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return <label className="-m-2 inline-flex cursor-pointer p-2"><input type="checkbox" className={BOX} checked={checked} onChange={onChange} aria-label={`Select ${label}`} /></label>;
}

/** Selection belongs to the list as it is filtered now: another filter starts with nothing selected. */
export function useSelection(filters: unknown) {
  const [ids, setIds] = useState<Set<number>>(new Set());
  const key = JSON.stringify(filters);
  useEffect(() => setIds(new Set()), [key]);
  return {
    ids, set: setIds,
    toggle: (id: number) => setIds((s) => { const next = new Set(s); if (!next.delete(id)) next.add(id); return next; }),
  };
}

export function BulkBar({ url, queryKey, rows, selection, noun, words, deleteNote, busy }: {
  url: string; queryKey: readonly unknown[]; rows: { id: number; is_active: boolean }[]; selection: ReturnType<typeof useSelection>;
  noun: string; words: { activate: string; deactivate: string; activated: string; deactivated: string }; deleteNote: string;
  /** The list is being replaced by another one. */
  busy?: boolean;
}) {
  const qc = useQueryClient();
  const [asking, setAsking] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const chosen = rows.filter((r) => selection.ids.has(r.id));
  const all = chosen.length === rows.length;
  useEffect(() => { if (box.current) box.current.indeterminate = chosen.length > 0 && !all; });
  const count = (n: number) => `${n} ${noun}${n === 1 ? '' : 's'}`;

  const run = useMutation({
    mutationFn: (action: Action) => api.post<Reply>(url, { action, ids: chosen.map((r) => r.id) }),
    onSuccess: (r, action) => {
      const done = { activate: words.activated, deactivate: words.deactivated, delete: 'deleted' }[action];
      if (r.done) toast.success(`${count(r.done)} ${done}`);
      if (r.in_use) toast.warning(`${count(r.in_use)} not deleted`, { description: 'Used in an examination. Still selected, so you can ' + words.deactivate.toLowerCase() + ' instead.', duration: 9000 });
      if (!r.in_use) selection.set(new Set());       // otherwise only the ones that are still there stay ticked
      qc.invalidateQueries({ queryKey });
      setAsking(false);
    },
    onError: (e) => { setAsking(false); toast.error(errorMessage(e)); },
  });
  const off = run.isPending || busy;

  return (
    <div className="flex min-h-[3.25rem] flex-wrap items-center gap-x-4 gap-y-2 border-b px-5 py-2">
      <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold">
        <input ref={box} type="checkbox" className={BOX} checked={all} disabled={off} onChange={() => selection.set(all ? new Set() : new Set(rows.map((r) => r.id)))} />
        Select all {rows.length > 1 && `(${rows.length})`}
      </label>
      {chosen.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="tabular mr-1 text-sm text-dim" aria-live="polite">{chosen.length} selected</span>
          <Button size="sm" icon={Eye} disabled={off || chosen.every((r) => r.is_active)} onClick={() => run.mutate('activate')}>{words.activate}</Button>
          <Button size="sm" icon={EyeOff} disabled={off || chosen.every((r) => !r.is_active)} onClick={() => run.mutate('deactivate')}>{words.deactivate}</Button>
          <Button size="sm" variant="danger" icon={Trash2} disabled={off} onClick={() => setAsking(true)}>Delete</Button>
        </div>
      )}
      <ConfirmDialog open={asking} onClose={() => setAsking(false)} onConfirm={() => run.mutate('delete')} danger loading={run.isPending}
        title={`Delete ${count(chosen.length)}?`} confirmLabel={`Delete ${chosen.length}`}
        description={`${deleteNote} This cannot be undone. Any that are used in an examination are kept.`} />
    </div>
  );
}
