/**
 * The steps of the examination editor and everything that can be wrong in them.
 * `errors` stop the examination from being saved at all; `blockers` only stop it from being published, so an
 * unfinished examination can still be kept as a draft.
 */
export interface ExamForm {
  title: string; subject: string; instructions: string; semester: string; section: string; start_at: string; end_at: string;
  duration_minutes: string; max_attempts: string; passing_marks: string; negative_marks: string;
  shuffle_questions: boolean; allow_review: boolean; require_fullscreen: boolean; max_violations: string; mcq_pick: string; coding_pick: string;
}
export interface CheckedQuestion { type: 'mcq' | 'coding'; marks: string }

export const STEPS = [
  { id: 'name', label: 'Name', title: 'Name your examination', help: 'Students see this name and the instructions.', fields: ['title', 'subject', 'instructions'] },
  { id: 'students', label: 'Students', title: 'Who will take it?', help: 'Choose a semester and section, or pick students one by one.', fields: ['semester', 'section', 'student_ids'] },
  { id: 'time', label: 'Date and time', title: 'When is it?', help: 'Students can start at any time between the start and the end.', fields: ['start_at', 'end_at', 'duration_minutes', 'max_attempts'] },
  { id: 'questions', label: 'Questions', title: 'Choose the questions', help: 'Press Add on every question you want in this examination.', fields: ['questions'] },
  { id: 'marks', label: 'Marks', title: 'Give the marks', help: 'Every question needs marks. Fill them all at once, or one by one.', fields: ['marks', 'mcq_pick', 'coding_pick', 'passing_marks', 'negative_marks'] },
  { id: 'rules', label: 'Rules', title: 'Examination rules', help: 'The usual settings are already chosen. Change them only if you need to.', fields: ['max_violations'] },
  { id: 'check', label: 'Check and publish', title: 'Check and publish', help: 'Read everything once more. Students see the examination after you publish it.', fields: [] },
] as const;
export const LAST_STEP = STEPS.length - 1;

export const FIELD_NAME: Record<string, string> = {
  title: 'Examination name', subject: 'Subject', instructions: 'Instructions', semester: 'Semester', section: 'Section', student_ids: 'Students', start_at: 'Start', end_at: 'End',
  duration_minutes: 'Duration', max_attempts: 'Attempts', questions: 'Questions', marks: 'Marks', mcq_pick: 'MCQs per student', coding_pick: 'Coding questions per student',
  passing_marks: 'Passing marks', negative_marks: 'Negative marks', max_violations: 'Violations',
};

export const hasMarks = (q: { marks: string }) => Number(q.marks) >= 0.25 && Number(q.marks) <= 9999;
const whole = (text: string, low: number, high: number) => text.trim() !== '' && Number.isInteger(Number(text)) && Number(text) >= low && Number(text) <= high;
const amount = (text: string) => text.trim() !== '' && Number(text) >= 0 && Number(text) <= 9999;
const time = (minutes: number) => {
  const h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
  return [h ? `${h} hour${h === 1 ? '' : 's'}` : '', m || !h ? `${m} minute${m === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ');
};

/** Minutes between start and end, or null while one of them is missing or wrong. */
export function windowMinutes(form: ExamForm) {
  const minutes = (new Date(form.end_at).getTime() - new Date(form.start_at).getTime()) / 60_000;
  return minutes > 0 ? minutes : null;
}
export const windowText = (form: ExamForm) => { const m = windowMinutes(form); return m === null ? '' : time(m); };

/** `locked`: students have already started, so questions, and a schedule that is over, are left alone. */
export function checkExam(form: ExamForm, questions: CheckedQuestion[], locked: boolean, now = Date.now()) {
  const errors: Record<string, string> = {};
  const blockers: Record<string, string> = {};

  if (!form.title.trim()) errors.title = 'Enter a name for the examination.';

  const start = new Date(form.start_at).getTime(), end = new Date(form.end_at).getTime();
  if (Number.isNaN(start)) errors.start_at = 'Choose the start date and time.';
  if (Number.isNaN(end)) errors.end_at = 'Choose the end date and time.';
  else if (end <= start) errors.end_at = 'The end must be later than the start.';
  else if (!locked && end <= now) blockers.end_at = 'This time is already over. Choose a later end.';
  const open = windowMinutes(form);
  if (form.duration_minutes.trim() === '') errors.duration_minutes = 'Enter how many minutes each student gets.';
  else if (!whole(form.duration_minutes, 1, 600)) errors.duration_minutes = 'The duration must be a whole number from 1 to 600 minutes.';
  else if (!locked && open !== null && Number(form.duration_minutes) > open) {
    errors.duration_minutes = `The duration is ${time(Number(form.duration_minutes))}, but the examination is open for only ${time(open)}. Make the duration shorter or the end later.`;
  }
  if (!whole(form.max_attempts, 1, 10)) errors.max_attempts = 'Enter a whole number from 1 to 10.';

  // What one student is examined for. When fewer questions are shown than chosen, everyone gets a random selection.
  let total = 0, shown = 0;
  const counts = { mcq: 0, coding: 0 };
  let unequal = '';
  for (const kind of ['mcq', 'coding'] as const) {
    const group = questions.filter((q) => q.type === kind);
    const field = `${kind}_pick`;
    const text = form[field as 'mcq_pick' | 'coding_pick'].trim();
    const name = kind === 'mcq' ? 'MCQ' : 'coding question';
    const pick = Number(text) || 0;
    counts[kind] = group.length;
    if (!locked && text !== '' && !whole(text, 0, 500)) errors[field] = 'Enter a whole number, or leave it empty to show all.';
    else if (!locked && pick > group.length) errors[field] = `You chose only ${group.length} ${name}${group.length === 1 ? '' : 's'}, so ${pick} cannot be shown.`;
    if (pick > 0 && pick < group.length) {
      if (group.every(hasMarks) && new Set(group.map((q) => Number(q.marks))).size > 1) {
        unequal ||= `Give every ${name} the same marks: each student gets a random ${pick} of ${group.length}, and the total must be equal for everyone.`;
      }
      total += pick * (Number(group[0].marks) || 0);
      shown += pick;
    } else {
      total += group.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);
      shown += group.length;
    }
  }
  total = Math.round(total * 100) / 100;

  const unmarked = questions.filter((q) => !hasMarks(q)).length;
  if (!questions.length) blockers.questions = 'No questions are selected. Add at least one question.';
  if (!locked && unmarked) errors.marks = `${unmarked} question${unmarked === 1 ? ' has' : 's have'} no marks. Enter at least 0.25 for each one.`;
  else if (!locked && unequal) errors.marks = unequal;

  if (!amount(form.passing_marks)) errors.passing_marks = 'Enter the passing marks (0 or more).';
  else if (questions.length && !errors.marks && !errors.mcq_pick && !errors.coding_pick && Number(form.passing_marks) > total) {
    blockers.passing_marks = `The passing marks are ${Number(form.passing_marks)}, but the whole examination is for ${total}.`;
  }
  if (!amount(form.negative_marks)) errors.negative_marks = 'Enter 0 for no negative marking.';
  if (!whole(form.max_violations, 0, 20)) errors.max_violations = 'Enter a whole number from 0 to 20.';

  return { errors, blockers, totals: { ...counts, shown, total } };
}

export const stepOf = (field: string) => { const i = STEPS.findIndex((s) => (s.fields as readonly string[]).includes(field)); return i < 0 ? LAST_STEP : i; };
