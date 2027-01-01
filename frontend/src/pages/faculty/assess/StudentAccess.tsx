/** The administrator's choice of what students can use: everything, or examinations only. */
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ClipboardList, LockOpen } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { cn, SECTIONS, SEMESTERS } from '@/lib/utils';
import { Badge, Button, Checkbox, Field, Modal, Select } from '@/components/ui';

interface AccessState { students: number; exams_only: number; new_students_exams_only: boolean; changed?: number }

export const AccessBadge = ({ examsOnly }: { examsOnly: boolean }) => <Badge tone={examsOnly ? 'warning' : 'success'}>{examsOnly ? 'Exams only' : 'All allowed'}</Badge>;

/** The same label as a button, for the administrator. */
export function AccessButton({ examsOnly, name, busy, onClick }: { examsOnly: boolean; name: string; busy?: boolean; onClick: () => void }) {
  return (
    <button type="button" disabled={busy} title="Press to change" aria-label={`${examsOnly ? 'Exams only' : 'All allowed'}: change access of ${name}`} onClick={onClick}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-strong py-0.5 pl-0.5 pr-2 transition-colors hover:border-accent hover:bg-subtle disabled:opacity-50">
      <AccessBadge examsOnly={examsOnly} /><ChevronDown className="h-3.5 w-3.5 text-dim" aria-hidden />
    </button>
  );
}

/** Two large choices: "Exams only" and "Allow all". */
export function AccessChoice({ value, onChange, examsText, allText }: { value: boolean; onChange: (v: boolean) => void; examsText: string; allText: string }) {
  return (
    <div role="radiogroup" aria-label="Access" className="grid gap-3 sm:grid-cols-2">
      {([[true, 'Exams only', examsText, ClipboardList], [false, 'Allow all', allText, LockOpen]] as const).map(([v, title, text, Icon]) => (
        <button key={title} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={cn('flex items-start gap-3 rounded-xl border p-4 text-left transition-colors', value === v ? 'border-accent bg-accent-soft ring-1 ring-accent' : 'border-strong hover:bg-subtle')}>
          <Icon className="mt-0.5 h-5 w-5 shrink-0 text-accent-text" aria-hidden />
          <span><span className="block text-sm font-bold">{title}</span><span className="mt-0.5 block text-[0.8125rem] text-dim">{text}</span></span>
        </button>
      ))}
    </div>
  );
}

export function useStudentAccess(onDone?: () => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) => api.post<AccessState>('/api/auth/students/access/', body),
    onSuccess: (r, body) => {
      qc.setQueryData(['student-access'], r);
      qc.invalidateQueries({ queryKey: ['students'] });
      const n = r.changed ?? 0;
      toast.success(n ? `${n} student${n === 1 ? '' : 's'} changed to "${body.exams_only ? 'Exams only' : 'Allow all'}"` : 'Saved. These students had this access already.');
      onDone?.();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export default function StudentAccess({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [examsOnly, setExamsOnly] = useState(true);
  const [semester, setSemester] = useState('');
  const [section, setSection] = useState('');
  const [later, setLater] = useState(true);
  const state = useQuery({ queryKey: ['student-access'], enabled: open, queryFn: () => api.get<AccessState>('/api/auth/students/access/') }).data;
  const save = useStudentAccess(onClose);
  const everybody = !semester && !section;
  return (
    <Modal open={open} onClose={onClose} size="lg" title="What can students use?"
      description={state && `${state.exams_only} of ${state.students} students have examinations only. Students who register get "${state.new_students_exams_only ? 'Exams only' : 'Allow all'}".`}
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancel</Button>
        <Button variant="primary" loading={save.isPending} onClick={() => save.mutate({ exams_only: examsOnly, semester, section, new_students: everybody && later })}>
          {examsOnly ? 'Allow exams only' : 'Allow all'}
        </Button>
      </>}>
      <div className="space-y-5">
        <AccessChoice value={examsOnly} onChange={setExamsOnly} examsText="Students see only Examinations and My Results." allText="Examinations, coding challenges and practice." />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Semester"><Select value={semester} onChange={(e) => setSemester(e.target.value)}>
            <option value="">All semesters</option>{SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}</Select></Field>
          <Field label="Section"><Select value={section} onChange={(e) => setSection(e.target.value)}>
            <option value="">All sections</option>{SECTIONS.map((s) => <option key={s} value={s}>Section {s}</option>)}</Select></Field>
        </div>
        {everybody && <Checkbox checked={later} onChange={(e) => setLater(e.target.checked)} label="Also for students who register later" />}
      </div>
    </Modal>
  );
}
