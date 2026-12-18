/** Chart primitives (Recharts) styled with the design tokens so they follow light / dark mode. */
import type { ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cn } from '@/lib/utils';
import { ProgressBar } from './ui';

// The lime itself is too pale to read on paper, so charts use its dark reading tone.
const ACCENT = 'rgb(var(--accent-text))';
const SUCCESS = 'rgb(var(--success))';
const GRID = 'rgb(var(--border))';
const TICK = { fill: 'rgb(var(--fg-faint))', fontSize: 11 };

const VERDICT_COLORS: Record<string, string> = {
  Accepted: 'rgb(var(--success))', 'Wrong Answer': 'rgb(var(--danger))', 'Compilation Error': 'rgb(var(--warning))',
  'Runtime Error': '#a855f7', 'Time Limit Exceeded': 'rgb(var(--info))', 'Memory Limit Exceeded': '#14b8a6',
  'Internal Error': 'rgb(var(--fg-faint))', Pending: 'rgb(var(--fg-faint))',
};

function TooltipBox({ active, payload, label, labelFormat }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-surface px-3 py-2 text-xs shadow-pop">
      <div className="mb-1 font-medium">{labelFormat ? labelFormat(label) : label}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="tabular flex items-center gap-2 text-dim">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color || p.payload?.fill }} />
          {p.name}: <span className="font-medium text-fg">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** Daily coding activity: [{date, submissions, accepted}] */
export function ActivityChart({ data, height = 240 }: { data: { date: string; submissions: number; accepted: number }[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="fillSubs" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={ACCENT} stopOpacity={0.25} /><stop offset="100%" stopColor={ACCENT} stopOpacity={0} /></linearGradient>
          <linearGradient id="fillAcc" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={SUCCESS} stopOpacity={0.2} /><stop offset="100%" stopColor={SUCCESS} stopOpacity={0} /></linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="date" tickFormatter={shortDate} tick={TICK} tickLine={false} axisLine={false} minTickGap={24} />
        <YAxis allowDecimals={false} tick={TICK} tickLine={false} axisLine={false} />
        <Tooltip content={<TooltipBox labelFormat={shortDate} />} cursor={{ stroke: GRID }} />
        <Area type="monotone" dataKey="submissions" name="Submissions" stroke={ACCENT} strokeWidth={2} fill="url(#fillSubs)" />
        <Area type="monotone" dataKey="accepted" name="Accepted" stroke={SUCCESS} strokeWidth={2} fill="url(#fillAcc)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Verdict distribution: [{status, count}] */
export function VerdictDonut({ data, size = 180 }: { data: { status: string; count: number }[]; size?: number }) {
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="count" nameKey="status" innerRadius="68%" outerRadius="100%" paddingAngle={2} strokeWidth={0}>
              {data.map((d) => <Cell key={d.status} fill={VERDICT_COLORS[d.status] || 'rgb(var(--fg-faint))'} />)}
            </Pie>
            <Tooltip content={<TooltipBox />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div><div className="tabular text-2xl font-semibold">{total}</div><div className="text-2xs uppercase tracking-wider text-faint">Submissions</div></div>
        </div>
      </div>
      <ul className="min-w-[10rem] flex-1 space-y-1.5 text-[0.8125rem]">
        {data.map((d) => (
          <li key={d.status} className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: VERDICT_COLORS[d.status] || 'rgb(var(--fg-faint))' }} />
            <span className="text-dim">{d.status}</span>
            <span className="tabular ml-auto font-medium">{d.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Simple vertical bars: data[{[xKey], [yKey]}] */
export function SimpleBarChart({ data, xKey, yKey, name, height = 240, unit = '' }: {
  data: any[]; xKey: string; yKey: string; name: string; height?: number; unit?: string;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey={xKey} tick={TICK} tickLine={false} axisLine={false} interval={0}
          tickFormatter={(v: string) => (String(v).length > 12 ? `${String(v).slice(0, 11)}...` : v)} />
        <YAxis tick={TICK} tickLine={false} axisLine={false} unit={unit} />
        <Tooltip content={<TooltipBox />} cursor={{ fill: 'rgb(var(--subtle))' }} />
        <Bar dataKey={yKey} name={name} fill={ACCENT} radius={[4, 4, 0, 0]} maxBarSize={40} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Labelled horizontal progress rows - good for topic-wise performance. */
export function BarList({ items, className }: { items: { label: ReactNode; value: number; hint?: ReactNode }[]; className?: string }) {
  return (
    <ul className={cn('space-y-3.5', className)}>
      {items.map((item, i) => (
        <li key={i}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[0.8125rem]">
            <span className="truncate font-medium">{item.label}</span>
            <span className="tabular shrink-0 text-dim">{item.hint ?? `${item.value}%`}</span>
          </div>
          <ProgressBar value={item.value} tone={item.value >= 70 ? 'success' : 'accent'} />
        </li>
      ))}
    </ul>
  );
}
