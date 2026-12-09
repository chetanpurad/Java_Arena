/** Problem statement panel shared by the coding workspace and the examination screen. */
import { useState } from 'react';
import { Check, Clock, Copy, Cpu, Lock } from 'lucide-react';
import { Badge } from '@/components/ui';
import { Prose } from '@/components/RichText';
import { difficultyTone } from '@/lib/utils';

export interface ProblemDetail {
  id: number; title: string; difficulty: string; marks: number | string;
  topic: { id: number; title: string } | null; problem_type: 'program' | 'function';
  status?: 'solved' | 'attempted' | 'unsolved';
  description: string; input_format: string; output_format: string; constraints: string;
  sample_input: string; sample_output: string; sample_explanation: string;
  time_limit_seconds: number; memory_limit_mb: number; starter_code: string;
  public_test_cases: { input: string; expected: string }[]; hidden_test_case_count: number;
}

export function IOBlock({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch { /* clipboard unavailable */ }
  };
  return (
    <div className="overflow-hidden rounded-md border">
      <div className="flex items-center justify-between border-b bg-subtle px-3 py-1">
        <span className="text-2xs font-semibold uppercase tracking-wider text-faint">{label}</span>
        <button type="button" onClick={copy} aria-label={`Copy ${label}`} className="grid h-6 w-6 place-items-center rounded text-faint hover:text-fg">
          {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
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

export default function ProblemDescription({ problem, showHeader = true }: { problem: ProblemDetail; showHeader?: boolean }) {
  return (
    <div className="space-y-6">
      {showHeader && (
        <header>
          <h1 className="text-lg font-semibold">{problem.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={difficultyTone(problem.difficulty)}>{problem.difficulty}</Badge>
            <Badge>{Number(problem.marks)} marks</Badge>
            {problem.topic && <Badge>{problem.topic.title}</Badge>}
            {problem.problem_type === 'function' && <Badge tone="info">Complete the method</Badge>}
            {problem.status === 'solved' && <Badge tone="success" dot>Solved</Badge>}
          </div>
        </header>
      )}
      <Prose text={problem.description} />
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
          {problem.sample_explanation && <div className="mt-3 rounded-md border-l-2 border-accent bg-accent-soft/40 px-3 py-2"><Prose text={problem.sample_explanation} /></div>}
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
