import { describe, expect, it } from 'vitest';
import { Timestamp } from 'firebase/firestore';
import { AppError } from '../../src/data/errors';
import { parseAttempt, parsePublicQuiz, parseQuiz, UNSUPPORTED_MESSAGE } from '../../src/data/quizDoc';
import { STARTER_COURSES } from '../../src/quiz/courses';
import { buildContent, builtInQuestions, contentSummary, encodeContent } from '../../src/quiz/content';

const ID = 'class-a-23456789abcdefgh';
// Two sections with two questions each: 4A and 4B (Coordinates, s2), 1A and 1B (Loops, s3).
const content = buildContent(STARTER_COURSES[0]!, builtInQuestions('221').filter((q) => /^builtin-(1A|1B|4A|4B)-/.test(q.id)));
/** The public quiz doc: no question copy. */
const saved = (o: Record<string, unknown> = {}) => ({
  teacherId: 't1', label: 'class-a', name: 'Quiz', status: 'open', createdAt: Timestamp.now(), contentVersion: 1,
  courseName: content.courseName, sectionTitles: content.sections.map((s) => s.title),
  ...contentSummary(content), questionsPerTry: 3, practiceMode: false, ranking: false, timeLimitMinutes: 10, opensAt: null, closesAt: null,
  tryLimit: 0, shuffle: true, showAnswers: true, ...o,
});
/** The private copy, `quizzes/{id}/private/content`. */
const priv = (o: Record<string, unknown> = {}) => ({ contentVersion: 1, contentJson: encodeContent(content), ...o });
const error = (f: () => unknown): AppError => {
  try { f(); } catch (e) { return e as AppError; }
  throw new Error('expected an error');
};
/** The broken part of a quiz: kept in the error's cause, never in the message students see. */
const brokenPart = (f: () => unknown): string => {
  const e = error(f);
  expect(e.message).toBe(BROKEN);
  return (e.cause as Error).message;
};
const BROKEN = 'This quiz cannot open because some saved information is broken. Ask your teacher for a new link.';

describe('parsePublicQuiz', () => {
  it('reads the public part with course and section titles, questions per try and practice mode', () => {
    const q = parsePublicQuiz(ID, saved());
    expect(q).toMatchObject({
      questionCount: 4, questionsPerTry: 3, practiceMode: false, ranking: false, courseName: content.courseName,
      sectionIds: content.sections.map((s) => s.id), sectionTitles: content.sections.map((s) => s.title),
    });
    expect('content' in q).toBe(false);
  });
  it('an older quiz without questionsPerTry, practiceMode or ranking uses every question, without practice, with the ranking', () => {
    const { questionsPerTry: _a, practiceMode: _b, ranking: _c, ...old } = saved();
    expect(parsePublicQuiz(ID, old)).toMatchObject({ questionsPerTry: 4, practiceMode: false, ranking: true });
  });
  it('refuses section counts the rules let through: zero or negative counts that still add up (ruling G1)', () => {
    const ids = content.sections.map((s) => s.id);
    const counts = Object.fromEntries(ids.map((id, i) => [id, i === 0 ? 5 : i === 1 ? -1 : 0]));
    const total = Object.values(counts).reduce((x, y) => x + y, 0);
    expect(brokenPart(() => parsePublicQuiz(ID, saved({ sectionCounts: counts, questionCount: total, questionsPerTry: total })))).toMatch(/section counts/);
  });
  it('refuses a bad questionsPerTry, practiceMode or titles', () => {
    for (const o of [{ questionsPerTry: 5 }, { questionsPerTry: 0 }, { questionsPerTry: 1.5 }, { practiceMode: 'yes' }, { ranking: 'yes' }, { ranking: 1 },
      { courseName: 3 }, { sectionTitles: ['only one'] }, { sectionTitles: [1, 2] }]) {
      expect(error(() => parsePublicQuiz(ID, saved(o))).kind).toBe('invalid');
    }
  });
  it('a newer copy version gets its own message', () => {
    expect(error(() => parsePublicQuiz(ID, saved({ contentVersion: 2 }))).message).toBe(UNSUPPORTED_MESSAGE);
  });
});

describe('parseQuiz (teacher: public part and private copy)', () => {
  it('reads a valid quiz', () => {
    const q = parseQuiz(ID, saved(), priv());
    expect(q.questionCount).toBe(4);
    expect(q.content.sections.flatMap((s) => s.questions).length).toBe(4);
    expect(q.questionsPerTry).toBe(3);
  });
  it('a missing private copy is not valid', () => {
    expect(brokenPart(() => parseQuiz(ID, saved(), undefined))).toBe('questions');
  });
  it('a question type version this site does not know gets its own message', () => {
    const e = error(() => parseQuiz(ID, saved(), priv({ contentJson: encodeContent(content).replace('"templateVersion":1', '"templateVersion":2') })));
    expect(e).toBeInstanceOf(AppError);
    expect(e.kind).toBe('invalid');
    expect(e.message).toBe(UNSUPPORTED_MESSAGE);
    expect(error(() => parseQuiz(ID, saved(), priv({ contentVersion: 2 }))).message).toBe(UNSUPPORTED_MESSAGE);
    expect(error(() => parseQuiz(ID, saved(), priv({ contentJson: encodeContent(content).replace('"version":1', '"version":2') }))).message).toBe(UNSUPPORTED_MESSAGE);
  });
  it('damaged questions keep the general message', () => {
    expect(brokenPart(() => parseQuiz(ID, saved(), priv({ contentJson: '{"version":1' })))).toBe('questions');
  });
  it('counts and titles must match the private copy', () => {
    const other = buildContent(STARTER_COURSES[0]!, builtInQuestions('221').slice(0, 3));
    const otherPublic = saved({ ...contentSummary(other), sectionTitles: other.sections.map((s) => s.title) });
    expect(brokenPart(() => parseQuiz(ID, otherPublic, priv()))).toMatch(/question count/);
    expect(brokenPart(() => parseQuiz(ID, saved({ sectionTitles: content.sections.map(() => 'Other') }), priv()))).toMatch(/sections/);
    expect(brokenPart(() => parseQuiz(ID, saved({ courseName: 'Other' }), priv()))).toMatch(/course/);
  });
});

describe('parseAttempt', () => {
  const base = { nickname: 'Ali', nicknameKey: 'ali', status: 'finished', startedAt: Timestamp.now(), finishedAt: Timestamp.now(),
    questionCount: 2, sectionCounts: { s1: 2 }, totalScore: 1, sectionScores: { s1: 1 }, secondsUsed: 30, endedBy: 'student' };
  it('reads the drawn question indexes, set when the try starts', () => {
    expect(parseAttempt('x', { ...base, questionIndexes: [3, 7], questionResults: [1, 0] })).toMatchObject({ questionIndexes: [3, 7], questionResults: [1, 0] });
    expect(parseAttempt('x', { ...base, status: 'started', questionIndexes: [3, 7] }).questionIndexes).toEqual([3, 7]);
  });
  it('reads the stars of a finished try, whole numbers 0-3 only', () => {
    expect(parseAttempt('x', { ...base, stars: 2 }).stars).toBe(2);
    expect(parseAttempt('x', { ...base, stars: 0 }).stars).toBe(0);
    expect(parseAttempt('x', { ...base, stars: 4 }).stars).toBeUndefined();
    expect(parseAttempt('x', { ...base, stars: '3' }).stars).toBeUndefined();
    expect(parseAttempt('x', { ...base }).stars).toBeUndefined();
  });
  it('leaves out indexes that are not whole numbers 0-59', () => {
    expect(parseAttempt('x', { ...base, questionIndexes: [1, 'a'] }).questionIndexes).toBeUndefined();
    expect(parseAttempt('x', { ...base, questionIndexes: [1, 99] }).questionIndexes).toEqual([1, 99]);
    expect(parseAttempt('x', { ...base, questionIndexes: [1, 120] }).questionIndexes).toBeUndefined();
    expect(parseAttempt('x', { ...base }).questionIndexes).toBeUndefined();
  });
});
