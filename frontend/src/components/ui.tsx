/**
 * JavaArena UI kit. Every page is built from these primitives so spacing,
 * colour and behaviour stay consistent across the faculty and student portals.
 */
import {
  forwardRef, useEffect, useId, useLayoutEffect, useRef, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  type TextareaHTMLAttributes, type HTMLAttributes, type TdHTMLAttributes, type ThHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { CircleAlert, AlertTriangle, ChevronLeft, ChevronRight, Loader2, Search, X, type LucideIcon } from 'lucide-react';
import { cn, initials, type Tone } from '@/lib/utils';
import { errorMessage } from '@/lib/api';
import { CountUp, magnetHandlers, tiltHandlers } from './motion';

// ---- Feedback ------------------------------------------------------------------
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('h-4 w-4 animate-spin text-faint', className)} aria-label="Loading" />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton h-4', className)} />;
}

/** Placeholder rows for tables and lists while data loads. */
export function SkeletonRows({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('divide-y divide-border', className)}>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="h-4 w-1/3" /><Skeleton className="h-4 w-1/5" /><Skeleton className="ml-auto h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i} className="p-5"><Skeleton className="h-3 w-24" /><Skeleton className="mt-4 h-7 w-16" /><Skeleton className="mt-3 h-3 w-32" /></Card>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }: {
  icon?: LucideIcon; title: string; description?: string; action?: ReactNode; className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      {Icon && <div className="mb-4 grid h-11 w-11 place-items-center float grad rounded-2xl text-accent-fg shadow-card"><Icon className="h-5 w-5" /></div>}
      <h3 className="text-base font-bold">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-dim">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="mb-4 grid h-11 w-11 place-items-center shake rounded-xl bg-danger-soft text-danger"><AlertTriangle className="h-5 w-5" /></div>
      <h3 className="text-sm font-semibold">Couldn't load this</h3>
      <p className="mt-1 max-w-sm text-sm text-dim">{errorMessage(error)}</p>
      {onRetry && <Button variant="secondary" size="sm" className="mt-5" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Alert({ tone = 'info', title, children, className }: { tone?: Tone; title?: string; children?: ReactNode; className?: string }) {
  const tones: Record<Tone, string> = {
    neutral: 'border-ink bg-subtle text-fg', accent: 'border-ink bg-accent-soft text-fg',
    success: 'border-success/30 bg-success-soft text-fg', warning: 'border-warning/40 bg-warning-soft text-fg',
    danger: 'border-danger/30 bg-danger-soft text-fg', info: 'border-info/30 bg-info-soft text-fg',
  };
  return (
    <div role="alert" className={cn('rounded-lg border px-4 py-3 text-sm', tones[tone], className)}>
      {title && <div className="font-semibold">{title}</div>}
      {children && <div className={cn('text-dim', title && 'mt-0.5')}>{children}</div>}
    </div>
  );
}

// ---- Buttons ---------------------------------------------------------------------
type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant; size?: 'sm' | 'md' | 'lg'; loading?: boolean; icon?: LucideIcon;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-accent-fg shadow-[0_8px_20px_-8px_rgb(var(--accent)/0.7)] hover:brightness-110',
  accent: 'btn-grad text-accent-fg',
  secondary: 'border border-strong bg-surface text-fg shadow-card hover:bg-subtle',
  ghost: 'text-dim hover:bg-subtle hover:text-fg',
  danger: 'bg-danger text-[#2a0606] hover:brightness-110',
};
const buttonSizes = { sm: 'h-8 px-3 text-[0.8125rem] gap-1.5', md: 'h-9 px-4 text-sm gap-2', lg: 'h-11 px-5 text-[0.9375rem] gap-2' };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading, icon: Icon, className, children, disabled, type = 'button', ...rest }, ref) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading}
      className={cn('btn inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full font-semibold',
        'disabled:pointer-events-none disabled:opacity-50', buttonVariants[variant], buttonSizes[size], className)}
      {...(variant === 'primary' || variant === 'accent' ? magnetHandlers : null)} {...rest}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon && <Icon className="h-4 w-4" />}
      {children}
    </button>
  );
});

export function IconButton({ icon: Icon, label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={cn('inline-grid h-8 w-8 shrink-0 place-items-center rounded-full text-dim transition-colors hover:bg-accent-soft hover:text-accent-text disabled:pointer-events-none disabled:opacity-40', className)} {...rest}>
      <Icon className="h-4 w-4" />
    </button>
  );
}

// ---- Form controls ---------------------------------------------------------------
const controlBase = 'w-full rounded-md border border-strong bg-surface px-3 text-sm text-fg transition-colors placeholder:text-faint ' +
  'focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/20 disabled:cursor-not-allowed disabled:bg-subtle disabled:opacity-70';

/** A control with a mistake in it. */
const invalidControl = 'border-danger bg-danger-soft/40 ring-2 ring-danger/30 focus:border-danger focus:ring-danger/30';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  function Input({ className, invalid, ...rest }, ref) {
    return <input ref={ref} aria-invalid={invalid || undefined} className={cn(controlBase, 'h-9', invalid && invalidControl, className)} {...rest} />;
  });

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean; mono?: boolean }>(
  function Textarea({ className, invalid, mono, ...rest }, ref) {
    return <textarea ref={ref} aria-invalid={invalid || undefined} className={cn(controlBase, 'min-h-[84px] py-2 leading-6', mono && 'font-mono text-[0.8125rem]', invalid && invalidControl, className)} {...rest} />;
  });

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(
  function Select({ className, invalid, children, ...rest }, ref) {
    return <select ref={ref} aria-invalid={invalid || undefined} className={cn(controlBase, 'h-9 pr-8', invalid && invalidControl, className)} {...rest}>{children}</select>;
  });

export function SearchInput({ value, onChange, placeholder = 'Search...', className }: {
  value: string; onChange: (v: string) => void; placeholder?: string; className?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-9" type="search" />
    </div>
  );
}

/** Label + control + hint / error wrapper. */
export function Field({ label, error, hint, required, children, className }: {
  label?: string; error?: string; hint?: string; required?: boolean; children: ReactNode; className?: string;
}) {
  return (
    <label className={cn('block', className)}>
      {label && <span className="mb-1.5 block text-[0.8125rem] font-semibold text-fg">{label}{required && <span className="ml-0.5 text-danger">*</span>}</span>}
      {children}
      {error ? <span role="alert" className="mt-1.5 flex items-start gap-1.5 text-[0.8125rem] font-medium text-danger"><CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{error}</span>
        : hint ? <span className="mt-1.5 block text-xs text-faint">{hint}</span> : null}
    </label>
  );
}

export function Checkbox({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-sm', className)}>
      <input type="checkbox" className="h-4 w-4 rounded border-strong accent-[rgb(var(--fg))]" {...rest} />
      {label && <span>{label}</span>}
    </label>
  );
}

export function Switch({ checked, onChange, label, description, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; description?: string; disabled?: boolean;
}) {
  return (
    <label className={cn('flex cursor-pointer items-start justify-between gap-4', disabled && 'cursor-not-allowed opacity-60')}>
      {(label || description) && (
        <span><span className="block text-sm font-medium">{label}</span>{description && <span className="block text-xs text-dim">{description}</span>}</span>
      )}
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cn('relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors', checked ? 'grad' : 'bg-muted')}>
        <span className={cn('absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform', checked && 'translate-x-4')} />
      </button>
    </label>
  );
}

export function Segmented<T extends string>({ value, onChange, options, className }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; className?: string;
}) {
  return (
    <div className={cn('inline-flex rounded-full border border-ink bg-subtle p-1', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={cn('rounded-full px-3 py-1 text-[0.8125rem] font-semibold transition-colors', value === o.value ? 'bg-surface text-accent-text shadow-card' : 'text-dim hover:text-fg')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---- Surfaces ----------------------------------------------------------------------
/** `tilt` makes the card lean toward the mouse in 3D. */
export function Card({ className, tilt, ...rest }: HTMLAttributes<HTMLDivElement> & { tilt?: boolean }) {
  return <div className={cn('rounded-xl border border-ink bg-surface shadow-card', tilt && 'tilt3d', className)} {...(tilt ? tiltHandlers(9) : null)} {...rest} />;
}

export function CardHeader({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 border-b px-5 py-4', className)}>
      <div className="min-w-0">
        <h2 className="truncate text-base font-bold">{title}</h2>
        {description && <p className="mt-0.5 text-[0.8125rem] text-dim">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <div className="mb-7">
      {back && <div className="mb-3">{back}</div>}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="title-in text-[1.75rem] font-extrabold leading-tight sm:text-[2rem]">{title}</h1>
          {description && <p className="mt-1.5 max-w-2xl text-[0.9375rem] text-dim">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function Stat({ label, value, hint, icon: Icon, tone = 'neutral' }: { label: string; value: ReactNode; hint?: ReactNode; icon?: LucideIcon; tone?: Tone }) {
  const tones: Record<Tone, string> = {
    neutral: 'bg-subtle text-dim', accent: 'grad text-accent-fg', success: 'bg-success-soft text-success',
    warning: 'bg-warning-soft text-warning', danger: 'bg-danger-soft text-danger', info: 'bg-info-soft text-info',
  };
  return (
    <Card tilt className="p-5">
      <div className="flex items-center justify-between">
        <span className="eyebrow">{label}</span>
        {Icon && <span className={cn('lift-2 grid h-10 w-10 place-items-center rounded-2xl', tones[tone])}><Icon className="h-4 w-4" /></span>}
      </div>
      <div className="lift-1 tabular mt-2 text-[2rem] font-extrabold leading-none tracking-tight"><CountUp value={value} /></div>
      {hint && <div className="mt-2 text-xs text-dim">{hint}</div>}
    </Card>
  );
}

export function Badge({ tone = 'neutral', children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  const tones: Record<Tone, string> = {
    neutral: 'bg-subtle text-dim border-strong', accent: 'bg-accent-soft text-accent-text border-accent/25',
    success: 'bg-success-soft text-success border-success/40', warning: 'bg-warning-soft text-warning border-warning/45',
    danger: 'bg-danger-soft text-danger border-danger/40', info: 'bg-info-soft text-info border-info/40',
  };
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold', tones[tone], className)}>
      {dot && <span className="dot-live h-1.5 w-1.5 rounded-full bg-current" />}{children}
    </span>
  );
}

export function Avatar({ name, className }: { name?: string; className?: string }) {
  return <span className={cn('grid h-8 w-8 shrink-0 place-items-center grad rounded-full text-xs font-bold text-accent-fg', className)}>{initials(name)}</span>;
}

export function ProgressBar({ value, className, tone = 'accent' }: { value: number; className?: string; tone?: 'accent' | 'success' }) {
  const v = Math.max(0, Math.min(100, value || 0));
  // The bar starts empty and fills to its value.
  const [width, setWidth] = useState(0);
  useEffect(() => { const f = requestAnimationFrame(() => setWidth(v)); return () => cancelAnimationFrame(f); }, [v]);
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-muted', className)} role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full transition-[width] duration-1000 ease-out', tone === 'success' ? 'bg-success' : 'grad')} style={{ width: `${width}%` }} />
    </div>
  );
}

export function ProgressRing({ value, size = 96, stroke = 8, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value || 0));
  // The ring is drawn from empty to its value.
  const [drawn, setDrawn] = useState(0);
  useEffect(() => { const f = requestAnimationFrame(() => setDrawn(v)); return () => cancelAnimationFrame(f); }, [v]);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (drawn / 100) * c} className="stroke-accent transition-all duration-1000 ease-out" />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children ?? <span className="tabular text-lg font-extrabold"><CountUp value={`${Math.round(v)}%`} /></span>}</div>
    </div>
  );
}

// ---- Tabs --------------------------------------------------------------------------
export function Tabs<T extends string>({ value, onChange, tabs, className }: {
  value: T; onChange: (v: T) => void; tabs: { value: T; label: ReactNode; count?: number }[]; className?: string;
}) {
  return (
    <div className={cn('flex gap-1 overflow-x-auto overflow-y-hidden border-b', className)} role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} type="button" onClick={() => onChange(t.value)}
          className={cn('relative -mb-px flex items-center gap-2 whitespace-nowrap border-b-[3px] border-transparent px-3 py-2.5 text-sm font-semibold transition-colors',
            value === t.value ? 'text-fg' : 'text-dim hover:text-fg')}>
          {value === t.value && <span className="tab-line absolute inset-x-0 -bottom-[3px] h-[3px] origin-left rounded-full grad" />}
          {t.label}
          {t.count !== undefined && <span className="tabular rounded border border-strong bg-surface px-1.5 text-xs text-dim">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---- Table -------------------------------------------------------------------------
export function Table({ className, children }: { className?: string; children: ReactNode }) {
  return <div className="overflow-x-auto"><table className={cn('w-full text-left text-sm', className)}>{children}</table></div>;
}
export function Th({ className, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn('whitespace-nowrap border-b bg-subtle/70 px-5 py-2.5 text-2xs font-semibold uppercase tracking-[0.09em] text-dim', className)} {...rest} />;
}
export function Td({ className, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('border-b px-5 py-3 align-middle', className)} {...rest} />;
}
export function Tr({ className, ...rest }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('row-in transition-colors last:[&>td]:border-b-0 hover:bg-subtle/50', rest.onClick && 'cursor-pointer', className)} {...rest} />;
}

export function Pagination({ page, pageSize, count, onPage }: { page: number; pageSize: number; count: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(count / pageSize));
  if (count <= pageSize) return null;
  return (
    <div className="flex items-center justify-between border-t px-5 py-3 text-[0.8125rem] text-dim">
      <span className="tabular">{(page - 1) * pageSize + 1}-{Math.min(page * pageSize, count)} of {count}</span>
      <div className="flex items-center gap-1">
        <IconButton icon={ChevronLeft} label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)} />
        <span className="tabular px-2">Page {page} of {pages}</span>
        <IconButton icon={ChevronRight} label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)} />
      </div>
    </div>
  );
}

// ---- Overlays ------------------------------------------------------------------------
export function Modal({ open, onClose, title, description, children, footer, size = 'md' }: {
  open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // Pages pass a new onClose on every key press. Only opening may move the cursor, or typing would stop after one letter.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // A field with autoFocus already has the cursor: leave it there.
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true });
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open]);
  if (!open) return null;
  const widths = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:items-center">
      <div className="fixed inset-0 animate-fade-in bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className={cn('relative my-8 w-full animate-scale-in rounded-2xl border border-ink bg-surface shadow-pop outline-none', widths[size])}>
        <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
          <div><h2 id={titleId} className="text-lg font-bold">{title}</h2>{description && <p className="mt-0.5 text-sm text-dim">{description}</p>}</div>
          <IconButton icon={X} label="Close" onClick={onClose} className="-mr-1.5 -mt-1" />
        </div>
        {children && <div className="px-5 py-4">{children}</div>}
        {footer && <div className="flex items-center justify-end gap-2 border-t bg-subtle/60 px-5 py-3">{footer}</div>}
      </div>
    </div>, document.body);
}

export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel = 'Confirm', danger, loading }: {
  open: boolean; onClose: () => void; onConfirm: () => void; title: string; description?: ReactNode;
  confirmLabel?: string; danger?: boolean; loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm"
      footer={<>
        <Button variant="ghost" onClick={onClose} disabled={loading}>Cancel</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
      </>}>
      {description && <p className="text-sm text-dim">{description}</p>}
    </Modal>
  );
}

/** Small click-to-open menu (used for row actions and the user menu). */
/** Opens above everything else on the page, so a table or card around the button cannot cut it off. */
export function Menu({ trigger, children, align = 'right' }: { trigger: ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ top: number; left: number }>();
  useLayoutEffect(() => {
    if (!open || !ref.current || !list.current) return setPlace(undefined);
    const button = ref.current.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = list.current;
    const left = align === 'right' ? button.right - width : button.left;
    const below = button.bottom + 6;
    setPlace({
      left: Math.max(8, Math.min(left, window.innerWidth - width - 8)),
      top: below + height > window.innerHeight - 8 ? Math.max(8, button.top - height - 6) : below,
    });
  }, [open, align]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && !list.current?.contains(e.target as Node) && setOpen(false);
    const moved = () => setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', moved);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', moved);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative inline-block">
      <div onClick={() => setOpen((o) => !o)}>{trigger}</div>
      {open && createPortal(
        <div ref={list} data-menu style={place ?? { top: 0, left: 0, visibility: 'hidden' }}
          className="fixed z-50 min-w-[11rem] animate-scale-in rounded-xl border border-ink bg-surface p-1.5 shadow-pop">
          {children(() => setOpen(false))}
        </div>, document.body)}
    </div>
  );
}

export function MenuItem({ icon: Icon, children, danger, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon?: LucideIcon; danger?: boolean }) {
  return (
    <button type="button" className={cn('flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-subtle disabled:opacity-50',
      danger ? 'text-danger' : 'text-fg')} {...rest}>
      {Icon && <Icon className="h-4 w-4 opacity-70" />}{children}
    </button>
  );
}

/**
 * Standard loading / error / empty handling for a react-query result.
 *   <QueryState query={q} skeleton={<SkeletonRows />}>{(data) => ...}</QueryState>
 */
export function QueryState<T>({ query, children, skeleton }: {
  query: { data: T | undefined; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  children: (data: T) => ReactNode; skeleton?: ReactNode;
}) {
  if (query.isLoading) return <>{skeleton ?? <div className="grid place-items-center py-16"><Spinner className="h-5 w-5" /></div>}</>;
  if (query.isError || query.data === undefined) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  return <>{children(query.data)}</>;
}
