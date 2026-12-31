package arena.utl;

import java.util.NoSuchElementException;

public class InputMismatchException extends NoSuchElementException {
    public InputMismatchException() { }
    public InputMismatchException(String message) { super(message); }
}
