import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { Alert, Button, Field, Input, Skeleton } from '@/components/ui';
import { AuthLayout, PasswordInput } from './AuthLayout';
import { passwordProblem } from './Register';

export default function AcceptInvite() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const invite = useQuery({
    queryKey: ['invite', token], enabled: !!token, retry: false,
    queryFn: () => api.get<{ email: string; full_name: string }>('/api/auth/invite/', { token }),
  });
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (invite.data?.full_name) setName(invite.data.full_name); }, [invite.data]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (name.trim().length < 2) er.full_name = 'Enter your full name.';
    const pw = passwordProblem(password);
    if (pw) er.password = pw;
    if (confirm !== password) er.confirm = 'Passwords do not match.';
    setErrors(er);
    setFormError('');
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await api.post('/api/auth/invite/', { token, full_name: name.trim(), designation: designation.trim(), password });
      toast.success('Faculty account created. Sign in to continue.');
      navigate('/faculty/login', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const footer = <Link to="/faculty/login" className="font-medium text-accent-text hover:underline">Faculty sign in</Link>;
  if (!token || invite.isError) {
    return (
      <AuthLayout portal="faculty" title="Invitation not valid" footer={footer}>
        <Alert tone="warning" title="This invitation link is invalid or has expired">Ask your administrator to send a new invitation.</Alert>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout portal="faculty" title="Join JavaArena as faculty" subtitle="You've been invited. Set up your account to get started." footer={footer}>
      {invite.isLoading ? <div className="space-y-4"><Skeleton className="h-9" /><Skeleton className="h-9" /><Skeleton className="h-9" /></div> : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {formError && <Alert tone="danger">{formError}</Alert>}
          <Field label="Email"><Input value={invite.data?.email ?? ''} disabled /></Field>
          <Field label="Full name" error={errors.full_name}><Input value={name} onChange={(e) => setName(e.target.value)} autoFocus invalid={!!errors.full_name} /></Field>
          <Field label="Designation" hint="Optional, e.g. Assistant Professor"><Input value={designation} onChange={(e) => setDesignation(e.target.value)} /></Field>
          <Field label="Password" error={errors.password} hint="At least 8 characters.">
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" invalid={!!errors.password} />
          </Field>
          <Field label="Confirm password" error={errors.confirm}>
            <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" invalid={!!errors.confirm} />
          </Field>
          <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>Create faculty account</Button>
        </form>
      )}
    </AuthLayout>
  );
}
