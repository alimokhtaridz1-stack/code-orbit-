# Next steps — a classroom-first MVP

**Recommendation: Beacon, with a shared-device safety fix before any wider release.** The first MVP adds one expiring class alias and QR to the existing trainer link. It does not replace the direct link, quiz engine, course banks or marking. Patch Bay is the next design experiment for children with no assignment. Studio Shelf has a compelling privacy model, but full class spaces and return credentials are a higher-cost release. Signal Studio is a workshop experiment, not the everyday entry requirement.

## Fix now (small, high-value changes; no changes made by this review)
1. Put a clear student action on the public landing, and make staff sign-in visibly secondary. Keep a useful "Where do I get my link/code?" recovery instruction. The current page is a dead end when a pupil knows only the URL.
2. Address shared-device handoffs before offering more public access. Add a neutral switch/lock entry, do not prefill the previous child's identity or reveal their prior result; distinguish reversible lock from forget-this-device. Don't rely on nicknames/student IDs as credentials. Validate privacy using two fictional learners in two isolated contexts; verify the wrong learner cannot open a draft or score. Do not delete a teacher record when forgetting local state.
3. Update trainer documentation: both modes 1 star at 50%, 2 at 75%, 3 at 100%; no daily cap; no award for resubmission of the same attempt. Keep the question pool private and show only assigned count. Test 4/10, 5/10, 3/4, perfect, three distinct perfect attempts (9), and repeated finish (still 9).
4. Improve focus order, clear status announcements, and meaningful errors before styling. Provide at least comfortable touch targets; verify at all five required viewports, 200% zoom and on real school hardware with assistive tech.

## Prototype and validate next
- **MVP alias service:** Authenticated trainer issues a random, non-sequential expiring alias scoped to one quiz. Prefer a visually legible alphabet, a six-character code initially, rate-limited generic lookup, school-wide concurrency testing and a server-generated first-party HTTPS QR. Code is a locator, not student authentication. Display quiz/course and a non-identifying room marker before consuming a try. No open class directory/roster. Existing direct links keep working. Closing the quiz blocks every route; expiring an alias alone does not close an otherwise valid original link. A revoked alias cannot start a new session; interrupted allowed attempts follow existing server policy. Never put answers or full pool size in public responses.
- **Trainer workflow:** One action to show code + QR; direct-link share stays available. The projector shows code/title/marker, not student results or a dashboard. Validate practical legibility from classroom seats and real QR camera use. Collect only aggregate join counts, not new persistent tracking.
- **Patch Bay experiment:** Blox, Mix, Python are recognizable starting formats, not exact course levels. Validate level vocabulary with children; auto-suggest level from a short skills question or staff choice if needed. Select a separately authorized, authored practice collection; do not repurpose private trainer content. Separate practice progress and stars from assigned grades and ranking. No mandatory sign-in; no shared-device disclosure.
- **Engineering gates:** Release only after all critical regression cases in the matrix pass against a correctly warmed isolated emulator. Recheck production build identifier, run existing tests, add alias expiry/lookup/latecomer, privacy/session and concurrent settlement tests. Start with a single opt-in class using synthetic test accounts and teacher supervision, then test real children only with appropriate school/parent authorization.

## First five minutes (illustrative, not measured)
| Minute | Trainer | Student | Failure recovery |
|---|---|---|---|
| 0–1 | Open the quiz, choose display code/QR. Project title + marker. | Open existing link from LMS or visit the site and type code. | QR unavailable? Type the code. Link already provided? Skip code. |
| 1–2 | Read code aloud; confirm room marker. | Verify course and lesson; nickname only. | Wrong class? Back out before an attempt is consumed. |
| 2–3 | Observe who needs help; no public roster. | Begin first question; answer or skip. | Expired alias? Teacher refreshes display; no bypass of closed/expired quiz. |
| 3–4 | Assist one child who switches devices. | Use explicit lock or existing verified resume path; do not reveal prior child's state. | Lost access? Neutral recovery with teacher, no guessing. |
| 4–5 | Count successful joins and interventions. | Continue or review the allowed feedback. | Network drop: retain permitted attempt state; retry same submission idempotently, no extra stars. |

Measure elapsed time to question one, number of teacher interventions, wrong-class starts, privacy disclosures, and failed starts. Proposed pilot target: >=13/15 join within two minutes without individual assistance, zero wrong-class attempts or privacy leaks. This is a success criterion, not a claim about current performance.

## Defer
Full cross-device learner identity/roster, returning class spaces for all schools, always-on room broadcast, public rankings as an engagement tactic, new question-engine implementation, gamification changes and marketing. Class spaces and broadcasts may make sense selectively, but mandate more staff operations and abuse testing.

## Owner decisions (only three)
1. Approve the classroom-first Beacon MVP, keeping current links as equal entry routes?
2. Approve shared-device privacy as a release blocker, even if it delays class-code launch?
3. Approve Patch Bay as the next standalone-practice experiment using a separate curated question set, after the classroom pilot?

No answer to these decisions is necessary to explore the four offline prototypes. Nothing has been implemented or deployed.
