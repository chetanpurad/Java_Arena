import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CalendarDays, Check, ClipboardList, Flame, Trophy, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui';
import { CountUp, Tilt } from '@/components/motion';

export interface BoardDay { date: string; submissions: number; accepted: number; problems: number; exams: string[] }
export interface Board {
  start: string; today: string; weeks: number; days: BoardDay[];
  current_streak: number; longest_streak: number; active_days: number; active_today: boolean;
  busiest: { date: string; submissions: number } | null;
}

const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MILESTONES = [{ days: 3, label: 'Warm-up' }, { days: 7, label: 'One week' }, { days: 14, label: 'Two weeks' }, { days: 30, label: 'One month' }];

// Dates are handled as plain calendar days (UTC maths) so the browser's time zone cannot shift them.
const parse = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const pretty = (isoDate: string) => { const d = new Date(parse(isoDate)); return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };
const level = (n: number) => (n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 6 ? 3 : 4);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function describe(day: BoardDay | undefined, date: string, today: string) {
  const when = date === today ? 'Today' : pretty(date);
  if (!day) return `${when}: no activity`;
  const parts: string[] = [];
  if (day.submissions) parts.push(`${plural(day.submissions, 'submission')}, ${day.accepted} accepted, ${plural(day.problems, 'challenge')}`);
  if (day.exams.length) parts.push(`Examination: ${[...new Set(day.exams)].join(', ')}`);
  return `${when}: ${parts.join(' - ')}`;
}

/** The student's activity board: a calendar of coding days with streaks, in the style of a contribution graph. */
export default function ActivityBoard({ board }: { board: Board }) {
  const [hover, setHover] = useState<string | null>(null);
  const byDate = useMemo(() => new Map(board.days.map((d) => [d.date, d])), [board.days]);
  const start = parse(board.start);
  const today = parse(board.today);

  const columns = useMemo(() => Array.from({ length: board.weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, r) => start + (w * 7 + r) * DAY)), [start, board.weeks]);
  // A month name sits above the first column that contains the 1st of that month.
  const monthLabels = columns.map((col, i) => {
    const first = col.find((t) => new Date(t).getUTCDate() === 1);
    if (first !== undefined) return MONTHS[new Date(first).getUTCMonth()];
    return i === 0 ? MONTHS[new Date(col[0]).getUTCMonth()] : '';
  });
  const thisWeek = columns[columns.length - 1];
  const shown = hover ?? board.today;
  const streak = board.current_streak;
  const alive = streak > 0;
  const message = board.active_today
    ? (streak > 1 ? `${streak} days in a row. Today is done, see you tomorrow.` : 'Today is done. Come back tomorrow to start a streak.')
    : alive ? `Solve one challenge today to make it ${streak + 1} days in a row.`
      : board.active_days ? 'Your streak has ended. One challenge today starts a new one.' : 'Solve your first challenge to light the first square.';
  const next = MILESTONES.find((m) => m.days > board.longest_streak);

  return (
    <div className="grid gap-6 p-5 xl:grid-cols-[15rem_minmax(0,1fr)]">
      {/* Streak */}
      <Tilt max={10} className="rounded-2xl border border-ink bg-subtle/60 p-5">
        <div className="flex items-center gap-4">
          <span className={cn('lift-2 grid h-16 w-16 shrink-0 place-items-center rounded-2xl', alive ? 'grad text-accent-fg shadow-[0_12px_30px_-10px_rgb(var(--accent)/0.8)]' : 'bg-muted text-faint')}>
            <Flame className={cn('h-8 w-8', alive ? 'flame' : 'flame-off')} strokeWidth={2.2} />
          </span>
          <div>
            <div className="tabular text-4xl font-extrabold leading-none tracking-tight"><CountUp value={streak} /></div>
            <div className="mt-1 text-xs font-semibold uppercase tracking-wider text-faint">day streak</div>
          </div>
        </div>
        <p className="mt-4 text-[0.8125rem] leading-5 text-dim">{message}</p>
        <div className="mt-4 flex justify-between">
          {thisWeek.map((t) => {
            const date = iso(t);
            const done = byDate.has(date);
            const future = t > today;
            return (
              <div key={date} className="flex flex-col items-center gap-1.5">
                <span className={cn('grid h-6 w-6 place-items-center rounded-full text-2xs font-bold',
                  done ? 'pop grad text-accent-fg' : future ? 'border border-dashed border-strong text-faint' : 'bg-muted text-faint',
                  t === today && !done && 'ring-2 ring-accent/60')}>
                  {done ? <Check className="h-3.5 w-3.5" strokeWidth={3.5} /> : null}
                </span>
                <span className={cn('text-2xs', t === today ? 'font-bold text-accent-text' : 'text-faint')}>{WEEKDAYS[new Date(t).getUTCDay()][0]}</span>
              </div>
            );
          })}
        </div>
        {!board.active_today && (
          <Link to="/student/challenges" className="mt-4 block">
            <Button variant="accent" size="sm" icon={Zap} className={cn('w-full', alive && 'glow-pulse')}>{alive ? 'Keep the streak' : 'Solve a challenge'}</Button>
          </Link>
        )}
      </Tilt>

      {/* Calendar */}
      <div className="min-w-0">
        <div className="overflow-x-auto pb-2">
          <div className="inline-block" onMouseLeave={() => setHover(null)}>
            <div className="mb-1.5 flex pl-9">
              {monthLabels.map((m, i) => <span key={i} className="w-[19px] shrink-0 text-2xs font-medium text-faint">{m}</span>)}
            </div>
            <div className="flex">
              <div className="mr-2 flex w-7 flex-col justify-between py-[1px] text-2xs text-faint">
                {WEEKDAYS.map((d, i) => <span key={d} className="h-[15px] leading-[15px]">{i % 2 === 1 ? d : ''}</span>)}
              </div>
              <div className="flex gap-1 [perspective:600px]">
                {columns.map((col, w) => (
                  <div key={w} className="flex flex-col gap-1">
                    {col.map((t, r) => {
                      const date = iso(t);
                      if (t > today) return <span key={date} className="h-[15px] w-[15px]" />;
                      const day = byDate.get(date);
                      const exam = !!day?.exams.length;
                      return (
                        <button key={date} type="button" aria-label={describe(day, date, board.today)}
                          onMouseEnter={() => setHover(date)} onFocus={() => setHover(date)} onBlur={() => setHover(null)}
                          style={{ animationDelay: `${w * 22 + r * 14}ms` }}
                          className={cn('relative h-[15px] w-[15px] rounded-[4px]', t === today ? 'day-today' : 'day-tile', `day-l${level(day?.submissions ?? 0)}`,
                            exam && !day?.submissions && 'bg-info/25')}>
                          {exam && <span className="absolute inset-[3.5px] rotate-45 rounded-[1.5px] bg-info shadow-[0_0_6px_rgb(var(--info))]" />}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-h-5 text-[0.8125rem] font-medium" aria-live="polite">{describe(byDate.get(shown), shown, board.today)}</p>
          <div className="ml-auto flex items-center gap-1.5 text-2xs text-faint">
            Less{[0, 1, 2, 3, 4].map((l) => <span key={l} className={cn('h-3 w-3 rounded-[3px]', `day-l${l}`)} />)}More
            <span className="ml-3 inline-flex items-center gap-1.5"><span className="h-2 w-2 rotate-45 rounded-[1.5px] bg-info" />Examination</span>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            { icon: Trophy, label: 'Longest streak', value: plural(board.longest_streak, 'day') },
            { icon: CalendarDays, label: 'Active days', value: String(board.active_days) },
            { icon: ClipboardList, label: 'Busiest day', value: board.busiest ? `${plural(board.busiest.submissions, 'submission')}` : '-', hint: board.busiest ? pretty(board.busiest.date) : undefined },
          ].map((s) => (
            <div key={s.label} className="flex items-center gap-3 rounded-xl border border-ink bg-subtle/50 px-3.5 py-2.5">
              <s.icon className="h-4 w-4 shrink-0 text-accent-text" />
              <div className="min-w-0">
                <div className="text-2xs font-semibold uppercase tracking-wider text-faint">{s.label}</div>
                <div className="tabular truncate text-sm font-semibold">{s.value}{s.hint ? <span className="font-normal text-faint"> - {s.hint}</span> : null}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {MILESTONES.map((m) => {
            const won = board.longest_streak >= m.days;
            return (
              <span key={m.days} title={won ? `Earned: ${m.days} days in a row` : `Practise ${m.days} days in a row to earn this`}
                className={cn('inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                  won ? 'grad border-transparent text-accent-fg' : 'border-dashed border-strong text-faint')}>
                <Award className="h-3.5 w-3.5" />{m.label}<span className="tabular font-normal opacity-80">{m.days}d</span>
              </span>
            );
          })}
          {next && <span className="text-xs text-faint">Next badge: {next.days} days in a row</span>}
        </div>
      </div>
    </div>
  );
}
