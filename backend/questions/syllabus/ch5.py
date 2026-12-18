"""Chapter 5: packages and interfaces."""
from .base import coding, debug, mcq, prog

PKG = 'Packages and Interfaces'

PROBLEMS = [
    coding(PKG, 'Instruments That Can Play', 'Easy',
           'Create an interface `Playable` with one method `String play()`. Create the classes `Guitar`, `Piano` and `Drum` that '
           '`implement` it and return `Strum`, `Plink` and `Boom`.\n\nRead `n` instrument names. For each, create the object, hold it in a '
           'variable of type `Playable` (an interface reference) and print what `play()` returns.',
           'Line 1: `n`. Line 2: `n` words, each `Guitar`, `Piano` or `Drum`.', '`n` lines.',
           ['3\nGuitar Piano Drum', '1\nDrum', '4\nPiano Piano Guitar Drum', '2\nDrum Guitar'],
           prog(r'''
        int n = sc.nextInt();
        for (int i = 0; i < n; i++) {
            String kind = sc.next();
            Playable p;
            if (kind.equals("Guitar")) p = new Guitar();
            else if (kind.equals("Piano")) p = new Piano();
            else p = new Drum();
            System.out.println(p.play());
        }''', classes=r'''
interface Playable {
    String play();
}

class Guitar implements Playable {
    public String play() {
        return "Strum";
    }
}

class Piano implements Playable {
    public String play() {
        return "Plink";
    }
}

class Drum implements Playable {
    public String play() {
        return "Boom";
    }
}'''),
           constraints='1 <= n <= 50'),
    coding(PKG, 'A Greeting with a Default', 'Medium',
           'An interface can give a method a body with the keyword `default`. Classes that implement the interface get that method '
           'automatically, and may override it.\n\nCreate an interface `Greeter` with an abstract method `String name()` and a default method '
           '`greet()` that returns `Hello, name!`.\n\n- `Friendly` implements `Greeter` and keeps the default greeting.\n'
           '- `Formal` implements `Greeter` and overrides `greet()` to return `Good day, name.`\n\n'
           'The input is the word `friendly` or `formal` followed by a name. Print the greeting.',
           'The word `friendly` or `formal`, then a name (one word).', 'The greeting.',
           ['friendly Asha', 'formal Asha', 'friendly Z', 'formal Professor', 'friendly Ravi'],
           prog(r'''
        String style = sc.next(), name = sc.next();
        Greeter g = style.equals("formal") ? new Formal(name) : new Friendly(name);
        System.out.println(g.greet());''', classes=r'''
interface Greeter {
    String name();

    default String greet() {
        return "Hello, " + name() + "!";
    }
}

class Friendly implements Greeter {
    private final String name;

    Friendly(String name) {
        this.name = name;
    }

    public String name() {
        return name;
    }
}

class Formal implements Greeter {
    private final String name;

    Formal(String name) {
        this.name = name;
    }

    public String name() {
        return name;
    }

    @Override
    public String greet() {
        return "Good day, " + name() + ".";
    }
}'''),
           ),
    coding(PKG, 'One Machine, Two Jobs', 'Medium',
           'A class can extend only one class, but it can implement many interfaces.\n\nCreate two interfaces: `Printable` with '
           '`String print(String document)` and `Scannable` with `String scan(String document)`. Create a class `Copier` that implements '
           '**both**: `print` returns `Printing document` and `scan` returns `Scanning document`.\n\n'
           'Read a document name. Create one `Copier`, use it once through a `Printable` reference and once through a `Scannable` reference, '
           'and print both results.',
           'A document name (one word).', 'Two lines.',
           ['notes.pdf', 'marksheet', 'a', 'syllabus.docx'],
           prog(r'''
        String document = sc.next();
        Copier copier = new Copier();
        Printable p = copier;
        Scannable s = copier;
        System.out.println(p.print(document));
        System.out.println(s.scan(document));''', classes=r'''
interface Printable {
    String print(String document);
}

interface Scannable {
    String scan(String document);
}

class Copier implements Printable, Scannable {
    public String print(String document) {
        return "Printing " + document;
    }

    public String scan(String document) {
        return "Scanning " + document;
    }
}'''),
           ),
    coding(PKG, 'Tools Kept in an Interface', 'Medium',
           'An interface can also hold `static` methods. They belong to the interface and are called with its name, for example '
           '`NumberTools.gcd(12, 18)`.\n\nCreate an interface `NumberTools` with two static methods:\n\n'
           '- `static int gcd(int a, int b)`: the greatest common divisor\n- `static long lcm(int a, int b)`: the least common multiple, '
           'which is `a / gcd * b`\n\nRead `a` and `b` and print the GCD and the LCM.',
           'Two positive integers.', 'Line 1: `GCD: ` and the value. Line 2: `LCM: ` and the value.',
           ['12 18', '7 13', '1 1', '100 10', '99991 99989', '36 48', '5 5'],
           prog(r'''
        int a = sc.nextInt(), b = sc.nextInt();
        System.out.println("GCD: " + NumberTools.gcd(a, b));
        System.out.println("LCM: " + NumberTools.lcm(a, b));''', classes=r'''
interface NumberTools {
    static int gcd(int a, int b) {
        while (b != 0) {
            int r = a % b;
            a = b;
            b = r;
        }
        return a;
    }

    static long lcm(int a, int b) {
        return (long) a / gcd(a, b) * b;
    }
}'''),
           constraints='1 <= a, b <= 10^5', explanation='The largest number dividing both 12 and 18 is 6. LCM = 12 / 6 * 18 = 36.'),

    debug(PKG, 'The Program That Refuses to Start', 'Medium',
          'This one does not give a wrong answer. It gives **no** answer: it does not even compile.\n\n'
          'A senior wrote it the night before the lab exam, said "it is basically done", and went to sleep. Press Run and read what the '
          'compiler tells you: each message names a line and says what is wrong. Reading error messages calmly is a real skill.\n\n'
          '**2 bugs**, both about the rules of packages and interfaces. When it works, it reads `n` marks and prints the highest.',
          'Line 1: `n`. Line 2: `n` integers.', '`Highest: ` and the largest value.',
          ['4\n35 90 72 88', '1\n5', '3\n10 10 10', '5\n1 2 3 4 100'],
          r'''import java.util.Scanner;

interface Report {
    int highest(ArrayList<Integer> marks);
}

class MarksReport implements Report {
    int highest(ArrayList<Integer> marks) {
        int best = marks.get(0);
        for (int m : marks) {
            if (m > best) {
                best = m;
            }
        }
        return best;
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        ArrayList<Integer> marks = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            marks.add(sc.nextInt());
        }
        Report report = new MarksReport();
        System.out.println("Highest: " + report.highest(marks));
    }
}
''',
          r'''import java.util.ArrayList;
import java.util.Scanner;

interface Report {
    int highest(ArrayList<Integer> marks);
}

class MarksReport implements Report {
    public int highest(ArrayList<Integer> marks) {
        int best = marks.get(0);
        for (int m : marks) {
            if (m > best) {
                best = m;
            }
        }
        return best;
    }
}

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        ArrayList<Integer> marks = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            marks.add(sc.nextInt());
        }
        Report report = new MarksReport();
        System.out.println("Highest: " + report.highest(marks));
    }
}
''',
          bugs=2, hints=['A class from another package can be used only after it is imported. Which classes does this program use?',
                         'Methods in an interface are public. Can the class that implements one make it less visible?'],
          constraints='1 <= n <= 100'),
    debug(PKG, 'The Coupon That Makes Things Cost More', 'Medium',
          'The bookshop has two coupons, both written as classes that implement the interface `Coupon`:\n\n'
          '- `FLAT50`: 50 rupees off (the price never goes below 0)\n- `TEN`: 10 percent off\n\n'
          'A student used `TEN` on a 400 rupee book and was asked to pay 40. He bought twelve copies. Another used `FLAT50` on a '
          '30 rupee pen and the shop owed *her* 20 rupees.\n\nThe owner has stopped accepting coupons until you fix this. **2 bugs.**',
          'A price and a coupon code (`FLAT50` or `TEN`).', '`Pay: ` and the price after the coupon.',
          ['400 TEN', '30 FLAT50', '400 FLAT50', '50 FLAT50', '999 TEN', '10 TEN', '0 FLAT50'],
          prog(r'''
        int price = sc.nextInt();
        String code = sc.next();
        Coupon coupon = code.equals("TEN") ? new TenPercent() : new FlatFifty();
        System.out.println("Pay: " + coupon.apply(price));''', classes=r'''
interface Coupon {
    int apply(int price);
}

class FlatFifty implements Coupon {
    public int apply(int price) {
        return price - 50;
    }
}

class TenPercent implements Coupon {
    public int apply(int price) {
        return price * 10 / 100;
    }
}'''),
          prog(r'''
        int price = sc.nextInt();
        String code = sc.next();
        Coupon coupon = code.equals("TEN") ? new TenPercent() : new FlatFifty();
        System.out.println("Pay: " + coupon.apply(price));''', classes=r'''
interface Coupon {
    int apply(int price);
}

class FlatFifty implements Coupon {
    public int apply(int price) {
        return Math.max(0, price - 50);
    }
}

class TenPercent implements Coupon {
    public int apply(int price) {
        return price - price * 10 / 100;
    }
}'''),
          bugs=2, hints=['apply must return the price to pay, not the discount.', 'What should a 30 rupee item cost after 50 rupees off?'],
          constraints='0 <= price <= 10^5'),
]

MCQS = [
    mcq(PKG, 'Where must the `package` statement appear in a source file?',
        ['As the first statement, before any import', 'After the imports', 'Inside the class', 'Anywhere in the file'], 0,
        'Order in a source file: package statement, then imports, then classes.'),
    mcq(PKG, 'What does `import java.util.*;` do?',
        ['Makes all public classes of the package java.util available by their short names', 'Imports every package whose name starts with java.util',
         'Copies the classes into your program', 'Imports only the class named *'], 0,
        'The * covers the classes directly in java.util, not its sub-packages.'),
    mcq(PKG, 'Which package is imported automatically into every Java program?', ['java.lang', 'java.util', 'java.io', 'java.main'], 0,
        'java.lang contains String, System, Math, Object and other basic classes.'),
    mcq(PKG, 'A member is declared `protected`. Where can it be accessed?',
        ['In the same package, and in subclasses even in other packages', 'Only in the same class', 'Only in subclasses', 'Everywhere'], 0,
        'protected = package access plus access from subclasses in other packages.', difficulty='Medium'),
    mcq(PKG, 'Put these access levels in order from most restrictive to least restrictive.',
        ['private, default, protected, public', 'private, protected, default, public', 'default, private, protected, public',
         'public, protected, default, private'], 0,
        'private: class only. default: package. protected: package and subclasses. public: everywhere.', difficulty='Medium'),
    mcq(PKG, 'Which keyword does a class use to take up an interface?', ['implements', 'extends', 'interface', 'uses'], 0,
        'A class implements an interface. (An interface extends another interface.)'),
    mcq(PKG, 'A method is declared in an interface without any modifier, for example `int area();`. What is it?',
        ['public and abstract', 'private', 'package-private', 'static'], 0,
        'Interface methods without a body are implicitly public abstract.'),
    mcq(PKG, 'A variable is declared in an interface: `int MAX = 10;`. What is it?',
        ['public, static and final (a constant)', 'An instance field of each implementing object', 'private', 'It is not allowed'], 0,
        'All fields of an interface are implicitly public static final.'),
    mcq(PKG, 'Why were `default` methods added to interfaces?',
        ['So that a method can be added to an interface without breaking the classes that already implement it',
         'So that interfaces can have constructors', 'To make interfaces faster', 'To allow objects of an interface to be created'], 0,
        'A default method has a body, so existing implementing classes keep compiling.', difficulty='Medium'),
    mcq(PKG, 'An interface `Tools` has `static int twice(int n)`. How is it called?',
        ['Tools.twice(5)', 'new Tools().twice(5)', 'twice(5) on any implementing object', 'It cannot be called'], 0,
        'A static interface method belongs to the interface and is called with the interface name.'),
    mcq(PKG, 'A class implements two interfaces that both have a default method `show()`. What must the class do?',
        ['Override show() itself, otherwise it does not compile', 'Nothing; the first interface wins', 'Nothing; the second interface wins',
         'It is impossible to implement both'], 0,
        'The class must resolve the conflict by overriding the method. It can call a specific one with `A.super.show()`.', difficulty='Hard'),
    mcq(PKG, 'What is a `private` method in an interface used for?',
        ['Sharing code between the default methods of that interface', 'Being overridden by implementing classes', 'Being called from any class',
         'It is not allowed'], 0,
        'Private interface methods (Java 9) are helpers visible only inside the interface.', difficulty='Medium'),
    mcq(PKG, 'Which statement is true?',
        ['A class can implement many interfaces but extend only one class', 'A class can extend many classes but implement only one interface',
         'An interface can be instantiated with new', 'An interface can extend a class'], 0,
        'This is how Java gives the benefits of multiple inheritance without its problems.'),
]
