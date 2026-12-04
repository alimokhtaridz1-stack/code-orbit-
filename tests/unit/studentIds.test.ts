import { describe, expect, it } from 'vitest';
import { groupStudentIds, groupStudentIdText, studentIdLabel } from '../../src/data/studentIds';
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

  it('reads "ID: x" for one and "IDs: x; y" for more, next to the nickname', () => {
    expect(studentIdLabel([T1], new Map([[T1.id, '7B-14']]))).toBe('ID: 7B-14');
    expect(studentIdLabel([T1, T3], new Map([[T1.id, '7B-14'], [T3.id, '7B-15']]))).toBe('IDs: 7B-15; 7B-14');
    expect(studentIdLabel([T1], undefined)).toBe('');
  });
});
