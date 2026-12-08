# Code Orbit

**Unofficial practice quiz. Not made or approved by Logiscool.**

Code Orbit is a free practice quiz for students getting ready for the Visual
Programming Exam (courses 221 and 212). Teachers make a quiz link and share it
with a class. Students open the link, type a nickname and answer exam-style
questions. Every retry gets new numbers, so students practise the idea, not
the answer.

> **Status: built and tested. Not ready for real students** until the owner
> finishes the checks in [SETUP.md](SETUP.md#before-real-students).

## What it does

**For students**

- Open one shared link, type a nickname, start. No account, no email, no real name.
- 28 question types: pen drawings, calculations, lists, signals, clones, text
  handling and more, shown in LEGO-style and Scratch-style blocks.
- Every retry changes the values, so the answers change too.
- Each try draws a set number of questions (default 20) from the teacher's
  list. They are spread across sections, and unseen questions come first.
- **Practice mode** shows right or wrong after each question, with the
  correct answer and the explanation. Streak bursts appear at 3, 5 and 10.
- **Results** show the score per concept, highlight the weak concepts, and
  show the best streak.
- **Blue stars** are earned by good tries (see below).
- A **ranking** per link shows the top 10 nicknames and "your place".
- If the page is closed by mistake, the try continues on the same device.
  The timer keeps running, and changing the computer clock never adds time.

**For teachers**

- Sign in with Google. A site owner approves new teachers.
- Build quizzes from ready-made courses or from the shared question bank.
- The **shared question bank** is sorted by course and section. Each
  question shows "Added by <name>". Only the author can edit a question.
- Each quiz gets a readable link, for example `sam-221-week3-k7m2x9hq4rtz8bnc`:
  a name part plus 16 random characters, so links are practically impossible
  to guess. Anyone who is given the link can open the quiz while it is open.
- Per link, the teacher picks up to 60 questions and sets how many each try
  draws (default 20).
- Other settings per link: opening and closing dates, a soft try limit,
  shuffling, showing answers, practice mode, the time limit, and the ranking.
  Teachers can turn the ranking off.
- A home dashboard and a **Student results** page with per-question results
  and CSV downloads.

## Marking, stars and ranking

**Server marking.** The project uses the Firebase Blaze plan. Cloud Functions
mark every try. Correct answers never reach the student's browser before the
results. In practice mode, the answer is shown after each check.

**Blue stars** are set by the server, never by the browser:

- Exam-style tries: 70% earns 1 star, 90% earns 2 stars, 100% earns 3 stars.
- Practice tries: 1 star when every question is checked and at least 50% are right.
- A link gives at most 6 stars per day.

**Ranking.** Each link has its own ranking. It shows the top 10 nicknames and
"your place". Teachers can turn it off.

## Privacy by design

- Students never sign in. Only a nickname, the scores, the stars and
  right/wrong per question are saved in the database.
- No class lists, no real names, no personal links, no analytics, and no
  cookies set by Code Orbit. Teacher sign-in uses Google's own sign-in pages.
- For each quiz, the student page keeps one item in the browser: the nickname,
  the running try and the last finished try, so it can resume and apply the
  retry rules. The Firebase library may keep its own small technical data in
  the browser. Nothing else is stored.
- A browser test checks that the student page talks only to this site, the
  database and the quiz server, and keeps nothing else in the browser.
- Tries are deleted automatically 30 days after they start. Deletion runs
  once a day, so it can take up to one more day (SETUP.md section 13).
- The full privacy text is on the privacy page (`/privacy`).

Results are for practice, not official grades.

## Tech

| Part | Choice |
|---|---|
| Pages | [Preact](https://preactjs.com/) + TypeScript (strict), built with [Vite](https://vite.dev/) |
| Database and sign-in | Firebase (Firestore + Google sign-in) |
| Quiz server | Firebase Cloud Functions on the Blaze plan (very likely $0 a month at this size) |
| Hosting | Firebase Hosting (static files only), site `code-practice-uae-2027`, with a Content-Security-Policy per page |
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
  `/privacy.html` the privacy page (on Hosting: `/teacher` and `/privacy`). They need the Firebase emulators
  (`npm run test:e2e` starts them for the browser tests).

## Test it

The **Tests** workflow (`.github/workflows/tests.yml`) runs every check on each
push to `main` and on pull requests. After a push to `main` whose tests all
passed, it publishes the site (SETUP.md section 9.2). These are the suites:

```bash
npm test             # unit tests (quiz engine, scoring, stars, CSV, settings, device storage...)
npm run typecheck    # TypeScript checks (site and quiz server)
npm run test:ui      # browser tests for the look and the review page
npm run test:rules   # database security rules, against the local emulator
npm run test:data    # data layer, against the Auth and Firestore emulators
npm run test:functions  # quiz server (marking, stars, ranking, 30-day deletion), against the emulators
npm run test:e2e     # browser tests against the emulators (Auth, Firestore, quiz server)
npm run check        # every check, the production build and the build checks
npm run check:hosting  # after a build: the build and the Content-Security-Policy agree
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

The site is on **Firebase Hosting**: https://code-practice-uae-2027.web.app
(site `code-practice-uae-2027`). Follow [SETUP.md](SETUP.md). In short: create
a Firebase project on the Blaze plan with a $1 budget alert, put the public
settings and privacy details in `.env.production.local` on your own computer,
then deploy from that computer:

```bash
npx firebase deploy --only functions,firestore --project your-project  # rules, indexes, quiz server first
npx firebase deploy --only hosting --project your-project              # then the website
```

- The hosting deploy first runs the type checks, the unit tests, the
  production build, `npm run check:build` and `npm run check:hosting` (the
  `predeploy` in `firebase.json`). It stops at the first failure.
- GitHub only runs the tests. It never publishes and holds no Firebase key or
  build value.
- The website needs build values such as `VITE_FUNCTIONS_REGION`. They are
  listed in [SETUP.md](SETUP.md#7-build-values). A production build stops if
  one is missing.
- `firebase.json` gives every page its security headers, including a
  Content-Security-Policy (SETUP.md, section 9.1). The pages are served
  without `.html`: `/teacher`, `/privacy`.

To look at a build as Hosting serves it, with the same headers:

```bash
npm run build
node scripts/serve-hosting.mjs
# then open http://127.0.0.1:4173/
```

## Project layout

```
src/config.ts   app name and the "unofficial" notice
src/quiz/       quiz engine: question types, random values, tries, scoring, timer, settings, link IDs
src/data/       saved data types, results, stars and ranking, CSV export, dashboard numbers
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
