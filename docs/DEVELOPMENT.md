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
4. **Whole-branch review** at the end, plus a security review of everything.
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
| Planning, test-first work, reviews | Superpowers skills (brainstorming, writing plans, subagent-driven development, code review) |
| Security review | Claude Code security review, security-focused reviewers on sensitive code, and the Security Guidance plugin where installed |
| Look and user experience | Frontend Design skill where installed, keyboard and screen-reader checks in browser tests |
| Database rules | Firebase Emulator Suite, `@firebase/rules-unit-testing` |
| Browser tests | Playwright, at desktop (1280x900) and phone (360x800) sizes |

## Security approach

- **The database rules are the real gate.** The pages are static and public,
  so every rule is written as if someone sends requests by hand. Rules check
  every field name, type and size on every write, and only allow the exact
  changes the design allows. Every allowed and refused action has a test.
- **Students cannot read other students' results**, and cannot list quizzes.
  A quiz link holds 16 random characters (about 79 bits), so links cannot be guessed.
- **Teachers** must sign in with a verified Google account and be approved by
  an owner. Teachers only see their own questions, quizzes and results.
- **Teacher text is always shown as plain text** (no HTML), with automatic
  text direction for Arabic.
- **Data saved on a student's device is never trusted.** It is checked by
  shape when loaded and thrown away if damaged or edited. A try for another
  nickname is never continued, and changing the computer clock never adds time.
- **CSV downloads** neutralise cells that start like a spreadsheet formula
  (`=`, `+`, `-`, `@`), so a nickname cannot run anything in Excel or Sheets.
- **Privacy:** no analytics, no cookies, no real names. Only nicknames and
  right/wrong per question are saved.

## Scale

Code Orbit is designed for **fewer than 100 students at the same time** on the
Firebase free plan, with no server code.

- A student's try costs about 2 small document writes (start and finish), plus
  one read to load the quiz. Answers stay on the device until the end.
- Teacher results load in groups of 500 tries and stop at 2,000 per view.
- Large deletes and merges run in groups of 200 and can safely continue after
  an interruption.
- A browser test runs 20 students on one link at the same time and checks that
  every try is saved.
- The free plan allows 50,000 reads and 20,000 writes per day, which covers
  thousands of tries per day. If the daily limit is reached, the pages say so
  clearly instead of failing silently.

## Browsers

Current Chrome, Edge, Firefox and Safari, from 360 px wide. Everything works
with a keyboard, focus is always visible, and reduced-motion settings are respected.
