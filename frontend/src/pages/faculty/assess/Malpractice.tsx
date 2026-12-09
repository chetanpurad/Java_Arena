/** Malpractice log for one examination attempt, with the faculty decision to book or clear it. */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Modal, Table, Td, Th, Tr } from '@/components/ui';

export interface Violation { kind: string; label: string; counted: boolean; ip_address: string | null; created_at: string }

export default function MalpracticeCard({ attemptId, malpractice, note, violations, count, limit }: {
  attemptId: number; malpractice: boolean; note: string; violations: Violation[]; count: number; limit: number;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const navigate = useNavigate();
  const decide = useMutation({
    mutationFn: (book: boolean) => api.patch<{ reattempt?: boolean; exam_id?: number; student?: string; window_open?: boolean }>(
      `/api/exams/faculty/attempts/${attemptId}/`, { malpractice: book, note: reason.trim() }),
    onSuccess: (res, book) => {
      setOpen(false);
      setConfirmClear(false);
      setReason('');
      if (!book && res.reattempt) {
        // The booked attempt no longer exists: go back to the examination's results.
        if (res.window_open) toast.success(`${res.student} can now take the examination again from the beginning.`);
        else toast.warning(`Cleared. The examination window is closed, so extend its end time for ${res.student} to re-attempt.`, { duration: 9000 });
        qc.removeQueries({ queryKey: ['faculty', 'exams', 'attempt', String(attemptId)] });
        navigate(`/faculty/results/exams/${res.exam_id}`, { replace: true });
      } else {
        toast.success('Attempt booked for malpractice');
      }
      qc.invalidateQueries();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Card className="mb-6 overflow-hidden">
      <CardHeader
        title={<span className="flex items-center gap-2">Examination integrity
          {malpractice ? <Badge tone="danger" dot>Booked for malpractice</Badge> : count > 0 ? <Badge tone="warning">{count} violation{count === 1 ? '' : 's'}</Badge> : <Badge tone="success">Clean</Badge>}</span>}
        description={malpractice ? (note || 'This attempt has been booked for malpractice.')
          : limit ? `Attempts are closed automatically and booked after ${limit} violations.` : 'Violations are recorded; this examination has no automatic limit.'}
        action={malpractice
          ? <Button size="sm" icon={ShieldCheck} onClick={() => setConfirmClear(true)}>Clear and allow re-attempt</Button>
          : <Button size="sm" variant="danger" icon={ShieldAlert} onClick={() => setOpen(true)}>Book malpractice</Button>} />
      {violations.length === 0 ? (
        <EmptyState icon={ShieldCheck} className="py-8" title="No violations recorded" description="The student stayed in the examination screen throughout this attempt." />
      ) : (
        <div className="max-h-72 overflow-y-auto">
          <Table>
            <thead><tr><Th>#</Th><Th>Violation</Th><Th>Counts towards limit</Th><Th>IP address</Th><Th className="text-right">Time</Th></tr></thead>
            <tbody>
              {violations.map((v, i) => (
                <Tr key={i}>
                  <Td className="tabular text-faint">{i + 1}</Td>
                  <Td className="font-medium">{v.label}</Td>
                  <Td>{v.counted ? <Badge tone="warning">Yes</Badge> : <span className="text-faint">No (blocked action)</span>}</Td>
                  <Td className="tabular text-dim">{v.ip_address || '-'}</Td>
                  <Td className="tabular whitespace-nowrap text-right text-dim">{formatDate(v.created_at)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
      <ConfirmDialog open={confirmClear} onClose={() => !decide.isPending && setConfirmClear(false)} onConfirm={() => decide.mutate(false)}
        loading={decide.isPending} danger title="Clear malpractice and allow a re-attempt?" confirmLabel="Clear and allow re-attempt"
        description="This attempt is deleted together with all of the student's answers and its violation log. The student can then start the examination again from the beginning, while the examination is still open. This cannot be undone." />
      <Modal open={open} onClose={() => setOpen(false)} title="Book this attempt for malpractice?" size="sm"
        description="The attempt is given zero marks and flagged in results and exports, and the student sees that it was reported. Clearing it later deletes the attempt and lets the student re-attempt."
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={decide.isPending}>Cancel</Button>
          <Button variant="danger" loading={decide.isPending} onClick={() => decide.mutate(true)}>Book malpractice</Button>
        </>}>
        <Field label="Reason" hint="Optional. Recorded in the audit log.">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} placeholder="e.g. Used a phone during the examination" />
        </Field>
      </Modal>
    </Card>
  );
}
