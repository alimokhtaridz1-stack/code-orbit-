# How Code Orbit is built

This page explains how changes are made, checked and kept safe.

## Workflow

Code Orbit is built with AI coding agents (Claude Code) following the
[Superpowers](https://github.com/obra/superpowers) workflow:

1. **Design first.** Each feature starts as a written design, agreed with the
   project owner. Then it becomes a plan of small tasks with exact rules,
   values and test names.
2. **Test first.** Every task writes failing tests, runs them to see them
   fail, then writes the code until they pass.
3. **Fresh reviewer per task.** After each task, a separate agent that did not
   write the code checks it twice: does it match the plan, and is it well built?
   Important problems go back for fixing and are checked again before the next task.
   Security-sensitive tasks (database rules, device storage, CSV export) get a
   security-focused reviewer, who also probes the rules on the emulator.
4. **At the end of the build:** a whole-branch review and a security review
   of everything.
5. **Nothing is called done without real tests.** Security and behaviour are
   only described as verified when an automated test proves it.

Rules every commit follows:

- Packages are installed with exact versions, and `package-lock.json` is committed.
- No secrets, private notes or student data are ever committed. Planning notes
  stay outside the repository.
- Question types stay unchanged once real quiz links use them. A change in
  behaviour gets a new version, and the old version stays.

## Tools

| Job | Tool |
|---|---|
| Planning, test-first work, reviews | Superpowers skills: brainstorming, writing plans, subagent-driven development, code review |
| Security review | Claude Code security review, plus security-focused reviewers on sensitive code |
| Database rules | Firebase Emulator Suite, `@firebase/rules-unit-testing` |
| Browser tests | Playwright, at desktop (1280x900) and phone (360x800) sizes, with keyboard and accessible-name checks |

## Running the tests

| Command | What it runs | Needs |
|---|---|---|
| `npm test` | Unit tests (Vitest) | Node only |
| `npm run typecheck` | TypeScript | Node only |
| `npm run test:ui` | Browser tests for the review page | Chrome, or `PW_CHROMIUM_PATH`; port 5183 free |
| `npm run test:rules` | Database rules on the Firestore emulator | Java 21+; port 8080 free; internet on first run |

Only one emulator run can use port 8080 at a time.

The quiz server and browser tests (`npm run test:functions`, `npm run test:e2e`) also test the teacher code. The
Functions emulator reads it from `functions/.secret.local`, which Git ignores. Create it once with a made-up test
value of 12 or more characters, never the real code:

```bash
printf 'TEACHER_INVITE_CODE=%s\n' 'local-test-only-code-2027' > functions/.secret.local
```

The tests read the value from that file. CI writes its own test value there before the tests.

## Security approach

- **This is a practice tool, not a secure exam.** An open quiz, including its
  answers, can be read by anyone who has its link, and scores are worked out
  in the student's browser. The rules check that a result is complete and adds
  up, not that it was earned honestly.
- **The database rules are the real gate.** The pages are static and public,
  so every rule is written as if someone sends requests by hand. Rules check
  every field name, type and size on every write, and only allow the exact
  changes the design allows. Each allowed action, and the main ways to misuse
  it, has a test.
- **Students cannot read other students' results**, and cannot list quizzes.
  A quiz link holds 16 random characters (about 79 bits), so links are
  practically impossible to guess.
- **Teachers** must sign in with a verified Google account and be approved by
  an owner. Teachers only see their own questions, quizzes and results.
- **Teacher text is always shown as plain text** (no HTML), with automatic
  text direction for Arabic.
- **Data saved on a student's device is never trusted.** It is checked by
  shape when loaded and thrown away if damaged or edited. A try for another
  nickname is never continued, and changing the computer clock never adds time.
- **CSV downloads** add a leading `'` to text cells that start like a
  spreadsheet formula (`=`, `+`, `-`, `@`, tab or carriage return), so a
  nickname cannot run anything in Excel or Sheets. Numbers are never changed.
- **Privacy:** no analytics, no cookies set by Code Orbit, no real names.
  Only nicknames, scores and right/wrong per question are saved.

## Scale (design targets)

Code Orbit is designed for **fewer than 100 students at the same time** on the
Firebase free plan, with no server code. Parts of this are still being built.

- A student's try costs 2 small document writes (start and finish), one read
  to load the quiz, plus a few reads made by the database rules themselves.
  Answers stay on the device until the end.
- Teacher results will load in groups of 500 tries and stop at 2,000 per view.
- Large deletes and merges will run in groups of 200 and can safely continue
  after an interruption.
- A browser test will run 20 students on one link at the same time and check
  that every try is saved.
- The free plan allowed 50,000 reads, 20,000 writes and 20,000 deletes per day
  when this was written (November 2026; check again before setup). That covers
  thousands of student tries per day. Teacher results views use reads much
  faster, because each view can read up to 2,000 tries.
- If the daily limit is reached, the pages will say so clearly instead of
  failing silently.

## Browsers

Aimed at current Chrome, Edge, Firefox and Safari, from 360 px wide.
Automated tests run in Chrome. Everything works with a keyboard, focus is
always visible, and reduced-motion settings are respected.
