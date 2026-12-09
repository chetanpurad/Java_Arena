import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import { Alert, Button, Field, Input } from '@/components/ui';
import { AuthLayout, PasswordInput } from './AuthLayout';
import { passwordProblem } from './Register';

const backLink = <Link to="/login" className="font-medium text-accent-text hover:underline">Back to sign in</Link>;

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError('Enter a valid email address.');
    setError('');
    setBusy(true);
    try {
      await api.post('/api/auth/password/forgot/', { email: email.trim() });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <AuthLayout title="Check your email" footer={backLink}>
        <div className="rounded-xl border bg-surface p-5 text-sm shadow-card">
          <MailCheck className="mb-3 h-6 w-6 text-success" />
          <p>If an account exists for <span className="font-medium">{email}</span>, we've sent a link to reset the password.</p>
          <p className="mt-2 text-dim">The link expires in 30 minutes and can be used once.</p>
        </div>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Forgot your password?" subtitle="Enter your account email and we'll send you a reset link." footer={backLink}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email" error={error}><Input type="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!error} autoComplete="email" /></Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>Send reset link</Button>
      </form>
    </AuthLayout>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const er: Record<string, string> = {};
    const pw = passwordProblem(password);
    if (pw) er.password = pw;
    if (confirm !== password) er.confirm = 'Passwords do not match.';
    setErrors(er);
    setFormError('');
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await api.post('/api/auth/password/reset/', { token, password });
      toast.success('Password updated. Sign in with your new password.');
      navigate('/login', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.fields.password) setErrors({ password: err.fields.password });
      else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <AuthLayout title="Reset link missing" footer={backLink}>
        <Alert tone="warning">This page needs a valid reset link. <Link to="/forgot-password" className="font-medium underline">Request a new one</Link>.</Alert>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout title="Set a new password" subtitle="Choose a strong password you don't use elsewhere." footer={backLink}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {formError && <Alert tone="danger">{formError} <Link to="/forgot-password" className="font-medium underline">Request a new link</Link></Alert>}
        <Field label="New password" error={errors.password} hint="At least 8 characters.">
          <PasswordInput autoFocus value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" invalid={!!errors.password} />
        </Field>
        <Field label="Confirm new password" error={errors.confirm}>
          <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" invalid={!!errors.confirm} />
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>Update password</Button>
      </form>
    </AuthLayout>
  );
}
