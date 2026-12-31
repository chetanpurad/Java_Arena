package arena.utl;

import java.io.PrintStream;
import java.util.Locale;

/** System.out / System.err with our Formatter behind printf and format. */
public class Out extends PrintStream {
    public Out(PrintStream target) { super(target, true); }
    public PrintStream printf(String f, Object... a) { return format(f, a); }
    public PrintStream printf(Locale l, String f, Object... a) { return format(f, a); }
    public PrintStream format(String f, Object... a) { print(new Formatter().format(f, a).toString()); return this; }
    public PrintStream format(Locale l, String f, Object... a) { return format(f, a); }
}
