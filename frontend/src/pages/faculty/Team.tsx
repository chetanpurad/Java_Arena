import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, MailPlus, ShieldAlert, Trash2, UserCheck, UserX, UsersRound } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useAuth, type Department, type User } from '@/lib/auth';
import { formatDate, timeAgo, type Tone } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import {
  Alert, Avatar, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, IconButton, Input, Modal, PageHeader, QueryState, Select,
  SkeletonRows, Table, Td, Th, Tr,
} from '@/components/ui';
import { AccessBadge, AccessButton, AccessChoice } from './assess/StudentAccess';
import { useDepartments } from './Students';

interface Invite {
  id: number; email: string; full_name: string; department: Department | null; exams_only: boolean; invited_by: string;
  created_at: string; expires_at: string; status: 'pending' | 'accepted' | 'expired'; invite_link?: string;
}

const STATUS_TONE: Record<Invite['status'], Tone> = { pending: 'warning', accepted: 'success', expired: 'neutral' };

function InviteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const departments = useDepartments();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('');
  const [examsOnly, setExamsOnly] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [created, setCreated] = useState<Invite | null>(null);
  const [copied, setCopied] = useState(false);

  const reset = () => { setEmail(''); setName(''); setDepartment(''); setExamsOnly(true); setErrors({}); setFormError(''); setCreated(null); setCopied(false); };
  const close = () => { reset(); onClose(); };

  const invite = useMutation({
    mutationFn: () => api.post<Invite>('/api/auth/team/invites/', {
      email: email.trim(), full_name: name.trim(), exams_only: examsOnly, ...(department ? { department: Number(department) } : {}),
    }),
    onSuccess: (data) => {
      setCreated(data);
      qc.invalidateQueries({ queryKey: ['team-invites'] });
      toast.success(`Invitation created for ${data.email}`);
    },
    onError: (e) => {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors(e.fields);
      else setFormError(errorMessage(e));
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErrors({ email: 'Enter a valid email address.' });
    setErrors({});
    invite.mutate();
  };

  const copy = async () => {
    if (!created?.invite_link) return;
    try {
      await navigator.clipboard.writeText(created.invite_link);
      setCopied(true);
      toast.success('Invitation link copied');
    } catch {
      toast.error('Could not copy automatically. Select the link and copy it manually.');
    }
  };

  if (created) {
    return (
      <Modal open={open} onClose={close} title="Invitation ready" description={`For ${created.email}`}
        footer={<Button variant="primary" onClick={close}>Done</Button>}>
        <div className="space-y-4">
          <Alert tone="warning" title="Copy this link now">
            It is shown only once and expires in 7 days ({formatDate(created.expires_at)}). An email with the same link has also been sent if mail delivery is configured.
          </Alert>
          <Field label="Invitation link">
            <div className="flex gap-2">
              <Input readOnly value={created.invite_link ?? ''} onFocus={(e) => e.currentTarget.select()} className="font-mono text-[0.8rem]" />
              <Button icon={copied ? Check : Copy} onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
            </div>
          </Field>
        </div>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={close} title="Invite faculty" description="Faculty accounts can only be created through an invitation."
      footer={<>
        <Button variant="ghost" onClick={close} disabled={invite.isPending}>Cancel</Button>
        <Button variant="primary" type="submit" form="invite-form" loading={invite.isPending} icon={MailPlus}>Create invitation</Button>
      </>}>
      <form id="invite-form" onSubmit={submit} className="space-y-4" noValidate>
        {formError && <Alert tone="danger">{formError}</Alert>}
        <Field label="Email" required error={errors.email}>
          <Input type="email" value={email} onChange={(e) => { setEmail(e.target.value); setErrors({}); }} invalid={!!errors.email} autoFocus placeholder="name@college.edu" />
        </Field>
        <div>
          <div className="mb-1.5 text-[0.8125rem] font-semibold">What can this person use?</div>
          <AccessChoice value={examsOnly} onChange={setExamsOnly} examsText="Own MCQ examinations in any subject, with Excel upload and results." allText="Also coding problems, all examinations and student accounts." />
        </div>
        <Field label="Full name" hint="Optional. The invitee can change it when accepting." error={errors.full_name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Department" hint="Optional." error={departments.isError ? 'Could not load departments.' : ''}>
          <Select value={department} onChange={(e) => setDepartment(e.target.value)} disabled={departments.isLoading}>
            <option value="">{departments.isLoading ? 'Loading...' : 'No department'}</option>
            {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
          </Select>
        </Field>
      </form>
    </Modal>
  );
}

export default function Team() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const isAdmin = user?.role === 'admin';
  const [inviteOpen, setInviteOpen] = useState(false);
  const [statusTarget, setStatusTarget] = useState<User | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<Invite | null>(null);

  const faculty = useQuery({ queryKey: ['team-faculty'], queryFn: () => api.get<User[]>('/api/auth/team/faculty/'), enabled: isAdmin });
  const invites = useQuery({ queryKey: ['team-invites'], queryFn: () => api.get<Invite[]>('/api/auth/team/invites/'), enabled: isAdmin });

  const toggle = useMutation({
    mutationFn: (u: User) => api.patch<User>(`/api/auth/team/faculty/${u.id}/`, { is_active: !u.is_active }),
    onSuccess: (u) => {
      toast.success(u.is_active ? `${u.full_name} reactivated` : `${u.full_name} deactivated`);
      qc.invalidateQueries({ queryKey: ['team-faculty'] });
      setStatusTarget(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const [accessTarget, setAccessTarget] = useState<User | null>(null);
  const setAccess = useMutation({
    mutationFn: ({ person, examsOnly }: { person: User; examsOnly: boolean }) => api.patch<User>(`/api/auth/team/faculty/${person.id}/`, { exams_only: examsOnly }),
    onSuccess: (u) => {
      toast.success(u.exams_only ? `${u.full_name} can now only conduct examinations` : `${u.full_name} can now use everything`);
      qc.invalidateQueries({ queryKey: ['team-faculty'] });
      setAccessTarget(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const revoke = useMutation({
    mutationFn: (i: Invite) => api.delete(`/api/auth/team/invites/${i.id}/`),
    onSuccess: () => {
      toast.success('Invitation revoked');
      qc.invalidateQueries({ queryKey: ['team-invites'] });
      setRevokeTarget(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (!isAdmin) {
    return (
      <Page>
        <PageHeader title="Faculty Team" />
        <Card>
          <EmptyState icon={ShieldAlert} title="Administrators only"
            description="Only platform administrators can invite faculty and manage faculty accounts. Contact your administrator if you need a colleague added." />
        </Card>
      </Page>
    );
  }

  const deactivating = !!statusTarget?.is_active;
  return (
    <Page wide>
      <PageHeader title="Faculty Team" description="Invite faculty members and control their access. Public faculty registration is disabled."
        actions={<Button variant="primary" icon={MailPlus} onClick={() => setInviteOpen(true)}>Invite faculty</Button>} />

      <div className="space-y-6">
        <Card className="overflow-hidden">
          <CardHeader title="Faculty accounts" description="Everyone with access to the faculty portal." />
          <QueryState query={faculty} skeleton={<SkeletonRows rows={4} />}>
            {(rows) => rows.length === 0 ? <EmptyState icon={UsersRound} title="No faculty accounts" /> : (
              <Table>
                <thead><tr><Th>Name</Th><Th>Role</Th><Th>Department</Th><Th>Status</Th><Th>Access</Th><Th>Last sign in</Th><Th className="text-right">Actions</Th></tr></thead>
                <tbody>
                  {rows.map((f) => {
                    const self = f.id === user?.id;
                    const locked = self || f.role === 'admin';
                    return (
                      <Tr key={f.id}>
                        <Td>
                          <div className="flex items-center gap-3">
                            <Avatar name={f.full_name} />
                            <div className="min-w-0">
                              <div className="truncate font-medium">{f.full_name}{self && <span className="ml-2 text-xs font-normal text-faint">(you)</span>}</div>
                              <div className="truncate text-xs text-faint">{f.email}{f.designation ? ` - ${f.designation}` : ''}</div>
                            </div>
                          </div>
                        </Td>
                        <Td><Badge tone={f.role === 'admin' ? 'accent' : 'neutral'} className="capitalize">{f.role}</Badge></Td>
                        <Td>{f.department ? <span title={f.department.name}>{f.department.code}</span> : <span className="text-faint">-</span>}</Td>
                        <Td><Badge tone={f.is_active ? 'success' : 'neutral'} dot>{f.is_active ? 'Active' : 'Deactivated'}</Badge></Td>
                        <Td>{locked ? <AccessBadge examsOnly={f.exams_only} /> : <AccessButton examsOnly={f.exams_only} name={f.full_name} onClick={() => setAccessTarget(f)} />}</Td>
                        <Td className="whitespace-nowrap text-dim">{f.last_login ? timeAgo(f.last_login) : 'Never'}</Td>
                        <Td className="text-right">
                          {locked
                            ? <span className="text-xs text-faint">{self ? 'Your account' : 'Administrator'}</span>
                            : <Button size="sm" icon={f.is_active ? UserX : UserCheck} onClick={() => setStatusTarget(f)}>{f.is_active ? 'Deactivate' : 'Activate'}</Button>}
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </QueryState>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Invitations" description="Invitation links expire after 7 days and can be used once." />
          <QueryState query={invites} skeleton={<SkeletonRows rows={3} />}>
            {(rows) => rows.length === 0 ? (
              <EmptyState icon={MailPlus} title="No invitations yet" description="Invite a colleague to give them access to the faculty portal."
                action={<Button variant="primary" size="sm" icon={MailPlus} onClick={() => setInviteOpen(true)}>Invite faculty</Button>} />
            ) : (
              <Table>
                <thead><tr><Th>Invitee</Th><Th>Department</Th><Th>Invited by</Th><Th>Sent</Th><Th>Expires</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr></thead>
                <tbody>
                  {rows.map((i) => (
                    <Tr key={i.id}>
                      <Td>
                        <div className="font-medium">{i.email}</div>
                        {i.full_name && <div className="text-xs text-faint">{i.full_name}</div>}
                      </Td>
                      <Td>{i.department?.code ?? <span className="text-faint">-</span>}</Td>
                      <Td className="text-dim">{i.invited_by || '-'}</Td>
                      <Td className="whitespace-nowrap text-dim">{timeAgo(i.created_at)}</Td>
                      <Td className="whitespace-nowrap text-dim">{formatDate(i.expires_at)}</Td>
                      <Td><Badge tone={STATUS_TONE[i.status]} className="capitalize">{i.status}</Badge></Td>
                      <Td className="text-right">
                        {i.status !== 'accepted'
                          ? <IconButton icon={Trash2} label={`${i.status === 'pending' ? 'Revoke' : 'Remove'} invitation for ${i.email}`} className="hover:text-danger" onClick={() => setRevokeTarget(i)} />
                          : <span className="text-xs text-faint">Joined</span>}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </QueryState>
        </Card>
      </div>

      <Modal open={!!accessTarget} onClose={() => setAccessTarget(null)} size="lg" title={`What can ${accessTarget?.full_name ?? ''} use?`} description="The change works immediately."
        footer={<Button variant="ghost" onClick={() => setAccessTarget(null)}>Close</Button>}>
        {accessTarget && <AccessChoice value={accessTarget.exams_only} onChange={(v) => !setAccess.isPending && setAccess.mutate({ person: accessTarget, examsOnly: v })}
          examsText="Own MCQ examinations in any subject, with Excel upload and results." allText="Also coding problems, all examinations and student accounts." />}
      </Modal>
      <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} />
      <ConfirmDialog open={!!statusTarget} onClose={() => setStatusTarget(null)} onConfirm={() => statusTarget && toggle.mutate(statusTarget)}
        loading={toggle.isPending} danger={deactivating} confirmLabel={deactivating ? 'Deactivate' : 'Activate'}
        title={deactivating ? 'Deactivate faculty account?' : 'Activate faculty account?'}
        description={deactivating
          ? `${statusTarget?.full_name} will lose access to the faculty portal immediately. Their topics, questions and examinations are kept.`
          : `${statusTarget?.full_name} will be able to sign in to the faculty portal again.`} />
      <ConfirmDialog open={!!revokeTarget} onClose={() => setRevokeTarget(null)} onConfirm={() => revokeTarget && revoke.mutate(revokeTarget)}
        loading={revoke.isPending} danger confirmLabel="Revoke" title="Revoke this invitation?"
        description={`The invitation link sent to ${revokeTarget?.email} will stop working.`} />
    </Page>
  );
}
