import { describe, expect, it } from 'vitest';
import {
  boardOf, ordinal, rankingKeys, rankOrder, STAR_PERCENTS, STAR_RULE, withMine, sharedPlaces, standingOf, starsForTry, starsText, totalFor,
  type RankEntry, type TryStars,
} from '../../src/quiz/stars';

describe('stars for one try', () => {
  for (const practice of [true,false]) {
    it('awards exact score thresholds regardless of checks in ' + (practice ? 'practice' : 'quiz') + ' mode', () => {
      const award = (score:number, questionCount=100, checked=0) => starsForTry({practice,score,questionCount,checked});
      for(const [score,stars] of [[0,0],[49,0],[50,1],[74,1],[75,2],[99,2],[100,3]] as const){
        expect(award(score)).toBe(stars);
        expect(award(score,100,100)).toBe(stars);
      }
      expect(award(49,99)).toBe(0);
      expect(award(74,99)).toBe(1);
      expect(award(2,3)).toBe(1);
      expect(award(3,4)).toBe(2);
      expect(award(3,3)).toBe(3);
      expect(award(0,0)).toBe(0);
      expect(award(NaN)).toBe(0);
      expect(award(101)).toBe(0);
    });
  }
  it('explains all three tiers without a daily cap',()=>{
    expect(STAR_RULE).toContain(STAR_PERCENTS.one+'%');
    expect(STAR_RULE).toContain(STAR_PERCENTS.two+'%');
    expect(STAR_RULE).toContain('100%');
    expect(STAR_RULE).not.toMatch(/day|limit/);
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
