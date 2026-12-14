# Code Orbit engineering rules

These are the practices every change to Code Orbit must follow. They sit
under `CLAUDE.md` (the hard rules: answers never reach the browser, no
secrets or personal data in this public repo, never loosen
`firestore.rules` without the owner's decision, keep "Unofficial practice
quiz. Not made or approved by Logiscool." exactly). If a rule here ever
conflicts with `CLAUDE.md`, `CLAUDE.md` wins and this file gets fixed.

Children use this site. Privacy by default, minimum collection, and plain
words are not polish; they are requirements.

## TypeScript

- `tsconfig.json` is `strict` with `noUncheckedIndexedAccess`. Keep it that
  way; never weaken a compiler flag to make an error go away.
- No `any` — not as a type, not with `as`. The codebase currently has zero
  `any` types; keep it at zero. Use `unknown` and narrow it (see
  `toAppError` in `src/data/errors.ts`, and the shape checks in
  `src/student/deviceStore.ts`, which treat stored data as untrusted).
- Type the edges: data from Firestore, from the device, or from a form is
  validated by shape before use (`src/data/schema.ts`,
  `src/quiz/validate.ts`). Inside the app, trust the types.
- Small components, pure logic outside them. Page files
  (`src/student/App.tsx`, `src/teacher/Results.tsx`) compose; the rules
  live in pure, unit-testable modules: quiz logic in `src/quiz/`
  (`score.ts`, `stars.ts`, `concepts.ts`, `timer.ts`), data access in
  `src/data/`, shared widgets in `src/ui/` (for example
  `src/ui/Question.tsx`, `src/ui/Dialog.tsx`). A component that needs a
  paragraph of explanation is probably two components or a pure function
  plus a component.
- Prefer the patterns already here: discriminated results over exceptions
  for expected failures, `AppError` kinds for user-facing errors, plain
  functions over classes.

## Tests

- Every feature gets tests at the level that pins its behaviour:
  - Unit tests (`tests/unit/`, Vitest) for pure logic — scoring, stars,
    concept maths, CSV bytes, keyboard rules (`src/student/keyboard.ts`
    is written so its rules can be checked without a page).
  - Rules tests (`tests/rules/`) for every `firestore.rules` change: each
    allowed action and the main ways to misuse it.
  - Functions tests (`tests/functions/`) for Cloud Functions behaviour,
    including that answers never leave the server.
  - Browser tests (`tests/e2e/`, Playwright) for what a student or
    teacher actually sees and does, at phone (360 px) and desktop widths,
    with keyboard and accessible-name checks.
- A test must pin behaviour, not mirror the implementation. Name tests
  after the behaviour ("the correct answer lands in every position"),
  not the function.
- Never weaken, skip, or delete a test to make a change pass. If a test
  is wrong, fix the test in its own commit and say why.
- Before every commit: `npm run typecheck` and `npm test` pass. Per
  feature: its targeted browser tests plus `npm run build` and
  `npm run check:build`. `npm run check` runs everything.
- Claim nothing without evidence. Reports give real test numbers and
  name what is unfinished or unproven.

## Firestore queries

- Every query is indexed and paginated. No unbounded reads: no bare
  `getDocs(collection(...))` on a collection that can grow.
- Follow the existing pattern in `src/data/teacher.ts`: `orderBy` +
  `limit(size)` + `startAfter(...)` cursors for lists that can grow
  (tries are read in pages; see `attemptsPage`). Use
  `getCountFromServer` when only a number is needed.
- A query that needs a composite index gets one in
  `firestore.indexes.json` in the same change (for example
  `quizSummaries` by `teacherId` + `createdAt`). Fields that must never
  be indexed (large JSON payloads) stay in `fieldOverrides` with no
  indexes.
- Write in batches with a group size, and make bulk work resumable after
  an interruption (see the group-of-200 pattern in `src/data/teacher.ts`
  and `functions/src/cleanup.ts`).
- Design for the scale targets in `docs/DEVELOPMENT.md`: reads are the
  scarce resource on the free plan, so count the reads a feature costs
  per student try and per teacher view before building it.

## Security rules and the server

- `firestore.rules` is deny-by-default: everything is refused unless a
  rule allows it. New collections start from deny and open the least
  privilege that works.
- Rules check every field name, type, and size on every write, using the
  helpers already there (`exactKeys`, `changedOnly`, `validId`,
  `validText`). Write rules as if someone sends requests by hand — the
  pages are static and public, so the rules are the real gate.
- Answers never reach the browser. Marking happens in Cloud Functions
  (`functions/src/`); anything that would need chosen answers in the
  browser is a server-data request in the report, not a feature.
- Never loosen an existing rule without the owner's decision. Additive
  server changes (new collections, new functions) need rules tests
  proving isolation — in particular that one student's browser can never
  read another student's data — and a reviewer pass before merge.
- Teacher text is always shown as plain text, never HTML
  (`src/ui/plainText.tsx`). CSV cells that could run as spreadsheet
  formulas get a leading `'` (`src/data/csv.ts`); numbers are never
  changed.
- No secrets in code, ever. The privacy contact lives only in
  `.env.production.local`; `functions/.secret.local` holds a made-up
  test value and is git-ignored. `scripts/check-build.mjs` scans the
  built site for emulator addresses, private-key text, and the teacher
  code secret's name and test value — keep those checks passing.
- No personal data in logs, in the repo, or in test fixtures. Students
  are nicknames only. Collect the minimum, keep it the shortest time
  (tries are deleted after 30 days), and keep `src/privacy/copy.ts`
  exactly true about what is collected, why, who sees it, and how long
  it is kept.

## Performance budgets

Budgets are enforced by `npm run check:build`
(`scripts/check-build.mjs`), which fails the build when a page exceeds
its budget. Sizes are the JavaScript and CSS a page loads: entry chunk
plus every shared chunk it pulls in. Two numbers per page:

- **First load** — the JS and CSS the page's HTML references directly
  (script, modulepreload, stylesheet). This is what blocks first paint.
- **Total** — first load plus anything those scripts import later
  (lazy chunks included), so code-splitting cannot hide weight.

Measured on the production build after the round 3 public-pages merge
(2026-12-04; `npm run build` with the check environment's `VITE_*`
values; gzip is Node's zlib at the default level, close to what static
hosting sends):

| Page | First load raw | First load gz | Total raw | Total gz |
|---|---|---|---|---|
| `index.html` (student) | 64,573 B | 20,984 B | 715,238 B | 223,283 B |
| `teacher.html` | 199,344 B | 62,159 B | 927,162 B | 281,986 B |
| `privacy.html` | 56,994 B | 19,394 B | 56,994 B | 19,394 B |

First load is now far below total: the landing page and the teacher
sign-in render before any Firebase code loads, and the quiz, teacher
app, and question chunks are lazy. At the start of round 3 nothing was
lazy-loaded and both pages preloaded a shared `Question` chunk
(578,088 B raw, 175,575 B gz); the splits landed in round 3 are what
the tightened budgets below lock in.

Budgets (current size plus headroom):

| Page | First-load budget raw | First-load budget gz | Total budget raw | Total budget gz |
|---|---|---|---|---|
| `index.html` | 74,000 B | 24,000 B | 730,000 B | 225,000 B |
| `teacher.html` | 220,000 B | 68,000 B | 1,170,000 B | 350,000 B |
| `privacy.html` | 80,000 B | 30,000 B | 90,000 B | 35,000 B |

On 2026-12-08 the `index.html` total raw budget went from 750,000 B to
800,000 B: the 46 new built-in question types brought the total to about
755,000 B. They are in a lazy chunk, so the student first load is unchanged.

Later on 2026-12-08 the 114 Mix question types of course 312 were added. The student page no longer loads the
question engine at all (it read the public quiz through `quizDoc.ts`; that parser is now `publicQuiz.ts`), so its
total fell to about 685,000 B raw / 212,000 B gz and its total budget was tightened to 730,000 B / 225,000 B. The
teacher page needs every question type (bank, preview, review), so its total grew to about 1,047,000 B raw /
312,000 B gz and its total budget went to 1,100,000 B / 330,000 B.

When course 312 was published, the `index.html` first-load raw budget went from 72,000 B to 74,000 B. The shared
stylesheet gained the Python code box (first load 70,682 B -> 71,861 B with CI's made-up settings). The real
production settings are about 260 B longer than CI's, so the production build measured 72,125 B and the publish
stopped before changing the site. CI checks the made-up build, so keep about 1,000 B of room above it.

On 2026-12-14 the 105 Python question types of course 431 were added. The teacher page needs every question type,
so its total grew to about 1,118,000 B raw / 333,000 B gz and its total budget went from 1,100,000 B / 330,000 B to
1,170,000 B / 350,000 B. The student page does not load the question types, so its budgets did not change.

Headroom reasoning: budgets exist to catch accidental bloat — a heavy
new dependency, a duplicated chunk, a lost code-split — not to block
planned feature work. First-load budgets allow about 10% growth and
total budgets about 5–10% (rounded up to the nearest 10 KB raw /
5 KB gz, with a minimum of 30 KB raw / 15 KB gz so the tiny privacy
page can absorb a copy change); both were tightened at each round 3
merge as the code-splits landed. First-load
budgets allow only about 10%, because first load is what students on
school networks and phones actually wait for, and round 3's aim is to
reduce it, not grow it. A single accidental dependency typically adds
50 KB gz or more, so these budgets fail loudly on accidents while
leaving room for a round of honest features.

Rules that go with the budgets:

- First-load time target: student and teacher landing content visible
  within 2 seconds on a 4G connection. Size is the enforceable proxy
  (at roughly 1.6 Mbit/s effective, 200 KB gz is about a second of
  transfer alone); the time itself is measured in browser tests when
  load-path work lands. The student page's first load is now about
  21 KB gz — new student-facing weight must come with a code-split,
  not just headroom, so it stays that way.
- When code-splitting lands, lower the first-load budgets in the same
  change to lock in the win. Raising any budget is a deliberate act:
  same commit as the feature that needs it, with the reason stated in
  the commit message and the round report. Never raise a budget to
  make a red check green without saying what grew and why it is worth
  it.
- Keep Firebase Auth off the student and privacy pages
  (`check-build.mjs` enforces this). Lazy-load anything a page does not
  need for first paint: show real content or a skeleton, never a bare
  "Loading..." while code downloads.
- Pictures follow `scripts/check-images.mjs`: PNG/JPEG/WebP only,
  2 MB or less, safe names. Prefer small, compressed images; a picture
  is part of the page's weight even though it is not in the JS budget.

## Accessibility (WCAG 2.2 AA)

Checklist for every page and component:

- Semantic HTML first: real `button`, `a`, `label`, headings in order,
  landmarks. Interactive widgets get correct roles and names
  (`src/ui/ChoiceInputs.tsx` uses `radiogroup`/`group` with
  `aria-labelledby`; `src/ui/Dialog.tsx` uses `role="dialog"` with
  `aria-modal`, labelled by its title).
- Everything works with a keyboard alone, in a sensible order, with
  focus always visible (`:focus-visible` in `src/ui/theme.css`) and a
  skip link (`src/ui/layout.css`). Dialogs trap focus and return it on
  close. No keyboard trap outside a modal.
- Colour is never the only signal: pair it with text, a number, or an
  icon (the results heatmap puts a number and icon in every cell).
  Text contrast meets AA (4.5:1 body text, 3:1 large text and UI
  components).
- Touch targets at least 24×24 CSS px (WCAG 2.2 AA minimum), 44 px
  preferred for student-facing controls. Pages work from 360 px wide
  with no horizontal scrolling (code blocks may scroll sideways inside
  their own labelled region, as `src/ui/CodeView.tsx` does).
- Respect `prefers-reduced-motion` (`src/ui/theme.css` gates animation
  behind `no-preference`). Nothing flashes more than three times a
  second.
- Status changes are announced: timers, saved answers, and errors use
  live regions or move focus deliberately — never silently. Errors are
  identified in text and tied to their field, not shown by colour
  alone.
- Browser tests check accessible names and keyboard paths, not just
  pixels. If a screen reader would read it wrong, it is wrong.

## Text, language, and direction

- British spelling in all user copy ("Practise", "favourite",
  "organised"). Plain words a child or a busy teacher understands on
  first reading. Short sentences.
- No developer or AI-style text on any page: no "as an AI", no stack
  traces, no internal names, no placeholder lorem text. If a student
  could see it, it reads like it was written for them.
- Keep "Unofficial practice quiz. Not made or approved by Logiscool."
  exactly as written wherever it appears.
- RTL-safe: user text (nicknames, teacher-written questions) is wrapped
  with `dir="auto"` so Arabic and other RTL text lays out correctly
  (see `src/ui/AnswerView.tsx`, `src/ui/Explanation.tsx`); code stays
  `dir="ltr"` (`src/ui/CodeView.tsx`). Use CSS logical properties
  (`margin-inline-start`, `inset-inline-end`, `text-align: start`)
  instead of physical left/right, so layouts mirror correctly. Numbers
  and scores stay readable in both directions.
- Dates, times, and counts are formatted for humans ("2 minutes left"),
  and the words always match the numbers beside them.

## Errors

- Every error a user can hit becomes a friendly sentence with a next
  step. Use `AppError` and its kinds in `src/data/errors.ts`
  (`unavailable`, `connection`, `limit`, `denied`, `invalid`,
  `unknown`); never show a raw Firebase error, code, or stack trace.
- Student pages ask the teacher for help; teacher pages may mention the
  site owner (`studentMessage` in `src/data/errors.ts` handles the
  split). A missing quiz, a closed quiz, and a bad link give the same
  message, so links cannot be probed.
- A failed refresh keeps the good data already on screen, with a clear
  note and a Try again button. Loading, empty, and error states are
  designed states, not afterthoughts: every list says what happens
  next when it is empty.
- Retry only where it is safe (idempotent reads, resumable batches).
  When the daily free-plan limit is hit, say so plainly instead of
  failing silently.

## Commits and process

- Small commits, one feature or fix each, with clear messages. Branch
  per round of work; never push to `main` from a
  round branch; never deploy (the owner deploys from Google Cloud
  Shell).
- Typecheck and unit tests before every commit; targeted browser tests
  per feature; the full check before a round is called done.
- Packages are pinned to exact versions and `package-lock.json` is
  committed. Adding a dependency needs a reason that survives the
  performance budgets above.
- Question types stay unchanged once real quiz links use them; changed
  behaviour gets a new version and the old version stays.
- Work is reviewed by someone who did not write it. Changes to
  `firestore.rules` or `functions/src` get a security-focused review
  that probes the rules on the emulator.
