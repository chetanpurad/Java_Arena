import { Lock } from 'lucide-react';
import { num } from '@/lib/utils';
import { Badge } from '@/components/ui';

/** What a student may know about one of their closed attempts. `score` and `passed` are null
 *  (and `released` false) until faculty release the results of that examination. */
export interface ResultCore {
  released?: boolean; score: string | null; total_marks: string; passed: boolean | null; malpractice?: boolean; evaluated: boolean;
}

export const withheld = (r: ResultCore) => r.released === false && !r.malpractice;

/** Pass / Fail badge, or "Results awaited" while faculty are still holding the results. */
export function ResultBadge({ r, passLabel = 'Pass', failLabel = 'Fail' }: { r: ResultCore; passLabel?: string; failLabel?: string }) {
  if (r.malpractice) return <Badge tone="danger" dot>Malpractice</Badge>;
  if (withheld(r)) return <Badge tone="info"><Lock className="h-3 w-3" />Results awaited</Badge>;
  if (!r.evaluated) return <Badge tone="warning" dot>Evaluating</Badge>;
  return <Badge tone={r.passed ? 'success' : 'danger'}>{r.passed ? passLabel : failLabel}</Badge>;
}

/** "7 / 10", or a dash for the marks while results are withheld. */
export function ScoreText({ r, className }: { r: ResultCore; className?: string }) {
  return (
    <span className={className}>
      <span className="font-semibold">{r.score === null ? (r.malpractice ? '0' : '-') : num(r.score)}</span>
      <span className="font-normal text-faint"> / {num(r.total_marks)}</span>
    </span>
  );
}
