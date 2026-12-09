/** Malpractice log for one examination attempt, with the faculty decision to book or clear it. */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, Table, Td, Th, Tr } from '@/components/ui';

export interface Violation { kind: string; label: string; counted: boolean; ip_address: string | null; created_at: string }

export default function MalpracticeCard({ attemptId, malpractice, note, violations, count, limit }: {
  attemptId: number; malpractice: boolean; note: string; violations: Violation[]; count: number; limit: number;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const decide = useMutation({
    mutationFn: (book: boolean) => api.patch(`/api/exams/faculty/attempts/${attemptId}/`, { malpractice: book, note: reason.trim() }),
    onSuccess: (_d, book) => {
      toast.success(book ? 'Attempt booked for malpractice' : 'Malpractice booking cleared');
      setOpen(false);
      setReason('');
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
          ? <Button size="sm" icon={ShieldCheck} loading={decide.isPending} onClick={() => decide.mutate(false)}>Clear booking</Button>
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
      <Modal open={open} onClose={() => setOpen(false)} title="Book this attempt for malpractice?" size="sm"
        description="The attempt is flagged in results and exports, and the student sees that it was reported. You can clear it later."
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
