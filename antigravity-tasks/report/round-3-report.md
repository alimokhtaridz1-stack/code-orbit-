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

## Not done

<!-- NOT-DONE -->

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

## Push state

- `muse/dashboard-round-2`: pushed. Remote head `31c172c`
  (verified; tree equals local `190cca2`). Five earlier attempts
  timed out on approval while the owner slept.
- `muse/round-3`: pushed per feature as snapshot commits on top of
  round 2 — setup `dbae4cc`, student experience `7bde211`, teacher
  dashboard `73cda8e`, public pages `7d1a0ef`, student identity
  `9455972` (local `5197dd8`, including merge `2ff8a2a`). Remaining
  round 3 stages push as they land.
