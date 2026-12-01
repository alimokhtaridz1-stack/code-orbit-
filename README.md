# Code Orbit

**Unofficial practice quiz. Not made or approved by Logiscool.**

Code Orbit is a free practice quiz for students getting ready for the Visual
Programming Exam (courses 221 and 212). Teachers make a quiz link and share it
with a class. Students open the link, type a nickname and answer exam-style
questions. Every retry gets new numbers, so students practise the idea, not
the answer.

> **Status: built and tested. Not ready for real students** until the owner
> finishes the checks in [SETUP.md](SETUP.md#before-real-students).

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
- A browser test checks that the student page talks only to this site, the
  database and the quiz server, and keeps nothing else in the browser.
- The full privacy text is on `privacy.html`.

**Answers never reach the student's browser.** A small quiz server (Firebase
Cloud Functions) builds each try, marks it and saves the result, so a student
with browser tools cannot read the answers or send a score they did not earn.
Results are still for practice, not official grades.

## Tech

| Part | Choice |
|---|---|
| Pages | [Preact](https://preactjs.com/) + TypeScript (strict), built with [Vite](https://vite.dev/) |
| Database and sign-in | Firebase (Firestore + Google sign-in) |
| Quiz server | Firebase Cloud Functions on the Blaze plan (very likely $0 a month at this size) |
| Hosting | GitHub Pages (static files only) |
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
- `/?quiz=...` is the student page, `/teacher.html` the teacher pages and
  `/privacy.html` the privacy page. They need the Firebase emulators
  (`npm run test:e2e` starts them for the browser tests).

## Test it

```bash
npm test             # unit tests (quiz engine, scoring, CSV, settings, device storage...)
npm run typecheck    # TypeScript checks
npm run test:ui      # browser tests for the look and the review page
npm run test:rules   # database security rules, against the local emulator
npm run test:e2e     # browser tests against the emulators (Auth, Firestore, quiz server)
npm run check        # every check, the production build and the build checks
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

Follow [SETUP.md](SETUP.md). In short: create a Firebase project on the Blaze
plan with a $1 budget alert, deploy the rules, indexes and quiz server from
your own computer, add the public settings and privacy details, then start the
**Publish site** workflow by hand. It publishes only the website.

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
functions/      the quiz server (Cloud Functions)
scripts/        serving dist/ under a subfolder, the browser test runner, picture and build checks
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
