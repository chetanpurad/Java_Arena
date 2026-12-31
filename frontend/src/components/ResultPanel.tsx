/**
 * Output of RUN / SUBMIT: verdict, compiler output, per-test-case results,
 * stdout / stderr, execution time and memory. Hidden test cases only ever show
 * their verdict - the API does not send their input or expected output.
 */
import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Cpu, EyeOff, Lock, Terminal, XCircle } from 'lucide-react';
import { cn, formatMemory, verdictTone } from '@/lib/utils';
import { Badge } from './ui';
import { RunPipeline } from './motion';

export interface CaseResult {
  index: number; verdict: string; is_hidden: boolean; time_ms: number; memory_kb: number;
  input?: string; expected?: string; stdout?: string; stderr?: string;
}

export interface ExecResult {
  status: string;
  mode?: 'custom' | 'samples';
  compile_output?: string;
  stdout?: string; stderr?: string; exit_code?: number | null;
  execution_time_ms?: number; memory_kb?: number;
  passed_count?: number; total_count?: number;
  cases?: CaseResult[];
  /** Ran on the student's own computer (see lib/java) */
  local?: boolean;
  /** Present on stored submissions */
  id?: number;
}

function Block({ label, text, tone }: { label: string; text?: string; tone?: 'danger' }) {
  return (
    <div>
      <div className="mb-1 text-2xs font-semibold uppercase tracking-wider text-faint">{label}</div>
      <pre className={cn('max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md border bg-subtle px-3 py-2 font-mono text-[0.8rem] leading-5',
        tone === 'danger' && 'border-danger/30 bg-danger-soft/50 text-danger')}>
        {text === undefined || text === '' ? <span className="text-faint">(empty)</span> : text}
      </pre>
    </div>
  );
}

function Metrics({ time, memory }: { time?: number; memory?: number }) {
  return (
    <span className="tabular flex items-center gap-3 text-xs text-dim">
      <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{time ? `${time} ms` : '-'}</span>
      <span className="flex items-center gap-1"><Cpu className="h-3.5 w-3.5" />{formatMemory(memory)}</span>
    </span>
  );
}

export function VerdictBadge({ status }: { status: string }) {
  return <Badge tone={verdictTone(status)} dot>{status}</Badge>;
}

export default function ResultPanel({ result, running, runningLabel = 'Running your code...', idleHint, submitted }: {
  result: ExecResult | null; running?: boolean; runningLabel?: string; idleHint?: string; submitted?: boolean;
}) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    // Jump to the first failing case, if any.
    const firstFail = result?.cases?.findIndex((c) => c.verdict !== 'Accepted') ?? -1;
    setActive(firstFail >= 0 ? firstFail : 0);
  }, [result]);

  if (running) {
    return <RunPipeline label={runningLabel} />;
  }
  if (!result) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-sm text-faint">
        <Terminal className="h-5 w-5" />
        {idleHint ?? 'Run your code to see the output here.'}
      </div>
    );
  }

  const compileFailed = result.status === 'Compilation Error';
  const header = (
    <div className="flex flex-wrap items-center gap-3">
      <span className={cn('inline-block text-base font-bold', result.status === 'Accepted' || result.status === 'Finished' ? 'pop' : 'shake', {
        'text-success': result.status === 'Accepted', 'text-danger': verdictTone(result.status) === 'danger',
        'text-warning': verdictTone(result.status) === 'warning',
      })}>{result.status === 'Finished' ? 'Program finished' : result.status}</span>
      {result.total_count !== undefined && !compileFailed && (
        <span className="tabular text-sm text-dim">{result.passed_count}/{result.total_count} test cases passed</span>
      )}
      {submitted && <Badge tone="neutral">Submission saved</Badge>}
      {result.local && <span className="text-xs text-faint">Ran on this computer</span>}
      <span className="ml-auto"><Metrics time={result.execution_time_ms} memory={result.memory_kb} /></span>
    </div>
  );

  if (compileFailed || result.status === 'Internal Error') {
    return <div className="space-y-3 p-4">{header}<Block label={compileFailed ? 'Compiler output' : 'Details'} text={result.compile_output} tone="danger" /></div>;
  }

  // Custom-input run: raw output, no comparison.
  if (!result.cases) {
    return (
      <div className="space-y-3 p-4">
        {header}
        <Block label="Output (stdout)" text={result.stdout} />
        {result.stderr ? <Block label="Errors (stderr)" text={result.stderr} tone="danger" /> : null}
        {result.exit_code !== undefined && result.exit_code !== null && result.exit_code !== 0 && (
          <p className="text-xs text-dim">Process exited with code {result.exit_code}.</p>
        )}
      </div>
    );
  }

  const current = result.cases[active];
  return (
    <div className="space-y-3 p-4">
      {header}
      <div className="stagger flex flex-wrap gap-1.5">
        {result.cases.map((c, i) => {
          const ok = c.verdict === 'Accepted';
          return (
            <button key={c.index} type="button" onClick={() => setActive(i)} title={c.verdict}
              className={cn('flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors',
                i === active ? 'border-strong bg-subtle text-fg' : 'border-transparent text-dim hover:bg-subtle')}>
              {ok ? <CheckCircle2 className="pop h-3.5 w-3.5 text-success" style={{ animationDelay: `${200 + i * 70}ms` }} /> : <XCircle className="pop h-3.5 w-3.5 text-danger" style={{ animationDelay: `${200 + i * 70}ms` }} />}
              {c.is_hidden ? <><Lock className="h-3 w-3" />Hidden {c.index}</> : `Case ${c.index}`}
            </button>
          );
        })}
      </div>
      {current && (
        <div className="space-y-3 animate-fade-in">
          <div className="flex items-center gap-3"><VerdictBadge status={current.verdict} /><Metrics time={current.time_ms} memory={current.memory_kb} /></div>
          {current.is_hidden && current.input === undefined ? (
            <div className="flex items-center gap-2 rounded-md border border-dashed px-3 py-3 text-[0.8125rem] text-dim">
              <EyeOff className="h-4 w-4 shrink-0" />This is a hidden test case. Its input and expected output are not shown.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              <Block label="Input" text={current.input} />
              <Block label="Expected output" text={current.expected} />
              <div className="md:col-span-2"><Block label="Your output" text={current.stdout} tone={current.verdict === 'Wrong Answer' ? 'danger' : undefined} /></div>
              {current.stderr ? <div className="md:col-span-2"><Block label="Errors (stderr)" text={current.stderr} tone="danger" /></div> : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
