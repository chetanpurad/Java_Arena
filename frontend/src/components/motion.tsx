/**
 * JavaArena animations: typed code, the welcome curtain after sign-in, the challenge intro,
 * the falling password dots and the examination monitoring screens.
 * Everything here is decoration: with "reduce motion" switched on, the animations are skipped.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bug, Check, CornerDownLeft, Eye, Hammer, Play, ListChecks } from 'lucide-react';
import { cn } from '@/lib/utils';

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// ---- Typed code ------------------------------------------------------------------------
/** One coloured piece of code: [text, kind]. */
export type Tok = [string, ('kw' | 'type' | 'num' | 'str' | 'com' | 'bad')?];
const TOK_CLASS = { kw: 'text-[#d1f94a]', type: 'text-sky-300', num: 'text-amber-300', str: 'text-emerald-300', com: 'text-zinc-500', bad: 'bug-squiggle' };

/** Types the given code out character by character, keeping its colours. */
export function TypedCode({ tokens, speed = 16, delay = 0, onDone, className, caret = true }: {
  tokens: Tok[]; speed?: number; delay?: number; onDone?: () => void; className?: string; caret?: boolean;
}) {
  const total = useMemo(() => tokens.reduce((n, t) => n + t[0].length, 0), [tokens]);
  const [count, setCount] = useState(() => (prefersReducedMotion() ? total : 0));
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (prefersReducedMotion()) { setCount(total); done.current?.(); return; }
    setCount(0);
    let n = 0, timer: ReturnType<typeof setInterval> | undefined;
    const wait = setTimeout(() => {
      timer = setInterval(() => {
        n = Math.min(total, n + 1);
        setCount(n);
        if (n >= total) { clearInterval(timer); done.current?.(); }
      }, speed);
    }, delay);
    return () => { clearTimeout(wait); if (timer) clearInterval(timer); };
  }, [tokens, total, speed, delay]);

  let left = count;
  return (
    <pre className={cn('whitespace-pre-wrap break-words font-mono', className)}><code className="[font-family:inherit]">
      {tokens.map(([text, kind], i) => {
        if (left <= 0) return null;
        const shown = text.slice(0, left);
        left -= text.length;
        return <span key={i} className={kind ? TOK_CLASS[kind] : undefined}>{shown}</span>;
      })}
      {caret && <span className="type-caret" aria-hidden />}
    </code></pre>
  );
}

// ---- Counting numbers ------------------------------------------------------------------
/** Counts up from zero to the value. Accepts 42, "42" and "42%"; anything else is shown as it is. */
export function CountUp({ value }: { value: ReactNode }) {
  const match = typeof value === 'number' ? [String(value), String(value), ''] : typeof value === 'string' ? /^(\d+(?:\.\d+)?)(%?)$/.exec(value) : null;
  const target = match ? Number(match[1]) : 0;
  const decimals = match && match[1].includes('.') ? match[1].split('.')[1].length : 0;
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? target : 0));
  useEffect(() => {
    if (!match || prefersReducedMotion() || target === 0) { setShown(target); return; }
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 900);
      setShown(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!match) return <>{value}</>;
  return <>{shown.toFixed(decimals)}{match[2]}</>;
}

// ---- Welcome curtain (after sign-in) ---------------------------------------------------
let welcome: { name: string; key: number; bye?: boolean } | null = null;
const welcomeListeners = new Set<() => void>();
const setWelcome = (next: typeof welcome) => { welcome = next; welcomeListeners.forEach((l) => l()); };

/** Covers the screen with a dark curtain that greets the user, then lifts to show their home page. */
export function playWelcome(name: string) {
  if (prefersReducedMotion()) return;
  setWelcome({ name, key: Date.now() });
}

/** The same curtain when signing out: "See you soon". */
export function playGoodbye(name: string) {
  if (prefersReducedMotion()) return;
  setWelcome({ name, key: Date.now(), bye: true });
}

export function WelcomeCurtain() {
  const w = useSyncExternalStore((l) => { welcomeListeners.add(l); return () => welcomeListeners.delete(l); }, () => welcome);
  useEffect(() => {
    if (!w) return;
    const t = setTimeout(() => setWelcome(null), 2300);
    return () => clearTimeout(t);
  }, [w]);
  if (!w) return null;
  return createPortal(
    <div key={w.key} className="welcome-curtain fixed inset-0 z-[150] grid place-items-center bg-[#14160f] px-6 text-[#f5f6ec]" role="status" aria-live="polite">
      <div className="w-full max-w-3xl">
        <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.18em] text-[#d1f94a]">
          <span className="h-2 w-2 rounded-full bg-[#d1f94a]" />{w.bye ? 'Signed out' : 'Signed in'}
        </div>
        <TypedCode className="mt-4 !font-sans text-4xl font-extrabold leading-tight tracking-[-0.03em] sm:text-6xl" speed={32} delay={260}
          tokens={[[w.bye ? 'See you soon,\n' : 'Welcome back,\n'], [`${w.name}.`, 'kw']]} />
        <div className="mt-8 h-1.5 w-full overflow-hidden rounded-full bg-white/10"><div className="welcome-bar h-full bg-[#d1f94a]" /></div>
      </div>
    </div>, document.body);
}

// ---- Wrong password: the typed dots fall off the field ---------------------------------
/** Render with a new `key` each time the password is refused. Sits inside a `relative` wrapper around the field. */
export function FallingDots({ count }: { count: number }) {
  const dots = useMemo(() => Array.from({ length: Math.max(4, Math.min(count, 18)) }, (_, i) => ({
    left: 13 + i * 9.5, dx: (Math.random() - 0.5) * 70, rot: (Math.random() - 0.5) * 540, delay: i * 28, drop: 110 + Math.random() * 60,
  })), [count]);
  if (prefersReducedMotion()) return null;
  return (
    <span className="pointer-events-none absolute inset-0 z-10" aria-hidden>
      {dots.map((d, i) => (
        <span key={i} className="falling-dot absolute top-1/2 h-[7px] w-[7px] rounded-full bg-danger"
          style={{ left: d.left, animationDelay: `${d.delay}ms`, '--dx': `${d.dx}px`, '--rot': `${d.rot}deg`, '--drop': `${d.drop}px` } as React.CSSProperties} />
      ))}
    </span>
  );
}

// ---- Challenge intro: the challenge is typed out, then the editor opens ----------------
export function ChallengeIntro({ number, title, meta, hunt, bugs, onDone }: {
  number: number; title: string; meta: string; hunt?: boolean; bugs?: number; onDone: () => void;
}) {
  const [typed, setTyped] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const finish = useRef(onDone);
  finish.current = onDone;
  const leave = useRef(() => undefined as void);
  leave.current = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => finish.current(), prefersReducedMotion() ? 0 : 420);
  };

  const tokens = useMemo<Tok[]>(() => [
    [`// ${hunt ? 'Bug hunt' : 'Challenge'} #${number}\n`, 'com'],
    [`// ${title}\n`, 'com'],
    [`// ${meta}\n\n`, 'com'],
    ['public class ', 'kw'], ['Main', 'type'], [' {\n'],
    ['    public static void ', 'kw'], ['main', 'type'], ['(String[] args) {\n'],
    hunt
      ? ['        ' + (bugs ? `${bugs} bug${bugs === 1 ? ' is' : 's are'} hiding here` : 'something is broken here') + '\n', 'bad']
      : ['        // your code goes here\n', 'com'],
    ['    }\n}'],
  ], [number, title, meta, hunt, bugs]);

  // Enter, Space or Escape starts straight away; otherwise it opens by itself once typed.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation();
      leave.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  useEffect(() => {
    if (!typed) return;
    const t = setTimeout(() => leave.current(), 1100);
    return () => clearTimeout(t);
  }, [typed]);

  return (
    <div className={cn('challenge-intro absolute inset-0 z-30 flex flex-col bg-[#0c0d0a] text-zinc-200', leaving && 'challenge-intro-out')}
      onClick={() => leave.current()} role="status" aria-label={`Opening ${title}`}>
      <div className="flex shrink-0 items-center gap-2 border-b border-zinc-800 px-5 py-3 font-mono text-xs text-zinc-400">
        <span className="h-2 w-2 rounded-full bg-[#d1f94a]" />Main.java
        {hunt && <span className="ml-3 flex items-center gap-1.5 text-amber-300"><Bug className="bug-wiggle h-3.5 w-3.5" />bug hunt</span>}
      </div>
      <div className="grid min-h-0 flex-1 place-items-center overflow-hidden px-6">
        <div className="w-full max-w-2xl">
          <TypedCode tokens={tokens} speed={11} delay={180} onDone={() => setTyped(true)} className="text-[0.95rem] leading-7 sm:text-lg sm:leading-8" />
          <div className={cn('mt-8 flex items-center gap-3 transition-opacity duration-300', typed ? 'opacity-100' : 'opacity-0')}>
            <span className="start-pulse inline-flex items-center gap-2 rounded-md border border-[#d1f94a] bg-[#d1f94a] px-4 py-2 text-sm font-bold text-[#15170d]">
              {hunt ? 'Start hunting' : 'Start coding'}<CornerDownLeft className="h-4 w-4" />
            </span>
            <span className="font-mono text-xs text-zinc-500">press Enter</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---- Examination monitoring ------------------------------------------------------------
/** A radar that sweeps round an eye: "this examination is being watched". */
export function WatchRadar({ size = 56, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('watch-radar relative grid shrink-0 place-items-center rounded-full', className)} style={{ width: size, height: size }} aria-hidden>
      <span className="watch-sweep absolute inset-0 rounded-full" />
      <span className="watch-ring absolute inset-0 rounded-full" />
      <Eye className="watch-eye relative" style={{ width: size * 0.42, height: size * 0.42 }} />
    </span>
  );
}

/** Small header chip shown for the whole examination: a blinking red dot, like a recording light. */
export function MonitorChip({ className }: { className?: string }) {
  return (
    <span className={cn('hidden items-center gap-1.5 rounded-md border border-ink px-2 py-1 text-xs font-semibold sm:flex', className)} title="This examination is monitored. Leaving the screen is recorded.">
      <span className="rec-dot h-2 w-2 rounded-full bg-danger" /><Eye className="watch-eye h-3.5 w-3.5" />Monitored
    </span>
  );
}

const WATCHING = [
  'Full screen is locked',
  'Switching tabs or windows is recorded',
  'Copy, paste and right-click are blocked',
  'Everything is reported to your faculty',
];

/** Plays once when the examination questions first appear. */
export function MonitorIntro({ onDone }: { onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const t = setTimeout(() => done.current(), prefersReducedMotion() ? 1800 : 3400);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="monitor-intro fixed inset-0 z-[60] grid place-items-center overflow-hidden bg-[#14160f] px-6 text-[#f5f6ec]" role="alert" onClick={() => done.current()}>
      <span className="monitor-scanline pointer-events-none absolute inset-x-0 top-0 h-24" aria-hidden />
      <div className="relative w-full max-w-md">
        <div className="flex items-center gap-6">
          <WatchRadar size={72} className="text-[#d1f94a]" />
          <div>
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.18em] text-red-400"><span className="rec-dot h-2 w-2 rounded-full bg-red-500" />Live</div>
            <h2 className="mt-1 text-3xl font-extrabold tracking-[-0.03em]">Monitoring is on</h2>
          </div>
        </div>
        <p className="mt-4 text-[0.9375rem] text-zinc-400">This examination is being watched from now until you submit.</p>
        <ul className="mt-6 space-y-3">
          {WATCHING.map((line, i) => (
            <li key={line} className="monitor-line flex items-center gap-3 text-[0.9375rem] font-medium" style={{ animationDelay: `${450 + i * 420}ms` }}>
              <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-[#d1f94a] text-[#15170d]"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>{line}
            </li>
          ))}
        </ul>
        <div className="mt-8 h-1.5 w-full overflow-hidden rounded-full bg-white/10"><div className="monitor-bar h-full bg-[#d1f94a]" /></div>
        <p className="mt-3 font-mono text-xs text-zinc-500">Your questions open in a moment. Stay on this screen.</p>
      </div>
    </div>
  );
}

/** A red flash round the edge of the screen when a violation is recorded. Render with a new `key` each time. */
export function AlarmFlash() {
  return <div className="alarm-flash pointer-events-none fixed inset-0 z-[70]" aria-hidden />;
}

// ---- Typing into a field -----------------------------------------------------------------
/**
 * A row of small bars under a field: one pops up for every character typed.
 * With `slots` the row shows how many characters are expected and turns green when full.
 */
export function TypingMeter({ count, slots, done, className }: { count: number; slots?: number; done?: boolean; className?: string }) {
  const total = slots ?? Math.max(8, Math.min(count, 24));
  const filled = Math.min(count, total);
  return (
    <span className={cn('mt-1.5 flex h-2 items-end gap-[3px]', className)} aria-hidden>
      {Array.from({ length: total }, (_, i) => i < filled
        ? <span key={`on${i}`} className={cn('meter-bar h-2 flex-1 rounded-[1px] border border-ink', done ? 'bg-success' : 'bg-accent')} style={{ maxWidth: 18 }} />
        : <span key={`off${i}`} className="h-[3px] flex-1 rounded-[1px] bg-muted" style={{ maxWidth: 18 }} />)}
      {done && <span className="pop ml-1 grid h-3.5 w-3.5 shrink-0 place-items-center self-center rounded-full bg-success text-white"><Check className="h-2.5 w-2.5" strokeWidth={4} /></span>}
    </span>
  );
}

/** The sign-in details written as a little Java program, updated as the user types. */
export function signInTokens(usn: string, passwordLength: number, focus: 'usn' | 'password' | null): Tok[] {
  const dots = '\u2022'.repeat(Math.min(passwordLength, 22));
  return [
    ['public class ', 'kw'], ['SignIn', 'type'], [' {\n'],
    ['    public static void ', 'kw'], ['main', 'type'], ['(String[] args) {\n'],
    ['        String', 'type'], [' usn = '], [`"${usn}`, 'str'], [focus === 'usn' ? '\u2588' : '', 'kw'], ['"', 'str'], [';\n'],
    ['        String', 'type'], [' password = '], [`"${dots}`, 'str'], [focus === 'password' ? '\u2588' : '', 'kw'], ['"', 'str'], [';\n'],
    ['        signIn', 'type'], ['(usn, password);\n'],
    ['    }\n}'],
  ];
}

/** Shows already-typed code at once (no typing effect): used while the user is the one typing. */
export function LiveCode({ tokens, className }: { tokens: Tok[]; className?: string }) {
  return (
    <pre className={cn('whitespace-pre-wrap break-words font-mono', className)}><code className="[font-family:inherit]">
      {tokens.map(([text, kind], i) => <span key={i} className={kind ? TOK_CLASS[kind] : undefined}>{text}</span>)}
    </code></pre>
  );
}

// ---- Run / Submit ------------------------------------------------------------------------
const RUN_STEPS = [{ icon: Hammer, label: 'Compile' }, { icon: Play, label: 'Run' }, { icon: ListChecks, label: 'Check' }];

/** Shown while code is compiling and running: the three stages light up in turn. */
export function RunPipeline({ label }: { label: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center" role="status">
      <div className="flex items-center gap-2">
        {RUN_STEPS.map((s, i) => (
          <span key={s.label} className="run-step flex items-center gap-2">
            {i > 0 && <span className="h-px w-6 bg-ink" />}
            <span className="flex items-center gap-1.5 rounded-md border border-ink bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-fg"><s.icon className="h-3.5 w-3.5" />{s.label}</span>
          </span>
        ))}
      </div>
      <div className="h-1.5 w-56 max-w-full overflow-hidden rounded-full border border-ink bg-surface"><div className="run-track h-full w-1/3 bg-fg" /></div>
      <p className="text-sm text-dim">{label}</p>
    </div>
  );
}
