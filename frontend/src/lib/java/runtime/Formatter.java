package arena.utl;

import java.util.IllegalFormatConversionException;
import java.util.Locale;
import java.util.UnknownFormatConversionException;

import java.io.Closeable;
import java.io.Flushable;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.math.RoundingMode;

/** printf / String.format with the same rounding as desktop Java (half up on the printed decimal digits). */
public final class Formatter implements Closeable, Flushable {
    private final Appendable out;
    private IOException problem;

    public Formatter() { this(new StringBuilder()); }
    public Formatter(Appendable a) { out = a == null ? new StringBuilder() : a; }
    public Formatter(Locale l) { this(new StringBuilder()); }
    public Formatter(Appendable a, Locale l) { this(a); }
    public Formatter(java.io.PrintStream p) { this((Appendable) p); }

    public Locale locale() { return Locale.getDefault(); }
    public Appendable out() { return out; }
    public IOException ioException() { return problem; }
    public String toString() { return out.toString(); }
    public void flush() { }
    public void close() { }
    public Formatter format(Locale l, String f, Object... args) { return format(f, args); }

    public Formatter format(String f, Object... args) {
        try { run(f, args == null ? new Object[] { null } : args); } catch (IOException e) { problem = e; }
        return this;
    }

    private void run(String f, Object[] args) throws IOException {
        int next = 0, last = -1, n = f.length();
        for (int i = 0; i < n;) {
            char c = f.charAt(i++);
            if (c != '%') { out.append(c); continue; }
            int start = i, index = 0;
            int j = i;
            while (j < n && f.charAt(j) >= '0' && f.charAt(j) <= '9') j++;
            boolean previous = false;
            if (j > i && j < n && f.charAt(j) == '$') { index = Integer.parseInt(f.substring(i, j)); i = j + 1; }
            else if (i < n && f.charAt(i) == '<') { previous = true; i++; }
            String flags = "";
            while (i < n && "-#+ 0,(".indexOf(f.charAt(i)) >= 0) flags += f.charAt(i++);
            j = i;
            while (i < n && f.charAt(i) >= '0' && f.charAt(i) <= '9') i++;
            int width = i > j ? Integer.parseInt(f.substring(j, i)) : -1, precision = -1;
            if (i < n && f.charAt(i) == '.') {
                j = ++i;
                while (i < n && f.charAt(i) >= '0' && f.charAt(i) <= '9') i++;
                if (i == j) throw new UnknownFormatConversionException(".");
                precision = Integer.parseInt(f.substring(j, i));
            }
            if (i >= n) throw new UnknownFormatConversionException("%");
            char conv = f.charAt(i++);
            if (conv == 'n') { out.append('\n'); continue; }
            if (conv == '%') { out.append(pad("%", flags, width)); continue; }
            if ("bBhHsScCdoxXeEfgG".indexOf(conv) < 0) throw new UnknownFormatConversionException(String.valueOf(conv));
            int at = previous ? last : index > 0 ? index - 1 : next++;
            if (at < 0 || at >= args.length) throw new MissingFormatArgumentException("%" + f.substring(start, i));
            last = at;
            String s = one(args[at], conv, flags, width, precision);
            out.append(Character.isUpperCase(conv) ? s.toUpperCase() : s);
        }
    }

    private static String pad(String s, String flags, int width) {
        if (s.length() >= width) return s;
        StringBuilder b = new StringBuilder();
        if (flags.indexOf('-') >= 0) { b.append(s); while (b.length() < width) b.append(' '); }
        else { for (int k = width - s.length(); k > 0; k--) b.append(' '); b.append(s); }
        return b.toString();
    }

    private static String one(Object a, char conv, String flags, int width, int precision) {
        char c = Character.toLowerCase(conv);
        if (c == 'b' || c == 's' || c == 'h') {
            String s = c == 's' ? String.valueOf(a) : c == 'h' ? (a == null ? "null" : Integer.toHexString(a.hashCode()))
                    : a == null ? "false" : a instanceof Boolean ? a.toString() : "true";
            return pad(precision >= 0 && precision < s.length() ? s.substring(0, precision) : s, flags, width);
        }
        if (a == null) return pad("null", flags, width);
        if (c == 'c') {
            if (a instanceof Character) return pad(a.toString(), flags, width);
            if (a instanceof Integer || a instanceof Short || a instanceof Byte) return pad(new String(Character.toChars(((Number) a).intValue())), flags, width);
            throw new IllegalFormatConversionException(conv, a.getClass());
        }
        if (c == 'd' || c == 'x' || c == 'o') {
            boolean big = a instanceof BigInteger;
            if (!big && !(a instanceof Integer || a instanceof Long || a instanceof Short || a instanceof Byte)) throw new IllegalFormatConversionException(conv, a.getClass());
            if (c == 'd' || big) {
                BigInteger v = big ? (BigInteger) a : BigInteger.valueOf(((Number) a).longValue());
                return number(v.signum() < 0, v.abs().toString(c == 'd' ? 10 : c == 'x' ? 16 : 8), flags, width);
            }
            long v = ((Number) a).longValue();
            if (a instanceof Integer) v &= 0xffffffffL; else if (a instanceof Short) v &= 0xffff; else if (a instanceof Byte) v &= 0xff;
            String s = c == 'x' ? Long.toHexString(v) : Long.toOctalString(v);
            return number(false, flags.indexOf('#') >= 0 ? (c == 'x' ? "0x" : "0") + s : s, flags, width);
        }
        BigDecimal v;
        boolean negative;
        if (a instanceof BigDecimal) { v = (BigDecimal) a; negative = v.signum() < 0; }
        else if (a instanceof Double || a instanceof Float) {
            double d = ((Number) a).doubleValue();
            if (Double.isNaN(d)) return pad("NaN", flags, width);
            if (Double.isInfinite(d)) return pad(d < 0 ? "-Infinity" : flags.indexOf('+') >= 0 ? "+Infinity" : "Infinity", flags, width);
            negative = d < 0 || (d == 0 && 1 / d < 0);
            v = new BigDecimal(a instanceof Float ? Float.toString((Float) a) : Double.toString(d));
        } else throw new IllegalFormatConversionException(conv, a.getClass());
        v = v.abs();
        int p = precision < 0 ? 6 : precision;
        if (c == 'g') {
            if (p == 0) p = 1;
            BigDecimal r = v.signum() == 0 ? v : round(v, p);
            int exp = r.signum() == 0 ? 0 : r.precision() - r.scale() - 1;
            if (r.signum() == 0 || (exp >= -4 && exp < p)) { v = r; p = Math.max(0, p - 1 - exp); c = 'f'; } else { p--; c = 'e'; }
        }
        if (c == 'f') return number(negative, v.setScale(p, RoundingMode.HALF_UP).toPlainString(), flags, width);
        int exp = 0;
        String digits;
        if (v.signum() == 0) { StringBuilder z = new StringBuilder("0"); for (int k = 0; k < p; k++) z.append('0'); digits = z.toString(); }
        else {
            BigDecimal r = round(v, p + 1);
            exp = r.precision() - r.scale() - 1;
            StringBuilder z = new StringBuilder(r.unscaledValue().toString());
            while (z.length() < p + 1) z.append('0');
            digits = z.substring(0, p + 1);
        }
        String e = String.valueOf(Math.abs(exp));
        return number(negative, digits.charAt(0) + (p > 0 ? "." + digits.substring(1) : "") + "e" + (exp < 0 ? "-" : "+") + (e.length() < 2 ? "0" + e : e), flags, width);
    }

    private static BigDecimal round(BigDecimal v, int digits) {
        return v.setScale(digits - (v.precision() - v.scale()), RoundingMode.HALF_UP);
    }

    private static String number(boolean negative, String s, String flags, int width) {
        if (flags.indexOf(',') >= 0) {
            int dot = s.indexOf('.');
            StringBuilder b = new StringBuilder(s);
            for (int k = (dot < 0 ? s.length() : dot) - 3; k > 0; k -= 3) b.insert(k, ',');
            s = b.toString();
        }
        boolean paren = negative && flags.indexOf('(') >= 0;
        String sign = negative ? (paren ? "(" : "-") : flags.indexOf('+') >= 0 ? "+" : flags.indexOf(' ') >= 0 ? " " : "";
        String tail = paren ? ")" : "";
        if (flags.indexOf('0') >= 0) { StringBuilder z = new StringBuilder(); for (int k = width - sign.length() - s.length() - tail.length(); k > 0; k--) z.append('0'); s = z + s; }
        return pad(sign + s + tail, flags, width);
    }
}
