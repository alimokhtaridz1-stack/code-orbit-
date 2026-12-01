import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The quiz server (functions/) bundles the engine in src/quiz, so the engine must not load Firebase or the
// browser data modules. Type-only imports are erased and allowed.
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
}

describe('the quiz engine', () => {
  it('imports no package and no module outside src/quiz, except types', () => {
    const bad: string[] = [];
    for (const f of files('src/quiz')) {
      for (const m of readFileSync(f, 'utf8').matchAll(/^\s*(import|export)\s+(type\s+)?[^'";]*?from\s+['"]([^'"]+)['"]/gm)) {
        const typeOnly = m[2] !== undefined;
        const spec = m[3]!;
        const outside = !spec.startsWith('.') || (spec.startsWith('../') && !f.includes('/templates/')) || spec.startsWith('../../');
        if (outside && !typeOnly) bad.push(`${f}: ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
