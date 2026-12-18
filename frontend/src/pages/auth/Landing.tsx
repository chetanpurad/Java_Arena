import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { Logo, ThemeToggle } from '@/components/AppShell';
import { Button, Spinner } from '@/components/ui';
import { homeFor, useAuth } from '@/lib/auth';

const FEATURES = [
  { title: 'Solve by topic.', text: 'Java challenges arranged in the order of your syllabus, each one checked automatically against test cases. A progress bar shows how far you are in every topic.' },
  { title: 'Hunt the bugs.', text: 'Debug challenges give you a program that is already written but broken. Find the mistakes, fix them and make every test pass.' },
  { title: 'Run real Java.', text: 'Write your program in a full code editor. It is compiled and run by a real Java compiler, so what works here works anywhere.' },
  { title: 'Sit your examinations.', text: 'Timed MCQ and coding examinations in full screen, saved as you go and evaluated as soon as you submit.' },
];

const CHECKS = ['Sign in with your USN', 'Made only for Java', 'Works in your browser'];

export default function Landing() {
  const { user, loading } = useAuth();
  if (loading) return <div className="grid h-screen place-items-center"><Spinner className="h-6 w-6" /></div>;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return (
    <div className="min-h-screen">
      <header className="border-b border-ink">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Logo />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link to="/login"><Button variant="secondary">Student sign in</Button></Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6">
        <section className="grid animate-slide-up items-center gap-12 py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:py-20">
          <div>
            <h1 className="text-[2.75rem] font-extrabold leading-[1.02] tracking-[-0.04em] sm:text-6xl">
              Practise Java.<br />Write <span className="marker">real code</span>.<br />Prove it.
            </h1>
            <p className="mt-6 max-w-md text-lg leading-8 text-dim">
              One place for your Java course: coding challenges, a real compiler and your examinations.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register"><Button variant="primary" size="lg">Create student account <ArrowRight className="h-4 w-4" /></Button></Link>
              <Link to="/login"><Button variant="secondary" size="lg">I already have an account</Button></Link>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
              {CHECKS.map((c) => <li key={c} className="flex items-center gap-1.5"><Check className="h-4 w-4" />{c}</li>)}
            </ul>
          </div>

          {/* A small picture of the product: a solved challenge. */}
          <div className="overflow-hidden rounded-xl border border-ink bg-surface" aria-hidden>
            <div className="bg-[#0c0d0a] font-mono text-[0.8125rem] leading-6 text-zinc-300">
              <div className="flex items-center gap-2 border-b border-zinc-700 px-4 py-2.5 text-xs text-zinc-400">
                <span className="h-2 w-2 rounded-full bg-[#d1f94a]" />Main.java
              </div>
              <pre className="overflow-hidden px-5 py-5"><code>
<span className="text-[#d1f94a]">public class</span> <span className="text-sky-300">Main</span> {'{'}{'\n'}
{'    '}<span className="text-[#d1f94a]">public static void</span> <span className="text-sky-300">main</span>(String[] args) {'{'}{'\n'}
{'        '}<span className="text-[#d1f94a]">int</span> sum = <span className="text-amber-300">0</span>;{'\n'}
{'        '}<span className="text-[#d1f94a]">for</span> (<span className="text-[#d1f94a]">int</span> i = <span className="text-amber-300">1</span>; i &lt;= <span className="text-amber-300">10</span>; i++) sum += i;{'\n'}
{'        '}System.out.println(<span className="text-emerald-300">"Sum = "</span> + sum);{'\n'}
{'    }'}{'\n'}
{'}'}</code></pre>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink px-5 py-4">
              <div>
                <div className="text-xl font-extrabold tracking-tight">Sum of First N Numbers</div>
                <div className="mt-0.5 text-sm text-dim">Loops · Easy · 5 of 5 test cases passed</div>
              </div>
              <span className="rounded-md border border-ink bg-accent px-3 py-1.5 text-sm font-semibold text-accent-fg">Accepted</span>
            </div>
          </div>
        </section>

        <section className="grid gap-8 border-t border-ink py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <h2 className="text-3xl font-extrabold tracking-[-0.03em]">What you can do here</h2>
          <dl className="border-t border-ink">
            {FEATURES.map((f) => (
              <div key={f.title} className="grid gap-2 border-b border-ink py-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] sm:gap-8">
                <dt className="text-lg font-bold">{f.title}</dt>
                <dd className="text-[0.9375rem] leading-7 text-dim">{f.text}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="border-t border-ink">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-sm text-dim">
          <Logo />
          <span>Java coding practice and examinations</span>
        </div>
      </footer>
    </div>
  );
}
