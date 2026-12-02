// Shared helper for the Claude Code hooks: read the hook JSON from stdin.
export async function readInput() {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  try { return JSON.parse(text || '{}'); } catch { return {}; }
}
