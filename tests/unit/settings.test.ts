import { describe, expect, it } from 'vitest';
import { availability, defaultSettings, validateSettings, type QuizSettings } from '../../src/quiz/settings';

const NOW = 1_800_000_000_000;
const ok = (over: Partial<QuizSettings> = {}): QuizSettings => ({ ...defaultSettings(28, NOW), ...over });
const paths = (s: QuizSettings) => validateSettings(s, NOW).map((e) => e.path);

describe('settings', () => {
  it('default time comes from the questions per try: 28 questions give 20 per try and 40 minutes', () => {
    expect(defaultSettings(28, NOW)).toEqual({
      opensAt: null, closesAt: null, tryLimit: 0, shuffle: true, showAnswers: true, timeLimitMinutes: 40,
    });
    expect(defaultSettings(6, NOW).timeLimitMinutes).toBe(10);
    expect(defaultSettings(60, NOW).timeLimitMinutes).toBe(40);
    expect(validateSettings(defaultSettings(28, NOW), NOW)).toEqual([]);
  });
  it('rejects closes before opens', () => {
    expect(paths(ok({ opensAt: NOW + 2000, closesAt: NOW + 1000 }))).toContain('closesAt');
    expect(paths(ok({ opensAt: NOW + 1000, closesAt: NOW + 1000 }))).toContain('closesAt');
    expect(paths(ok({ opensAt: NOW + 1000, closesAt: NOW + 2000 }))).toEqual([]);
  });
  it('rejects closes in the past', () => {
    expect(paths(ok({ closesAt: NOW - 1 }))).toContain('closesAt');
    expect(paths(ok({ closesAt: NOW }))).toContain('closesAt');
    expect(paths(ok({ closesAt: NOW + 1 }))).toEqual([]);
  });
  it('rejects time limit 7, 0, 125; accepts 5 and 120', () => {
    for (const t of [7, 0, 125]) expect(paths(ok({ timeLimitMinutes: t }))).toEqual(['timeLimitMinutes']);
    for (const t of [5, 120]) expect(paths(ok({ timeLimitMinutes: t }))).toEqual([]);
  });
  it('rejects tryLimit 4', () => {
    expect(paths(ok({ tryLimit: 4 as never }))).toEqual(['tryLimit']);
    for (const t of [0, 1, 2, 3, 5] as const) expect(paths(ok({ tryLimit: t }))).toEqual([]);
  });
  it('availability notYet / open / closed at the exact boundaries (opensAt inclusive, closesAt exclusive)', () => {
    const s = { opensAt: 1000, closesAt: 2000 };
    expect(availability(s, 999)).toBe('notYet');
    expect(availability(s, 1000)).toBe('open');
    expect(availability(s, 1999)).toBe('open');
    expect(availability(s, 2000)).toBe('closed');
    expect(availability({ opensAt: null, closesAt: null }, 5)).toBe('open');
  });
});
