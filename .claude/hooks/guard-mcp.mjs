// PreToolUse (mcp__firebase__.*): allow only the read-only Firebase MCP tools. Exit 2 = blocked.
// Keep this list the same as the --tools list in .mcp.json.
import { readInput } from './lib.mjs';

const READ_ONLY = new Set([
  'firestore_query_collection',
  'auth_get_users',
  'firebase_get_security_rules',
  'firebase_validate_security_rules',
  'firebase_get_environment',
  'firebase_get_project',
]);

const input = await readInput();
const tool = String(input.tool_name ?? '');
const short = tool.replace(/^mcp__firebase__/, '');
if (tool.startsWith('mcp__firebase__') && !READ_ONLY.has(short)) {
  console.error(`Blocked: ${short} is not a read-only Firebase tool. Only reading is allowed (emulator or read-only use), never deploys or changes.`);
  process.exit(2);
}
process.exit(0);
