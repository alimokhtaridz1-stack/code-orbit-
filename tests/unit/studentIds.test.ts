import { describe, expect, it } from 'vitest';
import { alsoUnder, groupStudentIds, groupStudentIdText, sharedStudentIds, studentIdHistorySummary, studentIdLabel } from '../../src/data/studentIds';
import type { AttemptRecord } from '../../src/data/schema';

const rec = (id: string, startedAt: string): AttemptRecord => ({
  id, nickname: 'S03', nicknameKey: 's03', status: 'finished',
  startedAt: new Date(startedAt), questionCount: 2, sectionCounts: {},
});
const T1 = rec('a'.repeat(32), '2026-11-30T08:00:00Z');
const T2 = rec('b'.repeat(32), '2026-11-30T09:00:00Z');
const T3 = rec('c'.repeat(32), '2026-11-30T10:00:00Z');

describe('groupStudentIds', () => {
  it('gives the distinct IDs of a nickname, most recent try first', () => {
    const ids = new Map([[T1.id, '7B-14'], [T2.id, '7B-14'], [T3.id, '7B-15']]);
    expect(groupStudentIds([T1, T2, T3], ids)).toEqual(['7B-15', '7B-14']);
    // The order of the records given does not matter.
    expect(groupStudentIds([T3, T1, T2], ids)).toEqual(['7B-15', '7B-14']);
  });

  it('breaks a start-time tie by try ID, so the order is always the same', () => {
    const a = rec('a'.repeat(32), '2026-11-30T08:00:00Z');
    const b = rec('b'.repeat(32), '2026-11-30T08:00:00Z');
    const ids = new Map([[a.id, '7B-01'], [b.id, '7B-02']]);
    expect(groupStudentIds([a, b], ids)).toEqual(['7B-02', '7B-01']);
    expect(groupStudentIds([b, a], ids)).toEqual(['7B-02', '7B-01']);
  });

  it('tries without an ID add nothing, and no map means no IDs', () => {
    const ids = new Map([[T2.id, '7B-14']]);
    expect(groupStudentIds([T1, T2, T3], ids)).toEqual(['7B-14']);
    expect(groupStudentIds([T1, T2], undefined)).toEqual([]);
    expect(groupStudentIds([T1, T2], new Map())).toEqual([]);
    expect(groupStudentIds([], ids)).toEqual([]);
  });

  it('never takes an ID from another nickname\'s try', () => {
    const other = rec('d'.repeat(32), '2026-11-30T11:00:00Z');
    const ids = new Map([[other.id, '7B-99'], [T1.id, '7B-14']]);
    expect(groupStudentIds([T1, T2], ids)).toEqual(['7B-14']);
  });
});

describe('groupStudentIdText and studentIdLabel', () => {
  it('joins distinct IDs with "; " for one CSV cell, empty when none', () => {
    const ids = new Map([[T1.id, '7B-14'], [T3.id, '7B-15']]);
    expect(groupStudentIdText([T1, T3], ids)).toBe('7B-15; 7B-14');
    expect(groupStudentIdText([T1], undefined)).toBe('');
  });

  it('reads "Username: x" for one and "Usernames: x; y" for more, next to the nickname', () => {
    expect(studentIdLabel([T1], new Map([[T1.id, '7B-14']]))).toBe('Username: 7B-14');
    expect(studentIdLabel([T1, T3], new Map([[T1.id, '7B-14'], [T3.id, '7B-15']]))).toBe('Usernames: 7B-15; 7B-14');
    expect(studentIdLabel([T1], undefined)).toBe('');
  });
});

describe('sharedStudentIds', () => {
  const g = (nickname: string, records: AttemptRecord[]) => ({ nickname, records });
  it('finds a student ID used under two nicknames', () => {
    const ids = new Map([[T1.id, '7B-14'], [T3.id, '7B-14']]);
    const shared = sharedStudentIds([g('S03', [T1, T2]), g('s03-new', [T3])], ids);
    expect(shared.get('7B-14')).toEqual(['S03', 's03-new']);
  });
  it('an ID under one nickname only is not shared', () => {
    const ids = new Map([[T1.id, '7B-14'], [T2.id, '7B-15']]);
    expect(sharedStudentIds([g('S03', [T1, T2])], ids).size).toBe(0);
    expect(sharedStudentIds([g('S03', [T1])], undefined).size).toBe(0);
  });
  it('alsoUnder names the other nicknames sharing this group\'s IDs', () => {
    const ids = new Map([[T1.id, '7B-14'], [T3.id, '7B-14']]);
    const groups = [g('S03', [T1, T2]), g('s03-new', [T3])];
    const shared = sharedStudentIds(groups, ids);
    expect(alsoUnder(shared, groups[0]!.records, ids, 'S03')).toEqual(['s03-new']);
    expect(alsoUnder(shared, groups[1]!.records, ids, 's03-new')).toEqual(['S03']);
  });
});

describe('studentIdHistorySummary', () => {
  it('summarises matched tries: nicknames, counts, best and last active', () => {
    const a = { ...rec('a'.repeat(32), '2026-11-30T08:00:00Z'), nickname: 'S03', totalScore: 1 };
    const b = { ...rec('b'.repeat(32), '2026-11-30T09:00:00Z'), nickname: 's03-new', totalScore: 2 };
    const c = { ...rec('c'.repeat(32), '2026-11-30T10:00:00Z'), nickname: 'S03', status: 'started' as const };
    const s = studentIdHistorySummary([a, b, c]);
    expect(s.nicknames).toEqual(['S03', 's03-new']);
    expect(s.tries).toBe(3);
    expect(s.finished).toBe(2);
    expect(s.bestPercent).toBe(100);
    expect(s.lastActive).toBe(new Date('2026-11-30T10:00:00Z').getTime());
  });
  it('no finished tries means no best percent', () => {
    const c = { ...rec('c'.repeat(32), '2026-11-30T10:00:00Z'), status: 'started' as const };
    expect(studentIdHistorySummary([c]).bestPercent).toBeNull();
  });
  it('last active counts the finish time, like the nickname history', () => {
    const a = { ...rec('a'.repeat(32), '2026-11-30T08:00:00Z'), finishedAt: new Date('2026-11-30T08:20:00Z') };
    const b = { ...rec('b'.repeat(32), '2026-11-30T08:10:00Z'), status: 'started' as const };
    expect(studentIdHistorySummary([a, b]).lastActive).toBe(new Date('2026-11-30T08:20:00Z').getTime());
  });
  it('nickname order breaks a start-time tie by try ID, so it is always the same', () => {
    const a = { ...rec('a'.repeat(32), '2026-11-30T08:00:00Z'), nickname: 'first-fox' };
    const b = { ...rec('b'.repeat(32), '2026-11-30T08:00:00Z'), nickname: 'second-fox' };
    expect(studentIdHistorySummary([b, a]).nicknames).toEqual(['first-fox', 'second-fox']);
    expect(studentIdHistorySummary([a, b]).nicknames).toEqual(['first-fox', 'second-fox']);
  });
});
