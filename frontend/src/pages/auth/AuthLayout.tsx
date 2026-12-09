import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, ShieldCheck, Terminal, GraduationCap, ClipboardCheck } from 'lucide-react';
import { Logo, ThemeToggle } from '@/components/AppShell';
import { Input } from '@/components/ui';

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

export function AuthLayout({ portal = 'student', title, subtitle, children, footer }: {
  portal?: 'student' | 'faculty'; title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex min-h-screen flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Link to="/"><Logo /></Link>
          <ThemeToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm animate-slide-up">
            <span className="mb-4 inline-block rounded-full border bg-subtle px-2.5 py-0.5 text-2xs font-semibold uppercase tracking-wider text-dim">{portal} portal</span>
            <h1 className="text-2xl font-semibold">{title}</h1>
            {subtitle && <p className="mt-1.5 text-sm text-dim">{subtitle}</p>}
            <div className="mt-7">{children}</div>
            {footer && <div className="mt-6 text-center text-sm text-dim">{footer}</div>}
          </div>
        </div>
        <p className="text-center text-xs text-faint">JavaArena - Java learning and coding assessment platform</p>
      </div>

      <aside className="relative hidden overflow-hidden border-l bg-zinc-950 text-zinc-100 lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'linear-gradient(#fff 1px, transparent 1px), linear-gradient(90deg, #fff 1px, transparent 1px)', backgroundSize: '44px 44px' }} />
        <div className="relative rounded-xl border border-zinc-800 bg-zinc-900/70 font-mono text-[0.8rem] leading-6 shadow-2xl">
          <div className="flex items-center gap-1.5 border-b border-zinc-800 px-4 py-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" /><span className="h-2.5 w-2.5 rounded-full bg-zinc-700" /><span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
            <span className="ml-3 text-xs text-zinc-500">Main.java</span>
          </div>
          <pre className="overflow-hidden px-5 py-4 text-zinc-300"><code>
<span className="text-orange-400">public class</span> <span className="text-sky-300">Main</span> {'{'}{'\n'}
{'    '}<span className="text-orange-400">public static void</span> <span className="text-sky-300">main</span>(String[] args) {'{'}{'\n'}
{'        '}<span className="text-orange-400">for</span> (<span className="text-orange-400">int</span> i = <span className="text-amber-300">1</span>; i &lt;= <span className="text-amber-300">3</span>; i++) {'{'}{'\n'}
{'            '}System.out.println(<span className="text-emerald-300">"Test case "</span> + i + <span className="text-emerald-300">" passed"</span>);{'\n'}
{'        }'}{'\n'}
{'    }'}{'\n'}
{'}'}</code></pre>
          <div className="border-t border-zinc-800 px-5 py-3 text-xs">
            <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-emerald-400" /><span className="text-emerald-400">Accepted</span>
            <span className="ml-3 text-zinc-500">3/3 test cases - 84 ms</span>
          </div>
        </div>
        <ul className="relative mt-10 space-y-6">
          {POINTS[portal].map((p) => (
            <li key={p.title} className="flex gap-4">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-zinc-800 bg-zinc-900 text-orange-400"><p.icon className="h-4 w-4" /></span>
              <span><span className="block text-sm font-medium">{p.title}</span><span className="block text-sm text-zinc-400">{p.text}</span></span>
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
