public class Arena1 {
    public static String format(String f, Object... a) { return new arena.utl.Formatter().format(f, a).toString(); }
    public static String format(java.util.Locale l, String f, Object... a) { return format(f, a); }
}
