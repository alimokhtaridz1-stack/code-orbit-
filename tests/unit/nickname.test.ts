import { describe, expect, it } from 'vitest';
import { cleanNickname, NICKNAME_MAX, NICKNAME_MIN, NICKNAME_PATTERN } from '../../src/quiz/nickname';

describe('cleanNickname', () => {
  it('cleans and makes a lowercase key', () => {
    expect(cleanNickname(' star7 ')).toMatchObject({ ok: true, nickname: 'star7', key: 'star7' });
    expect(cleanNickname('Star7')).toMatchObject({ ok: true, nickname: 'Star7', key: 'star7' });
    expect(cleanNickname('  Big   \t Fox\n')).toMatchObject({ ok: true, nickname: 'Big Fox', key: 'big fox' });
    expect(cleanNickname('ＡＢｃ')).toMatchObject({ ok: true, nickname: 'ABc', key: 'abc' }); // NFKC
    expect(cleanNickname('a_b-c')).toMatchObject({ ok: true, key: 'a_b-c' });
    expect(cleanNickname('Éa')).toMatchObject({ ok: true, key: 'éa' });
  });
  it('accepts other languages, combining marks and the length limits', () => {
    expect(cleanNickname('نجمة7').ok).toBe(true);
    expect(cleanNickname('星星').ok).toBe(true);
    expect(cleanNickname('éa')).toMatchObject({ ok: true, nickname: 'éa' });
    expect(cleanNickname('ab').ok).toBe(true);
    expect(cleanNickname('a'.repeat(16)).ok).toBe(true);
    expect(cleanNickname('\u{1D49C}'.repeat(16)).ok).toBe(true); // NFKC turns these into plain letters
    expect(cleanNickname('😀😀').ok).toBe(false);
  });
  it('length is counted after cleaning', () => {
    expect(cleanNickname('a'.repeat(16) + '   ').ok).toBe(true);
    expect(cleanNickname('a  b').ok).toBe(true);
    expect(cleanNickname('  a  ').ok).toBe(false);
  });
  it('rejects bad names with short, friendly, specific messages', () => {
    for (const bad of ['a', 'a'.repeat(17), '🚀rocket', 'a‮b', 'a​b', '', '   ', 'a.b', 'a@b', 'a<b>']) {
      expect(cleanNickname(bad).ok).toBe(false);
    }
    const msg = (s: string) => { const r = cleanNickname(s); return r.ok ? '' : r.message; };
    expect(msg('a')).toMatch(/short|at least 2/i);
    expect(msg('a'.repeat(17))).toMatch(/long|16/i);
    expect(msg('a.b')).toMatch(/letters|allowed/i);
    expect(new Set([msg('a'), msg('a'.repeat(17)), msg('a.b')]).size).toBe(3);
    for (const s of ['a', 'a'.repeat(17), 'a.b']) {
      expect(msg(s).length).toBeLessThan(90);
      expect(msg(s)).not.toMatch(/real name is/i);
    }
  });
  it('exports the pattern and limits', () => {
    expect([NICKNAME_MIN, NICKNAME_MAX]).toEqual([2, 16]);
    expect(NICKNAME_PATTERN.test('ab_-1')).toBe(true);
    expect(NICKNAME_PATTERN.test('a')).toBe(false);
    expect(NICKNAME_PATTERN.unicode).toBe(true);
    expect(NICKNAME_PATTERN.source).toBe('^[\\p{L}\\p{M}\\p{N} _-]{2,16}$');
  });
});
