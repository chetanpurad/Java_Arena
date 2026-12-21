/**
 * Java code editor (Monaco). Monaco is bundled locally with only the Java
 * grammar - nothing is fetched from a CDN, so it also works on restricted
 * lab networks. Import this component lazily; it is a large chunk.
 */
import { forwardRef, useImperativeHandle, useRef } from 'react';
import Editor, { loader, type OnMount } from '@monaco-editor/react';
import * as monaco from 'monaco-editor/esm/vs/editor/editor.api';
import 'monaco-editor/esm/vs/editor/edcore.main';
import 'monaco-editor/esm/vs/basic-languages/java/java.contribution';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import { Spinner } from './ui';
import { cn } from '@/lib/utils';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };
loader.config({ monaco });

/** Lightweight Java re-indenter used for "Format code" (brace-depth based). */
export function formatJava(source: string, tabSize = 4): string {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let depth = 0;
  let inBlockComment = false;
  let blank = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (++blank <= 1 && out.length) out.push('');
      continue;
    }
    blank = 0;
    let code = line;
    const startedInComment = inBlockComment;
    if (inBlockComment) {
      const end = code.indexOf('*/');
      if (end === -1) code = '';
      else { code = code.slice(end + 2); inBlockComment = false; }
    }
    // Remove string / char literals and comments so their braces are not counted.
    code = code.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""').replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
    const open = code.indexOf('/*');
    if (open !== -1) { code = code.slice(0, open); inBlockComment = true; }
    const leadingClosers = (code.trim().match(/^}+/)?.[0].length) ?? 0;
    let level = Math.max(0, depth - leadingClosers);
    if (/^(case\b.*|default\s*):/.test(code.trim()) && level > 0) level -= 0; // case labels sit at switch-body level
    const pad = ' '.repeat(level * tabSize) + (startedInComment && line.startsWith('*') ? ' ' : '');
    out.push(pad + line);
    const opens = (code.match(/{/g) || []).length;
    const closes = (code.match(/}/g) || []).length;
    depth = Math.max(0, depth + opens - closes);
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out.join('\n') + '\n';
}

let registered = false;
function setup() {
  if (registered) return;
  registered = true;
  monaco.editor.defineTheme('javaarena-dark', {
    base: 'vs-dark', inherit: true,
    rules: [
      { token: 'keyword', foreground: 'f2ca60' }, { token: 'string', foreground: 'a5d6a7' },
      { token: 'number', foreground: 'f6c177' }, { token: 'comment', foreground: '6e6e7a', fontStyle: 'italic' },
      { token: 'type', foreground: '82b1ff' }, { token: 'annotation', foreground: 'c792ea' },
    ],
    colors: {
      'editor.background': '#0b0b0a', 'editor.foreground': '#f1eee4', 'editorLineNumber.foreground': '#5a564a',
      'editorLineNumber.activeForeground': '#b2ac9c', 'editor.lineHighlightBackground': '#161512',
      'editor.selectionBackground': '#e8b83a40', 'editorCursor.foreground': '#e8b83a', 'editorIndentGuide.background1': '#22201b',
      'editorGutter.background': '#0b0b0a', 'scrollbarSlider.background': '#3f3f4680',
    },
  });
  monaco.editor.defineTheme('javaarena-light', {
    base: 'vs', inherit: true, rules: [{ token: 'keyword', foreground: '683eec', fontStyle: 'bold' }, { token: 'comment', foreground: '8a8a94', fontStyle: 'italic' }],
    colors: { 'editor.background': '#ffffff', 'editor.lineHighlightBackground': '#f4f2fe', 'editorCursor.foreground': '#7c5cfc', 'editor.selectionBackground': '#c4b5fd80' },
  });
  monaco.languages.registerDocumentFormattingEditProvider('java', {
    provideDocumentFormattingEdits(model, options) {
      return [{ range: model.getFullModelRange(), text: formatJava(model.getValue(), options.tabSize) }];
    },
  });
}

export interface CodeEditorHandle { format: () => void; focus: () => void }

interface Props {
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  /** Ctrl/Cmd + Enter */
  onRun?: () => void;
  /** Block copy, cut, paste and drag-drop in the editor (used across the student portal). */
  blockPaste?: boolean;
  onBlockedPaste?: () => void;
  light?: boolean;
  fontSize?: number;
  className?: string;
  ariaLabel?: string;
}

const CodeEditor = forwardRef<CodeEditorHandle, Props>(function CodeEditor(
  { value, onChange, readOnly, onRun, blockPaste, onBlockedPaste, light, fontSize = 14, className, ariaLabel = 'Java code editor' }, ref) {
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const runRef = useRef(onRun);
  runRef.current = onRun;
  const onBlockedPasteRef = useRef(onBlockedPaste);
  onBlockedPasteRef.current = onBlockedPaste;

  useImperativeHandle(ref, () => ({
    format: () => { editorRef.current?.getAction('editor.action.formatDocument')?.run(); },
    focus: () => editorRef.current?.focus(),
  }));

  const onMount: OnMount = (editor) => {
    editorRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => runRef.current?.());
    // No code completion: students type everything themselves. Also swallow Ctrl+Space.
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Space, () => undefined);
    if (blockPaste) {
      // Monaco has its own clipboard commands; neutralise them as well as the browser events.
      for (const key of [monaco.KeyCode.KeyC, monaco.KeyCode.KeyV, monaco.KeyCode.KeyX]) {
        editor.addCommand(monaco.KeyMod.CtrlCmd | key, () => onBlockedPasteRef.current?.());
      }
      editor.addCommand(monaco.KeyMod.Shift | monaco.KeyCode.Insert, () => onBlockedPasteRef.current?.());
    }
  };

  const block = (e: React.ClipboardEvent | React.DragEvent) => {
    if (!blockPaste) return;
    e.preventDefault();
    e.stopPropagation();
    onBlockedPaste?.();
  };

  return (
    <div className={cn('h-full min-h-0 w-full overflow-hidden bg-editor', className)} onPasteCapture={block} onCopyCapture={block} onCutCapture={block} onDropCapture={block}>
      <Editor
        language="java"
        theme={light ? 'javaarena-light' : 'javaarena-dark'}
        value={value}
        onChange={(v) => onChange?.(v ?? '')}
        beforeMount={setup}
        onMount={onMount}
        loading={<Spinner className="h-5 w-5" />}
        options={{
          readOnly, fontSize, fontFamily: '"JetBrains Mono", ui-monospace, Menlo, Consolas, monospace', fontLigatures: true,
          lineNumbers: 'on', minimap: { enabled: false }, scrollBeyondLastLine: false, automaticLayout: true,
          tabSize: 4, insertSpaces: true, autoIndent: 'full', formatOnPaste: false, bracketPairColorization: { enabled: true },
          autoClosingBrackets: 'always', autoClosingQuotes: 'always', smoothScrolling: true, renderLineHighlight: 'line',
          padding: { top: 14, bottom: 14 }, scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
          contextmenu: !blockPaste, ariaLabel, wordWrap: 'off', guides: { indentation: true },
          // Suggestions / auto-complete are switched off on purpose.
          quickSuggestions: false, suggestOnTriggerCharacters: false, wordBasedSuggestions: 'off', snippetSuggestions: 'none',
          parameterHints: { enabled: false }, tabCompletion: 'off', acceptSuggestionOnEnter: 'off', inlineSuggest: { enabled: false },
          suggest: { showWords: false, showSnippets: false, showKeywords: false }, hover: { enabled: false }, lightbulb: { enabled: 'off' as never },
          dragAndDrop: !blockPaste, links: false,
        }}
      />
    </div>
  );
});

export default CodeEditor;
