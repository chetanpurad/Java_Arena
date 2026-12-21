import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck, Terminal, GraduationCap, ClipboardCheck } from 'lucide-react';
import { Logo } from '@/components/AppShell';
import { Input } from '@/components/ui';
import { IdCard, Tilt } from '@/components/motion';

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
  /** Changes each time a sign-in is refused, so the identity card can react. */
  deniedKey?: number;
  /** What is being typed into the form: the identity card on the right fills in as it is typed. */
  live?: { id: string; name?: string; secret: number; focus?: 'id' | 'secret' | null };
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex min-h-screen flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link to="/"><Logo /></Link>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="page-in w-full max-w-sm">
            <span className="mb-4 inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-2xs font-semibold uppercase tracking-wider text-accent-text">{portal} portal</span>
            <h1 className="text-[2rem] font-extrabold leading-tight">{title}</h1>
            {subtitle && <p className="mt-2 text-[0.9375rem] text-dim">{subtitle}</p>}
            <div className="mt-7">{children}</div>
            {footer && <div className="mt-6 text-center text-sm text-dim">{footer}</div>}
          </div>
        </div>
        <p className="text-center text-xs text-faint">JavaArena - Java learning and coding assessment platform</p>
      </div>

      <aside className="relative hidden overflow-hidden border-l border-ink text-[#f6f3ea] lg:flex lg:flex-col lg:items-center lg:justify-center lg:gap-10 lg:p-12"
        style={{ background: 'radial-gradient(60% 50% at 70% 20%, rgba(232,184,58,0.22), transparent 70%), radial-gradient(50% 45% at 15% 90%, rgba(245,146,22,0.14), transparent 70%), #0a0a09' }}>
        {/* Soft shapes floating behind the card */}
        <span className="float-slow pointer-events-none absolute -left-10 top-16 h-44 w-44 rounded-[48px] border border-[#e8b83a]/25 bg-[#e8b83a]/5" aria-hidden />
        <span className="float pointer-events-none absolute right-10 top-10 h-20 w-20 rounded-full bg-[#e8b83a]/40" aria-hidden />
        <span className="float-slow pointer-events-none absolute bottom-10 right-[-3rem] h-56 w-56 rounded-full border border-[#e8b83a]/20 bg-[#e8b83a]/5" aria-hidden />
        <span className="float pointer-events-none absolute bottom-24 left-16 h-12 w-12 rounded-2xl bg-[#fde28a]/60" aria-hidden />

        <div className="relative w-full max-w-md">
          <IdCard portal={portal} id={live?.id ?? ''} name={live?.name} secret={live?.secret ?? 0} focus={live?.focus} deniedKey={deniedKey} />
        </div>
        <ul className="stagger relative grid w-full max-w-md gap-3">
          {POINTS[portal].map((p) => (
            <li key={p.title}>
              <Tilt max={6} className="flex gap-4 rounded-2xl border border-[#e8b83a]/20 bg-white/5 px-4 py-3 backdrop-blur">
                <span className="lift-2 grid h-10 w-10 shrink-0 place-items-center grad rounded-xl text-accent-fg"><p.icon className="h-5 w-5" /></span>
                <span><span className="block text-[0.9375rem] font-bold">{p.title}</span><span className="block text-sm text-[#b2ac9c]">{p.text}</span></span>
              </Tilt>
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
        className="absolute right-1 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-faint hover:text-fg">
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
