import { describe, expect, it } from 'vitest';
import { needsFullWidth, SIDE_CODE_CHARS, SIDE_OUT_CHARS } from '../../../src/ui/Question';
import type { CodeDisplay } from '../../../src/quiz/types';

const py = (...lines: string[]): CodeDisplay => ({
  style: 'python',
  scripts: [lines.map((text) => ({ kind: 'block' as const, role: 'step' as const, text }))],
});

describe('Python code beside or above the choices', () => {
  it('keeps short code beside short choices', () => {
    expect(needsFullWidth({ code: py('x = 5', 'print(x)'), choices: [{ text: '5', out: true }] })).toBe(false);
  });

  it('puts code above the choices when a line would scroll sideways', () => {
    const long = 'print("Felix", "plays", "football", sep="*")';
    expect(long.length).toBeGreaterThan(SIDE_CODE_CHARS);
    expect(needsFullWidth({ code: py(long), choices: [{ text: 'a', out: true }] })).toBe(true);
  });

  it('puts code above the choices when a printed line would wrap', () => {
    const out = 'In 2 years name will be age + 2';
    expect(out.length).toBeGreaterThan(SIDE_OUT_CHARS);
    expect(needsFullWidth({ code: py('x = 1'), choices: [{ text: out, out: true }] })).toBe(true);
    // Each printed line is measured on its own.
    expect(needsFullWidth({ code: py('x = 1'), choices: [{ text: 'Too big\nToo small', out: true }] })).toBe(false);
  });

  it('never changes block code or plain-text choices', () => {
    const blox: CodeDisplay = { style: 'blox', scripts: [[{ kind: 'block', role: 'motion', text: 'x'.repeat(80) }]] };
    expect(needsFullWidth({ code: blox, choices: [{ text: 'y'.repeat(80), out: true }] })).toBe(false);
    expect(needsFullWidth({ code: py('x = 1'), choices: [{ text: 'Yes: a line inside the if needs spaces in front' }] })).toBe(false);
  });
});
