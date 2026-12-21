import { Link, Navigate } from 'react-router-dom';
import { ArrowRight, Bug, Check, ClipboardCheck, Layers, Terminal } from 'lucide-react';
import { Logo, ThemeToggle } from '@/components/AppShell';
import { Button, Spinner } from '@/components/ui';
import { homeFor, useAuth } from '@/lib/auth';
import { LiveCode, Tilt, type Tok } from '@/components/motion';

const HERO_CODE: Tok[] = [
  ['public class ', 'kw'], ['Main', 'type'], [' {\n'],
  ['    public static void ', 'kw'], ['main', 'type'], ['(String[] args) {\n'],
  ['        int', 'kw'], [' sum = '], ['0', 'num'], [';\n'],
  ['        for ', 'kw'], ['('], ['int', 'kw'], [' i = '], ['1', 'num'], ['; i <= '], ['10', 'num'], ['; i++) sum += i;\n'],
  ['        System.out.println('], ['"Sum = "', 'str'], [' + sum);\n'],
  ['    }\n}'],
];

const FEATURES = [
  { icon: Layers, tint: 'linear-gradient(135deg, #7c5cfc, #a855f7)', title: 'Solve by topic', text: 'Java challenges in the order of your syllabus, each checked automatically. A progress bar shows how far you are in every topic.' },
  { icon: Bug, tint: 'linear-gradient(135deg, #f59e0b, #ec4899)', title: 'Hunt the bugs', text: 'Debug challenges give you a program that is already written but broken. Find the mistakes and make every test pass.' },
  { icon: Terminal, tint: 'linear-gradient(135deg, #0ea5e9, #6366f1)', title: 'Run real Java', text: 'Write your program in a full code editor. It is compiled and run by a real Java compiler.' },
  { icon: ClipboardCheck, tint: 'linear-gradient(135deg, #10b981, #0ea5e9)', title: 'Sit your examinations', text: 'Timed MCQ and coding examinations in full screen, saved as you go and evaluated when you submit.' },
];

const CHECKS = ['Sign in with your USN', 'Made only for Java', 'Works in your browser'];

export default function Landing() {
  const { user, loading } = useAuth();
  if (loading) return <div className="grid h-screen place-items-center"><Spinner className="h-6 w-6" /></div>;
  if (user) return <Navigate to={homeFor(user)} replace />;
  return (
    <div className="min-h-screen overflow-x-hidden">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Logo />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link to="/login"><Button variant="secondary">Student sign in</Button></Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6">
        <section className="grid items-center gap-14 py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:py-20">
          <div className="stagger">
            <span className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-text">Built only for Java</span>
            <h1 className="mt-5 text-[2.75rem] font-extrabold leading-[1.04] tracking-[-0.04em] sm:text-6xl">
              Practise Java.<br />Write <span className="marker">real code</span>.<br />Prove it.
            </h1>
            <p className="mt-6 max-w-md text-lg leading-8 text-dim">
              One place for your Java course: coding challenges, a real compiler and your examinations.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register"><Button variant="accent" size="lg">Create student account <ArrowRight className="h-4 w-4" /></Button></Link>
              <Link to="/login"><Button variant="secondary" size="lg">I already have an account</Button></Link>
            </div>
            <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-dim">
              {CHECKS.map((c) => <li key={c} className="flex items-center gap-1.5"><span className="grid h-4 w-4 place-items-center rounded-full bg-success text-white"><Check className="h-3 w-3" strokeWidth={3} /></span>{c}</li>)}
            </ul>
          </div>

          {/* A picture of the product that leans toward the mouse; the small cards float above it. */}
          <div className="page-in relative" aria-hidden>
            <span className="float-slow absolute -left-8 -top-8 h-28 w-28 rounded-[36px] grad opacity-80" />
            <span className="float absolute -bottom-6 right-6 h-20 w-20 rounded-full grad-3 opacity-80" />
            <Tilt max={11} className="rounded-[28px] border border-ink bg-surface p-3 shadow-pop">
              <div className="overflow-hidden rounded-[20px] bg-[#18162f] font-mono text-[0.8125rem] leading-6 text-indigo-100">
                <div className="flex items-center gap-1.5 border-b border-white/10 px-4 py-3">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-300" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                  <span className="ml-3 text-xs text-indigo-300/70">Main.java</span>
                </div>
                <LiveCode tokens={HERO_CODE} className="px-5 py-5" />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 px-3 pb-2 pt-4">
                <div>
                  <div className="text-lg font-extrabold tracking-tight">Sum of First N Numbers</div>
                  <div className="mt-0.5 text-sm text-dim">Loops · Easy</div>
                </div>
              </div>
              <span className="lift-3 float absolute -right-5 top-16 flex items-center gap-2 rounded-2xl border border-ink bg-surface px-3 py-2 text-sm font-bold shadow-pop">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-success text-white"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>Accepted
              </span>
              <span className="lift-2 float-slow absolute -left-6 bottom-20 rounded-2xl border border-ink bg-surface px-3 py-2 text-sm font-bold shadow-pop">
                <span className="marker">5 / 5</span> tests passed
              </span>
              <span className="lift-3 float absolute bottom-4 right-6 flex items-center gap-2 rounded-2xl bg-amber-400 px-3 py-2 text-sm font-bold text-[#3a2500] shadow-pop">
                <Bug className="h-4 w-4" />Bug squashed
              </span>
            </Tilt>
          </div>
        </section>

        <section className="pb-20">
          <h2 className="text-3xl font-extrabold tracking-[-0.03em]">What you can do here</h2>
          <div className="stagger mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <Tilt key={f.title} max={10} className="rounded-[22px] border border-ink bg-surface p-6 shadow-card">
                <span className="lift-2 grid h-12 w-12 place-items-center rounded-2xl text-white shadow-card" style={{ background: f.tint }}><f.icon className="h-6 w-6" /></span>
                <h3 className="lift-1 mt-5 text-lg font-bold">{f.title}</h3>
                <p className="mt-2 text-sm leading-6 text-dim">{f.text}</p>
              </Tilt>
            ))}
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-sm text-dim">
        <Logo />
        <span>Java coding practice and examinations</span>
      </footer>
    </div>
  );
}
