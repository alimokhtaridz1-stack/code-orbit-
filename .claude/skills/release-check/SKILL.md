---
name: release-check
description: Run the full Code Orbit checks and the hosting check, then tell the site owner in short plain words whether it is safe to deploy.
---

Run these in order from the repo root. Stop at the first failure and look at why.

1. `npm run check`
2. `npm run check:hosting`

Notes: the emulator test suites (`test:rules`, `test:data`, `test:functions`, `test:e2e`) are part of `npm run check` but may not run on every machine. If one cannot start, say so. The CI run named "Tests" on GitHub covers those suites, so look at its result for the same commit.

Never deploy. Never touch the real Firebase project.

Then give the site owner a short summary in plain words, no jargon:
- Pass or fail for each of the two checks.
- If something failed: what it was, in one or two sentences, and whether it needs the owner or Claude to fix.
- If all passed: "Everything passed. It is ready for you to deploy from Cloud Shell."
