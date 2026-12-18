/** Small text helpers: problem statements with `inline code`, and read-only highlighted Java. */
import { useMemo } from 'react';
import hljs from 'highlight.js/lib/core';
import java from 'highlight.js/lib/languages/java';
import { cn } from '@/lib/utils';

hljs.registerLanguage('java', java);

const FENCE = '```';

/**
 * Plain text with paragraphs, `inline code`, **bold** and fenced blocks of exact output
 * (three backticks on a line before and after) - used for problem statements.
 */
export function Prose({ text, className }: { text?: string; className?: string }) {
  if (!text?.trim()) return null;
  return (
    <div className={cn('space-y-3 text-[0.9rem] leading-7 text-fg', className)}>
      {text.trim().split(/\n{2,}/).map((para, i) => {
        if (para.startsWith(FENCE) && para.endsWith(FENCE) && para.length > 6) {
          const body = para.slice(3, -3).replace(/^[^\n]*\n/, '').replace(/\n$/, '');
          return <pre key={i} className="overflow-auto rounded-md border bg-subtle px-3 py-2 font-mono text-[0.8rem] leading-6">{body}</pre>;
        }
        return (
          <p key={i} className="whitespace-pre-wrap">
            {para.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map((part, j) => {
              if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
                return <code key={j} className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[0.85em]">{part.slice(1, -1)}</code>;
              }
              if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <strong key={j} className="font-semibold">{part.slice(2, -2)}</strong>;
              return <span key={j}>{part}</span>;
            })}
          </p>
        );
      })}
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
