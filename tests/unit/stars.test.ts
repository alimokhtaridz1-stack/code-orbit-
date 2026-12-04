import { describe, expect, it } from 'vitest';
import {
  boardOf, capStars, DAILY_STAR_LIMIT, ordinal, PRACTICE_STAR, rankingKeys, rankOrder, STAR_PERCENTS, STAR_RULE, withMine, sharedPlaces, standingOf, starsForTry, starsText, starsToday, totalFor,
  utcDay, type RankEntry, type TryStars,
} from '../../src/quiz/stars';

const DAY = 86_400_000;

describe('stars for one try', () => {
  const exam = (score: number, questionCount = 10) => starsForTry({ practice: false, score, questionCount, checked: 0 });
  it('exam-style: 70% gives 1, 90% gives 2, 100% gives 3', () => {
    expect(exam(6)).toBe(0);
    expect(exam(7)).toBe(1);
    expect(exam(8)).toBe(1);
    expect(exam(9)).toBe(2);
    expect(exam(10)).toBe(3);
    expect(exam(0)).toBe(0);
  });
  it('uses exact fractions, not rounded percents', () => {
    // 13 of 19 is 68.4%, 14 of 20 is exactly 70%, 9 of 10 is exactly 90%, 17 of 19 is 89.5%.
    expect(exam(13, 19)).toBe(0);
    expect(exam(14, 20)).toBe(1);
    expect(exam(17, 19)).toBe(1);
    expect(exam(18, 20)).toBe(2);
    expect(exam(19, 20)).toBe(2);
    expect(exam(3, 3)).toBe(3);
    expect(exam(2, 3)).toBe(0);
  });
  it('a try with no questions or a bad score gives none', () => {
    expect(exam(0, 0)).toBe(0);
    expect(starsForTry({ practice: false, score: Number.NaN, questionCount: 10, checked: 0 })).toBe(0);
    expect(starsForTry({ practice: false, score: 11, questionCount: 10, checked: 0 })).toBe(0);
  });
  it('practice: 1 star when every question is checked and at least half are right', () => {
    const practice = (score: number, checked: number, questionCount = 10) => starsForTry({ practice: true, score, questionCount, checked });
    expect(practice(5, 10)).toBe(1);
    expect(practice(10, 10)).toBe(1); // never more than 1 in practice
    expect(practice(4, 10)).toBe(0);
    expect(practice(10, 9)).toBe(0); // one question not checked
    expect(practice(2, 3, 3)).toBe(1);
    expect(practice(1, 3, 3)).toBe(0);
    expect(practice(1, 2, 2)).toBe(1); // exactly half
  });
});

describe('the star rule words', () => {
  it('states the same thresholds the marking uses', () => {
    expect(STAR_RULE).toContain(`${STAR_PERCENTS.one}%`);
    expect(STAR_RULE).toContain(`${STAR_PERCENTS.two}%`);
    expect(STAR_RULE).toContain('every question right earns 3 stars');
    expect(STAR_RULE).toContain('practice mode');
    expect(STAR_RULE).toContain(`${DAILY_STAR_LIMIT} stars a day`);
    // The words and the marking agree at the edges.
    const exam = (score: number, questionCount = 10) => starsForTry({ practice: false, score, questionCount, checked: 0 });
    expect(exam(STAR_PERCENTS.one / 10)).toBe(1);
    expect(exam(STAR_PERCENTS.two / 10)).toBe(2);
  });

  it('the practice share in the words is the share the marking uses', () => {
    // The sentence says "half" for a 1-in-2 share and would say the fraction otherwise.
    const words = PRACTICE_STAR.right === 1 && PRACTICE_STAR.of === 2 ? 'half' : `${PRACTICE_STAR.right} in ${PRACTICE_STAR.of}`;
    expect(STAR_RULE).toContain(`at least ${words} right earns 1 star`);
    // At the exact share the star is given; one question fewer and it is not.
    const practice = (score: number, questionCount: number) =>
      starsForTry({ practice: true, score, questionCount, checked: questionCount });
    expect(practice(PRACTICE_STAR.right, PRACTICE_STAR.of)).toBe(1);
    expect(practice(PRACTICE_STAR.right * 3, PRACTICE_STAR.of * 3)).toBe(1);
    expect(practice(PRACTICE_STAR.right * 3 - 1, PRACTICE_STAR.of * 3)).toBe(0);
  });
});

describe('the daily star limit', () => {
  it('is 6 a day', () => expect(DAILY_STAR_LIMIT).toBe(6));
  it('gives what is left of the day, never less than 0', () => {
    expect(capStars(3, 0)).toBe(3);
    expect(capStars(3, 3)).toBe(3);
    expect(capStars(3, 4)).toBe(2);
    expect(capStars(2, 6)).toBe(0);
    expect(capStars(1, 9)).toBe(0); // after a teacher merge a key can have more
    expect(capStars(0, 0)).toBe(0);
  });
  it('days are UTC calendar days', () => {
    const midnight = Date.UTC(2026, 11, 1);
    expect(utcDay(midnight)).toBe(utcDay(midnight + DAY - 1));
    expect(utcDay(midnight - 1)).toBe(utcDay(midnight) - 1);
  });
  it('counts the stars of a key finished on the same UTC day, except one try', () => {
    const now = Date.UTC(2026, 11, 1, 12);
    const tries: (TryStars & { id: string })[] = [
      { id: 'a', nicknameKey: 'k', nickname: 'K', stars: 3, startedAt: now - 3_000, finishedAt: now - 2_000 },
      { id: 'b', nicknameKey: 'k', nickname: 'K', stars: 2, startedAt: now - DAY, finishedAt: now - DAY }, // yesterday
      { id: 'c', nicknameKey: 'k', nickname: 'K', stars: 1, startedAt: now - 1_000, finishedAt: now - 500 },
      { id: 'd', nicknameKey: 'k', nickname: 'K', startedAt: now - 100 }, // unfinished
    ];
    expect(starsToday(tries, now)).toBe(4);
    expect(starsToday(tries, now, 'c')).toBe(3);
  });
});

describe('totals and the ranking', () => {
  it('a total is the sum of stars on finished tries; reached at the last try that gave stars', () => {
    const t = totalFor([
      { nicknameKey: 'k', nickname: 'Old', stars: 2, startedAt: 10, finishedAt: 20 },
      { nicknameKey: 'k', nickname: 'Kim', stars: 1, startedAt: 30, finishedAt: 40 },
      { nicknameKey: 'k', nickname: 'Kim', stars: 0, startedAt: 50, finishedAt: 60 },
      { nicknameKey: 'k', nickname: 'Kim', startedAt: 70 },
    ]);
    expect(t).toEqual({ stars: 3, reachedAt: 40, nickname: 'Kim' });
    expect(totalFor([])).toEqual({ stars: 0, reachedAt: 0, nickname: '' });
  });
  it('the keys a change to a try can affect: none for a start or a 0-star finish, both for a merge', () => {
    const t = (o: Partial<TryStars> = {}): TryStars => ({ nicknameKey: 'a', nickname: 'A', startedAt: 1, ...o });
    expect(rankingKeys(undefined, t())).toEqual([]);
    expect(rankingKeys(t(), t({ finishedAt: 5, stars: 0 }))).toEqual([]);
    expect(rankingKeys(t(), t({ finishedAt: 5, stars: 2 }))).toEqual(['a']);
    expect(rankingKeys(t({ finishedAt: 5, stars: 2 }), t({ finishedAt: 5, stars: 2 }))).toEqual([]);
    expect(rankingKeys(t({ finishedAt: 5, stars: 2 }), t({ finishedAt: 5, stars: 2, nicknameKey: 'b', nickname: 'B' }))).toEqual(['a', 'b']);
    expect(rankingKeys(t({ finishedAt: 5, stars: 2 }), undefined)).toEqual(['a']);
    expect(rankingKeys(t({ finishedAt: 5, stars: 0 }), undefined)).toEqual([]);
  });
  it('ignores stars that are not whole numbers from 0 to 3', () => {
    const t = totalFor([
      { nicknameKey: 'k', nickname: 'K', stars: 7, startedAt: 1, finishedAt: 2 },
      { nicknameKey: 'k', nickname: 'K', stars: 1.5, startedAt: 1, finishedAt: 2 },
      { nicknameKey: 'k', nickname: 'K', stars: -1, startedAt: 1, finishedAt: 2 },
      { nicknameKey: 'k', nickname: 'K', stars: 2, startedAt: 1, finishedAt: 3 },
    ]);
    expect(t.stars).toBe(2);
  });

  const e = (key: string, stars: number, reachedAt: number): RankEntry => ({ key, nickname: key.toUpperCase(), stars, reachedAt });
  it('orders by stars, then by who reached that total first', () => {
    const order = rankOrder([e('a', 3, 50), e('b', 5, 90), e('c', 3, 10), e('d', 0, 1)]);
    expect(order.map((x) => x.key)).toEqual(['b', 'c', 'a']);
  });
  it('the board has the top 10 nicknames and star counts only, and the number of players', () => {
    const entries = Array.from({ length: 12 }, (_, i) => e(`p${i}`, 12 - i, i));
    const board = boardOf([...entries, e('zero', 0, 0)]);
    expect(board.players).toBe(12);
    expect(board.top).toHaveLength(10);
    expect(board.top[0]).toEqual({ nickname: 'P0', stars: 12 });
    expect(Object.keys(board.top[0]!).sort()).toEqual(['nickname', 'stars']);
  });
  it('ties share a place; a key with 0 stars has no place', () => {
    const entries = [e('a', 5, 1), e('b', 3, 2), e('c', 3, 3), e('d', 1, 4), e('z', 0, 5)];
    expect(standingOf(entries, 'a')).toEqual({ stars: 5, place: 1, players: 4 });
    expect(standingOf(entries, 'c')).toEqual({ stars: 3, place: 2, players: 4 });
    expect(standingOf(entries, 'b')).toEqual({ stars: 3, place: 2, players: 4 });
    expect(standingOf(entries, 'd')).toEqual({ stars: 1, place: 4, players: 4 });
    expect(standingOf(entries, 'z')).toEqual({ stars: 0, place: null, players: 4 });
    expect(standingOf(entries, 'nobody')).toEqual({ stars: 0, place: null, players: 4 });
  });
  it('shared places for a shown list, in order', () => {
    expect(sharedPlaces([{ stars: 9 }, { stars: 7 }, { stars: 7 }, { stars: 2 }])).toEqual([1, 2, 2, 4]);
    expect(sharedPlaces([])).toEqual([]);
  });
});

describe("the board with the student's own latest total", () => {
  const rows = (...r: [string, number][]) => r.map(([nickname, stars]) => ({ nickname, stars }));
  const mineIs = (name: string) => (r: { nickname: string }) => r.nickname === name;
  it('keeps their row in place when its stars did not change', () => {
    expect(withMine(rows(['A', 5], ['Me', 3], ['B', 3]), { nickname: 'Me', stars: 3 }, mineIs('Me')))
      .toEqual({ rows: rows(['A', 5], ['Me', 3], ['B', 3]), mine: 1 });
  });
  it('moves their row after everyone with as many stars when the total changed', () => {
    expect(withMine(rows(['A', 5], ['Me', 1], ['B', 3]), { nickname: 'Me', stars: 5 }, mineIs('Me')))
      .toEqual({ rows: rows(['A', 5], ['Me', 5], ['B', 3]), mine: 1 });
    expect(withMine(rows(['A', 5], ['B', 3]), { nickname: 'Me', stars: 9 }, mineIs('Me')))
      .toEqual({ rows: rows(['Me', 9], ['A', 5], ['B', 3]), mine: 0 });
  });
  it('a total too low for the top stays outside; 0 stars is never shown', () => {
    const ten = rows(...Array.from({ length: 10 }, (_, i): [string, number] => [`P${i}`, 3]));
    expect(withMine(ten, { nickname: 'Me', stars: 3 }, mineIs('Me'))).toEqual({ rows: ten, mine: -1 });
    expect(withMine(ten, { nickname: 'Me', stars: 4 }, mineIs('Me')).mine).toBe(0);
    expect(withMine(rows(['Me', 2]), { nickname: 'Me', stars: 0 }, mineIs('Me'))).toEqual({ rows: [], mine: -1 });
  });
});

describe('words', () => {
  it('ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 14, 21, 22, 23, 101, 111, 112].map(ordinal))
      .toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '14th', '21st', '22nd', '23rd', '101st', '111th', '112th']);
  });
  it('star counts in words', () => {
    expect(starsText(0)).toBe('0 stars');
    expect(starsText(1)).toBe('1 star');
    expect(starsText(3)).toBe('3 stars');
  });
});
