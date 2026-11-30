# Code Orbit

**Unofficial practice quiz. Not made or approved by Logiscool.**

Code Orbit is a free practice quiz for students getting ready for the Visual
Programming Exam (courses 221 and 212). Teachers make a quiz link and share it
with a class. Students open the link, type a nickname and answer exam-style
questions. Every retry gets new numbers, so students practise the idea, not
the answer.

> Status: **in development.** The quiz engine, the look and the question
> review page are finished and tested. The database rules, the data layer and
> the student and teacher pages are being built now. It is not ready for real
> students yet.

## What it does

**For students**

- Open one shared link, type a nickname, start. No account, no email, no real name.
- 28 question types: pen drawings, calculations, lists, signals, clones, text
  handling and more, shown in LEGO-style and Scratch-style blocks.
- Every retry changes the values, so the answers change too.
- Results show the score per section, which questions were right, and
  (if the teacher allows it) the correct answers with explanations.
- If the page is closed by mistake, the try continues on the same device.
  The timer keeps running and never gains time.

**For teachers**

- Sign in with Google. A site owner approves new teachers.
- Build quizzes from ready-made courses or their own questions.
- Each quiz gets a readable link, for example `sam-221-week3-k7m2x9…`
  (a name part plus 16 random characters, so links cannot be guessed).
- Settings per quiz: opening and closing dates, a soft try limit, shuffling,
  showing answers, and a time limit.
- A home dashboard, per-question results and CSV downloads.

## Privacy by design

- Students never sign in. Only a nickname and right/wrong per question are saved.
- No class lists, no real names, no personal links, no analytics, no cookies.
- The student page stores one item in the browser (the running try for that
  quiz) so it can resume. Nothing else.
- The student page only talks to this site and the database.
- See `privacy.html` for the full text shown to users.

## Tech

| Part | Choice |
|---|---|
| Pages | [Preact](https://preactjs.com/) + TypeScript (strict), built with [Vite](https://vite.dev/) |
| Database and sign-in | Firebase free plan (Firestore + Google sign-in), no paid services |
| Hosting | GitHub Pages (static files only, no server code) |
| Unit tests | [Vitest](https://vitest.dev/) |
| Browser tests | [Playwright](https://playwright.dev/) |
| Database rule tests | Firebase Emulator Suite with `@firebase/rules-unit-testing` |

## Run it on your computer

You need **Node.js 22 or newer** and **npm**. The database tests also need
**Java 21 or newer**.

```bash
npm install          # install everything (exact versions from package-lock.json)
npm run dev          # start the site at http://localhost:5173
```

Useful pages while developing:

- `/` the student page (needs a quiz link)
- `/teacher.html` the teacher pages
- `/review.html` the question review page: every question type, with
  **New values**, the answer and the explanation. Development only, not published.

## Test it

```bash
npm test             # unit tests (quiz engine, scoring, CSV, settings...)
npm run typecheck    # TypeScript checks
npm run test:ui      # browser tests for the look and the review page
npm run test:rules   # database security rules, against the local emulator
npm run build        # production build into dist/
```

Browser tests use your installed Google Chrome by default. To use another
Chromium, set `PW_CHROMIUM_PATH` to its path.

All automated tests use the made-up project `demo-code-orbit` and local
emulators. They never touch a real Firebase project.

## Publish it

Publishing is done by the project owner, step by step, with
`SETUP.md` (added near the end of the build). In short: create a free Firebase
project, publish the tested rules, put the public Firebase settings in the
site build, and turn on GitHub Pages. The site uses relative paths, so it works
at any address, for example `/code-orbit-/`.

## Project layout

```
src/quiz/      quiz engine: question types, random values, tries, scoring, timer
src/data/      saved data types, results, CSV export, dashboard numbers
src/student/   student page (including the on-device resume store)
src/teacher/   teacher pages
src/ui/        shared look and parts (questions, code blocks, drawings, dialogs)
src/review/    question review page (development only)
tests/unit/    unit tests
tests/e2e/     browser tests
tests/rules/   database rule tests
public/fonts/  Poppins font files and licence (served by the site itself)
```

## How it is built

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the workflow, the checks
every change goes through, the security approach and the scale limits.

## Licence and credits

- Fonts: Poppins, under the SIL Open Font License (see `public/fonts/LICENSE-Poppins.txt`).
- "Logiscool" is a trademark of its owner. This project is independent and is not
  made, approved or supported by Logiscool.
