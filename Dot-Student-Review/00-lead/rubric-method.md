# Common evaluation rubric (100 points)
All five experiences are evaluated as proposals for the same 15-student class and a returning child on a shared device. A working prototype is evidence for its visual and interaction affordances only, not proof of its production security, grading or latency. Existing app scores are based on observed emulator behaviour when available and source/landing otherwise. No real children participated.

| Criterion | Max | Anchor |
|---|---:|---|
| Ease of joining | 25 | One obvious entry, low manual input, school-laptop and phone path, clear class confirmation and recoverable errors. Count actions, not unsupported speed claims. |
| Student privacy | 20 | No required personal identity; no previous child's details on shared device; scoped and revocable access; generic unavailable/invalid states. Reduce scores for simulated safeguards without backend validation. |
| Learning and feedback | 15 | Useful feedback, weak-skill return, accessible explanatory content; respects trainer answer visibility and mode boundaries. |
| Trainer effort | 15 | One clear create/share workflow, predictable support path, no duplicate roster maintenance. |
| Mobile/accessibility | 15 | Responsive hierarchy, keyboard semantics/focus, labels, touch target and viewport evidence. No unsupported WCAG or real-device claims. |
| Engineering effort | 10 | Higher score means smaller, less risky implementation. Reuse existing server, preserve links and security/grading; lower for new state, storage/identity or concurrency. |

Scores are reasoned judgements, not population measurements. Where testing is blocked, mark it and lower confidence; do not convert untested criteria into an observed pass.
