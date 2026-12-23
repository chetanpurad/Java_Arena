/** Re-attempts for one student on one examination: faculty give a new window, the earlier attempt is kept. */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Badge, Button, Card, CardHeader, Field, Input, Modal } from '@/components/ui';
import { keys } from './shared';

export interface Retake {
  id: number; start_at: string; end_at: string; note: string; state: 'scheduled' | 'open' | 'used' | 'missed';
  attempt_id: number | null; granted_by: string; created_at: string;
}

const STATE: Record<Retake['state'], { label: string; tone: 'info' | 'success' | 'neutral' | 'warning' }> = {
  scheduled: { label: 'Scheduled', tone: 'info' }, open: { label: 'Open now', tone: 'success' },
  used: { label: 'Taken', tone: 'neutral' }, missed: { label: 'Not taken (window passed)', tone: 'warning' },
};

/** A Date as the text a <input type="datetime-local"> expects, in the browser's own time zone. */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function RetakeCard({ attemptId, examId, studentId, studentName, durationMinutes, retakes }: {
  attemptId: number; examId: number; studentId: number; studentName: string; durationMinutes?: number; retakes: Retake[];
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [note, setNote] = useState('');
  const refresh = () => { qc.invalidateQueries({ queryKey: keys.attempt(String(attemptId)) }); };

  const show = () => {
    // Suggest tomorrow at 10:00, open for the examination's duration plus half an hour.
    const start = new Date();
    start.setDate(start.getDate() + 1);
    start.setHours(10, 0, 0, 0);
    setStartAt(local(start));
    setEndAt(local(new Date(start.getTime() + ((durationMinutes ?? 60) + 30) * 60000)));
    setNote('');
    setOpen(true);
  };

  const grant = useMutation({
    mutationFn: () => api.post<Retake>(`/api/exams/faculty/${examId}/retakes/`,
      { student: studentId, start_at: new Date(startAt).toISOString(), end_at: new Date(endAt).toISOString(), note: note.trim() }),
    onSuccess: (r) => { setOpen(false); toast.success(`${studentName} can take the examination again from ${formatDate(r.start_at)} to ${formatDate(r.end_at)}.`, { duration: 8000 }); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const withdraw = useMutation({
    mutationFn: (id: number) => api.delete(`/api/exams/faculty/retakes/${id}/`),
    onSuccess: () => { toast.success('Re-attempt withdrawn'); refresh(); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const valid = !!startAt && !!endAt && new Date(endAt) > new Date(startAt) && new Date(endAt) > new Date();
  const pending = retakes.some((r) => r.state === 'scheduled' || r.state === 'open');

  return (
    <Card className="mb-6 overflow-hidden">
      <CardHeader
        title="Re-attempt"
        description="Let this student take the same examination again on another day and time. It works whether they passed or failed, and this attempt and its marks are kept."
        action={<Button size="sm" icon={RotateCcw} onClick={show}>{pending ? 'Change the re-attempt time' : 'Give a re-attempt'}</Button>} />
      {retakes.length > 0 && (
        <ul className="divide-y">
          {retakes.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <CalendarClock className="h-4 w-4 shrink-0 text-accent-text" />
              <span className="font-medium">{formatDate(r.start_at)} <span className="font-normal text-faint">to</span> {formatDate(r.end_at)}</span>
              <Badge tone={STATE[r.state].tone}>{STATE[r.state].label}</Badge>
              {r.note && <span className="text-dim">{r.note}</span>}
              <span className="ml-auto text-xs text-faint">{r.granted_by ? `Given by ${r.granted_by}` : ''}</span>
              {(r.state === 'scheduled' || r.state === 'open') && (
                <Button size="sm" variant="ghost" icon={Trash2} loading={withdraw.isPending && withdraw.variables === r.id} onClick={() => withdraw.mutate(r.id)}>Withdraw</Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={`Re-attempt for ${studentName}`}
        description="Choose when the examination opens and closes for this student. Inside that window they get the full examination time, with a fresh draw of questions."
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="accent" disabled={!valid} loading={grant.isPending} onClick={() => grant.mutate()}>Give re-attempt</Button>
        </>}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Opens at" required><Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} /></Field>
          <Field label="Closes at" required error={startAt && endAt && !valid ? 'Must be after the opening time and in the future.' : undefined}>
            <Input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
          </Field>
        </div>
        <Field label="Reason (optional)" className="mt-4"><Input value={note} maxLength={255} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Was unwell on the examination day" /></Field>
        {pending && <p className="mt-3 text-xs text-warning">This replaces the re-attempt that is already scheduled for this student.</p>}
      </Modal>
    </Card>
  );
}
