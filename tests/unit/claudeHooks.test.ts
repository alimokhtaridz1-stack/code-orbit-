import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The Claude Code hooks in .claude/hooks read the hook JSON from stdin and exit 2 to block.
function run(script: string, toolInput: Record<string, unknown>) {
  const r = spawnSync(process.execPath, [resolve('.claude/hooks', script)], {
    input: JSON.stringify({ tool_input: toolInput }), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: resolve('.') },
  });
  return { code: r.status, err: r.stderr };
}

describe('guard-bash hook', () => {
  it.each(['firebase deploy', 'npx firebase deploy --only hosting', 'npx firebase hosting:channel:deploy x', 'firebase functions:secrets:set KEY', 'cd a && firebase   deploy'])('blocks %s', (command) => {
    const r = run('guard-bash.mjs', { command });
    expect(r.code).toBe(2);
    expect(r.err).toContain('Blocked');
  });
  it.each(['npm run check', 'git status', 'npx firebase emulators:exec --project demo-code-orbit x'])('allows %s', (command) => {
    expect(run('guard-bash.mjs', { command }).code).toBe(0);
  });
});

describe('guard-env hook', () => {
  it.each(['/r/.env', '/r/.env.production.local', '/r/functions/.env.demo', 'C:\\r\\functions\\.env', '/r/.secret.local'])('blocks %s', (file_path) => {
    expect(run('guard-env.mjs', { file_path }).code).toBe(2);
  });
  it.each(['/r/src/main.ts', '/r/functions/src/index.ts', '/r/README.md'])('allows %s', (file_path) => {
    expect(run('guard-env.mjs', { file_path }).code).toBe(0);
  });
});

describe('typecheck hook', () => {
  it('skips files that are not TypeScript or are outside the source folders', () => {
    expect(run('typecheck.mjs', { file_path: resolve('README.md') }).code).toBe(0);
    expect(run('typecheck.mjs', { file_path: resolve('vite.config.ts') }).code).toBe(0);
  });
});
