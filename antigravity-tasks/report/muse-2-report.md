# Code Orbit — dashboard round 2 report

Branch: `muse/dashboard-round-2` (from `muse/design-round-1`; rebased onto the merged round 1 base
`00ede58`, which carries Ethan's Finish rule — Finish quiz only from the last question, with Yes/No).
Nothing in this report claims a result that a test run or the usage simulation does not show.

## What this round set out to do

A teacher opens Results and in 5 seconds knows what to teach next: a class snapshot with 4 big numbers,
the 3 weakest concepts with a percent and the number of students below 70%, tabs for a concept heatmap,
a sortable/searchable nickname table and the hardest questions, and a Home card per open link. Every view
has loading, empty and error states and works at 360 px. Round 1's concept card is replaced by the snapshot
and Teach next — the two are never shown together.

Number definitions (locked in the round 2 plan, pinned by unit tests): concepts match what students see
(generated questions by template, teacher-written as "Other questions"; Start and Signals-and-cloning have
no questions and never appear); per-student concept percents pool all finished tries and always show their
denominator; the class percent is pooled right/seen so it equals its fraction; weakest ranking is lowest
percent first, ties to more students below 70%, then exam order; "students below 70%" counts only students
who attempted the concept and always shows its denominator; a percent from fewer than 3 questions carries
a low-evidence marker; hardest questions rank only at 5 or more sightings; no totals show until every try
is loaded; the CSV downloads are byte-identical to round 1's, proven by regression tests.

## Changes

### Pure numbers (src/data/classStats.ts)

- `studentConceptScores`: each nickname's concept scores pooled over finished tries, with denominators
  and a low-evidence flag under 3 questions.
- `classConceptStats`: the class score per concept (pooled right/seen, extending round 1's
  `conceptStats`) plus students-below-70 counts among attempters, ranked weakest first.
- `conceptBand`: 70%+ doing well, 50-69% needs practice, under 50% teach again.
- `classSnapshot`: Nicknames, Finished tries, Average best score (mean of each student's best share),
  In progress, with the counts behind the subline.
- `hardestQuestions`: ranked at 5+ sightings (lowest percent, then most seen, then question number),
  plus "not enough tries yet" and "not in a finished try yet" groups.
- `heatmapData`: concepts weakest-first as columns (concepts in the quiz that no finished try drew keep
  a dash column), nicknames weakest overall first, a pooled Class row.
- `dashboardCards` (src/data/dashboard.ts): per-open-link Home numbers from tries Home already loads.
  The only data-layer change keeps each question's concept and the link's closes time alongside its
  title in `DashboardQuiz` (src/data/teacher.ts `loadDashboard` already fetched the quiz).
- `sortGroups` gains `bestDesc` (Highest best score); sorting and filtering stay non-mutating.
- Concept ranking compares exact fractions before the below-70 tie-break (nothing is rounded before
  ranking, as on round 1's concept card), and a class percent based on fewer than 3 answers carries
  the low-evidence marker in Teach next, the heatmap Class row and the Home card.

### Results page

- The Summary panel and round 1's concept card are replaced by **Class snapshot** (4 big numbers, 2x2 on
  phones; subline "{a} of {b} nicknames have a finished try · {u} unfinished tries · Each try has {k}
  questions.") and **Teach next**: the 3 weakest concepts with rank, big percent, bar, band icon and
  word, "{b} of {s} students below 70%" and "{right} of {seen} answers right". When every concept is at
  70% or more it says so. A Teach next row jumps to the Concepts tab with that column marked.
- **Tabs — Concepts | Students | Hardest questions** (real tablist: arrow keys, Home/End, automatic
  activation; the snapshot stays visible above every tab; Concepts is the default).
- **Concepts tab (heatmap)**: nickname rows weakest overall first, concept columns weakest first, an
  Overall column and a pinned Class row. Every cell shows a percent and a band icon with the full reading
  for screen readers ("Loops: 35 percent, 7 of 20 right, needs practice"); colour only reinforces. A
  legend names the bands in words. At 360 px the table scrolls in its own labelled, keyboard-focusable
  region with the nickname column stuck and a "Scroll sideways to see all concepts." hint. Nicknames
  with no finished try show dash rows. A nickname opens that student's tries.
- **Students tab**: search ("Search nicknames"), sort select (Last active / Lowest best score / Highest
  best score / Nickname A to Z) plus sortable Nickname, Best and Last active headers with `aria-sort`
  (on phones the card rows hide the header row and the select is the sort control). "Showing {a} of {b}
  nicknames." is announced politely. Best and Latest read "2 / 2 · 100%". Needs practice is on the
  concept axis ("Loops · 35%", with the next weakest folded below). Search with no match says so and
  offers Clear search. Student details open below the table; closing returns focus to the Show tries
  button. Sorting and searching never feed the CSV downloads.
- **Hardest questions tab**: ranked list with concept chip, "{right} of {seen} correct ({percent}%)" and
  a bar; then "Not enough tries yet" and "Not in a finished try yet" groups. Under 5 finished tries it
  says "Only {n} finished tries so far. Percents can change a lot."
- **States**: loading shows progress ("Loading the results... {n} tries loaded so far."); totals, the
  snapshot and the tabs stay hidden until every try is loaded (the incomplete banner and Load the next
  500 tries flow are unchanged); no tries and no-finished-tries states on every view; a failed Refresh
  now keeps the last complete results with "The results could not be loaded again. You are seeing the
  results from {time}." and Try again (round 1 lost the good data on a failed refresh of the quiz
  itself); screen readers hear one polite summary on load ("Results loaded. {n} nicknames, {f} finished
  tries. Weakest concept: {title}, {p}%."). After a confirmed merge or delete, a failed reload does not
  resurrect the old rows.

### Home page

- **Your open quiz links**: one card per open link (the Create page's card pattern) — name, Open chip,
  "{n} students · {f} finished tries", "Average best score {p}%", "Weakest concept: {title} ({p}%)",
  "Last try finished {time}" (or "No tries yet." / "No finished tries yet."), the closes time when set,
  a "Not final" note when some tries could not load, and See results / Copy link / Show link actions.
  See results opens Results with that quiz chosen. Closed links get one line: "{n} closed links. See
  them in Create link." The old quick list is gone; the stats, Recent tries and Hardest questions
  sections are unchanged.
- A failed first load now offers Try again (round 1's error page had none); a failed Refresh already
  kept the last good numbers and still does.

### Kept exactly

Nicknames only. "Results are for practice, not official grades." / "Nicknames are not verified." /
"Delete the results at the end of the course." verbatim. 30-day deletion untouched. CSV bytes, columns,
filenames and gating unchanged. Answers never reach the student browser; no new answer display on
Results (the Home question preview stays the only one). No new server payload fields. No developer or
AI-style text; British spelling. No features beyond the round 2 brief.

## Tests

Testing followed Ethan's 2026-12-04 plan: per-feature targeted tests plus a build, no full suites and no
screenshot runs, then a teacher-focused usage simulation.

- **Pure numbers** (`tests/unit/classStats.test.ts`, `results.test.ts`, `dashboard.test.ts`): 65 tests
  pass. They pin the locked definitions: pooled per-student percents with denominators and subset draws
  through `questionIndexes`; class percent equals its pooled fraction; below-70 counts attempters only
  (69.5% rounds to 70 and is not below); exact-fraction ranking before the below-70 tie-break, with
  low-evidence markers under 3 answers; band edges at 70/69/50/49; snapshot counts and the average
  best score; hardest ranking at the seen-5 threshold (seen 4 waits, seen 0 is not drawn); heatmap
  column/row order with dash rows; helper purity (inputs never change); per-link Home card numbers;
  `bestDesc` sorting with no-finished last; CSV source order untouched by sorting and filtering.
- **Browser** (`teacher-results.spec.ts`, `home.spec.ts`, `teacher-dashboard.spec.ts`, desktop and
  phone): the seeded-class flow checks snapshot numbers, Teach next order and counts, the load
  announcement, heatmap headers/Class row/cells with screen-reader readings and the legend, tab
  keyboard behaviour (arrows, Home, End), Students search (including an Arabic nickname), sort orders
  with `aria-sort`, search-empty with Clear search, details focus restore, hardest ranking and the
  fifth-try threshold flip after Refresh, no-finished states on every view, a failed Refresh keeping
  the last complete results and Try again recovering, CSV bytes identical after sorting and searching,
  Home cards with per-link numbers, the closed-links line, Home Try again recovery, the incomplete
  gate hiding snapshot and tabs until every try loads, and phone layout (page never scrolls sideways;
  the heatmap region does). Results are recorded with the final run below.
- **Typecheck and build** pass (`npm run typecheck`, `npm run build`, `check:build`).

Final run (2026-12-04, on the finished branch): `npm run typecheck` passes;
the targeted unit tests pass 65/65 (`classStats`, `results`, `dashboard`);
the targeted browser tests pass 51/51 (`teacher-results`, `home`,
`teacher-dashboard`, desktop and phone, 3.7 minutes); `npm run build` and
`check:build` pass. No full suite was run, per Ethan's testing plan.

## Usage simulation

After the targeted tests passed, the teacher side was exercised the way
teachers would use it: parallel agents against the local emulators and the
emulator build, nicknames only, no production data. Three trainers signed
up through the real pages (4–9s per step) and created 7 links (one closed,
one left empty, one "waiting" with only unfinished tries). 37 student tries
ran through the real student pages on phones (finished, abandoned, left
open, keyboard-only, skipped questions, a second weaker try, an Arabic
nickname, a maximum-length 16-character nickname). Two edge-case tries were
seeded directly in the emulator as setup (an old unfinished try and a legacy
finished try without per-question results) and are labelled as setup, not
simulated behaviour. Each trainer then returned and used Home and Results:
cards, snapshot, Teach next, heatmap, Students search/sort/details, Hardest
questions, both CSV downloads, a forced refresh failure, empty states, and
the 360px phone layout. A reviewer recomputed every dashboard number from
the saved data with an independent implementation of the locked definitions
and compared it with what the teachers saw on screen.

What worked, in realistic use:

- Every teacher-visible number matched the saved data exactly on all three
  classes: snapshot counts (e.g. class A: 15 nicknames, 14 finished tries,
  19% average best, 1 in progress, 1 unfinished), Teach next order, percents
  and below-70 counts, heatmap Class row, hardest question, and Home card
  numbers. The legacy try counted in totals without inventing concept
  scores; the old unfinished try read as unfinished, not in progress.
- Results snapshot appeared 0.5–1.7s after opening; Home cards in 3.2–4.1s
  (small test machine, three trainers in parallel).
- CSV downloads were byte-identical after sorting and searching, in the
  simulation as in the tests.
- A forced refresh failure kept the last complete results with the banner
  and Try again recovered, on all three classes.
- At 360px neither Home nor Results scrolls sideways; the heatmap region
  scrolls (965px of table in a 298px region) with the hint shown and the
  nickname column stuck; the snapshot is a 2×2 grid.
- Search found the Arabic nickname; closing student details returned focus
  to the Show tries button; the empty link's card said "No tries yet." and
  its Results page showed no tabs; the closed link got the one-line summary
  and no Home card.

What broke, and what was done:

- No genuine app bug was found by the simulation. Two problems were in the
  simulation scripts themselves, each followed up with a probe that passed:
  a 25-character nickname timed out because the app refuses nicknames over
  16 characters — the probe confirmed the refusal message is clear ("Your
  nickname is too long. Use 16 characters or fewer.") and a 16-character
  nickname finished with its full name in the ranking; and the teacher
  script measured the phone heatmap while the Hardest tab was still
  selected — a follow-up probe with the Concepts tab active verified the
  scroll region, hint and sticky column.
- Console noise during the teacher checks (failed-resource entries) came
  from the deliberate route-abort refresh test and a reCAPTCHA pixel blocked
  by the site's own content-security policy; there were no page errors.
- Student quiz starts took a median of about 2.5–2.9s, slowest about 12s,
  with three student agents running at once on the small test machine. The
  5-second "Loading the quiz..." wait is a known slowness carried into
  round 3's student-experience work; the simulation does not separate app
  time from test-machine load, so no stronger claim is made.

## Server-data requests (not built)

These need data the teacher browser does not have; they are requests, not features of this round:

- Wrong-answer patterns ("most students chose B"): chosen answers stay server-side.
- Per-value-variant difficulty for generated questions: the value key stays server-side.
- Concept tags for teacher-written questions beyond "Other questions".
- History beyond 30 days (anonymised concept aggregates kept longer — a privacy decision).
- Cross-quiz student identity (the same nickname on two links cannot be linked today).
- Per-question time spent.
- Server aggregates for classes far beyond 2,000 tries.
- Start and Signals-and-cloning have no built-in questions — a content gap the UI must not fake; both
  concepts simply never appear.
- Distinguishing "left blank" from "answered wrong" in teacher details and CSVs (carried over from
  round 1's simulation notes): the saved data holds right/wrong only.

## Unfinished and limits

- Verification is targeted tests plus the simulation, per Ethan's testing
  plan: no full test suite and no screenshot runs were done in this round
  (the plan's before/after pictures were superseded by that instruction).
- The simulation ran 3 trainers and 37 tries on a small test machine; it
  does not prove behaviour at 10,000+ tries. Large-class performance is
  round 3 work (paginated, indexed teacher reads and a scalability
  simulation).
- Student quiz-load slowness (about 5s "Loading the quiz...") was observed
  again under load and is carried into round 3; this round did not change
  the student load path.
- The server-data requests above remain unbuilt by design; cross-quiz
  student identity in particular is addressed only by round 3's optional
  student ID, not by nickname matching.
- Nothing in this round changed Firebase rules, Cloud Functions, secrets or
  the teacher code; `git diff` against the round 1 base touches none of
  `functions/`, `firestore.rules`, `firestore.indexes.json`, `firebase.json`
  or `storage.rules`.
