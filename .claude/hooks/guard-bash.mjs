// PreToolUse (Bash): block deploys and secret-setting. Exit 2 = blocked, the message goes to Claude.
import { readInput } from './lib.mjs';

const BLOCKED = [/firebase(?:-tools)?(?:@\S+)?\s+deploy\b/i, /firebase(?:-tools)?(?:@\S+)?\s+hosting:channel:deploy\b/i, /functions:secrets:set\b/i];

const input = await readInput();
const command = String(input.tool_input?.command ?? '').replace(/\s+/g, ' ');
if (BLOCKED.some((re) => re.test(command)) || /\bfirebase deploy\b|hosting:channel:deploy|functions:secrets:set/i.test(command)) {
  console.error('Blocked: deploys and setting secrets are done by the site owner from Google Cloud Shell, never by Claude.');
  process.exit(2);
}
process.exit(0);
