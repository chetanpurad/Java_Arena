"""
Starter coding challenges for the "Operators" topic: arithmetic operators, modulus,
compound assignment, and pre / post increment and decrement.

Expected outputs are computed here from the inputs (with Java's integer semantics), so the
test cases cannot drift from the problem statements. `solution` is a reference answer used
only to verify the problems; it is never stored in the database or shown to students.
"""

TOPIC = dict(
    title='Operators', difficulty='Beginner', estimated_minutes=60,
    description='Arithmetic operators, modulus, compound assignment, and pre / post increment and decrement.',
    objectives=['Use + - * / % correctly, including integer division',
                'Explain the difference between pre and post increment / decrement',
                'Trace expressions that mix several operators'],
)


def jdiv(a, b):
    """Java integer division (truncates toward zero)."""
    q = abs(a) // abs(b)
    return q if (a >= 0) == (b >= 0) else -q


def jmod(a, b):
    """Java remainder (takes the sign of the dividend)."""
    return a - jdiv(a, b) * b


def _wrap(body, imports='import java.util.*;'):
    return (f'{imports}\n\npublic class Main {{\n    public static void main(String[] args) {{\n'
            f'        Scanner sc = new Scanner(System.in);\n{body}\n    }}\n}}\n')


def _arith(a, b):
    return [a + b, a - b, a * b, jdiv(a, b), jmod(a, b)]


def _compound(x):
    x += 5
    x *= 2
    x -= 3
    x = jdiv(x, 4)
    x = jmod(x, 3)
    return [x]


def _hms(s):
    return [s // 3600, (s % 3600) // 60, s % 60]


PROBLEMS = [
    dict(
        title='Arithmetic Operators', difficulty='Easy', marks=10,
        description='Read two integers `a` and `b`. Print the result of each arithmetic operator on its own line, in this order: '
                    '`a + b`, `a - b`, `a * b`, `a / b`, `a % b`.\n\nRemember that `/` between two `int` values is integer division.',
        input_format='One line with two space-separated integers `a` and `b`.',
        output_format='Five lines: sum, difference, product, quotient and remainder.',
        constraints='-10^4 <= a, b <= 10^4\nb is not 0',
        explanation='17 + 5 = 22, 17 - 5 = 12, 17 * 5 = 85, 17 / 5 = 3 (integer division) and 17 % 5 = 2.',
        inputs=[(17, 5), (20, 4), (7, 10), (-17, 5), (9999, 1), (100, -7)],
        render_in=lambda a, b: f'{a} {b}', solve=_arith,
        solution=_wrap('        int a = sc.nextInt(), b = sc.nextInt();\n        System.out.println(a + b);\n        System.out.println(a - b);\n'
                       '        System.out.println(a * b);\n        System.out.println(a / b);\n        System.out.println(a % b);'),
    ),
    dict(
        title='Rectangle Area and Perimeter', difficulty='Easy', marks=10,
        description='Read the length `l` and breadth `b` of a rectangle. Print its area on the first line and its perimeter on the second line.',
        input_format='One line with two space-separated integers `l` and `b`.',
        output_format='Line 1: the area. Line 2: the perimeter.',
        constraints='1 <= l, b <= 10^4',
        explanation='Area = 6 * 4 = 24. Perimeter = 2 * (6 + 4) = 20.',
        inputs=[(6, 4), (1, 1), (10, 3), (10000, 10000), (7, 250)],
        render_in=lambda l, b: f'{l} {b}', solve=lambda l, b: [l * b, 2 * (l + b)],
        solution=_wrap('        int l = sc.nextInt(), b = sc.nextInt();\n        System.out.println(l * b);\n        System.out.println(2 * (l + b));'),
    ),
    dict(
        title='Last Digit and the Rest', difficulty='Easy', marks=10,
        description='Read a non-negative integer `n`. Using the `%` and `/` operators, print the last digit of `n` on the first line and the '
                    'number that remains after removing the last digit on the second line.',
        input_format='A single integer `n`.',
        output_format='Line 1: `n % 10`. Line 2: `n / 10`.',
        constraints='0 <= n <= 10^9',
        explanation='The last digit of 1234 is 4 (1234 % 10) and the remaining number is 123 (1234 / 10).',
        inputs=[(1234,), (7,), (0,), (1000000000,), (90,), (98765,)],
        render_in=lambda n: f'{n}', solve=lambda n: [n % 10, n // 10],
        solution=_wrap('        int n = sc.nextInt();\n        System.out.println(n % 10);\n        System.out.println(n / 10);'),
    ),
    dict(
        title='Seconds to Hours, Minutes, Seconds', difficulty='Easy', marks=10,
        description='Read a number of seconds `s`. Convert it to hours, minutes and seconds using `/` and `%`, and print the three values '
                    'separated by single spaces.',
        input_format='A single integer `s`.',
        output_format='One line: `hours minutes seconds`.',
        constraints='0 <= s <= 10^6',
        explanation='3725 seconds = 1 hour (3600 s), 2 minutes (120 s) and 5 seconds.',
        inputs=[(3725,), (59,), (3600,), (0,), (86399,), (1000000,)],
        render_in=lambda s: f'{s}', solve=_hms, join=' ',
        solution=_wrap('        int s = sc.nextInt();\n        System.out.println((s / 3600) + " " + ((s % 3600) / 60) + " " + (s % 60));'),
    ),
    dict(
        title='Swap Without a Third Variable', difficulty='Easy', marks=10,
        description='Read two integers `a` and `b`. Swap their values using only arithmetic operators (no third variable), then print `a` and `b` '
                    'separated by a space.',
        input_format='One line with two space-separated integers `a` and `b`.',
        output_format='One line: the swapped values `a b`.',
        constraints='-10^4 <= a, b <= 10^4',
        explanation='After swapping, a holds 9 and b holds 4.',
        inputs=[(4, 9), (0, 0), (-3, 8), (10000, -10000), (5, 5)],
        render_in=lambda a, b: f'{a} {b}', solve=lambda a, b: [b, a], join=' ',
        solution=_wrap('        int a = sc.nextInt(), b = sc.nextInt();\n        a = a + b;\n        b = a - b;\n        a = a - b;\n'
                       '        System.out.println(a + " " + b);'),
    ),
    dict(
        title='Compound Assignment Operators', difficulty='Easy', marks=10,
        description='Read an integer `x`. Apply these statements in order and print the final value of `x`:\n\n'
                    '`x += 5;`\n`x *= 2;`\n`x -= 3;`\n`x /= 4;`\n`x %= 3;`',
        input_format='A single integer `x`.',
        output_format='The final value of `x`.',
        constraints='0 <= x <= 10^6',
        explanation='10 -> 15 -> 30 -> 27 -> 6 (integer division by 4) -> 0 (6 % 3).',
        inputs=[(10,), (0,), (1,), (7,), (999999,), (42,)],
        render_in=lambda x: f'{x}', solve=_compound,
        solution=_wrap('        int x = sc.nextInt();\n        x += 5;\n        x *= 2;\n        x -= 3;\n        x /= 4;\n        x %= 3;\n        System.out.println(x);'),
    ),
    dict(
        title='Post-Increment and Pre-Increment', difficulty='Easy', marks=10,
        description='Read an integer `x`. Run exactly these two statements:\n\n`int a = x++;`\n`int b = ++x;`\n\n'
                    'Print `a`, `b` and the final value of `x`, each on its own line.\n\n'
                    'Post-increment (`x++`) uses the old value and then adds 1. Pre-increment (`++x`) adds 1 first and then uses the new value.',
        input_format='A single integer `x`.',
        output_format='Three lines: `a`, `b`, `x`.',
        constraints='-10^6 <= x <= 10^6',
        explanation='`a = x++` stores 5 and x becomes 6. `b = ++x` makes x 7 and stores 7. So a = 5, b = 7, x = 7.',
        inputs=[(5,), (0,), (-1,), (99,), (-1000000,)],
        render_in=lambda x: f'{x}', solve=lambda x: [x, x + 2, x + 2],
        solution=_wrap('        int x = sc.nextInt();\n        int a = x++;\n        int b = ++x;\n        System.out.println(a);\n        System.out.println(b);\n        System.out.println(x);'),
    ),
    dict(
        title='Post-Decrement and Pre-Decrement', difficulty='Easy', marks=10,
        description='Read an integer `x`. Run exactly these two statements:\n\n`int a = x--;`\n`int b = --x;`\n\n'
                    'Print `a`, `b` and the final value of `x`, each on its own line.',
        input_format='A single integer `x`.',
        output_format='Three lines: `a`, `b`, `x`.',
        constraints='-10^6 <= x <= 10^6',
        explanation='`a = x--` stores 10 and x becomes 9. `b = --x` makes x 8 and stores 8. So a = 10, b = 8, x = 8.',
        inputs=[(10,), (0,), (1,), (-50,), (1000000,)],
        render_in=lambda x: f'{x}', solve=lambda x: [x, x - 2, x - 2],
        solution=_wrap('        int x = sc.nextInt();\n        int a = x--;\n        int b = --x;\n        System.out.println(a);\n        System.out.println(b);\n        System.out.println(x);'),
    ),
    dict(
        title='Increment Inside an Expression', difficulty='Medium', marks=15,
        description='Read an integer `a`. Evaluate this statement exactly as written:\n\n`int r = a++ + ++a;`\n\n'
                    'Print `r` on the first line and the final value of `a` on the second line.\n\n'
                    'Java evaluates operands from left to right.',
        input_format='A single integer `a`.',
        output_format='Line 1: `r`. Line 2: `a`.',
        constraints='-10^6 <= a <= 10^6',
        explanation='`a++` gives 3 (a becomes 4). `++a` makes a 5 and gives 5. r = 3 + 5 = 8 and a = 5.',
        inputs=[(3,), (0,), (-2,), (10,), (999999,)],
        render_in=lambda a: f'{a}', solve=lambda a: [2 * a + 2, a + 2],
        solution=_wrap('        int a = sc.nextInt();\n        int r = a++ + ++a;\n        System.out.println(r);\n        System.out.println(a);'),
    ),
    dict(
        title='Mixed Increment and Decrement', difficulty='Hard', marks=20,
        description='Read two integers `a` and `b`. Evaluate this statement exactly as written:\n\n`int r = ++a * b-- - a-- + --b;`\n\n'
                    'Print `r`, the final `a` and the final `b`, each on its own line.\n\n'
                    'Work from left to right, remembering operator precedence (`*` before `+` and `-`).',
        input_format='One line with two space-separated integers `a` and `b`.',
        output_format='Three lines: `r`, `a`, `b`.',
        constraints='-1000 <= a, b <= 1000',
        explanation='`++a` -> a = 3. `b--` gives 5 (b = 4). 3 * 5 = 15. `a--` gives 3 (a = 2). `--b` -> b = 3. r = 15 - 3 + 3 = 15, a = 2, b = 3.',
        inputs=[(2, 5), (0, 0), (1, 1), (-4, 7), (10, -3), (1000, 1000)],
        render_in=lambda a, b: f'{a} {b}', solve=lambda a, b: [(a + 1) * b - (a + 1) + (b - 2), a, b - 2],
        solution=_wrap('        int a = sc.nextInt(), b = sc.nextInt();\n        int r = ++a * b-- - a-- + --b;\n        System.out.println(r);\n'
                       '        System.out.println(a);\n        System.out.println(b);'),
    ),
]


def build():
    """Problems as plain dicts: sample = first input, second input is a public test case, the rest are hidden."""
    out = []
    for p in PROBLEMS:
        join = p.get('join', '\n')
        rendered = [(p['render_in'](*args), join.join(str(v) for v in p['solve'](*args))) for args in p['inputs']]
        out.append({
            'title': p['title'], 'difficulty': p['difficulty'], 'marks': p['marks'], 'description': p['description'],
            'input_format': p['input_format'], 'output_format': p['output_format'], 'constraints': p['constraints'],
            'sample_input': rendered[0][0], 'sample_output': rendered[0][1], 'sample_explanation': p['explanation'],
            'cases': [(i, o, n >= 1) for n, (i, o) in enumerate(rendered[1:])],
            'solution': p['solution'],
        })
    return out


def install(Question, TestCase, Topic, owner):
    """Create the Operators topic and its problems (skipping any that already exist). Returns how many were added."""
    topic = Topic.objects.filter(title=TOPIC['title'], parent=None).first()
    if topic is None:
        topic = Topic.objects.create(order=3, is_published=True, **TOPIC)
    added = 0
    for p in build():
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
