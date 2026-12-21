/** Problem statement panel shared by the coding workspace and the examination screen. */
import { useEffect, useState } from 'react';
import { Bug, Clock, Cpu, Lightbulb, Lock } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { Prose } from '@/components/RichText';
import { difficultyTone } from '@/lib/utils';

export interface ProblemDetail {
  id: number; title: string; difficulty: string;
  topic: { id: number; title: string } | null; problem_type: 'program' | 'function';
  status?: 'solved' | 'attempted' | 'unsolved';
  /** 'debug' = the program is already written (the starter code) but has bugs to find and fix. */
  kind?: 'code' | 'debug'; bug_count?: number; hints?: string[];
  description: string; input_format: string; output_format: string; constraints: string;
  sample_input: string; sample_output: string; sample_explanation: string;
  time_limit_seconds: number; memory_limit_mb: number; starter_code: string;
  public_test_cases: { input: string; expected: string }[]; hidden_test_case_count: number;
}

export function IOBlock({ label, text }: { label: string; text: string }) {
  return (
    <div className="overflow-hidden rounded-md border">
      <div className="border-b bg-subtle px-3 py-1.5 text-2xs font-semibold uppercase tracking-wider text-faint">{label}</div>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[0.8rem] leading-5">{text || <span className="text-faint">(no input)</span>}</pre>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section><h3 className="mb-2 text-sm font-semibold">{title}</h3>{children}</section>;
}

/** All cases a student may see: the sample plus any public test cases. */
export function visibleCases(p: ProblemDetail) {
  const cases = p.sample_output.trim() ? [{ input: p.sample_input, expected: p.sample_output }] : [];
  return [...cases, ...p.public_test_cases];
}

/** "Debug the code": says what kind of challenge this is and how to go about it. */
function BugHuntBanner({ problem }: { problem: ProblemDetail }) {
  const n = problem.bug_count ?? 0;
  return (
    <div className="flex gap-3 rounded-lg border border-warning/40 bg-warning-soft/60 px-4 py-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-warning text-[#2a1400]"><Bug className="h-5 w-5" aria-hidden /></span>
      <div className="min-w-0 text-sm leading-6">
        <div className="font-semibold text-fg">Bug hunt{n > 0 ? `: ${n} ${n === 1 ? 'bug is' : 'bugs are'} hiding in this program` : ''}</div>
        <p className="text-dim">The program in the editor is already written, but it does not work. Read it, run it, find what is wrong and fix it. Change as little as you can: do not write it again from scratch.</p>
      </div>
    </div>
  );
}

/** Clues the student may uncover one at a time when stuck (practice only; examinations have none). */
function Clues({ problem }: { problem: ProblemDetail }) {
  const hints = problem.hints ?? [];
  const key = `javaarena:clues:${problem.id}`;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    try { setShown(Math.min(hints.length, Number(sessionStorage.getItem(key)) || 0)); } catch { setShown(0); }
  }, [key, hints.length]);
  if (!hints.length) return null;
  const reveal = () => {
    const next = Math.min(hints.length, shown + 1);
    setShown(next);
    try { sessionStorage.setItem(key, String(next)); } catch { /* ignore */ }
  };
  return (
    <section className="rounded-lg border px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Lightbulb className="h-4 w-4 text-warning" aria-hidden />Stuck? Clues</h3>
        <span className="tabular text-xs text-faint">{shown} of {hints.length} opened</span>
      </div>
      {shown === 0 && <p className="mt-1 text-xs text-dim">Try on your own first. A clue points you in the right direction without giving the answer.</p>}
      <ol className="mt-2 space-y-2">
        {hints.slice(0, shown).map((h, i) => (
          <li key={i} className="animate-fade-in rounded-md bg-subtle px-3 py-2 text-sm leading-6"><span className="font-medium">Clue {i + 1}: </span>{h}</li>
        ))}
      </ol>
      {shown < hints.length && <Button size="sm" className="mt-3" icon={Lightbulb} onClick={reveal}>Show clue {shown + 1}</Button>}
    </section>
  );
}

export default function ProblemDescription({ problem, showHeader = true }: { problem: ProblemDetail; showHeader?: boolean }) {
  return (
    <div className="space-y-6">
      {showHeader && (
        <header>
          <h1 className="text-lg font-semibold">{problem.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={difficultyTone(problem.difficulty)}>{problem.difficulty}</Badge>
            {problem.topic && <Badge>{problem.topic.title}</Badge>}
            {problem.problem_type === 'function' && <Badge tone="info">Complete the method</Badge>}
            {problem.kind === 'debug' && <Badge tone="warning"><Bug className="h-3 w-3" />Debug the code</Badge>}
            {problem.status === 'solved' && <Badge tone="success" dot>Solved</Badge>}
          </div>
        </header>
      )}
      {problem.kind === 'debug' && <BugHuntBanner problem={problem} />}
      <Prose text={problem.description} />
      {problem.kind === 'debug' && <Clues problem={problem} />}
      {problem.input_format && <Section title="Input format"><Prose text={problem.input_format} /></Section>}
      {problem.output_format && <Section title="Output format"><Prose text={problem.output_format} /></Section>}
      {problem.constraints && (
        <Section title="Constraints">
          <pre className="whitespace-pre-wrap rounded-md border bg-subtle px-3 py-2 font-mono text-[0.8rem] leading-6">{problem.constraints}</pre>
        </Section>
      )}
      {problem.sample_output.trim() && (
        <Section title="Sample">
          <div className="grid gap-3 sm:grid-cols-2">
            <IOBlock label="Sample input" text={problem.sample_input} />
            <IOBlock label="Sample output" text={problem.sample_output} />
          </div>
          {problem.sample_explanation && <div className="mt-3 rounded-md border-l-[3px] border-accent bg-accent-soft/60 px-3 py-2"><Prose text={problem.sample_explanation} /></div>}
        </Section>
      )}
      {problem.public_test_cases.map((c, i) => (
        <Section key={i} title={`Example ${i + 1}`}>
          <div className="grid gap-3 sm:grid-cols-2"><IOBlock label="Input" text={c.input} /><IOBlock label="Expected output" text={c.expected} /></div>
        </Section>
      ))}
      <div className="flex flex-wrap gap-x-5 gap-y-2 border-t pt-4 text-xs text-dim">
        <span className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" />Time limit: {problem.time_limit_seconds}s per test</span>
        <span className="flex items-center gap-1.5"><Cpu className="h-3.5 w-3.5" />Memory limit: {problem.memory_limit_mb} MB</span>
        {problem.hidden_test_case_count > 0 && (
          <span className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" />{problem.hidden_test_case_count} hidden test case{problem.hidden_test_case_count > 1 ? 's' : ''} run on submit</span>
        )}
      </div>
    </div>
  );
}
