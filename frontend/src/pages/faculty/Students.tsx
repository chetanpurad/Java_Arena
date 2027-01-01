import { useEffect, useState, type FormEvent } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BarChart3, KeyRound, Pencil, UserCheck, UserPlus, UserX, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useAuth, type Department, type User } from '@/lib/auth';
import { SECTIONS, SEMESTERS, timeAgo } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Alert, Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Field, IconButton, Input, Modal, PageHeader,
  Pagination, SearchInput, Select, SkeletonRows, Table, Td, Th, Tr,
} from '@/components/ui';

import StudentAccess, { AccessBadge, AccessButton, AccessChoice, useStudentAccess } from './assess/StudentAccess';

interface StudentPage { count: number; page: number; page_size: number; results: User[] }

export function useDepartments() {
  return useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/api/auth/departments/'), staleTime: 10 * 60_000 });
}

const blank = { full_name: '', usn: '', email: '', department: '', semester: '', section: '', password: '' };
type FormState = typeof blank;

/** Add / edit student. Shared by the student list and the student performance page. */
export function StudentFormModal({ open, onClose, student, onSaved }: {
  open: boolean; onClose: () => void; student?: User | null; onSaved?: (u: User) => void;
}) {
  const qc = useQueryClient();
  const departments = useDepartments();
  const [form, setForm] = useState<FormState>(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const editing = !!student;

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError('');
    setForm(student ? {
      full_name: student.full_name, usn: student.usn ?? '', email: student.email, department: student.department ? String(student.department.id) : '',
      semester: student.semester ? String(student.semester) : '', section: student.section ?? '', password: '',
    } : blank);
  }, [open, student]);

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: '' }));
  };

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        full_name: form.full_name.trim(), usn: form.usn.trim(), email: form.email.trim(), department: Number(form.department),
        semester: Number(form.semester), section: form.section,
      };
      if (form.password) body.password = form.password;
      return editing ? api.patch<User>(`/api/auth/students/${student!.id}/`, body) : api.post<User>('/api/auth/students/', body);
    },
    onSuccess: (u) => {
      toast.success(editing ? 'Student details updated' : `${u.full_name} added`);
      qc.invalidateQueries({ queryKey: ['students'] });
      qc.invalidateQueries({ queryKey: ['student-performance', u.id] });
      qc.invalidateQueries({ queryKey: ['faculty-dashboard'] });
      onSaved?.(u);
      onClose();
    },
    onError: (e) => {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
      else setFormError(errorMessage(e));
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (form.full_name.trim().length < 2) er.full_name = 'Enter the full name.';
    if (!form.usn.trim()) er.usn = 'Enter the Student ID / USN.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) er.email = 'Enter a valid email address.';
    if (!form.department) er.department = 'Select a department.';
    if (!form.semester) er.semester = 'Select a semester.';
    if (!form.section) er.section = 'Select a section.';
    if (!editing && !form.password) er.password = 'Set an initial password.';
    if (form.password && form.password.length < 8) er.password = 'Use at least 8 characters.';
    setErrors(er);
    setFormError('');
    if (!Object.keys(er).length) save.mutate();
  };

  // Keep an unusual stored section selectable when editing.
  const sections = form.section && !SECTIONS.includes(form.section) ? [...SECTIONS, form.section] : SECTIONS;

  return (
    <Modal open={open} onClose={onClose} size="lg" title={editing ? 'Edit student' : 'Add student'}
      description={editing ? 'Update the academic details or reset the password.' : 'Create a student account. Share the password with the student securely.'}
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={save.isPending}>Cancel</Button>
        <Button variant="primary" type="submit" form="student-form" loading={save.isPending}>{editing ? 'Save changes' : 'Add student'}</Button>
      </>}>
      <form id="student-form" onSubmit={submit} className="space-y-4" noValidate>
        {formError && <Alert tone="danger">{formError}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" required error={errors.full_name}><Input value={form.full_name} onChange={set('full_name')} invalid={!!errors.full_name} autoFocus /></Field>
          <Field label="Student ID / USN" required error={errors.usn}><Input value={form.usn} onChange={set('usn')} invalid={!!errors.usn} className="uppercase" placeholder="01FE25BCA000" /></Field>
        </div>
        <Field label="Email" required error={errors.email}><Input type="email" value={form.email} onChange={set('email')} invalid={!!errors.email} /></Field>
        <Field label="Department" required error={errors.department || (departments.isError ? 'Could not load departments.' : '')}>
          <Select value={form.department} onChange={set('department')} invalid={!!errors.department} disabled={departments.isLoading}>
            <option value="">{departments.isLoading ? 'Loading...' : 'Select department'}</option>
            {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Semester" required error={errors.semester}>
            <Select value={form.semester} onChange={set('semester')} invalid={!!errors.semester}>
              <option value="">Select</option>{SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
            </Select>
          </Field>
          <Field label="Section" required error={errors.section}>
            <Select value={form.section} onChange={set('section')} invalid={!!errors.section}>
              <option value="">Select</option>{sections.map((s) => <option key={s} value={s}>Section {s}</option>)}
            </Select>
          </Field>
        </div>
        <Field label={editing ? 'New password' : 'Password'} required={!editing} error={errors.password}
          hint={editing ? 'Leave blank to keep the current password.' : 'At least 8 characters. The student can change it after signing in.'}>
          <Input type="password" value={form.password} onChange={set('password')} invalid={!!errors.password} autoComplete="new-password" />
        </Field>
      </form>
    </Modal>
  );
}

/** Activate / deactivate confirmation. Shared with the student performance page. */
export function StudentStatusDialog({ student, onClose }: { student: User | null; onClose: () => void }) {
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: (s: User) => api.patch<User>(`/api/auth/students/${s.id}/`, { is_active: !s.is_active }),
    onSuccess: (u) => {
      toast.success(u.is_active ? `${u.full_name} can sign in again` : `${u.full_name} has been deactivated`);
      qc.invalidateQueries({ queryKey: ['students'] });
      qc.invalidateQueries({ queryKey: ['student-performance', u.id] });
      qc.invalidateQueries({ queryKey: ['faculty-dashboard'] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const deactivating = !!student?.is_active;
  return (
    <ConfirmDialog open={!!student} onClose={onClose} onConfirm={() => student && toggle.mutate(student)} loading={toggle.isPending}
      danger={deactivating} confirmLabel={deactivating ? 'Deactivate' : 'Activate'}
      title={deactivating ? 'Deactivate this account?' : 'Activate this account?'}
      description={deactivating
        ? `${student?.full_name} will no longer be able to sign in, practise or take examinations. Their submissions and results are kept.`
        : `${student?.full_name} will be able to sign in again.`} />
  );
}

function useDebounced<T>(value: T, delay = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

const PAGE_SIZE = 25;

export default function Students() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const canManage = !user?.exams_only;      // faculty with examinations only can look students up
  const [accessOpen, setAccessOpen] = useState(false);
  const [accessTarget, setAccessTarget] = useState<User | null>(null);
  const access = useStudentAccess(() => setAccessTarget(null));
  const [params, setParams] = useSearchParams();
  const departments = useDepartments();
  const [search, setSearch] = useState(params.get('search') ?? '');
  const debounced = useDebounced(search);
  const [formOpen, setFormOpen] = useState(params.get('add') === '1');
  const [editing, setEditing] = useState<User | null>(null);
  const [statusTarget, setStatusTarget] = useState<User | null>(null);

  const filters = {
    semester: params.get('semester') ?? '', section: params.get('section') ?? '', department: params.get('department') ?? '',
    status: params.get('status') ?? '', page: Math.max(1, Number(params.get('page')) || 1),
  };

  const update = (changes: Record<string, string>) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('add');
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v); else next.delete(k);
      }
      if (!('page' in changes)) next.delete('page');
      return next;
    }, { replace: true });
  };

  // Push the debounced search into the URL (and reset to the first page).
  useEffect(() => {
    if ((params.get('search') ?? '') !== debounced.trim()) update({ search: debounced.trim() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const query = useQuery({
    queryKey: ['students', debounced.trim(), filters.semester, filters.section, filters.department, filters.status, filters.page],
    queryFn: () => api.get<StudentPage>('/api/auth/students/', {
      search: debounced.trim(), semester: filters.semester, section: filters.section, department: filters.department,
      status: filters.status, page: filters.page, page_size: PAGE_SIZE,
    }),
    placeholderData: keepPreviousData,
  });

  const filtered = !!(debounced.trim() || filters.semester || filters.section || filters.department || filters.status);
  const clear = () => { setSearch(''); setParams({}, { replace: true }); };
  const openAdd = () => { setEditing(null); setFormOpen(true); };
  const closeForm = () => { setFormOpen(false); if (params.get('add')) update({}); };
  const rows = query.data?.results ?? [];

  return (
    <Page wide>
      <PageHeader title="Students" description={canManage ? 'Manage student accounts, academic details and access.' : 'Students who can take your examinations.'}
        actions={canManage && <>
          {isAdmin && <Button icon={KeyRound} onClick={() => setAccessOpen(true)}>Exams only / Allow all</Button>}
          <Button variant="primary" icon={UserPlus} onClick={openAdd}>Add student</Button>
        </>} />

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b p-4">
          <SearchInput value={search} onChange={setSearch} placeholder="Search by name, email or USN" className="w-full sm:w-72" />
          <Select aria-label="Filter by semester" value={filters.semester} onChange={(e) => update({ semester: e.target.value })} className="w-auto">
            <option value="">All semesters</option>{SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
          </Select>
          <Select aria-label="Filter by section" value={filters.section} onChange={(e) => update({ section: e.target.value })} className="w-auto">
            <option value="">All sections</option>{SECTIONS.map((s) => <option key={s} value={s}>Section {s}</option>)}
          </Select>
          <Select aria-label="Filter by department" value={filters.department} onChange={(e) => update({ department: e.target.value })} className="w-auto max-w-[14rem]">
            <option value="">All departments</option>{departments.data?.map((d) => <option key={d.id} value={d.id}>{d.code} - {d.name}</option>)}
          </Select>
          <Select aria-label="Filter by status" value={filters.status} onChange={(e) => update({ status: e.target.value })} className="w-auto">
            <option value="">Any status</option><option value="active">Active</option><option value="inactive">Deactivated</option>
          </Select>
          {filtered && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
          {query.data && <span className="tabular ml-auto text-[0.8125rem] text-dim">{query.data.count} student{query.data.count === 1 ? '' : 's'}</span>}
        </div>

        {query.isLoading ? <SkeletonRows rows={8} /> : query.isError ? <ErrorState error={query.error} onRetry={() => query.refetch()} /> : rows.length === 0 ? (
          filtered
            ? <EmptyState icon={Users} title="No students match these filters" description="Try a different search or clear the filters."
                action={<Button size="sm" onClick={clear}>Clear filters</Button>} />
            : <EmptyState icon={Users} title="No students yet" description="Students can register themselves, or you can add them here."
                action={canManage && <Button variant="primary" size="sm" icon={UserPlus} onClick={openAdd}>Add student</Button>} />
        ) : (
          <div className={query.isPlaceholderData ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
            <Table>
              <thead>
                <tr><Th>Student</Th><Th>USN</Th><Th>Department</Th><Th>Sem / Sec</Th><Th>Status</Th>{canManage && <Th>Access</Th>}<Th>Last seen</Th>{canManage && <Th className="text-right">Actions</Th>}</tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <Tr key={s.id} onClick={canManage ? () => navigate(`/faculty/students/${s.id}`) : undefined}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <Avatar name={s.full_name} />
                        <div className="min-w-0">
                          <div className="truncate font-medium">{s.full_name}</div>
                          <div className="truncate text-xs text-faint">{s.email}</div>
                        </div>
                      </div>
                    </Td>
                    <Td className="tabular whitespace-nowrap font-mono text-[0.8rem]">{s.usn || '-'}</Td>
                    <Td>{s.department ? <span title={s.department.name}>{s.department.code}</span> : <span className="text-faint">-</span>}</Td>
                    <Td className="tabular whitespace-nowrap">{s.semester ?? '-'} / {s.section || '-'}</Td>
                    <Td><Badge tone={s.is_active ? 'success' : 'neutral'} dot>{s.is_active ? 'Active' : 'Deactivated'}</Badge></Td>
                    {canManage && <Td onClick={(e) => e.stopPropagation()}>
                      {isAdmin ? <AccessButton examsOnly={s.exams_only} name={s.full_name} busy={access.isPending} onClick={() => setAccessTarget(s)} />
                        : <AccessBadge examsOnly={s.exams_only} />}
                    </Td>}
                    <Td className="whitespace-nowrap text-dim">{s.last_seen_at ? timeAgo(s.last_seen_at) : 'Never'}</Td>
                    {canManage && <Td onClick={(e) => e.stopPropagation()}>
                      {/* Inline actions: a dropdown would be clipped by the scrolling table on the last rows. */}
                      <div className="flex justify-end">
                        <IconButton icon={BarChart3} label={`View performance of ${s.full_name}`} onClick={() => navigate(`/faculty/students/${s.id}`)} />
                        <IconButton icon={Pencil} label={`Edit ${s.full_name}`} onClick={() => { setEditing(s); setFormOpen(true); }} />
                        <IconButton icon={s.is_active ? UserX : UserCheck} label={`${s.is_active ? 'Deactivate' : 'Activate'} ${s.full_name}`}
                          className={s.is_active ? 'hover:text-danger' : 'hover:text-success'} onClick={() => setStatusTarget(s)} /></div>
                    </Td>}
                  </Tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={query.data!.page} pageSize={query.data!.page_size} count={query.data!.count} onPage={(p) => update({ page: String(p) })} />
          </div>
        )}
      </Card>

      <Modal open={!!accessTarget} onClose={() => setAccessTarget(null)} size="lg" title={`What can ${accessTarget?.full_name ?? ''} use?`} description="The change works immediately."
        footer={<Button variant="ghost" onClick={() => setAccessTarget(null)}>Close</Button>}>
        {accessTarget && <AccessChoice value={accessTarget.exams_only} onChange={(v) => !access.isPending && access.mutate({ exams_only: v, ids: [accessTarget.id] })}
          examsText="Only Examinations and My Results." allText="Examinations, coding challenges and practice." />}
      </Modal>
      <StudentAccess open={accessOpen} onClose={() => setAccessOpen(false)} />
      <StudentFormModal open={formOpen && canManage} onClose={closeForm} student={editing} />
      <StudentStatusDialog student={statusTarget} onClose={() => setStatusTarget(null)} />
    </Page>
  );
}
