import { useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { errorMessage } from '@/lib/api';
import { homeFor, useAuth } from '@/lib/auth';
import { Alert, Button, Checkbox, Field, Input } from '@/components/ui';
import { ArrowRight } from 'lucide-react';
import { FallingDots, playWelcome, TypingMeter } from '@/components/motion';
import { AuthLayout, PasswordInput } from './AuthLayout';

export default function Login({ portal, gate }: { portal: 'student' | 'faculty'; gate?: string }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  // Each refused sign-in plays the animation again: the form shakes and the typed dots fall out of the field.
  const [denied, setDenied] = useState<{ key: number; dots: number } | null>(null);
  const passwordBox = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState<'usn' | 'password' | null>(null);      // which field is being typed into

  const isStudent = portal === 'student';
  const idValid = isStudent ? email.trim().length >= 3 : /^\S+@\S+\.\S+$/.test(email);
  const emailError = touched && !idValid ? (isStudent ? 'Enter your USN.' : 'Enter a valid email address.') : '';
  const passwordError = touched && !password && !denied ? 'Enter your password.' : '';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError('');
    if (!idValid || !password) return;
    setBusy(true);
    try {
      const user = await login(email.trim(), password, portal, remember, gate);
      playWelcome(user.full_name.split(' ')[0]);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from && from.startsWith(homeFor(user)) ? from : homeFor(user), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setDenied({ key: Date.now(), dots: password.length });
      setPassword('');
      passwordBox.current?.querySelector('input')?.focus();
    } finally {
      setBusy(false);
    }
  };

  const isFaculty = portal === 'faculty';
  return (
    <AuthLayout portal={portal} deniedKey={denied?.key} live={{ usn: email, password: password.length, focus }}
      title={isFaculty ? 'Faculty sign in' : 'Sign in to JavaArena'}
      subtitle={isFaculty ? 'Manage your question bank, examinations and results.' : 'Use your USN to practise Java and take examinations.'}
      footer={isFaculty
        ? <>Faculty accounts are created by invitation. <br />Are you a student? <Link to="/login" className="font-medium text-accent-text hover:underline">Student sign in</Link></>
        : <>New here? <Link to="/register" className="font-medium text-accent-text hover:underline">Create a student account</Link></>}>
      <form key={denied?.key ?? 0} onSubmit={submit} className={denied ? 'shake space-y-4' : 'space-y-4'} noValidate>
        {error && <Alert tone="danger" title="Couldn't sign you in">{error}</Alert>}
        <Field label={isStudent ? 'USN' : 'Email'} error={emailError}>
          <div className="field-fx" onFocus={() => setFocus('usn')} onBlur={() => setFocus(null)}>
          <Input type={isStudent ? 'text' : 'email'} name="identifier" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(isStudent ? e.target.value.toUpperCase() : e.target.value)}
            placeholder={isFaculty ? 'you@college.edu' : '01FE25BCA000'} invalid={!!emailError} className={isStudent ? 'uppercase' : undefined} />
          </div>
          {isStudent ? <TypingMeter count={email.trim().length} slots={12} done={email.trim().length >= 12} /> : <TypingMeter count={email.length} done={idValid} />}
        </Field>
        <Field label="Password" error={passwordError}>
          <div ref={passwordBox} className="field-fx relative" onFocus={() => setFocus('password')} onBlur={() => setFocus(null)}>
            <PasswordInput autoComplete="current-password" autoFocus={!!denied} value={password} onChange={(e) => setPassword(e.target.value)} invalid={!!passwordError || (!!denied && !password)} />
            {denied && <FallingDots key={denied.key} count={denied.dots} />}
          </div>
          <TypingMeter count={password.length} />
        </Field>
        <div className="flex items-center justify-between">
          <Checkbox label="Remember me" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          <Link to="/forgot-password" className="text-sm font-medium text-accent-text hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" variant="primary" size="lg" className={idValid && password && !busy ? 'ink-pulse w-full' : 'w-full'} loading={busy}>
          {busy ? 'Checking...' : 'Sign in'}{idValid && password && !busy && <ArrowRight className="arrow-in h-4 w-4" />}
        </Button>
      </form>
    </AuthLayout>
  );
}
