"""
Reads MCQs from an Excel (.xlsx) or CSV file.

The sheet needs a heading row with: Question, Option A, Option B ... and Correct Answer. Marks, Difficulty
and Explanation are optional. Every row is checked on its own: good rows can be added even when others
have mistakes, and each mistake is reported with its row number in the file.
"""
import csv
import datetime
import io
import re
import zipfile
from decimal import Decimal, InvalidOperation

from openpyxl import Workbook, load_workbook

MAX_FILE = 2 * 1024 * 1024
MAX_UNPACKED = 40 * 1024 * 1024
MAX_ROWS = 500
LETTERS = 'ABCDEFGH'

HEADINGS = {
    'question': 'question', 'questions': 'question', 'question text': 'question', 'statement': 'question', 'mcq': 'question',
    'correct answer': 'correct', 'correct answers': 'correct', 'correct option': 'correct', 'correct options': 'correct',
    'correct': 'correct', 'answer': 'correct', 'answers': 'correct', 'right answer': 'correct', 'key': 'correct', 'answer key': 'correct',
    'marks': 'marks', 'mark': 'marks', 'difficulty': 'difficulty', 'level': 'difficulty',
    'explanation': 'explanation', 'reason': 'explanation',
}


class ImportProblem(Exception):
    """The file as a whole cannot be used."""


def _heading(value):
    text = re.sub(r'[^a-z0-9]+', ' ', str(value or '').lower()).strip()
    if text in HEADINGS:
        return HEADINGS[text]
    m = re.fullmatch(r'(?:option|choice|opt) ?([a-h1-8])|([a-h])', text)
    if m:
        which = m.group(1) or m.group(2)
        return LETTERS.index(which.upper()) if which.isalpha() else int(which) - 1
    return None


def _text(cell):
    """A cell as the person sees it in Excel."""
    value = getattr(cell, 'value', cell)
    if value is None:
        return ''
    if isinstance(value, bool):
        return 'True' if value else 'False'
    if isinstance(value, (datetime.datetime, datetime.date, datetime.time, datetime.timedelta)):
        raise ValueError('Excel changed a cell to a date or time. Select that column, set its format to Text and type it again.')
    if isinstance(value, (int, float)):
        if '%' in str(getattr(cell, 'number_format', '') or ''):
            return f'{value * 100:g}%'
        return str(int(value)) if float(value).is_integer() else repr(value)
    return str(value).replace('_x000D_', '').replace('\r\n', '\n').strip()


def _rows(upload):
    """The rows of the first sheet that has the needed headings, as (row number, cells)."""
    name = (upload.name or '').lower()
    if upload.size > MAX_FILE:
        raise ImportProblem('The file is larger than 2 MB. Remove pictures or split it into smaller files.')
    data = upload.read()
    if name.endswith('.csv'):
        try:
            text = data.decode('utf-8-sig')
        except UnicodeDecodeError:
            text = data.decode('cp1252', 'replace')
        return [list(enumerate(csv.reader(io.StringIO(text)), start=1))]
    if name.endswith('.xls'):
        raise ImportProblem('This is an old Excel file (.xls). Open it in Excel, choose Save As and select "Excel Workbook (.xlsx)".')
    if not name.endswith('.xlsx'):
        raise ImportProblem('Choose an Excel file (.xlsx) or a CSV file.')
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            if sum(i.file_size for i in z.infolist()) > MAX_UNPACKED:
                raise ImportProblem('The file is too large when opened. Split it into smaller files.')
        book = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
        sheets = []
        for ws in book.worksheets:
            rows = []
            for n, cells in enumerate(ws.iter_rows(max_row=5000, max_col=40), start=1):
                rows.append((n, list(cells)))
            sheets.append(rows)
        return sheets
    except ImportProblem:
        raise
    except Exception:
        raise ImportProblem('This file could not be opened. Save it again in Excel as "Excel Workbook (.xlsx)" and remove any password.')


def _table(sheets):
    for rows in sheets:
        for i, (_, cells) in enumerate(rows[:15]):
            columns = {}
            for c, cell in enumerate(cells):
                key = _heading(getattr(cell, 'value', cell))
                if key is not None:
                    columns.setdefault(key, c)
            if 'question' in columns and 'correct' in columns and 0 in columns and 1 in columns:
                return columns, rows[i + 1:]
    raise ImportProblem('The headings were not found. The sheet needs a row with Question, Option A, Option B and Correct Answer. Download the sample file to see it.')


def _which(answer, options):
    """Positions of the options meant by one answer: a letter, a number or the option's own text."""
    found = {i for i, text in options.items() if text.casefold() == answer.casefold()}
    short = re.sub(r'^(?:option|opt)\b', '', answer.strip().lower()).strip(' .():')
    place = None
    if re.fullmatch('[a-h]', short):
        place = LETTERS.index(short.upper())
    elif re.fullmatch('[1-8]', short):
        place = int(short) - 1
    if place in options:
        found.add(place)
    return found


def _correct(answer, options):
    if not answer:
        raise ValueError('The correct answer is missing.')
    found = _which(answer, options)
    if not found:
        for part in re.split(r'\s*(?:[,;&/|+\n]|\band\b)\s*', answer, flags=re.I):
            if not part:
                continue
            one = _which(part, options)
            if len(one) != 1:
                raise ValueError(f'The correct answer "{answer[:60]}" does not match any option. Write its letter, for example B, or A, C for two answers.')
            found |= one
    elif len(found) > 1:
        raise ValueError(f'The correct answer "{answer[:60]}" can mean two different options. Write the complete text of the option in a different way, or use its letter.')
    return sorted(found)


def _question(columns, cells):
    def get(key):
        c = columns.get(key)
        return _text(cells[c]) if c is not None and c < len(cells) else ''

    statement = get('question')
    options = {i: text for i in range(len(LETTERS)) if (text := get(i))}
    if not statement and not options:
        return None
    if not statement:
        raise ValueError('The question is missing.')
    if len(options) < 2:
        raise ValueError('At least two options are needed.')
    if len({t.casefold() for t in options.values()}) < len(options) and len(set(options.values())) < len(options):
        raise ValueError('Two options have the same text.')
    if len(statement) > 5000 or any(len(t) > 2000 for t in options.values()):
        raise ValueError('The question or an option is too long.')
    correct = _correct(get('correct'), options)
    marks = get('marks')
    if marks:
        try:
            value = Decimal(marks)
        except InvalidOperation:
            value = Decimal(-1)
        if not value.is_finite() or not Decimal('0.25') <= value <= 9999:
            raise ValueError(f'The marks "{marks[:20]}" are not valid. Enter a number of 0.25 or more.')
        marks = f'{value.normalize():f}'
    difficulty = get('difficulty').capitalize() or 'Easy'
    if difficulty not in ('Easy', 'Medium', 'Hard'):
        raise ValueError(f'The difficulty "{difficulty[:20]}" is not valid. Write Easy, Medium or Hard.')
    order = list(options)
    return {'statement': statement, 'options': [options[i] for i in order], 'correct': [order.index(i) for i in correct],
            'marks': marks, 'difficulty': difficulty, 'explanation': get('explanation')[:5000]}


def read(upload):
    """(questions, errors): questions carry their row number in the file."""
    columns, rows = _table(_rows(upload))
    questions, errors, seen = [], [], {}
    for number, cells in rows:
        try:
            q = _question(columns, cells)
            if q is None:
                continue
            key = same(q['statement'], q['options'])
            if key in seen:
                raise ValueError(f'This is the same question as in row {seen[key]}.')
            seen[key] = number
            questions.append({'row': number, **q})
        except ValueError as exc:
            errors.append({'row': number, 'message': str(exc)})
        if len(questions) + len(errors) > MAX_ROWS:
            raise ImportProblem(f'One file can have at most {MAX_ROWS} questions. Split it into smaller files.')
    if not questions and not errors:
        raise ImportProblem('There are no questions below the headings.')
    return questions, errors


def same(statement, options):
    return ' '.join(statement.split()).casefold(), tuple(sorted(' '.join(o.split()) for o in options))


def sample():
    """The sample workbook faculty fill in."""
    from openpyxl.styles import Alignment, Font, PatternFill
    wb = Workbook()
    ws = wb.active
    ws.title = 'Questions'
    headings = ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Marks', 'Difficulty', 'Explanation']
    ws.append(headings)
    ws.append(['What is the capital of India?', 'Mumbai', 'New Delhi', 'Chennai', 'Kolkata', 'B', 1, 'Easy', 'New Delhi is the capital.'])
    ws.append(['Which of these are prime numbers?', '2', '4', '5', '9', 'A, C', 2, 'Medium', 'Two answers: write both letters.'])
    for i, width in enumerate((50, 20, 20, 20, 20, 16, 8, 12, 40), start=1):
        column = ws.cell(row=1, column=i).column_letter
        ws.column_dimensions[column].width = width
        head = ws.cell(row=1, column=i)
        head.font, head.fill = Font(bold=True), PatternFill('solid', fgColor='FFE9A8')
        for r in range(1, MAX_ROWS + 2):
            cell = ws.cell(row=r, column=i)
            cell.alignment = Alignment(wrap_text=True, vertical='top')
            if 2 <= i <= 6:
                cell.number_format = '@'             # text: Excel must not turn 1/2 into a date
    ws.freeze_panes = 'A2'
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()
