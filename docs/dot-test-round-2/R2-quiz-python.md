# MyLogiBoard production QA Round 2 — quizzes and Python retry

**Environment:** live `https://mylogiboard.web.app`, Chrome cloud browser at approximately 1348×926 CSS viewport, one shared authenticated browser profile observed across tabs; signed-out stage explicitly verified by auth reviewer before student attempts. All identities and records were fictional. No source edits, backend calls, or unrelated records. Mobile viewport and physical-device tests not available in this browser tool.

## Three quiz links

- Blox Test: course 212, 8 per try of 8 selected, 10 minutes, unlimited, practice on, shuffle+reveal on, ranking off. Created by root reviewer; observed in Dot Author's list and copied URL from normal controls.
- Mix Test: course 312, 8 per try of 8 selected, 10 minutes, unlimited, practice off, shuffle+reveal on, ranking off. Question bank selections: Range loop block as code, Random number in code, If-else block as code, How many times a range loop runs, The first item of a list, A function that returns a number, The word that sends a value back, Count the even numbers. Created and verified in Author list. URL copied using normal `Copy link` button.
- Python Test: course 431, 8 per try of 8 selected, 10 minutes, try limit 3, practice off, shuffle+reveal on, ranking off. Selections: print/input/.py, input return types, order of operations, comparison operators, if/else, while loop, order code lines, list length. Created and verified in Author list. URL copied using normal `Copy link` button.

Before creating, course dropdown showed four courses (212, 221, 312, 431). Clear all + eight individual question selections worked; counts reflected selections. After creating, success confirmation, Share, Copy, Open, and Create another link were available. All three showed Open. Link search by `DOT R2 – Python` narrowed list to just Python; cleared search restored all. Settings/duplicate/close UI controls were visible; source records not deleted.

## Python original signed-out attempt log

All three under nickname `DotStudent03`, no optional student ID. Recorded actual answer before moving forward. Correctness independently calculated and compared with student result articles. The trainer-side comparison is appended separately.

|Attempt|Q|Question/data|Selected answer|Correct answer|Expected/actual student point|
|---|---|---|---|---|---|
|1|1|Which file is Python?|game.py|game.py|1/1|
|1|2|print(3 + 5 * 4)|23|23|1/1|
|1|3|age=input(), user enters 14, print(type(age))|int|str|0/0|
|1|4|Which operators compare values?|>= and !=|>= and !=|1/1|
|1|5|count=18; if count<8 print win else lose|blank|lose|0/0|
|1|6|x=5; while x<9, print then x+=1|5 6 7 8|5 6 7 8|1/1|
|1|7|Order multiplying 1 to 6|result=1; for i in range(1,7):; result*=i; print(result)|same|1/1|
|1|8|len([19,13,4])|3|3|1/1|
|2|1|Function asks the user for an answer|input()|input()|1/1|
|2|2|age=float(input()), user enters 11; print(type(age))|float|float|1/1|
|2|3|print(5 * 5 - 2)|23|23|1/1|
|2|4|speed=16; if speed>=11 print hot else cold|hot|hot|1/1|
|2|5|Which operators compare values?|<= and ==|<= and ==|1/1|
|2|6|x=0; while x<6, print then x+=1|0 1 2 3 4 5|0 1 2 3 4 5|1/1|
|2|7|Order adding 1 to 5|for i in range(1,6):; total+=i; print(total); total=0|total=0; for i in range(1,6):; total+=i; print(total)|0/0|
|2|8|len([11,13,8,19,18])|5|5|1/1|
|3|1|Function shows something in console|print()|print()|1/1|
|3|2|print(2 + 5 ** 2)|27|27|1/1|
|3|3|age=input(), user enters 10; print(type(age))|str|str|1/1|
|3|4|Which operators compare values?|!= and >=|!= and >=|1/1|
|3|5|speed=6; if speed>14 then hot else cold|cold|cold|1/1|
|3|6|x=2; while x<7, print then x+=1|2 3 4 5 6|2 3 4 5 6|1/1|
|3|7|Order multiplying 1 to 8|result=1; for i in range(1,9):; result*=i; print(result)|same|1/1|
|3|8|len([4,17,12,16,7,19])|6|6|1/1|

Student scores exactly as expected: attempt 1 = 6/8 75%, time 1:03, 1 star; attempt 2 = 7/8 rounded 88%, 0:38, 1 star; attempt 3 = 8/8 100%, 0:32, 3 stars. Every page reported Saved. Local progress retains all three. Final star total = 5. Results showed per-concept scores and flagged Variables and types, Conditions after A1; ordering mistake on A2. Explanations were independently checked: accurate Python operations, input type, comparison operators, condition evaluation, loop stop, indentation, list length. A1 blank was identified as No answer and not wrong by random choice. A2 incorrect ordering retained exact submitted order and identified correct order. The score of 7/8 displays 88% consistent with rounding (87.5%).

## Retry regression

Three consecutive visible order-of-operations variants: `print(3 + 5 * 4)` at A1 Q2, `print(5 * 5 - 2)` at A2 Q3, `print(2 + 5 ** 2)` at A3 Q2. Even the first two with equal answer 23 had different expressions. Conditions/variables changed question order inside their sections, choice order changed, fixed section order remained. Previous answers fully cleared for each retry, timer reset, previous attempts retained in local history. The exact internal type ID P2H is not exposed in UI, so visible regression passed for this selected question, not proof of every generator path. Final status said all tries used; returning to start showed zero tries, disabled Start quiz, same nickname. 

## Student UI tests

- Welcome screen shows course/count/time and clearly says nickname not real name, optional ID, teacher sees answers. No account or password asked.
- Single-choice, numeric/text, multisellect, ordering via accessible Up/Down, arbitrary navigation, answered status, progress bar, timer, review marking control, back/next all observed. Explicit confirmation when one question blank (Yes/No/Go to question 5). Blank allowed. Clicking previous showed actual stored answer. All scores matched accepted answers.
- Refresh Q6 after 5 answers returned Start screen with Continue your try and time left; Continue restored 5/8 answers and current timer but focused question 1, not question 6. Selected answer preserved. This is a minor resume UX issue, not data loss.
- Final results show Saved, answer explanation, score, sections, history, stars. The result for the incorrect ordering included submitted line order and correct order. Correct scores/answer states use words Right/Not right in addition to color. Guide explains indentation/range. Good large control affordances. Actual device-isolated profiles not possible; trainer was signed out before testing the student tabs, and each course has a unique fictional nickname.
- Start navigation after three attempts retains nickname and remaining 0, disables Start quiz, but also disables Results even though local history was shown on the previous results page. Consider a read-only last-results/progress view after navigation, especially for limited-attempt exam. Do not treat as missing persistent student dashboard.

## Issues / recommendations

- R2-Q01 (P2): switching Course after manually selecting eight changes selection to all default 114 Mix questions while retaining old Blox title. Expected warn about replacement and clearly require reconsideration; actual silent reset. Impact: quiz title/course mismatch or unintended questions. Acceptance: notify before replacing customized choice, reset or confirm course-dependent title/label, preserve other settings and show selected count.
- R2-Q02 (P3): resume after refreshing at Q6 restores answers but opens Q1. Preserve active question index if same attempt, without changing timer or saved answers.
- R2-Q03 (P2 recommendation): after final limited attempt, Start navigation disables student Results; provide access to last local results/progress for the same fictional nickname and quiz, privacy-safe shared-device clearing; scope excludes persistent student account/dashboard.
- R2-Q04 (P3 recommendation): public homepage link 'Sign in with Google' actually opens the teacher sign-in method chooser; label 'Trainer sign-in' or use real direct Google flow. Student privacy page is detailed but shared-device and optional-ID messaging could be summarized in a concise child-facing callout.

## Phase status before trainer comparison

16 PASS (all 3 links created, selections/settings/persistence/search; duplicate not tested); 17 PASS for three Python attempts, combined with parallel Blox/Mix workflow by root; 18 PASS sampled functional retry / exact type ID unverified; 19 pending trainer results; 20 pending reviewer isolation; 21 PARTIAL (create/copy/search/settings button/close control observed; actual close/reopen pending). Timer display passed; automatic expiry not tested (10-minute minimum selected); real devices/mobile emulation not tested. No permanent deletion or unrelated record edits. Student-side Python score 10/10 sample grading accuracy; UX 8.5/10, quiz creation 8/10.

## Independent Reviewer isolation

After all five fictional student attempts, the independent authentication reviewer signed into Dot Reviewer. Home, Quiz links, and Student results were empty; no Author quiz or attempt appeared in normal visible navigation. Phase 20 PASS for UI isolation. This does not constitute an adversarial backend-security test. Homework is separate and intentionally shared.

## Author-side full trainer grading reconciliation (Phase 19)

After re-authentication as Dot Author, Student results selected our Python test. The aggregate showed one nickname, three finished attempts, no unfinished/in-progress tries, average best score 100%, overall 21/24 (88%). Individual DotStudent03 panel showed three separate attempts, status Finished and finished by Student. Per-try score, section scores, timing and stars precisely match the student log above. The review panels expanded for all three tries. I opened and compared all 24 detail rows: same visible generated values/code, same exact submitted answers (including blank and deliberately incorrect ordering), same correct answers and explanations, same Right/Wrong state. **24/24 teacher reviews matched the corresponding student answer + independent expected mark; no discrepancy.** The table above's marks are also the actual trainer per-item marks. For loops/range 2/3 (67%) flagged as weakest; variables/types and conditions each 5/6 (83%); Printing, While, Lists each 3/3 (100%). Best/latest both 100%, five total stars.

Hardest-question list reports meaningful counts and explicitly refuses to rank items with fewer than five finished tries: ours had three, so all were listed unranked with accurate individual correct rates. This is a good safeguard against misinterpreting tiny samples. Initially, before full answer details finish loading, it displays a bank-order fallback with Right/Wrong states (e.g., first Python Try temporarily displays What input() gives as #2 Wrong and Order of operations as #3 Right; actual shuffled student order is inverse). Once loaded it displays the correct order. This is a P3 transient misleading state: replace provisional graded ordering with loading placeholders, do not show wrong question numbers while a detailed review is pending.

Downloaded real UTF-8 BOM tries CSV via normal Download tries CSV button and inspected file. Three rows, DotStudent03 only, empty Student ID, 6/75/1, 7/88/1, 8/100/3 score/percent/stars, per-concept counts and each question correctness 1/0 matched all 24 observed answers. File R2-Python-Tries.csv is the actual export. No production data deleted.

## Quiz closure and preservation (Phase 21, 24)

Closed Python, Mix and Blox using each exact DOT R2 Close link control and confirming dialog naming each record. Dialog states students cannot start new tries, existing started tries may finish, and link can reopen. After closure, each card indicated Closed and exposed Reopen link. Checked Student results selector after closure: all titles suffixed (closed), Python still 3 finished tries, Mix still 1, Blox still 1. Reopened only Python as a reversible verification, saw the close control return and original 3 attempts remain, then closed again. Rechecked all three titles (closed), Python still retained 3. No permanent deletion performed. Root separately confirmed Blox/Mix trainer detail reconciliations 8/8 per-question each, grades 6/8 and 5/8. No new timed link (minimum 5 min; time constraint); quiz duplication and settings-save change not executed. Closed student-facing message pending final signed-out state.

Final records: DOT R2 – Blox Test / Dot Author / course 212 / CLOSED / one fictional completed attempt, DotStudent01. DOT R2 – Mix Test / Dot Author / course 312 / CLOSED / one fictional completed attempt, DotStudent02. DOT R2 – Python Test / Dot Author / course 431 / CLOSED / three fictional completed attempts, DotStudent03. Total remaining 5 attempts with all results preserved, per test protocol. No unintended records found, no administration/back-end changes, no credentials in this report.

Final signed-out public check: opening the closed Python link presented heading **Quiz not available** and alert **This quiz is not available. Ask your teacher for a new link.** No nickname or start control displayed. PASS for closure. Both test trainers were signed out.
