"""Helpers shared by the syllabus content files."""
import random


def prog(body, classes='', imports='import java.util.*;', throws=''):
    """A complete Java program: optional extra classes, then Main with a Scanner ready in main()."""
    classes = classes.strip('\n')
    return (f'{imports}\n\n' + (f'{classes}\n\n' if classes else '') +
            f'public class Main {{\n    public static void main(String[] args){throws} {{\n'
            f'        Scanner sc = new Scanner(System.in);\n{body.strip(chr(10))}\n    }}\n}}\n')


def coding(topic, title, difficulty, description, input_format, output_format, inputs, solution,
           constraints='', explanation='', starter=''):
    return dict(kind='code', topic=topic, title=title, difficulty=difficulty, description=description,
                input_format=input_format, output_format=output_format, constraints=constraints,
                explanation=explanation, inputs=inputs, solution=solution, starter=starter, bugs=0, hints=[])


def debug(topic, title, difficulty, story, input_format, output_format, inputs, buggy, solution, bugs, hints,
          constraints='', explanation=''):
    """A "Debug the code" challenge: `buggy` is what the student is given, `solution` is the repaired program."""
    return dict(kind='debug', topic=topic, title=title, difficulty=difficulty, description=story,
                input_format=input_format, output_format=output_format, constraints=constraints,
                explanation=explanation, inputs=inputs, solution=solution, starter=buggy, bugs=bugs, hints=hints)


def mcq(topic, statement, options, correct, explanation, snippet='', difficulty='Easy'):
    """
    `correct` is the position (from 0) of the right option as written here, or a list of positions.
    The options are then put in a fixed shuffled order, so the right answer is not always the first one.
    """
    right = {correct} if isinstance(correct, int) else set(correct)
    order = list(range(len(options)))
    random.Random(statement + snippet).shuffle(order)
    return dict(topic=topic, statement=statement, options=[options[i] for i in order],
                correct=[position for position, i in enumerate(order) if i in right],
                explanation=explanation, snippet=snippet, difficulty=difficulty)
