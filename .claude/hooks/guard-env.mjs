// PreToolUse (Edit|Write|MultiEdit): block edits to .env* files and .secret.local. Exit 2 = blocked.
import { readInput } from './lib.mjs';

const input = await readInput();
const file = String(input.tool_input?.file_path ?? '').replace(/\\/g, '/');
const name = file.split('/').pop() ?? '';
if (name.startsWith('.env') || name === '.secret.local' || name.endsWith('.secret.local')) {
  console.error(`Blocked: ${name} holds settings or secrets and is not edited by Claude. The site owner changes it by hand.`);
  process.exit(2);
}
process.exit(0);
