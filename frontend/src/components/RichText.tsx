/**
 * Rich text for lessons.
 *   <RichEditor>  - faculty authoring (TipTap) with Java code blocks, output blocks, images and links.
 *   <RichContent> - safe renderer with syntax highlighting, used for preview and by students.
 * HTML is sanitised on the server (bleach) when saved and again here (DOMPurify) before rendering.
 */
import { useEffect, useMemo, useRef } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import CodeBlock from '@tiptap/extension-code-block';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import java from 'highlight.js/lib/languages/java';
import {
  Bold, Code, Code2, Heading2, Heading3, ImagePlus, Italic, Link as LinkIcon, List, ListOrdered, Quote, Redo2,
  SquareTerminal, Strikethrough, Undo2, Minus, type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';

hljs.registerLanguage('java', java);

/** Code block that can also be an "expected output" block (<pre data-output>). */
const JavaCodeBlock = CodeBlock.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      output: {
        default: false,
        parseHTML: (el) => el.hasAttribute('data-output'),
        renderHTML: (attrs) => (attrs.output ? { 'data-output': 'true' } : {}),
      },
    };
  },
});

function ToolButton({ icon: Icon, label, active, onClick, disabled }: { icon: LucideIcon; label: string; active?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={cn('grid h-8 w-8 place-items-center rounded-md transition-colors disabled:opacity-40', active ? 'bg-fg text-bg' : 'text-dim hover:bg-subtle hover:text-fg')}>
      <Icon className="h-4 w-4" />
    </button>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const sep = <span className="mx-1 h-5 w-px bg-border" />;

  const addLink = () => {
    const previous = editor.getAttributes('link').href as string | undefined;
    const url = window.prompt('Link URL (leave empty to remove)', previous ?? 'https://');
    if (url === null) return;
    if (!url.trim()) editor.chain().focus().unsetLink().run();
    else if (/^https?:\/\//i.test(url.trim())) editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
    else toast.error('Links must start with http:// or https://');
  };

  const upload = async (file?: File) => {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    try {
      const { url } = await api.post<{ url: string }>('/api/learning/faculty/uploads/', form);
      editor.chain().focus().setImage({ src: url, alt: file.name }).run();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-0.5 rounded-t-lg border-b bg-surface/95 px-2 py-1.5 backdrop-blur">
      <ToolButton icon={Heading2} label="Heading" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} />
      <ToolButton icon={Heading3} label="Sub-heading" active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} />
      {sep}
      <ToolButton icon={Bold} label="Bold" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()} />
      <ToolButton icon={Italic} label="Italic" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()} />
      <ToolButton icon={Strikethrough} label="Strikethrough" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()} />
      <ToolButton icon={Code} label="Inline code" active={editor.isActive('code')} onClick={() => editor.chain().focus().toggleCode().run()} />
      {sep}
      <ToolButton icon={List} label="Bullet list" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()} />
      <ToolButton icon={ListOrdered} label="Numbered list (steps)" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()} />
      <ToolButton icon={Quote} label="Definition / callout" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()} />
      <ToolButton icon={Minus} label="Divider" onClick={() => editor.chain().focus().setHorizontalRule().run()} />
      {sep}
      <ToolButton icon={Code2} label="Java code block" active={editor.isActive('codeBlock', { output: false })}
        onClick={() => editor.chain().focus().toggleCodeBlock({ language: 'java' }).updateAttributes('codeBlock', { output: false }).run()} />
      <ToolButton icon={SquareTerminal} label="Expected output block" active={editor.isActive('codeBlock', { output: true })}
        onClick={() => {
          if (editor.isActive('codeBlock', { output: true })) editor.chain().focus().toggleCodeBlock().run();
          else if (editor.isActive('codeBlock')) editor.chain().focus().updateAttributes('codeBlock', { output: true, language: null }).run();
          else editor.chain().focus().setCodeBlock().updateAttributes('codeBlock', { output: true, language: null }).run();
        }} />
      {sep}
      <ToolButton icon={LinkIcon} label="Link" active={editor.isActive('link')} onClick={addLink} />
      <ToolButton icon={ImagePlus} label="Insert image or diagram" onClick={() => fileRef.current?.click()} />
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden"
        onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      <span className="ml-auto flex">
        <ToolButton icon={Undo2} label="Undo" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()} />
        <ToolButton icon={Redo2} label="Redo" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()} />
      </span>
    </div>
  );
}

export function RichEditor({ value, onChange, placeholder = 'Explain the concept. Add definitions, syntax, code examples and their output...' }: {
  value: string; onChange: (html: string) => void; placeholder?: string;
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ codeBlock: false, heading: { levels: [2, 3] } }),
      JavaCodeBlock.configure({ defaultLanguage: null }),
      Image.configure({ inline: false }),
      Link.configure({ openOnClick: false, autolink: true, protocols: ['http', 'https'] }),
      Placeholder.configure({ placeholder }),
    ],
    content: value,
    editorProps: { attributes: { class: 'rich', spellcheck: 'true' } },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? '' : e.getHTML()),
  });

  // Load content that arrives after mount (e.g. lesson fetched from the API).
  useEffect(() => {
    if (editor && value !== editor.getHTML() && !editor.isFocused) editor.commands.setContent(value || '', false);
  }, [value, editor]);

  if (!editor) return <div className="skeleton h-80 w-full rounded-lg" />;
  return (
    <div className="rounded-lg border border-strong bg-surface shadow-card focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}

export function RichContent({ html, className }: { html: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const clean = useMemo(() => DOMPurify.sanitize(html || '', {
    ALLOWED_TAGS: ['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li',
      'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'span', 'mark'],
    ALLOWED_ATTR: ['href', 'title', 'target', 'rel', 'src', 'alt', 'width', 'height', 'class', 'data-output', 'colspan', 'rowspan'],
  }), [html]);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.querySelectorAll<HTMLElement>('pre:not([data-output]) code').forEach((el) => {
      el.innerHTML = hljs.highlight(el.textContent || '', { language: 'java', ignoreIllegals: true }).value;
    });
    root.querySelectorAll('a').forEach((a) => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); });
  }, [clean]);

  return <div ref={ref} className={cn('rich', className)} dangerouslySetInnerHTML={{ __html: clean }} />;
}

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
