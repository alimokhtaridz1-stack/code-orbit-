# Code Orbit

**Unofficial practice quiz. Not made or approved by Logiscool.**

Code Orbit is a free practice quiz for students getting ready for the Visual
Programming Exam (courses 221 and 212). Teachers make a quiz link and share it
with a class. Students open the link, type a nickname and answer exam-style
questions. Every retry gets new numbers, so students practise the idea, not
the answer.

> **Status: in development. Not ready for real students.**
>
> | Part | State |
> |---|---|
> | Quiz engine: 28 question types, random values, tries, scoring, timer | Built and tested |
> | Look, shared parts and the question review page | Built and tested |
> | Settings, on-device resume, CSV export, dashboard numbers (logic only) | Built and tested |
> | Database security rules | Built and tested against the local emulator |
> | Data layer, student pages, teacher pages, privacy page, `SETUP.md` | Being built |

## What it will do

**For students**

- Open one shared link, type a nickname, start. No account, no email, no real name.
- 28 question types: pen drawings, calculations, lists, signals, clones, text
  handling and more, shown in LEGO-style and Scratch-style blocks.
- Every retry changes the values, so the answers change too.
- Results show the score per section, which questions were right, and
  (if the teacher allows it) the correct answers with explanations.
- If the page is closed by mistake, the try continues on the same device.
  The timer keeps running, and changing the computer clock never adds time.

**For teachers**

- Sign in with Google. A site owner approves new teachers.
- Build quizzes from ready-made courses or their own questions.
- Each quiz gets a readable link, for example `sam-221-week3-k7m2x9hq4rtz8bnc`:
  a name part plus 16 random characters, so links are practically impossible
  to guess. Anyone who is given the link can open the quiz while it is open.
- Settings per quiz: opening and closing dates, a soft try limit, shuffling,
  showing answers, and a time limit.
- A home dashboard, per-question results and CSV downloads.

## Privacy by design

- Students never sign in. Only a nickname, the scores and right/wrong per
  question are saved in the database.
- No class lists, no real names, no personal links, no analytics, and no
  cookies set by Code Orbit. Teacher sign-in uses Google's own sign-in pages.
- For each quiz, the student page keeps one item in the browser: the nickname,
  the running try and the last finished try, so it can resume and apply the
  retry rules. The Firebase library may keep its own small technical data in
  the browser. Nothing else is stored.
- Planned, and to be checked by a browser test: the student page talks only to
  this site and the database.
- The full privacy text will be on `privacy.html`. It is a placeholder for now.

**This is a practice tool, not a secure exam.** An open quiz, including its
answers, can be read by anyone who has its link, and scores are worked out in
the student's browser. The database rules check that a result is complete and
adds up, not that it was earned honestly. Do not use Code Orbit for marks that
matter.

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

You need:

- **Node.js 22.12 or newer** (22 LTS or 24 LTS) and **npm**
- **Java 21 or newer**, only for the database rule tests
- **Google Chrome**, only for the browser tests (or see `PW_CHROMIUM_PATH` below)

```bash
npm install          # install exact versions from package-lock.json
npm run dev          # start the site at http://localhost:5173 (or the next free port Vite prints)
```

`npm install` may print audit warnings from development-only tools such as
firebase-tools. They are not part of the published site.

Pages while developing:

- **`/review.html` is the main page to look at today.** It shows every question
  type with **New values**, the answer and the explanation. Development only,
  never published.
- `/`, `/teacher.html` and `/privacy.html` are placeholders until the student,
  teacher and privacy pages are built.

## Test it

```bash
npm test             # unit tests (quiz engine, scoring, CSV, settings, device storage...)
npm run typecheck    # TypeScript checks
npm run test:ui      # browser tests for the look and the review page
npm run test:rules   # database security rules, against the local emulator
npm run build        # production build into dist/ (does not type-check: run typecheck first)
```

Good to know:

- Browser tests use your installed Google Chrome. To use another Chromium,
  set `PW_CHROMIUM_PATH` to its path. They start their own dev server on
  port 5183 and stop if that port is busy.
- The first `test:rules` run downloads the Firestore emulator (needs internet
  and Java). It uses port 8080 (see `firebase.json`) plus a few helper ports
  it prints.
- All automated tests use the made-up project `demo-code-orbit` and local
  emulators. They never touch a real Firebase project.

## Publish it

`SETUP.md` is not written yet, and the site cannot be published until the
remaining pages are built. The plan in short: create a free Firebase project,
publish the tested rules, put the public Firebase settings in the site build,
and turn on GitHub Pages.

The site uses relative paths, so it works at any address. To check a build
under a subfolder, like GitHub Pages does:

```bash
npm run build
BASE_PATH=/code-orbit-/ node scripts/serve-subpath.mjs
# then open http://127.0.0.1:4173/code-orbit-/
```

## Project layout

```
src/config.ts   app name and the "unofficial" notice
src/quiz/       quiz engine: question types, random values, tries, scoring, timer, settings, link IDs
src/data/       saved data types, results, CSV export, dashboard numbers
src/student/    student page, including the on-device resume store
src/teacher/    teacher pages
src/privacy/    privacy page
src/ui/         shared look and parts (questions, code blocks, drawings, dialogs)
src/review/     question review page (development only)
tests/unit/     unit tests
tests/e2e/      browser tests
tests/rules/    database rule tests
scripts/        serve-subpath.mjs: serve dist/ under a subfolder, like GitHub Pages
public/fonts/   Poppins font files and licence (served by the site itself)
firestore.rules database security rules
```

## How it is built

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the workflow, the checks
every change goes through, the security approach and the scale targets.

## Contributing

Changes follow the workflow in `docs/DEVELOPMENT.md`: design first, tests
first, then review. Please open an issue before starting larger work.

## Reporting a security problem

Please do not open a public issue. Use the **Report a vulnerability** button on
this repository's **Security** tab, so the owner can fix it privately first.

## Licence and credits

- Code: © the Code Orbit project owner. All rights reserved. The code is
  public to read, but it may not be copied, changed or reused without
  permission.
- Fonts: Poppins, under the SIL Open Font License (see `public/fonts/LICENSE-Poppins.txt`).
- "Logiscool" is a trademark of its owner. This project is independent and is
  not made, approved or supported by Logiscool.
