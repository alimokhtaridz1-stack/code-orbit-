import { describe, expect, it } from 'vitest';
import { DeviceStore, type SavedTry } from '../../src/student/deviceStore';
import type { Answer } from '../../src/data/schema';

class MemStorage implements Storage {
  data = new Map<string, string>();
  failSet = false;
  get length() { return this.data.size; }
  clear() { this.data.clear(); }
  getItem(k: string) { return this.data.has(k) ? this.data.get(k)! : null; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  removeItem(k: string) { this.data.delete(k); }
  setItem(k: string, v: string) { if (this.failSet) throw new Error('quota'); this.data.set(k, v); }
}

const QID = 'class-a-23456789abcdefgh';
const KEY = `code-orbit:quiz:${QID}`;
const V = 'v1hash';
const NOW = 1_800_000_000_000;

const question = (id: string) => ({
  questionId: id, sectionId: 's1', prompt: 'p', notes: ['n'],
  choices: [{ id: 'a', text: 'A' }, { id: 'b', drawing: [{ x1: 0, y1: 0, x2: 1, y2: 1 }] }],
  key: { type: 'single' as const, choiceId: 'a' }, explanation: ['e'],
});
const mkTry = (over: Partial<SavedTry> = {}): SavedTry => ({
  tryId: 't1', nicknameKey: 'ann', contentVersion: V, startedAt: NOW, plannedEnd: NOW + 3_600_000,
  attempt: { questions: [question('q1'), question('q2')] },
  answers: { q1: { type: 'single', choiceId: 'a' } },
  ...over,
});
const fresh = (s: Storage | null = new MemStorage()) => new DeviceStore(QID, s);

describe('deviceStore', () => {
  it('round-trips a try with answers', () => {
    const mem = new MemStorage();
    const a = fresh(mem);
    a.startTry(mkTry());
    const answers: Record<string, Answer> = {
      q1: { type: 'multiple', choiceIds: ['a', 'b'] }, q2: { type: 'text', value: 'hi' },
    };
    a.saveAnswers(answers);
    const rec = fresh(mem).load(V);
    expect(rec.v).toBe(1);
    expect(rec.current?.answers).toEqual(answers);
    expect(rec.current?.attempt).toEqual(mkTry().attempt);
    expect(JSON.parse(mem.getItem(KEY)!).v).toBe(1);
  });
  it('ignores a try saved for another nickname', () => {
    const b = fresh();
    b.load(V); b.startTry(mkTry());
    expect(b.resumable('bob', NOW + 1)).toEqual({ state: 'none' });
  });
  it('resume after the planned end returns expired, and at the planned end too', () => {
    const b = fresh(); b.load(V); b.startTry(mkTry());
    expect(b.resumable('ann', NOW + 3_600_001).state).toBe('expired');
    expect(b.resumable('ann', NOW + 3_600_000).state).toBe('expired');
  });
  it('resume before the planned end returns running with the saved attempt unchanged', () => {
    const b = fresh(); b.load(V); b.startTry(mkTry());
    const r = b.resumable('ann', NOW + 1000);
    expect(r.state).toBe('running');
    if (r.state === 'running') expect(r.saved).toEqual(mkTry());
  });
  it('a clock set back before the start never gives extra time', () => {
    const b = fresh(); b.load(V); b.startTry(mkTry());
    expect(b.resumable('ann', NOW - 10 * 3_600_000).state).toBe('expired');
  });
  it('resumable is none before load', () => {
    const mem = new MemStorage(); const a = fresh(mem); a.load(V); a.startTry(mkTry());
    expect(fresh(mem).resumable('ann', NOW + 1)).toEqual({ state: 'none' });
  });
  it('discards damaged data', () => {
    const bad: unknown[] = [
      'not json{', JSON.stringify({ v: 2, nickname: '', triesStarted: {}, current: null }),
      JSON.stringify({ v: 1, nickname: 5, triesStarted: {}, current: null }),
      JSON.stringify({ v: 1, nickname: '', triesStarted: { ann: -1 }, current: null }),
      JSON.stringify({ v: 1, nickname: '', triesStarted: { ann: 1.5 }, current: null }),
      JSON.stringify({ v: 1, nickname: '', triesStarted: [], current: null }),
      JSON.stringify([]), 'null', '"x"',
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), startedAt: 'x' } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), plannedEnd: null } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), plannedEnd: NOW } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), attempt: { questions: 'x' } } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), attempt: { questions: [{ questionId: 'q' }] } } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), answers: { q1: { type: 'single', choiceId: 3 } } } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), answers: { q1: { type: 'multiple', choiceIds: [1] } } } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), answers: { q1: { type: 'bogus' } } } }),
      JSON.stringify({ v: 1, nickname: 'a', triesStarted: { ann: 1 }, current: { ...mkTry(), answers: [] } }),
    ];
    for (const raw of bad) {
      const mem = new MemStorage(); mem.setItem(KEY, raw as string);
      const s = fresh(mem);
      expect(s.load(V), String(raw)).toEqual({ v: 1, nickname: '', triesStarted: {}, current: null });
    }
    const mem = new MemStorage(); mem.setItem(KEY, 'not json{');
    const s = fresh(mem); s.load(V); s.saveNickname('Ann');
    expect(JSON.parse(mem.getItem(KEY)!)).toEqual({ v: 1, nickname: 'Ann', triesStarted: {}, current: null });
  });
  it('rejects prototype-pollution keys and does not pollute', () => {
    const raw = '{"v":1,"nickname":"","triesStarted":{"__proto__":{"x":1}},"current":null}';
    const mem = new MemStorage(); mem.setItem(KEY, raw);
    expect(fresh(mem).load(V).triesStarted).toEqual({});
    const raw2 = JSON.stringify({ v: 1, nickname: '', triesStarted: {}, current: mkTry() })
      .replace('"q1":{"type"', '"__proto__":{"type":"single","choiceId":"a"},"q1":{"type"');
    mem.setItem(KEY, raw2);
    expect(fresh(mem).load(V).current).toBeNull();
    expect(({} as Record<string, unknown>).choiceId).toBeUndefined();
  });
  it('discards a try for another content version', () => {
    const mem = new MemStorage(); const a = fresh(mem); a.load(V); a.startTry(mkTry());
    const b = fresh(mem); const rec = b.load('other');
    expect(rec.current).toBeNull();
    expect(rec.triesStarted).toEqual({ ann: 1 });
    expect(b.resumable('ann', NOW + 1)).toEqual({ state: 'none' });
  });
  it('discards a try whose own contentVersion differs from its record', () => {
    const mem = new MemStorage(); const a = fresh(mem); a.load(V); a.startTry(mkTry({ contentVersion: 'zzz' }));
    expect(fresh(mem).load(V).current).toBeNull();
  });
  it('finishTry removes current but keeps nickname and count', () => {
    const b = fresh(); b.load(V); b.saveNickname('Ann'); b.startTry(mkTry()); b.finishTry();
    expect(b.load(V)).toEqual({ v: 1, nickname: 'Ann', triesStarted: { ann: 1 }, current: null });
  });
  it('forget removes the key', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.load(V); b.saveNickname('Ann'); b.forget();
    expect(mem.getItem(KEY)).toBeNull();
  });
  it('startTry increments triesStarted for that nickname', () => {
    const b = fresh(); b.load(V);
    b.startTry(mkTry()); b.startTry(mkTry({ tryId: 't2' })); b.startTry(mkTry({ nicknameKey: 'bob', tryId: 't3' }));
    expect(b.load(V).triesStarted).toEqual({ ann: 2, bob: 1 });
    expect(b.load(V).current?.tryId).toBe('t3');
  });
  it('saveAnswers without a current try does nothing', () => {
    const mem = new MemStorage(); const b = fresh(mem); b.load(V);
    b.saveAnswers({ q1: { type: 'text', value: 'x' } });
    expect(mem.getItem(KEY)).toBeNull();
  });
  it('when storage throws on setItem (quota), available becomes false and nothing throws', () => {
    const mem = new MemStorage(); const b = fresh(mem);
    expect(b.available).toBe(true);
    mem.failSet = true;
    expect(() => { b.load(V); b.saveNickname('A'); b.startTry(mkTry()); b.saveAnswers({}); b.finishTry(); b.forget(); }).not.toThrow();
    expect(b.available).toBe(false);
  });
  it('unavailable at construction when the probe write throws', () => {
    const mem = new MemStorage(); mem.failSet = true;
    expect(fresh(mem).available).toBe(false);
  });
  it('storage whose getItem and removeItem throw never throws', () => {
    const boom = new Proxy({}, { get: () => () => { throw new Error('blocked'); } }) as unknown as Storage;
    const b = fresh(boom);
    expect(b.available).toBe(false);
    expect(() => { b.load(V); b.startTry(mkTry()); b.forget(); b.resumable('ann', NOW); }).not.toThrow();
  });
  it('null storage: available is false and all methods are no-ops', () => {
    const b = fresh(null);
    expect(b.available).toBe(false);
    expect(b.load(V)).toEqual({ v: 1, nickname: '', triesStarted: {}, current: null });
    b.saveNickname('A'); b.startTry(mkTry()); b.saveAnswers({}); b.finishTry(); b.forget();
    expect(b.resumable('ann', NOW)).toEqual({ state: 'none' });
  });
});
