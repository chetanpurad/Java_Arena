/**
 * Compiles the Java classes that "Run Code" in the browser needs (frontend/src/lib/java/runtime/*.java) into
 * runtime/classes.json. Run it after changing one of them:   node scripts/build_browser_java.mjs   (needs javac 17+)
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const dir = join(root, 'frontend/src/lib/java/runtime');
mkdirSync(join(root, '.tmp'), { recursive: true });
const out = mkdtempSync(join(root, '.tmp', 'browser-java-'));
// Arena0 and Arena1 are compiled in the browser together with the student's program.
const sources = readdirSync(dir).filter((f) => f.endsWith('.java') && !f.startsWith('Arena')).map((f) => join(dir, f));
execFileSync(process.env.JAVAC || 'javac', ['-J-Xmx160m', '--release', '17', '-XDstringConcat=inline', '-d', out, ...sources], { stdio: 'inherit' });
const built = join(out, 'arena/utl');
const classes = Object.fromEntries(readdirSync(built).sort().map((f) => [`arena/utl/${f}`, readFileSync(join(built, f)).toString('base64')]));
writeFileSync(join(dir, 'classes.json'), `${JSON.stringify(classes, null, 1)}\n`);
rmSync(out, { recursive: true, force: true });
console.log(`${Object.keys(classes).length} classes written`);
