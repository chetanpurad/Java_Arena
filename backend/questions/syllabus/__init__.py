"""
The course syllabus as topics, coding challenges, "Debug the code" challenges and MCQs.

Chapter 1  Java fundamentals, data types, variables, constants, operators, control statements
Chapter 2  Classes, objects and methods; constructors; static; nested and inner classes
Chapter 3  Strings, StringBuffer, StringBuilder
Chapter 4  Inheritance, overriding, abstract classes, final, the Object class
Chapter 5  Packages and interfaces
Chapter 6  Exception handling
Chapter 7  Collections
Chapter 8  Multithreading

The content lives in ch*.py. The expected output of every test case is NOT written by hand: it is
produced by running each challenge's reference solution in real Java (scripts/build_syllabus.py)
and stored in outputs.json. Reference solutions are never stored in the database or shown to students.
"""
import json
import os

from . import ch1, ch2, ch3, ch4, ch5, ch6, ch7, ch8

CHAPTERS = [ch1, ch2, ch3, ch4, ch5, ch6, ch7, ch8]
OUTPUTS_FILE = os.path.join(os.path.dirname(__file__), 'outputs.json')

# Every topic of the course, in teaching order. Existing topics keep their content and are only
# put in this order; missing ones are created.
TOPICS = [
    ('Basic Java Programs', 'Beginner', 'History and philosophy of Java, bytecode, the JDK, and a first simple program.'),
    ('Variables and Operators', 'Beginner', 'Data types, variables, constants and type casting.'),
    ('Operators', 'Beginner', 'Arithmetic operators, modulus, compound assignment, and pre / post increment and decrement.'),
    ('Type Casting', 'Beginner', 'Widening and narrowing conversions between the primitive types.'),
    ('Conditional Statements', 'Beginner', 'Decision making with if, else-if ladders and switch.'),
    ('Loops', 'Beginner', 'Repeating work with for, while and do-while loops.'),
    ('Patterns', 'Beginner', 'Nested loops applied to star, number and pyramid patterns.'),
    ('Arrays', 'Intermediate', 'One- and two-dimensional arrays and common array algorithms.'),
    ('Methods', 'Intermediate', 'Defining methods, parameters, return values, overloading and passing objects.'),
    ('Classes and Objects', 'Intermediate', 'Class fundamentals, object creation, reference variables, access modifiers and garbage collection.'),
    ('Constructors', 'Intermediate', 'Default and parameterised constructors, constructor overloading and the this keyword.'),
    ('Static and Nested Classes', 'Intermediate', 'The static keyword, static nested classes and inner classes.'),
    ('Strings', 'Intermediate', 'The String class, the string constant pool, StringBuffer and StringBuilder.'),
    ('Inheritance', 'Intermediate', 'Superclasses and subclasses, super, multilevel hierarchies and superclass references.'),
    ('Polymorphism', 'Intermediate', 'Method overriding, abstract classes, final, and the Object class.'),
    ('Packages and Interfaces', 'Intermediate', 'Packages, member access, interfaces, default, static and private interface methods.'),
    ('Exception Handling', 'Advanced', 'try, catch, finally, throw, throws, built-in exceptions and your own exception classes.'),
    ('Collections', 'Advanced', 'ArrayList, LinkedList, HashSet, TreeSet, HashMap, iterators and object comparison.'),
    ('Multithreading', 'Advanced', 'Thread and Runnable, creating and joining threads, priorities and synchronization.'),
]


def problems():
    return [p for chapter in CHAPTERS for p in chapter.PROBLEMS]


def mcqs():
    return [m for chapter in CHAPTERS for m in chapter.MCQS]


def outputs():
    with open(OUTPUTS_FILE, encoding='utf-8') as f:
        return json.load(f)


def install(Question, TestCase, CodeTemplate, MCQQuestion, MCQOption, Topic, owner):
    """Create whatever is missing (topics, challenges, MCQs); never changes or removes existing content."""
    topics = {}
    for order, (title, difficulty, description) in enumerate(TOPICS, start=1):
        topic = Topic.objects.filter(title=title, parent=None).first()
        if topic is None:
            topic = Topic.objects.create(title=title, difficulty=difficulty, description=description, order=order,
                                         estimated_minutes=60, is_published=True, created_by=owner)
        elif topic.order != order:
            topic.order = order
            topic.save(update_fields=['order'])
        topics[title] = topic

    expected = outputs()
    added = {'challenges': 0, 'debug': 0, 'mcqs': 0}
    for p in problems():
        if Question.objects.filter(title=p['title']).exists():
            continue
        results = expected[p['title']]
        if len(results) != len(p['inputs']):
            raise ValueError(f"outputs.json is out of date for {p['title']!r}; run scripts/build_syllabus.py")
        q = Question.objects.create(
            title=p['title'], description=p['description'], input_format=p['input_format'], output_format=p['output_format'],
            constraints=p['constraints'], sample_input=p['inputs'][0], sample_output=results[0],
            sample_explanation=p['explanation'], difficulty=p['difficulty'], topic=topics[p['topic']], created_by=owner,
            time_limit_seconds=5, memory_limit_mb=256, is_active=True, in_library=True,
            kind=p['kind'], bug_count=p['bugs'], hints=p['hints'])
        # First input is the sample; the next one is a visible test case; the rest are hidden.
        TestCase.objects.bulk_create([
            TestCase(question=q, input_data=i, expected_output=o, is_hidden=n >= 1, order=n)
            for n, (i, o) in enumerate(zip(p['inputs'][1:], results[1:]))])
        if p['starter']:
            CodeTemplate.objects.create(question=q, language='java', starter_code=p['starter'], driver_code='')
        added['debug' if p['kind'] == 'debug' else 'challenges'] += 1

    for m in mcqs():
        if MCQQuestion.objects.filter(statement=m['statement'], code_snippet=m['snippet']).exists():
            continue
        row = MCQQuestion.objects.create(
            statement=m['statement'], code_snippet=m['snippet'], explanation=m['explanation'], difficulty=m['difficulty'],
            topic=topics[m['topic']], allow_multiple=len(m['correct']) > 1, is_active=True, created_by=owner)
        MCQOption.objects.bulk_create([MCQOption(question=row, text=text, is_correct=i in m['correct'], order=i)
                                       for i, text in enumerate(m['options'])])
        added['mcqs'] += 1
    return added
