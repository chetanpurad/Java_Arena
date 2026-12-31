/**
 * Everything that looks at the student's source text:
 *  - adapt():  points System.in / out and Scanner at our own classes (the browser compiler has no Scanner);
 *  - examine(): can this program run in the browser, and is there anything in it that the browser may do differently?
 */

/** Strings, characters and comments are matched first, so words inside them are never touched. */
const LITERALS = /"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//;
const outside = (code: string, pattern: RegExp, change: (...groups: string[]) => string) =>
  code.replace(new RegExp(`${LITERALS.source}|(?:${pattern.source})`, 'g'), (match, ...rest) =>
    (/^["'/]/.test(match) ? match : change(match, ...(rest as string[]))));
const blank = (code: string) => outside(code, /(?!)/, (m) => m).replace(new RegExp(LITERALS.source, 'g'), (m) => m.replace(/[^\n]/g, ' '));

/** The new names are as long as the old ones, so error messages keep the right column. */
export function adapt(code: string) {
  let importsAdded = false;
  return outside(code, /\bjava\.util\.(Scanner|InputMismatchException)\b|\bSystem(\s*\.\s*(?:in|out|err)\b)|\bString(\s*\.\s*format\b)|\bimport\s+java\.util\.\*\s*;/,
    (match, util, stream, format) => {
      if (util) return `arena.utl.${util}`;
      if (stream) return `Arena0${stream}`;
      if (format) return `Arena1${format}`;
      if (importsAdded) return match;
      importsAdded = true;
      return `${match} import arena.utl.Scanner; import arena.utl.InputMismatchException;`;
    });
}

/** Undoes adapt() in messages shown to the student. */
export const plain = (message: string) => message.replaceAll('arena.utl.', 'java.util.').replaceAll('Arena0', 'System').replaceAll('Arena1', 'String');

/** Not available in the browser: these programs always run on the server. */
const SERVER_ONLY = /\bjava\.(?:io\.File|nio|net|sql|lang\.reflect|util\.(?:logging|concurrent\.(?:locks|\*|Ex|Fut|Call|Compl|Count|Cycl|Sem|Block|Linked)))|\b(?:File(?:Reader|Writer|InputStream|OutputStream)?|ExecutorService|Executors|CompletableFuture|CountDownLatch|ReentrantLock|ProcessBuilder|Runtime|useDelimiter|setIn|setOut|setErr|Arena[01])\b|\bimport\s+static\s+java\.lang\.System\b|^\s*package\s/m;
/** Available, but the browser may print something else than Java on the server does (set order, messages, seeded numbers...). */
const MAY_DIFFER = /\b(?:HashMap|HashSet|Hashtable|hashCode|IdentityHashMap|groupingBy|partitioningBy|toSet|toMap|Set\s*\.\s*of|Map\s*\.\s*of|Random|isAlive|getState|getStackTrace|printStackTrace|formatted|Formatter|Locale|DecimalFormat|NumberFormat|java\.time|java\.text|parallel|parallelStream|getClass|ClassCastException|StackOverflowError|OutOfMemoryError|MIN_VALUE|totalMemory|freeMemory|sleep|wait|yield|setPriority|setDaemon|interrupt)\b|\bcatch\s*\(/;

export interface Examined { mainClass: string; mayDiffer: boolean; writesErrors: boolean }

/** null = run this on the server. */
export function examine(code: string): Examined | null {
  const text = blank(code);
  if (SERVER_ONLY.test(text)) return null;
  if (/\b(?:class|interface|enum|record)\s+(?:Scanner|InputMismatchException|System|String|MainClass0)\b/.test(text)) return null;
  const mains = [...text.matchAll(/\bpublic\s+static\s+(?:final\s+)?void\s+main\s*\(\s*(?:final\s+)?String\b/g)];
  if (mains.length !== 1) return null;
  // The class that holds main: it must be a top-level one, and the public one if any class is public.
  const enclosing: (string | null)[] = [];
  let pending: string | null = null;
  for (const m of text.slice(0, mains[0].index).matchAll(/\b(?:class|interface|enum|record)\s+([A-Za-z_]\w*)|[{}]/g)) {
    if (m[1]) pending = m[1];
    else if (m[0] === '{') { enclosing.push(pending); pending = null; } else enclosing.pop();
  }
  const mainClass = enclosing[0];
  if (enclosing.length !== 1 || !mainClass) return null;
  const publicClass = /\bpublic\s+(?:final\s+|abstract\s+)*(?:class|interface|enum|record)\s+([A-Za-z_]\w*)/.exec(text)?.[1];
  if (publicClass && publicClass !== mainClass) return null;
  return { mainClass, mayDiffer: MAY_DIFFER.test(text), writesErrors: /\bSystem\s*\.\s*err\b/.test(text) };
}
