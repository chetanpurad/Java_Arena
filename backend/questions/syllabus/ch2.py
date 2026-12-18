"""Chapter 2: classes, objects and methods; constructors; this; access modifiers; overloading; static; nested and inner classes."""
from .base import coding, debug, mcq, prog

CLS, METHODS, CTOR, STATIC = 'Classes and Objects', 'Methods', 'Constructors', 'Static and Nested Classes'

PROBLEMS = [
    coding(CLS, 'Student Report Card', 'Easy',
           'Create a class `Student` with the fields `name` and three marks, and the methods `total()` and `average()`.\n\n'
           'In `main`, read a name and three marks, create a `Student` object and print the report using the object\'s methods.',
           'Line 1: the name (one word). Line 2: three integers.',
           'Line 1: `Name: ` and the name. Line 2: `Total: ` and the total. Line 3: `Average: ` and the average with 2 decimal places.',
           ['Asha\n80 90 85', 'Ravi\n0 0 0', 'Meera\n100 100 100', 'Kiran\n35 40 42', 'Zoya\n99 1 50'],
           prog(r'''
        Student s = new Student();
        s.name = sc.next();
        s.m1 = sc.nextInt();
        s.m2 = sc.nextInt();
        s.m3 = sc.nextInt();
        System.out.println("Name: " + s.name);
        System.out.println("Total: " + s.total());
        System.out.printf("Average: %.2f%n", s.average());''', classes=r'''
class Student {
    String name;
    int m1, m2, m3;

    int total() {
        return m1 + m2 + m3;
    }

    double average() {
        return total() / 3.0;
    }
}'''),
           constraints='0 <= marks <= 100'),
    coding(CLS, 'Bank Account', 'Medium',
           'Create a class `BankAccount` whose `balance` field is `private`, so it can only be changed through the methods '
           '`deposit(int amount)` and `withdraw(int amount)`, and read through `getBalance()`.\n\n'
           'A withdrawal larger than the balance must be refused: print `Insufficient balance` and leave the balance unchanged.\n\n'
           'Read the opening balance, then `q` operations. Each operation is `D amount` (deposit) or `W amount` (withdraw). '
           'Finally print the balance.',
           'Line 1: opening balance. Line 2: `q`. Next `q` lines: an operation.',
           '`Insufficient balance` for every refused withdrawal, then `Balance: ` and the final balance.',
           ['1000\n3\nD 500\nW 2000\nW 300', '0\n1\nW 1', '500\n2\nW 500\nW 1', '100\n4\nD 100\nD 100\nW 250\nW 50',
            '50\n0', '10\n3\nW 20\nD 10\nW 20'],
           prog(r'''
        BankAccount account = new BankAccount();
        account.deposit(sc.nextInt());
        int q = sc.nextInt();
        for (int i = 0; i < q; i++) {
            String op = sc.next();
            int amount = sc.nextInt();
            if (op.equals("D")) account.deposit(amount);
            else account.withdraw(amount);
        }
        System.out.println("Balance: " + account.getBalance());''', classes=r'''
class BankAccount {
    private int balance;

    void deposit(int amount) {
        balance += amount;
    }

    void withdraw(int amount) {
        if (amount > balance) System.out.println("Insufficient balance");
        else balance -= amount;
    }

    int getBalance() {
        return balance;
    }
}'''),
           constraints='0 <= opening balance, amount <= 10^6, 0 <= q <= 100',
           explanation='1000 + 500 = 1500. Withdrawing 2000 is refused. 1500 - 300 = 1200.'),
    coding(CLS, 'Two Names for One Box', 'Easy',
           'A variable of a class type holds a *reference* to an object, not the object itself.\n\n'
           'Create a class `Box` with one `int` field `value`. Read `n` and then do exactly this:\n\n'
           '1. Create `Box a` with value `n`.\n2. Write `Box b = a;`\n3. Add 10 to `b.value`.\n'
           '4. Create a new `Box c` whose value is `a.value`.\n5. Double `c.value`.\n\n'
           'Print `a.value`, `b.value` and `c.value` on one line. Before you run it, predict the answer.',
           'One integer `n`.', 'Three integers separated by spaces.',
           ['5', '0', '-10', '100', '45'],
           prog(r'''
        Box a = new Box();
        a.value = sc.nextInt();
        Box b = a;
        b.value += 10;
        Box c = new Box();
        c.value = a.value;
        c.value *= 2;
        System.out.println(a.value + " " + b.value + " " + c.value);''', classes=r'''
class Box {
    int value;
}'''),
           explanation='a and b refer to the same object, so both show 15. c is a separate object: 30.'),
    coding(METHODS, 'Overloaded Area', 'Medium',
           'Write three methods with the same name `area` (method overloading):\n\n'
           '- `area(int side)`: area of a square\n- `area(int length, int breadth)`: area of a rectangle\n'
           '- `area(double radius)`: area of a circle, using `Math.PI`\n\n'
           'The input starts with a letter: `S side`, `R length breadth` or `C radius`. Call the matching method and print the result. '
           'Print the circle area with 2 decimal places.',
           'A letter followed by one or two numbers.', 'The area.',
           ['R 3 5', 'S 4', 'C 2.5', 'S 1', 'R 100 100', 'C 1', 'C 10'],
           r'''import java.util.*;

public class Main {
    static int area(int side) {
        return side * side;
    }

    static int area(int length, int breadth) {
        return length * breadth;
    }

    static double area(double radius) {
        return Math.PI * radius * radius;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        String shape = sc.next();
        if (shape.equals("S")) System.out.println(area(sc.nextInt()));
        else if (shape.equals("R")) System.out.println(area(sc.nextInt(), sc.nextInt()));
        else System.out.printf("%.2f%n", area(sc.nextDouble()));
    }
}
''', constraints='All numbers are between 1 and 1000.'),
    coding(METHODS, 'Swap Inside an Object', 'Medium',
           'Java passes a copy of the reference to a method, so a method can change the object it is given.\n\n'
           'Create a class `Pair` with two `int` fields `first` and `second`, and write a method `static void swap(Pair p)` '
           'that exchanges them. Read two integers into a `Pair`, print it, call `swap`, and print it again.',
           'Two integers.', 'Line 1: `Before: ` and the two values. Line 2: `After: ` and the two values.',
           ['3 7', '0 0', '-5 5', '100 1', '42 24'],
           r'''import java.util.*;

class Pair {
    int first, second;
}

public class Main {
    static void swap(Pair p) {
        int t = p.first;
        p.first = p.second;
        p.second = t;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        Pair p = new Pair();
        p.first = sc.nextInt();
        p.second = sc.nextInt();
        System.out.println("Before: " + p.first + " " + p.second);
        swap(p);
        System.out.println("After: " + p.first + " " + p.second);
    }
}
'''),
    coding(CTOR, 'Book with Three Constructors', 'Medium',
           'Create a class `Book` with the fields `title` and `price` and three constructors (constructor overloading):\n\n'
           '- `Book()`: title `Untitled`, price 0\n- `Book(String title)`: the given title, price 100\n'
           '- `Book(String title, int price)`: both given\n\n'
           'The input starts with the number of values that follow (0, 1 or 2). Create the book with the matching constructor '
           'and print it as `title - price`.',
           'An integer `k`, then `k` values: nothing, a title (one word), or a title and a price.', '`title - price`',
           ['2 Java 450', '0', '1 Python', '2 C 0', '1 DSA', '2 Networks 999'],
           prog(r'''
        int k = sc.nextInt();
        Book b;
        if (k == 0) b = new Book();
        else if (k == 1) b = new Book(sc.next());
        else b = new Book(sc.next(), sc.nextInt());
        System.out.println(b.title + " - " + b.price);''', classes=r'''
class Book {
    String title;
    int price;

    Book() {
        this("Untitled", 0);
    }

    Book(String title) {
        this(title, 100);
    }

    Book(String title, int price) {
        this.title = title;
        this.price = price;
    }
}'''),
           constraints='0 <= price <= 10^5'),
    coding(CTOR, 'Distance Between Points', 'Medium',
           'Create a class `Point` with a constructor `Point(int x, int y)`. The parameters have the same names as the fields, '
           'so use `this.x = x;` to tell them apart. Add a method `double distanceTo(Point other)`.\n\n'
           'Read two points and print the distance between them with 2 decimal places.',
           'Line 1: `x1 y1`. Line 2: `x2 y2`.', 'The distance with 2 decimal places.',
           ['0 0\n3 4', '1 1\n1 1', '-2 -3\n4 5', '0 0\n0 10', '100 200\n-100 -200', '5 0\n0 12'],
           prog(r'''
        Point a = new Point(sc.nextInt(), sc.nextInt());
        Point b = new Point(sc.nextInt(), sc.nextInt());
        System.out.printf("%.2f%n", a.distanceTo(b));''', classes=r'''
class Point {
    int x, y;

    Point(int x, int y) {
        this.x = x;
        this.y = y;
    }

    double distanceTo(Point other) {
        int dx = this.x - other.x, dy = this.y - other.y;
        return Math.sqrt(dx * dx + dy * dy);
    }
}'''),
           constraints='-1000 <= coordinates <= 1000', explanation='The distance from (0, 0) to (3, 4) is 5.'),
    coding(CTOR, 'Clock Time', 'Medium',
           'Create a class `Time` with two constructors:\n\n- `Time(int hours, int minutes, int seconds)`\n'
           '- `Time(int totalSeconds)`, which works out hours, minutes and seconds and calls the first constructor with `this(...)`\n\n'
           'The input is either `1` followed by a number of seconds, or `3` followed by hours, minutes and seconds. '
           'Print the time as `HH:MM:SS` with two digits each.',
           '`1 totalSeconds` or `3 hours minutes seconds`.', 'The time as `HH:MM:SS`.',
           ['1 3725', '3 1 2 5', '1 0', '1 86399', '3 23 59 59', '1 59', '1 3600'],
           prog(r'''
        int k = sc.nextInt();
        Time t = k == 1 ? new Time(sc.nextInt()) : new Time(sc.nextInt(), sc.nextInt(), sc.nextInt());
        System.out.println(t.show());''', classes=r'''
class Time {
    int hours, minutes, seconds;

    Time(int hours, int minutes, int seconds) {
        this.hours = hours;
        this.minutes = minutes;
        this.seconds = seconds;
    }

    Time(int totalSeconds) {
        this(totalSeconds / 3600, totalSeconds % 3600 / 60, totalSeconds % 60);
    }

    String show() {
        return String.format("%02d:%02d:%02d", hours, minutes, seconds);
    }
}'''),
           constraints='0 <= totalSeconds < 86400', explanation='3725 seconds is 1 hour, 2 minutes and 5 seconds.'),
    coding(STATIC, 'Count the Objects', 'Easy',
           'A `static` field belongs to the class, so all objects share one copy.\n\n'
           'Create a class `Student` with a `static int count`. Each time a `Student` is created, the constructor increases `count` '
           'and gives the new student that number as its `id`.\n\nRead `n` names, create a student for each and print `id name`. '
           'Then print `Total students: ` and `Student.count`.',
           'Line 1: `n`. Line 2: `n` names (one word each).', '`n` lines with `id name`, then the total.',
           ['3\nAsha Ravi Meera', '1\nZoya', '5\nA B C D E', '2\nKiran Kiran', '0\n'],
           prog(r'''
        int n = sc.nextInt();
        for (int i = 0; i < n; i++) {
            Student s = new Student(sc.next());
            System.out.println(s.id + " " + s.name);
        }
        System.out.println("Total students: " + Student.count);''', classes=r'''
class Student {
    static int count = 0;
    int id;
    String name;

    Student(String name) {
        count++;
        this.id = count;
        this.name = name;
    }
}'''),
           constraints='0 <= n <= 100'),
    coding(STATIC, 'A Class of Static Helpers', 'Easy',
           'Create a class `MathBox` that has only `static` methods, so they are called with the class name and no object is needed:\n\n'
           '- `static int square(int n)`\n- `static int cube(int n)`\n- `static boolean isEven(int n)`\n\n'
           'Read `n` and print `MathBox.square(n)`, `MathBox.cube(n)` and `MathBox.isEven(n)`, one on each line.',
           'One integer `n`.', 'Three lines: the square, the cube, and `true` or `false`.',
           ['4', '3', '0', '-5', '100', '-2'],
           prog(r'''
        int n = sc.nextInt();
        System.out.println(MathBox.square(n));
        System.out.println(MathBox.cube(n));
        System.out.println(MathBox.isEven(n));''', classes=r'''
class MathBox {
    static int square(int n) {
        return n * n;
    }

    static int cube(int n) {
        return n * n * n;
    }

    static boolean isEven(int n) {
        return n % 2 == 0;
    }
}'''),
           constraints='-1000 <= n <= 1000'),
    coding(STATIC, 'The Engine Inside the Car', 'Medium',
           'An inner class is declared inside another class, and its objects can use the fields of the outer object directly.\n\n'
           'Create a class `Car` with a field `model` and an inner class `Engine` with a field `horsePower`. `Engine` has a method '
           '`describe()` that returns `model has horsePower HP`, reading `model` from the outer `Car`.\n\n'
           'Read a model and a horse power, create the car, create its engine with `car.new Engine()`, and print `describe()`.',
           'A model (one word) and an integer.', 'One line: `model has horsePower HP`.',
           ['Swift 88', 'Nano 37', 'Thar 150', 'Bolt 0', 'XUV 197'],
           prog(r'''
        Car car = new Car();
        car.model = sc.next();
        Car.Engine engine = car.new Engine();
        engine.horsePower = sc.nextInt();
        System.out.println(engine.describe());''', classes=r'''
class Car {
    String model;

    class Engine {
        int horsePower;

        String describe() {
            return model + " has " + horsePower + " HP";
        }
    }
}'''),
           ),

    debug(CTOR, 'The Student Who Had No Name', 'Easy',
          'The office bought a new ID card printer. Every card comes out like this:\n\n```\nName: null\nAge: 0\n```\n\n'
          'Three hundred students now carry cards saying their name is "null". One of them has started answering to it.\n\n'
          'The values are read correctly, and the constructor is called correctly. So where do they disappear? **2 bugs.**',
          'A name (one word) and an age.', 'Line 1: `Name: ` and the name. Line 2: `Age: ` and the age.',
          ['Asha 19', 'Ravi 20', 'Zoya 18', 'Kiran 21'],
          prog(r'''
        Student s = new Student(sc.next(), sc.nextInt());
        System.out.println("Name: " + s.name);
        System.out.println("Age: " + s.age);''', classes=r'''
class Student {
    String name;
    int age;

    Student(String name, int age) {
        name = name;
        age = age;
    }
}'''),
          prog(r'''
        Student s = new Student(sc.next(), sc.nextInt());
        System.out.println("Name: " + s.name);
        System.out.println("Age: " + s.age);''', classes=r'''
class Student {
    String name;
    int age;

    Student(String name, int age) {
        this.name = name;
        this.age = age;
    }
}'''),
          bugs=2, hints=['Inside the constructor, which variable does the word "name" refer to: the field or the parameter?',
                         'There is a keyword that means "this object".']),
    debug(STATIC, 'Everyone Got the Same Name', 'Medium',
          'The hostel warden enters three students. The program should list each student and then the total:\n\n'
          '```\nAsha\nRavi\nMeera\nTotal: 3\n```\n\nInstead every line shows the *last* student, and the total is always 1:\n\n'
          '```\nMeera\nMeera\nMeera\nTotal: 1\n```\n\nThe warden now believes three students called Meera live in one room.\n\n'
          'One word is in the wrong place, twice. **2 bugs.**',
          'Line 1: `n`. Line 2: `n` names.', 'The `n` names in the order given, one on each line, then `Total: n`.',
          ['3\nAsha Ravi Meera', '1\nZoya', '4\nA B C D', '2\nKiran Kiran'],
          prog(r'''
        int n = sc.nextInt();
        Student[] list = new Student[n];
        for (int i = 0; i < n; i++) {
            list[i] = new Student(sc.next());
        }
        for (Student s : list) {
            System.out.println(s.name);
        }
        System.out.println("Total: " + list[n - 1].count);''', classes=r'''
class Student {
    static String name;
    int count = 0;

    Student(String name) {
        this.name = name;
        count++;
    }
}'''),
          prog(r'''
        int n = sc.nextInt();
        Student[] list = new Student[n];
        for (int i = 0; i < n; i++) {
            list[i] = new Student(sc.next());
        }
        for (Student s : list) {
            System.out.println(s.name);
        }
        System.out.println("Total: " + Student.count);''', classes=r'''
class Student {
    String name;
    static int count = 0;

    Student(String name) {
        this.name = name;
        count++;
    }
}'''),
          bugs=2, hints=['A static field has only one copy, shared by every object.',
                         'Which of the two fields should be shared by all students, and which should each student have separately?'],
          constraints='1 <= n <= 50'),
    debug(CLS, 'The ATM That Gives Free Money', 'Medium',
          'A new ATM was installed outside the college gate. By evening there was a queue around the building.\n\n'
          'Students discovered two things: withdrawing **more** than your balance works perfectly, and withdrawing **less** is refused. '
          'Also, every deposit makes you poorer.\n\nThe bank would like this fixed before tomorrow morning. **2 bugs.**\n\n'
          'A withdrawal larger than the balance must print `Insufficient balance` and change nothing.',
          'Line 1: opening balance. Line 2: `q`. Next `q` lines: `D amount` or `W amount`.',
          '`Insufficient balance` for every refused withdrawal, then `Balance: ` and the final balance.',
          ['1000\n3\nD 500\nW 2000\nW 300', '0\n1\nW 1', '500\n2\nW 500\nW 1', '100\n3\nD 100\nW 250\nW 150', '10\n1\nD 5'],
          prog(r'''
        Account account = new Account(sc.nextInt());
        int q = sc.nextInt();
        for (int i = 0; i < q; i++) {
            String op = sc.next();
            int amount = sc.nextInt();
            if (op.equals("D")) {
                account.deposit(amount);
            } else {
                account.withdraw(amount);
            }
        }
        System.out.println("Balance: " + account.getBalance());''', classes=r'''
class Account {
    private int balance;

    Account(int opening) {
        balance = opening;
    }

    void deposit(int amount) {
        balance -= amount;
    }

    void withdraw(int amount) {
        if (amount < balance) {
            System.out.println("Insufficient balance");
        } else {
            balance -= amount;
        }
    }

    int getBalance() {
        return balance;
    }
}'''),
          prog(r'''
        Account account = new Account(sc.nextInt());
        int q = sc.nextInt();
        for (int i = 0; i < q; i++) {
            String op = sc.next();
            int amount = sc.nextInt();
            if (op.equals("D")) {
                account.deposit(amount);
            } else {
                account.withdraw(amount);
            }
        }
        System.out.println("Balance: " + account.getBalance());''', classes=r'''
class Account {
    private int balance;

    Account(int opening) {
        balance = opening;
    }

    void deposit(int amount) {
        balance += amount;
    }

    void withdraw(int amount) {
        if (amount > balance) {
            System.out.println("Insufficient balance");
        } else {
            balance -= amount;
        }
    }

    int getBalance() {
        return balance;
    }
}'''),
          bugs=2, hints=['Follow one deposit by hand. Does the balance go up?', 'When exactly should a withdrawal be refused?'],
          constraints='0 <= opening balance, amount <= 10^6'),
    debug(METHODS, 'The Bonus That Never Reached the Salary', 'Medium',
          'The principal announced a bonus of 1000 for every lab assistant. The accounts program has a method `addBonus` that adds it.\n\n'
          'Pay day came. Every salary slip shows the old salary. The method runs, the addition happens, and yet nothing changes. '
          'The lab assistants are not amused.\n\n**1 bug**, but you will need to touch more than one line to fix it. '
          'Think about what a method receives when you pass it an `int`.',
          'One integer: the salary.', '`Salary with bonus: ` and the new salary.',
          ['15000', '0', '999', '20000', '1'],
          r'''import java.util.*;

public class Main {
    static void addBonus(int salary) {
        salary = salary + 1000;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int salary = sc.nextInt();
        addBonus(salary);
        System.out.println("Salary with bonus: " + salary);
    }
}
''',
          r'''import java.util.*;

public class Main {
    static int addBonus(int salary) {
        return salary + 1000;
    }

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int salary = sc.nextInt();
        salary = addBonus(salary);
        System.out.println("Salary with bonus: " + salary);
    }
}
''',
          bugs=1, hints=['A method gets a copy of an int. Changing the copy does not change the original.',
                         'How can a method hand a result back to the code that called it?']),
]

MCQS = [
    mcq(CLS, 'What is the relationship between a class and an object?',
        ['A class is a blueprint; an object is an instance created from it', 'An object is a blueprint; a class is created from it',
         'They are two names for the same thing', 'A class is an object that has no methods'], 0,
        'A class describes fields and methods. Objects are created from it with `new`.'),
    mcq(CLS, 'What does the `new` operator do?',
        ['Allocates memory for an object and returns a reference to it', 'Declares a new variable name', 'Creates a new class',
         'Deletes the previous object'], 0,
        '`new` creates the object on the heap and calls its constructor; the result is a reference.'),
    mcq(CLS, 'What does this code print?', ['20 20', '10 20', '10 10', '20 10'], 0,
        '`b = a` copies the reference, so a and b refer to the same object.',
        snippet='class Box { int v; }\n...\nBox a = new Box();\na.v = 10;\nBox b = a;\nb.v = 20;\nSystem.out.println(a.v + " " + b.v);', difficulty='Medium'),
    mcq(CLS, 'When does an object become eligible for garbage collection?',
        ['When no reference to it remains', 'When the method that created it returns', 'When `delete` is called on it', 'When the program has run for one minute'], 0,
        'Java has no delete. The garbage collector reclaims objects that can no longer be reached.'),
    mcq(CLS, 'A field is declared `private`. From where can it be accessed directly?',
        ['Only inside the same class', 'Anywhere in the same package', 'From any subclass', 'From anywhere'], 0,
        'private members are visible only within their own class.'),
    mcq(CLS, 'A field is declared with no access modifier. From where can it be accessed?',
        ['From classes in the same package', 'Only inside the same class', 'From every class in the program', 'Only from subclasses'], 0,
        'No modifier means package-private (default) access.'),
    mcq(CTOR, 'Which statement about constructors is true?',
        ['A constructor has the same name as the class and no return type', 'A constructor must return void', 'A class can have only one constructor',
         'A constructor is called with the dot operator after the object exists'], 0,
        'Constructors have no return type, not even void, and can be overloaded.'),
    mcq(CTOR, 'A class has only the constructor `Student(String name)`. What happens with `new Student()`?',
        ['Compilation error', 'An object with name null is created', 'A runtime exception', 'The compiler adds the missing constructor'], 0,
        'The compiler supplies a default constructor only when the class declares no constructor at all.', difficulty='Medium'),
    mcq(CTOR, 'What does `this` refer to inside an instance method?',
        ['The object on which the method was called', 'The class itself', 'The superclass', 'The method'], 0,
        '`this` is a reference to the current object.'),
    mcq(CTOR, 'What is `this(10, 20);` at the start of a constructor?',
        ['A call to another constructor of the same class', 'A call to the superclass constructor', 'Creation of a second object', 'A compilation error'], 0,
        '`this(...)` calls another constructor of the same class and must be the first statement.'),
    mcq(METHODS, 'Which pair of methods is a valid overload?',
        ['int add(int a, int b) and double add(double a, double b)', 'int add(int a, int b) and double add(int a, int b)',
         'int add(int a, int b) and int add(int x, int y)', 'void add(int a) and int add(int a)'], 0,
        'Overloaded methods must differ in their parameter lists. A different return type or parameter names alone is not enough.',
        difficulty='Medium'),
    mcq(METHODS, 'What does this code print?', ['5', '15', '10', 'Compilation error'], 0,
        'A primitive is passed by value: the method changes only its own copy.',
        snippet='static void change(int x) { x = x + 10; }\n...\nint n = 5;\nchange(n);\nSystem.out.println(n);'),
    mcq(STATIC, 'What does this code print?', ['3', '1', '0', 'Compilation error'], 0,
        'count is static, so all three objects share and increase the same variable.',
        snippet='class Item {\n    static int count = 0;\n    Item() { count++; }\n}\n...\nnew Item(); new Item(); new Item();\nSystem.out.println(Item.count);'),
    mcq(STATIC, 'Why can a static method not use an instance field directly?',
        ['It is not called on any object, so there is no object whose field could be used', 'Static methods run before fields exist',
         'Instance fields are always private', 'It can; there is no such restriction'], 0,
        'A static method has no `this`. It needs an object reference to reach instance members.', difficulty='Medium'),
    mcq(STATIC, 'Which statement about a (non-static) inner class is true?',
        ['It can access the members of the outer class, including private ones', 'It cannot access any member of the outer class',
         'It must be declared public', 'It can be created without an outer object'], 0,
        'An inner class object is tied to an outer object and can use its members directly.', difficulty='Medium'),
    mcq(STATIC, 'How is a `static` nested class different from an inner class?',
        ['It can be created without an object of the outer class', 'It cannot have methods', 'It can access the instance fields of the outer class directly',
         'It must be private'], 0,
        'A static nested class is not tied to an outer object: `new Outer.Nested()` works on its own.', difficulty='Medium'),
    mcq(STATIC, 'How is a static method normally called?',
        ['With the class name, for example Math.sqrt(9)', 'Only through an object created with new', 'With the keyword static in front of the call',
         'It is called automatically when the class loads'], 0,
        'Static members belong to the class, so no object is needed.'),
]
