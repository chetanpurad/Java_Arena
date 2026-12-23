"""
Small-slip repair for examination code that does not compile.

When a student's program fails to compile because of a tiny mistake (a missing semicolon, a
wrong capital letter in a well-known name, a forgotten import), the logic may still be right.
`suggest` reads the compiler's first error and proposes ONE minimal correction, so the
evaluator can test the logic and give marks with a small deduction instead of a flat zero.

It never rewrites logic: every correction touches only the line the compiler pointed at
(or adds an import), and anything it does not recognise is left for faculty to read.
"""
import re

# Well-known names students often type with the wrong capitals. key = lower case, value = correct spelling.
_NAMES = [
    'String', 'System', 'Scanner', 'Integer', 'Double', 'Boolean', 'Character', 'Long', 'Float', 'Math', 'Object',
    'StringBuilder', 'ArrayList', 'HashMap', 'HashSet', 'Arrays', 'List', 'Map', 'Set', 'Random', 'Exception',
    'int', 'double', 'boolean', 'char', 'long', 'float', 'void', 'out', 'in', 'main', 'length',
    'println', 'print', 'printf', 'nextInt', 'nextLine', 'nextDouble', 'nextLong', 'nextFloat', 'nextBoolean', 'next',
    'hasNext', 'hasNextInt', 'hasNextLine', 'charAt', 'equals', 'equalsIgnoreCase', 'toUpperCase', 'toLowerCase',
    'substring', 'indexOf', 'isEmpty', 'parseInt', 'parseDouble', 'valueOf', 'toString', 'compareTo', 'contains',
    'size', 'add', 'get', 'put', 'remove', 'sqrt', 'pow', 'abs', 'max', 'min', 'close',
]
CANONICAL = {n.lower(): n for n in _NAMES}
# Keywords that are sometimes typed with a capital first letter.
KEYWORDS = ['public', 'private', 'protected', 'static', 'class', 'import', 'return', 'if', 'else', 'for', 'while',
            'do', 'new', 'final', 'switch', 'case', 'break', 'continue', 'int', 'char', 'true', 'false', 'null']
UTIL_CLASSES = {'Scanner', 'ArrayList', 'HashMap', 'HashSet', 'Arrays', 'List', 'Map', 'Set', 'Random', 'Collections',
                'LinkedList', 'Stack', 'Queue', 'TreeMap', 'TreeSet', 'Iterator'}

_ERROR = re.compile(r'^(?:.*?):(\d+): error: (.*)$')
_SYMBOL = re.compile(r'^\s*symbol:\s+(class|variable|method)\s+(\w+)')
_STRING = re.compile(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'')


def first_error(output):
    """The first compiler error: {message, source, column, symbol_kind, symbol} or None."""
    lines = (output or '').replace('\r\n', '\n').split('\n')
    for i, line in enumerate(lines):
        m = _ERROR.match(line)
        if not m:
            continue
        err = {'message': m.group(2).strip(), 'source': None, 'column': None, 'symbol_kind': None, 'symbol': None}
        for j in range(i + 1, min(i + 8, len(lines))):
            if _ERROR.match(lines[j]):
                break
            if err['source'] is None:
                err['source'] = lines[j]
            elif err['column'] is None and lines[j].strip() == '^':
                err['column'] = lines[j].index('^')
            sym = _SYMBOL.match(lines[j])
            if sym:
                err['symbol_kind'], err['symbol'] = sym.group(1), sym.group(2)
        return err
    return None


def _outside_strings(line, fn):
    """Apply `fn` to the parts of a line that are not inside string or character literals."""
    out, last = [], 0
    for m in _STRING.finditer(line):
        out.append(fn(line[last:m.start()]))
        out.append(m.group(0))
        last = m.end()
    out.append(fn(line[last:]))
    return ''.join(out)


def suggest(code, compile_output):
    """
    One minimal correction for the first compiler error.
    Returns (new_code, description) or None when the error is not a recognised small slip.
    """
    err = first_error(compile_output)
    if not err:
        return None
    lines = code.replace('\r\n', '\n').split('\n')
    message, symbol = err['message'], err['symbol']

    # A forgotten import needs no line: java.util covers what the course uses.
    if message.startswith('cannot find symbol') and err['symbol_kind'] == 'class' and symbol in UTIL_CLASSES \
            and not re.search(r'^\s*import\s+java\.util\.(\*|' + re.escape(symbol) + r')\s*;', code, re.M):
        return 'import java.util.*;\n' + code, "added the missing line 'import java.util.*;'"

    if message == 'reached end of file while parsing':
        return code.rstrip() + '\n}\n', "added a missing '}' at the end"

    # The compiler echoes the offending line; find it in the student's own code.
    if err['source'] is None:
        return None
    wanted = err['source'].rstrip()
    index = next((i for i, ln in enumerate(lines) if ln.rstrip() == wanted and wanted.strip()), None)
    if index is None:
        return None
    line, number = lines[index], index + 1

    def done(new_line, what):
        if new_line == line:
            return None
        lines[index] = new_line
        return '\n'.join(lines), f'{what} on line {number}'

    if message == "';' expected":
        col = err['column']
        body = line.rstrip()
        if col is None or col >= len(body) - 1:      # at (or just past) the last character: the ';' goes at the end
            return done(body + ';', "added a missing ';'")
        return done(line[:col] + ';' + line[col:], "added a missing ';'")

    if message.startswith('cannot find symbol') and symbol:
        right = CANONICAL.get(symbol.lower())
        if right and right != symbol:
            fixed = _outside_strings(line, lambda part: re.sub(r'\b' + re.escape(symbol) + r'\b', right, part))
            return done(fixed, f"changed '{symbol}' to '{right}'")

    if message.startswith('package ') and message.endswith('does not exist'):
        # e.g. "package system does not exist" for system.out.println
        name = message.split()[1].split('.')[0]
        right = CANONICAL.get(name.lower())
        if right and right != name:
            fixed = _outside_strings(line, lambda part: re.sub(r'\b' + re.escape(name) + r'\b', right, part))
            return done(fixed, f"changed '{name}' to '{right}'")

    # A keyword typed with a capital letter (Public, Static, Class, Int ...).
    for kw in KEYWORDS:
        wrong = kw.capitalize()
        if wrong not in CANONICAL.values() and re.search(r'\b' + wrong + r'\b', _STRING.sub('""', line).split('//')[0]):
            fixed = _outside_strings(line, lambda part: re.sub(r'\b' + wrong + r'\b', kw, part))
            result = done(fixed, f"changed '{wrong}' to '{kw}'")
            if result:
                return result
    return None
