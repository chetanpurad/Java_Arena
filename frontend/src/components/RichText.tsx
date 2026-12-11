/** Small text helpers: problem statements with `inline code`, and read-only highlighted Java. */
import { useMemo } from 'react';
import hljs from 'highlight.js/lib/core';
import java from 'highlight.js/lib/languages/java';
import { cn } from '@/lib/utils';

hljs.registerLanguage('java', java);

/** Plain text with `inline code` and paragraphs - used for problem statements. */
export function Prose({ text, className }: { text?: string; className?: string }) {
  if (!text?.trim()) return null;
  return (
    <div className={cn('space-y-3 text-[0.9rem] leading-7 text-fg', className)}>
      {text.trim().split(/\n{2,}/).map((para, i) => (
        <p key={i} className="whitespace-pre-wrap">
          {para.split(/(`[^`\n]+`)/g).map((part, j) => part.startsWith('`') && part.endsWith('`') && part.length > 2
            ? <code key={j} className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[0.85em]">{part.slice(1, -1)}</code>
            : <span key={j}>{part}</span>)}
        </p>
      ))}
    </div>
  );
}

/** Highlighted read-only Java snippet (MCQ code, submission source). */
export function CodeBlockView({ code, className }: { code: string; className?: string }) {
  const html = useMemo(() => hljs.highlight(code || '', { language: 'java', ignoreIllegals: true }).value, [code]);
  return (
    <pre className={cn('overflow-auto rounded-lg border border-zinc-800 bg-editor px-4 py-3 font-mono text-[0.8rem] leading-6 text-zinc-100', className)}>
      <code dangerouslySetInnerHTML={{ __html: html }} />
    </pre>
  );
}
