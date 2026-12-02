// PostToolUse (Edit|Write|MultiEdit): after a .ts/.tsx edit in src, functions/src, tests or scripts, run the type check.
// Exit 2 with the output when it fails, so Claude sees the errors.
import { spawnSync } from 'node:child_process';
import { relative, resolve, isAbsolute } from 'node:path';
import { readInput } from './lib.mjs';

const input = await readInput();
const file = String(input.tool_input?.file_path ?? '');
if (!/\.tsx?$/.test(file)) process.exit(0);
const root = resolve(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
const rel = (isAbsolute(file) ? relative(root, file) : file).replace(/\\/g, '/');
if (!/^(src|functions\/src|tests|scripts)\//.test(rel)) process.exit(0);

const result = spawnSync('npm run typecheck', { cwd: root, shell: true, encoding: 'utf8' });
if (result.status !== 0) {
  console.error(`Type check failed after editing ${rel}:\n${(result.stdout ?? '') + (result.stderr ?? '')}`.slice(0, 4000));
  process.exit(2);
}
process.exit(0);
