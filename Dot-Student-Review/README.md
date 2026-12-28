# MyLogiBoard · DOT Student Review
**28 December 2026 | Review-only | 4 independent GPT-6.2 Astra agents, Ultra reasoning**  
Classroom join · independent practice · returning pupils · wildcard. Lead consolidated the four studies and reran selected fixtures. All designs are offline fictional simulations. No app source, Mix content, grading, permissions, production data or deployment was changed. No mandatory accounts were proposed.

## Executive summary
The current app has a good direct-link quiz route and effective minimal sign-in requirements. Its biggest design weakness is that the public front door does not offer a pupil any way to begin without a trainer link. Its most important privacy risk is the coupling of the previous child's stored nickname, local resume and result on a shared browser. These are distinct problems: adding a code or a pretty landing does not cure identity handoff.

**Choose Beacon for classroom access, with the privacy repair as a release gate. Choose Patch Bay for independent practice next, not as a classroom replacement.** Studio Shelf contains the strongest shared-device idea (neutral lock and private return) but adds operational overhead. Signal Studio is an original trainer-led experience that could be valuable for live workshops, but it is less convenient for everyday class entry or a child at home.

Open **[index.html](index.html)** locally after extracting the ZIP. Each clickable prototype includes a trainer demonstration, a return and failure path, and a reset. All four can be explored without a server, credentials, JavaScript framework or installation. Their sample grading/security is deliberately simulated and cannot be deployed as-is. Review the [test matrix](test-matrix.md) and [next steps](NEXT_STEPS.md) before approving a build.

## What to compare
|Concept|Entry|Returning student|Best use|Trade-off|
|---|---|---|---|---|
|Current|Teacher sends a direct quiz link; pupil enters a nickname.|Local remembered state and explicit change/clear controls.|Existing LMS/direct distribution.|No independent entry; local state can reveal prior identity or work.|
|[Beacon](01-classroom-join/index.html)|Six-character classroom code, optional QR, course + room confirmation.|Retain direct link and explicit return; demo reset.|15 children with projector, laptop and phone.|Alias guessing, collisions, expiry; real QR and server checks needed.|
|[Patch Bay](02-independent-practice/index.html)|Blox / Mix / Python workshop; choose a challenge level.|Topic-only bookmark, weak-concept follow-up without class attempt.|Self-directed learning with no trainer link.|Curated public content and clear separation from assigned tries; unsuitable for distributing an exact assignment.|
|[Studio Shelf](03-returning-students/index.html)|Neutral classroom bookmark, private return slip for today's work.|Lock/switch and unlock own in-progress or completed work.|Shared classroom devices and interrupted tries.|Pass distribution, reissue, bearer risk and backend complexity.|
|[Signal Studio](04-wild-card/prototype/index.html)|Trainer-led pulse/activity on previously paired school stations, no join code as primary path.|Neutral station after handoff, recover while a round is open; existing direct link for graded assignment.|Facilitated group activity / interactive lesson breaks.|Live discovery, capacity, facilitator sequencing and reconnection need engineering.|

## Lead comparison — common rubric, 100 points
All concepts are judged against the same mixed school/independent scenario. This is an evidence-based design judgement, **not** a child study, market survey, deployed UX benchmark or security certification. The agents' individual scores in their reports use their own specialist lens; the lead scores below deliberately normalize assumptions. [Common rubric anchors](00-lead/rubric-method.md).

|Experience|Joining /25|Privacy /20|Learning /15|Trainer /15|Mobile /15|Implementation /10|Total|
|---|---:|---:|---:|---:|---:|---:|---:|
|Current|12|8|12|11|10|10|63|
|Beacon|22|14|11|13|13|6|79|
|Patch Bay|18|16|14|12|13|7|80|
|Studio Shelf|18|17|10|9|12|4|70|
|Signal Studio|17|15|12|9|13|4|70|

**Reasoning by column:**
- **Current 63.** Direct link opens the correct class with only a nickname and Start. It receives credit for actual deployed architecture, learning features, no mandatory account and trainer controls. However, every agent independently saw no actionable student entry on the public root. Pseudonyms help but the saved-name/resume and last-score source paths weaken shared-device confidentiality. Mobile score is provisional pending the full requested interaction regression. Existing architecture earns full effort credit.
- **Beacon 79.** Two entry paths, recognizable code, confirmation before starting and explicit invalid/closed states make classroom joining the strongest. The measured demo control sizes and five responsive widths support the mobile score. Optional physical QR is not validated; code is not identity and neither throttling nor production privacy safeguards were exercised, so no full points. Trainer effort falls for projector distribution, slightly increases for issuing/rotating aliases.
- **Patch Bay 80.** Highest overall because it uniquely unlocks no-link independent learning and demonstrates targeted weak-skill repetition and a topic-only return. It is not the class winner: a pupil should not choose a track when the teacher has assigned a specific quiz. Secure public content curation, appropriate Blox visuals, age/language testing and grading separation still cost real time.
- **Studio Shelf 70.** Explicit private return, neutral lock, two isolated simulated identities, restored draft and 9-star/blocked-fourth-try demo are meaningful improvements. Score does not assume fictional slips are secure actual identity. Additional trainer pass issuance and recovery, retention rules and backend state reconciliation reduce ease and effort.
- **Signal Studio 70.** Engaging coordinated class pulses, visible group progress without names and recovery from a lost connection distinguish the concept. Real classrooms may have mixed pace, overlapping sessions and unreliable networks. Its local prototype cannot prove discovery safety or live synchronization. Keep teacher-led sessions optional, not mandatory.

### Ranking interpretation
The one-point overall difference between Patch Bay and Beacon is not statistically meaningful. **Classroom MVP = Beacon** because it preserves the exact intended assignment and makes sharing it easier. **Independent practice = Patch Bay** because it needs no class, no personal identity and no class records. **Shared computers = take Studio Shelf's lock/switch interaction first**, before building full pass-based persistent class spaces. **Signal Studio = candidate for a controlled facilitator-led pilot**, later.

## Independent reports
- [01 Beacon report](01-classroom-join/REPORT.md)
- [02 Patch Bay report](02-independent-practice/report.md)
- [03 Studio Shelf report](03-returning-students/REPORT.md)
- [04 Signal Studio report](04-wild-card/REPORT.md)
- [Source observations from lead](00-lead/source-notes.md)
- [QA coverage and gaps](test-matrix.md)

## Environment, scope, and evidence quality
Verified checkout: `b56902237301457b1062ccba85d044ae0f123c5b` (GitHub main when review began). Public reference: [mylogiboard.web.app](https://mylogiboard.web.app). Live public landing was opened read-only before designing; no live quiz data was entered. Live HTML/asset date does not prove byte identity to main. Interactive quiz tests were attempted only in isolated disposable checkouts, Firebase emulator project `demo-code-orbit` and fictional data. Synthetic tests used separate Playwright contexts and randomly generated quiz IDs. Cloud browser installation initially failed; a verified Chrome-for-Testing headless runtime was later available. A Windows fallback replicated the three independent start-screen harnesses, but concurrent local Functions workers failed to initialize safely, so first-question timings from those runs were not reported. This is an environment blocker, not a live product defect. A fresh cloud Firestore-only read run verified both 20-of-74 and 74-of-74 start counts, all five start layouts, keyboard focus, and generic invalid/closed/expired plus separate future states. Local Functions startup/IPC failures still blocked actual post-Start quiz play. Each reviewer inspected the public landing and pinned source before designing; the full deep emulator walkthrough lagged prototype work because of harness restrictions. Other emulator results are classified individually in the matrix.

Evidence labels: **OBSERVED** browser observation; **UNIT** isolated function assertion; **SOURCE** reading or existing test specification, not executed proof; **DEMO** fictional prototype interaction; **BLOCKED** environment or unperformed scenario; **PROPOSAL** risk or acceptance requirement, not a reproduced bug. Screenshots are headless/browser viewport emulations; no real-device, real-child, physical QR-camera or screen-reader claims. The public branch includes only review files; no real records, passwords, tokens, credentials or production answer keys were added.

## Open the package
Download and extract the complete ZIP, preserving the folder structure. Double-click `Dot-Student-Review/index.html`. Use keyboard and mouse, try mobile emulation in browser devtools, and reset each demo after an exploration. GitHub renders source, not an executed HTML prototype. Use the extracted package for a clickable experience.

## Owner's three decisions
1. Approve Beacon as the classroom-first MVP while keeping existing links?
2. Make shared-device privacy a release gate?
3. Prototype and validate Patch Bay as a separate independent-practice lane after classroom pilot?

For exact sequence, acceptance criteria and a first-five-minute classroom plan, see [NEXT_STEPS.md](NEXT_STEPS.md). No production implementation is part of this review.

## Visual direction critique
All four favor calm, restrained classroom interfaces with comparable dark-green and paper-like palettes. Their flows are distinct; their visual palettes are not four different brands. This is a purposeful interaction comparison, not a finished branding recommendation. The current playful colors and simple quiz hierarchy have value for younger children. In a future child pilot, test bigger visual prompts, age-appropriate icons and one primary action rather than assuming an adult editorial aesthetic is automatically best.
