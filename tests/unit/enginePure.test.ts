import { readdirSync, readFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The quiz server (functions/) bundles the engine in src/quiz, so the engine must not load Firebase or the
// browser data modules. Type-only imports are erased and allowed.
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
}

/** Forward slashes on every platform: Windows gives `src\quiz\templates\pen.ts`. */
const posix = (file: string): string => file.replaceAll('\\', '/');

/** True when `spec`, imported by `file` in src/quiz, points outside src/quiz. Folders inside src/quiz (templates/mix) count. */
function outsideEngine(file: string, spec: string): boolean {
  if (!spec.startsWith('.')) return true;
  const target = path.posix.normalize(path.posix.join(path.posix.dirname(posix(file)), spec));
  return !target.startsWith('src/quiz/');
}

describe('outsideEngine', () => {
  it('reads Windows and POSIX paths the same way', () => {
    for (const file of ['src/quiz/templates/pen.ts', 'src\\quiz\\templates\\pen.ts']) {
      expect(outsideEngine(file, '../choices')).toBe(false);
      expect(outsideEngine(file, './shared')).toBe(false);
      expect(outsideEngine(file, '../../data/x')).toBe(true);
      expect(outsideEngine(file, 'firebase/app')).toBe(true);
    }
    for (const file of ['src/quiz/attempt.ts', 'src\\quiz\\attempt.ts']) {
      expect(outsideEngine(file, './values')).toBe(false);
      expect(outsideEngine(file, '../data/x')).toBe(true);
    }
  });
});

describe('the quiz engine', () => {
  it('imports no package and no module outside src/quiz, except types', () => {
    const bad: string[] = [];
    for (const f of files(join('src', 'quiz'))) {
      for (const m of readFileSync(f, 'utf8').matchAll(/^\s*(import|export)\s+(type\s+)?[^'";]*?from\s+['"]([^'"]+)['"]/gm)) {
        const typeOnly = m[2] !== undefined;
        const spec = m[3]!;
        if (outsideEngine(f, spec) && !typeOnly) bad.push(`${posix(f)}: ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
