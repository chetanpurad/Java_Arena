/**
 * JavaArena animations. The style is 3D and interactive: cards lean toward the mouse, buttons are
 * pulled toward it, and the big moments (sign-in, opening a challenge, starting an examination,
 * running code) each have their own 3D scene.
 * Everything here is decoration: with "reduce motion" switched on, the animations are skipped.
 */
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type HTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Bug, Check, Clipboard, CornerDownLeft, Eye, Hammer, ListChecks, Maximize, Play, ShieldAlert, ShieldCheck, Sparkles, UserRound } from 'lucide-react';
import { cn } from '@/lib/utils';

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
const finePointer = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

// ---- Mouse-driven 3D -------------------------------------------------------------------
/**
 * Pointer handlers that make an element lean toward the mouse (add the class `tilt3d`).
 *   <div className="tilt3d" {...tiltHandlers(10)} />
 */
export function tiltHandlers(max = 8) {
  return {
    onPointerMove(e: PointerEvent<HTMLElement>) {
      if (e.pointerType !== 'mouse' || prefersReducedMotion()) return;
      const el = e.currentTarget, box = el.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width, y = (e.clientY - box.top) / box.height;
      el.style.setProperty('--ry', `${((x - 0.5) * 2 * max).toFixed(2)}deg`);
      el.style.setProperty('--rx', `${((0.5 - y) * 2 * max).toFixed(2)}deg`);
      el.style.setProperty('--gx', `${(x * 100).toFixed(1)}%`);
      el.style.setProperty('--gy', `${(y * 100).toFixed(1)}%`);
      el.classList.add('tilting');
    },
    onPointerLeave(e: PointerEvent<HTMLElement>) {
      const el = e.currentTarget;
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
      el.classList.remove('tilting');
    },
  };
}

/** A block that leans toward the mouse, with a soft light following it. */
export function Tilt({ max = 8, className, children, ...rest }: HTMLAttributes<HTMLDivElement> & { max?: number }) {
  const handlers = useMemo(() => tiltHandlers(max), [max]);
  return <div className={cn('tilt3d', className)} {...handlers} {...rest}>{children}</div>;
}

/** Pointer handlers that pull a button a few pixels toward the mouse (the button has the class `btn`). */
export const magnetHandlers = {
  onPointerMove(e: PointerEvent<HTMLElement>) {
    if (e.pointerType !== 'mouse' || prefersReducedMotion()) return;
    const el = e.currentTarget, box = el.getBoundingClientRect();
    const clamp = (v: number) => Math.max(-7, Math.min(7, v));
    el.style.setProperty('--tx', `${clamp((e.clientX - box.left - box.width / 2) * 0.22).toFixed(1)}px`);
    el.style.setProperty('--ty', `${clamp((e.clientY - box.top - box.height / 2) * 0.3).toFixed(1)}px`);
  },
  onPointerLeave(e: PointerEvent<HTMLElement>) {
    e.currentTarget.style.setProperty('--tx', '0px');
    e.currentTarget.style.setProperty('--ty', '0px');
  },
};

/** Tells the page background where the mouse is, so the colour clouds lean toward it. Mounted once. */
export function PointerField() {
  useEffect(() => {
    if (prefersReducedMotion() || !finePointer()) return;
    let frame = 0, x = 0, y = 0;
    const onMove = (e: MouseEvent) => {
      x = (e.clientX / window.innerWidth) * 2 - 1;
      y = (e.clientY / window.innerHeight) * 2 - 1;
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        document.documentElement.style.setProperty('--px', x.toFixed(3));
        document.documentElement.style.setProperty('--py', y.toFixed(3));
      });
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => { window.removeEventListener('mousemove', onMove); cancelAnimationFrame(frame); };
  }, []);
  return null;
}

// ---- Code shown as coloured text -------------------------------------------------------
/** One coloured piece of code: [text, kind]. */
export type Tok = [string, ('kw' | 'type' | 'num' | 'str' | 'com')?];
const TOK_CLASS = { kw: 'text-amber-300', type: 'text-sky-300', num: 'text-rose-300', str: 'text-emerald-300', com: 'text-stone-500' };

export function LiveCode({ tokens, className }: { tokens: Tok[]; className?: string }) {
  return (
    <pre className={cn('whitespace-pre-wrap break-words font-mono', className)}><code className="[font-family:inherit]">
      {tokens.map(([text, kind], i) => <span key={i} className={kind ? TOK_CLASS[kind] : undefined}>{text}</span>)}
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

// ---- After sign-in (and sign-out): two doors swing open --------------------------------
let welcome: { name: string; key: number; bye?: boolean } | null = null;
const welcomeListeners = new Set<() => void>();
const setWelcome = (next: typeof welcome) => { welcome = next; welcomeListeners.forEach((l) => l()); };

/** Closes two coloured doors over the screen, greets the user, then swings them open onto the home page. */
export function playWelcome(name: string) {
  if (prefersReducedMotion()) return;
  setWelcome({ name, key: Date.now() });
}
export function playGoodbye(name: string) {
  if (prefersReducedMotion()) return;
  setWelcome({ name, key: Date.now(), bye: true });
}

export function WelcomeDoors() {
  const w = useSyncExternalStore((l) => { welcomeListeners.add(l); return () => welcomeListeners.delete(l); }, () => welcome);
  useEffect(() => {
    if (!w) return;
    const t = setTimeout(() => setWelcome(null), 2200);
    return () => clearTimeout(t);
  }, [w]);
  if (!w) return null;
  return createPortal(
    <div key={w.key} className="doors pointer-events-none fixed inset-0 z-[150] overflow-hidden" role="status" aria-live="polite">
      <div className="door-l absolute inset-y-0 left-0 w-[50.2%]" style={{ background: 'linear-gradient(135deg, #050505, #15120a 70%, #2a2008)', borderRight: '2px solid #e8b83a' }} />
      <div className="door-r absolute inset-y-0 right-0 w-[50.2%]" style={{ background: 'linear-gradient(225deg, #050505, #15120a 70%, #2a2008)', borderLeft: '2px solid #e8b83a' }} />
      <div className="door-greet absolute inset-0 grid place-items-center px-6 text-center text-[#f6f3ea]">
        <div>
          <span className="mx-auto grid h-16 w-16 place-items-center grad rounded-3xl text-accent-fg"><Sparkles className="h-8 w-8" /></span>
          <div className="mt-5 text-sm font-semibold uppercase tracking-[0.2em] text-accent-text">{w.bye ? 'Signed out' : 'Signed in'}</div>
          <div className="mt-2 text-4xl font-extrabold tracking-[-0.03em] sm:text-6xl">{w.bye ? 'See you soon,' : 'Welcome back,'}<br /><span className="marker">{w.name}!</span></div>
        </div>
      </div>
    </div>, document.body);
}

// ---- Sign-in: a 3D identity card that fills in as you type -----------------------------
/**
 * The card leans toward the mouse. Each character typed flips onto it; password characters land
 * as dots. When a sign-in is refused (`deniedKey` changes) the card shakes its head and turns red.
 */
export function IdCard({ portal, id, name, secret, focus, deniedKey }: {
  portal: 'student' | 'faculty'; id: string; name?: string; secret: number; focus?: 'id' | 'secret' | null; deniedKey?: number;
}) {
  const denied = !!deniedKey && secret === 0;
  const ready = id.trim().length >= 3 && secret > 0;
  const initials = (name?.trim() ? name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join('') : id.trim().slice(-2)).toUpperCase();
  const status = denied ? 'Not recognised. Check your details.' : ready ? 'Ready. Press Enter to sign in.' : id || secret ? 'Filling in your card...' : 'Type your details to fill in this card.';
  return (
    <div key={deniedKey ?? 0} className={cn('w-full max-w-md', deniedKey && 'deny-3d')}>
      <Tilt max={13} className="overflow-hidden rounded-[28px] border border-[#e8b83a]/40 bg-[#131312] text-[#f6f3ea] shadow-[0_40px_90px_-30px_rgba(232,184,58,0.35)]">
        <div className={cn('relative flex items-center justify-between px-6 py-4 transition-colors duration-500', denied ? 'bg-red-500 text-white' : 'grad text-accent-fg')}>
          <div>
            <div className="text-lg font-extrabold tracking-tight">JavaArena</div>
            <div className="text-2xs font-semibold uppercase tracking-[0.2em] opacity-75">{portal === 'faculty' ? 'Faculty pass' : 'Student pass'}</div>
          </div>
          <span className="hologram lift-2 h-11 w-11 rounded-full border-2 border-white/70 shadow-lg" />
        </div>
        <div className="flex items-center gap-5 px-6 py-6">
          <span className={cn('lift-2 grid h-20 w-20 shrink-0 place-items-center rounded-3xl text-2xl font-extrabold shadow-lg transition-colors duration-500', denied ? 'bg-red-500 text-white' : 'grad text-accent-fg')}>
            {initials ? <span key={initials} className="pop">{initials}</span> : <UserRound className="h-9 w-9" />}
          </span>
          <div className="lift-1 min-w-0 flex-1 space-y-3">
            <div>
              <div className="text-2xs font-semibold uppercase tracking-[0.16em] text-[#8d8777]">{portal === 'faculty' ? 'Email' : 'USN'}</div>
              <div className="flex min-h-[1.75rem] items-center break-all font-mono text-lg font-semibold">
                {id ? [...id].map((ch, i) => <span key={`${i}${ch}`} className="char-3d">{ch}</span>) : <span className="text-[#4c483e]">{portal === 'faculty' ? 'you@college.edu' : '01FE25BCA000'}</span>}
                {focus === 'id' && <span className="type-caret text-amber-300" />}
              </div>
            </div>
            <div>
              <div className="text-2xs font-semibold uppercase tracking-[0.16em] text-[#8d8777]">Password</div>
              <div className="flex min-h-[1.25rem] flex-wrap items-center gap-1.5">
                {secret ? Array.from({ length: Math.min(secret, 20) }, (_, i) => <span key={i} className="dot-3d grad h-2.5 w-2.5 rounded-full" />) : <span className="h-0.5 w-24 rounded bg-[#3a372f]" />}
                {focus === 'secret' && <span className="type-caret text-amber-300" />}
              </div>
            </div>
          </div>
        </div>
        <div className={cn('flex items-center gap-2 border-t px-6 py-3 text-xs font-semibold transition-colors duration-300', denied ? 'border-red-500/40 bg-red-500/10 text-red-300' : ready ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-[#2a2822] bg-[#191816] text-[#b2ac9c]')}>
          {denied ? <ShieldAlert className="h-4 w-4" /> : ready ? <Check key="ok" className="pop h-4 w-4" strokeWidth={3} /> : <span className="rec-dot h-2 w-2 rounded-full bg-amber-400" />}
          {status}
        </div>
      </Tilt>
    </div>
  );
}

// ---- Opening a challenge: a card flies in, then you dive through it --------------------
export function ChallengeIntro({ number, title, meta, hunt, bugs, onDone }: {
  number: number; title: string; meta: string[]; hunt?: boolean; bugs?: number; onDone: () => void;
}) {
  const WAIT = 2400;
  const [leaving, setLeaving] = useState(false);
  const finish = useRef(onDone);
  finish.current = onDone;
  const leave = useRef(() => undefined as void);
  leave.current = () => {
    if (leaving) return;
    setLeaving(true);
    setTimeout(() => finish.current(), prefersReducedMotion() ? 0 : 440);
  };
  // Enter, Space or Escape starts straight away; otherwise it starts by itself.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation();
      leave.current();
    };
    window.addEventListener('keydown', onKey, true);
    const t = setTimeout(() => leave.current(), prefersReducedMotion() ? 900 : WAIT + 760);
    return () => { window.removeEventListener('keydown', onKey, true); clearTimeout(t); };
  }, []);
  const ring = 2 * Math.PI * 9;
  return (
    <div className={cn('intro-veil glass absolute inset-0 z-30 grid cursor-pointer place-items-center overflow-hidden px-6', leaving && 'leaving')}
      onClick={() => leave.current()} role="status" aria-label={`Opening ${title}`}>
      <span className="float-slow pointer-events-none absolute left-[12%] top-[18%] h-24 w-24 rounded-[32px] grad opacity-70 blur-[1px]" aria-hidden />
      <span className="float pointer-events-none absolute bottom-[16%] right-[14%] h-16 w-16 rounded-full grad-3 opacity-70" aria-hidden />
      <span className="float-slow pointer-events-none absolute right-[24%] top-[14%] h-10 w-10 rounded-2xl bg-[#fde28a]/70" aria-hidden />
      <div className="dive w-full max-w-lg">
        <div className="card-fly">
          <Tilt max={12} className="rounded-[28px] border border-ink bg-surface p-8 shadow-pop">
            <span className={cn('lift-2 inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-bold text-accent-fg', hunt ? 'bg-orange-400' : 'grad')}>
              {hunt ? <Bug className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}{hunt ? 'Bug hunt' : 'Challenge'} #{number}
            </span>
            <h2 className="lift-3 mt-4 text-3xl font-extrabold leading-tight tracking-[-0.03em]">{title}</h2>
            <div className="lift-1 mt-4 flex flex-wrap gap-2">
              {meta.map((m) => <span key={m} className="rounded-full bg-subtle px-3 py-1 text-xs font-semibold text-dim">{m}</span>)}
              {hunt && !!bugs && <span className="rounded-full bg-warning-soft px-3 py-1 text-xs font-semibold text-warning">{bugs} {bugs === 1 ? 'bug' : 'bugs'} hiding</span>}
            </div>
            <div className="lift-2 mt-7 flex items-center gap-3">
              <span className="btn-grad glow-pulse inline-flex h-11 items-center gap-2 rounded-full px-5 text-[0.9375rem] font-bold text-accent-fg">
                {hunt ? 'Start hunting' : 'Start coding'}<CornerDownLeft className="h-4 w-4" />
              </span>
              <svg width="26" height="26" viewBox="0 0 26 26" className="-rotate-90" aria-hidden>
                <circle cx="13" cy="13" r="9" fill="none" strokeWidth="3" className="stroke-muted" />
                <circle cx="13" cy="13" r="9" fill="none" strokeWidth="3" strokeLinecap="round" className="ring-fill stroke-accent"
                  strokeDasharray={ring} style={{ '--len': ring, '--dur': `${WAIT}ms`, animationDelay: '760ms' } as CSSProperties} />
              </svg>
              <span className="text-xs text-faint">or press Enter</span>
            </div>
          </Tilt>
        </div>
      </div>
    </div>
  );
}

// ---- Run / Submit: a turning cube ------------------------------------------------------
const FACES = [
  { icon: Hammer, label: 'Compile', bg: 'linear-gradient(135deg, #fde28a, #e8b83a)' },
  { icon: Play, label: 'Run', bg: 'linear-gradient(135deg, #e8b83a, #f59216)' },
  { icon: ListChecks, label: 'Check', bg: 'linear-gradient(135deg, #f59216, #b8860b)' },
  { icon: Sparkles, label: 'Java', bg: 'linear-gradient(135deg, #2a2620, #111110)' },
];

/** Shown while code is compiling and running: a cube turns from Compile to Run to Check. */
export function RunPipeline({ label }: { label: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 px-6 py-6 text-center" role="status">
      <div className="cube-stage">
        <div className="cube">
          {FACES.map((f) => <span key={f.label} style={{ background: f.bg }}><span className="flex flex-col items-center gap-1"><f.icon className="h-5 w-5" />{f.label}</span></span>)}
        </div>
        <div className="cube-shadow mx-auto mt-3 h-2 w-14 rounded-full bg-accent/40 blur-[3px]" />
      </div>
      <p className="text-sm font-medium text-dim">{label}</p>
    </div>
  );
}

// ---- Examination: proctoring -----------------------------------------------------------
/** A shield that turns like a coin, with two rings orbiting it. */
export function ShieldSpin({ size = 56, className }: { size?: number; className?: string }) {
  return (
    <span className={cn('relative grid shrink-0 place-items-center', className)} style={{ width: size, height: size, perspective: 600 }} aria-hidden>
      <span className="orbit absolute inset-[-14%] rounded-full border-2 border-accent/50" />
      <span className="orbit-2 absolute inset-[-30%] rounded-full border border-accent/30" />
      <span className="coin-spin grad grid place-items-center rounded-[30%] text-accent-fg shadow-lg" style={{ width: size * 0.82, height: size * 0.82 }}>
        <ShieldCheck style={{ width: size * 0.46, height: size * 0.46 }} />
      </span>
    </span>
  );
}

/** Small header pill shown for the whole examination. */
export function MonitorChip({ className }: { className?: string }) {
  return (
    <span className={cn('hidden items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-text sm:flex', className)} title="This examination is proctored. Leaving the screen is recorded.">
      <span className="rec-dot h-2 w-2 rounded-full bg-danger" /><ShieldCheck className="h-3.5 w-3.5" />Proctored
    </span>
  );
}

const WATCHING = [
  { icon: Maximize, text: 'Full screen is locked' },
  { icon: Eye, text: 'Switching tabs or windows is recorded' },
  { icon: Clipboard, text: 'Copy, paste and right-click are blocked' },
  { icon: ShieldAlert, text: 'Everything is reported to your faculty' },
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
    <div className="monitor-intro glass fixed inset-0 z-[60] grid place-items-center overflow-hidden px-6" role="alert" onClick={() => done.current()}>
      <div className="w-full max-w-xl text-center">
        <ShieldSpin size={92} className="mx-auto" />
        <div className="mt-8 inline-flex items-center gap-2 rounded-full bg-danger-soft px-3 py-1 text-xs font-bold uppercase tracking-[0.14em] text-danger"><span className="rec-dot h-2 w-2 rounded-full bg-danger" />Live</div>
        <h2 className="title-in mt-3 text-4xl font-extrabold tracking-[-0.03em]">Proctoring is <span className="marker">active</span></h2>
        <p className="mt-2 text-[0.9375rem] text-dim">This examination is watched from now until you submit.</p>
        <ul className="mt-7 grid gap-3 text-left sm:grid-cols-2">
          {WATCHING.map((w, i) => (
            <li key={w.text} className="tile-flip flex items-center gap-3 rounded-2xl border border-ink bg-surface px-4 py-3 text-sm font-semibold shadow-card" style={{ animationDelay: `${400 + i * 380}ms` }}>
              <span className="grad grid h-9 w-9 shrink-0 place-items-center rounded-xl text-accent-fg"><w.icon className="h-4 w-4" /></span>{w.text}
            </li>
          ))}
        </ul>
        <div className="mx-auto mt-8 h-2 w-full max-w-sm overflow-hidden rounded-full bg-muted"><div className="monitor-bar grad h-full rounded-full" /></div>
        <p className="mt-3 text-xs text-faint">Your questions open in a moment. Stay on this screen.</p>
      </div>
    </div>
  );
}

/** Drops from the top of the screen when a violation is recorded. Render with a new `key` each time. */
export function AlarmFlash() {
  return (
    <div className="pointer-events-none fixed inset-0 z-[70]" aria-hidden>
      <div className="vignette absolute inset-0" />
      <div className="absolute inset-x-0 top-4 flex justify-center">
        <div className="banner-drop flex items-center gap-2 rounded-full bg-danger px-5 py-2.5 text-sm font-bold text-[#2a0606] shadow-pop">
          <ShieldAlert className="h-4 w-4" />Violation recorded
        </div>
      </div>
    </div>
  );
}
