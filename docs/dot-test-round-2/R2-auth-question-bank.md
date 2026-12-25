# MyLogiBoard Round 2 • Sign-in, dashboard and question bank
25 December 2026 | Production, normal visible website controls | Chrome, 1363 × 936 CSS px; no device emulation, code changes or security probing in this workstream.

## Verdict by evidence type
**Pass:** Author sign-in; visible “Dot Author” identity; session retained on refresh and in a second window, publicly signed-out teacher route presents login; invalid form validation; invalid password rejection; loading states; sidebar routes; keyboard activation; Back and Forward; 293-question catalogue, title, course, section filters, preview, regenerated values and clear/reset.
**Not proven by these tests:** grading consistency; student/original run-time semantics; independent account isolation. Browser windows demonstrably share authentication. The question keys below come from trainer previews, not persisted student scores. See the main report for any separately performed learner attempts, mobile checks and exports.

## Findings with reproduction and acceptance criteria
|ID|Priority|Reproduce / actual|Expected / recommendation|Acceptance check|
|---|---|---|---|---|
|R2-A01|P3|On signed-out /teacher submit empty fields, then enter a valid-format email and a nonempty password. Both old inline errors remain while corrected fields are filled, until submit. “Enter your password” still accompanies a populated password box.|After editing a previously invalid field, validate on blur or input; do not claim a populated field is empty. Keep generic rejection on a genuinely wrong password.|Repeat both corrections and tab out. Obsolete messages disappear; malformed addresses and required empty inputs still receive focused, understandable errors.|
|R2-A02|P3 copy|Open /teacher. It shows “Teacher sign-in”, “Welcome, teacher”, and “Create quizzes and check your class results.” Homework is absent from the one-line summary. Home’s first action is the non-specific “Create link”.|Use one role term throughout (e.g. Trainer); remove the repetitive greeting; “Create quizzes, share homework and review results”; label button “Create quiz link”.|A trainer can identify all three primary jobs and the link type from the login screen/landing page; accessible names and nav match.|
|R2-Q01|P3 teaching precision|Questions → 312 Mix Advanced → Sorting and swap → “Is this swap correct”. Preview explains lost value accurately, then says “A temp variable is needed.” “A swap without temp” also gives a broken two-assignment approach, not a working alternative.|Scope the explanation to this implementation: “This version overwrites the first value. Store it before overwriting it, for example in a temporary variable.” Do not imply unsupported Mix syntax; invite a trainer to confirm any alternate idiom.|Learner can explain why the given code loses data without concluding all swap algorithms need an explicitly named temporary. Keep displayed answer and two-assignment example.|
|R2-Q02|P3 discoverability|Home → Questions → catalogue. A typical row repeats its heading verbatim in the subtitle, e.g. “Which script runs at the start” followed by “Changing values · Which script runs at the start”.|Retain the title once; label “Generated example”, difficulty, course and action without repeating the title in visible copy. Keep individually labeled Preview/Duplicate controls.|On narrow width a trainer can scan two different questions without repeated titles, and assistive names stay distinguishable.|
|R2-Q03|P3 content / recommendation|Course 312 → “What linear search is for” asks “Which programming theorem do we use?” and the sum question similarly uses “sum programming theorem”. A learner unfamiliar with course jargon may not understand the task despite knowing the concept.|If official materials require “theorem”, pair it with plain language: “Which method would you use to look for 7, one item at a time?” Discuss terminology with the course owner rather than marking the underlying answer wrong.|A learner can understand the activity in everyday language; official course terms are preserved where intentionally taught.|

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
