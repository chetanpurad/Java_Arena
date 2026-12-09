import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, ApiError, errorMessage } from '@/lib/api';
import type { Department } from '@/lib/auth';
import { SECTIONS, SEMESTERS } from '@/lib/utils';
import { Alert, Button, Field, Input, Select } from '@/components/ui';
import { AuthLayout, PasswordInput } from './AuthLayout';

const empty = { full_name: '', usn: '', email: '', department: '', semester: '', section: '', password: '', confirm: '' };

export function passwordProblem(pw: string): string {
  if (pw.length < 8) return 'Use at least 8 characters.';
  if (/^\d+$/.test(pw)) return 'Password cannot be only numbers.';
  return '';
}

export default function Register() {
  const navigate = useNavigate();
  const departments = useQuery({ queryKey: ['departments'], queryFn: () => api.get<Department[]>('/api/auth/departments/') });
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: '' }));
  };

  const validate = () => {
    const er: Record<string, string> = {};
    if (form.full_name.trim().length < 2) er.full_name = 'Enter your full name.';
    if (!form.usn.trim()) er.usn = 'Enter your Student ID / USN.';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) er.email = 'Enter a valid email address.';
    if (!form.department) er.department = 'Select your department.';
    if (!form.semester) er.semester = 'Select your semester.';
    if (!form.section) er.section = 'Select your section.';
    const pw = passwordProblem(form.password);
    if (pw) er.password = pw;
    if (form.confirm !== form.password) er.confirm = 'Passwords do not match.';
    return er;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    const er = validate();
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await api.post('/api/auth/register/', {
        full_name: form.full_name.trim(), usn: form.usn.trim(), email: form.email.trim(), department: Number(form.department),
        semester: Number(form.semester), section: form.section, password: form.password,
      });
      toast.success('Account created. Sign in to get started.');
      navigate('/login', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      else setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout portal="student" title="Create your student account" subtitle="Use your college details so faculty can identify you."
      footer={<>Already registered? <Link to="/login" className="font-medium text-accent-text hover:underline">Sign in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {formError && <Alert tone="danger">{formError}</Alert>}
        <Field label="Full name" error={errors.full_name}><Input value={form.full_name} onChange={set('full_name')} autoComplete="name" autoFocus invalid={!!errors.full_name} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Student ID / USN" error={errors.usn}><Input value={form.usn} onChange={set('usn')} placeholder="01FE25BCS001" invalid={!!errors.usn} className="uppercase" /></Field>
          <Field label="Email" error={errors.email}><Input type="email" value={form.email} onChange={set('email')} autoComplete="email" invalid={!!errors.email} /></Field>
        </div>
        <Field label="Department" error={errors.department || (departments.isError ? 'Could not load departments. Refresh the page.' : '')}>
          <Select value={form.department} onChange={set('department')} invalid={!!errors.department} disabled={departments.isLoading}>
            <option value="">{departments.isLoading ? 'Loading...' : 'Select department'}</option>
            {departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.code})</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Semester" error={errors.semester}>
            <Select value={form.semester} onChange={set('semester')} invalid={!!errors.semester}>
              <option value="">Select</option>{SEMESTERS.map((s) => <option key={s} value={s}>Semester {s}</option>)}
            </Select>
          </Field>
          <Field label="Section" error={errors.section}>
            <Select value={form.section} onChange={set('section')} invalid={!!errors.section}>
              <option value="">Select</option>{SECTIONS.map((s) => <option key={s} value={s}>Section {s}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Password" error={errors.password} hint="At least 8 characters. Avoid common passwords.">
          <PasswordInput value={form.password} onChange={set('password')} autoComplete="new-password" invalid={!!errors.password} />
        </Field>
        <Field label="Confirm password" error={errors.confirm}>
          <PasswordInput value={form.confirm} onChange={set('confirm')} autoComplete="new-password" invalid={!!errors.confirm} />
        </Field>
        <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>Create account</Button>
      </form>
    </AuthLayout>
  );
}
