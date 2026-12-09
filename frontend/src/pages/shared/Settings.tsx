import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, LogOut, Monitor, Moon, ScrollText, Server, Sun, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { facultyLoginPath, isFaculty, useAuth } from '@/lib/auth';
import { useTheme, type ThemeChoice } from '@/lib/theme';
import { cn, timeAgo } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { Badge, Button, Card, CardHeader, EmptyState, Field, PageHeader, QueryState, SkeletonRows, Table, Td, Th, Tr } from '@/components/ui';
import { PasswordInput } from '../auth/AuthLayout';
import { passwordProblem } from '../auth/Register';

const THEMES: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'System', icon: Monitor },
];

interface AuditRow { id: number; actor: string; action: string; summary: string; created_at: string }

function RunnerStatus() {
  const health = useQuery({
    queryKey: ['runner-health'], retry: false, refetchInterval: 30_000,
    queryFn: async () => {
      try {
        return await api.get<any>('/api/submissions/faculty/runner-health/');
      } catch (e) {
        if (e instanceof ApiError && e.data) return e.data;
        throw e;
      }
    },
  });
  const ok = health.data?.ok;
  return (
    <Card>
      <CardHeader title="Java execution service" description="The isolated sandbox that compiles and runs student code."
        action={<Button size="sm" onClick={() => health.refetch()} loading={health.isFetching}>Check now</Button>} />
      <div className="flex items-start gap-3 p-5">
        <span className={cn('grid h-9 w-9 shrink-0 place-items-center rounded-lg', ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>
          {ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
        </span>
        <div className="text-sm">
          <div className="font-medium">{health.isLoading ? 'Checking...' : ok ? 'Operational' : 'Unavailable'}</div>
          <div className="text-dim">
            {health.isLoading ? 'Contacting the runner service.'
              : ok ? `Docker ${health.data.docker} - ${Object.entries(health.data.languages || {}).map(([k, v]: any) => `${k} (${v.image})`).join(', ')} - up to ${health.data.max_concurrency} concurrent sandboxes`
              : health.data?.error || 'The runner service is not reachable. Students cannot run or submit code until it is started.'}
          </div>
        </div>
        <Server className="ml-auto h-4 w-4 text-faint" />
      </div>
    </Card>
  );
}

function AuditLog() {
  const { user } = useAuth();
  const logs = useQuery({ queryKey: ['audit'], queryFn: () => api.get<AuditRow[]>('/api/auth/audit/') });
  return (
    <Card>
      <CardHeader title="Audit log" description={user?.role === 'admin' ? 'Recent faculty and administrator actions.' : 'Your recent actions on the platform.'} />
      <QueryState query={logs} skeleton={<SkeletonRows rows={4} />}>
        {(rows) => rows.length === 0 ? <EmptyState icon={ScrollText} title="No activity yet" description="Important actions such as publishing topics or editing questions appear here." /> : (
          <div className="max-h-96 overflow-y-auto">
            <Table>
              <thead><tr><Th>Action</Th><Th>Details</Th><Th>By</Th><Th className="text-right">When</Th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <Tr key={r.id}>
                    <Td><Badge>{r.action}</Badge></Td>
                    <Td className="max-w-xs truncate text-dim">{r.summary}</Td>
                    <Td>{r.actor}</Td>
                    <Td className="whitespace-nowrap text-right text-dim">{timeAgo(r.created_at)}</Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </QueryState>
    </Card>
  );
}

export default function Settings() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const faculty = isFaculty(user);
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const change = useMutation({
    mutationFn: () => api.post('/api/auth/password/change/', { current_password: form.current, new_password: form.next }),
    onSuccess: () => { toast.success('Password changed. Other sessions have been signed out.'); setForm({ current: '', next: '', confirm: '' }); },
    onError: (e) => {
      if (e instanceof ApiError && Object.keys(e.fields).length) setErrors({ current: e.fields.current_password, next: e.fields.new_password });
      else toast.error(errorMessage(e));
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!form.current) er.current = 'Enter your current password.';
    const pw = passwordProblem(form.next);
    if (pw) er.next = pw;
    if (form.next && form.next === form.current) er.next = 'Choose a password different from the current one.';
    if (form.confirm !== form.next) er.confirm = 'Passwords do not match.';
    setErrors(er);
    if (!Object.keys(er).length) change.mutate();
  };

  const signOut = async () => {
    await logout();
    navigate(faculty ? facultyLoginPath() : '/login', { replace: true });
  };

  return (
    <Page>
      <PageHeader title="Settings" description="Appearance, security and session." />
      <div className="space-y-6">
        <Card>
          <CardHeader title="Appearance" description="Choose how JavaArena looks on this device." />
          <div className="grid gap-3 p-5 sm:grid-cols-3">
            {THEMES.map((t) => (
              <button key={t.value} type="button" onClick={() => setTheme(t.value)} aria-pressed={theme === t.value}
                className={cn('flex items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm font-medium transition-colors',
                  theme === t.value ? 'border-accent bg-accent-soft/50 text-fg' : 'border-strong hover:bg-subtle')}>
                <t.icon className="h-4 w-4 text-dim" />{t.label}
                {theme === t.value && <CheckCircle2 className="ml-auto h-4 w-4 text-accent" />}
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Password" description="Changing your password signs out your other sessions." />
          <form onSubmit={submit} className="space-y-4 p-5" noValidate>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Current password" error={errors.current}>
                <PasswordInput value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} autoComplete="current-password" invalid={!!errors.current} />
              </Field>
              <Field label="New password" error={errors.next} hint="At least 8 characters.">
                <PasswordInput value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} autoComplete="new-password" invalid={!!errors.next} />
              </Field>
              <Field label="Confirm new password" error={errors.confirm}>
                <PasswordInput value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" invalid={!!errors.confirm} />
              </Field>
            </div>
            <div className="flex justify-end"><Button type="submit" variant="primary" loading={change.isPending}>Change password</Button></div>
          </form>
        </Card>

        {faculty && <RunnerStatus />}
        {faculty && <AuditLog />}

        <Card>
          <CardHeader title="Session" description={`Signed in as ${user?.email}`} action={<Button icon={LogOut} onClick={signOut}>Sign out</Button>} />
        </Card>
      </div>
    </Page>
  );
}
