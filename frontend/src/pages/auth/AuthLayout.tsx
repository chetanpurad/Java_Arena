import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck, Terminal, GraduationCap, ClipboardCheck } from 'lucide-react';
import { Logo, ThemeToggle } from '@/components/AppShell';
import { Input } from '@/components/ui';
import { LiveCode, signInTokens, TypedCode, type Tok } from '@/components/motion';
import { cn } from '@/lib/utils';

const ACCEPTED: Tok[] = [
  ['public class ', 'kw'], ['Main', 'type'], [' {\n'],
  ['    public static void ', 'kw'], ['main', 'type'], ['(String[] args) {\n'],
  ['        for ', 'kw'], ['('], ['int', 'kw'], [' i = '], ['1', 'num'], ['; i <= '], ['3', 'num'], ['; i++) {\n'],
  ['            System.out.println('], ['"Test case "', 'str'], [' + i + '], ['" passed"', 'str'], [');\n'],
  ['        }\n    }\n}'],
];
// Typed out again when a sign-in is refused.
const DENIED: Tok[] = [
  ['public class ', 'kw'], ['SignIn', 'type'], [' {\n'],
  ['    public static void ', 'kw'], ['main', 'type'], ['(String[] args) {\n'],
  ['        boolean ', 'kw'], ['ok = check(usn, '], ['password', 'bad'], [');\n'],
  ['        System.out.println(ok);   '], ['// false\n', 'com'],
  ['    }\n}'],
];

const POINTS = {
  student: [
    { icon: GraduationCap, title: 'Practise Java by topic', text: 'A challenge library organised by topic and difficulty.' },
    { icon: Terminal, title: 'Write and run real Java', text: 'Compile and execute your programs in the browser.' },
    { icon: ClipboardCheck, title: 'Take assessments', text: 'Timed examinations with instant, fair evaluation.' },
  ],
  faculty: [
    { icon: GraduationCap, title: 'Build your Java curriculum', text: 'Topics, lessons and materials you fully control.' },
    { icon: Terminal, title: 'Auto-graded coding problems', text: 'Public and hidden test cases, judged in isolation.' },
    { icon: ShieldCheck, title: 'Secure examinations', text: 'Server-timed attempts and detailed result analytics.' },
  ],
};

export function AuthLayout({ portal = 'student', title, subtitle, children, footer, deniedKey, live }: {
  portal?: 'student' | 'faculty'; title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode;
  /** Changes each time a sign-in is refused, so the code card can react. */
  deniedKey?: number;
  /** What is being typed into the sign-in form: the code card writes it out as it is typed. */
  live?: { usn: string; password: number; focus: 'usn' | 'password' | null };
}) {
  const showLive = !!live && (live.password > 0 || (!deniedKey && live.usn.length > 0));
  const ready = !!live && live.usn.length >= 3 && live.password > 0;
  const [typed, setTyped] = useState(false);
  useEffect(() => setTyped(false), [deniedKey]);
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex min-h-screen flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link to="/"><Logo /></Link>
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm animate-slide-up">
            <span className="eyebrow mb-4 inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full border border-ink bg-accent" />{portal} portal</span>
            <h1 className="text-[2rem] font-extrabold leading-tight">{title}</h1>
            {subtitle && <p className="mt-2 text-[0.9375rem] text-dim">{subtitle}</p>}
            <div className="mt-7">{children}</div>
            {footer && <div className="mt-6 text-center text-sm text-dim">{footer}</div>}
          </div>
        </div>
        <p className="text-center text-xs text-faint">JavaArena - Java learning and coding assessment platform</p>
      </div>

      <aside className="relative hidden overflow-hidden border-l border-ink bg-[#14160f] text-zinc-100 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '44px 44px' }} />
        <div key={`c${deniedKey ?? 0}`} className={cn('relative rounded-xl border bg-[#0c0d0a] font-mono text-[0.8rem] leading-6', deniedKey ? 'shake border-red-400/70' : 'border-zinc-600')}>
          <div className="flex items-center gap-1.5 border-b border-zinc-800 px-4 py-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" /><span className="h-2.5 w-2.5 rounded-full bg-zinc-700" /><span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
            <span className="ml-3 text-xs text-zinc-500">Main.java</span>
          </div>
          {showLive ? (<>
            <LiveCode tokens={signInTokens(live!.usn, live!.password, live!.focus)} className="min-h-[13.5rem] overflow-hidden px-5 py-4 text-zinc-300" />
            <div className="border-t border-zinc-800 px-5 py-3 text-xs">
              <span className={cn('mr-2 inline-block h-1.5 w-1.5 rounded-full', ready ? 'bg-[#d1f94a]' : 'rec-dot bg-amber-400')} />
              {ready ? <><span className="text-[#d1f94a]">Ready</span><span className="ml-3 text-zinc-500">press Enter to sign in</span></>
                : <><span className="text-amber-300">Typing</span><span className="ml-3 text-zinc-500">{live!.usn.length < 3 ? 'waiting for your USN' : 'waiting for your password'}</span></>}
            </div>
          </>) : (<>
          <TypedCode key={deniedKey ?? 0} tokens={deniedKey ? DENIED : ACCEPTED} speed={deniedKey ? 9 : 14} delay={deniedKey ? 0 : 400} onDone={() => setTyped(true)}
            className="min-h-[13.5rem] overflow-hidden px-5 py-4 text-zinc-300" />
          <div key={`f${deniedKey ?? 0}`} className={cn('border-t border-zinc-800 px-5 py-3 text-xs transition-opacity duration-300', typed ? 'opacity-100' : 'opacity-0', deniedKey && 'denied-flash')}>
            {deniedKey
              ? <><span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-red-400" /><span className="text-red-400">Wrong Answer</span><span className="ml-3 text-zinc-500">0/1 test cases - check your USN and password</span></>
              : <><span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" /><span className="text-emerald-400">Accepted</span><span className="ml-3 text-zinc-500">3/3 test cases - 84 ms</span></>}
          </div>
          </>)}
        </div>
        <ul className="stagger relative mt-10 space-y-6">
          {POINTS[portal].map((p) => (
            <li key={p.title} className="flex gap-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-[#d1f94a] text-[#15170d]"><p.icon className="h-4 w-4" /></span>
              <span><span className="block text-base font-bold">{p.title}</span><span className="block text-sm text-zinc-400">{p.text}</span></span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

export function PasswordInput(props: React.ComponentProps<typeof Input>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? 'text' : 'password'} className="pr-10" />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} tabIndex={-1}
        className="absolute right-1 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded text-faint hover:text-fg">
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
