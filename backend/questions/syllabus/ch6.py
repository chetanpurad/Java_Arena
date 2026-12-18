"""Chapter 6: exception handling."""
from .base import coding, debug, mcq, prog

EXC = 'Exception Handling'

PROBLEMS = [
    coding(EXC, 'Safe Division', 'Easy',
           'Read two integers `a` and `b` and print `a / b`. Dividing an integer by zero throws an `ArithmeticException`: catch it and '
           'print `Cannot divide by zero` instead of letting the program crash.\n\nWhatever happens, the last line must be `Done`. '
           'Print it from a `finally` block.',
           'Two integers.', 'The quotient or the message, then `Done`.',
           ['10 2', '5 0', '7 2', '0 5', '-9 3', '0 0'],
           prog(r'''
        int a = sc.nextInt(), b = sc.nextInt();
        try {
            System.out.println(a / b);
        } catch (ArithmeticException e) {
            System.out.println("Cannot divide by zero");
        } finally {
            System.out.println("Done");
        }'''),
           ),
    coding(EXC, 'Two Ways to Go Wrong', 'Medium',
           'Read `n` and then `n` integers into an array. Then read one more word, which is supposed to be an index. '
           'Convert it with `Integer.parseInt` and print the element at that index.\n\nTwo different things can go wrong. '
           'Handle each with its own `catch` block:\n\n- the word is not a number (`NumberFormatException`): print `Not a number`\n'
           '- the index is outside the array (`ArrayIndexOutOfBoundsException`): print `Index out of range`',
           'Line 1: `n`. Line 2: `n` integers. Line 3: one word.', 'The element, or one of the two messages.',
           ['3\n10 20 30\n1', '3\n10 20 30\n5', '3\n10 20 30\nabc', '1\n7\n0', '2\n4 5\n-1', '2\n4 5\n2', '4\n1 2 3 4\n3.5'],
           prog(r'''
        int n = sc.nextInt();
        int[] a = new int[n];
        for (int i = 0; i < n; i++) a[i] = sc.nextInt();
        String word = sc.next();
        try {
            int index = Integer.parseInt(word);
            System.out.println(a[index]);
        } catch (NumberFormatException e) {
            System.out.println("Not a number");
        } catch (ArrayIndexOutOfBoundsException e) {
            System.out.println("Index out of range");
        }'''),
           constraints='1 <= n <= 100'),
    coding(EXC, 'An Exception of Your Own', 'Medium',
           'Create your own exception class `InvalidAgeException` that `extends Exception`, with a constructor that takes a message.\n\n'
           'Write a method `static void check(int age) throws InvalidAgeException` that throws it with the message '
           '`Age cannot be negative` when the age is below 0, and `Age is too large` when it is above 150.\n\n'
           'Read an age and call `check`. Print `Valid age: ` and the age, or `Error: ` and the message from the exception (`getMessage()`).',
           'One integer.', 'One line.',
           ['21', '-3', '200', '0', '150', '151', '-1'],
           r'''import java.util.*;

class InvalidAgeException extends Exception {
    InvalidAgeException(String message) {
        super(message);
    }
}

public class Main {
    static void check(int age) throws InvalidAgeException {
        if (age < 0) throw new InvalidAgeException("Age cannot be negative");
        if (age > 150) throw new InvalidAgeException("Age is too large");
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int age = sc.nextInt();
        try {
            check(age);
            System.out.println("Valid age: " + age);
        } catch (InvalidAgeException e) {
            System.out.println("Error: " + e.getMessage());
        }
    }
}
'''),
    coding(EXC, 'Marks with Mistakes', 'Medium',
           'A teacher typed `n` marks in a hurry, and some entries are not numbers at all. Read the `n` words. Add up the ones that are '
           'valid integers and count the ones that are not. Use `Integer.parseInt` inside a `try` block **inside the loop**, so that one bad '
           'entry does not stop the rest from being read.',
           'Line 1: `n`. Line 2: `n` words.', 'Line 1: `Sum: ` and the sum. Line 2: `Invalid: ` and the count.',
           ['5\n10 20 abc 30 4x', '1\nhello', '3\n1 2 3', '4\n-5 5 ten 10', '2\n3.5 7', '6\na b c d e f'],
           prog(r'''
        int n = sc.nextInt(), sum = 0, invalid = 0;
        for (int i = 0; i < n; i++) {
            String word = sc.next();
            try {
                sum += Integer.parseInt(word);
            } catch (NumberFormatException e) {
                invalid++;
            }
        }
        System.out.println("Sum: " + sum);
        System.out.println("Invalid: " + invalid);'''),
           constraints='1 <= n <= 100', explanation='10 + 20 + 30 = 60. "abc" and "4x" are not integers.'),

    debug(EXC, 'The Calculator That Blames the Wrong Person', 'Medium',
          'This calculator reads two words, converts them to integers and divides the first by the second.\n\n'
          '- If a word is not a number it must say `Not a number`.\n- If the second number is 0 it must say `Cannot divide by zero`.\n'
          '- **Always**, at the very end, it must say `Thank you`.\n\nType `10 0` and it says "Not a number". Type `ten 2` and it says '
          '"Cannot divide by zero". And whenever anything goes wrong, it forgets its manners and never says thank you.\n\n**2 bugs.**',
          'Two words.', 'The quotient or a message, then `Thank you`.',
          ['10 2', '10 0', 'ten 2', '7 x', '0 0', '9 3'],
          prog(r'''
        String first = sc.next();
        String second = sc.next();
        try {
            int a = Integer.parseInt(first);
            int b = Integer.parseInt(second);
            System.out.println(a / b);
            System.out.println("Thank you");
        } catch (ArithmeticException e) {
            System.out.println("Not a number");
        } catch (NumberFormatException e) {
            System.out.println("Cannot divide by zero");
        }'''),
          prog(r'''
        String first = sc.next();
        String second = sc.next();
        try {
            int a = Integer.parseInt(first);
            int b = Integer.parseInt(second);
            System.out.println(a / b);
        } catch (ArithmeticException e) {
            System.out.println("Cannot divide by zero");
        } catch (NumberFormatException e) {
            System.out.println("Not a number");
        } finally {
            System.out.println("Thank you");
        }'''),
          bugs=2, hints=['Which exception does dividing by zero throw? Which one does parseInt throw?',
                         'When an exception is thrown, the rest of the try block is skipped. Which block runs no matter what?']),
    debug(EXC, 'The Voting Booth That Welcomes Children', 'Medium',
          'Only people aged 18 or more may vote. The booth program throws an `UnderAgeException` for anyone younger and should then print '
          '`Sorry: Must be 18 or older`. Voters who are old enough see `You may vote`.\n\nOn election day a 9-year-old voted. Twice. '
          'Meanwhile a 40-year-old teacher was told `Sorry: Must be 18 or older`, and then, one line later, `You may vote`.\n\n'
          'The election officer is not laughing. **2 bugs.**',
          'One integer: the age.', 'Exactly one line: `You may vote` or `Sorry: Must be 18 or older`.',
          ['40', '9', '18', '17', '0', '100'],
          r'''import java.util.*;

class UnderAgeException extends Exception {
    UnderAgeException(String message) {
        super(message);
    }
}

public class Main {
    static void check(int age) throws UnderAgeException {
        if (age > 18) {
            throw new UnderAgeException("Must be 18 or older");
        }
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int age = sc.nextInt();
        try {
            check(age);
        } catch (UnderAgeException e) {
            System.out.println("Sorry: " + e.getMessage());
        }
        System.out.println("You may vote");
    }
}
''',
          r'''import java.util.*;

class UnderAgeException extends Exception {
    UnderAgeException(String message) {
        super(message);
    }
}

public class Main {
    static void check(int age) throws UnderAgeException {
        if (age < 18) {
            throw new UnderAgeException("Must be 18 or older");
        }
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int age = sc.nextInt();
        try {
            check(age);
            System.out.println("You may vote");
        } catch (UnderAgeException e) {
            System.out.println("Sorry: " + e.getMessage());
        }
    }
}
''',
          bugs=2, hints=['Read the condition in check aloud. Who gets the exception?',
                         'Code placed after the whole try-catch runs in both cases. Where should "You may vote" be?']),
]

MCQS = [
    mcq(EXC, 'Which class is at the top of the exception hierarchy?', ['Throwable', 'Exception', 'Error', 'RuntimeException'], 0,
        'Throwable has two main subclasses: Error and Exception.'),
    mcq(EXC, 'What happens when an exception is thrown and no catch block handles it?',
        ['The program stops and prints a stack trace', 'The exception is ignored', 'The program restarts', 'The compiler fixes it'], 0,
        'The default handler prints the exception and the stack trace, and the thread ends.'),
    mcq(EXC, 'What does this code print?', ['A C D', 'A B C D', 'A B D', 'A D'], 0,
        'The division throws before B is printed. The catch block prints C, then finally prints D.',
        snippet='try {\n    System.out.print("A ");\n    int x = 5 / 0;\n    System.out.print("B ");\n} catch (ArithmeticException e) {\n'
                '    System.out.print("C ");\n} finally {\n    System.out.print("D");\n}', difficulty='Medium'),
    mcq(EXC, 'When does a `finally` block run?',
        ['Always, whether or not an exception was thrown', 'Only when an exception was thrown', 'Only when no exception was thrown',
         'Only when the exception was caught'], 0,
        'finally is for clean-up code that must run in every case.'),
    mcq(EXC, 'What is wrong with this code?', ['It does not compile: the second catch can never be reached', 'Nothing',
                                             'It throws an exception at run time', 'finally is missing'], 0,
        'ArithmeticException is a subclass of Exception, so the first catch already handles it. Catch subclasses first.',
        snippet='try {\n    int x = 5 / 0;\n} catch (Exception e) {\n    System.out.println("General");\n} catch (ArithmeticException e) {\n'
                '    System.out.println("Arithmetic");\n}', difficulty='Medium'),
    mcq(EXC, 'What is the difference between `throw` and `throws`?',
        ['throw raises an exception; throws declares that a method may raise one', 'throws raises an exception; throw declares it',
         'They are the same', 'throw is for errors, throws is for warnings'], 0,
        '`throw new X()` is a statement. `throws X` is part of a method header.'),
    mcq(EXC, 'Which of these is an unchecked exception (the compiler does not force you to handle it)?',
        ['NullPointerException', 'IOException', 'A class that extends Exception directly', 'FileNotFoundException'], 0,
        'RuntimeException and its subclasses are unchecked.', difficulty='Medium'),
    mcq(EXC, 'Which exception does `Integer.parseInt("12a")` throw?',
        ['NumberFormatException', 'ArithmeticException', 'InputMismatchException', 'ClassCastException'], 0,
        'The text is not a valid integer.'),
    mcq(EXC, 'How do you create your own checked exception?',
        ['Write a class that extends Exception', 'Write a class that implements Throwable', 'Use the keyword exception', 'It is not possible'], 0,
        'Extend Exception for a checked exception, or RuntimeException for an unchecked one.'),
    mcq(EXC, 'What does this code print?', ['Caught then Outer', 'Caught', 'Outer', 'Nothing; the program crashes'], 0,
        'The inner catch handles the exception and throws it again; the outer catch then handles it.',
        snippet='try {\n    try {\n        throw new RuntimeException("x");\n    } catch (RuntimeException e) {\n        System.out.print("Caught then ");\n'
                '        throw e;\n    }\n} catch (RuntimeException e) {\n    System.out.print("Outer");\n}', difficulty='Hard'),
    mcq(EXC, 'Which method of an exception returns the text passed to its constructor?', ['getMessage()', 'toText()', 'getError()', 'message()'], 0,
        'getMessage() returns the detail message; printStackTrace() prints where it happened.'),
    mcq(EXC, 'What happens here?', ['NullPointerException', 'It prints 0', 'It prints null', 'Compilation error'], 0,
        's does not refer to any object, so calling a method on it fails at run time.', snippet='String s = null;\nSystem.out.println(s.length());'),
]
