"""
Starter coding challenges for two topics:
  * "Reading User Inputs" - every common way of reading input with Scanner
    (int, long, double, float, char, word, full line, boolean, several values, mixed types).
  * "Type Casting" - widening and narrowing conversions, char <-> int, String <-> number.

Expected outputs are computed here from the inputs. `solution` is a reference answer used only
to verify the problems in the sandbox; it is never stored in the database or shown to students.
"""
import struct

from .starter_operators import _wrap

INPUTS_TOPIC = dict(
    title='Reading User Inputs', difficulty='Beginner', estimated_minutes=60,
    description='Reading numbers, characters, words, whole lines and booleans from the user with Scanner.',
    objectives=['Read int, long, float and double values', 'Read a character, a word and a full line',
                'Read several values and mixed types', 'Avoid the nextInt() / nextLine() trap'],
)
OLD_INPUTS_TITLE = 'Reading Input'          # earlier name of the same topic
INPUTS_PARENT = 'Basic Java Programs'

CASTING_TOPIC = dict(
    title='Type Casting', difficulty='Beginner', estimated_minutes=60,
    description='Converting between data types: widening, narrowing, char and int, String and numbers.',
    objectives=['Tell implicit (widening) from explicit (narrowing) casting', 'Convert between char and int',
                'Convert between String and numeric types', 'Predict what is lost in a narrowing cast'],
)


def f32(x):
    """The value a Java float actually holds."""
    return struct.unpack('f', struct.pack('f', x))[0]


def to_byte(n):
    return ((n + 128) % 256) - 128


INPUT_PROBLEMS = [
    dict(
        title='Read an Integer', difficulty='Easy', marks=5,
        description='Read one integer using `nextInt()` and print it in the form `You entered: <number>`.',
        input_format='A single integer `n`.', output_format='`You entered: n`', constraints='-10^9 <= n <= 10^9',
        explanation='The program reads 25 and prints it back with the label.',
        inputs=[('25',), ('0',), ('-7',), ('1000000000',), ('-999999999',)],
        solve=lambda s: [f'You entered: {int(s)}'],
        solution=_wrap('        int n = sc.nextInt();\n        System.out.println("You entered: " + n);'),
    ),
    dict(
        title='Read a Long', difficulty='Easy', marks=5,
        description='Some numbers are too big for `int`. Read one whole number using `nextLong()` and print the number that comes after it (`n + 1`).',
        input_format='A single integer `n`.', output_format='The value `n + 1`.', constraints='0 <= n <= 9 x 10^18',
        explanation='9876543210 does not fit in an int, so it must be read as a long. The next number is 9876543211.',
        inputs=[('9876543210',), ('0',), ('2147483647',), ('9000000000000000000',), ('123456789012',)],
        solve=lambda s: [str(int(s) + 1)],
        solution=_wrap('        long n = sc.nextLong();\n        System.out.println(n + 1);'),
    ),
    dict(
        title='Read a Double', difficulty='Easy', marks=5,
        description='Read a decimal number using `nextDouble()` and print it rounded to exactly two decimal places.\n\n'
                    'Hint: `System.out.printf("%.2f%n", value);`',
        input_format='A single decimal number `d`.', output_format='`d` with exactly two digits after the decimal point.',
        constraints='-10^6 <= d <= 10^6',
        explanation='3.14159 rounded to two decimal places is 3.14.',
        inputs=[('3.14159',), ('2.5',), ('100',), ('-0.4567',), ('99999.991',)],
        solve=lambda s: [f'{float(s):.2f}'],
        solution=_wrap('        double d = sc.nextDouble();\n        System.out.printf("%.2f%n", d);'),
    ),
    dict(
        title='Read a Float', difficulty='Easy', marks=5,
        description='Read a decimal number into a `float` variable using `nextFloat()` and print it with exactly one decimal place.',
        input_format='A single decimal number `f`.', output_format='`f` with exactly one digit after the decimal point.',
        constraints='0 <= f <= 10^4',
        explanation='36.62 printed with one decimal place is 36.6.',
        inputs=[('36.62',), ('5',), ('0.44',), ('1234.58',), ('98.71',)],
        solve=lambda s: [f'{f32(float(s)):.1f}'],
        solution=_wrap('        float f = sc.nextFloat();\n        System.out.printf("%.1f%n", f);'),
    ),
    dict(
        title='Read a Character', difficulty='Easy', marks=5,
        description='Scanner has no `nextChar()`. Read a single character using `sc.next().charAt(0)` and print it in the form `Character: <c>`.',
        input_format='A single character.', output_format='`Character: c`', constraints='The character is a letter, digit or symbol (not a space).',
        explanation='The first character of the input is read and printed.',
        inputs=[('A',), ('z',), ('7',), ('#',), ('Q',)],
        solve=lambda s: [f'Character: {s[0]}'],
        solution=_wrap('        char c = sc.next().charAt(0);\n        System.out.println("Character: " + c);'),
    ),
    dict(
        title='Read a Word', difficulty='Easy', marks=5,
        description='Read a single word (a name without spaces) using `next()` and greet the user with `Hello, <name>!`.',
        input_format='One word.', output_format='`Hello, name!`', constraints='1 <= length <= 50',
        explanation='The word Asha is read and placed inside the greeting.',
        inputs=[('Asha',), ('Java',), ('x',), ('Chetan',), ('KLETech',)],
        solve=lambda s: [f'Hello, {s}!'],
        solution=_wrap('        String name = sc.next();\n        System.out.println("Hello, " + name + "!");'),
    ),
    dict(
        title='Read a Full Line', difficulty='Easy', marks=10,
        description='`next()` stops at a space. To read a whole sentence use `nextLine()`.\n\n'
                    'Read one line of text. Print the line on the first line and the number of characters in it on the second line.',
        input_format='One line of text (it may contain spaces).', output_format='Line 1: the text. Line 2: its length.',
        constraints='1 <= length <= 200',
        explanation='"Java is fun" has 11 characters, counting the two spaces.',
        inputs=[('Java is fun',), ('Hello',), ('I am learning Java programming',), ('a b c',), ('KLE Technological University',)],
        solve=lambda s: [s, str(len(s))],
        solution=_wrap('        String line = sc.nextLine();\n        System.out.println(line);\n        System.out.println(line.length());'),
    ),
    dict(
        title='Read a Boolean', difficulty='Easy', marks=5,
        description='Read a boolean value (`true` or `false`) using `nextBoolean()` and print its opposite.',
        input_format='`true` or `false`.', output_format='The opposite boolean value.', constraints='',
        explanation='The opposite of true is false.',
        inputs=[('true',), ('false',), ('true',), ('false',)],
        solve=lambda s: ['false' if s == 'true' else 'true'],
        solution=_wrap('        boolean b = sc.nextBoolean();\n        System.out.println(!b);'),
    ),
    dict(
        title='Three Numbers on One Line', difficulty='Easy', marks=10,
        description='Read three integers given on the same line and print their sum.',
        input_format='One line with three space-separated integers.', output_format='Their sum.', constraints='-10^6 <= each value <= 10^6',
        explanation='4 + 7 + 9 = 20.',
        inputs=[('4 7 9',), ('0 0 0',), ('-5 5 10',), ('1000000 1000000 1000000',), ('-1 -2 -3',)],
        solve=lambda s: [str(sum(int(v) for v in s.split()))],
        solution=_wrap('        int a = sc.nextInt(), b = sc.nextInt(), c = sc.nextInt();\n        System.out.println(a + b + c);'),
    ),
    dict(
        title='Number Then a Line', difficulty='Medium', marks=15,
        description='The first line of input contains an age (an integer). The second line contains a full name, which may contain spaces.\n\n'
                    'Print `<name> is <age> years old`.\n\n'
                    'Careful: after `nextInt()` the rest of the first line (the Enter key) is still waiting. Call `nextLine()` once to skip it '
                    'before reading the name.',
        input_format='Line 1: an integer `age`. Line 2: a full name.', output_format='`name is age years old`',
        constraints='1 <= age <= 120',
        explanation='The age 19 is read first, the leftover newline is skipped, then the whole name is read.',
        inputs=[('19\nAsha Rao',), ('21\nRahul',), ('18\nPriya S Sharma',), ('100\nA B',), ('45\nChetan Purad',)],
        solve=lambda s: [f'{s.split(chr(10))[1]} is {int(s.split(chr(10))[0])} years old'],
        solution=_wrap('        int age = sc.nextInt();\n        sc.nextLine();\n        String name = sc.nextLine();\n'
                       '        System.out.println(name + " is " + age + " years old");'),
    ),
    dict(
        title='Mixed Types on One Line', difficulty='Medium', marks=15,
        description='One line contains a roll number (integer), a first name (word) and marks (decimal), in that order.\n\n'
                    'Print three lines: `Roll: <roll>`, `Name: <name>` and `Marks: <marks>` with the marks shown to one decimal place.',
        input_format='One line: an integer, a word and a decimal number separated by spaces.', output_format='Three lines as described.',
        constraints='1 <= roll <= 10^6\n0 <= marks <= 100',
        explanation='Each value is read with the method that matches its type: nextInt(), next() and nextDouble().',
        inputs=[('12 Asha 88.46',), ('1 Ravi 0',), ('999999 Meera 100',), ('45 John 67.33',), ('7 Zoya 9.99',)],
        solve=lambda s: [f'Roll: {int(s.split()[0])}', f'Name: {s.split()[1]}', f'Marks: {float(s.split()[2]):.1f}'],
        solution=_wrap('        int roll = sc.nextInt();\n        String name = sc.next();\n        double marks = sc.nextDouble();\n'
                       '        System.out.println("Roll: " + roll);\n        System.out.println("Name: " + name);\n        System.out.printf("Marks: %.1f%n", marks);'),
    ),
    dict(
        title='Read N Numbers', difficulty='Medium', marks=15,
        description='The first line contains `n`. The second line contains `n` integers. Read all of them and print their sum.',
        input_format='Line 1: `n`. Line 2: `n` space-separated integers.', output_format='The sum of the `n` integers.',
        constraints='1 <= n <= 1000\n-10^6 <= each value <= 10^6',
        explanation='3 + 8 + 1 + 6 = 18.',
        inputs=[('4\n3 8 1 6',), ('1\n-5',), ('5\n1 1 1 1 1',), ('3\n1000000 1000000 1000000',), ('6\n-1 2 -3 4 -5 6',)],
        solve=lambda s: [str(sum(int(v) for v in s.split(chr(10))[1].split()))],
        solution=_wrap('        int n = sc.nextInt();\n        long sum = 0;\n        for (int i = 0; i < n; i++) {\n            sum += sc.nextInt();\n        }\n        System.out.println(sum);'),
    ),
]

CASTING_PROBLEMS = [
    dict(
        title='Int to Double: Exact Division', difficulty='Easy', marks=10,
        description='Read two integers `a` and `b`. Dividing two `int` values throws away the decimal part. '
                    'Cast one of them to `double` so that the exact result is kept, and print `a / b` to two decimal places.',
        input_format='One line with two space-separated integers `a` and `b`.', output_format='`a / b` with two decimal places.',
        constraints='0 <= a <= 10^6\n1 <= b <= 10^6',
        explanation='7 / 2 as integers is 3, but (double) 7 / 2 is 3.50.',
        inputs=[('7 2',), ('10 4',), ('1 3',), ('0 5',), ('1000000 7',), ('9 9',)],
        solve=lambda s: [f'{int(s.split()[0]) / int(s.split()[1]):.2f}'],
        solution=_wrap('        int a = sc.nextInt(), b = sc.nextInt();\n        double result = (double) a / b;\n        System.out.printf("%.2f%n", result);'),
    ),
    dict(
        title='Double to Int: Truncation', difficulty='Easy', marks=10,
        description='Read a decimal number and cast it to `int`. Print the result.\n\n'
                    'Narrowing a `double` to an `int` does not round: it simply drops the decimal part.',
        input_format='A single decimal number `d`.', output_format='`(int) d`', constraints='-10^6 <= d <= 10^6',
        explanation='(int) 9.99 is 9, not 10. The decimal part is removed.',
        inputs=[('9.99',), ('3.2',), ('-4.7',), ('0.5',), ('123456.789',), ('-0.9',)],
        solve=lambda s: [str(int(float(s)))],
        solution=_wrap('        double d = sc.nextDouble();\n        int n = (int) d;\n        System.out.println(n);'),
    ),
    dict(
        title='Character to ASCII Code', difficulty='Easy', marks=10,
        description='Read a single character and print its numeric (ASCII) code by casting the `char` to `int`.',
        input_format='A single character.', output_format='Its integer code.', constraints='The character is a letter, digit or symbol.',
        explanation='The character A is stored as the number 65.',
        inputs=[('A',), ('a',), ('0',), ('Z',), ('#',), ('m',)],
        solve=lambda s: [str(ord(s[0]))],
        solution=_wrap('        char c = sc.next().charAt(0);\n        System.out.println((int) c);'),
    ),
    dict(
        title='ASCII Code to Character', difficulty='Easy', marks=10,
        description='Read an integer code and print the character it represents by casting the `int` to `char`.',
        input_format='A single integer `n`.', output_format='The character with code `n`.', constraints='33 <= n <= 126',
        explanation='The code 97 represents the lowercase letter a.',
        inputs=[('97',), ('65',), ('48',), ('122',), ('63',), ('90',)],
        solve=lambda s: [chr(int(s))],
        solution=_wrap('        int n = sc.nextInt();\n        System.out.println((char) n);'),
    ),
    dict(
        title='The Next Letter', difficulty='Easy', marks=10,
        description='Read a letter and print the letter that comes after it.\n\n'
                    '`c + 1` is an `int`, so the result must be cast back to `char`.',
        input_format='A single letter (not `z` or `Z`).', output_format='The next letter.', constraints='The letter is between a-y or A-Y.',
        explanation='The letter after C is D.',
        inputs=[('C',), ('a',), ('y',), ('M',), ('k',)],
        solve=lambda s: [chr(ord(s[0]) + 1)],
        solution=_wrap('        char c = sc.next().charAt(0);\n        char next = (char) (c + 1);\n        System.out.println(next);'),
    ),
    dict(
        title='Average of Three Integers', difficulty='Easy', marks=10,
        description='Read three integers and print their average to two decimal places.\n\n'
                    'Use type casting so the decimal part of the average is not lost.',
        input_format='One line with three space-separated integers.', output_format='The average with two decimal places.',
        constraints='0 <= each value <= 10^6',
        explanation='(5 + 6 + 8) / 3 = 6.333..., printed as 6.33.',
        inputs=[('5 6 8',), ('1 2 3',), ('0 0 1',), ('10 10 10',), ('1000000 999999 1',)],
        solve=lambda s: [f'{sum(int(v) for v in s.split()) / 3:.2f}'],
        solution=_wrap('        int a = sc.nextInt(), b = sc.nextInt(), c = sc.nextInt();\n        double avg = (double) (a + b + c) / 3;\n        System.out.printf("%.2f%n", avg);'),
    ),
    dict(
        title='Rounding With a Cast', difficulty='Easy', marks=10,
        description='Read a non-negative decimal number and round it to the nearest whole number using only arithmetic and a cast: '
                    '`(int) (d + 0.5)`. Print the result.',
        input_format='A single decimal number `d`.', output_format='`d` rounded to the nearest integer.', constraints='0 <= d <= 10^6',
        explanation='4.6 + 0.5 = 5.1, and (int) 5.1 is 5.',
        inputs=[('4.6',), ('4.4',), ('0.5',), ('99.49',), ('7',), ('123456.75',)],
        solve=lambda s: [str(int(float(s) + 0.5))],
        solution=_wrap('        double d = sc.nextDouble();\n        System.out.println((int) (d + 0.5));'),
    ),
    dict(
        title='Narrowing an Int to a Byte', difficulty='Medium', marks=15,
        description='A `byte` can only hold values from -128 to 127. Read an integer `n`, cast it to `byte` and print the result.\n\n'
                    'When the value does not fit, the extra bits are dropped and the number "wraps around".',
        input_format='A single integer `n`.', output_format='`(byte) n`', constraints='0 <= n <= 1000',
        explanation='130 does not fit in a byte. After wrapping around, (byte) 130 is -126.',
        inputs=[('130',), ('100',), ('127',), ('128',), ('256',), ('1000',)],
        solve=lambda s: [str(to_byte(int(s)))],
        solution=_wrap('        int n = sc.nextInt();\n        byte b = (byte) n;\n        System.out.println(b);'),
    ),
    dict(
        title='String to Number', difficulty='Medium', marks=15,
        description='Read two whole numbers as text using `next()`. On the first line print the two strings joined together. '
                    'On the second line convert them with `Integer.parseInt()` and print their numeric sum.',
        input_format='One line with two space-separated non-negative whole numbers.', output_format='Line 1: the strings joined. Line 2: their sum.',
        constraints='0 <= each number <= 10^4',
        explanation='As strings, "12" + "34" is "1234". As numbers, 12 + 34 is 46.',
        inputs=[('12 34',), ('0 0',), ('5 5',), ('100 1',), ('9999 9999',)],
        solve=lambda s: [''.join(s.split()), str(sum(int(v) for v in s.split()))],
        solution=_wrap('        String a = sc.next(), b = sc.next();\n        System.out.println(a + b);\n        System.out.println(Integer.parseInt(a) + Integer.parseInt(b));'),
    ),
    dict(
        title='Number to String: Count the Digits', difficulty='Medium', marks=15,
        description='Read a non-negative integer, convert it to a `String` with `String.valueOf()` and print how many digits it has.',
        input_format='A single integer `n`.', output_format='The number of digits in `n`.', constraints='0 <= n <= 10^9',
        explanation='12345 becomes the string "12345", which has 5 characters.',
        inputs=[('12345',), ('0',), ('9',), ('1000000000',), ('42',)],
        solve=lambda s: [str(len(str(int(s))))],
        solution=_wrap('        int n = sc.nextInt();\n        String text = String.valueOf(n);\n        System.out.println(text.length());'),
    ),
    dict(
        title='Char Plus Int', difficulty='Medium', marks=15,
        description='Read a letter `c` and an integer `k`. In Java, `c + k` is automatically promoted to `int`.\n\n'
                    'Print the integer value of `c + k` on the first line, and the character `(char) (c + k)` on the second line.',
        input_format='One line with a letter and an integer separated by a space.', output_format='Line 1: `c + k` as an int. Line 2: `(char) (c + k)`.',
        constraints='0 <= k <= 5\nThe result is still a letter.',
        explanation="'A' is 65, so 'A' + 2 is 67, which is the character C.",
        inputs=[('A 2',), ('a 0',), ('m 5',), ('T 1',), ('b 3',)],
        solve=lambda s: [str(ord(s.split()[0]) + int(s.split()[1])), chr(ord(s.split()[0]) + int(s.split()[1]))],
        solution=_wrap('        char c = sc.next().charAt(0);\n        int k = sc.nextInt();\n        System.out.println(c + k);\n        System.out.println((char) (c + k));'),
    ),
]

GROUPS = [(INPUTS_TOPIC, INPUT_PROBLEMS), (CASTING_TOPIC, CASTING_PROBLEMS)]


def build(problems):
    """Problems as plain dicts: sample = first input, second input is a public test case, the rest are hidden."""
    out = []
    for p in problems:
        rendered = [(args[0], '\n'.join(p['solve'](*args))) for args in p['inputs']]
        out.append({
            'title': p['title'], 'difficulty': p['difficulty'], 'marks': p['marks'], 'description': p['description'],
            'input_format': p['input_format'], 'output_format': p['output_format'], 'constraints': p['constraints'],
            'sample_input': rendered[0][0], 'sample_output': rendered[0][1], 'sample_explanation': p['explanation'],
            'cases': [(i, o, n >= 1) for n, (i, o) in enumerate(rendered[1:])],
            'solution': p['solution'],
        })
    return out


def install(Question, TestCase, Topic, owner):
    """Rename the old "Reading Input" topic, then create both topics' problems (skipping existing ones)."""
    Topic.objects.filter(title=OLD_INPUTS_TITLE).update(title=INPUTS_TOPIC['title'], description=INPUTS_TOPIC['description'])
    added = 0
    for spec, problems in GROUPS:
        topic = Topic.objects.filter(title=spec['title']).first()
        if topic is None:
            parent = Topic.objects.filter(title=INPUTS_PARENT, parent=None).first() if spec is INPUTS_TOPIC else None
            topic = Topic.objects.create(order=1 if parent else 3, is_published=True, parent=parent, **spec)
        for p in build(problems):
            if Question.objects.filter(title=p['title']).exists():
                continue
            q = Question.objects.create(
                title=p['title'], description=p['description'], input_format=p['input_format'], output_format=p['output_format'],
                constraints=p['constraints'], sample_input=p['sample_input'], sample_output=p['sample_output'],
                sample_explanation=p['sample_explanation'], difficulty=p['difficulty'], marks=p['marks'], topic=topic,
                created_by=owner, time_limit_seconds=5, memory_limit_mb=256, is_active=True, in_library=True)
            TestCase.objects.bulk_create([TestCase(question=q, input_data=i, expected_output=o, is_hidden=h, order=n)
                                          for n, (i, o, h) in enumerate(p['cases'])])
            added += 1
    return added
