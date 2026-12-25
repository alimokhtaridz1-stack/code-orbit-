# MyLogiBoard
## Independent production QA — Round 2
25 December 2026 | Production: https://mylogiboard.web.app | Fictional QA data only

**Release verdict: NEEDS IMPORTANT FIXES.** The live product is clearly usable in the tested desktop flows, and many Round 1 homework fixes are visible. Keep this as a controlled trainer pilot, not a broad rollout, until PDF copy safety and privacy/accessibility concerns are resolved and mobile/tablet evidence is available.

**Major wins:** The first-page PDF hierarchy and continuation pages, task insertion order, targeted clipboard pasting, undo after preview, reversible block removal, scoped searches, real shareable quiz links and detailed explanations work in ordinary use. All three test quizzes were submitted and 40/40 response records reconciled with trainer review (one platform-specific Mix key requires curriculum confirmation). The Python retry generated different visible expressions on three consecutive attempts.

**Most important remaining defect:** The actual Python PDF looks correct but its invisible searchable layer contains malformed/overwide text; one independent reader extracts invalid Python while another recovers the source. This is unacceptable for a worksheet that invites learners to copy code. There are also ambiguity/accessibility issues in code-option labels, noisy wording, weak disclosure of homework sharing and no verified narrow-screen coverage.

**Scope:** Owner-authorized production UI tests only. Three independent workstreams plus coordination (the requested 6.3 Ultra was unavailable; available 6.2 Astra Ultra reviewers used). Chrome cloud desktop, measured 1363×936 CSS pixels in trainer shell. Two designated test trainer accounts (Dot Author and Dot Reviewer), role-switched sequentially because cloud tabs shared sign-in; students completed attempts while signed out. No passwords, real student information, unrelated homework, source changes, backend access, configuration changes, permanent deletions or deployment. No load or security attack testing. Automated test totals stated by Codex not independently reproduced. All verdicts refer to observed scope, not a guarantee of security.

## Coverage at a glance
- Four saved homework records (three original fixtures plus a reviewer duplicate): 312 Mix, 221 Blox, 431 Python; a fourth-task edit and unsaved multilingual edge case.
- Eight genuinely downloaded PDF variants (21 pages total): five main visual/edge exports, saved peer and restored Mix copies pixel-compared, and long-title/resize stress export. Original files enclosed.
- 31 question bank previews (10 Blox, 11 Mix, 10 Python), covering varied concepts; 293 visible catalogue entries.
- Three live test quizzes (8 questions each); five fictional attempts, 40 total marked or blank responses. No real students.
- Desktop only. Independent browser profiles, six requested viewport dimensions, physical touch, automatic 30-day expiry, production security rules and full CI not certified. See checklist rather than inferring PASS.
- The prior archived local/emulator report and the owner-provided previous production baseline are different scopes. The archived local report scored design 7 and usability 6 with HOLD; the supplied prior production report scored design 6.5 and ease 7 with READY WITH MINOR FIXES. Scores below compare to the supplied production baseline, not the emulator.

## 25-phase checklist
| Phase | Status | Evidence and limitations |
|---|---|---|
|01 Authentication|PARTIAL|Two role sign-ins, refresh, sign-out, invalid credentials, password usability and shared-tab behavior; isolated profiles and mobile unavailable.|
|02 Trainer dashboard|PARTIAL|Home, Quiz links, Questions, Homework, direct route and history, keyboard focus; no full responsive menu test.|
|03 Homework library|PASS (desktop)|Scoped course and lesson, all supplied search variations, empty guidance, thumbnails, save feedback and own actions observed. Global search recommendation only.|
|04 Main Mix homework|PASS|Created three tasks and two images plus note, code/link, challenge and expected result; saved and downloaded.|
|05 Block insertion|PASS|Task 4 before closing blocks, Insert below different block types, move, remove/undo.|
|06 Image editor|PARTIAL|PNG upload/clipboard target, JPEG replacement, arrow/rectangle/highlight, undo/redo across preview; dragging dimensions, all formats, touch and print-size effect not fully proven.|
|07 PDF inspection|FAIL|Actual pages visually good, searchable, actual link; hidden code layer fails portability, no tags/vector text.|
|08 Filters/save/refresh|PASS|All required case/spacing/padding searches and retained course/lesson/search; brief contradictory empty state during reload.|
|09 Two-trainer duplication|PASS (sequential)|Sequential authenticated roles; no claim of simultaneous independent browser isolation.|
|10 Recycle bin|PASS (normal UI)|Both owners recycled/restored separate test items; original PDF pixel-identical after restoration; expiry cannot be verified.|
|11 Blox homework|PASS (core)|Three-task Catch the Apple with original picture + actual PDF; 2 pages, sparse second page.|
|12 Python homework|FAIL (copy)|Three tasks, two code blocks, PDF readable; reader-dependent copy makes code unsafe.|
|13 Responsive design|BLOCKED|Cloud browser did not expose documented resize/emulation; actual 1363×936 only. No mobile clipping claim.|
|14 Edge cases|PARTIAL|Clipboard/empty block, multi-block edits, unsaved Cancel, French, Arabic, mixed, symbols, emoji and PDF; not all title/URL/large image/save race boundaries exhausted.|
|15 Question bank|PASS (sample)|31 previews, correct arithmetic/logical keys sampled, regenerated values, filters; some wording caveats and platform-specific syntax not externally verified.|
|16 Create quizzes|PASS|8 selected per course, actual links, practice/exam, reveal, timer, retries, shuffle. Course-switch resets manual selection with stale title.|
|17 Student quizzes|PARTIAL|All three completed, correct/wrong/blank, numeric, multiple choice and ordering, feedback and history, resume, timers; not all change/back/validation/device variants.|
|18 Python regression|PARTIAL|Three consecutive attempts with visibly distinct expressions, preserved prior history, clean answers. Exact internal P2H type not exposed.|
|19 Trainer results|PASS|All 40 expanded question rows and 5 scores match, actual Python CSV checked; transient stale loading list.|
|20 Trainer isolation|PASS (normal UI)|Reviewer zero private quiz links/results, intentionally shared homework. Not backend security proof.|
|21 Link management|PARTIAL|Created/copy/open, all closed; Python reopened, 3 attempts retained, reclosed; all public links reject new starts. Timed expiry and link duplication/edit not all tested.|
|22 Performance/a11y|PARTIAL|Measured warm navigation, keyboard, focus, text contrast sample, ordering arrows and accessible block transcripts; no screen-reader/touch/benchmark.|
|23 Design review|PASS|Six personas and ranked improvements below.|
|24 Cleanup|PASS|All four homework records recycled; all three links closed, five test attempts retained; both trainers signed out; no permanent deletion.|
|25 Report|PASS|Markdown, PDF and actual exports plus evidence bundle.|


## Regression ledger
Round 1 IDs refer to the independently retrieved emulator audit; 15 numbered claims are from the owner's production specification. Desktop-only confirmation applies where appropriate. Status means tested result, not a general assurance.

|Original ID / defect|R2 classification|Observed evidence / remaining work|
|---|---|---|
|H01 hosting deployment target|PARTIALLY FIXED|Homework opens in production; cannot verify CI deployment targeting from UI.|
|H02 Storage deployment rules|UNABLE TO VERIFY|Image upload works; not proof of authorization or deployment configuration; no rules inspected.|
|H03 raster/image-only PDF|PARTIALLY FIXED|Searchable invisible text; one full-page JPEG per page; hidden code extraction broken (HW-PDF-01/02).|
|M01 pasted into empty picture creates extra slot|FIXED|Empty captioned slot filled without a third slot.|
|M02 Lesson 2 search misses Lesson 02|FIXED|All case/padding/trim searches hit correct record.|
|M03 long heading compressed|NOT FIXED|Actual 84-character title and long task heading squeezed into one line. See H08.|
|M04 narrow PDF preview, no zoom|PARTIALLY FIXED|Fit page and Zoom in work desktop; 1024px truncation unverified.|
|M05 resize changes resolution not layout footprint|PARTIALLY FIXED|960→480px reduced displayed PDF width ~629→575px; not proportional/clear placement control.|
|M06 annotation undo lost after preview|FIXED|Undo/redo after Preview → Back works.|
|M07 block removal without undo|FIXED|Removed populated block restored exact text via Undo removal.|
|M08 unclear validation|NOT FIXED|Invalid URL returns multi-cause generic error, no specific field; other boundaries not exhausted.|
|M09 saving shares homework without clear disclosure|NOT FIXED|Save homework action still lacks audience disclosure.|
|M10 concurrent overwrite|UNABLE TO VERIFY|Independent simultaneous profiles unavailable; no concurrency evidence.|
|M11 peer stale view|UNABLE TO VERIFY|Sequential role switching cannot settle simultaneous live refresh.|
|Q01 lazy thumbnails at narrow size|UNABLE TO VERIFY|Desktop rendered; actual mobile scroll insufficiently tested.|
|L01 lesson default|UNABLE TO VERIFY|Selected Lesson 02 carried through; All lessons default not settled.|
|L02 catalogue metadata fetch|UNABLE TO VERIFY|Normal warm timings measured only; no backend/source/large test.|

|Codex claimed fix|Classification|Production evidence|
|---|---|---|
|01 Full header only page 1|FIXED|Actual 5 exports and all 12 pages inspected.|
|02 Compact continuation|FIXED|Continuation has slim header/divider and numbered footer.|
|03 Picture sizing/pagination|PARTIALLY FIXED|Diagrams legible and same-page captions in samples; sparse Blox p2, controlled resized footprint not proved.|
|04 New task before closing|FIXED|Task 4 after link and before Extra challenge/Expected result.|
|05 Insert below|FIXED|Multiple types inserted, moved and undo-tested.|
|06 Copy of title prefix|FIXED|Exact prefill Copy of DOT R2 – Space Adventure.|
|07 Duplicate heading/explanation|FIXED|Duplicate homework heading and explicit separate-assignment disclosure.|
|08 Save confirmation|FIXED|Homework saved; brief contradictory empty result.|
|09 Filter retention|FIXED|Course/lesson/search after save + refresh.|
|10 Different note, hint, link and result styles|FIXED|Visible and rendered on actual PDF.|
|11 Underlined links|FIXED|Visual underline and correct PDF URL annotation.|
|12 Darker logo|FIXED (visual)|Dark/readable on actual export; no old same-fixture side-by-side.|
|13 Improved preview|PARTIALLY FIXED|Desktop page controls; mobile not proven.|
|14 Empty search guidance|FIXED|Nonexistent result shows helpful text.|
|15 Python retry visible variation|PARTIALLY FIXED|Three visible order-of-operations variants (23,23,27, different expressions); exact P2H identifier not exposed.|


## Public site review (direct observation)
- Homepage opens, brand/logo renders, instructor and student routes are visible. The instructor CTA and Google-labelled card are redundant; the latter goes to a method chooser rather than directly to Google. Rename to Trainer sign-in and use one primary CTA.
- Student guidance is clear: open the trainer-provided link, choose a fictional nickname, begin. No account/password needed. Consider a short 'Lost your link? Ask your trainer' helper rather than a homepage title that implies a link-entry control exists.
- Privacy page is accessible from landing, includes table of contents and clear nickname warnings, optional class/student ID, ranking visibility, retained attempts and deletion guidance. These statements are not proof of implementation. It also contains a long, dense device-storage paragraph and does not explicitly explain homework author labels, uploaded images, shared trainer access, and trash retention. Avoid real student images or names in homework; add precise privacy explanation and a child-friendly privacy summary.
- Branding can be confused with official Logiscool tools. MyLogiBoard should clearly identify its operator and relationship to Logiscool (do not falsely claim endorsement). Verify any authorized logo use with the rights holder before broader distribution. The public Logiscool website confirms Blox, Mix and text coding as distinct educational stages; use age-appropriate vocabulary, not generic Scratch/Python assumptions.

### R2-PUB-01 — Homepage sign-in label misstates action (P3)
Repro: signed-out homepage → click 'Sign in with Google'. Expected: starts Google sign-in or clearly labels a choice of sign-in methods. Actual: directs to the trainer sign-in page. Impact: minor unexpected step, duplicate call to action. Acceptance: use a single 'Trainer sign-in' CTA and show both email and Google on the method page; preserve access to each.

### R2-PUB-02 — Homework privacy and operator identity not described (P1 recommendation, not proven data exposure)
Repro: homepage → Privacy, read Teachers, What is saved, Who can see it, How long it is kept. Actual: these explain quizzes and added questions but not homework documents, author labels and uploaded pictures, their sharing, trash retention, or operator identity beyond a contact address. Expected: explain all current functionality and operator relationship; establish owner-authorized data use policy. Suggested fix: spell out shared homework access (approved trainers), image handling, retention and restoration, optional student ID risks and authoritative operator/contact. Acceptance: public policy and corresponding UI show the actual verified behavior; no misleading endorsement; don't claim security controls without testing them.

### R2-PUB-03 — Child-facing information is too dense (P2 usability recommendation)
Repro: Privacy → On this device. Expected: a short plain-language reminder to clear a shared device, then details. Actual: the key warning about 'Not you? Change' is below a long paragraph describing retained data. Impact: children may not understand what persists on shared computers. Acceptance: surface nickname, optional ID and shared-device clearing in a concise callout where users enter them, preserve complete details in policy.

![Evidence P01: signed-out homepage, desktop cloud Chrome](r2-landing.jpg)
![Evidence P02: public privacy page, table of contents and child-facing disclosure](r2-privacy.jpg)


## Auth and question-bank audit
## Findings with reproduction and acceptance criteria
|ID|Priority|Reproduce / actual|Expected / recommendation|Acceptance check|
|---|---|---|---|---|
|R2-A01|P3|On signed-out /teacher submit empty fields, then enter a valid-format email and a nonempty password. Both old inline errors remain while corrected fields are filled, until submit. “Enter your password” still accompanies a populated password box.|After editing a previously invalid field, validate on blur or input; do not claim a populated field is empty. Keep generic rejection on a genuinely wrong password.|Repeat both corrections and tab out. Obsolete messages disappear; malformed addresses and required empty inputs still receive focused, understandable errors.|
|R2-A02|P3 copy|Open /teacher. It shows “Teacher sign-in”, “Welcome, teacher”, and “Create quizzes and check your class results.” Homework is absent from the one-line summary. Home’s first action is the non-specific “Create link”.|Use one role term throughout (e.g. Trainer); remove the repetitive greeting; “Create quizzes, share homework and review results”; label button “Create quiz link”.|A trainer can identify all three primary jobs and the link type from the login screen/landing page; accessible names and nav match.|
|BANK-01|P3 teaching precision|Questions → 312 Mix Advanced → Sorting and swap → “Is this swap correct”. Preview explains lost value accurately, then says “A temp variable is needed.” “A swap without temp” also gives a broken two-assignment approach, not a working alternative.|Scope the explanation to this implementation: “This version overwrites the first value. Store it before overwriting it, for example in a temporary variable.” Do not imply unsupported Mix syntax; invite a trainer to confirm any alternate idiom.|Learner can explain why the given code loses data without concluding all swap algorithms need an explicitly named temporary. Keep displayed answer and two-assignment example.|
|BANK-02|P3 discoverability|Home → Questions → catalogue. A typical row repeats its heading verbatim in the subtitle, e.g. “Which script runs at the start” followed by “Changing values · Which script runs at the start”.|Retain the title once; label “Generated example”, difficulty, course and action without repeating the title in visible copy. Keep individually labeled Preview/Duplicate controls.|On narrow width a trainer can scan two different questions without repeated titles, and assistive names stay distinguishable.|
|BANK-03|P3 content / recommendation|Course 312 → “What linear search is for” asks “Which programming theorem do we use?” and the sum question similarly uses “sum programming theorem”. A learner unfamiliar with course jargon may not understand the task despite knowing the concept.|If official materials require “theorem”, pair it with plain language: “Which method would you use to look for 7, one item at a time?” Discuss terminology with the course owner rather than marking the underlying answer wrong.|A learner can understand the activity in everyday language; official course terms are preserved where intentionally taught.|

## Thirty-one production previews
Per-title entries were opened using the normal Preview button. Independently checked arithmetic and control flow against the shown instance where applicable. Platform-only syntax/properties under Mix are *trainer verification*, not failures judged against Python/Scratch. Keys can change on regeneration. Codes and labels reflect an example, not a permanent answer sheet. No bank entries were edited, duplicated or deleted.

|Course|Visible bank title|Key in observed instance|QA note|
|---|---|---|---|
|212 Blox|Which script runs at the start|x=120, y=−20|Start (100,−50), add (20,30); space-only script excluded. New values produced (−20,10) with changed starting data and matching explanation.|
|212 Blox|Clones going up|x=−70, y=40|Starts y=−20, adds 30 after each clone; third is 40.|
|212 Blox|Square with gaps|Pen down; move 60; pen up; move 20; turn right 90°|Completes four matching sides, starts facing up. Preview acknowledges any equivalent drawing in same position; alternate-order grading not tested here. Text alternative describes target coordinates.|
|212 Blox|Nested loops: add the inner count|63|15 + 3×4×4 = 63.|
|212 Blox|Signal first, then wait|27 seconds|Signal first at t=0; turn 4 at 3×9, not 4×9.|
|212 Blox|Count down by 1|4 clones|Counts 6, 5, 4, 3; stop below 3.|
|212 Blox|Signal to the clones: add up|24|Five clones plus original; 6×4.|
|212 Blox|Lists: add only one number|Only 3 may be added; at most ten items|Does not confuse possibility with certainty; no additions guaranteed.|
|212 Blox|Find a letter|h|Explicit one-based indexing, fourth letter of “light”.|
|212 Blox|Set a value again|8|Distinguishes reassignment from addition: reset to 3, add 5.|
|312 Mix|Range loop block as code|when started: → for i in range(1, 9): → pass|Visible key and explanation preserve structure. Treat “when started:” as platform syntax; not standalone Python.|
|312 Mix|Compare two variables|a == b|Correct distinction between checking and assigning.|
|312 Mix|The first item of a list|1|Explains zero index; first value shown was 1.|
|312 Mix|A function that returns a number|18|4×3+6.|
|312 Mix|The sum of a list|33|1+5+12+15.|
|312 Mix|The minimum of a list|−5|Explains negative values are below zero.|
|312 Mix|What linear search is for|Linear search|Correct among offered choices; see vocabulary note.|
|312 Mix|Is this swap correct|No, one value is lost|Correct for two ordered assignments shown; qualify the explanation.|
|312 Mix|Make an actor ignore physics|isStatic|Internally consistent with explanation; official platform semantics not independently established.|
|312 Mix|The difference between = and ==|Checks whether x is equal to 5|Does not alter x.|
|312 Mix|A swap without temp|[8, 9, 8, 13]|First index overwritten with 8; second write reads 8, not old 12.|
|431 Python|print, input and .py files|print()|Correct function to display console output.|
|431 Python|Making a variable|points = 17|Integer, not a numeric string.|
|431 Python|Comparison operators|!= and >=|Contrasts valid comparisons with => and +=.|
|431 Python|Writing a while line|while x > y:|Colon and keyword correct.|
|431 Python|The numbers of range(n)|0, 1, 2|range(3) excludes 3.|
|431 Python|An empty list|list1 = []|Correct list literal.|
|431 Python|Adding up a list|13|2+7+4.|
|431 Python|How far the turtle turns|30°|360/12. Assumes regular polygon; see additional wording note below.|
|431 Python|Order of operations|55|(5+6)×5. Bank displays a title, not P2H; does not prove the previously reported retry fix.|
|431 Python|An if inside an if|20|14 is greater than 10 and even; increment by 6.|

**Additional wording / P2 conceptual ambiguity:** Python “How far the turtle turns” says “The turtle draws a shape with 12 equal sides. How many degrees must it turn at each corner?” Equal sides alone do not imply equal turning angles. The displayed 30° is valid for a *regular* 12-sided polygon. Change prompt to “The turtle draws a regular 12-sided polygon, turning by the same amount at every corner. How many degrees does it turn each time?” Confirm generated N and 360/N remain synchronized for every allowed N. This is a question-writing defect, not proof a submitted answer is misgraded.

## Classroom and visual assessment
- **First-time trainer:** Consistent left navigation, text labels alongside icons, and direct keyboard access help. “Questions” versus “Quiz links” is useful. Home’s label “Create link” omits the noun; Homework is absent from quick actions.
- **Busy trainer:** Per-concept filters and regenerate-in-place make finding a suitable question faster than opening separate pages. The unfiltered catalogue can be noisy; 212 and 221 share labelled questions. Search and section filter intersected correctly (one match, zero, clear to 293).
- **Young learner:** Blox previews use visual program blocks plus equivalent accessible text and actual coordinate diagrams. The clone and signal traces explicitly explain when the event happens. Some explanations narrate every iteration; show the key rule first, then an optional trace.
- **Teen learner:** Python answer keys provided reasoned outputs rather than answer letters. Link explanations to exact lines and preserve punctuation/indentation. Avoid generic “theorem” without the learner-facing action and state geometric assumptions.
- **Accessible details observed:** Skip-to-content link, role-labelled form, required error text beyond colour, conspicuous purple focus ring, keyboard activation, focus on route heading, and current page announced via aria-current. All desktop main-sidebar targets measured 48px high. No physical phone/screen reader/contrast-meter audit in this workstream.
- **Performance (warm, hosted browser; includes interaction overhead):** Two Home navigations to “Loaded…”: 2.44 s and 3.81 s. Two catalogue-ready navigations: 0.86 s and 1.12 s. The UI visibly reports loading and disables refresh. Timing sample is descriptive, not a load/performance benchmark.
- **Scores limited to inspected flows:** Desktop trainer shell design 7.5/10; desktop navigation 8/10; question bank 8/10; sampled keyboard/form accessibility 7.5/10. Scores do not extend to unobserved physical mobile behaviour or persisted grading.


## Reviewer, session isolation, accessibility and print corroboration
- Both independent fictional identities were used sequentially in the same hosted Chrome profile. The Author and Reviewer names were correct after sign-in and refresh. A new browser window inherited Author, so the windows were not treated as isolated profiles. After Author signed out, a direct /teacher#homework request showed Teacher sign-in before any student attempt. The separate signed-out student workflow is covered in the grading appendix, not inferred from the trainer UI.
- After the three Author test quizzes received student submissions, Dot Reviewer had no quiz links on Home, “Your quiz links (0)” under Quiz links, and “You have no quiz links yet.” under the loaded Student results page. No other records were opened. This is a **pass for ordinary UI visibility with the tested identities**, not a server authorization proof. The results page says nicknames are not verified and results are deleted after 30 days; timed expiry was not observed.
- At 1363 × 936 CSS px, the desktop login Sign in button measured 378 × 50 with 16px semibold white text on RGB(37,99,235), calculated contrast 5.17:1. Show password was 44 × 46; Forgot password was 146 × 44. Email → Forgot password? → Password → Show password → Sign in had visible 3px focus outlines. Inline Student?/Privacy notice links were 20px high; this fact alone does not establish WCAG failure. No physical-device audit or assistive-technology certification is implied.
- Official public comparison: https://www.logiscool.com/ae/ visibly uses the Logiscool wordmark and links to “MyLogiscool”; its learning sequence explicitly distinguishes Blox, Mix and text coding. No private MyLogiscool account was opened. A parent receiving the exported Blox or Python PDF sees the “logiscool” logo and “HOMEWORK”, but not the independent service name. Recommend verified operator attribution such as “Prepared with MyLogiBoard” without printing personal trainer names. The app's student-facing branding must not imply an official relationship not confirmed by the operator.
- Independently checked Mix 4-task/Blox/Python PDF metadata and extracted text: no Dot Author/Reviewer, metadata author empty. Mix page 3’s clickable link targets exactly https://www.logiscool.com/. On a grayscale rendering the section names, challenge star and link underline still communicate meaning. Page 2 of the Blox sample contains only three short callouts; offer more deliberate packing of short worksheets, not automatic shrinking of already-small type.
- The Python PDF's pages each contain a full-page raster and invisible Helvetica text, not sharp vector text. Poppler layout extraction recovers the complete sample; default PyMuPDF extraction truncates the first input line and splits a loop colon. Further inspection of the actual PDF showed escaped literal renderer fragments `g.fillText(s,x,top,w);` inside invisible text operands where parentheses belong. The alternate /ActualText string lets some readers compensate. The page-1 affected hidden text extends more than 100 points outside the 595-point page. Do not present reliable code copy or precise selection as proven. Preserve printed layout, emit correctly encoded real text and test exact Unicode/indentation and selection geometry in at least two readers.


**R2-A03 — P2, authenticated pages retain sign-in document title.** Sign in, open Quiz links and then Questions; compare each visible H1 with the browser tab title. Production showed “Quiz links” and “Questions” respectively, but the tab remained “Teacher sign-in - MyLogiBoard” on both. The mismatch makes multiple tabs, history and screen-reader context harder to distinguish. Derive document.title from the active route and authentication state, preserve heading focus, and assert correct titles on route changes, refresh and sign-out. Evidence: two live browser title readings with matching on-page headings. Also observed: Reviewer signed out to the sign-in form, then Author reauthenticated for final cleanup and results review.


## Homework PDF and authoring audit
## Actual files and inspections
- **Mix-3-tasks.pdf**: 3 A4 pages, two diagrams, author visible only in library. Full page-one logo/header and slim continuation rule; sequential footer, underline plus real https://www.logiscool.com/ annotation.
- **Mix-4-tasks-draft.pdf**: 3 A4 pages; link, pause task, extra challenge, expected result on page 3. Downloaded while draft; 4-task changes subsequently saved. The earlier and later inputs are near-identical except added task. Round 1 assets are different, so do not infer a one-page saving against Round 1.
- **Blox-Catch-the-Apple.pdf**: 2 A4 pages. A younger student gets three short labeled tasks and a clear apple/basket diagram on page 1. Hint, challenge and expected result occupy only the top third of page 2; not blank but an inefficient extra print page. Captions legible, small and italic.
- **Python-Number-Guessing.pdf**: 2 A4 pages. Visible code in a distinct monospace panel, including indentation and blank line. Copy reliability is reader-dependent; see HW-PDF-01. No page splits mid-code in these samples. Longer examples still need stress/reflow checks.
- **Multilingual-Draft.pdf**: 2 A4 pages from an unsaved edit; no new database record. French, Arabic, mixed English/Arabic, comparisons and two emoji display. MuPDF inserts breaks/duplicate letters into some Latin words; Poppler supplies Arabic in visual order with bidirectional control marks. Logical Unicode copy is not portable.
- All pages were rendered and inspected using MuPDF. Documents contain full-page 1240×1754 JPEGs, about 150 dpi, plus invisible text (render mode 3). None have a tagged structure or a metadata author. These are searchable, **not visible vector text**. In both Mix files, searches for 'spaceship' and 'Moving planets' succeed. Native URL annotations were inspected; the external website was not opened as part of this test.

## Confirmed interactions
- Correct initial state, empty course, course/lesson switch, scoped search, clear search and empty guidance. 'Lesson 2', 'Lesson 02', 'lesson 02', 'LESSON 2', partial title, full title and whitespace-padded 'DOT R2' all found the new record; nonexistent search did not. Immediate desktop refresh kept DOT R2/L02/312. Distinct duplicate course numbers still have course names.
- Mix editor: three tasks plus introduction, diagrams, hint, note, pseudocode **labeled as such**, URL, challenge and result. Added fourth task normally before both closing blocks. Inserted after named blocks: text, picture, code, link, hint and note. Populated Text removal produced Undo removal; restored exact text, then removed deliberately. Additional Expected result permitted; removed the redundant block before saving. Creating the zero-content placeholder alone did not imply data loss.
- First PNG upload; an empty second picture block accepted clipboard PNG and filled the right slot (2 slots, 2 images). Replaced second picture with JPEG. Arrow, rectangle and highlight marks applied through pointer drag. Moving picture down/up kept the modified image and history; undo from editor after opening/leaving preview succeeded and enabled redo, redo succeeded. Computed history availability plus the visible marks in actual downloaded PDF were inspected. No pen, circle, thickness picker or general color selector visible in that editor; mark unavailable controls N/A.
- Save disabled inputs during processing, returned 'Homework saved.', showed 'By Dot Author' and exactly one Mix card under retained filters. Brief transient 'No matching homework' while Working was immediately replaced by the saved card. Actual edit mode labels the save button 'Save changes'. Clinical limitation: the button does not say who can see new work.
- Preview has 'Zoom in' and 'Fit page'. Export is a generated snapshot. Desktop preview images 1 through 3 match actual PDFs. Mobile clipping not proven by desktop results.
- Python fixture save, preview from card, reopening for edit, then Cancel triggered a native confirmation; discarding multilingual draft left stored Python record intact.
- Blox and Python fixtures went to the author's recycle bin (not permanent deletion). Python bin displayed a date, 'Deleted homework stays here for 30 days.' and Restore. No evidence of actual expiry and no date manipulation.

## Developer issues and acceptance tests
**HW-PDF-01 · P1 · Python from a downloaded document cannot be copied reliably across readers.**
1. Open the supplied Python PDF (actual production export); the first code block visibly contains a complete input prompt, parentheses and quotes.
2. Extract or select code in a MuPDF-based reader. First input line stops after 'Enter a ', losing characters required for valid Python. Full-line search returns no hit; a loop header in the second example is split from its colon. Compare exact same bytes via Poppler: the whole line is present.
3. Expected: student can copy a selected block accurately, including indent, quotes, comparison signs, blank lines and Unicode. Actual: copy-compatible in one engine but broken in another. The first page briefly displays the intended answer even when copied syntax is invalid.
4. Suggested fix: genuine Unicode text/embedded fonts with positions measured from the same text runs used for drawing, tagged logical structure, and an accessible text/code alternative. Acceptance: compare both independent readers against canonical sample code, parse both copied examples, test French/Arabic/emoji and full-line searches; preserve original student layout/links. **Python-copy-evidence.png** shows actual export crop + actual extraction.
**HW-PDF-02 · P2 · Zoomed/printed pages are still raster, not accessible vector text.** Inspect every page: one full-page ~150 dpi JPEG plus invisible text; no tags. Scalable/accessible output is still missing despite greatly improved labels, search, first-page hierarchy and links. Acceptance: selectable visible vectors, tagged reading order including code and figures; multi-size visual inspection of actual files, not only browser preview.
**HW-LIB-01 · P2 · A new author's save action conceals cross-trainer sharing.** In the default editor, look at the primary action. It says 'Save homework' and the nearby helper discusses pictures only. Suggested copy: 'Save to shared trainer library', or a short nearby disclosure; no need to invent private drafts. Acceptance: before first save a trainer can accurately tell who may view, download and duplicate it.
**HW-LIB-02 · P3 · Success temporarily sits alongside contradictory empty-state copy.** After saving while filtering for DOT R2, 'Homework saved.', 'Working…' and 'No matching homework' appeared together, followed quickly by the correct card. Suppress empty state during reload; present a skeleton/loading row, then immediately highlight saved card.
**HW-PRINT-01 · P3 · Offer optional space-efficient print layout.** Blox sample has three compact practice tasks yet page 2 uses only the first third, mostly to finish closing blocks. Not a broken page or universal pagination defect. Provide adjustable picture placement or compact print scale with A4 margins and caption grouping; retain standard attractive design.



## Grading ledger — observed student results
Three configured quiz links used eight selected questions each; Blox 212 practice, unlimited retries; Mix 312 exam, unlimited retries; Python 431 exam, max three attempts. All ten-minute limits, shuffle and answer reveal enabled, ranking off. Student names below are fictional. Score rounding to nearest whole percent was consistent. Tested in signed-out tabs of a shared browser (not independent private profiles).

|Quiz / student / attempt|Expected after checking key|Student total|
|---|---|---|
|Blox / DotStudent01 / 1 / 1|6/8 (one wrong, one blank)|6/8, 75%; Saved; time 1:59|
|Mix / DotStudent02 / 1|5/8 according to course key; random command semantics requires trainer confirmation|5/8, 63%; Saved; time 0:57|
|Python / DotStudent03 / 1|6/8 (one wrong, one blank)|6/8, 75%; Saved; 1:03|
|Python / DotStudent03 / 2|7/8 (wrong ordering)|7/8, 88%; Saved; 0:38|
|Python / DotStudent03 / 3|8/8|8/8, 100%; Saved; 0:32|

|Question (attempt order)|Submitted → correct|Expected / student / trainer mark|
|---|---|---|
|B1 reassignment|2 → 2|1 / 1 / 1|
|B2 x increment|(-50,-30) → (-30,-50)|0 / 0 / 0|
|B3 no key pressed|(-30,70) → (-30,70)|1 / 1 / 1|
|B4 second clone|(-50,-30) → (-50,-30)|1 / 1 / 1|
|B5 square order|pen down; move 30; right 90 → same|1 / 1 / 1|
|B6 repeat-until count|4 → 4|1 / 1 / 1|
|B7 list item 2|19 → 19|1 / 1 / 1|
|B8 list from loop|blank → 1,3,5,7|0 / 0 / 0|
|M1 range block|#2, colon + 4/8-space indentation + pass → same|1 / 1 / 1|
|M2 range(6,11)|5 → 5|1 / 1 / 1|
|M3 random block|randomRange(1,10) → randrange(1,10)|Trainer confirmation of platform syntax; recorded 0 / 0|
|M4 if/else|#2 else indented inside if → #4 else aligned with if|0 / 0 / 0|
|M5 list[0]|18 → 18|1 / 1 / 1|
|M6 function return|return → return|1 / 1 / 1|
|M7 5×3+9|24 → 24|1 / 1 / 1|
|M8 count even list|blank → 1|0 / 0 / 0|
|P1.1 file type|game.py → game.py|1 / 1 / 1|
|P1.2 print(3+5×4)|23 → 23|1 / 1 / 1|
|P1.3 input type|int → str|0 / 0 / 0|
|P1.4 comparisons|>= and != → same|1 / 1 / 1|
|P1.5 if count=18 <8|blank → lose|0 / 0 / 0|
|P1.6 while loop|5 6 7 8 → same|1 / 1 / 1|
|P1.7 reorder factorial|result=1; for i range(1,7); result*=i; print(result) → same|1 / 1 / 1|
|P1.8 length|3 → 3|1 / 1 / 1|
|P2.1 input|input() → same|1 / 1 / 1|
|P2.2 float input|float → float|1 / 1 / 1|
|P2.3 5×5−2|23 → 23|1 / 1 / 1|
|P2.4 speed=16 >=11|hot → hot|1 / 1 / 1|
|P2.5 comparisons|<= and == → same|1 / 1 / 1|
|P2.6 while loop|0 1 2 3 4 5 → same|1 / 1 / 1|
|P2.7 wrong ordering|for i; total+=i; print(total); total=0 → total=0 first|0 / 0 / 0|
|P2.8 list length|5 → 5|1 / 1 / 1|
|P3.1 output|print() → same|1 / 1 / 1|
|P3.2 2+5**2|27 → 27|1 / 1 / 1|
|P3.3 input type|str → str|1 / 1 / 1|
|P3.4 comparisons|!= and >= → same|1 / 1 / 1|
|P3.5 speed=6 >14|cold → cold|1 / 1 / 1|
|P3.6 while loop|2 3 4 5 6 → same|1 / 1 / 1|
|P3.7 order factorial|result=1; for i range(1,9); result*=i; print(result) → same|1 / 1 / 1|
|P3.8 list length|6 → 6|1 / 1 / 1|

All independently computable student-side answers matched; the one Mix platform-command answer is separately scoped as unconfirmed rather than calling the product wrong. Explanations for wrong/blank included correct rule, code order and why. Blox practice provided per-question feedback, locked checked choices, a 5-answer streak and explicit star condition (no star because one unchecked). Exam results rounded percentage, saved separately, showed weak concept breakdown and history. Python 3 attempts retained distinct visible expressions and 1+1+3 = 5 earned stars; the third disabled starting again. Q6 refresh restored 5 answers and time, but resumed at Q1. 
- Q3 Mix asks for a platform-specific command. The key was randrange(1,10); this may be correct in Scoolcode. Have a Logiscool trainer validate the inclusive/exclusive boundary and nomenclature; do not judge by generic JavaScript/Python. 
- **R2-QUIZ-01 P2**: Create quiz → select eight bank entries → switch course. Current manual selection resets to new course defaults (observed 114 choices), title can remain from previous course. Expected prompt/reset title and warn before discarding manual selections. Acceptance: no silent mismatched quiz title/selection; create and open correct-course quiz after explicit choice. Evidence: observed trainer quiz creation. 
- **R2-QUIZ-02 P2**: Mix question 1 or 4 code-conversion options on an exam quiz. Visible indents differ but accessible radio names collapse whitespace: two or three are announced identically (e.g. "if points > 14: say('Win') else: say('Try again')"). Expected unique spoken options including line numbers and indent levels, as already used in source examples. Actual accessibility tree is not enough to distinguish correct and wrong options. Acceptance: keyboard-only and screen reader can tell each option apart without sight; visually unchanged code. Evidence: student DOM snapshots, actual radio labels and code text. This can cause inequitable grading for screen-reader learners.
- **R2-QUIZ-03 P2**: Complete third allowed Python try → select Start. Results navigation becomes disabled even though local history exists and no tries remain. Expected re-open completed attempt / local history on same device, without permitting new submissions. Actual learner can no longer revisit via button. Keep nickname privacy and attempt limit; no new persistent account requirement.
- **R2-QUIZ-04 P3**: Refresh active Python attempt, resume from Start: correctly restores answers and timer, but moves from Q6 to Q1. Expected last active position; preserve existing timer and submission state.
- **R2-QUIZ-05 P3**: Practice mode final progress counts blank in Wrong only. The summary includes correct counts, and confirmation highlights unanswered, but consider separate Unanswered category to help a child see skipped vs misunderstood concepts. No grading bug.

![Evidence Q01 — actual creation screen; eight questions selected](r2-quiz-blox.jpg)
![Evidence Q02 — Blox final result 6/8, 75%; concept breakdown](r2-blox-result.jpg)
![Evidence Q03 — Mix final result 5/8, 63%; concept breakdown](r2-mix-result.jpg)


## Trainer results reconciliation
**PASS for all 40 response comparisons in the five finished fictional attempts.** All three class summaries, the full expanded per-attempt question review (including generated values, answer choice or exact submitted order, correct key, explanation, correctness), totals and section counts were inspected. No persistent student-to-trainer mismatch was found. This is not a guarantee for all question types or an independent security certification. The table below provides trainer marks corresponding to the earlier ledger; each exact response and key matched the student record.

|Quiz|Attempt/score (trainer)|Question marks in student order|
|---|---|---|
|Blox / DotStudent01|1: 6/8, 75%, 1:59, 0 stars|1,0,1,1,1,1,1,0 – all match|
|Mix / DotStudent02|1: 5/8, 63%, 0:57, 0 stars|1,1,0,0,1,1,1,0 – all match|
|Python / DotStudent03|1: 6/8, 75%, 1:03, 1 star|1,1,0,1,0,1,1,1 – all match|
|Python / DotStudent03|2: 7/8, 88%, 0:38, 1 star|1,1,1,1,1,1,0,1 – all match|
|Python / DotStudent03|3: 8/8, 100%, 0:32, 3 stars|1,1,1,1,1,1,1,1 – all match|

Blox sections Start 2/3, Coordinates 1/1, Loops 1/1, Cloning 1/1, Lists 1/2. Mix sections Blocks/code 2/4, Lists 1/1, Functions 2/2, Sum/count 0/1. Python overall 21/24 (88%), best/latest 100%, five stars, weak For loops/range 67%. The "Teach next" cues accurately reflected missed concepts; they caution on small samples. Hardest-question view declines to rank fewer than five finished tries. The exact Python tries CSV was downloaded and inspected: three fictional rows, empty student ID, score/percentage/stars and each of 24 marks match. Printable class report controls observed, not executed; CSV of tries tested. Rankings were disabled intentionally. No results deleted.

**R2-RESULT-01 — P3: transient misleading question order.** In Author → Student results → Show tries → Try questions, a bank-order list with Right/Wrong appears while details load even though student saw a shuffled order. On Blox, loading briefly lists "Which script runs at the start" first, "Set a value again" second, "Start position" third; after load the correct saved sequence is Set a value again, Start position, Which script runs at the start. Python reviewer independently reproduced the same effect. This is not grading corruption: final values, sequence and marks are exact. Expected: show labeled loading state only; do not present numbers/marks until fetched. Acceptance: throttle ordinary UI network in authorized staging, ensure no stale bank-order list is shown, then compare all 40 result lines again. 
**R2-RESULT-02 — P3 copy:** Student results general star instructions simultaneously describe exam and practice star rules, even on a single selected quiz. Show the current mode only; preserve earned star counts. 

![Evidence T01 – Author Blox concept table and 75% finished score](r2-trainer-blox.jpg)
![Evidence T02 – Blox individual result view](r2-trainer-blox-detail.jpg)
![Evidence T03 – Author Mix results and 63% score](r2-trainer-mix.jpg)
![Evidence T04 – Mix individual result view](r2-trainer-mix-detail.jpg)
![Evidence T05 – Reviewer Home, no private quiz links](r2-reviewer-home.jpg)
![Evidence T06 – Reviewer Student results empty, despite Author's five completed tries](r2-reviewer-results.jpg)

## Homework collaboration and additional regression retests
**PASS (ordinary sequential role UI):** Dot Reviewer can find and read Author L02 Mix, with only Preview, Download PDF and Duplicate. Duplicate screen states "Duplicate homework", prefilled "Copy of DOT R2 – Space Adventure", explains "You're working on a copy. Saving creates a separate assignment." Saved copy renamed DOT R2 – Space Adventure Advanced, Lesson 03. Reviewer edited two tasks, replaced picture and added shield challenge; author and copy remain distinct. Both ownership directions checked: Author has no Edit/Delete controls for Reviewer's original copy. Author's four-task original, two unmodified tasks, both pictures and original challenge remained unchanged. Reviewer could not access Author's recycled Python in their own recycle bin; Author restored the original and re-exported it, comparing all three page pixels to pre-recycle: identical. Reviewer recycled own copy, restored and reopened, verified edits/images, then recycled again for final cleanup and confirmed date/Restore. No permanent deletion. Automatic 30-day expiry unverified.
- **M03 / HW-PDF-03, P2, NOT FIXED:** Actual long-heading output with 84-character title and long task heading compresses text horizontally into one line instead of wrapping; screenshot derived from actual export. Expected wrap with consistent readable type and page breaks. Acceptance: generate 84-character and maximum-length titles, two-line heading and long words; line wrapping, no tiny condensed text; maintain first-page header and all task blocks.
- **M05 / HW-IMG-01, P2, PARTIALLY FIXED:** In image editor Resize opens native numeric prompt. Set 960px PNG to 480; PDF footprint changes from ~629 to ~575 pixels at same render scale. Source resolution and placed size not clearly separate, and footprint not proportionate/controlled. Expected separate print-size control with live visual preview, aspect lock, descriptive units; preserve annotation history and image content, exercise 50%, 75%, 100% A4 output.
- **M08 / HW-VAL-01, P2, NOT FIXED for invalid URL:** Whitespace-only title was rejected; invalid link → attempt save returns generic "Add a title and content. Check pictures, task instructions and links beginning with https://." Expected specific inline error by the invalid field and focus jump; actual generic multi-cause error doesn't identify offending block. Acceptance: test invalid http/URL, empty title/task/picture independently; exact block attribution, preserve other unsaved work.
- **Mobile**: no actual responsive fixture proof. Do not claim 1024 edge clipping fixed or classify untested oversized image/maximum inputs as pass.

![Evidence H01 – actual course/lesson/filter controls](r2-course-selector.jpg)
![Evidence H02 – shared homework cards, author/peer and distinct action affordances](r2-homework-shared.jpg)
![Evidence H03 – actual live PDF preview](r2-preview.jpg)
![Evidence H04 – Original four-task Mix actual PDF (all pages)](r2-homework-evidence/Mix-4-tasks-draft-contact.png)
![Evidence H05 – Blox actual PDF (two pages)](r2-homework-evidence/Blox-Catch-the-Apple-contact.png)
![Evidence H06 – Python actual PDF (two pages)](r2-homework-evidence/Python-Number-Guessing-contact.png)
![Evidence H07 – Actual Python PDF crop and reader-dependent extraction, invalid code copy](r2-homework-evidence/Python-copy-evidence.png)
![Evidence H08 – Actual long title/task compression](r2-homework-evidence/long-compare-long.png)
![Evidence H09 – Actual multilingual export, mixed direction and comparison symbols](r2-homework-evidence/Multilingual-Draft-contact.png)
![Evidence H10 – Author recycled Mix L02 with Restore action and retention](r2-author-recycle.jpg)
![Evidence H11 – Author recycled Blox 221 L02](r2-blox-recycle.jpg)
![Evidence H12 – Author recycled Python 431 L02](r2-python-recycle.jpg)

Actual evidence screenshots available for homepage, privacy, dashboards, library/filter, shared action affordances, PDF preview, actual PDF pages, recycle, student results and trainer detail. Duplicate/edit/insert/annotation/save-confirmation were actually tested and agent captured inline browser evidence, but standalone screenshot files for every editor control were not exportable from the agent session. Do not treat this as a screenshot of a mobile device; none was available.


## Cleanup inventory (25 December 2026)
All homework below is intentionally fictional and was moved only to the corresponding owner's recycle bin. No permanent deletion, no modification of the two older "Dot QA" entries or real content. Automatic expiry 30 days is UI disclosure, not directly tested.

|Homework title|Owner/course/lesson|Final status|
|---|---|---|
|DOT R2 – Space Adventure|Dot Author, 312 Mix Advanced L02|Recycled; restore verified with pixel-identical 3-page PDF, then recycled again|
|DOT R2 – Catch the Apple|Dot Author, 221 Blox Advanced fast L02|Recycled; Restore visible|
|DOT R2 – Number Guessing Game|Dot Author, 431 Python Basic L02|Recycled; Restore visible|
|DOT R2 – Space Adventure Advanced|Dot Reviewer, 312 Mix Advanced L03|Recycled after confirmed restore/edit; removal date and Restore visible|
|Multilingual and long-heading edge drafts|Dot Author, unsaved|Discarded; no additional database records|

|Quiz|Final status|Fictional attempts retained|
|---|---|---|
|DOT R2 – Blox Test|Closed|1 (DotStudent01)|
|DOT R2 – Mix Test|Closed|1 (DotStudent02)|
|DOT R2 – Python Test|Closed, reopened to verify preservation, closed again|3 (DotStudent03)|
The Author selector confirmed all 3 as closed. No test attempt permanently deleted. After sign-out, all three public links separately returned "Quiz not available" / "This quiz is not available. Ask your teacher for a new link." Neither nickname field nor Start quiz displayed. Both test trainer sessions signed out; protected teacher page independently returned sign-in. Timed expiry not tested. No known cleanup remains; keep the five test attempts only for permitted retention, no action needed from Codex to remove them now.

![Evidence C01 — final signed-out teacher gate](r2-signed-out.jpg)
![Evidence C02 — closed Blox link, no Start control](r2-closed-blox.jpg)
![Evidence C03 — closed Mix link](r2-closed-mix.jpg) 


## Honest design review
- **Busy trainer:** I'd use quiz links after lessons. The library filters + reusable homework save work, and the concept heatmap gives a specific action for next lesson. Reduce the number of controls and redundant explanations on the way to the next task. Avoid making me scroll past general descriptions every time.
- **New trainer:** A polished left navigation helps. Home is underused: add a clear "Create homework", "Create quiz", and "Review results" triad, with short subtitles; use "Trainer" consistently. Show who can access homework before publishing. No need to revive the intentionally removed Resources.
- **Eight-year-old Blox learner:** Diagrams, code blocks, big answer choices, feedback and stars are engaging. Lead with one clear sentence and hide optional step-by-step traces; distinguish missed answers from incorrect ones. Keep ordering alternatives reachable without dragging. Avoid "theorem" without a plain-language paraphrase.
- **Python teenager:** Precise examples, variable values, and answer breakdown are useful; but unreliable code copy erodes confidence. Make code genuinely selectable, monospaced and easy to copy. Keep the practice and exam modes clearly distinct.
- **Parent:** The PDF looks much more credible than a generic worksheet: dark logo, attractive color hierarchy, clear task numbers, hints, result and page numbers. I'd send the Blox or Mix printout in a supervised pilot if brand use is authorized. I would not promise a learner can copy Python code safely until the export is corrected.
- **School manager:** Audit retention, approval permissions, operator identity and relationship with Logiscool, data minimization and image rights. Nickname-only is a good start; optional student ID is sensitive in context. Don't make students enter names or IDs where pseudonyms suffice; explain shared-device data clearing at point of use. Role isolation passed normal navigation; no proof of backend security. A new trainer shouldn't see private quiz results, and shared homework sharing must be explicit. No paid tools or new infrastructure required for the UX corrections.
- Overall: this is more than an unfinished demo. It has useful learning and collaboration features. The main weakness is not visual taste; it is trust in details, especially export correctness, accessible coding options and verification across real devices.

## Before versus after
R1 scores are the supplied production baseline; R2 scores are evidence-weighted judgments for the observed desktop sample, not pass-rate metrics. Do not read N/A as zero. Mobile was not verified.

|Category|R1|R2|Change|Reason|
|---|---|---|---|---|
|Overall design|6.5|7.5|+1.0|Strong visual hierarchy, professional PDF; labels and spacing remain.|
|Ease of use|7|7.5|+0.5|Retained filters, undo, guided quiz; hidden sharing cue.|
|Homework library|6.5|8|+1.5|Search, ownership labels, scoped controls.|
|Homework editor|7|8|+1.0|Insertion order, undo, distinct blocks.|
|Picture editing|6.5|7|+0.5|Paste/annotation persistence; resize/mobile not proven.|
|PDF quality|6|6.5|+0.5|Visually 8; actual export copy/accessibility 5; too important to ignore.|
|Mobile experience|N/A|N/A|N/A|No emulated or physical mobile evidence.|
|Navigation|7|8|+1.0|Route and focus stable; document title stale.|
|Performance|6|7|+1.0|Warm Home 2.44/3.81 sec, Questions .86/1.12 sec; no benchmark.|
|Trainer collaboration|8|8.5|+0.5|Peer preview, download, duplicate and no original mutation; concurrency unverified.|
|Question bank|N/A|8|N/A|31 representative samples, precise explanations, some ambiguity.|
|Quiz creation|N/A|8|N/A|Flexible settings; course reset warning needed.|
|Student experience|N/A|8|N/A|Engaging feedback, resume and history; result revisit/accessible option flaws.|
|Grading accuracy|N/A|9|N/A|All verified student-to-trainer marks agree; platform command and untested cases limit generalization.|
|Trainer results|N/A|8.5|N/A|Useful class snapshot, concept and individual answer views; transient stale order.|
|Accessibility|N/A|7|N/A|Strong desktop focus, labels, contrast sample; PDF/indentation issue.|
|Reliability|8|8|0|No confirmed persistent data loss; partial boundary and timing testing.|
|Production readiness|6.5|7|+0.5|Controlled pilot possible, but rollout gates remain.|

## Top 15 ranked tasks for Codex
Effort estimates are rough relative complexity (S small, M medium, L substantial); verify before scheduling. Bugs and recommendations are distinguished.

|Rank / issue|Type / priority / effort|Impact, implementation and acceptance|
|---|---|---|
|1 HW-PDF-01|Bug / P1 / M-L|Fix malformed PDF text mapping/escaping and geometry; use true Unicode selectable text, test both Python examples via MuPDF and Poppler; AST parse and compare exact indentation and punctuation; preserve page layout, real links and author exclusion.|
|2 R2-PUB-02|Rollout gate / P1 / S-M|Document actual operator, image/homework sharing, access, retention, restoration, verified logo relationship; obtain school approval. Do not claim behavior not certified.|
|3 Responsive gap|Verification gate / P1 / M|Reproduce 1024 clipping, 390/360 and 768 layout; test all workflows on target viewports and real touch. Preserve editor and quiz functionality; screenshots for each.|
|4 R2-QUIZ-02|Bug / P2 / M|Make indentation-differing options distinguishable with spoken line/indent names, retain code appearance and exact scoring. Verify with screen reader and keyboard.|
|5 HW-PDF-02|Bug/improvement / P2 / L|Move beyond full-page raster + invisible text; embedded fonts, tags, logical reading order, figures, links and clean zoom/print; regression all actual PDFs.|
|6 R2-QUIZ-01|Bug / P2 / S|Warn before resetting selections on course change; reset stale titles only with user awareness; preserve question counts and settings.|
|7 HW-LIB-01|UX/privacy / P2 / S|Save to shared trainer library label; describe which roles can read/download/duplicate. Preserve ownership-only edit/delete.|
|8 R2-QUIZ-03|Bug / P2 / S-M|Revisit saved results after used-all-tries/Start from same device; do not bypass retry count, respect clear progress and privacy.|
|9 R2-A03|Bug / P2-P3 / S|Set document titles for current authenticated route; restore sign-in title after logout. Preserve focus and back/forward.|
|10 R2-Q geometry|Content / P2 / S|Specify regular 12-sided polygon and equal-turn-angle assumption; test generated values; verify official Mix-specific command boundaries before adjusting keys.|
|11 R2-PUB-03|UX / P2 / S|Short child-facing pseudonym/shared device notices above nickname and optional ID; full policy remains available.|
|12 HW-LIB-02 + transient results|Bug / P3 / S|Don't show no-result or wrong question order while reloading; use labeled loading skeleton; verified persisted list on settle.|
|13 HW-PDF-03 / HW-IMG-01 / HW-VAL-01|Bug / P2 / M|Wrap long headings, clear print-size controls separate from source resize, specific inline validation. Preserve task order, annotations and edits.|
|14 R2-QUIZ-04/05|UX / P3 / S-M|Resume saved active index; separate unanswered from wrong; preserve countdown, marks and confirmation.|
|15 R2-A01/A02/Q02/Q03/PUB01|Polish / P3 / S|Fix stale validation, consistent role terminology, precise CTA and bank title without repeated subtitles; plain-language questions while retaining curriculum terms. |

## Release acceptance and handoff
1. Fix P1 export and policy issues. Re-export the exact provided Python/Mix/Blox fixtures, compare render and copy in two viewers; test with a student copying the Python code into an editor. Verify authored names remain out of exports. Review legal/operator branding with owner, not guessed credentials.
2. Run an actual viewport matrix (1920×1080, 1366×768, 1024×600, 768×1024, 390×844 and 360×800), including image paste/drag/annotation, save, preview, results. Use real or properly emulated widths and document which. Confirm PDF right edge, touch controls and no unintended horizontal scrolling.
3. Repeat ownership/recycle and concurrent saves in genuinely isolated trainer sessions, exact P2H seeded visible-variation regression, timed auto-submission, cross-device and stale-edit scenarios; only test data. Normal UI results do not substitute security rule tests. Do not overwrite live real records.
4. Re-run all 40 response checks (including wrong ordering, blanks, numeric answer, generated values and shuffled options) after fixes; compare per-question recorded responses and exact scores, one result per finish; ensure no premature exposure in exam. Keep existing rich feedback, weak-concept matrix, star limits, retry and recap functionality.
5. Consider optional compact print (HW-PRINT-01) for sparse second pages, keeping minimum font sizes and avoiding code splits. Use P2/P3 improvements to prepare a five-trainer supervised pilot; collect task completion time, PDF usability and actual child feedback with the school’s approval. Fix blockers before wider rollout. Persistent student accounts, classroom management and homework submissions are intentionally not implemented and are not defects.

**Final verdict: NEEDS IMPORTANT FIXES.** The observed desktop core, normal trainer isolation, quiz marking and homework reuse are valuable and substantially improved. Yet a visibly correct Python PDF exports unsafe text in one reader, and narrow screens, retention expiry, independent concurrent sessions and timeout behavior are not independently verified. These are real classroom readiness gates. No confirmed P0 catastrophic defect in the tested paths; no claim of broad rollout or security certification.
