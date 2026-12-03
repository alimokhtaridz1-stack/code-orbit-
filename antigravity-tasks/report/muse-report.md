# Code Orbit — design round 1 report

Branch: `muse/design-round-1` (from `build/quiz-app`). This report is updated after each phase.
Nothing in this report claims a result that a test run or a screenshot does not show.

## Baseline (before any change)

Commit: `c096076` (head of `build/quiz-app` when this round started).

| Check | Result |
| --- | --- |
| Typecheck (app + functions) | pass |
| Unit tests | 723 passed (43 files) |
| Firestore rules tests | 58 passed |
| Data tests | 35 passed |
| Functions tests | 68 passed (3 files) |
| Browser tests (full run) | 295 passed, 4 failed, 29 skipped |
| Review page tests (`test:ui`) | 64 passed |
| Picture check | pass |
| Production build + build check | pass |

The 4 browser-test failures in the full run were all timeouts on this small test machine
(1.5 CPUs): the teacher-code waiting-screen test and the "20 students on one link" test,
each on desktop and phone. Rerun on their own: the teacher-code tests pass (4 passed).
The 20-students test opens 20 browser windows at once; on this machine it times out
waiting for the nickname field, so it is recorded as an environment limit of the test
machine, not a code failure. It is rerun at the end of the round and reported either way.

Local test-machine quirks that had to be worked around (no app or test code changed):
the Firestore emulator's Java process needed an IPv4-stack flag, the machine's web proxy
had to be switched off for local emulator traffic, and the Firebase tool needed a writable
config folder. The review-page tests need `VITE_USE_EMULATORS=true` so the development
server uses made-up emulator settings instead of real Firebase settings.

Test method: the same steps as `.github/workflows/tests.yml` (typecheck, unit, rules, data,
functions, browser tests, pictures, production build + build checks), plus `npm run test:ui`
for the review page. Local toolchain matches CI: Node 22, Temurin Java 21, emulators on the
made-up project `demo-code-orbit` only.

Before pictures: every student and teacher page at 360, 768 and 1280 px, made by
`tests/e2e/design-shots.spec.ts` and `tests/e2e/design-review-shots.spec.ts` (`SHOTS=1`).
The same specs make the after pictures, so each page can be compared directly.

## Audit — real problems found

### Student pages

- The timer chip sits in a header that scrolls away; once a student scrolls to the choices,
  neither the time nor Next/Finish is visible. The timer only turns urgent at 60 seconds,
  and the spoken warning says "5 minutes left" for the whole 300–61 second window.
- Answered questions in the question nav get a green check, which reads as "correct" in
  exam-style quizzes. The nav also takes 4–6 rows (about 200–290 px) above the question
  on a 360 px phone, and every number is a separate Tab stop.
- Finish is hidden until the last question, with no hint. The finish dialog only counts
  unanswered questions ("Yes"/"No"), it does not list or link them.
- Drawing choices are forced into 2 columns at every width, so each drawing is about
  120 px wide on a phone — too small to read grid steps. LEGO-style code scrolls sideways
  with no hint. Block text shrinks to 14 px on phones.
- In review, the correct choice card is never highlighted; students must compare the cards
  with answer boxes below. When an answer is right, the same answer is shown twice.
- The start page never explains how the quiz works (practice Check locks the answer,
  exam-style answers come at the end, Finish timing, time-out behaviour). "Sections: 4"
  is jargon. Tries left are invisible until they run out. The nickname error is not tied
  to the input or focused. "Don't use your real name" is small grey text.
- Results: no way to find wrong answers on a long page; the score arrives silently for
  screen readers and is plain text; "Try again" (save) and "Retry" (new try) read the same;
  answers-off mode hides the student's own answers; concept rows are dead ends; nothing
  actionable at the bottom of the page; time used is never shown.
- Loading can show only "Loading the quiz..." for up to 70 seconds. Busy buttons have no
  spinner. The block guide auto-opens mid-quiz without being announced.

### Teacher pages

- Home has no quick path to share an existing link; the classroom task "put the link up"
  means scrolling past the whole create form. The quiz link itself is small soft text —
  hard to read or show on a projector. There is no big show-link view.
- Results cannot answer "what should I reteach?": the summary is counts only, the questions
  table has no concept grouping, bars or sorting, and "Needs practice" hides severity
  (95% and 35% look identical). The 11-column nicknames table forces wide sideways
  scrolling on phones with Details last. Per-question right/wrong per student exists in
  the data but is never shown.
- The create form's question picker is a long always-expanded list with no search; six
  identical action buttons make Delete look like Copy. Quiz cards lack course, question
  count and time facts.
- The question form's Save/Preview sit at the very bottom of a very long form; choice rows
  cramp the text input to about 140–180 px at 360 px; the correct choice is not tinted;
  removing a choice loses typed text with no undo; length limits appear only as errors.
- Small buttons are 40 px, below the 48 px used elsewhere. Hash page changes never move
  focus. Sign out discards unsaved drafts without asking. Sign-in errors are not tied to
  fields. Approving a teacher takes one tap while rejecting asks first.

### Shared design, privacy, review

- Disabled primary buttons use 50% opacity: white text on blue composites to about 1.5:1,
  so a student cannot read why Check is unavailable. The button gradient top is 4.60:1,
  passing AA by 0.10. The theme comment claims every text colour is 4.5:1 on `--raised`;
  `--warn` (4.14:1) and `--good` (4.46:1) are not.
- Privacy prose runs about 140 characters per line at 1280 px. Menu page titles (21.6 px)
  are smaller than section headings (22.4 px). The disclaimer is 13 px.
- The drawing grid lines are 1.29:1 on white, yet counting squares is the task. Shown
  answer drawings are capped at 190 px.
- Dialogs: initial focus lands on Cancel; `100vh` can hide buttons under mobile URL bars;
  long confirm labels strand the primary button. No danger button variant exists.
- No favicon. The brand is not a link; plain pages (privacy) have no way back. The HTML
  shells have no no-JS or loading fallback, so a slow load is a blank page. No print styles.
- Review page: the results toggle has no pressed state; the section nav takes about
  500 px before the first question on phones.

### What already works and is kept

Bright rainbow identity and Planet logo; chunky pressable buttons; 60 px choice cards;
strong focus rings; native radio/checkbox behaviour; verdicts with word + icon (not colour
alone); autosave/resume safety; server-side marking with answers never sent to the browser
before a practice Check or a finished try; destructive-action confirmations; results totals
hidden until every try is loaded.

## Changes

### Phase 1 — baseline, audit, picture tests

- Added `tests/e2e/design-shots.spec.ts` and `tests/e2e/design-review-shots.spec.ts`
  (run only with `SHOTS=1`; skipped in normal test runs).
- Added this report with the baseline results and the audit above.
- No site code changed in this phase.

### Phase 2 — shared design system

- Disabled buttons now use explicit colours instead of 50% opacity: white text on the
  new disabled fill is 5.77:1 (was about 2.0:1), disabled alt and order buttons 6.81:1
  (was about 1.69:1). The button gradient top darkened: white text 6.48:1 (was 4.60:1).
- `.small-btn` and `.icon-btn` now live once in the shared theme at 44px minimum height
  (was 40px, duplicated in student and teacher styles).
- New `.btn.danger` (white on the bad colour, 6.76:1); dialogs can use it for choices
  that cannot be undone, and can choose which button starts focused (Cancel stays the
  default). Dialogs size with `100dvh` and stack their buttons full-width below 400px.
- Page titles are now at least as large as section headings; plain-page prose is capped
  at 70 characters per line; the disclaimer is 14px; block text keeps a 15px floor on
  phones.
- Drawing choices are one column below 560px (about 120px each before) and two columns
  above; drawing grid lines darkened (1.71:1, every 5th line 2.52:1; was 1.29:1);
  shown-answer drawings can be 260px wide (was 190px).
- LEGO-style code wraps on narrow screens; code panels show a fade when more code is
  sideways and only join the Tab order while they actually overflow.
- The drag handle for ordering questions is 44px with a dotted grip and a "Drag" label,
  and the page auto-scrolls when a drag reaches the screen edge.
- Spacing and corner sizes are shared tokens; the theme comment now states the real
  contrast ratios on raised surfaces.
- The Planet logo is a link home (keeping the quiz link on student pages), the privacy
  page has a "Back to Code Orbit" link, every page has the Planet favicon, and the page
  shells show a loading line and a no-JavaScript message with the disclaimer.
- Print styles: white background, no shadows or rainbow bar, scroll areas opened up.
  Motion stays gated behind the reduced-motion setting; no smooth scrolling was added
  because it broke the drag tests (rows moved mid-drag).

### Phase 3 — student pages

- Quiz page: the timer, progress and Finish button now sit in a bar that stays on
  screen while scrolling, and the answer buttons stick to the bottom on phones.
  Answered questions show a blue dot instead of a green check (a check now only means
  a practice answer was right). On phones the question numbers fold behind a
  "Question X of Y" button; the numbers are one Tab stop with arrow-key movement.
  The progress line reads "Answered A · Question X of Y" with a marker for the
  current question. "Answer saved" appears after each change. The block guide
  announces when it opens and its button says whether it is open. Code stays in view
  on narrow screens while answering. Multiple-choice questions hint "Pick all that
  fit." Text answers have a visible "Your answer" label. Order buttons show Up/Down
  words and stay focusable at the ends. The drawing-grid explanation is full on the
  first drawing question and folded after that. The header shows "You: nickname".
- Start page: a "How it works" block explains practice Check (and that Check locks
  the answer) or end-of-quiz answers, skipping and coming back, finishing any time,
  and time running out. The "Sections" count is gone. Tries left on this device are
  shown when the quiz has a try limit. Nickname errors are tied to the box and focus
  it. "Don't use your real name" is full-size text with an alert icon. The locked
  Results menu item can be focused and says "Results appear after you finish".
  Starting buttons show a spinner.
- Results page: the score is announced to screen readers. "Try again" (save) is now
  "Save again" and "Retry" is "Try the quiz again", repeated at the bottom with a
  "Back to top" link. While the score loads, the questions area says so. With answers
  turned off, each row shows "Your answer: …". Concept rows announce their percent
  and jump to that concept's questions. A best streak under 2 is no longer shown.
  Leaving the page warns whenever results are on screen, because a reload loses them.
- Loading shows a spinner and a "Still loading…" hint after about 8 seconds. The
  no-link page gives three short steps and a quiet teacher link. The not-open-yet
  page says "Opens in about 2 hours" and opens by itself at the open time.
- Ranking folds below the score on phones, can be loaded again after a failure, and
  the "You" marker is larger; the celebration badge wraps on small screens.

### Phase 4 — teacher pages

- Moving between teacher pages now puts the keyboard at the new page heading.
  Signing out with unsaved changes asks first. The phone header is compact, error
  messages have a tinted background with an icon, and live messages show focus.
- Home: a "Your quiz links" list at the top (name, Open/Closed, Copy link, Results).
  Hardest questions show their section and fraction ("Loops · 3/18 correct"), with
  "Values change" only on generated questions. Tapping a recent try opens Results
  with that quiz chosen. A failed refresh keeps the last good data with a Try again
  button. Stats are labelled ("open quizzes", "In progress"), recent tries become
  cards on phones, and the empty state has a Create link button.
- Create link: a "Your quiz links (n)" jump button; the question picker searches by
  title, folds by section with chosen counts, and keeps the chosen count and Create
  link button stuck to the bottom. The suggested label says "Suggested — edit if
  needed" and explains the first word is part of the link; the name box counts
  characters. Quiz cards show course, questions per try and minutes.
- Quiz actions: Copy link is the main action; Close and Delete are red and set
  apart, with red confirm buttons. Panels return focus to their button. Settings
  Save is off until something changes ("No changes"), with Try again after a load
  error. Copy link stays available for closed links (a teacher may copy one to
  share after reopening); it is only off while a copy runs.
- Results: "Needs practice" shows the fraction and percent ("Loops 7/20 · 35%")
  with the next weakest section folded below. Nicknames sort (Last active, Best
  score low to high, Nickname) and search by nickname; downloads are unchanged by
  sorting or searching (covered by a test). On phones each nickname is a card, so
  Details needs no sideways scrolling. A student's details show section scores,
  best and latest percents, and every try's questions with concept and Right/Wrong.
  Loading shows "Loaded N tries…", statuses are explained in one line, and the CSV
  buttons say when there are no tries yet.
- Questions: search by title; built-in questions shared by both courses show once
  with "221 + 212" chips; counts in the heading; quiet refresh; preview can be
  hidden from its end; kinds read "Changing values · …" without template codes.
- Question form: Save and Preview stick to the bottom with an "Unsaved changes"
  chip; Save is off when nothing changed. Choice rows stack on phones; the correct
  choice is tinted with a "Correct" chip; removing a choice can be undone;
  character counters show limits; Preview works on the draft and explains when the
  draft cannot be shown; order moves announce "Item N of M".
- Courses: new sections can be removed before saving; cancelling with changes
  asks first; the starter button steps back once courses exist; Shown/Hidden chips.
- Teachers: approving asks first, naming the person; each teacher's quizzes fold
  with counts ("6 quizzes · 2 open"); removed teachers are labelled; Refresh sits
  on the right.
- Sign-in: errors sit with their fields and focus the first problem; sign-up shows
  both password hints upfront; "Check again" reports "Checked HH:MM — still
  waiting"; a wrong teacher code returns focus to the code box; the resend button
  announces when it becomes available.

### Phase 5 — privacy and review polish

- Privacy page: a Contents row of links to each section (the headings already
  carried ids; jumps now land clear of the page top); "In short" and "Asking for
  deletion" stand out in bordered panels with a blue edge; the not-ready warning
  box gains a warning icon with its wording unchanged; list spacing inside the
  privacy text is reset so bullets sit evenly. The reading width was checked: the
  page already gets the shared 70-character cap, so no change was needed there.
- Review page: the results toggle now reports its on/off state to assistive tech;
  the section links mark the part currently on screen; on narrow screens the links
  become one sideways row of chips that keeps the current chip in sight, and
  section jumps land below that row; the sample nickname box in the layout example
  is a proper controlled input (typing sticks); the example student menu's turned-off
  Results item shows its reason, "Results appear after you finish", using the same
  menu-hint styling as the student pages (those styles moved into the shared layout
  stylesheet so the review page gets them too).

### Phase 6 — interactivity

- Keyboard answering: keys 1–4 pick the choice with that number badge (single-choice
  sets the answer; multiple-choice ticks or unticks, keeping shown order); text and
  order questions ignore the number keys. ArrowLeft and ArrowRight move between
  questions, except inside text fields, the choice radio group and the question
  numbers, where those keys already have a job. Modified, repeated and dialog keys
  do nothing. Answers go through the same path as clicks, so a checked practice
  question stays locked. The first four choices carry number badges, and a hint line
  under the quiz actions reads "Keyboard: 1-4 choose · arrows move between
  questions."
- Timer warnings: the timer chip turns amber at 2 minutes and red at 1 minute (the
  red pulse runs only when reduced motion is not requested), shows a visible
  "Less than 2 minutes left" / "Less than 1 minute left" label from 2 minutes
  down (wording settled by the usage simulation below), and the spoken
  announcement uses the same wording at 5, 2 and 1 minutes.
- Livelier feedback: practice verdicts now read "Right! Nice work." and "Not right
  — see why below." with a small pop (reduced-motion safe). After a check, the
  correct choice card is highlighted green with a "Correct answer" tag and the
  student's wrong pick red with "Your answer"; a right answer shows one answer box
  instead of the same answer twice. A wrong answer with no explanation now says
  "Look at the correct answer above — what is different from yours?". The Check
  button's hint swaps to "Choose an answer, then Check" while unanswered, and the
  lock warning is larger with a warning icon. A failed check adds "Your answer is
  still here. Try Check again.", and if earlier check details cannot load, a "Try
  loading again" button retries.
- Score that fills up: the results score is a bar that fills to the percent (still
  and full when reduced motion is requested), with the percent and "Time used"
  shown beside it; concept bars fill the same way.
- "Wrong only" filter: results gain a "Wrong only (N)" toggle showing just the
  questions answered wrong, whether or not answers are shown; with nothing wrong it
  says "No wrong answers. Every question was right." Concept jumps turn the filter
  off first when their group is hidden.

### Phase 7 — the five features

- Teacher concept score card: the teacher Results Summary gains a "Concepts" card —
  the class score per concept, weakest first, each row showing right of seen, the
  percent, a bar, and a "Needs practice" tag below 70%. The concepts are the same
  ones students see (a question's concept comes from its template; teacher-written
  questions count as "Other questions"), pooled over finished tries. It shows only
  once every try is loaded, like the other totals.
- "Practise my weak concepts": when a finished try has weak concepts, the results
  page offers this button beside "Try the quiz again", with the line "Starts a new
  try with your weak-concept questions first." It starts a normal new try through
  the same path as Retry (same saving and limit checks), then shows that try's
  questions with the weak-concept ones first. The quiz server is told nothing new —
  no new fields are sent — so this is a weak-first order, not a server-picked set
  of weak questions (see Unfinished). The new try's best streak counts in the
  order shown.
- Mark a question for review: a "Mark for review" button by the question heading
  (it reads "Marked for review" while marked, with its pressed state announced).
  Marked questions carry a flag in the question numbers, and their number buttons
  say "marked for review". Marks are kept on the student's device only and survive
  a reload; they are never sent to the quiz server and never affect the score.
  Damaged marks in storage are dropped without losing the try.
- Finish check: the Finish button is now always visible. Its dialog ("Finish the
  quiz?", buttons "Finish quiz" and "Keep answering") lists "Not answered yet:"
  and "Marked for review:" questions as "Go to question N" buttons that jump
  straight to them; with
  nothing missing or marked it says "You have answered every question."
- Big Show link view: every quiz card (Create link list, the chosen quiz on
  Results, and Home's "Your quiz links") gains a "Show link" button opening a big
  projector view: the quiz name, "Open — students can start this quiz." or
  "Closed — students cannot start this quiz.", the full link in large wrapped
  text, its link code, and Copy link / Open link / Hide buttons. The heading
  takes the keyboard when it opens and Hide returns it to the Show link button.
- Phone fix found while testing: the sticky code panel on phones is shorter
  (30% of the screen height instead of 42%) and scrolled-to choices now stop
  below the sticky bars, so a choice can no longer be trapped underneath the
  code panel or the timer bar.

## Tests

Phase 1: typecheck passes with the new picture specs; the picture specs pass
(8 design-shots tests + 1 review-shots test) and produced the 84 before pictures.
Full baseline results are in the Baseline section above.

Phase 2: typecheck pass; unit tests 723 passed; review page tests 64 passed
(2 skipped, as baseline); production build and build check pass. Targeted browser
tests: practice checks and quizzes 38 passed; student results, teacher results,
home and questions 101 passed. A temporary spot-check spec (15 passed, 1 skipped,
then removed) verified the loading line is replaced on mount, brand and back links,
the favicon, dialog focus and description, disabled-button colours, code panel tab
stop only while overflowing, drawing choice columns at phone and desktop widths,
LEGO wrapping on phones, and the 44px drag handle. The drag edge auto-scroll is
code-reviewed with the drag tests passing; it has no dedicated browser test yet.

Phase 3: typecheck pass; unit tests 737 passed (14 new for the "opens in" wording);
review page tests pass. Targeted browser tests: student results, practice checks,
stars, server behaviour and the release flow 100 passed; the main student spec
54 passed with only the known 20-students test-machine timeout failing (desktop
and phone), as at baseline. Browser tests were updated only where copy or structure
intentionally changed (Sections row removed, Save again / Try the quiz again names,
progress caption, folded phone question numbers).

Phase 4: typecheck pass; unit tests 758 passed (21 new: sort/search helpers,
needs-practice detail, question search and dedupe, results handoff, and a test
proving sorting or searching never changes the CSV downloads); review page tests
64 passed. Targeted browser tests: home, quizzes, teacher results, questions,
owner, access, sign-in pages, email sign-in and teacher code 139 passed
(1 skipped); a coordinator rerun of teacher results, home, owner and quizzes
73 passed. Browser tests were updated only where behaviour intentionally changed
(approve confirmation, sign-out confirmation, sort/search controls, phone cards).

Phase 5: typecheck pass; unit tests 758 passed; review page tests 64 passed
(4 assertions added for the new behaviours: current-section marking, toggle state,
the sideways chip row, and the layout example's reason text and typing). Targeted
browser tests: hosting and release specs 14 passed, 2 failed — the 2 failures were
the release flow's owner-approve step, which Phase 4's new approve confirmation
had left behind; the release test now confirms the approval in the dialog, like
the owner test already did. That failure was confirmed to exist before Phase 5's
changes and is fixed by the test update, not by any behaviour change.

**Process change (2026-12-04):** Ethan stopped test and screenshot verification
partway through Phase 5's checks: "stop test anything just do building and test
the build stop taking screenshot also". From that point, every phase is verified
only by a passing production build (`npm run build`) plus a review of the code
diff. Results after Phase 5 are therefore build-verified only; this report claims
nothing beyond a passing build and the diff for those phases. The baseline numbers
and the 84 before pictures above remain as historical evidence; no after pictures
were taken.

Phase 5 build check after the process change: `npm run build` passes.

Phase 6: `npm run build` passes (129 modules; one pre-existing chunk-size warning
only). No test suites were run and no tests were written or edited, per the process
change. The new verdict wording and answer-box dedupe leave some existing browser
test assertions stale; they are listed under Unfinished and limits for when testing
resumes.

**Testing plan (2026-12-04, superseding the build-only window):** Ethan replaced
build-only verification with per-feature targeted testing: after building each
feature, test only that feature (targeted unit and browser tests plus
`npm run build`), fix until it works, and commit per feature or small group. No
full test suites and no screenshot runs. After all five features work, a realistic
usage simulation with parallel agents runs against the local emulators (one
brand-new trainer end to end, then 10 trainers at once with students joining,
answering and finishing), findings are fixed and retested, and what worked, broke
and was fixed is written here. Phase 6's interactivity was tested retroactively
under this plan, and its stale assertions were fixed.

Phase 6 retroactive tests: new unit tests for keyboard answering (8), the score
percent and best streak (4), the timer warnings (1) and the Wrong only filter
(2) — 36 unit tests passed across those files. New browser spec
`interactivity.spec.ts` (keyboard answering, keys typing in a text answer, timer
warnings at 2 and 1 minutes, the filling score meter, Wrong only including its
empty state): 10 passed (desktop and phone). The stale Phase 6 assertions were
reconciled to the intentional new wording and single answer box (verdict text in
student-practice, student-stars, screenshots and design-shots; the correct card's
radio name "4 Correct answer"; the right-answer box expectations in
student-results and review), and the affected specs pass: student-practice,
student-stars and student-results 76 passed; the review page tests 64 passed.
The two screenshot specs' assertions were updated in text only — screenshot runs
stay stopped, so they were not run.

Phase 7 (per feature, targeted tests + build; build passes after each group):
- Concept card: 4 new unit tests for `conceptStats` (pooling, weakest-first
  order, tie order, teacher-written as Other questions, empty cases) in
  `results.test.ts` (30 passed); browser test "the concept card shows the class
  score per concept, weakest first" passed on desktop and phone.
- Weak-first practice: 3 new unit tests for `orderWeakFirst`; browser spec
  `weak-practice.spec.ts` (weak questions first in the new try, honest subtext,
  no button when nothing is weak): 4 passed. On the phone the first version of
  this spec timed out clicking choices under the sticky bars; it now answers by
  keyboard number, and the sticky code panel fix below came from the same hunt.
- Mark for review + Finish check: unit tests for the mark helpers (5), the
  finish-check helpers (4) and the device store's marks (3: reload round-trip,
  frozen while finishing, damaged marks dropped); browser spec
  `mark-review.spec.ts` (mark, reload, finish-check jumps, unmark, all-answered
  wording): 4 passed. The finish dialog's buttons are now "Finish quiz" and
  "Keep answering"; the shared test helper and the student spec were updated to
  the new labels and to Finish being always visible.
- Show link: 2 new unit tests for `linkParts`; browser test "Show link opens
  the big projector view…" (full link, code, open and closed states, focus in
  and back, Home's quick list): 2 passed.
- Phone sticky fix: the student spec's navigation test failed on the phone
  because choices could sit trapped under the sticky code panel (found with a
  temporary probe spec, since removed). The code panel is now at most 30% of
  the screen height on phones and scrolled-to choices stop below the sticky
  bars; the test passes.
- Regression on the touched pages: student and home specs 59 passed with 3
  failures, all environment limits of the small test machine, each checked:
  the "20 students on one link" test timed out starting tries (the known
  baseline limit, desktop and phone), and an expired-try test's save took
  longer than its 15-second wait while running beside the 20-students test —
  rerun alone it passes (18s). Teacher results and quizzes specs: 53 passed,
  1 skipped.

## Usage simulation (2026-12-04)

After the five features passed their targeted tests, the site was exercised the
way a class would use it: parallel agents against the local emulators and the
emulator build, nicknames only, no production data. Wave 1: one brand-new
trainer signed up (account, email verification, teacher code), created three
links (practice, exam-style, 5-minute sprint — the form's shortest limit),
used Show link and Copy link; six students then used the links (practice
checking, marking and the finish check, abandoning, a 5-minute timeout,
keyboard-only answering, an oddly spaced nickname); the trainer returned and
checked Results, the Concepts card, search/sort and both CSV downloads against
what the students had actually done. Wave 2: 10 trainers created 33 links
(1.1–3.3s per link, no failures), and 15 students finished, abandoned or timed
out across them, including two answers-off links, a renamed link, a
closed-then-reopened link and a duplicated link. A reviewer then compared the
saved data with the ground truth: 33/33 quizzes, every try count and score
exact, the Concepts card's pooled numbers exact, CSVs byte-identical under
search and sort, and answers-off hiding enforced by the quiz server's reply
(the finish reply omits answers unless the link shows them), not just by the
page. One interruption: the test machine restarted mid-Wave-2 and the emulator
data was lost; Wave 2 was recreated and re-verified, and Wave 1's evidence
stands from its recorded runs.

What worked, in realistic use: sign-up to first link in about 5 seconds of
page time; practice Check verdicts and locking (including against keyboard
attempts); mark for review surviving navigation and reload; the finish check
listing unanswered and marked questions and jumping to them; weak-first
practice starting with weak-concept questions (verified by question type);
timer warnings firing at 2:00 and 1:00 remaining and the auto-finish at 5:00;
Show link's projector view with working copy; every trainer-visible number
matching the students' ground truth.

What broke, and was fixed on this branch (commit `076c957`, each fix covered
by targeted tests and re-checked in the simulation):
- A link with answers turned off still promised "You see the answers at the
  end." on its start page, while its review hid them. The start page now
  follows the link's setting ("At the end you see your score, not the
  answers.").
- On phones the results ranking was a closed fold with no visible way to open
  it, reading as an empty "Ranking" heading. It now has a chevron and starts
  open when the board has players.
- The timer said "2 minutes left" beside a 1:16 countdown. The warnings now
  read "Less than 2 minutes left" / "Less than 1 minute left".
- The keyboard hint did not say arrows move the caret inside a text answer;
  it now adds "In a text answer, press Tab first."
- Finish-check jump buttons read only "Question 5"; they now read "Go to
  question 5".
- Show link's "Link code" was unexplained (students cannot type a code
  anywhere); it is now labelled "(the last part of the link)".
- The Home "Average best score" showed 16% for a true 16.5% (floating-point
  rounding); it now rounds a true half up.
- Right after creating a first link, the list could still say "You have no
  quiz links yet" for about a second; while a refresh is in flight it now
  says "Loading your quiz links...". The "Loaded …" stamps show seconds, so a
  Refresh visibly moves the time.

Fix verification: unit tests for the timer wording and the average rounding
pass (23 tests); browser tests for the timer, mark/finish-check labels, the
phone ranking fold and the answers-off start page pass (14 + 74 passed; the
only failures were the known 20-students test-machine timeouts); the
simulation scenarios were rerun against the fixed build and each fixed
behaviour was observed working (answers-off wording and review, fold open
with the seeded star player visible, "Less than 2 minutes left" at 2:00,
"Go to question 2", the link-code note).

Observed but not changed in this round (pre-existing design, recorded for the
next round): no resume on a different device (a returning student starts
over without a warning); results are only reachable on the page that finished
the try; the score needed for a star is never stated; order questions take
many Tab stops to reach "Use this order"; the create form is long and the
time limit auto-suggests silently; Home cards do not show practice/exam mode;
"in progress" tries stay labelled in progress for about 5 minutes past their
time limit; an unanswered question looks the same as a wrong one in teacher
details and CSVs (the saved data holds right/wrong only — distinguishing them
needs server data, requested for round 2); sign-up's approval and teacher-code
paths could be explained earlier. Slowness in the simulation tracked the small
test machine's load, not the app: starts and finishes stayed around a second
except when several browser contexts launched at once.

## Screenshots

Before pictures: 84 PNG files — 28 pages at 360, 768 and 1280 px — made by
`tests/e2e/design-shots.spec.ts` (8 tests, all passing) and
`tests/e2e/design-review-shots.spec.ts`. Pages: student no-link, not available,
not open yet, privacy, start, quiz, block guide, finish dialog, practice check,
timer warning, timer low, results; teacher sign-in, create account, check email,
home, create link, quiz settings, link created, close dialog, question bank,
add question, student results, courses, teachers; review page top, question card,
results view. No after pictures were taken: screenshot capture was stopped on
2026-12-04 (see the process change under Tests), so the before set stands as the
only pictures from this round.

The picture files are not in this repository (they are large binary files); they are
delivered with the round's summary and kept with the project records. Claims in
this report about how a page looks refer to one of these pictures, a test run
from before the process change, or — for later phases — the code diff alone.

## Unfinished and limits

- Pushes: every commit in this round is local on `muse/design-round-1`. The
  remote branch could not be created because the GitHub App's write access
  returns 403 ("Resource not accessible by integration") for this repository;
  fixing that access is with the project owner. Nothing was pushed to
  `build/quiz-app` or `main`, and no pull request was requested.
- Weak-first practice is a weak-first order, not a server-picked set of weak
  questions: the new try draws normally (the quiz server rejects extra fields
  and its code is untouched by this round), then shows weak-concept questions
  first. A server-filtered draw would need a server change.
- Two exam concepts, Start and Signals-and-cloning, have no built-in question
  templates, so they never appear in student or teacher concept scores.
- The baseline "20 students on one link" browser test still times out on this
  1.5-CPU test machine (it failed the same way at baseline, in Phase 3, in
  Phase 7's regression and in the simulation-fix run). It is recorded as a
  test-machine limit; the simulation's parallel students showed no app
  breakage under load, but 20 simultaneous browser windows were not proven.
- The two screenshot specs' Phase 6 assertions were updated in text only and
  not run (screenshot runs stayed stopped), and no after pictures exist, so
  visual claims rest on the before pictures, the tests and the simulation.
- The drag edge auto-scroll (Phase 2) is code-reviewed with the drag tests
  passing at the time; it has no dedicated browser test.
- Verification followed Ethan's 2026-12-04 testing plan: per-feature targeted
  tests plus builds, then the usage simulation. No full test suite was run
  after the baseline, so interactions outside the targeted specs and the
  simulation are covered only by the baseline evidence and the diff review.
