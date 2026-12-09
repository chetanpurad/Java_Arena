import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { isFaculty, useAuth, type User } from '@/lib/auth';
import { formatDate } from '@/lib/utils';
import { Page } from '@/components/AppShell';
import { Avatar, Badge, Button, Card, CardHeader, Field, Input, PageHeader } from '@/components/ui';

function Detail({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wider text-faint">{label}</dt>
      <dd className="mt-1 text-sm">{value || '-'}</dd>
    </div>
  );
}

export default function Profile() {
  const { user, setUser } = useAuth();
  const faculty = isFaculty(user);
  const [name, setName] = useState(user?.full_name ?? '');
  const [designation, setDesignation] = useState(user?.designation ?? '');
  const [error, setError] = useState('');

  const save = useMutation({
    mutationFn: () => api.patch<User>('/api/auth/me/', { full_name: name.trim(), ...(faculty ? { designation: designation.trim() } : {}) }),
    onSuccess: (u) => { setUser(u); toast.success('Profile updated'); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Enter your full name.');
    setError('');
    save.mutate();
  };

  if (!user) return null;
  const dirty = name.trim() !== user.full_name || (faculty && designation.trim() !== user.designation);
  return (
    <Page>
      <PageHeader title="Profile" description="Your account details on JavaArena." />
      <div className="grid gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <Card className="h-fit p-6 text-center">
          <Avatar name={user.full_name} className="mx-auto h-16 w-16 text-lg" />
          <h2 className="mt-4 text-base font-semibold">{user.full_name}</h2>
          <p className="text-sm text-dim">{user.email}</p>
          <div className="mt-3 flex justify-center gap-2">
            <Badge tone="accent" className="capitalize">{user.role}</Badge>
            {user.usn && <Badge>{user.usn}</Badge>}
          </div>
          <p className="mt-4 text-xs text-faint">Member since {formatDate(user.created_at, false)}</p>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Personal information" description="This is how your name appears to others." />
            <form onSubmit={submit} className="space-y-4 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full name" error={error}><Input value={name} onChange={(e) => setName(e.target.value)} invalid={!!error} /></Field>
                <Field label="Email" hint="Contact your administrator to change it."><Input value={user.email} disabled /></Field>
                {faculty && <Field label="Designation"><Input value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Assistant Professor" /></Field>}
              </div>
              <div className="flex justify-end"><Button type="submit" variant="primary" loading={save.isPending} disabled={!dirty}>Save changes</Button></div>
            </form>
          </Card>

          <Card>
            <CardHeader title="Academic details" description={faculty ? 'Your department.' : 'Managed by your faculty. Ask them if something is wrong.'} />
            <dl className="grid gap-5 p-5 sm:grid-cols-2 lg:grid-cols-4">
              <Detail label="Department" value={user.department?.name} />
              {!faculty && <>
                <Detail label="Student ID / USN" value={user.usn} />
                <Detail label="Semester" value={user.semester} />
                <Detail label="Section" value={user.section} />
              </>}
              {faculty && <Detail label="Designation" value={user.designation} />}
              <Detail label="Last sign in" value={formatDate(user.last_login)} />
            </dl>
          </Card>
        </div>
      </div>
    </Page>
  );
}
