package arena.utl;

public class MissingFormatArgumentException extends IllegalArgumentException {
    public MissingFormatArgumentException(String s) { super("Format specifier '" + s + "'"); }
}
