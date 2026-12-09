import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, BookOpen, ClipboardCheck, ShieldCheck, Terminal } from 'lucide-react';
import { Logo, ThemeToggle } from '@/components/AppShell';
import { Button, Spinner } from '@/components/ui';
import { homeFor, useAuth } from '@/lib/auth';

const FEATURES = [
  { icon: BookOpen, title: 'Structured Java curriculum', text: 'Faculty-authored topics and lessons with definitions, syntax, examples and expected output.' },
  { icon: Terminal, title: 'Real compiler, in the browser', text: 'Write Java in a professional editor. Code is compiled and executed in an isolated sandbox.' },
  { icon: ClipboardCheck, title: 'MCQ and coding examinations', text: 'Server-timed attempts, autosave, hidden test cases and automatic evaluation.' },
  { icon: ShieldCheck, title: 'Results you can trust', text: 'Role-based access, audit logs and analytics for every student, topic and examination.' },
];

export default function Landing() {
  const { user, loading } = useAuth();
  if (loading) return <div className="grid h-screen place-items-center"><Spinner className="h-6 w-6" /></div>;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link to="/faculty/login"><Button variant="ghost">Faculty</Button></Link>
          <Link to="/login"><Button variant="primary">Student sign in</Button></Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6">
        <section className="animate-slide-up py-16 text-center sm:py-24">
          <span className="inline-block rounded-full border bg-surface px-3 py-1 text-xs font-medium text-dim shadow-card">Built exclusively for Java</span>
          <h1 className="mx-auto mt-6 max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Practise Java. Write real code. <span className="text-accent">Prove it.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base text-dim">
            One platform for your Java course: topic-by-topic lessons, an online compiler, a coding challenge library and secure examinations.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/register"><Button variant="accent" size="lg">Create student account <ArrowRight className="h-4 w-4" /></Button></Link>
            <Link to="/login"><Button variant="secondary" size="lg">I already have an account</Button></Link>
          </div>
        </section>
        <section className="grid gap-4 pb-20 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-xl border bg-surface p-5 shadow-card">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-accent-soft text-accent-text"><f.icon className="h-4 w-4" /></span>
              <h2 className="mt-4 text-sm font-semibold">{f.title}</h2>
              <p className="mt-1.5 text-[0.8125rem] leading-6 text-dim">{f.text}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
