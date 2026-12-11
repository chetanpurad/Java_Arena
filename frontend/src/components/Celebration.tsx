/**
 * Congratulations overlay with a confetti ("paper blast") burst, shown when a solution
 * passes every test case. Pure canvas, no dependencies. Respects reduced-motion settings.
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { PartyPopper } from 'lucide-react';
import { Button } from './ui';

const COLORS = ['#f97316', '#22c55e', '#3b82f6', '#eab308', '#ec4899', '#a855f7', '#14b8a6', '#ef4444'];

interface Piece { x: number; y: number; vx: number; vy: number; w: number; h: number; rot: number; vr: number; color: string; tilt: number }

function burst(canvas: HTMLCanvasElement, durationMs: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => undefined;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const resize = () => {
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const pieces: Piece[] = [];
  const launch = (originX: number, direction: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const angle = (-Math.PI / 2) + direction * (0.15 + Math.random() * 0.9);
      const speed = 9 + Math.random() * 13;
      pieces.push({
        x: originX, y: window.innerHeight * 0.92, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        w: 6 + Math.random() * 7, h: 9 + Math.random() * 9, rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
        color: COLORS[(Math.random() * COLORS.length) | 0], tilt: Math.random() * Math.PI,
      });
    }
  };
  // Two cannons from the bottom corners, then a second smaller volley.
  launch(window.innerWidth * 0.08, 1, 110);
  launch(window.innerWidth * 0.92, -1, 110);
  const second = window.setTimeout(() => { launch(window.innerWidth * 0.2, 1, 60); launch(window.innerWidth * 0.8, -1, 60); }, 450);

  const started = performance.now();
  let frame = 0;
  const tick = (now: number) => {
    const elapsed = now - started;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const fade = Math.max(0, Math.min(1, (durationMs - elapsed) / 900));
    for (const p of pieces) {
      p.vy += 0.32;            // gravity
      p.vx *= 0.992;           // air drag
      p.vy *= 0.992;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.tilt += 0.12;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, (-p.h / 2) * Math.cos(p.tilt), p.w, p.h * Math.cos(p.tilt));   // flutter like paper
      ctx.restore();
    }
    if (elapsed < durationMs) frame = requestAnimationFrame(tick);
    else ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  };
  frame = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(frame); window.clearTimeout(second); window.removeEventListener('resize', resize); };
}

export default function Celebration({ open, onClose, title = 'Congratulations!', message, actionLabel = 'Continue', secondary }: {
  open: boolean; onClose: () => void; title?: string; message?: React.ReactNode; actionLabel?: string; secondary?: React.ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!open) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const stop = !reduced && canvas.current ? burst(canvas.current, 4200) : () => undefined;
    const onKey = (e: KeyboardEvent) => (e.key === 'Escape' || e.key === 'Enter') && onClose();
    document.addEventListener('keydown', onKey);
    return () => { stop(); document.removeEventListener('keydown', onKey); };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] grid place-items-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 animate-fade-in bg-black/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative w-full max-w-sm animate-scale-in rounded-2xl border bg-surface p-8 text-center shadow-pop">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-success-soft text-success"><PartyPopper className="h-7 w-7" /></span>
        <h2 className="mt-5 text-2xl font-semibold tracking-tight">{title}</h2>
        {message && <div className="mt-2 text-sm text-dim">{message}</div>}
        <div className="mt-6 flex justify-center gap-2">
          {secondary}
          <Button variant="accent" size="lg" onClick={onClose} autoFocus>{actionLabel}</Button>
        </div>
      </div>
      <canvas ref={canvas} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
    </div>, document.body);
}
