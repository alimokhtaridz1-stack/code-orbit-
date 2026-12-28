# MyLogiBoard — Classes release: DOT QA, 28 December 2026

**Interim release verdict: core workflows and scoring passed the observed scenarios; full release sign-off withheld.**

Test target: https://mylogiboard.web.app/ and /teacher. Live, black-box functional QA using only DOI-style fictional DOT-QA fixtures. No source, configuration, deployment, or Mix question content was changed. Previous real homework and quizzes were not edited. Screenshots are numbered in [screenshots](screenshots/). No credentials are recorded here. This report distinguishes observed behavior from hypotheses and unexecuted cases.

## Executive summary

- Three distinct classes created, four class quizzes created, and one standalone legacy link created.
- Nine completed attempts: seven class attempts plus two standalone. All 30 independently checked question marks and all observed score/star calculations matched.
- Cityland accumulated nine stars for PixelFoxQA; Oasis separately accumulated three for the same nickname. NovaQA earned zero. The legacy quiz kept three standalone stars.
- Three classes archived and four class quizzes closed; standalone link closed. No ranking reset or permanent deletion.
- Reviewer account authorization remains **blocked**: attempted secure sign-in did not establish the intended second identity. A successful sign-in established Author instead. No cross-trainer isolation result is inferred.
- Mobile layout, concurrent operations, complete exports, second Python attempt, and full homework regression remain unverified in this release.

## Independent attempt evidence

All values below were independently calculated from observed questions and responses, not merely copied from the resulting score.

| # | Fixture | Expected | Observed | Stars | Evidence |
|---|---|---|---|---|---|
| 1 | Cityland 212 practice, Fox | 3/4 (75%) | 3/4 (75%) | 2 | [06](screenshots/06-practice-result.jpg) |
| 2 | Cityland 212 practice retry, Fox | 4/4 (100%) | 4/4 (100%) | 3 | [07](screenshots/07-retry-result.jpg) |
| 3 | Cityland 212 normal, Fox | 2/4 (50%) | 2/4 (50%) | 1 | [09](screenshots/09-normal-result.jpg) |
| 4 | Cityland 212 normal retry, Fox | 1/4 (25%) | 1/4 (25%) | 0 | [10](screenshots/10-zero-star-result.jpg) |
| 5 | Cityland 312 Mix, Fox | 4/4 (100%) | 4/4 (100%) | 3 | [13](screenshots/13-mix-result.jpg) |
| 6 | Cityland 312 Mix, Nova | 0/4 (0%) | 0/4 (0%) | 0 | [16](screenshots/16-zero-score.jpg) |
| 7 | Oasis 431 Python, Astro (same nickname as Fox) | 4/4 (100%) | 4/4 (100%) | 3 | [18](screenshots/18-python-result.jpg) |
| 8 | Legacy standalone Blox, LegacyFox | 1/1 (100%) | 1/1 (100%) | 3 | [25](screenshots/25-legacy-result.jpg) |
| 9 | Legacy standalone retry, LegacyFox | 0/1 (0%) | 0/1 (0%) | 0 | [26](screenshots/26-legacy-retry.jpg) |

Question-level checks: Blox practice 1: incorrect x-coordinate, correct second coordinate, correct score 14 and score 8. Blox practice 2: coordinates (140,-90), (20,50), score 9, score 12 all correct. Normal 1: original actor count 1 and clone coordinates (40,-50) correct; drawing order and nested iteration count incorrect (expected 6). Normal 2: score 11 correct; quadrant, staircase and nested-loop count wrong (expected 70). Mix 1: correct indentation, line 5 grade comparison, pop() list [5,8,4], return. Mix 2: missing commas, assignment/comparison, duplicate values and pass/return all wrong. Python: upper(), float(7)=7.0, multi-select == and >, common divisors 1,2,3,4,6,12. Legacy: sums 3+4+5=12 correct, 1+5+3=9 (selected 10) incorrect.

## Test inventory

PASS is bounded to the observed scenario. FAIL is an observed defect or limitation. PARTIAL means some required steps were verified, others not. BLOCKED means inability to establish a necessary prerequisite. NOT RUN is not a pass.

| ID | Test | Status | Observed result / evidence |
|---|---|---|---|
| AUTH-01 | Author authentication | PASS | Intended Author account, Home and My classes available. |
| AUTH-02 | Reviewer authentication | BLOCKED | Secure retry established Author, not Reviewer; no independent account verified. |
| AUTH-03 | Author session after refresh | PARTIAL | Transient sign-in page; later Author session and three classes persisted. [02](screenshots/02-refresh-signin.jpg) |
| HOME-01 | Public class entry | PASS | Join a class visible, code entry and class-link entry both available. |
| HOME-02 | No unauthenticated independent practice | PASS | No class/quiz link means no practice, as requested for this release. |
| HOME-03 | Correct signed-in browser title | PASS | Home - MyLogiBoard, unlike prior QA. |
| CLASS-01 | Create Cityland 212 Saturday 10:00 | PASS | Auto name updates; unique stable class code. |
| CLASS-02 | Create Cityland 312 Sunday 12:00 | PASS | Correct branch/course/schedule. |
| CLASS-03 | Create Oasis 431 Monday 16:00 | PASS | Distinct branch/course/schedule. [01](screenshots/01-class-cards.jpg) |
| CLASS-04 | Custom name and metadata | PASS | Editable display name; metadata retained. |
| CLASS-05 | Search course | PASS | 312 returns only relevant class; clear restores three. |
| CLASS-06 | Filter branch + course | PASS | Oasis + Python returns one; clearing restores three. |
| CLASS-07 | Refresh data persistence | PASS | Three original classes retained after re-entry. |
| CLASS-08 | Share class code and prefilling | PARTIAL | Six-character codes unique; direct class URL prefills input; Copy link toast observed, clipboard content unverified. |
| CLASS-09 | QR sharing | NOT RUN | No QR was visible on tested class cards. |
| QUIZ-01 | 212 practice with selected questions | PASS | Four selected; 5-min, shuffle, answers enabled. |
| QUIZ-02 | 212 normal quiz | PASS | 74 selected from bank; 4 delivered; 5-min. |
| QUIZ-03 | 312 practice | PASS | 114 selected from bank, 4 delivered. |
| QUIZ-04 | 431 normal quiz | PASS | 105 selected from bank, 4 delivered. |
| QUIZ-05 | Course association | PASS | Course locked to class course, no manual student selection. |
| QUIZ-06 | Attach existing quiz | NOT RUN | No attach-existing action apparent. |
| STUD-01 | Invalid code | PASS | Empty/short rejected; invalid six-character code reported. |
| STUD-02 | Direct link join | PASS | Code prefilled; username and first-time nickname prompt; no real name warning. |
| STUD-03 | Correct class dashboard | PASS | Only assigned class quizzes; 4 questions, not full bank size. [03](screenshots/03-student-dashboard.jpg) |
| STUD-04 | Repeat join | PASS | Lowercase code normalized; username-only return remembers nickname. |
| STUD-05 | Shared-device identity switch | PASS | Exit clears entry; Nova does not inherit Fox identity. Same browser only. |
| STUD-06 | Duplicate nickname within branch | PASS | Cityland duplicate rejected. [14](screenshots/14-duplicate-nickname.jpg) |
| STUD-07 | Same nickname across branches | PASS | Oasis independently permitted. [17](screenshots/17-oasis-separate-ranking.jpg) |
| STUD-08 | Private browser / independent device | NOT RUN | Independent profiles unavailable in this run. |
| STUD-09 | Back and unfinished refresh | NOT RUN | Completed-result refresh checked; unfinished attempts not verified. |
| STUD-10 | Identity impersonation resistance | NOT RUN | Username-only identity warrants security design review; no unauthorized access demonstrated. |
| SCORE-01 | Blox practice marking and feedback | PASS | Immediate feedback, explanation, answer locking. [04](screenshots/04-practice-feedback.jpg) |
| SCORE-02 | Blox practice retry | PASS | Changed generated values/order; perfect retry accepted. |
| SCORE-03 | Blox normal marking | PASS | No immediate feedback; correct end results and explanation. |
| SCORE-04 | Blox normal retry | PASS | New values; 25% produces zero stars. |
| SCORE-05 | Mix perfect attempt | PASS | 4/4, 3 stars. |
| SCORE-06 | Mix zero attempt | PASS | 0/4, zero. |
| SCORE-07 | Python first attempt | PASS | 4/4, 3 stars; multi-select checked. |
| SCORE-08 | Python second attempt | NOT RUN | One completed Python attempt only. |
| SCORE-09 | Duplicate Finish | PASS | Double click followed by confirmation counted one attempt. |
| SCORE-10 | Completed-result refresh | PASS | No extra stars; rejoin requires username. |
| SCORE-11 | Unlimited retries and cumulative stars | PARTIAL | Several retries, no cap reached; cannot prove unlimited. |
| SCORE-12 | Practice navigation accessibility | FAIL | Accessible answer status inconsistent with visible completion, intermittent. [05](screenshots/05-answered-nav-mismatch.jpg) |
| SCORE-13 | Mix indentation accessibility | FAIL | Accessible names indistinguishable for two differently indented options. [12](screenshots/12-mix-indentation-options.jpg) |
| RANK-01 | First score / no-star state | PASS | Empty rank before attempt; earned stars afterward. |
| RANK-02 | Cumulative stars | PASS | Cityland 5 after practice attempts, then 9 after normal/Mix. [08](screenshots/08-student-ranking.jpg), [15](screenshots/15-nine-stars-shared-device.jpg) |
| RANK-03 | Branch separation | PASS | Oasis 3, Cityland 9 independent. |
| RANK-04 | Zero-star handling | PASS | No decrement, zero-star Nova not placed in observed rank list. |
| RANK-05 | Tie-break, top ten, View all | NOT RUN | Insufficient fictional ranks created; no resets performed. |
| TRAIN-01 | Class counts | PASS | A=1, B=2, C=1 students. |
| TRAIN-02 | Blox practice detail | PASS | 2 attempts, 3/4 and 4/4; 5 cumulative stars; 7/8=88% concept score. [19](screenshots/19-trainer-practice-results.jpg), [20](screenshots/20-trainer-practice-tries.jpg) |
| TRAIN-03 | Mix detail | PASS | 2 students, 4/4 + 0/4; 4/8=50% aggregate, low sample flag. [22](screenshots/22-mix-trainer-results.jpg) |
| TRAIN-04 | Blox normal and Python trainer detail | PARTIAL | Student results independently checked; teacher detail not fully inspected. |
| TRAIN-05 | Trainer exports | PARTIAL | CSV, Print, Download report offered; actual files not validated. |
| TRAIN-06 | Second trainer permissions | BLOCKED | Intended Reviewer session unavailable; no read/write isolation conclusion. |
| MANAGE-01 | Rename class | PASS | Name changes; original code preserved. |
| MANAGE-02 | Regenerate class code | PARTIAL | New code distinct; rank and student count retained; old-code denial/new-code join not verified. |
| MANAGE-03 | Close/reopen class quiz | PASS | Normal quiz reopened then closed; both A quizzes ultimately closed. |
| MANAGE-04 | Archive classes | PASS | All three listed archived; active list zero. Code hidden; results available. [24](screenshots/24-archived-classes.jpg) |
| MANAGE-05 | Student closed/archived access | NOT RUN | Archived trainer state verified; signed-out denial not re-tested. |
| MANAGE-06 | Close/regenerate while student active | NOT RUN | Concurrent scenario unavailable. |
| LEGACY-01 | Standalone creation and join | PASS | Separate quiz link; no class required. |
| LEGACY-02 | Standalone scoring and retry | PASS | 100% then 0%; 3 accumulated stars; changed values. |
| LEGACY-03 | Standalone close | PASS | Reopen button and close confirmation. [27](screenshots/27-legacy-closed.jpg) |
| LEGACY-04 | Previous closed R2 link | PARTIAL | Prior links remain closed in teacher listing; signed-out denial not repeated. |
| LEGACY-05 | Standalone teacher detailed results | NOT RUN | Student evidence only. |
| REG-01 | Question bank & navigation regression | PARTIAL | Class bank selection worked with all three courses; standalone question administration not exercised. |
| REG-02 | Homework create/edit/preview/PDF | NOT RUN | Prior Round 2 evidence exists; no new-release re-verification. |
| REG-03 | Homework peer duplication/ownership | BLOCKED | Reviewer session unavailable. |
| UX-01 | Desktop layout | PASS | Main teacher and student flows navigable at observed desktop viewport. |
| UX-02 | Mobile layout | NOT RUN | No verified mobile viewport available in this round. |
| UX-03 | Join instructions | FAIL | Duplicate headings and unclear code format guidance. |
| UX-04 | Class-focused trainer overview | PARTIAL | Standalone metrics shown; class-specific quick actions not prominent. |
| CLEAN-01 | Clean up only fictional fixtures | PASS | Three archived classes, four class quizzes closed, one standalone closed. No permanent deletes. |
| CLEAN-02 | Preserve ranks and previous data | PASS | No resets, source or deployment changes; fictional attempts retained for evidence. |

## Issues and recommendations

### QA-01 — P2 / medium: accessible navigation reports misleading completion
**Repro:** Open 212 practice; answer through question four; inspect accessible navigation labels and visible progress. **Expected:** each answer status and question position reflect current progress. **Actual:** labels intermittently said not answered and question region reported Q1 while visual progress indicated 4/4/Q4. Later runs did not consistently reproduce it. **Evidence:** [05](screenshots/05-answered-nav-mismatch.jpg) plus observed accessible tree. **Fix:** derive labels and active question from the same authoritative state; add an accessibility regression test.

### QA-02 — P2 / medium: indentation-only answer choices have identical accessible names
**Repro:** Mix practice, select a question about Python block indentation with visually different options. **Expected:** a screen reader can distinguish indentation and nesting without guessing. **Actual:** options visually differed but their accessible names flattened whitespace into the same label. **Evidence:** [12](screenshots/12-mix-indentation-options.jpg). **Fix:** describe block nesting/indentation for assistive technology without changing the Mix question bank or giving away answers.

### QA-03 — P2 / medium: uncertain authentication transition
**Repro:** Refresh signed-in trainer page after class creation. **Expected:** explicit loading indicator followed by signed-in view if session is still valid. **Actual:** a sign-in page briefly appeared; later Author was authenticated and classes persisted. No confirmed session loss. **Evidence:** [02](screenshots/02-refresh-signin.jpg). **Fix:** distinguish session restoration from signed-out state; avoid flashing the login page.

### QA-04 — P3 / low: join page duplicates heading and omits code format
**Repro:** Public home → Join a class; enter an invalid six-character code. **Expected:** concise headline, code example, six-character guidance, actionable errors. **Actual:** duplicate heading, browser-native empty/short validation, generic invalid-code message. **Fix:** one heading, format hint, clear recovery instructions and distinction between invalid and expired code without disclosing private information.

### QA-05 — P3 / low: misleadingly broad encouragement after mistakes
**Repro:** Complete practice 3/4. **Expected:** encouragement plus precise feedback on missed skill. **Actual:** “Every concept went well” despite a wrong answer. **Evidence:** [06](screenshots/06-practice-result.jpg). **Fix:** distinguish mastery threshold from perfect score; mention one area to practise.

### QA-06 — P3 / low: teacher dashboard prioritizes standalone flow
**Repro:** Instructor opens Home after creating classes. **Expected:** easy entry to class management, class-level metrics clearly separated from legacy standalone. **Actual:** prominent Create link, See results and Add question; standalone counts dominate. **Fix:** add My classes, recent class results, active class quizzes and separate standalone counts.

### QA-07 — P3 / low: class filters and loading states may confuse
**Repro:** Create classes across branches/courses; return to filtered listing. **Expected:** preserve explicit user's selection or communicate auto-filtering; use loading placeholders. **Actual:** filters changed to last-created class context and transient zero counts appeared while fetching. **Evidence:** [01](screenshots/01-class-cards.jpg) for normal populated state, not the transient. **Fix:** state filter changes, provide clear reset, avoid provisional zero.

### Security and release gates (not confirmed vulnerabilities)
- Username-only return with a class code is not strong identity verification. Test impersonation resistance using fictional accounts and separate browser profiles; do not represent this as a proven unauthorized access issue.
- Verify Reviewer attempts to enumerate, preview, mutate, archive, and regenerate only the designated test fixtures using UI and authorized security-rule tests in staging. Do not touch unrelated users.
- Verify old-code denial and new-code success after rotation, archive denial, stale session, active attempt closing, concurrency and duplicate submission.
- Complete mobile 320/360/390/768 viewport checks and keyboard/screen-reader navigation; document results rather than infer responsive support.
- Download and compare trainer exports, complete another Python attempt, verify standalone teacher details, run homework regression against released version including PDF quality and peer duplication.
- Run tie/top-ten ordering and View all only with fictional fixtures; never clear production rankings.

## Design and usability (observed desktop workflows)

| Dimension | Score | Reason |
|---|---:|---|
| Visual consistency | 8/10 | Clean class cards, good hierarchy and feedback. Duplicate headings and transitional states reduce polish. |
| Trainer usability | 7.5/10 | Creation, selection and filtering work; weak class-first overview and some ambiguous states. |
| Student usability | 8/10 | Simple join, only assigned quizzes, clear results, encouraging feedback; code/identity guidance needs work. |
| Accessibility | 6/10 | Meaningful accessible-state and indentation issues; mobile and comprehensive assistive technology checks still pending. |
| Functional confidence | 8/10 | Observed scoring 30/30, lifecycle and branch ranks good; important coverage gaps. |
| Overall observed design/usability | **7.5/10** | Strong core experience, not full release certification. |
| Release confidence | **6.5/10** | Reviewer isolation, mobile, concurrent operations, regression and exports are open gates. |

## Cleanup and scope assurance

Fictional classes: DOT-QA Cityland 212 Saturday 10:00 (renamed), DOT-QA Cityland 312 Sunday 12:00, DOT-QA Oasis 431 Monday 16:00. All three archived. Their four quizzes closed. DOT-QA Legacy Link closed. Seven fictional class attempts and two fictional standalone attempts retained with their stars, as instructed. No ranking reset, no permanent deletion, no unrelated homework edits, no source changes. Exact test credentials and active codes are intentionally excluded from this public report. No full sign-off is claimed.

