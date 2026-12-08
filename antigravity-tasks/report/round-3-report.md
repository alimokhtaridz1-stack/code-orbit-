# Code Orbit — round 3 report

Branch: `muse/round-3` (from finished `muse/dashboard-round-2`).
Worked autonomously overnight 2026-12-04 at the owner's instruction: no
questions asked; every decision needing the owner is listed under
"Questions for the owner" with the safest choice that was made.
Nothing in this report claims a result that a test run or screenshot does
not show.

## Round 2 finish (carried into round 3)

Round 2 was finished first: targeted tests pass (typecheck; 65 unit;
51 browser; build + check:build), the teacher-side usage simulation ran
(3 trainers, 7 links, 37 student tries; every teacher-visible number
matched an independent recomputation; no genuine app bug found — two
simulation-script issues, each covered by a passing follow-up probe), and
`muse-2-report.md` is complete. The round 2 push to GitHub timed out on
its approval card five times while the owner slept; the sixth attempt
was approved and landed — remote `muse/dashboard-round-2` is at
`31c172c`, verified against the local tree (`190cca2`).

## Features

### Setup: engineering rules and performance budgets (Agent 5)

`docs/engineering-rules.md` now states the practices every change follows
(TypeScript strict, no `any`, tests per feature, indexed/paginated Firestore
queries, deny-by-default rules, accessibility checklist, RTL-safe text,
user-friendly errors), grounded in this codebase's real files and patterns.
`npm run check:build` enforces per-page performance budgets (JavaScript +
CSS, raw and gzipped; first load and total including lazy imports, so
code-splitting cannot hide weight). Measured at setup: index 704,426 raw /
215,473 gz (budget 780,000 / 240,000), teacher 883,301 / 262,563 (budget
980,000 / 290,000), privacy 56,292 / 18,930 (budget 80,000 / 30,000).
Budgets are current size plus headroom (about 10% first-load, 20% total);
the check was proven to fail on an oversize page before being merged.
Merged as `8896399`; after the merge: typecheck passes, 817 unit tests
pass, build and check:build pass.

<!-- FEATURES -->

### Public pages before sign-in (Agent 1) — merged

Branch `muse/round-3-agent1` (8 commits): a public landing page at `/`
(headline, what Code Orbit is, how it works in 3 steps — teacher
creates a link, student opens it, teacher sees results — an HTML/CSS
dashboard illustration with made-up numbers labelled as such, a
6-item FAQ, a privacy panel, clear "Sign in with Google" and "I'm a
student: open your quiz link" paths). The quiz app is a dynamic chunk
loaded only when a quiz link is present, so the landing never loads
quiz or sign-in code. The teacher sign-in page starts light with a
welcome, completes full-page sign-in on boot, and can never wedge on
a loading skeleton (a 1.5 s gate plus a 12 s watchdog). First load
dropped from 704,417 raw / 215,470 gz to 64,872 / 21,078 (index) and
from 883,292 / 262,560 to 198,295 / 61,707 (teacher); measured on
throttled 4G, the landing headline shows in 892 ms and the teacher
sign-in button in 1,088 ms — both inside the 2-second target.

The "Sign in with Google stays on Signing in..." bug was root-caused:
the popup-only flow could leave Firebase's popup promise pending
forever in a fresh tab (blockers and storage partitioning sever the
popup handshake), so the button never recovered. The fix races the
popup against a 60 s timeout and falls back to full-page
`signInWithRedirect` when the pop-up is blocked, closed, cancelled,
or silent; the redirect result is completed on boot and the busy
state always clears. Browser tests pin both the blocked-pop-up and
silent-pop-up paths end to end in the emulator.

Decisions (owner asleep): the headline stays "Open your quiz link"
(existing tests pin it; the lede carries the welcome); an HTML/CSS
illustration instead of a screenshot image (zero image bytes,
RTL-safe, no real data); the 60 s popup timeout (the account picker
needs time; a deliberate close also redirects, as the brief
mandates); no font preload (swap display already avoids blocking).

Agent 5 reviewed the branch (fix-first, six findings); the fixes
landed in five commits and the re-review confirmed all six: the
watchdog opens the form silently on a slow first visit; the email
form shows a friendly error with Try again if its code chunk fails
to load (and the retry really re-imports); the double-failure hint
is pinned end to end with aligned error codes; the background
warm-up no longer caches a failed load; and a stopped move to
Google now escapes after about 10 s — testing showed Firebase's
redirect promise never settles once navigation starts, so the fix
races it and brings the button back with a plain message (a
redirect refused before it starts still shows the polite pop-up
hint). Merged as `07a23c9`. Budgets were tightened to the measured
sizes in `db6faae`: index first load 64,573 raw / 20,984 gz
(budget 72,000/24,000), teacher first load 199,344 / 62,159
(budget 220,000/68,000), totals 750,000/235,000 and
1,000,000/305,000. The merge run found one stale test expectation
(email sign-in still pinned the old name-bearing link label; the
app was right) — fixed at stronger assertions in `8204348`. When
student identity merges, the landing's privacy panel and FAQ will
mention the optional student ID.

### Teacher dashboard (Agent 2) — merged

Branch `muse/round-3-agent2` (8 commits from `8896399`): neutral link
labels (`656a418` — new labels are course + quiz name only, e.g.
`221-week-1`; the teacher's name never appears in a new link; the ID
format is unchanged so existing links keep working, pinned by unit test);
one shared star-rule sentence derived from the marking thresholds
(`033dcea`, shown in Results, student details, Home recent tries and the
ranking; long nicknames fully shown with wrap + tooltip); Home "At a
glance" overview (`27334e1` — active links, tries today, average best
score, needing-help list with its definition on the card, quick actions,
link search + Open/All/Closed filter, per-quiz detail view, empty states
with a next step); printable class report + same-nickname history across
links (`caa2dce` — standalone A4 report with a band word in every cell,
all text escaped; history labelled "same nickname", never "same
student"); scale work (`614b963` — question bank and link lists paged,
recent activity from one bounded indexed query per open link so it stays
exact past the 2,000-try cap, one additive Firestore index); lazy loading
to stay inside the size budget (`6bf0d77` — teacher first load 888,362
raw / 264,487 gz, inside budget; no budget raised).

Agent 5 reviewed the branch: verdict fix-first, no blockers. Two major
number-honesty issues (needing-help qualification used exact fractions
while reasons show rounded percents, so 49.5% could read "50%" under an
"under 50%" definition; "Students needing help" counts nicknames once
per link, not students) and ten minor issues (history counts reading as
totals when windowed, missing all-strong caveat in Home/print Teach
next, silent lazy-chunk load failures, unstated tries-today scope,
read-cap comment accuracy, print-report RTL cells, star-rule practice
half not derived, label note after manual edit, explicit courses cap).
Fixes have landed on the branch (needing help now qualifies on the
shown percent with the 49.5% boundary pinned by unit tests; the card
counts "Nicknames needing help", once per link; history windows read
one extra try so exactly-20 is complete and windowed counts say so;
the all-strong caveat appears in Home and the print report; lazy
parts that fail to load say so with a Try again; read bounds stated
honestly and the duplicate recent query skipped; print report is
RTL-safe; the practice star share is one constant behind words and
marking; the label note is accurate after a manual edit). Verifying
the fixes also exposed and fixed a pre-existing heatmap focus race.
Re-review passed (merge-ready; both extra decisions judged sound —
the budget test now measures the production build the budgets were
calibrated on, proven by an oversize check still failing, and the
heatmap focus fix keeps equal assertion strength). Merged into
`muse/round-3` as `1dd66e0`. At the merge the lead derived the
student star-rule words from the marking constants (one source for
words and marking) and added RTL direction handling to the print
report's course name and hardest-question titles. The teacher
first-load budget will be tightened after the public-pages merge,
when sizes settle (current headroom about 90 KB raw).

Definitions chosen (owner asleep): needing help = best score under 50%,
or a concept under 50% over 3+ questions (low-evidence concepts
excluded so 0/1 does not flag a child); tries today = tries started
since local midnight; cross-quiz history checks at most the 50 newest
other links, 20 tries each, with partial coverage stated on screen;
duplicate links get a fresh neutral label instead of inheriting an old
possibly name-bearing one; print falls back to download if the browser
blocks the print window.

### Student experience (Agent 4) — merged

Branch `muse/round-3-agent4` (7 commits): the quiz page now paints its
skeleton after about 50 KB gzipped instead of about 216 KB (index first
load 705,378 raw / 215,888 gz → 155,689 / 50,348; Firebase loads lazily,
the quiz fetch starts at first render, and the quiz server is warmed so
the cold first start dropped from 7.4 s to about 0.8 s in the emulator);
question changes no longer re-render the whole page every second (the
ticking clock lives in its own chip) and the block guide opens in the
same paint as its question (in-page click-to-paint median 102 ms
desktop, 30 ms phone; render commit median 64 ms / 9 ms); results are
warmer (an encouragement line for every score, the star rule always
shown); "Your progress on this device" shows score change, last 5
tries and per-concept trends, stored only on the device (capped at 20
tries, clearable in two steps, never sent to the teacher); a real
keyboard race found by the tests (fast second arrow press could hit a
stale listener) is fixed. The Finish rule is unchanged.

Decisions (owner asleep): the server warm-up is a plain GET once per
page (it makes the functions framework log one structured error per
page load in exchange for absorbing the cold start — flagged for
review); no pre-rendering of the next question (it would duplicate
prompt text in the DOM and confuse screen readers); progress is
recorded only when the finished try is still the device's current try;
keyboard arrows stay physical in RTL, per the owner's earlier decision.
The index first-load budget will be tightened at merge to lock in the
win (suggested about 180,000 raw / 60,000 gz).

Agent 5 reviewed the branch: performance claims independently verified
(index first load −77% gzipped), Finish rule, timer warnings and
keyboard flow intact. Fixes have landed: a failed lazy-chunk load is forgotten so Try
again recovers; the screenshot and performance specs run only on
request (SHOTS=1 / PERF=1) and write to relative paths; the RTL
chevron points down/up in both directions (asserted by computed
style); progress storage is bounded (entries older than 30 days
dropped, at most 20 nickname histories, try-saving unaffected); the
clear-progress confirm keeps keyboard focus; and a finish that lands
after "Continue without saving" still records its progress entry.
Re-review passed (merge-ready); merged into `muse/round-3` as
`b7304cd`. At the merge the lead extended the privacy page's device
paragraph to describe the progress list exactly (30-day drop,
clearable on the results page) and tightened the index budgets to
200,000 raw / 65,000 gz first load and 780,000 / 240,000 total
(measured after merge: 156,843 / 50,800 and 716,987 / 220,332).
The student star-rule text will be derived from Agent 2's threshold
constants when Agent 2 merges.

### Student identity (Agent 3) — merged

Branch `muse/round-3-agent3` (5 commits): an optional "Class name /
student ID" field on the start page (label exact, helper "Optional.
Only your teacher can see this.", note "Do not enter your Logiscool
password"; never "Logiscool username", never a password field). The
nickname is still required and is all other students ever see. The ID
is stored server-side only, in a new teacher-only collection keyed by
try (`quizzes/{quizId}/attemptIdentities/{tryId}`), written by the
startTry function after validation (trimmed, 1–40 characters, no
control characters; invalid entries are rejected with a friendly
message and nothing is written). Security rules let only the quiz
teacher read it, never any student; it is deleted with its try (30-day
retention, teacher deletes, and an orphan sweep). The device remembers
nickname + ID with "Not you? Change". Teachers see the ID next to the
nickname in Results and student details, and both teacher CSVs gained
a "Student ID" column — the one owner-instructed CSV change this round;
IDs pass through the existing spreadsheet-formula neutralisation, and
sorting/searching still cannot change the download bytes. The privacy
page states exactly what is collected, why, who sees it, and how long
it is kept. Isolation evidence: in the browser tests a secret ID never
appears on any student page, ranking board, or try document; data
tests prove only the quiz teacher can load identities.

Decisions (owner asleep): an invalid ID is rejected rather than
silently dropped (the student learns at once); emptying the ID box
clears the remembered ID immediately; a nickname with several IDs
shows them most-recent-first; if identities fail to load, Results
fails the load (keeping last-good data on refresh) so a CSV can never
silently lack IDs. No existing security rule was loosened; the new
collection is deny-by-default with rules tests.

Agent 5's security review verified the isolation at every layer (rules,
callable replies, ranking board, CSV formula guard, privacy copy) with
no security, privacy, or correctness blockers. Fixes in progress are
performance-only: identity reads bounded to the loaded tries (not a
whole-collection scan), nickname deletion removing exactly its own
tries' identities instead of scanning the quiz, bidi/zero-width
characters rejected in IDs (spreadsheet safety), and small polish.
At merge, the Students-tab search will also match student IDs (a
teacher will naturally search "7B-14"), while the printable report
and cross-quiz history stay ID-free.

Review fixes have landed: identity reads are bounded to the loaded
tries (fetched by try ID in chunks of 30); deleting a nickname
removes exactly its own tries' identities without scanning the quiz
(batches of 10, because the security rule's per-batch document-check
limit refuses larger batches — this also fixed the same latent flaw
in quiz deletion); direction-changing and zero-width characters are
refused in IDs so a spreadsheet cannot be tricked; list keys added;
one rules-test assertion is marked emulator-only. The re-review
confirmed all five fixes (including the batch-size deviation) and
judged the branch merge-ready.

Merged into `muse/round-3` as `2ff8a2a`, last. The shared files
were combined by hand: Results keeps its lazy details loading (with
its Try again state) and passes the student IDs through; the
Students-tab search now also matches student IDs, so a teacher can
search "7B-14" (`filterGroups` gained an optional IDs map, pinned
by a new unit test; the search box is labelled "Search nicknames or
student IDs"); the printable class report and the cross-quiz
same-nickname history stay free of student IDs (verified: neither
reads the identities); device storage keeps both the remembered
student ID and Agent 4's progress history; the privacy page's
device paragraph now covers both; and the landing page's privacy
panel and "What name do students use?" answer mention the optional
teacher-only student ID. The security-rules diff against round 2 is
additions only: the new `attemptIdentities` collection (teacher
read, teacher delete only with its try gone, no client create or
update); no existing rule was loosened.

## Tests

<!-- TESTS -->

- Agent 1 (public pages), before review: unit 826 passed / 52 files;
  typecheck pass; production build + check:build + check:images
  pass. Browser: public-pages + email-signin 30 passed; signin-page
  passed in full (combined run 33 passed, one cross-project account
  reuse fixed and rerun green); access 12; hosting 6; release 10
  (after fixing a pre-existing stale selector from round 2, present
  on the base before Agent 1's changes); student 144 passed with the
  20-students machine-limit failure on both projects and two load
  timeouts that pass on targeted rerun. Load measured with CDP 4G
  throttling (1.6 Mbit/s, 150 ms latency, 360×800, median of 3):
  landing headline 1,601 ms → 892 ms; teacher sign-in button
  2,057 ms → 1,088 ms.
- Agent 1 review fixes: unit 830 passed / 52 files; build +
  check:build pass; targeted browser tests (public-pages,
  signin-page, email-signin) 52 passed, including new pins for the
  double failure, the stopped move to Google (recovered in about
  11 s), and the email chunk failing then loading on Try again.
  Re-review: merge-ready (reviewer re-ran typecheck, 830 unit,
  build + check:build, and the same 52 browser tests). After the
  merge: typecheck pass, unit 895 passed / 56 files, build +
  check:build pass with the tightened budgets. Merge browser run:
  first pass 53 passed with 2 failures — one stale expectation in
  email-signin (old name-bearing link label; fixed in `8204348`) —
  rerun of public-pages + signin-page + email-signin +
  teacher-overview + interactivity + student-results: 107 passed,
  1 skipped; student-perf (PERF=1): 2 passed, medians to start
  screen 349 ms, to first question 262 ms, next question 87 ms
  (slowest 208 ms) on the test machine.
- Agent 3 review fixes: unit 844 passed; data suite 44 passed;
  rules 64 passed; functions 73/74 with one emulator lock-timeout
  flake (rerun 1/1); build + check:build pass; targeted browser
  tests (student-id, teacher-results) 43 passed.
- Agent 3 merge (`2ff8a2a`): typecheck pass; unit 923 passed / 58
  files; rules 64 passed; data 44 passed; functions 74 passed;
  build + check:build + check:images pass (index first load 64,793
  raw / 21,053 gz; teacher 199,601 / 62,245; privacy 58,555 /
  19,792 — all inside budget). Targeted browser tests:
  student-id + teacher-results 43 passed, 3 skipped;
  teacher-dashboard + teacher-overview + teacher-report 21 passed,
  1 skipped; public-pages + signin-page + email-signin 52 passed;
  release 10 passed; review page (test:ui) 64 passed; student
  finish/timer flows green. The only failures were the known
  20-students test-machine limit (both projects, fails identically
  at baseline; its flood also killed the functions emulator once,
  cascading phone timeouts that all passed in a fresh session) and
  one load flake that passed on rerun. No test was weakened,
  skipped, or deleted.
- Small simulation check: `small-sim.spec.ts` 2 passed (desktop +
  phone); typecheck and unit (923) green before the commit. See
  "Scalability simulation" for the numbers.
- Design polish batches: typecheck + unit (923) green before every
  commit. A1: build + check:build pass; student + teacher-results +
  public-pages 51 passed with the 20-students machine limit and two
  load flakes that passed on fresh rerun. A2: student-results +
  teacher-results + home + public-pages + email-signin 56 passed.
  B: student + student-results + student-id + student-stars 61
  passed (20-students limit aside; two caption assertions updated
  to the new exact wording, two flakes green on rerun). C:
  teacher-results + teacher-dashboard + teacher-overview +
  teacher-report + home 29 passed; quizzes + questions 25 passed.
  D: public-pages + signin-page + email-signin 26 passed after two
  fixes (48px sign-in link; the email heading dropped, Question
  12). The after-pictures run caught the ≤768px layout-selector
  bug described in the design section; after the fix, teacher
  phone tests passed (18) and both picture sets are complete (66
  before, 66 after). The review-page sideways-scroll tests caught
  the overflow-wrap scoping gap; fixed and green (test:ui 64).
- English pass batches: typecheck + unit green before every commit
  (923 unit after batch 1 test updates; batch 2 unit green after
  updating assertions to the new exact wording). Browser: batch 1
  student + student-results + student-stars + public-pages 65
  passed (verdict assertions updated, 20-students limit aside);
  batch 2 teacher suites 73 passed then 55 + 36 + 1 across reruns
  as wording assertions were updated (menu "Quiz links", delete
  dialog, Min/Max labels, star rule, snapshot subs); batch 3
  functions 74 passed, rules 64, data 44, test:ui 64 passed.
- Useful features: unit tests written first for `sharedStudentIds`,
  `alsoUnder`, `closingSoon` and `studentIdHistorySummary` (all
  green); browser: shared-ID marking + merge hint 1 passed,
  Closes soon 1 passed, same-ID-on-other-links 1 passed (including
  the other-teacher exclusion); student-id + teacher-results + home
  + small-sim batch green after two wording-assertion updates and
  one load flake rerun. A reviewer (Agent 5 role) checked the
  features diff for ID isolation, bounded reads and test strength;
  findings and fixes are recorded with the feature results below.
- Features review fixes + final verification (commits `4afef8e`,
  `98eddca`): the reviewer's two must-fixes (production index,
  ordered most-recent window) and six should-fixes were applied
  with tests first — new unit pins for last-active, tie-breaking
  and the composite index, and a browser test proving a 21-try ID
  shows its 20 most recent tries while a second ID stays complete.
  Final run on the finished tree: typecheck pass; unit 932
  passed / 58 files; rules 64 passed; data 44 passed (one 30 s
  timeout on the 1,001-try delete test under load on the first
  run, green on rerun); functions 74 passed; review page
  (test:ui) 64 passed; production build + check:build +
  check:images pass (index first load 70,682 raw / 22,253 gz;
  teacher 205,091 / 63,407; privacy 63,600 / 20,803 — all inside
  budget). Browser: student-id 20 passed, 2 skipped (gated
  picture tests); teacher-results + home + small-sim 41 passed,
  1 skipped. Forbidden-path check against the round 2 head:
  `firestore.rules` gained lines only (the new attemptIdentities
  rules; no existing rule loosened); `firestore.indexes.json`
  gained indexes only; functions changes are the approved
  student-ID writes/cleanup plus the English pass's plain
  student-facing error with server-side detail — marking and
  answers untouched. The disclaimer is exact, and a scan found
  no secrets, emails or personal data in the diff.

- Setup merge (`8896399`): typecheck pass; 817 unit tests pass; build +
  check:build pass with budget table.
- Agent 2 (teacher dashboard), before review fixes: unit 837 passed /
  52 files; typecheck pass; build + check:build pass (teacher first
  load 888,362 raw / 264,487 gz). Browser: teacher-overview +
  teacher-report + teacher-scale 9 passed; quizzes + teacher-dashboard
  + teacher-results + home + student-stars 91 passed, 2 failed (one
  stale neutral-label expectation, fixed at equal strength); quizzes +
  overview + report + scale + ranking-names + dashboard + home 56
  passed, 1 failed (ranking score save timed out under machine load;
  rerun 2 passed). Scale spec with 2,100 tries: Results stopped at
  exactly 2,000 with the incomplete banner, then "Load the next 500"
  showed exact totals (2,100 finished, 31 nicknames); Home recent
  activity stayed exact at the cap. Reviewer independently re-ran:
  typecheck pass, 837 unit pass, build + check:build pass,
  teacher-report e2e 4 passed.
- Agent 2 review fixes: unit 843 passed / 52 files; build +
  check:build pass (teacher first load 890,248 raw / 264,861 gz).
  Browser: teacher-overview 3 passed/1 skipped; teacher-report 4;
  teacher-scale 2; ranking-names 2; quizzes 24; teacher-results 29
  passed/1 skipped. One test-infrastructure correction: the release
  budget test was measuring a test-environment build (about 90 KB of
  dev code leaked in), so it now measures the production build the
  budgets were calibrated on; no budget number or assertion changed.
  Re-review: merge-ready. After the merge: typecheck pass, unit 882
  passed / 55 files, build + check:build pass (teacher first load
  890,586 raw / 265,527 gz); targeted browser tests
  (teacher-overview, teacher-report, teacher-results,
  teacher-dashboard, home, quizzes, ranking-names, teacher-scale):
  86 passed, 2 skipped.
- Agent 4 (student experience), before review: unit 843 passed / 53
  files; typecheck pass; build + check:build pass (index first load
  155,689 raw / 50,348 gz). Browser batch 1 (student-perf,
  interactivity, student, student-progress, student-rtl,
  student-shots): 165 passed, 3 failed — a keyboard race (fixed,
  rerun green) and the 20-students test on both projects (known
  test-machine limit, fails identically at baseline). Batch 2
  (interactivity, student-results, student-stars, student-server,
  weak-practice, mark-review, student-practice): 108 passed, 0
  failed. Performance measured by student-perf spec (5 runs, median):
  cold Start-click-to-question 7,424 ms → 779 ms; first paint after
  ~50 KB gz instead of ~216 KB gz.
- Agent 4 review fixes: unit 856 passed / 54 files; build +
  check:build pass (index first load 156,568 raw / 50,679 gz).
  Browser: student-progress + student-results 46 passed;
  interactivity + student 66 passed, 2 failed (the 20-students
  machine-limit test, both projects); gated specs skip by default
  (2 passed, 4 skipped) and run with SHOTS=1/PERF=1 (4 passed).
  Re-review: merge-ready (reviewer re-ran unit — 854 passed with 2
  wording-test timeouts under load, 104/104 on targeted rerun — and
  e2e progress/rtl/shots/perf all passing across reruns). After the
  merge: typecheck pass, unit pass, build + check:build pass with
  the tightened budgets. Merge browser run: 81 desktop tests passed,
  then the functions emulator died under the 20-students flood and
  every later phone test timed out (the documented test-machine
  limit); the failed specs rerun in a fresh session passed 74/74,
  confirming the cascade was the machine, not the merge.
- Agent 3 (student identity), before review: unit 842 passed / 53
  files; data tests 42 passed (7 new); rules 64 passed (6 new
  isolation tests); functions 74/74 passed (clean rerun); build +
  check:build pass. New student-id browser spec: 14 passed, 2
  skipped (picture tests run separately: 1 passed). Regression
  batches: teacher-results + teacher-dashboard 43 passed;
  student-stars + student-results + weak-practice + mark-review 68
  passed; quizzes 24 passed; a pre-existing stale release-spec
  failure (present on the base before Agent 3's changes) was fixed
  with assertions unchanged and reruns 2 passed. The 20-students
  test failed under load (known machine limit).

## Scalability simulation

The round 3 brief asked for a large simulation (50 teachers, 500
links, 5,000 students, 20,000 tries). On 2026-12-04 the owner
changed the focus: Code Orbit has few trainers, so the simulation
was shrunk to a small correctness check and no scale-optimisation
work was done. Agent 2's merged pagination and bounded loading
stay as they are; the earlier 2,100-try scale check (see Tests)
remains the large-scale evidence.

The small check (`tests/e2e/small-sim.spec.ts`, both browser
projects): 5 trainers, 20 quiz links, 276 tries seeded in the
emulator. The main class (28 nicknames, 96 finished tries, student
IDs on most tries) was recomputed independently in the spec from
the seed data, and every teacher-visible number matched: snapshot
28 nicknames / 96 finished / average best score 75% / 2 in
progress; weakest concept Coordinates 75% (144 of 192 right).
Also verified: searching a student ID finds its nickname; a
nickname with two IDs shows both, newest first; cross-quiz history
names the other link and carries no student ID; the nicknames CSV
has the Student ID column with the right IDs and is byte-identical
after sorting and searching; the printable class report contains
nicknames and no student IDs; the student start page shows the ID
field with its exact label and password note, and no seeded ID is
visible to students. Measured on the test machine (emulator, so
absolute times are not production times): Home loaded in about
4.3–4.8 s with 30–31 Firestore requests; Results for the main
class in about 5.3–5.6 s with 21 Firestore requests. No
correctness problem was found, so nothing was fixed; the only
failure during development was a race in the spec's own print-window
handling, fixed in the spec. Limits, stated plainly: one seeded
school shape, emulator timings, and no load beyond 276 tries —
this checks correctness at small scale, not capacity.

## Design polish pass

After the small simulation, every student and teacher page got a
visible polish pass (owner's 2026-12-04 focus change): spacing,
hierarchy, buttons, phone layout and consistency, keeping the
bright colours, logo and block look and every owner decision
(Finish rule included). A read-only design audit (Agent 5 role)
ranked the work; before pictures (66) and after pictures (66) of
every page at 360/768/1280 px are under `files/polish-before/`
and `files/polish-after/`, made by the same spec
(`tests/e2e/design-shots.spec.ts`). Batches, each with typecheck +
unit tests before its commit and targeted browser tests after:

- **Shared system (A1, pushed `dfc6739`).** Spacing/radius tokens
  made real (`--space-6`, `--radius-pill`, `--text-small` floor);
  panel padding and page gaps snapped to the scale. One shared
  `.message` box (teacher warnings were rendering pale blue-grey,
  not amber); chip meanings unified (`good`/`bad`/`warn`/`open`/
  `closed`); one input rule for every text-like field; outlined
  `.btn.danger-alt` for reversible danger; 44px checkbox rows and
  summaries; tables gained scroll-edge shadows. The header squeeze
  bug is fixed: a long nickname no longer crushes the logo into a
  vertical stack (`overflow-wrap:anywhere` moved from `body` to
  user-text classes, brand never shrinks, profile shrinks first).
  Teacher pages keep the dotted theme background again.
- **Shared components (A2).** One concept row (student list and
  teacher bars), one number tile (Home and Results), Results tabs
  became a segmented pill control distinct from the page tabs, one
  Google button, calmer danger buttons (Close link, Remove teacher,
  per-try Delete and section remove are outlined; solid red now
  means delete), one primary per row (Show link; Create an account
  demoted to a text button). Student concept rows now show their
  percent ("1 of 3 · 33%") and a chevron.
- **Student pages (B).** Phones: the student header is as compact
  as the teacher header; the quiz progress caption says only
  "Answered 2 of 3" (the question number was shown three times);
  Next is the primary button; the keyboard hint hides on touch
  screens; Mark/Guide get short labels under 560px (full words stay
  as accessible names); the bottom bar respects the safe area; the
  progress tick is readable. Start page: form capped at 560px,
  Start quiz at least 180px, detail tiles three-across on phones,
  the two student-ID hints grouped in one soft box, Continue and
  Start again the same size, "Not you? Change" moved into the
  heading row. Results: bigger score, bottom actions in a panel,
  celebration keeps its own space on phones, star rule shown once
  (score panel; ranking keeps it on other pages). Block guide:
  numbered steps, sticky Close, scrolls inside 60dvh on phones.
  Review choices can no longer overlap their tags.
- **Teacher pages (C).** Results: Print class report is the
  primary toolbar action, buttons form a 2-column grid on phones;
  every snapshot tile has its own sub-line (the caption sentence
  was deleted, its facts moved into the tiles); sort headers show
  ▲▼ instead of an underline; student IDs sit on their own line in
  a mono chip; the heatmap highlight and sticky offsets use one
  variable; the nickname-details tries table becomes phone cards
  with labels. Home: quick actions grid on phones (Create full
  width), needing-help rows tinted, its definition moved under the
  tiles, Open chips are green, link settings are quiet definition
  rows instead of number tiles, shared empty-state pattern.
  Create/question forms: fieldsets are sub-cards, the sticky save
  bar has a shadow and safe-area padding, the "Suggested" chip sits
  on the label row, the preview is flattened with an H3. Questions:
  2-column filters on phones, section counts, Clear filters, kind
  as a chip. Courses: section rows wrap on phones, "n sections"
  chip. Teachers: Refresh in the section header, names are H3,
  Removed is a red chip. The printable class report carries Code
  Orbit branding, brand band tints with print colour adjustment,
  and a repeating table header (A4/14mm unchanged).
- **Landing, privacy, sign-in (D).** Landing: Teacher sign-in is a
  pill link, the student card comes first on phones with an icon,
  card notes bottom-align, 32px section rhythm, illustration stars
  are blue like the product, FAQ chevrons, the privacy panel is
  centred with a lock icon. Privacy: standout panels have a bright
  site-colour edge, section headings are numbered to match
  Contents. Sign-in: access/code panels centred; "Checking your
  access…" shows skeleton bars (shared `.skeleton` styles).
- **Two bugs found by the pass's own tests and fixed.** (1) The
  phone-header selector rewrite briefly set `width:30px` on the
  whole teacher layout at ≤768px; the after-pictures spec caught
  it (settings panel invisible), fixed and re-verified on the
  phone project. (2) Scoping `overflow-wrap:anywhere` off `body`
  let a 200-character unbroken choice overflow; user-text classes
  (prompt, choice labels, order items, results) now carry it, and
  the review-page sideways-scroll tests pass again. One audit item
  was deliberately not taken: a "Sign in with email" H2 — the
  sign-in tests pin the heading outline (the welcome carries the
  page H2) and the first-screen fit at 390×844, and both broke;
  the "or" divider already labels the email form. Recorded as
  Question 12.

Test evidence per batch is in Tests. Nothing in this pass changed
behaviour, data, rules or the server; the only copy changes were
the snapshot sub-lines, the needing-help tile sub and the concept
percent (all test-pinned to the new exact wording).

## English pass

Every sentence on the site was read (buttons, headings, hints,
errors, empty states, the privacy page, email-related copy in the
repo): about 1,700 string instances reviewed from a programmatic
extraction plus direct reading. The verdict was that the English
was already short and plain; the fixes below are the complete list
of changes. The owner will check this copy himself. Tests that
asserted changed copy were updated to the new exact wording;
no assertion was weakened. The protected lines ("Unofficial
practice quiz. Not made or approved by Logiscool.", "Class name /
student ID", "Do not enter your Logiscool password", "Finish
quiz") were never changed.

### Glossary (one term per concept)

| Concept | Term used |
|---|---|
| Staff role | teacher ("your teacher") — the one "trainer" (review page) changed |
| The shareable address | quiz link; "link" as the short form; "quiz" = the activity |
| One go at a quiz | try / tries (never "attempt") |
| Student name | nickname |
| Optional ID | Class name / student ID (student side); Student ID / ID (teacher tables) |
| Records vs number | results = pages/records; score = the number |
| Ending a try | finish (never "submit") |
| Practice spelling | practise (verb), practice (noun) — British throughout |
| Exam topics | concept; course units are sections |
| Star table | ranking |
| Connectivity | "Check your internet" everywhere |
| The server, to students | Code Orbit (never "quiz server") |
| Loading ellipsis | … everywhere (66 replacements) |

### Every change, before → after

**Landing**

- "…answers practice questions against the clock…" → "…answers
  practice questions before the time runs out…"
- "A nickname, never a real name. Teachers see nicknames, scores
  and stars, and students use the same nickname each time so their
  progress builds up. A student may also add an optional class name
  / student ID that only their teacher can see; other students
  never see it." → "A nickname, never a real name. Teachers see
  nicknames, scores and stars. Students use the same nickname each
  time, so their progress builds up. A student may also add a class
  name / student ID. Only their teacher can see it. Other students
  never see it."
- "Code Orbit collects the minimum: … No real names, no student
  accounts, and no advertising." → "Code Orbit collects as little
  as possible: … There are no real names, no student accounts and
  no advertising."

**Student start and quiz**

- "20 questions from a bank of 28" → "20 questions, chosen from 28"
- "Check locks that answer." → "After Check, you cannot change
  that answer."
- "Finish any time." → "You can finish when you reach the last
  question." (accuracy: the Finish button appears at the last
  question)
- "This removes your nickname, … from this device, so the next
  student can type their own." → "This removes your nickname, …
  from this device. The next student can then type their own."
- "Keyboard: 1-4 choose · arrows move between questions. In a text
  answer, press Tab first." → "Keyboard: press 1–4 to choose an
  answer. Use the arrow keys to move between questions. In a text
  answer, press Tab first."
- "You cannot change this answer after Check." → "You cannot
  change this answer after you press Check."
- "Check you picked all that fit." → "Make sure you picked all
  that fit."
- "The correct answer could not be loaded. You may see it on your
  results." → "The correct answer could not be loaded. It may be
  on your results page."

**Student results, ranking, guide**

- "A little practise and you will climb!" → "A little practice
  and you will climb!" (grammar)
- "Starts a new try with your weak-concept questions first." →
  "Starts a new try with questions from your weak concepts first."
- Verdict words "Correct" / "Incorrect" → "Right" / "Not right"
  (one vocabulary; practice Check already said Right/Not right)
- "The ranking could not be loaded. Check your internet." → "The
  ranking could not be loaded. Check your internet, then load it
  again."
- Star rule unified. Before (teacher/ranking): "Stars: 1 star for
  70% or more, 2 stars for 90% or more, and 3 stars when every
  question is right. In practice mode, 1 star when every question
  was checked and at least half are right. At most 6 stars a day
  on one link." After (everywhere): "How stars work: 70% or more
  earns 1 star, 90% or more earns 2 stars, and every question
  right earns 3 stars. In practice mode, checking every question
  with at least half right earns 1 star. You can earn up to 6
  stars a day on this link."
- Guide: "An hourglass waits for that many seconds." → "The
  hourglass waits for the seconds shown under it."

**Teacher sign-in**

- "Google sign-in did not finish. Allow pop-ups for this site,
  then try again, or sign in with email below." → "Google sign-in
  did not finish. Allow pop-ups for this site, then try again. Or
  sign in with email below."
- "Enter it to start now." → "Enter your teacher code to start
  now."
- "This password does not meet the site rules." → "This password
  does not meet the password rules."
- "The sign-in window was closed before signing in finished." →
  "The sign-in window was closed before you finished signing in.
  Try again."

**Teacher home**

- "Mean of each nickname's best" → "Best try of each nickname"
- "Started today on open links, in your local day" → "Started
  today on open links (your local time)"
- "Closed quizzes" → "Closed links"; "Your quizzes" (heading) →
  "Your quiz links"; menu "Quizzes" → "Quiz links"
- "Completed tries" (sub under Finished tries) → "Tries students
  finished"
- "Some results could not be loaded. Try Refresh." → "Some
  results could not be loaded. Press Refresh to load them again."
- "Check your connection, then try again." → "Check your
  internet, then try again." (Home ×2, Results ×2; QuestionForm
  "Check your internet connection and try again." → "Check your
  internet and try again." ×2)
- "Could not copy the link. Copy it from Create link." →
  "Copying did not work. Copy the link from the Create link page."
- "1 closed link. See it in Create link." → "1 closed link. See
  it on the Create link page." (and the plural form)
- "The 3 questions with the lowest percent correct…" → "The 3
  questions with the fewest correct answers…"
- "Open the results for the full picture." → "Open the results to
  see everything."
- Needing-help definition: "A nickname needs help when its best
  score is under 50%, or a concept is under 50% over 3 or more
  questions, in finished tries. Each nickname is counted once per
  link." → "A nickname needs help when its best score is under
  50%. It also needs help when a concept is under 50% over 3 or
  more questions. Only finished tries count. Each nickname is
  counted once per link."

**Create link and quiz actions**

- "This link was saved before your last changes. Edit its settings
  in Your quiz links, or use Duplicate to change its questions." →
  "This link was saved before your last changes. To change its
  settings, find it under Your quiz links below. To change its
  questions, use Duplicate."
- "Each try picks this many of the selected questions, from every
  section." → "Students get this many of the selected questions in
  each try, from every section."
- "Some fields need changes." → "Some parts need changes."
- "Ask the site owner to make it active again." → "Ask the site
  owner to show the course again."
- "Suggested from the questions per try." → "The suggestion comes
  from the questions per try."
- "Delete this quiz?" / "Delete quiz" → "Delete this quiz link?"
  / "Delete quiz link"; "Its link stops working…" → "The link
  stops working…"

**Teacher results**

- "best try of each student" → "best try of each nickname"
- "Only 4 finished tries so far. Percents can change a lot." →
  "Only 4 finished tries so far, so the percentages can still
  change a lot."
- "Finished late: page was closed or time was changed" →
  "Finished late: the page was closed, or the device time was
  changed."
- "Stars: {n} total stars." → "Total stars: {n}."
- "For a student who typed their nickname in two ways. Moves
  every try into the other nickname." → "Use this for a student
  who typed their nickname in two ways. It moves every try into
  the other nickname."

**Questions**

- "smaller than the catalogue range" → "smaller than the full
  range"
- "This file is not a PNG, JPEG or WebP picture, or its type does
  not match its name." → "The file name does not match the picture
  type. Use a PNG, JPEG or WebP picture with a matching name."
- Question-type options "{id}: {title}" → "{title} ({id})"
- Range labels "min"/"max" → "Min"/"Max"
- "{what} must have 1-64 letters…" → "{what}: use 1-64 letters…"
- "\"{key}\" is not allowed here. Remove it." → "\"{key}\" cannot
  be saved here. Remove it."
- "The question needs parameters." → "This question is missing
  its settings."
- "The fixed question data is missing." → "This question's data
  is missing."
- "The question \"{title}\" is in section \"{sectionId}\", which
  is not in this course." → "The question \"{title}\" is in a
  section that is not in this course." (no raw section ID shown)
- "This ordering question has no order that is not correct." →
  "This ordering question has no wrong order."

**Privacy page** (meaning unchanged; owner to verify)

- "Visual Programming exam" → "Visual Programming Exam"
- The 45-word "For each try, Code Orbit saves…" sentence split
  into two sentences with the same list.
- "The quiz server also keeps the questions of each try and your
  answers…" → "Code Orbit also keeps the questions of each try
  and your answers…"
- "Your teacher can see everything above except your answers, only
  for their own quiz links." → "Your teacher can see everything
  above, except your answers, and only for their own quiz links."
- "wrong teacher code tries are counted" → "tries with a wrong
  teacher code are counted"
- "Google runs the website (Firebase Hosting), Firebase and
  teacher sign-in" → "Google provides the website hosting,
  Firebase and teacher sign-in"
- Sign-in provider line: "Google provides teacher sign-in, with
  Google or with email and password." → "Google runs teacher
  sign-in." (the page already says the rest)
- Device paragraph rewritten with "remembers/keeps" instead of
  "stores" five times and the long progress sentence split; every
  fact kept (nickname, try count, optional ID and how to remove
  it, current try, practice checks, never correct answers, short
  code after saving, progress list contents, 30-day drop, clear
  on the results page).

**Server errors and review page**

- Malformed-request errors: students now see "Something went
  wrong. Try again."; the detail ("The quiz server could not read
  the request: …", "The request is too big…") is kept in the
  server log only. The two student-meaningful messages (answer too
  long, invalid student ID) are unchanged.
- Review page: "only for the trainer" → "only for the teacher";
  "New values makes another version…" → "Press New values to make
  a new version of the question…"; "Teachers will be able to write
  questions like these." → "Teachers can write questions like
  these."

**Ellipsis:** loading labels standardised on "…" (66
replacements across site text and the tests that pin them).

**Owner actions (Firebase console, not changed here).** The
sign-in copy promises two emails; their templates live in the
Firebase console (Authentication → Templates). Proposed wording:
verification subject "Verify your email for Code Orbit", body
"Hello, Please verify your email address for Code Orbit by
opening this link: %LINK% If you did not create a Code Orbit
account, you can ignore this email. Code Orbit is unofficial
practice for the Logiscool Visual Programming Exam. It is not made
or approved by Logiscool."; reset subject "Reset your Code Orbit
password", body "Hello, We received a request to reset the
password for your Code Orbit teacher account. Open this link to
choose a new password: %LINK% If you did not ask for this, you
can ignore this email. Your password will not change. Never use
your Logiscool password on Code Orbit."; sender name "Code Orbit"
for both.

## Useful features

Plan (written before building, per the owner's brief). Chosen from
recorded gaps: round 2's cross-quiz identity request is now
feasible because student IDs exist; the small simulation showed
teachers juggling many links; nothing here needs server changes,
loosened rules, or answers in the browser.

1. **Same student ID on your other links** (teacher Results,
   nickname details). For each student ID of the open nickname,
   find tries with the same ID on the teacher's other links
   (bounded like the nickname history: newest 50 other links,
   at most 20 matched tries per link, partial coverage stated).
   Shows the other link, the nickname used there, and finished
   tries. IDs stay teacher-only: reads go through the existing
   per-quiz teacher rules; nothing new is stored. This answers
   round 2's "recognise the same student across quizzes" request
   for students who add an ID; nicknames without an ID keep the
   existing same-nickname history.
2. **Same ID, two nicknames** (teacher Results). When one student
   ID appears under two nicknames on the same link, the Students
   table marks it and the details say so, so the teacher can merge
   the nicknames with the existing tool. Computed from IDs already
   loaded; no new reads.
3. **Closes soon** (teacher Home). Open link cards whose closing
   time is within 7 days get a "Closes soon" chip next to Open, so
   a trainer sees at a glance which links are about to stop.

Not chosen, with reasons: concept tags for teacher-written
questions (needs content-schema and server validation changes —
worth its own round); blank-vs-wrong distinction (needs a marking
encoding change); most-improved ranking (nice, but the snapshot
already answers "what to teach next"; recorded as a future idea).

Results are added below as each feature lands, with its tests.

All three features are built, reviewed and merged locally:

- **Same ID, two nicknames** and **Closes soon** (commit
  `4afef8e`): `sharedStudentIds`/`alsoUnder` mark a shared ID in
  the Students table ("Same ID as …") and in the details with a
  merge hint; `closingSoon` flags open links closing within 7
  days on Home. Unit tests first (boundaries: exactly 7 days
  counts, 1 ms more does not; past and missing closing times do
  not); browser tests pass for both.
- **Same student ID on your other links** (commit `98eddca`):
  the details view lists the teacher's other links where this
  nickname's student IDs were used, with the nickname used there,
  finished tries, best score and last active. Bounds match the
  nickname history (newest 50 other links, 20 most recent tries
  per link and ID, partial coverage stated). Reads go only
  through the existing per-quiz teacher rules; the printable
  report, cross-quiz nickname history, ranking and student pages
  carry no IDs (verified by the reviewer and by tests, including
  another teacher's same-ID link never appearing).
- **Reviewer findings (Agent 5 role) and fixes.** The reviewer
  returned "not merge-ready" with two must-fixes on feature 1,
  both fixed before merge: (1) the studentId query had no
  production index — the `attemptIdentities` studentId + createdAt
  composite index was added to `firestore.indexes.json`, pinned
  by a unit spec test (the emulator cannot catch its absence),
  and the stale rules-test comment updated; (2) the identity
  window was unordered, so "most recent" could be false — the
  query now orders by createdAt (the try's start time), one query
  per ID so a busy ID cannot crowd out another, and truncation is
  derived from the identity count. Should-fixes also applied:
  the 30-ID search cap is stated on the page; truncated entries
  use the nickname history's "In the N most recent tries"
  wording; ordering ties break by ID; last active counts finish
  times; a nickname with two IDs says "One of these student
  IDs…" in the merge hint. New tests: unit pins for last-active
  and tie-breaking, the index spec test, and a browser test where
  an ID with 21 tries shows exactly its 20 most recent (the
  oldest, only-perfect try excluded) while a second ID's 2 tries
  still appear complete. One privacy note for the owner: the new
  composite index stores student ID values inside Firestore's
  index in the same Firebase project; the rules still gate every
  read, and no other teacher or student can read them. Deploying
  the index is an owner action (see Not done).

## Screenshots

<!-- SCREENSHOTS -->

- Agent 1 (public pages): `files/agent1/` — landing-desktop.png,
  landing-phone.png, teacher-signin-desktop.png,
  teacher-signin-phone.png, quiz-not-available-phone.png.

Screenshots live outside the repo under the round 3 goal files (the repo
is public and screenshots are evidence, not product):

- Agent 2 (teacher dashboard): `files/agent2/` — home-overview.png,
  home-overview-phone.png, class-report.png, nickname-history.png,
  home-at-cap.png, ranking-long-name-desktop.png,
  ranking-long-name-phone.png (home overview and class report visually
  checked by Agent 2).
- Agent 4 (student experience): `files/agent4/` —
  loading-skeleton-desktop/phone.png, quiz-question-desktop/phone.png,
  results-top-desktop/phone.png, results-progress-desktop/phone.png
  (skeleton, results and progress shots visually checked by Agent 4).
- Agent 3 (student identity): `files/agent3/` —
  start-with-student-id-desktop/phone.png,
  teacher-results-with-student-id.png,
  teacher-details-with-student-id.png (visually checked by Agent 3).
- Design polish: `files/polish-before/` (66 pictures) and
  `files/polish-after/` (66 pictures), every student and teacher
  page at 360/768/1280 px, same spec both times so pages compare
  directly.

## Not done

- **Pushes after design batch A1 are queued locally.** Batch A1
  pushed as `dfc6739`. The A2 push card timed out before approval;
  batches A2–D, the layout fix, the English pass and the features
  are committed locally on `muse/round-3` and push as one snapshot
  once the owner approves a fresh card. Nothing was pushed to
  `build/quiz-app` or `main` at any point.
- **Concept tags for teacher-written questions** (round 2
  server-data request): not built. It needs a content-schema change
  plus server validation, so it belongs to its own round. Teacher-
  written questions still count as "Other questions", exactly as
  students see them.
- **Wrong-answer patterns and per-variant difficulty** (round 2
  requests): still not built — chosen answers never leave the
  server, by design. Unchanged from round 2's report.
- **Large-scale simulation**: deliberately shrunk to the small
  correctness check (owner's focus change). The 2,100-try scale
  check from Agent 2 remains the capacity evidence; 20,000 tries
  were never seeded.
- **Firebase email templates**: proposed wording is listed in the
  English pass section as an owner action; the console was not
  touched.
- **Firestore indexes deploy**: the same-ID history needs the new
  `attemptIdentities` composite index in production. It is in
  `firestore.indexes.json` on the branch; deploying it
  (`firebase deploy --only firestore:indexes`) is an owner action,
  like every deploy. Nothing was deployed from this round.
- **The 20-students browser test** still times out on this test
  machine, identically at baseline and in every rerun (documented
  machine limit, not a code failure). It was never weakened,
  skipped or deleted.
- **Most-improved nickname** (considered during the features
  plan): not built; recorded as a future idea.

## Questions for the owner (safest choice made)

<!-- QUESTIONS -->

1. **Needing-help definition (Agent 2).** Question: what counts as
   "needing help" on the teacher Home page? Safest choice made: best
   score under 50% (rounded percent, matching round 2's style), or a
   concept under 50% over 3+ questions; counted per nickname per link
   and labelled "Nicknames needing help" so it never claims verified
   student identity. The definition is printed on the card.
2. **Cross-quiz history bounds (Agent 2).** Question: how far should
   "same nickname on your other links" search? Choice: at most the 50
   newest other links, 20 tries each, partial coverage stated on
   screen — bounded reads over silent completeness.
7. **Course list cap (Agent 2).** The teacher course list reads at
   most 500 courses (a named safety bound, `COURSE_LIMIT`). Courses
   are created by the site owner and number a handful, so the cap is
   recorded here rather than surfaced in the UI; if it ever bit, the
   first 500 in ID order would show.
8. **Google sign-in pop-up timeout (Agent 1).** Question: how long
   should the sign-in pop-up get before falling back to full-page
   sign-in? Choice: 60 seconds (the account picker needs time), and
   a deliberately closed pop-up also falls back, as the brief
   mandates the fallback for blocked/closed pop-ups.
9. **Stopped move to Google (Agent 1 fix).** Question: if the
   full-page sign-in navigation never happens, how long before the
   button comes back? Choice: about 10 seconds, then a plain
   "could not finish" message with the button enabled again. The
   pre-navigation steps take milliseconds, so 10 s only fires when
   navigation is truly stopped; the worst case on a very slow
   device is a brief message before the page leaves, and sign-in
   still completes on return.
3. **Quiz-server warm-up log noise (Agent 4).** Question: the warm-up
   GET that cut the cold start from 7.4 s to ~0.8 s makes the
   functions framework log one structured error per student page
   load. Choice: keep it for now (students feel the speed; the log
   line is harmless), flagged here in case the owner prefers a clean
   log over the faster first start. The production cold-start benefit
   is unmeasured (emulator only).
6. **Device progress retention (Agent 4).** Question: how long should
   the on-device progress list live? Choice: entries older than 30
   days are dropped and at most 20 nickname histories are kept,
   mirroring the server's 30-day retention; the privacy page will say
   so exactly.
4. **Invalid student ID handling (Agent 3).** Question: reject an
   invalid ID or silently ignore it? Choice: reject with a friendly
   message and write nothing, so the student can correct it at once.
5. **Student ID in CSVs (Agent 3).** The owner's round 3 brief
   instructed a teacher-only Student ID column; both CSVs gained it
   after Nickname, changing the bytes deliberately (round 2's
   byte-identical-under-sort/search guarantee still holds for the new
   format). Recorded here because it changes a round 2 invariant by
   instruction.
10. **The pre-existing red test at the Agent 3 merge (lead
    decision).** Agent 5's re-review flagged one red test, present
    before Agent 3's fixes, as needing a lead decision. At the
    merge it was identified as the stale release whole-flow
    expectation that predated Agent 3 on its base: both branches
    had already fixed it independently (Agent 3 `1906c95`, lead
    `f9fd1db`, assertions unchanged in strength), the fixes
    auto-merged, and the release spec passes 10/10 on the merged
    tree. Every other suite is green at the merge (see Tests); the
    only remaining red is the 20-students test, a documented
    test-machine limit that fails identically at baseline. Decision:
    no test weakened, skipped, or deleted; nothing further needed.
11. **Students-tab search matches student IDs (lead, at merge).**
    Question: should the Results search find a student ID as well
    as a nickname? Choice: yes — a teacher who knows "7B-14" will
    naturally type it. The printable report and cross-quiz history
    stay ID-free, as planned.
12. **No "Sign in with email" heading (design polish).** The audit
    suggested an H2 over the email form. Choice: not added — the
    welcome carries the page's H2, and the added heading pushed
    the Sign in button out of the first screen at 390×844; both
    are pinned by tests. The "or" divider already labels the form.
13. **Star rule wording (English pass).** Students and teachers
    saw two wordings of the same rule. Choice: one wording
    everywhere, built from the marking constants ("How stars
    work: 70% or more earns 1 star…"). The student results page
    keeps its exam/practice variants of the same sentences.
14. **Malformed-request errors (English pass).** Developer detail
    ("The quiz server could not read the request: …") could reach
    a student. Choice: students see "Something went wrong. Try
    again."; the detail is logged server-side only.
15. **Useful-features choices.** Same-ID history searches the
    newest 50 other links (same bound as nickname history) and
    states partial coverage; "Closes soon" means within 7 days.
    Concept tags for teacher-written questions were left for a
    future round (schema + server validation change).
16. **Student ID index (features review).** The same-ID history
    queries student IDs newest-first, which needs a composite
    Firestore index (`attemptIdentities`: studentId, then
    createdAt). Choice: add the index to `firestore.indexes.json`
    (config only, no rules change; the rules still allow identity
    reads only to the quiz's teacher). The index stores ID values
    inside Firestore's index in the same project. The owner
    deploys indexes with the app (`firebase deploy --only
    firestore:indexes`); until then the same-ID section would
    show its error state in production while everything else
    works.

## Push state

- `muse/dashboard-round-2`: pushed. Remote head `31c172c`
  (verified; tree equals local `190cca2`). Five earlier attempts
  timed out on approval while the owner slept.
- `muse/round-3`: pushed per feature as snapshot commits on top of
  round 2 — setup `dbae4cc`, student experience `7bde211`, teacher
  dashboard `73cda8e`, public pages `7d1a0ef`, student identity
  `9455972` (local `5197dd8`, including merge `2ff8a2a`), report
  push-state `e4d755a`, small simulation `761e7a6`, design batch A1
  `dfc6739`. The queued remainder (design batches A2–D, the
  phone-layout fix, English batches 1–3, the features, and this
  report's final text; local `965200c`, 84 files) pushed as one
  snapshot on 2026-12-04 after the owner approved: remote head
  `6e39a42`, tree verified equal to local `965200c`. This
  push-state update follows as a final report-only push. Round 3
  is fully pushed; nothing was ever pushed to `build/quiz-app`
  or `main`, and nothing was deployed.
