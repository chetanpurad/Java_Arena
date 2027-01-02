# Hosting JavaArena on Render (free)

One Render web service runs everything: the website, the API and the Java compiler.
You share its link; students sign up, sign in with their USN and take examinations.
You do not need Docker or a running PC. Render builds the service from this repository.

## What you need (all free)

1. A **GitHub** account with this project pushed to a repository.
2. A **Neon** account (neon.tech) for the PostgreSQL database.
3. A **Render** account (render.com).

## Steps

### 1. Create the database (Neon)

1. Sign in at neon.tech and create a project (any name, nearest region).
2. Copy the **connection string**. It looks like
   `postgresql://user:password@ep-xxxx.region.aws.neon.tech/neondb?sslmode=require`.

### 2. Create the service (Render)

1. In Render choose **New > Blueprint** and select your GitHub repository.
   Render reads `render.yaml` and proposes one service called `javaarena`.
   For a free service, first add the line `plan: free` below `runtime: docker` in `render.yaml`; remove it again after
   the service exists, so that later pushes do not change the plan you choose in the dashboard.
2. Fill in the values it asks for:
   - `DATABASE_URL`: the Neon connection string from step 1.
   - `ADMIN_EMAIL`: your email. This becomes the first administrator (faculty) account.
   - `ADMIN_PASSWORD`: a strong password, at least 8 characters.
   - `FACULTY_LOGIN_KEY`: a secret word of your choice (letters, numbers, dashes), for example `kle-bca-staff-2026`.
     Faculty sign in at `/portal/<this word>`. Students never see this address.
3. Click **Apply**. The first build takes several minutes.

### 3. Use it

- Your link is `https://<service-name>.onrender.com`.
- **You:** open `/portal/<your FACULTY_LOGIN_KEY>` and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. Bookmark it.
  Invite other faculty from **Faculty Team** (the invitation link is shown on screen).
- **Students:** open the link, choose **Create student account**, then sign in with their **USN**.
- The starter question bank (12 coding problems, 10 MCQs) is created automatically. Edit or delete it freely.

## Limits of the free plan (please read)

- **Sleeps when idle.** After about 15 minutes without visitors the service sleeps; the next visit
  takes about a minute to wake it. Open the link a few minutes before an examination starts.
- **Java runs slowly.** The free service has very little CPU and 512 MB of memory. Compiling and
  running one Java program takes roughly 10 to 60 seconds, and programs run one at a time, so
  students wait in a queue. MCQ examinations are unaffected. For a coding examination with a whole
  class, use a paid Render plan (more CPU) or keep the class small.
- **Weaker isolation than the Docker sandbox.** On Render, student programs run as a separate
  restricted user inside the same service with time, memory and output limits. They cannot read the
  application's files, the database address or the secret key, but network access is not blocked.
- **Password-reset emails** need an email provider. Without one, reset links are only written to
  the service log. Add `EMAIL_HOST`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD` and
  `EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend` in Render to enable them.
- **Free database size** on Neon is limited (about 0.5 GB), which is plenty for a class.

## Running a coding examination for a whole class

The free plan runs one Java program at a time and each takes up to a minute, so it cannot serve a
class coding examination. For that, upgrade the service to a plan with at least one full CPU and
2 GB of memory for the examination period, then set these in **Environment** and let it redeploy:

| Setting | Free plan | 1 CPU, 2 GB | 2 CPU, 4 GB |
|---|---|---|---|
| `LOCAL_RUNNER_CONCURRENCY` (programs running at once) | 1 | 2 | 4 |
| `LOCAL_RUNNER_MAX_HEAP_MB` (memory per program) | 128 | 256 | 256 |
| `LOCAL_RUNNER_MAX_QUEUE` (programs allowed to wait) | 20 | 40 | 60 |

While programs wait, students see their place in the queue. When the queue is full, further runs are
asked to try again in a few seconds, so the rest of the site (MCQs, autosave) stays responsive.
Ask students to sign in a few minutes before the start time.

## Updating

Push changes to GitHub; Render rebuilds and redeploys automatically. Your data stays in Neon.

## Speed: how programs are compiled and started

Two things keep Run and Submit quick on a small plan. Both are built automatically with the site.

- **Always-running compiler.** The Java compiler starts once with the site and stays running, instead of
  starting from nothing for every program. It uses about 80 MB of memory. Set `LOCAL_RUNNER_COMPILE_SERVER=0`
  to switch it off (the site then compiles the old, slower way).
- **Prepared startup data.** The parts of Java that student programs normally use are prepared once when the
  site is built. Set `LOCAL_RUNNER_STARTUP_ARCHIVE=0` to switch it off.

If the always-running compiler ever stops, the site notices, compiles that program the old way and starts
a new compiler for the next one.

## Load test before a large examination

`scripts/loadtest.bat` (or `node scripts/loadtest.mjs`, Node 20+) lets up to 500 pretend students take an MCQ
examination on the real website: they sign in, start together, save answers and submit together. It then compares
all marks with the expected ones, prints a verdict and removes the pretend students and their examination.
It asks for the website link and an administrator's sign-in; the password is not stored. It refuses to run while a
student is writing a real examination. If it was interrupted, run `node scripts/loadtest.mjs --clean`.
It does not test coding questions, full-screen mode or the college network.
