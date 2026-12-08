// PreToolUse (Bash): block Firebase deploys and secret-setting. Exit 2 = blocked, the message goes to Claude.
// A command is blocked when it names firebase (firebase, firebase.cmd, firebase.js, firebase-tools) and a standalone
// deploy word follows later, even with flags or quotes between. A false alarm (for example echo "firebase deploy") is fine.
import { readInput } from './lib.mjs';

const FIREBASE_THEN_DEPLOY = /\bfirebase(?:-tools)?\b[^|;&\n]*?(?<![\w:.-])["']?(?:deploy|hosting:channel:deploy|functions:secrets:set)["']?(?![\w:.-])/i;
const ALWAYS = /hosting:channel:deploy|functions:secrets:set/i;

const input = await readInput();
const command = String(input.tool_input?.command ?? '');
if (FIREBASE_THEN_DEPLOY.test(command) || ALWAYS.test(command)) {
  console.error('Blocked: deploys and setting secrets are done by the site owner from Google Cloud Shell, never by Claude.');
  process.exit(2);
}
process.exit(0);
