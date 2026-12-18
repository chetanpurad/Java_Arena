"""Chapter 4: inheritance, super, multilevel hierarchies, overriding, abstract classes, final, the Object class."""
from .base import coding, debug, mcq, prog

INH, POLY = 'Inheritance', 'Polymorphism'

PROBLEMS = [
    coding(INH, 'Employee and Manager', 'Easy',
           'Create a class `Employee` with the fields `name` and `salary` and a constructor that sets them. Create a class `Manager` '
           'that `extends Employee`, adds a field `bonus`, and calls the superclass constructor with `super(name, salary)`.\n\n'
           'Read a name, a salary and a bonus, create a `Manager` and print the details.',
           'A name (one word), a salary and a bonus.', 'Line 1: `Name: ` and the name. Line 2: `Total pay: ` and salary + bonus.',
           ['Asha 50000 8000', 'Ravi 0 0', 'Meera 30000 0', 'Kiran 1 1', 'Zoya 99999 1'],
           prog(r'''
        Manager m = new Manager(sc.next(), sc.nextInt(), sc.nextInt());
        System.out.println("Name: " + m.name);
        System.out.println("Total pay: " + (m.salary + m.bonus));''', classes=r'''
class Employee {
    String name;
    int salary;

    Employee(String name, int salary) {
        this.name = name;
        this.salary = salary;
    }
}

class Manager extends Employee {
    int bonus;

    Manager(String name, int salary, int bonus) {
        super(name, salary);
        this.bonus = bonus;
    }
}'''),
           constraints='0 <= salary, bonus <= 10^6'),
    coding(INH, 'Three Generations', 'Medium',
           'Build a multilevel hierarchy: `Vehicle`, then `Car extends Vehicle`, then `ElectricCar extends Car`.\n\n'
           'Each class has a constructor that prints one line: `Vehicle created`, `Car created`, `ElectricCar created`. '
           '`Vehicle` stores a `name`; `ElectricCar` stores a `range` in kilometres and has a method `describe()` that prints '
           '`name runs range km per charge`.\n\nRead a name and a range, create one `ElectricCar` and call `describe()`. '
           'Notice the order in which the constructors run.',
           'A name (one word) and an integer.', 'Four lines.',
           ['Nexon 465', 'Tiago 250', 'Comet 230', 'X 0'],
           prog(r'''
        ElectricCar car = new ElectricCar(sc.next(), sc.nextInt());
        car.describe();''', classes=r'''
class Vehicle {
    String name;

    Vehicle(String name) {
        this.name = name;
        System.out.println("Vehicle created");
    }
}

class Car extends Vehicle {
    Car(String name) {
        super(name);
        System.out.println("Car created");
    }
}

class ElectricCar extends Car {
    int range;

    ElectricCar(String name, int range) {
        super(name);
        this.range = range;
        System.out.println("ElectricCar created");
    }

    void describe() {
        System.out.println(name + " runs " + range + " km per charge");
    }
}'''),
           explanation='The superclass constructor always finishes before the subclass constructor continues.'),
    coding(INH, 'Person and Student with super', 'Medium',
           'Create a class `Person` with a field `name` and a method `describe()` that returns `Name: ` followed by the name.\n\n'
           'Create `Student extends Person` with a field `roll`. Override `describe()` so that it returns the text from the superclass '
           'followed by `, Roll: ` and the roll number. Get the first part by calling `super.describe()`; do not build it again.\n\n'
           'Read a name and a roll number and print `describe()` of a `Student`.',
           'A name (one word) and an integer.', 'One line: `Name: name, Roll: roll`',
           ['Asha 12', 'Ravi 1', 'Meera 100', 'Z 7'],
           prog(r'''
        Student s = new Student(sc.next(), sc.nextInt());
        System.out.println(s.describe());''', classes=r'''
class Person {
    String name;

    Person(String name) {
        this.name = name;
    }

    String describe() {
        return "Name: " + name;
    }
}

class Student extends Person {
    int roll;

    Student(String name, int roll) {
        super(name);
        this.roll = roll;
    }

    @Override
    String describe() {
        return super.describe() + ", Roll: " + roll;
    }
}'''),
           ),
    coding(POLY, 'Animal Sounds', 'Easy',
           'Create a class `Animal` with a method `sound()` that returns `...`. Create the subclasses `Dog`, `Cat` and `Cow` that override '
           '`sound()` to return `Woof`, `Meow` and `Moo`.\n\nRead `n` animal names. Store each new object in a variable of type `Animal` '
           '(a superclass reference) and print its sound. Any other name is a plain `Animal`.',
           'Line 1: `n`. Line 2: `n` words.', '`n` lines: the sound of each animal.',
           ['3\nDog Cat Cow', '1\nLion', '5\nCow Cow Dog Fish Cat', '2\nCat Dog', '4\nDog Dog Dog Dog'],
           prog(r'''
        int n = sc.nextInt();
        for (int i = 0; i < n; i++) {
            String kind = sc.next();
            Animal a;
            if (kind.equals("Dog")) a = new Dog();
            else if (kind.equals("Cat")) a = new Cat();
            else if (kind.equals("Cow")) a = new Cow();
            else a = new Animal();
            System.out.println(a.sound());
        }''', classes=r'''
class Animal {
    String sound() {
        return "...";
    }
}

class Dog extends Animal {
    @Override
    String sound() {
        return "Woof";
    }
}

class Cat extends Animal {
    @Override
    String sound() {
        return "Meow";
    }
}

class Cow extends Animal {
    @Override
    String sound() {
        return "Moo";
    }
}'''),
           constraints='1 <= n <= 50'),
    coding(POLY, 'Abstract Shapes', 'Medium',
           'Create an `abstract class Shape` with an abstract method `double area()`. Create the subclasses `Circle` (radius), '
           '`Rectangle` (length, breadth) and `Triangle` (base, height) that implement it. Use `Math.PI` for the circle.\n\n'
           'Read `n` shapes, each as `C radius`, `R length breadth` or `T base height`. Store them in a `Shape[]` array, then print the '
           'area of each with 2 decimal places, and finally `Largest: ` with the largest area.',
           'Line 1: `n`. Next `n` lines: a shape.', '`n` lines with the areas, then the largest.',
           ['3\nC 1\nR 2 3\nT 4 5', '1\nR 10 10', '2\nT 3 3\nC 2.5', '4\nC 10\nR 1 1\nT 1 1\nR 20 15', '2\nC 0.5\nT 0.5 0.5'],
           prog(r'''
        int n = sc.nextInt();
        Shape[] shapes = new Shape[n];
        for (int i = 0; i < n; i++) {
            String kind = sc.next();
            if (kind.equals("C")) shapes[i] = new Circle(sc.nextDouble());
            else if (kind.equals("R")) shapes[i] = new Rectangle(sc.nextDouble(), sc.nextDouble());
            else shapes[i] = new Triangle(sc.nextDouble(), sc.nextDouble());
        }
        double largest = 0;
        for (Shape s : shapes) {
            System.out.printf("%.2f%n", s.area());
            largest = Math.max(largest, s.area());
        }
        System.out.printf("Largest: %.2f%n", largest);''', classes=r'''
abstract class Shape {
    abstract double area();
}

class Circle extends Shape {
    double radius;

    Circle(double radius) {
        this.radius = radius;
    }

    double area() {
        return Math.PI * radius * radius;
    }
}

class Rectangle extends Shape {
    double length, breadth;

    Rectangle(double length, double breadth) {
        this.length = length;
        this.breadth = breadth;
    }

    double area() {
        return length * breadth;
    }
}

class Triangle extends Shape {
    double base, height;

    Triangle(double base, double height) {
        this.base = base;
        this.height = height;
    }

    double area() {
        return 0.5 * base * height;
    }
}'''),
           constraints='1 <= n <= 50, all measurements are between 0.1 and 1000'),
    coding(POLY, 'Points That Know Themselves', 'Medium',
           'Every class inherits `toString()` and `equals()` from `Object`. Create a class `Point` with `x` and `y` and override both:\n\n'
           '- `toString()` returns the point as `(x, y)`\n- `equals(Object other)` returns `true` when both coordinates match\n\n'
           'Read two points. Print each point with `System.out.println(point)`, then `Equal` or `Not equal`.',
           'Line 1: `x1 y1`. Line 2: `x2 y2`.', 'Three lines.',
           ['1 2\n1 2', '1 2\n2 1', '0 0\n0 0', '-5 7\n-5 8', '100 100\n100 100'],
           prog(r'''
        Point a = new Point(sc.nextInt(), sc.nextInt());
        Point b = new Point(sc.nextInt(), sc.nextInt());
        System.out.println(a);
        System.out.println(b);
        System.out.println(a.equals(b) ? "Equal" : "Not equal");''', classes=r'''
class Point {
    int x, y;

    Point(int x, int y) {
        this.x = x;
        this.y = y;
    }

    @Override
    public String toString() {
        return "(" + x + ", " + y + ")";
    }

    @Override
    public boolean equals(Object other) {
        if (!(other instanceof Point)) return false;
        Point p = (Point) other;
        return x == p.x && y == p.y;
    }
}'''),
           ),

    debug(INH, 'The Manager Who Earns Less Than the Intern', 'Medium',
          'Payroll is calculated through an `Employee` reference, so the same code pays everyone. A manager\'s pay is salary plus bonus.\n\n'
          'This month the manager with a salary of 50000 and a bonus of 8000 received a slip that says **0**. '
          'The intern received 5000 and bought everyone tea.\n\nThe manager would like a word with whoever wrote this. **2 bugs.**',
          'A name (one word), a salary and a bonus.', 'One line: `name earns pay`',
          ['Asha 50000 8000', 'Ravi 0 0', 'Meera 30000 1', 'Kiran 1 99'],
          prog(r'''
        Employee e = new Manager(sc.next(), sc.nextInt(), sc.nextInt());
        System.out.println(e.name + " earns " + e.pay());''', classes=r'''
class Employee {
    String name;
    int salary;

    Employee(String name, int salary) {
        this.name = name;
        this.salary = salary;
    }

    int pay() {
        return salary;
    }
}

class Manager extends Employee {
    int bonus;

    Manager(String name, int salary, int bonus) {
        super(name, 0);
        this.bonus = bonus;
    }

    int pay(int extra) {
        return salary + bonus;
    }
}'''),
          prog(r'''
        Employee e = new Manager(sc.next(), sc.nextInt(), sc.nextInt());
        System.out.println(e.name + " earns " + e.pay());''', classes=r'''
class Employee {
    String name;
    int salary;

    Employee(String name, int salary) {
        this.name = name;
        this.salary = salary;
    }

    int pay() {
        return salary;
    }
}

class Manager extends Employee {
    int bonus;

    Manager(String name, int salary, int bonus) {
        super(name, salary);
        this.bonus = bonus;
    }

    @Override
    int pay() {
        return salary + bonus;
    }
}'''),
          bugs=2, hints=['What does the Manager constructor hand to the Employee constructor?',
                         'To override a method, the name and the parameter list must match exactly. Compare the two pay methods.']),
    debug(POLY, 'The Zoo Where Every Animal Says Nothing', 'Medium',
          'The zoo installed talking signboards. Press the button at the dog enclosure and it should say `Woof`; cat, `Meow`; cow, `Moo`.\n\n'
          'On opening day the dog said `...`. The cat said `...`. Only the cow said `Moo`, and now thinks it is the cleverest animal in the zoo.\n\n'
          'The subclasses look fine at first glance. Look again, slowly. **2 bugs.** (Tip: writing `@Override` above a method makes the '
          'compiler check it for you.)',
          'Line 1: `n`. Line 2: `n` words, each `Dog`, `Cat` or `Cow`.', '`n` lines: the sound of each animal.',
          ['3\nDog Cat Cow', '1\nDog', '1\nCat', '4\nCow Cat Dog Cat'],
          prog(r'''
        int n = sc.nextInt();
        for (int i = 0; i < n; i++) {
            String kind = sc.next();
            Animal a;
            if (kind.equals("Dog")) {
                a = new Dog();
            } else if (kind.equals("Cat")) {
                a = new Cat();
            } else {
                a = new Cow();
            }
            System.out.println(a.sound());
        }''', classes=r'''
class Animal {
    String sound() {
        return "...";
    }
}

class Dog extends Animal {
    String Sound() {
        return "Woof";
    }
}

class Cat extends Animal {
    String sound(String mood) {
        return "Meow";
    }
}

class Cow extends Animal {
    String sound() {
        return "Moo";
    }
}'''),
          prog(r'''
        int n = sc.nextInt();
        for (int i = 0; i < n; i++) {
            String kind = sc.next();
            Animal a;
            if (kind.equals("Dog")) {
                a = new Dog();
            } else if (kind.equals("Cat")) {
                a = new Cat();
            } else {
                a = new Cow();
            }
            System.out.println(a.sound());
        }''', classes=r'''
class Animal {
    String sound() {
        return "...";
    }
}

class Dog extends Animal {
    @Override
    String sound() {
        return "Woof";
    }
}

class Cat extends Animal {
    @Override
    String sound() {
        return "Meow";
    }
}

class Cow extends Animal {
    @Override
    String sound() {
        return "Moo";
    }
}'''),
          bugs=2, hints=['Java is case-sensitive: sound and Sound are two different methods.',
                         'A method with a different parameter list is an overload, not an override.']),
    debug(POLY, 'The Register That Cannot Recognise Twins', 'Hard',
          'Students tap their ID card at the lab door. Some tap twice "to be safe". The register should count each student once: '
          'two taps with the same roll number are the same student.\n\nYesterday 30 students attended and the register reported 47. '
          'The lab in-charge has ordered 17 extra chairs.\n\nThe list uses `contains`, which asks each object "are you equal to this one?". '
          'The class does have an equals method... or does it? **1 bug.**',
          'Line 1: `n`. Next `n` lines: a roll number and a name.', 'One line: `Present: ` and the number of different students.',
          ['5\n1 Asha\n2 Ravi\n1 Asha\n3 Meera\n2 Ravi', '1\n7 Zoya', '3\n4 A\n4 A\n4 A', '4\n1 A\n2 B\n3 C\n4 D', '2\n9 Kiran\n9 Kiran'],
          prog(r'''
        int n = sc.nextInt();
        ArrayList<Student> present = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            Student s = new Student(sc.nextInt(), sc.next());
            if (!present.contains(s)) {
                present.add(s);
            }
        }
        System.out.println("Present: " + present.size());''', classes=r'''
class Student {
    int roll;
    String name;

    Student(int roll, String name) {
        this.roll = roll;
        this.name = name;
    }

    public boolean equals(Student other) {
        return roll == other.roll;
    }
}'''),
          prog(r'''
        int n = sc.nextInt();
        ArrayList<Student> present = new ArrayList<>();
        for (int i = 0; i < n; i++) {
            Student s = new Student(sc.nextInt(), sc.next());
            if (!present.contains(s)) {
                present.add(s);
            }
        }
        System.out.println("Present: " + present.size());''', classes=r'''
class Student {
    int roll;
    String name;

    Student(int roll, String name) {
        this.roll = roll;
        this.name = name;
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof Student && roll == ((Student) other).roll;
    }
}'''),
          bugs=1, hints=['The method inherited from Object is equals(Object). What is the parameter type here?',
                         'Add @Override above the method and read what the compiler says.'],
          constraints='1 <= n <= 100'),
]

MCQS = [
    mcq(INH, 'Which keyword makes one class inherit from another?', ['extends', 'implements', 'inherits', 'super'], 0,
        '`class Car extends Vehicle` makes Car a subclass of Vehicle.'),
    mcq(INH, 'How many classes can a Java class extend directly?', ['Exactly one', 'At most two', 'Any number', 'None'], 0,
        'Java does not support multiple inheritance of classes. A class can implement many interfaces, though.'),
    mcq(INH, 'What does this code print?', ['A B', 'B A', 'B', 'A'], 0,
        'The superclass constructor runs first, then the subclass constructor.',
        snippet='class A { A() { System.out.print("A "); } }\nclass B extends A { B() { System.out.print("B"); } }\n...\nnew B();'),
    mcq(INH, 'Where must a call to `super(...)` appear in a constructor?',
        ['As the first statement', 'As the last statement', 'Anywhere in the constructor', 'Outside the constructor'], 0,
        'The superclass part of the object must be built before the subclass constructor does anything else.'),
    mcq(INH, 'A superclass has a `private` field. Which statement is true for its subclass?',
        ['The field exists in the object, but the subclass cannot access it directly', 'The subclass can read but not change it',
         'The subclass can access it like its own field', 'The field does not exist in subclass objects'], 0,
        'private members are not accessible outside their class. The subclass uses public or protected methods instead.', difficulty='Medium'),
    mcq(INH, 'Which class is the superclass of every Java class?', ['Object', 'Class', 'Main', 'System'], 0,
        'Every class extends java.lang.Object, directly or indirectly.'),
    mcq(POLY, 'What does this code print?', ['Dog', 'Animal', 'Compilation error', 'Animal Dog'], 0,
        'The method that runs is chosen by the type of the object (Dog), not the type of the reference (Animal).',
        snippet='class Animal { void show() { System.out.print("Animal"); } }\nclass Dog extends Animal { void show() { System.out.print("Dog"); } }\n'
                '...\nAnimal a = new Dog();\na.show();', difficulty='Medium'),
    mcq(POLY, '`Animal a = new Dog();` and `Dog` has an extra method `fetch()` that `Animal` does not have. What about `a.fetch();`?',
        ['Compilation error', 'It runs fetch() of Dog', 'It throws an exception at run time', 'It does nothing'], 0,
        'Through an Animal reference only the members declared in Animal can be used.', difficulty='Medium'),
    mcq(POLY, 'Which statement about an abstract class is true?',
        ['It cannot be instantiated with new', 'It cannot have constructors', 'It cannot have any method with a body', 'It cannot be extended'], 0,
        'An abstract class may have constructors, fields and ordinary methods, but objects are created only from its concrete subclasses.'),
    mcq(POLY, 'What is the effect of `final` on a method?', ['It cannot be overridden', 'It cannot be called', 'It cannot be overloaded', 'It must be static'], 0,
        'A final method keeps its implementation in all subclasses.'),
    mcq(POLY, 'What is the effect of `final` on a class?', ['It cannot be extended', 'It cannot have objects', 'All its fields become constants', 'It cannot have methods'], 0,
        'A final class, such as String, cannot have subclasses.'),
    mcq(POLY, 'What is the difference between overloading and overriding?',
        ['Overloading: same name, different parameters. Overriding: a subclass replaces an inherited method with the same signature',
         'Overloading happens in subclasses; overriding in the same class', 'They are the same', 'Overriding changes only the return type'], 0,
        'Overloading is resolved at compile time; overriding at run time.'),
    mcq(POLY, 'What does `System.out.println(obj)` print for an object whose class does not override `toString()`?',
        ['The class name, @ and a hash code', 'The values of all its fields', 'null', 'Nothing'], 0,
        'Object.toString() returns something like Point@1b6d3586. Override it to print something useful.'),
]
