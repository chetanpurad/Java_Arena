"""
Seed starter data for local development / demos:  python manage.py seed

Everything created here is ordinary database content that faculty can edit or
delete from the UI afterwards. Safe to re-run (existing rows are left alone).
"""
from datetime import timedelta

from django.conf import settings
from django.core.management.base import BaseCommand
from django.utils import timezone

from accounts.models import Department, User
from exams.models import Exam, ExamQuestion
from learning.models import Topic, Lesson
from questions.models import Question, TestCase, CodeTemplate, MCQQuestion, MCQOption

PASSWORD = 'JavaArena#2026'

TOPICS = [
    ('Basic Java Programs', 'Beginner', 'Structure of a Java program, compiling, running and printing output.',
     ['Explain the structure of a Java class and the main method', 'Compile and run a program', 'Print formatted output']),
    ('Variables and Operators', 'Beginner', 'Primitive types, variables, type casting and operators.',
     ['Declare and initialise variables', 'Choose the right primitive type', 'Apply arithmetic, relational and logical operators']),
    ('Conditional Statements', 'Beginner', 'Decision making with if, else-if ladders and switch.',
     ['Write if / else-if / else chains', 'Use switch for multi-way branching']),
    ('Loops', 'Beginner', 'Repeating work with for, while and do-while loops.',
     ['Choose between for, while and do-while', 'Control loops with break and continue']),
    ('Patterns', 'Beginner', 'Nested loops applied to star, number and pyramid patterns.',
     ['Trace nested loops', 'Derive row/column relationships for a pattern']),
    ('Arrays', 'Intermediate', 'One- and two-dimensional arrays and common array algorithms.',
     ['Declare, initialise and traverse arrays', 'Search, sum and find extremes in an array']),
    ('Strings', 'Intermediate', 'The String class, immutability, StringBuilder and common string algorithms.',
     ['Use core String methods', 'Explain immutability', 'Build strings efficiently with StringBuilder']),
    ('Methods', 'Intermediate', 'Defining methods, parameters, return values, overloading and recursion.',
     ['Write reusable methods', 'Overload methods', 'Solve problems recursively']),
    ('Classes and Objects', 'Intermediate', 'Object-oriented basics: classes, objects, constructors, encapsulation.',
     ['Model real-world entities as classes', 'Use constructors and the this keyword', 'Apply encapsulation']),
    ('Inheritance', 'Intermediate', 'Reusing behaviour with extends, super and method overriding.',
     ['Create class hierarchies', 'Use super to call parent constructors and methods']),
    ('Polymorphism', 'Advanced', 'Compile-time and run-time polymorphism, abstract classes and interfaces.',
     ['Differentiate overloading and overriding', 'Program to an interface']),
    ('Exception Handling', 'Advanced', 'try / catch / finally, checked vs unchecked and custom exceptions.',
     ['Handle exceptions gracefully', 'Create and throw custom exceptions']),
    ('Collections', 'Advanced', 'ArrayList, HashMap, HashSet and iterating over collections.',
     ['Pick the right collection', 'Iterate, search and sort collections']),
]

LESSON_HELLO = '''<h2>Your first Java program</h2>
<p>Every Java application starts from a <strong>class</strong> that contains a <code>main</code> method. The JVM calls <code>main</code> first.</p>
<h3>Syntax</h3>
<pre><code class="language-java">public class Main {
    public static void main(String[] args) {
        System.out.println("Hello, Java!");
    }
}</code></pre>
<h3>Output</h3>
<pre data-output="true"><code>Hello, Java!</code></pre>
<h3>Step by step</h3>
<ol>
<li><code>public class Main</code> declares a class. The file must be named <code>Main.java</code>.</li>
<li><code>public static void main(String[] args)</code> is the entry point of the program.</li>
<li><code>System.out.println(...)</code> prints a line of text followed by a newline.</li>
</ol>
<blockquote><p><strong>Definition.</strong> <em>Compilation</em> turns your <code>.java</code> source into platform-independent <code>.class</code> bytecode, which the JVM then executes.</p></blockquote>'''

LESSON_INPUT = '''<h2>Reading input with Scanner</h2>
<p>Most practice problems give input on <em>standard input</em>. The <code>Scanner</code> class reads it token by token.</p>
<pre><code class="language-java">import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int a = sc.nextInt();
        int b = sc.nextInt();
        System.out.println(a + b);
    }
}</code></pre>
<h3>Output (for input <code>3 4</code>)</h3>
<pre data-output="true"><code>7</code></pre>
<p>Use <code>nextInt()</code>, <code>nextLong()</code>, <code>nextDouble()</code> for numbers, <code>next()</code> for a word and <code>nextLine()</code> for a whole line.</p>'''

LESSON_LOOPS = '''<h2>The for loop</h2>
<p>Use a <code>for</code> loop when you know how many times to repeat.</p>
<pre><code class="language-java">for (int i = 1; i &lt;= 5; i++) {
    System.out.print(i + " ");
}</code></pre>
<h3>Output</h3>
<pre data-output="true"><code>1 2 3 4 5 </code></pre>
<h2>while and do-while</h2>
<p>A <code>while</code> loop checks its condition <em>before</em> each iteration; a <code>do-while</code> loop checks it <em>after</em>, so its body always runs at least once.</p>
<pre><code class="language-java">int n = 3;
while (n &gt; 0) {
    System.out.println(n);
    n--;
}</code></pre>'''

FUNCTION_DRIVER = '''import java.util.*;

public class Main {
{{USER_CODE}}

    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int n = sc.nextInt();
        System.out.println(isPrime(n));
    }
}
'''

PROBLEMS = [
    dict(topic='Basic Java Programs', title='Hello, JavaArena', difficulty='Easy', marks=5,
         description='Print the exact text `Hello, JavaArena!` on a single line.',
         input_format='There is no input.', output_format='Print `Hello, JavaArena!`', constraints='',
         sample_input='', sample_output='Hello, JavaArena!', sample_explanation='The output must match exactly, including punctuation.',
         cases=[('', 'Hello, JavaArena!', True)]),
    dict(topic='Variables and Operators', title='Sum of Two Numbers', difficulty='Easy', marks=10,
         description='Read two integers and print their sum.',
         input_format='A single line with two space-separated integers `a` and `b`.', output_format='Print `a + b`.',
         constraints='-10^9 <= a, b <= 10^9', sample_input='3 4', sample_output='7', sample_explanation='3 + 4 = 7',
         cases=[('10 20', '30', False), ('-5 5', '0', True), ('1000000000 1000000000', '2000000000', True), ('-7 -8', '-15', True)]),
    dict(topic='Conditional Statements', title='Even or Odd', difficulty='Easy', marks=10,
         description='Read an integer `n`. Print `Even` if it is even, otherwise print `Odd`.',
         input_format='A single integer `n`.', output_format='`Even` or `Odd`.', constraints='-10^9 <= n <= 10^9',
         sample_input='7', sample_output='Odd', sample_explanation='7 is not divisible by 2.',
         cases=[('10', 'Even', False), ('0', 'Even', True), ('-3', 'Odd', True), ('999999999', 'Odd', True)]),
    dict(topic='Conditional Statements', title='Largest of Three', difficulty='Easy', marks=10,
         description='Read three integers and print the largest.',
         input_format='Three space-separated integers.', output_format='The largest of the three.', constraints='-10^6 <= values <= 10^6',
         sample_input='4 9 2', sample_output='9', sample_explanation='',
         cases=[('1 2 3', '3', False), ('5 5 5', '5', True), ('-1 -2 -3', '-1', True), ('7 3 7', '7', True)]),
    dict(topic='Loops', title='Factorial', difficulty='Easy', marks=10,
         description='Read a non-negative integer `n` and print `n!`.',
         input_format='A single integer `n`.', output_format='The factorial of `n`.', constraints='0 <= n <= 20',
         sample_input='5', sample_output='120', sample_explanation='5! = 5 x 4 x 3 x 2 x 1 = 120',
         cases=[('0', '1', False), ('1', '1', True), ('10', '3628800', True), ('20', '2432902008176640000', True)]),
    dict(topic='Loops', title='Sum of Digits', difficulty='Easy', marks=10,
         description='Read a non-negative integer and print the sum of its digits.',
         input_format='A single integer `n`.', output_format='Sum of the digits of `n`.', constraints='0 <= n <= 10^18',
         sample_input='1234', sample_output='10', sample_explanation='1 + 2 + 3 + 4 = 10',
         cases=[('0', '0', False), ('999', '27', True), ('1000000000000000000', '1', True)]),
    dict(topic='Patterns', title='Right-Angled Star Triangle', difficulty='Easy', marks=10,
         description='Read `n` and print a right-angled triangle of `*` with `n` rows. Row `i` has `i` stars and no spaces.',
         input_format='A single integer `n`.', output_format='`n` lines forming the triangle.', constraints='1 <= n <= 50',
         sample_input='3', sample_output='*\n**\n***', sample_explanation='',
         cases=[('1', '*', False), ('5', '*\n**\n***\n****\n*****', True)]),
    dict(topic='Arrays', title='Maximum Element', difficulty='Medium', marks=15,
         description='Read `n` integers and print the largest one.',
         input_format='The first line contains `n`. The second line contains `n` space-separated integers.',
         output_format='The maximum element.', constraints='1 <= n <= 10^5\n-10^9 <= values <= 10^9',
         sample_input='5\n3 9 2 7 4', sample_output='9', sample_explanation='',
         cases=[('1\n-5', '-5', False), ('4\n-1 -2 -3 -4', '-1', True), ('6\n1 1 1 1 1 1', '1', True)]),
    dict(topic='Strings', title='Reverse a String', difficulty='Medium', marks=15,
         description='Read a line of text and print it reversed.',
         input_format='A single line of text (may contain spaces).', output_format='The reversed line.', constraints='1 <= length <= 10^4',
         sample_input='hello', sample_output='olleh', sample_explanation='',
         cases=[('a', 'a', False), ('Java Arena', 'anerA avaJ', True), ('racecar', 'racecar', True)]),
    dict(topic='Strings', title='Palindrome Check', difficulty='Medium', marks=15,
         description='Read a word and print `true` if it reads the same backwards (ignoring case), otherwise `false`.',
         input_format='A single word.', output_format='`true` or `false`.', constraints='1 <= length <= 10^4',
         sample_input='Level', sample_output='true', sample_explanation='Ignoring case, "level" is a palindrome.',
         cases=[('java', 'false', False), ('a', 'true', True), ('Madam', 'true', True), ('ab', 'false', True)]),
    dict(topic='Methods', title='Prime Check (complete the method)', difficulty='Medium', marks=15,
         description='Complete the method `isPrime(int n)` so that it returns `true` when `n` is a prime number.\n\n'
                     'You only write the method. Reading input and printing the result is handled for you.',
         input_format='A single integer `n` (handled by the driver).', output_format='`true` or `false`.', constraints='0 <= n <= 10^9',
         sample_input='7', sample_output='true', sample_explanation='7 has no divisors other than 1 and itself.',
         starter='    static boolean isPrime(int n) {\n        // Write your code here\n        return false;\n    }',
         driver=FUNCTION_DRIVER,
         cases=[('1', 'false', False), ('2', 'true', True), ('91', 'false', True), ('999999937', 'true', True), ('0', 'false', True)]),
    dict(topic='Collections', title='Count Distinct Numbers', difficulty='Hard', marks=20,
         description='Read `n` integers and print how many distinct values there are.',
         input_format='The first line contains `n`. The second line contains `n` space-separated integers.',
         output_format='The number of distinct values.', constraints='1 <= n <= 2 x 10^5',
         sample_input='6\n1 2 2 3 3 3', sample_output='3', sample_explanation='The distinct values are 1, 2 and 3.',
         cases=[('1\n5', '1', False), ('5\n7 7 7 7 7', '1', True), ('4\n-1 1 -1 2', '3', True)]),
]

MCQS = [
    ('Basic Java Programs', 'Which method is the entry point of a Java application?', '',
     ['public static void main(String[] args)', 'public void start()', 'static void run()', 'public static int main()'], [0],
     'The JVM looks for exactly `public static void main(String[] args)`.'),
    ('Variables and Operators', 'What is the size of an `int` in Java?', '',
     ['16 bits', '32 bits', '64 bits', 'Platform dependent'], [1], 'An int is always 32 bits in Java.'),
    ('Variables and Operators', 'What does this code print?', 'int a = 7, b = 2;\nSystem.out.println(a / b);',
     ['3.5', '3', '4', 'Compilation error'], [1], 'Integer division truncates the fractional part.'),
    ('Conditional Statements', 'Which types can be used in a `switch` expression? (Select all that apply)', '',
     ['int', 'String', 'double', 'enum'], [0, 1, 3], 'switch supports integral types, String and enums - not double.'),
    ('Loops', 'How many times does this loop body execute?', 'for (int i = 0; i < 5; i += 2) {\n    System.out.println(i);\n}',
     ['2', '3', '5', 'Infinite'], [1], 'i takes the values 0, 2 and 4.'),
    ('Arrays', 'What is the index of the last element of an array `arr` of length `n`?', '',
     ['n', 'n - 1', 'n + 1', '0'], [1], 'Arrays are zero-indexed.'),
    ('Strings', 'Which statement about `String` is correct?', '',
     ['Strings are mutable', 'Strings are immutable', 'String is a primitive type', '== compares String contents'], [1],
     'String objects cannot be changed after creation; use equals() to compare contents.'),
    ('Classes and Objects', 'Which keyword creates a new object?', '', ['class', 'new', 'this', 'object'], [1], ''),
    ('Inheritance', 'Which keyword is used to inherit from a class?', '', ['implements', 'inherits', 'extends', 'super'], [2], ''),
    ('Exception Handling', 'Which block always executes, whether or not an exception is thrown?', '',
     ['try', 'catch', 'finally', 'throw'], [2], 'finally runs in both cases.'),
]


class Command(BaseCommand):
    help = 'Seed departments, demo accounts, the Java curriculum, question bank and a sample examination.'

    def add_arguments(self, parser):
        parser.add_argument('--production', action='store_true',
                            help='Hosted setup: create the admin from ADMIN_EMAIL / ADMIN_PASSWORD, departments and the '
                                 'starter question bank only. No demo accounts, no demo examination.')

    def handle(self, *args, **opts):
        production = opts.get('production')
        depts = {}
        for code, name in [('CSE', 'Computer Science and Engineering'), ('ISE', 'Information Science and Engineering'),
                           ('AIML', 'Artificial Intelligence and Machine Learning'), ('ECE', 'Electronics and Communication Engineering'),
                           ('BCA', 'Computer Applications')]:
            depts[code], _ = Department.objects.get_or_create(code=code, defaults={'name': name})

        def account(email, name, role, **extra):
            user = User.objects.filter(email=email).first()
            if user:
                return user
            user = User(username=email, email=email, full_name=name, role=role, dept=depts['CSE'], **extra)
            user.set_password(PASSWORD)
            user.save()
            return user

        if production:
            import os
            email, password = os.environ.get('ADMIN_EMAIL', '').strip().lower(), os.environ.get('ADMIN_PASSWORD', '')
            admin = User.objects.filter(role='admin').order_by('id').first()
            if admin is None:
                if not email or len(password) < 8:
                    self.stderr.write('Set ADMIN_EMAIL and ADMIN_PASSWORD (8+ characters) to create the first administrator.')
                    return
                admin = User(username=email, email=email, full_name=os.environ.get('ADMIN_NAME', 'Administrator'), role='admin',
                             is_staff=True, is_superuser=True, dept=depts['CSE'], designation='Administrator')
                admin.set_password(password)
                admin.save()
                self.stdout.write(f'Created administrator {email}.')
            faculty = admin
        else:
            admin = account('admin@javaarena.local', 'Platform Admin', 'admin', is_staff=True, is_superuser=True,
                            designation='Administrator')
            faculty = account('faculty@javaarena.local', 'Dr. Asha Rao', 'faculty', designation='Associate Professor')
        if not production:
          account('student@javaarena.local', 'Rahul Kumar', 'student', roll_number='01FE25BCS001', semester=3, section='A')
          account('priya@javaarena.local', 'Priya Sharma', 'student', roll_number='01FE25BCS002', semester=3, section='A')
          account('arjun@javaarena.local', 'Arjun Patil', 'student', roll_number='01FE25BCS003', semester=3, section='B')

        if production and Question.objects.exists():
            self.stdout.write('Question bank already present; nothing else to seed.')
            return
        topics = {}
        for i, (title, diff, desc, objectives) in enumerate(TOPICS, start=1):
            topics[title], _ = Topic.objects.get_or_create(title=title, parent=None, defaults=dict(
                description=desc, objectives=objectives, difficulty=diff, order=i, estimated_minutes=45,
                is_published=True, created_by=faculty))
        prev = None
        for title, *_ in TOPICS:
            if prev and not topics[title].prerequisites.exists():
                topics[title].prerequisites.add(prev)
            prev = topics[title]

        sub, _ = Topic.objects.get_or_create(title='Reading User Inputs', parent=topics['Basic Java Programs'], defaults=dict(
            description='Reading values from standard input with Scanner.', difficulty='Beginner', order=1,
            estimated_minutes=20, is_published=True, created_by=faculty, objectives=['Read numbers and text with Scanner']))

        def lesson(topic, title, content, points, mistakes, order=1):
            Lesson.objects.get_or_create(topic=topic, title=title, defaults=dict(
                content=content, key_points=points, common_mistakes=mistakes, order=order, is_published=True))

        lesson(topics['Basic Java Programs'], 'Hello, World', LESSON_HELLO,
               ['Java source files end in .java and the public class name must match the file name',
                'main is always public static void main(String[] args)', 'Statements end with a semicolon'],
               ['Writing string instead of String (Java is case-sensitive)', 'Forgetting the semicolon',
                'Naming the class differently from the file'])
        lesson(sub, 'Scanner basics', LESSON_INPUT,
               ['Create one Scanner for System.in and reuse it', 'nextInt() skips whitespace; nextLine() reads to the end of line'],
               ['Calling nextLine() right after nextInt() and getting an empty line'])
        lesson(topics['Loops'], 'for, while and do-while', LESSON_LOOPS,
               ['for: known number of iterations', 'while: repeat while a condition holds', 'do-while: runs at least once'],
               ['Off-by-one errors (< vs <=)', 'Forgetting to update the loop variable (infinite loop)'])

        problems = {}
        for p in PROBLEMS:
            spec = dict(p)
            cases, starter, driver = spec.pop('cases'), spec.pop('starter', ''), spec.pop('driver', '')
            topic = topics[spec.pop('topic')]
            q, created = Question.objects.get_or_create(title=spec['title'], defaults=dict(
                topic=topic, created_by=faculty, time_limit_seconds=5, **{k: v for k, v in spec.items() if k != 'title'}))
            problems[q.title] = q
            if created:
                TestCase.objects.bulk_create([TestCase(question=q, input_data=i, expected_output=o, is_hidden=h, order=n)
                                              for n, (i, o, h) in enumerate(cases)])
                if starter or driver:
                    CodeTemplate.objects.create(question=q, language='java', starter_code=starter, driver_code=driver)

        # Operators topic: arithmetic, modulus, compound assignment, pre / post increment and decrement.
        from questions import starter_operators
        starter_operators.install(Question, TestCase, Topic, faculty)
        # Reading User Inputs and Type Casting challenges.
        from questions import starter_inputs_casting
        starter_inputs_casting.install(Question, TestCase, Topic, faculty)

        mcqs = []
        for topic, statement, snippet, options, correct, explanation in MCQS:
            m, created = MCQQuestion.objects.get_or_create(statement=statement, defaults=dict(
                topic=topics[topic], code_snippet=snippet, explanation=explanation, marks=2, difficulty='Easy',
                allow_multiple=len(correct) > 1, created_by=faculty))
            if created:
                MCQOption.objects.bulk_create([MCQOption(question=m, text=t, is_correct=i in correct, order=i)
                                               for i, t in enumerate(options)])
            mcqs.append(m)

        if not production and not Exam.objects.exists():
            now = timezone.now()
            exam = Exam.objects.create(
                title='Java Fundamentals - Internal Assessment 1',
                instructions='Answer all questions.\nMCQs carry 2 marks each; 0.5 marks are deducted for a wrong answer.\n'
                             'Coding questions are evaluated against hidden test cases with partial credit.\n'
                             'Your answers are saved automatically. The examination is submitted automatically when time runs out.',
                semester=3, section='', start_at=now - timedelta(hours=1), end_at=now + timedelta(days=14),
                duration_minutes=45, passing_marks=12, negative_marks=0.5, max_attempts=1, status='published',
                shuffle_questions=False, created_by=faculty)
            rows = [ExamQuestion(exam=exam, mcq=m, marks=2, order=i) for i, m in enumerate(mcqs[:6])]
            rows += [ExamQuestion(exam=exam, coding=problems[t], marks=10, order=10 + i)
                     for i, t in enumerate(['Even or Odd', 'Factorial'])]
            ExamQuestion.objects.bulk_create(rows)

        self.stdout.write(self.style.SUCCESS('Seed complete.'))
        if production:
            return
        if settings.DEBUG:
            self.stdout.write(f'  Demo password for all seeded accounts: {PASSWORD}')
            self.stdout.write('  Faculty sign in with email: admin@javaarena.local (admin), faculty@javaarena.local')
            self.stdout.write('  Students sign in with USN: 01FE25BCS001, 01FE25BCS002, 01FE25BCS003')
        self.stdout.write('  Change these passwords before using the system with real users.')
