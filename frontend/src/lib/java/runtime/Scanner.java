package arena.utl;

import java.util.Iterator;
import java.util.NoSuchElementException;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.io.StringReader;
import java.math.BigDecimal;
import java.math.BigInteger;

/** Scanner for programs running inside the browser (whitespace-separated tokens, as java.util.Scanner does by default). */
public final class Scanner implements Iterator<String>, Closeable {
    private final Reader in;
    private final StringBuilder buf = new StringBuilder();
    private int pos;
    private boolean eof, closed;

    public Scanner(InputStream source) { in = new InputStreamReader(source); }
    public Scanner(InputStream source, String charset) { in = new InputStreamReader(source); }
    public Scanner(Reader source) { in = source; }
    public Scanner(String source) { in = new StringReader(source); }

    private void open() { if (closed) throw new IllegalStateException("Scanner closed"); }

    private boolean fill() {
        if (eof) return false;
        char[] chunk = new char[1024];
        try {
            int n = in.read(chunk, 0, chunk.length);
            if (n <= 0) { eof = true; return false; }
            if (pos > 8192) { buf.delete(0, pos); pos = 0; }
            buf.append(chunk, 0, n);
            return true;
        } catch (IOException e) { eof = true; return false; }
    }

    private int at(int i) {
        while (i >= buf.length()) {
            int before = pos;
            if (!fill()) return -1;
            i -= before - pos;
        }
        return buf.charAt(i);
    }

    private String peek() {
        open();
        while (buf.length() - pos < 1 && fill()) { }
        int i = 0;
        while (true) { int c = at(pos + i); if (c < 0) return null; if (!Character.isWhitespace((char) c)) break; i++; }
        int start = i;
        while (true) { int c = at(pos + i); if (c < 0 || Character.isWhitespace((char) c)) break; i++; }
        tokenEnd = i;
        return buf.substring(pos + start, pos + i);
    }
    private int tokenEnd;
    private void take() { pos += tokenEnd; }

    private String need() { String t = peek(); if (t == null) throw new NoSuchElementException(); return t; }

    public boolean hasNext() { return peek() != null; }
    public String next() { String t = need(); take(); return t; }

    public boolean hasNextLine() { open(); return at(pos) >= 0; }
    public String nextLine() {
        open();
        if (at(pos) < 0) throw new NoSuchElementException("No line found");
        int i = 0, c;
        while ((c = at(pos + i)) >= 0 && c != '\n' && c != '\r') i++;
        String line = buf.substring(pos, pos + i);
        if (c == '\r' && at(pos + i + 1) == '\n') i++;
        if (c >= 0) i++;
        pos += i;
        return line;
    }

    private interface Parse<T> { T of(String s); }
    private <T> T number(Parse<T> p) {
        String t = need();
        try { T v = p.of(clean(t)); take(); return v; }
        catch (NumberFormatException e) { throw t.matches("[-+]?[0-9]+") ? new InputMismatchException("For input string: \"" + t + "\"") : new InputMismatchException(); }
    }
    private <T> boolean can(Parse<T> p) {
        String t = peek();
        if (t == null) return false;
        try { p.of(clean(t)); return true; } catch (NumberFormatException e) { return false; }
    }
    private static String clean(String t) {
        if (t.isEmpty()) throw new NumberFormatException(t);
        char last = t.charAt(t.length() - 1);
        if (last != 'y' && last != 'N' && !Character.isDigit(last) && last != '.') throw new NumberFormatException(t);   // 5f, 5d, 5L
        return t.indexOf(',') > 0 ? t.replace(",", "") : t;
    }

    public int nextInt() { return number(Integer::parseInt); }
    public int nextInt(int radix) { return Integer.parseInt(next(), radix); }
    public long nextLong() { return number(Long::parseLong); }
    public short nextShort() { return number(Short::parseShort); }
    public byte nextByte() { return number(Byte::parseByte); }
    public double nextDouble() { return number(Double::parseDouble); }
    public float nextFloat() { return number(Float::parseFloat); }
    public BigInteger nextBigInteger() { return number(BigInteger::new); }
    public BigDecimal nextBigDecimal() { return number(BigDecimal::new); }
    public boolean nextBoolean() {
        String t = need();
        if (!hasNextBoolean()) throw new InputMismatchException();
        take();
        return t.equalsIgnoreCase("true");
    }
    public boolean hasNextInt() { return can(Integer::parseInt); }
    public boolean hasNextLong() { return can(Long::parseLong); }
    public boolean hasNextShort() { return can(Short::parseShort); }
    public boolean hasNextByte() { return can(Byte::parseByte); }
    public boolean hasNextDouble() { return can(Double::parseDouble); }
    public boolean hasNextFloat() { return can(Float::parseFloat); }
    public boolean hasNextBoolean() { String t = peek(); return t != null && (t.equalsIgnoreCase("true") || t.equalsIgnoreCase("false")); }
    public void close() { closed = true; try { in.close(); } catch (IOException e) { } }
}
