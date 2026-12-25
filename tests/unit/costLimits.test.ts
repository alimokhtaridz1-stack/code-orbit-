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
    // The other three onCalls are homework, the teacher code and addStarterCourses (signed-in teachers only): see the next test.
    expect(source.match(/\bonCall\(/g)).toHaveLength(4);
    expect(source).toContain('homework = onCall({ cors:true, maxInstances:4 },homeworkRequest)');
    for (const name of ['startTry', 'resumeTry', 'checkAnswer', 'finishTry']) {
      expect(source).toMatch(new RegExp(`export const ${name} = callable\\(parse`));
    }
  });

  it('no function raises the global limits; the daily cleanup runs one copy at a time', () => {
    expect(source.match(/maxInstances/g)).toHaveLength(6);
    expect(source).toMatch(/purgeHomework = onSchedule\(\{[^}]*maxInstances: 1, timeoutSeconds:540/);
    // addStarterCourses: at most 2 copies, no secrets, takes no input.
    const starters = source.slice(source.indexOf('export const addStarterCourses = onCall('));
    expect(starters).toMatch(/^export const addStarterCourses = onCall\(\{[^}]*\bmaxInstances: 2 \}/);
    // The teacher code: at most 2 copies, and the only function that can read the code.
    const code = source.slice(source.indexOf('export const redeemTeacherCode = onCall('));
    expect(code).toMatch(/^export const redeemTeacherCode = onCall\(\s*\{[^}]*\bmaxInstances: 2,[^}]*secrets: \[TEACHER_INVITE_CODE\]/);
    expect(source.match(/defineSecret\(/g)).toHaveLength(1);
    expect(source.match(/TEACHER_INVITE_CODE\.value\(\)/g)).toHaveLength(1); // read once, inside redeemTeacherCode
    expect(code).toContain('TEACHER_INVITE_CODE.value()');
    expect(source).not.toMatch(/minInstances:\s*[1-9]/);
    const cleanup = source.slice(source.indexOf('export const cleanupOldTries = onSchedule('));
    expect(cleanup).toMatch(/^export const cleanupOldTries = onSchedule\(\{[^}]*\bmaxInstances: 1,/);
    expect(cleanup).toMatch(/^export const cleanupOldTries = onSchedule\(\{[^}]*\btimeoutSeconds: (\d+),/);
    const timeout = Number(/\btimeoutSeconds: (\d+)/.exec(cleanup)![1]);
    expect(timeout).toBeGreaterThanOrEqual(60);
    expect(timeout).toBeLessThanOrEqual(540);
  });

  it('the daily cleanup runs once a day at night in the UAE, in the functions region unless SCHEDULE_REGION is set', () => {
    const cleanup = source.slice(source.indexOf('export const cleanupOldTries = onSchedule('));
    expect(cleanup).toMatch(/^export const cleanupOldTries = onSchedule\(\{[^}]*\bschedule: '0 3 \* \* \*',/);
    expect(cleanup).toMatch(/^export const cleanupOldTries = onSchedule\(\{[^}]*\btimeZone: 'Asia\/Dubai',/);
    expect(cleanup).toMatch(/^export const cleanupOldTries = onSchedule\(\{[^}]*\bregion: SCHEDULE_REGION,/);
    expect(source).toContain("const SCHEDULE_REGION = process.env.SCHEDULE_REGION || FUNCTIONS_REGION;");
    expect(source.match(/\bonSchedule\(/g)).toHaveLength(2);
    expect(source).toContain("purgeHomework = onSchedule({ schedule:'30 3 * * *', timeZone:'Asia/Dubai', region:SCHEDULE_REGION");
  });
});
