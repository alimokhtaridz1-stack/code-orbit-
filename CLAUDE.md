# Code Orbit: rules for Claude

This repo is PUBLIC. Keep it free of secrets and personal data.

- Answers are never sent to the browser. Marking happens in Cloud Functions.
- The owner's email and any personal data never go in this repo. The privacy contact lives only in the local `.env.production.local`.
- Tests use the fake project `demo-code-orbit` and the emulators only. Never touch the real Firebase project.
- A push to `main` publishes the site after the tests pass. Only the main build thread pushes `main`.
- `npm run check` runs everything. `npm run check:hosting` checks the hosting config.
- Deploys are done by the site owner from Google Cloud Shell, never by Claude. Hooks in `.claude/hooks` block `firebase deploy`, `firebase hosting:channel:deploy`, `functions:secrets:set` and edits to `.env*` and `.secret.local`.
- Never loosen `firestore.rules` without the owner's decision.
- Keep "Unofficial practice quiz. Not made or approved by Logiscool." exactly as written.
- Do not commit `docs/superpowers/` or `.superpowers/`.

## Tools in this folder

- `.mcp.json` has two MCP servers: `firebase` and `context7` (library docs). The Firebase one is started with an explicit read-only tool list (query Firestore, read users, read and validate rules, read project info). Deploy, login, init, create and user-changing tools are not loaded, are denied in `.claude/settings.json`, and are blocked by a hook. Use it only against the emulator or for reading. Never use it to deploy or change real data.
- `/release-check` runs the checks and tells the owner the result in plain words.
- The `rules-functions-reviewer` agent reviews changes to `firestore.rules` and `functions/src`. It never edits.
