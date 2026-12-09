# JavaArena REST API

Base path `/api`. JSON in and out. Authentication is an httpOnly session cookie; unsafe methods need the
`X-CSRFToken` header (value of the `csrftoken` cookie, obtained from `GET /api/auth/csrf/`).
Every endpoint enforces the role on the server. `F` = faculty or admin, `A` = admin only, `S` = student,
`*` = any signed-in user, `-` = public. Errors: `{"detail": "..."}` or `{"field": ["message"]}` with 400/401/403/404/409/429/503.
Decimals (marks, scores) are returned as strings, e.g. `"9.50"`. Dates are ISO-8601.

## Auth and accounts (`/api/auth`)
| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/csrf/` | - | sets CSRF cookie |
| POST | `/login/` | - | `{email, password, portal: 'student'|'faculty', remember}` -> User. Rate limited. |
| POST | `/logout/` | * | 204 |
| GET, PATCH | `/me/` | * | PATCH `{full_name, designation?}` |
| POST | `/register/` | - | student: `{full_name, usn, email, department(id), semester, section, password}` |
| GET | `/departments/` | - | `[{id, name, code}]` |
| POST | `/password/change/` | * | `{current_password, new_password}` |
| POST | `/password/forgot/` | - | `{email}` (always 200) |
| POST | `/password/reset/` | - | `{token, password}` |
| GET, POST | `/invite/` | - | GET `?token=` -> `{email, full_name}`; POST `{token, full_name, designation, password}` |
| GET, POST | `/team/invites/` | A | POST `{email, full_name?, department?}` -> Invite + `invite_link` (shown once) |
| DELETE | `/team/invites/{id}/` | A | revoke a pending invite |
| GET | `/team/faculty/` | A | `[User]` |
| PATCH | `/team/faculty/{id}/` | A | `{is_active}` |
| GET, POST | `/students/` | F | GET `?search=&semester=&section=&department=&status=active|inactive&page=&page_size=` -> `{count, page, page_size, results: [User]}`; POST same body as register (+ optional `is_active`) |
| GET, PATCH | `/students/{id}/` | F | PATCH any of `{full_name, usn, email, department, semester, section, password, is_active}` |
| GET | `/audit/` | F | `[{id, actor, action, target_type, target_id, summary, ip_address, created_at}]` |

`User = {id, email, full_name, role: 'student'|'faculty'|'admin', is_active, department: {id,name,code}|null, usn, semester, section, designation, created_at, last_login, last_seen_at}`
`Invite = {id, email, full_name, department, invited_by, created_at, expires_at, status: 'pending'|'accepted'|'expired'}`

## Learning (`/api/learning`)
`Topic = {id, parent: id|null, title, description, objectives: string[], difficulty: 'Beginner'|'Intermediate'|'Advanced', order, prerequisites: id[], estimated_minutes, is_published, created_at, updated_at}`
`Lesson = {id, topic: id, title, order, content (sanitised HTML), key_points: string[], common_mistakes: string[], is_published, created_at, updated_at}`
`Material = {id, title, kind: 'pdf'|'image'|'notes'|'link', is_published, original_name, size_bytes, url, created_at}` (`url` is a link for `kind=link`, otherwise an authenticated download URL)

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/faculty/topics/` | F | tree: `[Topic + {subtopics: [same shape], lesson_count, published_lesson_count, material_count, problem_count, mcq_count}]` (subtopics are one level deep) |
| POST | `/faculty/topics/` | F | `{title, description?, objectives?, difficulty?, parent?, prerequisites?, estimated_minutes?, is_published?}` |
| POST | `/faculty/topics/reorder/` | F | `{ids: [topic ids in the new order]}` (send siblings of one parent) |
| GET | `/faculty/topics/{id}/` | F | `Topic + {lessons: [Lesson], materials: [Material], subtopics: [Topic], parent_title}` |
| PATCH, DELETE | `/faculty/topics/{id}/` | F | DELETE cascades to subtopics, lessons, materials |
| POST | `/faculty/topics/{id}/lessons/` | F | `{title, content, key_points, common_mistakes, is_published}` |
| POST | `/faculty/topics/{id}/materials/` | F | multipart `file` (+ `title`) or JSON `{title, url}` for a link. Allowed: pdf, png, jpg, gif, webp, txt, md, docx, pptx, java, zip; 15 MB. |
| GET | `/faculty/materials/` | F | `{lessons: [{id, title, is_published, updated_at, topic:{id,title}}], files: [Material + {topic}]}` |
| POST | `/faculty/lessons/reorder/` | F | `{ids}` |
| GET, PATCH, DELETE | `/faculty/lessons/{id}/` | F | GET adds `topic_title` |
| PATCH, DELETE | `/faculty/materials/{id}/` | F | PATCH `{title?, is_published?}` |
| POST | `/faculty/uploads/` | F | multipart `file` (image) -> `{url}` for the lesson editor |
| GET | `/files/{id}/` | * | file download; students only for published material |
| GET | `/syllabus/` | S | `{topics: [Topic + {subtopics, status: 'pending'|'in_progress'|'completed', lessons: [{id, title, completed}], completed_lessons}], total_topics, completed, in_progress, pending, percent}` |
| GET | `/topics/{id}/` | S | `Topic + {prerequisites: [{id,title}], status, lessons: [{id, title, content, key_points, common_mistakes, completed}], materials: [Material], problems: [ProblemBrief]}`. Opening a topic marks it in progress. |
| POST | `/topics/{id}/progress/` | S | `{completed: bool}` -> `{status}` |
| POST | `/lessons/{id}/progress/` | S | `{completed: bool}` |

## Question bank (`/api/questions`)
`CodingProblem (faculty) = {id, title, description, input_format, output_format, constraints, sample_input, sample_output, sample_explanation, difficulty: 'Easy'|'Medium'|'Hard', marks, topic: id|null, topic_title, time_limit_seconds (1-15), memory_limit_mb (64-512), is_active, in_library, starter_code, driver_code, test_cases: [{id, input_data, expected_output, is_hidden}], created_by_name, created_at, updated_at, stats: {test_cases, hidden, submissions, accepted}}`
`driver_code` is optional hidden code containing the marker `{{USER_CODE}}`; when present the student edits only `starter_code` (function-style problem).
`MCQ (faculty) = {id, statement, code_snippet, explanation, marks, difficulty, topic, topic_title, allow_multiple, is_active, options: [{id, text, is_correct}], created_at}`
`ProblemBrief (student) = {id, title, difficulty, marks, topic: {id,title}|null, problem_type: 'program'|'function', status: 'solved'|'attempted'|'unsolved'}`
`ProblemDetail (student) = ProblemBrief + {description, input_format, output_format, constraints, sample_input, sample_output, sample_explanation, time_limit_seconds, memory_limit_mb, starter_code, public_test_cases: [{input, expected}], hidden_test_case_count}`

| Method | Path | Role | Notes |
|---|---|---|---|
| GET, POST | `/faculty/coding/` | F | list `?topic=&difficulty=&active=true|false&search=`; plain array |
| GET, PATCH, DELETE | `/faculty/coding/{id}/` | F | sending `test_cases` replaces all of them. DELETE -> 409 if used in an exam |
| GET, POST | `/faculty/mcq/` | F | same filters |
| GET, PATCH, DELETE | `/faculty/mcq/{id}/` | F | sending `options` replaces all options (2-8; single-answer needs exactly one correct) |
| GET | `/problems/` | S | `?topic=&difficulty=&status=solved|unsolved|attempted&type=program|function&search=` -> `{results: [ProblemBrief], solved_count, total_count}` |
| GET | `/problems/{id}/` | S | ProblemDetail (never includes hidden cases or driver code) |

## Code execution and submissions (`/api/submissions`)
`CaseResult = {index, verdict, is_hidden, time_ms, memory_kb, input?, expected?, stdout?, stderr?}` (the optional fields are absent for hidden cases shown to students)
`JudgeResult = {status, passed_count, total_count, compile_output, execution_time_ms, memory_kb, cases: [CaseResult]}`
`RawRun = {status: 'Finished'|'Compilation Error'|'Runtime Error'|'Time Limit Exceeded'|'Memory Limit Exceeded'|'Internal Error', compile_output, stdout, stderr, exit_code, execution_time_ms, memory_kb}`
Verdicts: `Accepted`, `Wrong Answer`, `Compilation Error`, `Runtime Error`, `Time Limit Exceeded`, `Memory Limit Exceeded`, `Internal Error`.
`SubmissionBrief = {id, question: {id,title}, status, kind: 'practice'|'exam', passed_count, total_count, execution_time_ms, memory_kb, submitted_at}`
A 503 with `{detail}` means the execution service is unavailable.

| Method | Path | Role | Notes |
|---|---|---|---|
| POST | `/playground/` | * | `{code, stdin}` -> RawRun (free-form scratchpad, not stored) |
| POST | `/run/` | S | `{question, code}` -> JudgeResult + `mode:'samples'` (sample + public cases only); or `{question, code, custom_input}` -> RawRun + `mode:'custom'` |
| POST | `/submit/` | S | `{question, code}` -> 201 JudgeResult + `{id, submitted_at}` (all cases incl. hidden; stored) |
| GET | `/mine/` | S | `?question=&status=` -> `[SubmissionBrief]` |
| GET | `/{id}/` | * | SubmissionBrief + `{code, compile_output, cases}`; faculty also get `student` and hidden-case detail |
| GET | `/faculty/` | F | `?student=&question=&status=&limit=` -> `[SubmissionBrief + {student: {id, full_name, usn}}]` |
| POST | `/faculty/test-run/` | F | `{code, driver_code?, time_limit_seconds?, memory_limit_mb?, test_cases: [{input_data, expected_output, is_hidden}]}` -> JudgeResult (draft test run, not stored) |
| GET | `/faculty/runner-health/` | F | `{ok, docker, languages, max_concurrency, error?}` |
| GET | `/faculty/leaderboard/` | F | `?question=` -> `{scope, rows: [{rank, student_id, student, usn, semester, section, solved_count, last_solved_at}]}`; `?export=xlsx` downloads a spreadsheet |

## Examinations (`/api/exams`)
`ExamBrief = {id, title, instructions, semester: number|null, section, start_at, end_at, duration_minutes, total_marks, passing_marks, max_attempts, negative_marks, kind: 'mcq'|'coding'|'mixed'|'empty', phase: 'draft'|'upcoming'|'active'|'completed', question_count}`
`ExamDetail (faculty) = ExamBrief + {status: 'draft'|'published', shuffle_questions, allow_review, attempt_count, created_at, questions: [{exam_question_id, type: 'mcq'|'coding', id, marks, title, difficulty, topic}], students: [{id, full_name, usn}]}`
`ExamQuestion (student view) = {id, marks, type, mcq?: {id, statement, code_snippet, allow_multiple, options: [{id, text}]}, coding?: ProblemDetail}`
`AttemptRow = {attempt_id, attempt_no, status: 'submitted'|'auto_submitted', score, total_marks, passed, evaluated, mcq_correct, mcq_wrong, tab_switch_count, started_at, submitted_at}`
`StudentResult = {attempt_id, attempt_no, status, score, total_marks, passed, evaluated, submitted_at, started_at, exam: {id, title, passing_marks, allow_review}}`
`ReviewItem = {number, type, marks, awarded_marks, answered, is_correct, ...mcq: {statement, code_snippet, selected_options: id[], options: [{id, text, is_correct}], explanation} | coding: {title, problem_id, code, submission: {id, status, passed_count, total_count}|null}}`
`evaluated=false` means coding answers are still being judged; poll again in a few seconds.

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/faculty/` | F | `[ExamBrief + {status, attempt_count, allow_review}]` |
| POST | `/faculty/` | F | `{title, instructions, semester|null, section, start_at, end_at, duration_minutes, passing_marks, negative_marks, max_attempts, shuffle_questions, allow_review, questions: [{type, id, marks}], student_ids: []}` -> ExamDetail (created as draft) |
| GET, PATCH, DELETE | `/faculty/{id}/` | F | PATCH partial. `questions` cannot change once attempts exist (400). DELETE -> 409 if attempts exist; add `?force=1` to confirm. |
| POST | `/faculty/{id}/publish/` | F | `{publish: bool}` -> ExamDetail (validates questions / schedule) |
| GET | `/faculty/{id}/preview/` | F | ExamBrief + `{questions: [ExamQuestion]}` exactly as students see it |
| GET | `/faculty/{id}/results/` | F | `{exam: ExamBrief, summary: {students_attempted, in_progress, average, highest, lowest, pass_percentage}, attempts: [AttemptRow + {student: {id, full_name, usn, semester, section}}], questions: [{number, type, marks, title, answered, correct, attempts, average_marks}]}`; `?export=xlsx` downloads |
| GET | `/faculty/attempts/{id}/` | F | AttemptRow + `{exam: {id,title,passing_marks}, student, questions: [ReviewItem]}` |
| POST | `/faculty/attempts/{id}/` | F | re-run evaluation of coding answers -> `{evaluated, score}` |
| GET | `/` | S | `[ExamBrief + {attempts_used, in_progress_attempt: id|null, can_start, results: [StudentResult]}]` |
| POST | `/{id}/start/` | S | -> 201 `{attempt_id}` (returns the existing in-progress attempt if there is one) |
| GET | `/attempts/{id}/` | S | in progress: `{status:'in_progress', attempt_id, exam: {id, title, instructions, negative_marks, total_marks}, server_now, deadline_at, started_at, questions: [ExamQuestion + {answer: {selected_options, code, marked_for_review}}]}`; otherwise `{status, result: StudentResult}`. Use `deadline_at - server_now` for the countdown. |
| PUT | `/attempts/{id}/answers/{examQuestionId}/` | S | any of `{selected_options: id[], code, marked_for_review}` -> `{saved_at, server_now, deadline_at}`; 409 once time is up |
| POST | `/attempts/{id}/run/` | S | `{exam_question, code, custom_input?}` -> like `/submissions/run/` |
| POST | `/attempts/{id}/submit/` | S | -> `{status, result: StudentResult}` |
| POST | `/attempts/{id}/event/` | S | records a tab switch (204) |
| GET | `/results/` | S | `[StudentResult]` |
| GET | `/results/{attemptId}/` | S | StudentResult + `{mcq_correct, mcq_wrong, review_available, questions}`. With review: `[ReviewItem]`. Without: `[{number, type, marks, answered, title?, submission?}]` |

## Analytics (`/api/analytics`)
`Activity = [{date: 'YYYY-MM-DD', submissions, accepted}]`, `Verdicts = [{status, count}]`
`TopicPerformance = [{topic_id, topic, submissions, accepted, coding_success (%), mcq_answered, mcq_accuracy (%)}]`
`StudentOverview = {solved, solved_by_difficulty: {Easy, Medium, Hard}, total_problems, submissions, acceptance_rate, learning: {completed, in_progress, pending, total, percent}, exams_taken, exam_average_percent: number|null, activity: Activity, verdicts: Verdicts, topic_performance: TopicPerformance}`

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/faculty/dashboard/` | F | `{totals: {students, active_students, topics, published_topics, learning_materials, coding_questions, mcq_questions, active_exams, upcoming_exams, completed_exams, submissions}, acceptance_rate, verdicts, activity (14 days), recent_submissions: [SubmissionBrief + student], top_students: [{id, full_name, usn, solved}], upcoming: [ExamBrief]}` |
| GET | `/faculty/overview/` | F | `{topic_performance, problems: [{id, title, difficulty, attempts, accepted, solvers, success}], mcq_accuracy, mcq_answered, coding_success, exams: [{id, title, total_marks, attempts, average, highest, lowest, pass_percentage}], difficulty: [{difficulty, submissions, accepted, success}], verdicts, activity (30 days), learning_completion}` |
| GET | `/faculty/students/{id}/` | F | StudentOverview + `{student: User, recent_submissions: [SubmissionBrief], exam_history: [StudentResult]}` |
| GET | `/student/dashboard/` | S | StudentOverview + `{available_exams: [ExamBrief + {attempts_used, in_progress_attempt}], upcoming_exams, recent_submissions, recent_results: [StudentResult], continue_topic: {id, title, description, estimated_minutes, started}|null}` |
| GET | `/student/performance/` | S | StudentOverview |
