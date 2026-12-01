// Security review (2026-12-01): the quiz server's cost ceiling. With no sign-in and no App Check, anyone with the
// web address can call the quiz server, so these limits (and the budget alert in SETUP.md) cap the bill.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const source = readFileSync('functions/src/index.ts', 'utf8');
const option = (name: string): number => {
  const m = source.match(new RegExp(`\\b${name}:\\s*(\\d+)`));
  if (!m) throw new Error(`${name} is not set`);
  return Number(m[1]);
};

describe('quiz server cost limits', () => {
  it('runs at most 10 instances and none when idle', () => {
    expect(source).toContain('setGlobalOptions(');
    expect(option('maxInstances')).toBeGreaterThan(0);
    expect(option('maxInstances')).toBeLessThanOrEqual(10);
    expect(option('minInstances')).toBe(0);
  });

  it('every student function goes through the one checked callable (input checked by shape and size first)', () => {
    expect(source.match(/\bonCall\(/g)).toHaveLength(1);
    for (const name of ['startTry', 'resumeTry', 'checkAnswer', 'finishTry']) {
      expect(source).toMatch(new RegExp(`export const ${name} = callable\\(parse`));
    }
  });

  it('no function overrides the global limits', () => {
    expect(source.match(/maxInstances/g)).toHaveLength(1);
    expect(source).not.toMatch(/minInstances:\s*[1-9]/);
  });
});
