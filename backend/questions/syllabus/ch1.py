"""Chapter 1: Java fundamentals, data types, variables, constants, control statements."""
from .base import coding, debug, mcq, prog

BASICS, VARS, COND, LOOPS = 'Basic Java Programs', 'Variables and Operators', 'Conditional Statements', 'Loops'

PROBLEMS = [
    coding(VARS, 'Circle with a Constant', 'Easy',
           'A value that must never change is declared with `final`. Declare the constant `final double PI = 3.14159;` and read the '
           'radius `r` of a circle. Print its area and then its circumference, each rounded to 2 decimal places.',
           'One decimal number `r`.', 'Line 1: the area. Line 2: the circumference. Both with exactly 2 digits after the point.',
           ['5', '1', '2.5', '10', '0.1', '100'],
           prog(r'''
        final double PI = 3.14159;
        double r = sc.nextDouble();
        System.out.printf("%.2f%n", PI * r * r);
        System.out.printf("%.2f%n", 2 * PI * r);'''),
           constraints='0 < r <= 1000', explanation='Area = 3.14159 * 5 * 5 = 78.54 and circumference = 2 * 3.14159 * 5 = 31.42.'),
    coding(VARS, 'Celsius to Fahrenheit', 'Easy',
           'Read a temperature in Celsius and print it in Fahrenheit, rounded to 1 decimal place. Use `F = C * 9 / 5 + 32`.\n\n'
           'Think about the data type: with `int` variables `9 / 5` is `1`, not `1.8`.',
           'One decimal number: the temperature in Celsius.', 'The temperature in Fahrenheit with exactly 1 digit after the point.',
           ['37', '0', '100', '-40', '36.6', '21.5'],
           prog(r'''
        double c = sc.nextDouble();
        System.out.printf("%.1f%n", c * 9 / 5 + 32);'''),
           constraints='-273 <= C <= 1000', explanation='37 * 9 / 5 + 32 = 98.6'),
    coding(VARS, 'Character Neighbours', 'Easy',
           'A `char` is stored as a number, so you can do arithmetic on it. Read one character and print the character before it, '
           'the character itself and the character after it, separated by spaces. On the next line print its numeric code.',
           'One character (a letter or a digit, never the first or last of its range).',
           'Line 1: previous, same and next character separated by single spaces. Line 2: the numeric code of the character.',
           ['M', 'b', '5', 'Y', 'k'],
           prog(r'''
        char c = sc.next().charAt(0);
        System.out.println((char) (c - 1) + " " + c + " " + (char) (c + 1));
        System.out.println((int) c);'''),
           explanation='The code of M is 77. One less is L, one more is N.'),
    coding(COND, 'Grade Calculator', 'Easy',
           'Read the marks of a student (0 to 100) and print the grade using an else-if ladder:\n\n'
           '- 90 or more: `S`\n- 80 to 89: `A`\n- 70 to 79: `B`\n- 60 to 69: `C`\n- 40 to 59: `D`\n- below 40: `F`\n\n'
           'If the marks are below 0 or above 100 print `Invalid`.',
           'One integer: the marks.', 'The grade, or `Invalid`.',
           ['85', '90', '39', '100', '40', '-5', '101', '69', '70', '0'],
           prog(r'''
        int m = sc.nextInt();
        if (m < 0 || m > 100) System.out.println("Invalid");
        else if (m >= 90) System.out.println("S");
        else if (m >= 80) System.out.println("A");
        else if (m >= 70) System.out.println("B");
        else if (m >= 60) System.out.println("C");
        else if (m >= 40) System.out.println("D");
        else System.out.println("F");'''),
           constraints='-1000 <= marks <= 1000', explanation='85 is between 80 and 89, so the grade is A.'),
    coding(COND, 'Day of the Week', 'Easy',
           'Read a number from 1 to 7 and print the day of the week using a `switch` statement: 1 is `Monday`, 2 is `Tuesday` and so on '
           'up to 7, which is `Sunday`. For any other number print `Invalid day`.',
           'One integer.', 'The name of the day, or `Invalid day`.',
           ['3', '1', '7', '0', '8', '5', '6'],
           prog(r'''
        int d = sc.nextInt();
        switch (d) {
            case 1: System.out.println("Monday"); break;
            case 2: System.out.println("Tuesday"); break;
            case 3: System.out.println("Wednesday"); break;
            case 4: System.out.println("Thursday"); break;
            case 5: System.out.println("Friday"); break;
            case 6: System.out.println("Saturday"); break;
            case 7: System.out.println("Sunday"); break;
            default: System.out.println("Invalid day");
        }'''),
           explanation='Day 3 is Wednesday.'),
    coding(COND, 'Leap Year', 'Easy',
           'Read a year and print `Leap year` or `Not a leap year`.\n\nA year is a leap year if it is divisible by 4, except that years '
           'divisible by 100 are not leap years unless they are also divisible by 400.',
           'One integer: the year.', '`Leap year` or `Not a leap year`.',
           ['2024', '2023', '1900', '2000', '2100', '1996', '2400'],
           prog(r'''
        int y = sc.nextInt();
        if ((y % 4 == 0 && y % 100 != 0) || y % 400 == 0) System.out.println("Leap year");
        else System.out.println("Not a leap year");'''),
           constraints='1 <= year <= 9999', explanation='2024 is divisible by 4 and not by 100.'),
    coding(LOOPS, 'Multiplication Table', 'Easy',
           'Read an integer `n` and print its multiplication table from 1 to 10, one line for each, exactly in this form: `7 x 3 = 21`.',
           'One integer `n`.', 'Ten lines.',
           ['7', '1', '12', '0', '-3', '25'],
           prog(r'''
        int n = sc.nextInt();
        for (int i = 1; i <= 10; i++) {
            System.out.println(n + " x " + i + " = " + (n * i));
        }'''),
           constraints='-1000 <= n <= 1000'),
    coding(LOOPS, 'Fibonacci Series', 'Easy',
           'Read `n` and print the first `n` terms of the Fibonacci series on one line, separated by single spaces. '
           'The series starts `0 1 1 2 3 5 8 ...`: every term is the sum of the two before it.',
           'One integer `n`.', 'The first `n` terms separated by spaces.',
           ['7', '1', '2', '10', '20', '45'],
           prog(r'''
        int n = sc.nextInt();
        long a = 0, b = 1;
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < n; i++) {
            if (i > 0) out.append(' ');
            out.append(a);
            long next = a + b;
            a = b;
            b = next;
        }
        System.out.println(out);'''),
           constraints='1 <= n <= 45'),
    coding(LOOPS, 'Count the Primes', 'Medium',
           'Read `n` and print how many prime numbers there are from 1 to `n` (inclusive). A prime number is greater than 1 and is '
           'divisible only by 1 and itself. Use nested loops, and `break` out of the inner loop as soon as a divisor is found.',
           'One integer `n`.', 'One integer: the count of primes.',
           ['10', '1', '2', '100', '1000', '30', '5000'],
           prog(r'''
        int n = sc.nextInt(), count = 0;
        for (int i = 2; i <= n; i++) {
            boolean prime = true;
            for (int d = 2; d * d <= i; d++) {
                if (i % d == 0) { prime = false; break; }
            }
            if (prime) count++;
        }
        System.out.println(count);'''),
           constraints='1 <= n <= 5000', explanation='The primes up to 10 are 2, 3, 5 and 7.'),

    debug(VARS, 'The Batting Average That Lost Its Decimals', 'Easy',
          'The college cricket team built a tiny program to print a batter\'s average: total runs divided by the number of innings, '
          'with 2 decimal places.\n\nThe captain scored 250 runs in 4 innings and expected `62.50`. The program proudly printed '
          '`62.00`. The scorer says the laptop is broken. The laptop says the code is broken. **The laptop is right.**\n\n'
          'Find the bug and fix it. Do not rewrite the program.',
          'Two integers: total runs and number of innings.', 'The average with exactly 2 digits after the point.',
          ['250 4', '100 4', '7 2', '1 3', '999 7', '50 8'],
          prog(r'''
        int runs = sc.nextInt();
        int innings = sc.nextInt();
        double average = runs / innings;
        System.out.printf("%.2f%n", average);'''),
          prog(r'''
        int runs = sc.nextInt();
        int innings = sc.nextInt();
        double average = (double) runs / innings;
        System.out.printf("%.2f%n", average);'''),
          bugs=1, hints=['What is the result of dividing one int by another int?',
                         'The decimals are lost before the value is stored in the double variable.'],
          constraints='0 <= runs <= 10^5, 1 <= innings <= 1000'),
    debug(COND, 'The Canteen Discount That Never Comes', 'Easy',
          'The canteen announced an offer:\n\n- bill of 1000 or more: **20% off**\n- bill of 500 or more: **10% off**\n- otherwise: no discount\n\n'
          'Students who spend 1000 are furious: they only get 10% off. And a student who spent exactly 500 got nothing at all.\n\n'
          'The canteen owner swears the program is correct. It has **2 bugs**. Find them before lunch break ends.',
          'One integer: the bill amount.', 'One integer: the amount to pay after the discount (discount = bill * percent / 100).',
          ['1000', '500', '499', '2000', '750', '1001', '999', '0'],
          prog(r'''
        int bill = sc.nextInt();
        int percent = 0;
        if (bill > 500) {
            percent = 10;
        } else if (bill > 1000) {
            percent = 20;
        }
        int discount = bill * percent / 100;
        System.out.println(bill - discount);'''),
          prog(r'''
        int bill = sc.nextInt();
        int percent = 0;
        if (bill >= 1000) {
            percent = 20;
        } else if (bill >= 500) {
            percent = 10;
        }
        int discount = bill * percent / 100;
        System.out.println(bill - discount);'''),
          bugs=2, hints=['In an else-if ladder only the first true condition runs. Which condition does a bill of 1000 meet first?',
                         '"500 or more" includes exactly 500.'],
          constraints='0 <= bill <= 10^6', explanation='A bill of 1000 gets 20% off: 1000 - 200 = 800.'),
    debug(LOOPS, 'The Rocket That Launches Too Early', 'Easy',
          'The space club wrote a countdown for their model rocket. For `n = 3` the screen must show:\n\n```\n3\n2\n1\nLiftoff!\n```\n\n'
          'On launch day it skipped the first number, never said 1, and shouted "Liftoff!" again and again. The rocket is still on '
          'the ground and the whole club is embarrassed.\n\nThere are **3 bugs**. Fix the countdown.',
          'One integer `n`.', 'The numbers from `n` down to 1, one on each line, then `Liftoff!`.',
          ['3', '1', '5', '10', '2'],
          prog(r'''
        int n = sc.nextInt();
        for (int i = n - 1; i > 1; i--) {
            System.out.println(i);
            System.out.println("Liftoff!");
        }'''),
          prog(r'''
        int n = sc.nextInt();
        for (int i = n; i >= 1; i--) {
            System.out.println(i);
        }
        System.out.println("Liftoff!");'''),
          bugs=3, hints=['Where does the loop start? Where should it start?', 'Should the loop stop before 1 or after 1?',
                         'A statement inside the loop body runs once for every number.'],
          constraints='1 <= n <= 100'),
    debug(LOOPS, 'The Piggy Bank That Cannot Add', 'Medium',
          'Asha drops a coin into her piggy bank every day. The program reads how many days she saved, then the coin for each day, '
          'and prints the total and the biggest coin.\n\nShe saved `5 10 2 20 1` and expected a total of `38` with a biggest coin of `20`. '
          'The program says the total is `33` and the biggest coin is `1`. Asha suspects her brother. It is not her brother.\n\n'
          'There are **3 bugs**.',
          'Line 1: an integer `n`. Line 2: `n` integers, the coins.', 'Line 1: `Total: ` and the sum. Line 2: `Biggest: ` and the largest coin.',
          ['5\n5 10 2 20 1', '1\n7', '3\n1 1 1', '4\n50 20 10 5', '6\n1 2 3 4 5 6', '2\n9 100'],
          prog(r'''
        int n = sc.nextInt();
        int total = 0;
        int biggest = 0;
        for (int i = 1; i < n; i++) {
            int coin = sc.nextInt();
            total = coin;
            if (coin < biggest) {
                biggest = coin;
            }
        }
        System.out.println("Total: " + total);
        System.out.println("Biggest: " + biggest);'''),
          prog(r'''
        int n = sc.nextInt();
        int total = 0;
        int biggest = 0;
        for (int i = 0; i < n; i++) {
            int coin = sc.nextInt();
            total += coin;
            if (coin > biggest) {
                biggest = coin;
            }
        }
        System.out.println("Total: " + total);
        System.out.println("Biggest: " + biggest);'''),
          bugs=3, hints=['Count how many times the loop runs when n is 5.', 'Is the total being added to, or replaced?',
                         'Read the comparison aloud: when should "biggest" change?'],
          constraints='1 <= n <= 100, 1 <= coin <= 1000'),
]

MCQS = [
    mcq(BASICS, 'Who led the team that created Java at Sun Microsystems?',
        ['James Gosling', 'Dennis Ritchie', 'Bjarne Stroustrup', 'Guido van Rossum'], 0,
        'James Gosling led the team at Sun Microsystems. Java was released in 1995.'),
    mcq(BASICS, 'What was Java originally called?', ['Oak', 'Pine', 'Green', 'Coffee'], 0,
        'The language was first named Oak and was renamed Java before its release.'),
    mcq(BASICS, 'What does the Java compiler (`javac`) produce from a `.java` file?',
        ['Bytecode in a .class file', 'Machine code in an .exe file', 'Assembly code', 'An HTML page'], 0,
        'javac produces bytecode, stored in .class files, which the Java Virtual Machine executes.'),
    mcq(BASICS, 'Why can the same compiled Java program run on Windows, Linux and macOS?',
        ['Bytecode is executed by the JVM, and every platform has its own JVM', 'Java programs are compiled again automatically on every computer',
         'Java programs contain machine code for all platforms', 'Java only runs inside a web browser'], 0,
        'This is "write once, run anywhere": the bytecode is the same everywhere, only the JVM differs.'),
    mcq(BASICS, 'Which of these is NOT one of the Java buzzwords?',
        ['Pointer-based', 'Robust', 'Object-oriented', 'Architecture-neutral'], 0,
        'The buzzwords include simple, secure, portable, object-oriented, robust, multithreaded, architecture-neutral, interpreted, '
        'high performance, distributed and dynamic. Java deliberately has no pointers.'),
    mcq(BASICS, 'Which statement about the JDK, JRE and JVM is correct?',
        ['The JDK contains the JRE, and the JRE contains the JVM', 'The JVM contains the JDK', 'The JRE contains the compiler javac',
         'The JDK is only needed to run programs, not to write them'], 0,
        'The JDK is the development kit (compiler and tools) and includes everything needed to run programs.'),
    mcq(BASICS, 'A file contains `public class Student { ... }`. What must the file be called?',
        ['Student.java', 'student.java', 'Main.java', 'Any name ending in .java'], 0,
        'A public class must be in a file with exactly the same name, including capital letters.'),
    mcq(VARS, 'Which of these is a valid Java identifier?', ['_total2', '2total', 'total-2', 'class'], 0,
        'Identifiers may contain letters, digits, _ and $, cannot start with a digit and cannot be a keyword.'),
    mcq(VARS, 'What happens when this line is compiled?', ['Compilation error', 'f becomes 3.14', 'f becomes 3', 'f becomes 3.140000'], 0,
        'The literal 3.14 is a double. Storing it in a float needs `3.14f` or a cast.', snippet='float f = 3.14;'),
    mcq(VARS, 'Which keyword makes a variable a constant?', ['final', 'const', 'static', 'constant'], 0,
        '`final` means the variable can be assigned only once. `const` is reserved but not used in Java.'),
    mcq(VARS, 'How many bits does a `char` use in Java, and why?',
        ['16 bits, because it stores a Unicode character', '8 bits, because it stores an ASCII character', '32 bits, like an int', '1 bit'], 0,
        'Java characters are 16-bit Unicode values.'),
    mcq(VARS, 'Which conversion happens automatically, without a cast?', ['int to double', 'double to int', 'long to int', 'int to byte'], 0,
        'Widening conversions (to a larger type) are automatic. Narrowing needs an explicit cast.'),
    mcq(COND, 'What does this code print?', ['TwoThree', 'Two', 'OneTwoThree', 'Three'], 0,
        'There is no break after case 2, so execution falls through into case 3.',
        snippet='int x = 2;\nswitch (x) {\n    case 1: System.out.print("One");\n    case 2: System.out.print("Two");\n'
                '    case 3: System.out.print("Three"); break;\n    default: System.out.print("None");\n}', difficulty='Medium'),
    mcq(COND, 'What is the value of `result`?', ['"Pass"', '"Fail"', 'true', 'Compilation error'], 0,
        'The ternary operator picks the first value when the condition is true: 45 >= 40.',
        snippet='int marks = 45;\nString result = marks >= 40 ? "Pass" : "Fail";'),
    mcq(LOOPS, 'Which loop always executes its body at least once?', ['do-while', 'while', 'for', 'for-each'], 0,
        'A do-while loop checks its condition after the body.'),
    mcq(LOOPS, 'How many times is `Hi` printed?', ['3', '4', '5', '2'], 0,
        'i takes the values 0, 2 and 4. The loop stops when i becomes 6.',
        snippet='for (int i = 0; i < 5; i += 2) {\n    System.out.println("Hi");\n}'),
    mcq(LOOPS, 'What does this code print?', ['1 2 4 5', '1 2', '1 2 3 4 5', '3'], 0,
        '`continue` skips the rest of the body for i = 3 and carries on with the next value.',
        snippet='for (int i = 1; i <= 5; i++) {\n    if (i == 3) continue;\n    System.out.print(i + " ");\n}'),
]
