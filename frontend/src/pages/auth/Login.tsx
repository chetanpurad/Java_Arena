import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth';
import { Alert, Button, Checkbox, Field, Input } from '@/components/ui';
import { AuthLayout, PasswordInput } from './AuthLayout';

export default function Login({ portal }: { portal: 'student' | 'faculty' }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  const isStudent = portal === 'student';
  const idValid = isStudent ? email.trim().length >= 3 : /^\S+@\S+\.\S+$/.test(email);
  const emailError = touched && !idValid ? (isStudent ? 'Enter your USN.' : 'Enter a valid email address.') : '';
  const passwordError = touched && !password ? 'Enter your password.' : '';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError('');
    if (!idValid || !password) return;
    setBusy(true);
    try {
      const user = await login(email.trim(), password, portal, remember);
      toast.success(`Welcome back, ${user.full_name.split(' ')[0]}`);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from.startsWith(homeFor(user)) ? from : homeFor(user), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const isFaculty = portal === 'faculty';
  return (
    <AuthLayout portal={portal}
      title={isFaculty ? 'Faculty sign in' : 'Sign in to JavaArena'}
      subtitle={isFaculty ? 'Manage your question bank, examinations and results.' : 'Use your USN to practise Java and take examinations.'}
      footer={isFaculty
        ? <>Faculty accounts are created by invitation. <br />Are you a student? <Link to="/login" className="font-medium text-accent-text hover:underline">Student sign in</Link></>
        : <>New here? <Link to="/register" className="font-medium text-accent-text hover:underline">Create a student account</Link><br />
          <Link to="/faculty/login" className="mt-2 inline-block text-faint hover:text-fg">Faculty sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && <Alert tone="danger" title="Couldn't sign you in">{error}</Alert>}
        <Field label={isStudent ? 'USN' : 'Email'} error={emailError}>
          <Input type={isStudent ? 'text' : 'email'} name="identifier" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder={isFaculty ? 'you@college.edu' : '01FE25BCS001'} invalid={!!emailError} className={isStudent ? 'uppercase placeholder:normal-case' : undefined} />
        </Field>
        <Field label="Password" error={passwordError}>
          <PasswordInput autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} invalid={!!passwordError} />
        </Field>
        <div className="flex items-center justify-between">
          <Checkbox label="Remember me" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <Link to="/forgot-password" className="text-sm font-medium text-accent-text hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>Sign in</Button>
      </form>
    </AuthLayout>
  );
}
