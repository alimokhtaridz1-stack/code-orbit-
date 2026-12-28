# Study 03 · Studio Shelf
**Question:** Can a child return to an interrupted assignment on a classroom laptop without inheriting another child's work?

**Position:** Keep the current individual assignment link as the fastest happy path, but don't treat possession of a shared browser as possession of a student's work. A class bookmark should remember the class, not the last child.

## Scope and method
Verified main `b56902237301457b1062ccba85d044ae0f123c5b`. I loaded the public student landing read-only, examined its rendered accessibility tree and verified the HTTP landing. Nothing was entered on the live site. Synthetic quiz tests target only the disposable `demo-code-orbit` emulator project. The prototype is an offline implementation separate from the application. No application source, course bank or grading rules were changed.

## The baseline
Landing heading: **Open your quiz link**. The only task-starting links visible from the root lead to teacher sign-in. “For students” explains how to open a trainer's link and choose a nickname; it is a text list, not an entry point. A pupil who was given the site's name but not the quiz link cannot reach Question 1 from this page without asking someone. **No time-to-question is claimed for this blocked path.** With the correct link, current behavior is more useful: the assignment details, count, time limit and nickname appear before a single Start action. Don't replace that with a compulsory class dashboard. Actual timings from scripted emulation, when present, are not estimates of a child's reading or typing speed.

## Five issues, ranked for a shared classroom
Each uses the pinned build above and fictional data. “Source verified” describes an implementation behavior independently visible in the pinned source, not a claim of an end-user reproduction. Runtime records and screenshots are listed separately.

|ID / severity|Steps → actual|Expected / recommended acceptance test|
|---|---|---|
|R1 · High · shared-device privacy|Start an assigned try as a fictional child, select an answer, advance, then refresh/return to the same link on the same PC. The existing start view renders the saved nickname, remaining time and **Continue your try** for the next person at the desk. Source: `src/student/Start.tsx:243–253`.|Opening a shared device shows a neutral class state. Child B cannot see A's alias, timer, answers or open try. A privately presenting their return credential resumes the same try and position. Check reload, back-forward cache, new tab and desk handoff.|
|R2 · High · result privacy|Complete the final permitted try and reopen the same link on the same device. The stored nickname is prefilled. When the final-try guard applies, **View last score on this device** discloses the score when expanded. This is narrower than claiming the whole result page is public. Source: `Start.tsx:123–129, 259–311`.|No prefilled prior identity or score on a shared device. A result requires the correct private learner session. Test completed, unfinished, new learner, typo and stale bookmark separately.|
|R3 · High · interrupted work|Start an attempt, return to entry, then choose **Not you? Change**. The dialog correctly warns that **Clear this device** removes the locally resumable try. A normal handoff and destructive forgetting are the same path. Source: `Start.tsx:328–342`. This does not mean the trainer's stored result is deleted.|Provide **Lock and switch** as a reversible default. B can start without removing A’s draft. A can return and continue the original attempt. Keep an explicit, separate forget-device control with the consequences stated.|
|R4 · Medium · join dead end|Independently observed on the deployed public root: “For students” is instructions; links go to sign-in for teachers. Without the right trainer link, no path leads to today's work.|A configured classroom's bookmark offers today's assignment and shows its class name before starting. Unknown or retired individual links must not silently open a different quiz. Unconfigured devices ask for the trainer's class bookmark rather than list schools or students.|
|R5 · Medium · identity ambiguity|The start view offers a made-up nickname plus optional class name/student ID. It warns to check saved names and notes that the ID is not a password. An attentive child can understand the instructions; a nickname, a remembered ID or knowing the room name does not verify whose score should be revealed. Source: `Start.tsx:259–302`.|Do not “fix” R1/R2 by asking for a nickname again. A lost-pass path should reveal no account existence or classroom roster. A trainer can privately reissue access without resetting attempt limits; an unverified return gets only separate practice or help.|

### Keep
No mandatory accounts or real names. Keep the no-friction direct assignment link, plain-language identity guidance, explicit destructive confirmation and visible attempt/timer rules. Preserve saved position, choice state, server marking and idempotent completion. Local clearing must not remove trainer records.

## Try the prototype
Open [index.html](index.html). Choose **Trainer demo** to see two clearly marked fictional slips. Copy one, return to the shelf, open today's assignment and enter the slip. Answer the one original trace question, then **Pause and lock**. A second slip opens a separate workspace; returning with the first restores its draft. Complete and reopen the result. **I lost my slip** never displays names or scores. Try the trainer's one/three-try, availability and feedback controls, an invalid individual link, and **Reset demo**. The known legacy demo link is `?quiz=demo-robot-route`.

**Trainer:** Pin the class bookmark once; choose the assignment and availability. Issue private slips individually, ideally in the school's existing materials. No compulsory account creation and no projection of slips. **Child:** Look for today's activity, unlock it privately, work, submit once or pause and lock. **Remember:** room and assignment are safe to show publicly; an opaque draft reference and version may be stored on a shared device, but names, scores and answers cannot be shown without private access.

### What is simulated
Two literal demo slips, one sample assignment, local session-scoped fictional records, mock marking and a toggle for scheduled/closed availability. The demo deliberately exposes its *fictional* slips in trainer mode and is **not an authentication system**. Session storage may be cleared or blocked; demo state is not a cross-device backup. The one-question demo shows 0/3-star endpoints; it is not evidence for fractional production thresholds. The full system must retain 1/2/3 stars at 50/75/100%, no daily cap, and one award per submitted attempt. The demo can run three distinct permitted perfect tries for nine stars; reopening the same result earns no more. No real screen reader, real child or physical mobile device was used.

### Required backend work, before promising this to a school
- Bind private, non-enumerable return credentials to a class, learner and assignment. Issue/revoke privately through authenticated trainers; allow an accessible typed alternative. A classroom roster is not an authentication screen.
- Validate existing trainer links directly, closed status and actual opening/closing timestamps server-side. Preserve already-started attempt policy and timers even during a handoff.
- Mark via the existing server and keep answers/explanations subject to original flags; never ship answer keys to the student. Preserve idempotent submissions, star ledger, actual attempt cap, ownership and trainer reporting.
- Define retention, inaccessible-storage recovery, expiry, educator reissue, and reconciliation of an offline unsubmitted draft. Lock rather than erase. Reload/background auto-lock is deliberately conservative; test whether instant background lock causes unreasonable churn when students briefly reference another tab.
- One limit of passes: any bearer can present one. Plan discreet physical distribution, replacement and accessible recovery; do not promise account-grade verification.

**Rejected:** a grid of recent nicknames or avatars (“tap your face”). Fast to demo, but it enumerates the class and makes opening another child's results easier. **Alternative worth keeping:** a reversible session lock on the existing start page without rolling out class spaces first.

## Five-minute classroom pilot
0:00 trainer opens the pre-pinned room and shows only the neutral shelf. 0:30 each table receives private slips without names on the projector. 1:00 pupils select today's assignment and enter their slip. 2:00 one pair deliberately swaps laptops: first pupil pauses and locks, second receives a blank workspace. 3:00 first pupil returns, resumes and submits; last score is visible privately. 4:00 try an intentionally wrong/lost slip and time the trainer's recovery. At 5:00 count independent joins, incorrect identifications and trainer interventions. If the wrong student can resume once, do not ship. No classroom effectiveness claim is made here.

## Rubric (design review, not user research)
|Max|Existing site|Studio Shelf prototype bridged to proposed backend|Evidence and uncertainty|
|---|---:|---:|---|
|Join 25|14|19|The current individual link is simpler if already available; the public root does not let pupils enter today's work. A shelf bookmark can be reused, but loses time when slips are lost.|
|Privacy 20|8|15|Pseudonyms and no accounts help baseline; shared aliases/resume/results limit it. Concept locks and separates two mock records; production verification/revocation are not proven.|
|Learning 15|12|9|Current site offers actual courses, skips, progress and optional explanations; the prototype demonstrates just one small feedback loop.|
|Trainer effort 15|11|9|Current links require redistribution. A shelf saves distributing per-quiz links but requires issuing, storing and recovering private passes.|
|Mobile/accessibility 15|10|11|Keyboard labels and responsive layout on concept; authority rests with measured test notes. No child, mobile hardware, assistive technology or physical paper scan/typing tests.|
|Implementation effort 10|10|4|Current is already built. Safe pass issuance, checking, privacy locking and expiry cost more than changing a button.|
|**Total**|**65/100**|**67/100**|Close overall, not a universal winner. Strongest reason is shared-room privacy; avoid the pass system for casual first-time personal practice.|

## Evidence identifiers
The baseline landing was manually observed on the public site: heading “Open your quiz link”; For students → numbered steps, with no actionable entry; links to teacher sign-in and Privacy. Local runtime and prototype runs are separately classified in the evidence matrix. No class roster, real records, credentials, production submissions or answer keys are included.

**Testing evidence:** [matrix and screenshots](TEST-MATRIX.md). The Windows fixture reached the correct assigned start (20 displayed from 74) but did not load a Functions worker to start Question 1. Current behavior R1–R3 is code-backed, not evidence of a live exploit or a real child’s data being disclosed. R4 is directly observed and R5 is a product-design concern supported by the actual form. Do not use the prototype's 8.456s scripted interval to estimate actual classroom join time.
