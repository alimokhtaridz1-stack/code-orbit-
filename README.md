# MyLogiBoard

[MyLogiBoard](https://mylogiboard.web.app) provides coding practice, class quizzes and a shared homework library. The repository and Firebase project keep the historical Code Orbit name.

## What it does

- Students can [join a class](https://mylogiboard.web.app/?class=) with a six-character code or a class link. They enter a Logiscool username and choose a unique nickname once per branch. Usernames are self-reported.
- Standalone quiz links still work with a nickname and an optional class name or student ID.
- [Trainers](https://mylogiboard.web.app/teacher) use Google or verified email and password. Access requires approval or a valid teacher code. They create quizzes, manage their own classes, review results and share homework. PDFs are generated locally.
- The owner manages trainer approvals, courses, branches, ranking resets and semesters. Starting a new semester retires prior codes and clears the branch ranking.
- The built-in bank has 293 types across Blox (74 for courses 212 and 221), Mix (114 for 312) and Python (105 for 431). Trainers can also create fixed questions.

## Marking, stars and ranking

Cloud Functions generates questions and grades attempts. The student question payload excludes answer keys. Practice allows a check after each question. Quiz results show the feedback the trainer enables.

Both modes award one star at 50%, two at 75% and three at 100%. There is no daily star cap. Class quizzes allow unlimited retries while open. Branch rankings combine class attempts across levels and display nicknames and stars. Earlier achievement breaks ties. Standalone quizzes retain separate settings and rankings.

## Privacy and retention

See the [privacy page](https://mylogiboard.web.app/privacy). Quiz attempts, their private questions and linked student IDs expire after 30 days. Daily cleanup marks prior semesters as archived and removes class rosters 30 days after archiving. Branch nickname reservations persist across semesters. A username alone is not proof of identity. Never request a student's Logiscool password.

The frontend uses Preact and Vite. Firestore and Storage rules keep class administration, branch scores and homework records behind server functions. Only test with the local Firebase emulators and demo-code-orbit.

## Run it on your computer

You need:

- **Node.js 22.12 or newer** (22 LTS or 24 LTS) and **npm**
- **Java 21 or newer** for the Firebase emulators
- **Google Chrome**, only for the browser tests (or see `PW_CHROMIUM_PATH` below)

```bash
npm ci
npm ci --prefix functions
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

The production Hosting site is **mylogiboard**. An owner-authorized push to main runs [Tests](.github/workflows/tests.yml), then [Deploy](.github/workflows/deploy.yml) publishes Functions, Firestore rules and indexes, Storage rules and Hosting. Pull requests run checks only. Verify the live student, trainer and privacy pages in the deployment job. See [SETUP.md](SETUP.md) for configuration, manual recovery and authentication.

For local build checks, use the fictional values in the Tests workflow. The separate hosting check requires public origins matching firebase.json. Keep release secrets outside the repository.

## Project layout

```
src/config.ts   app name and the "unofficial" notice
src/quiz/       quiz engine: question types, random values, tries, scoring, timer, settings, link IDs
src/data/       saved data types, results, stars and ranking, CSV export, dashboard numbers
src/student/    student page, including the on-device resume store
src/teacher/    teacher pages
src/privacy/    privacy page
src/homework/   homework library, editor and PDF generation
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
