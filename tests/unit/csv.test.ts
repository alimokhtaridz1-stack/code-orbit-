import { describe, expect, it } from 'vitest';
import { csvCell, csvFileName, nicknamesCsv, triesCsv } from '../../src/data/csv';
import { summarizeResults } from '../../src/data/results';
import type { AttemptRecord } from '../../src/data/schema';

const BOM = '﻿';
const sections = [{ id: 's1', name: 'Loops' }, { id: 's2', name: 'Variables' }];
const rec = (o: Partial<AttemptRecord>): AttemptRecord => ({
  id: 'a', nickname: 'Ali', nicknameKey: 'ali', status: 'started',
  startedAt: new Date('2026-11-30T08:00:00.123Z'), questionCount: 2, sectionCounts: { s1: 1, s2: 1 }, ...o,
});

describe('csvCell', () => {
  it('quotes every cell and doubles quotes', () => {
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell('plain')).toBe('"plain"');
    expect(csvCell(5)).toBe('"5"');
    expect(csvCell(null)).toBe('""');
  });
  it('neutralises formulas', () => {
    for (const c of ['=', '+', '-', '@', '\t', '\r']) expect(csvCell(`${c}1+1`)).toBe(`"'${c}1+1"`);
    expect(csvCell('a=1')).toBe('"a=1"');
  });
  it('negative numbers from the app stay numbers', () => {
    expect(csvCell(-3)).toBe('"-3"');
  });
});

describe('triesCsv', () => {
  const finished = rec({
    id: 'b', status: 'finished', finishedAt: new Date('2026-11-30T08:10:05.900Z'), totalScore: 1,
    sectionScores: { s1: 1, s2: 0 }, secondsUsed: 605, endedBy: 'timer', questionResults: [1, 0],
  });
  const open = rec({ id: 'c', startedAt: new Date('2026-11-30T09:00:00Z') });
  const csv = triesCsv('Quiz', sections, ['Q "one"', '=Q2'], [finished, open], 'Asia/Dubai');
  const lines = csv.slice(1).split('\r\n');

  it('keeps Arabic with a BOM and ends lines with CRLF', () => {
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
    const ar = triesCsv('Q', sections, [], [rec({ nickname: 'علي', startedAt: new Date(0) })], 'UTC');
    expect(ar).toContain('"علي"');
  });
  it('has one column per section and per question, blanks for unfinished', () => {
    expect(lines[0]).toBe(
      '"Nickname","Logiscool username","Try","Status","Started","Finished","Time used (minutes)","Finish reason","Total","Percentage","Late","Stars","Loops","Variables","Q ""one""","\'=Q2"',
    );
    expect(lines[1]).toContain('"Ali","","1","finished"');
    expect(lines[1]!.endsWith('"1","0"')).toBe(true);
    expect(lines[2]).toBe('"Ali","","2","started","2026-11-30T13:00:00","","","","","","","","","","",""');
  });
  it('dates are local ISO without milliseconds', () => {
    expect(lines[1]).toContain('"2026-11-30T12:00:00","2026-11-30T12:10:05"');
    expect(triesCsv('Q', [], [], [finished], 'UTC')).toContain('"2026-11-30T08:00:00"');
  });
  it('gives time, reason and percentage', () => {
    expect(lines[1]).toContain('"10.1","timer","1","50"');
  });
  it('with the time limit and now, says in progress, unfinished, finished late, and gives stars', () => {
    const late = rec({
      id: 'l', status: 'finished', startedAt: new Date('2026-11-30T08:00:00Z'), finishedAt: new Date('2026-11-30T08:40:00Z'),
      totalScore: 2, sectionScores: { s1: 1, s2: 1 }, secondsUsed: 600, endedBy: 'student', questionResults: [1, 1], stars: 3,
    });
    const recent = rec({ id: 'm', nickname: 'Sam', nicknameKey: 'sam', startedAt: new Date('2026-11-30T09:50:00Z') });
    const old = rec({ id: 'n', nickname: 'Sam', nicknameKey: 'sam', startedAt: new Date('2026-11-30T09:00:00Z') });
    const t = triesCsv('Q', sections, [], [late, old, recent], 'UTC', { limitMinutes: 10, now: new Date('2026-11-30T10:00:00Z') });
    const rows = t.slice(1).split('\r\n');
    expect(rows[1]).toContain('"Ali","","1","finished","2026-11-30T08:00:00","2026-11-30T08:40:00","10","student","2","100","yes","3"');
    expect(rows[2]).toContain('"Sam","","1","unfinished"');
    expect(rows[3]).toContain('"Sam","","2","in progress"');
  });
  it('neutralises hostile nicknames', () => {
    const t = triesCsv('Q', [], [], [rec({ nickname: '=HYPERLINK("x")' })], 'UTC');
    expect(t).toContain('"\'=HYPERLINK(""x"")"');
  });
});

describe('nicknamesCsv', () => {
  it('has one row per nickname', () => {
    const f = rec({ status: 'finished', totalScore: 2, sectionScores: { s1: 1, s2: 1 }, finishedAt: new Date(1000), stars: 2 });
    const g = rec({ id: 'z', nickname: 'Sam', nicknameKey: 'sam', status: 'finished', totalScore: 1, sectionScores: { s1: 0, s2: 1 }, finishedAt: new Date(2000) });
    const s = summarizeResults([f, g], ['s1', 's2'], 30, new Date('2030-01-01'));
    const lines = nicknamesCsv(s, sections).slice(1).split('\r\n');
    expect(lines[0]).toBe('"Nickname","Logiscool username","Tries","Finished","Unfinished","In progress","Best","Latest","Needs practice","Stars","Last active"');
    expect(lines).toHaveLength(4);
    expect(lines.some((l) => l.startsWith('"Sam","","1","1","0","0","1","1","Loops","0"'))).toBe(true);
    expect(lines.some((l) => l.startsWith('"Ali","","1","1","0","0","2","2","none","2"'))).toBe(true);
  });
});

describe('student IDs in the teacher CSVs', () => {
  const older = rec({
    id: 'b', status: 'finished', finishedAt: new Date('2026-11-30T08:10:05.900Z'), totalScore: 1,
    sectionScores: { s1: 1, s2: 0 }, secondsUsed: 605, endedBy: 'timer', questionResults: [1, 0],
  });
  const newer = rec({
    id: 'c', startedAt: new Date('2026-11-30T09:00:00Z'), status: 'finished', finishedAt: new Date('2026-11-30T09:05:00Z'),
    totalScore: 2, sectionScores: { s1: 1, s2: 1 }, secondsUsed: 300, endedBy: 'student', questionResults: [1, 1],
  });
  const noId = rec({ id: 'd', nickname: 'Sam', nicknameKey: 'sam', startedAt: new Date('2026-11-30T10:00:00Z') });

  it('the tries CSV gives each try its own student ID, blank when it has none', () => {
    const ids = new Map([['b', '7B-14'], ['c', '7B-15']]);
    const rows = triesCsv('Quiz', sections, [], [older, newer, noId], 'UTC', undefined, ids).slice(1).split('\r\n');
    expect(rows[1]).toContain('"Ali","7B-14","1","finished"');
    expect(rows[2]).toContain('"Ali","7B-15","2","finished"');
    expect(rows[3]).toContain('"Sam","","1","started"');
  });

  it('the nicknames CSV joins a nickname\'s distinct IDs, most recent first', () => {
    const ids = new Map([['b', '7B-14'], ['c', '7B-15']]);
    const s = summarizeResults([older, newer, noId], ['s1', 's2'], 30, new Date('2030-01-01'));
    const lines = nicknamesCsv(s, sections, ids).slice(1).split('\r\n');
    expect(lines.some((l) => l.startsWith('"Ali","7B-15; 7B-14","2"'))).toBe(true);
    expect(lines.some((l) => l.startsWith('"Sam","","1"'))).toBe(true);
  });

  it('a student ID that could run as a formula is neutralised, like a nickname', () => {
    const ids = new Map([['b', '=HYPERLINK("x")']]);
    expect(triesCsv('Quiz', [], [], [older], 'UTC', undefined, ids)).toContain('"\'=HYPERLINK(""x"")"');
    const s = summarizeResults([older], ['s1', 's2'], 30, new Date('2030-01-01'));
    expect(nicknamesCsv(s, sections, ids)).toContain('"\'=HYPERLINK(""x"")"');
  });

  it('pins the exact bytes with student IDs', () => {
    const ids = new Map([['b', '7B-14']]);
    expect(triesCsv('Quiz', sections, ['Q1'], [older], 'UTC', undefined, ids)).toBe(
      `${BOM}"Nickname","Logiscool username","Try","Status","Started","Finished","Time used (minutes)","Finish reason","Total","Percentage","Late","Stars","Loops","Variables","Q1"\r\n`
      + '"Ali","7B-14","1","finished","2026-11-30T08:00:00","2026-11-30T08:10:05","10.1","timer","1","50","","","1","0","1"\r\n',
    );
  });
});

describe('csvFileName', () => {
  it('is safe', () => {
    const now = new Date(2026, 10, 30, 12);
    expect(csvFileName('Week 3/ali?', 'tries', now)).toBe('week-3-ali-tries-2026-11-30.csv');
    expect(csvFileName('???', 'nicknames', now)).toBe('quiz-nicknames-2026-11-30.csv');
  });
});

describe('triesCsv with drawn questions', () => {
  it('has one column per pool question: 1 or 0 for a drawn question, blank for one the try did not draw', () => {
    const drawn = rec({
      id: 'd', status: 'finished', finishedAt: new Date('2026-11-30T08:10:00Z'), totalScore: 1, questionCount: 2,
      sectionScores: { s1: 0, s2: 1 }, secondsUsed: 60, endedBy: 'student', questionIndexes: [1, 3], questionResults: [0, 1],
    });
    const line = triesCsv('Q', sections, ['A', 'B', 'C', 'D'], [drawn], 'UTC').slice(1).split('\r\n')[1]!;
    expect(line.endsWith('"","0","","1"')).toBe(true);
    // Percentage is out of the drawn questions.
    expect(line).toContain('"1","50"');
  });
  it('ignores an index outside the pool', () => {
    const drawn = rec({
      id: 'e', status: 'finished', finishedAt: new Date('2026-11-30T08:10:00Z'), totalScore: 2, questionCount: 2,
      sectionScores: {}, secondsUsed: 60, endedBy: 'student', questionIndexes: [0, 59], questionResults: [1, 1],
    });
    const line = triesCsv('Q', [], ['A', 'B'], [drawn], 'UTC').slice(1).split('\r\n')[1]!;
    expect(line.endsWith('"1",""')).toBe(true);
  });
});
