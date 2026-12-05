import { describe, expect, it } from 'vitest';
import {
  cleanStudentId, isStoredStudentId, requireStudentId, STUDENT_ID_BAD_CHARS, STUDENT_ID_MAX, STUDENT_ID_MISSING, STUDENT_ID_TOO_LONG,
} from '../../src/quiz/studentId';

describe('cleanStudentId', () => {
  it('missing, empty and spaces-only mean not provided', () => {
    expect(cleanStudentId(undefined)).toEqual({ ok: true });
    expect(cleanStudentId('')).toEqual({ ok: true });
    expect(cleanStudentId('   ')).toEqual({ ok: true });
    expect(cleanStudentId(' \t\n ')).toEqual({ ok: true });
  });

  it('trims the ends and keeps spaces inside', () => {
    expect(cleanStudentId(' 7B-14 ')).toEqual({ ok: true, studentId: '7B-14' });
    expect(cleanStudentId('Year 7 B')).toEqual({ ok: true, studentId: 'Year 7 B' });
    expect(cleanStudentId('S03')).toEqual({ ok: true, studentId: 'S03' });
  });

  it('allows 40 characters and refuses 41, counting characters not bytes', () => {
    expect(STUDENT_ID_MAX).toBe(40);
    expect(cleanStudentId('x'.repeat(40))).toEqual({ ok: true, studentId: 'x'.repeat(40) });
    expect(cleanStudentId('x'.repeat(41))).toEqual({ ok: false, message: STUDENT_ID_TOO_LONG });
    // Padding does not count: the length is after trimming.
    expect(cleanStudentId(` ${'x'.repeat(40)} `).ok).toBe(true);
    // Emoji and Arabic count as characters; class names in other scripts are fine.
    expect(cleanStudentId('😀'.repeat(40)).ok).toBe(true);
    expect(cleanStudentId('😀'.repeat(41)).ok).toBe(false);
    expect(cleanStudentId('الصف السابع ب')).toEqual({ ok: true, studentId: 'الصف السابع ب' });
  });

  it('refuses control characters inside the text', () => {
    for (const bad of ['7B\n14', '7B\t14', '7B\r14', '7B\u000014', '7B\u001f14', '7B\u007f14', '7B\u008514', '7B\u009f14']) {
      expect(cleanStudentId(bad), JSON.stringify(bad)).toEqual({ ok: false, message: STUDENT_ID_BAD_CHARS });
    }
  });

  it('refuses hidden and direction-changing characters', () => {
    // Zero-width and bidi controls (Cf), the byte order mark, and line/paragraph separators
    // (Zl/Zp): each range's ends and middles, inside the text where trimming cannot remove them.
    const bad = [
      '\u200b', '\u200c', '\u200d', '\u200e', '\u200f',
      '\u202a', '\u202b', '\u202c', '\u202d', '\u202e',
      '\u2060', '\u2061', '\u2062', '\u2063', '\u2064',
      '\u2066', '\u2067', '\u2068', '\u2069',
      '\ufeff', '\u2028', '\u2029',
    ];
    for (const ch of bad) {
      expect(cleanStudentId(`7B${ch}14`), JSON.stringify(ch)).toEqual({ ok: false, message: STUDENT_ID_BAD_CHARS });
    }
  });

  it('still accepts ordinary IDs with hyphens, spaces and Arabic', () => {
    expect(cleanStudentId('7B-14')).toEqual({ ok: true, studentId: '7B-14' });
    expect(cleanStudentId('Year 7 B')).toEqual({ ok: true, studentId: 'Year 7 B' });
    expect(cleanStudentId('الصف السابع ب')).toEqual({ ok: true, studentId: 'الصف السابع ب' });
    expect(cleanStudentId('٧B-١٤')).toEqual({ ok: true, studentId: '٧B-١٤' });
  });

  it('refuses anything that is not text, and broken text', () => {
    for (const bad of [null, 7, true, {}, [], ['7B-14']]) {
      expect(cleanStudentId(bad)).toEqual({ ok: false, message: STUDENT_ID_BAD_CHARS });
    }
    expect(cleanStudentId('7B\ud80014').ok).toBe(false); // a lone surrogate cannot be stored safely
  });

  it('the messages are plain sentences the start page can show', () => {
    for (const m of [STUDENT_ID_TOO_LONG, STUDENT_ID_BAD_CHARS]) expect(m).toMatch(/^[A-Z].*\.$/);
    expect(STUDENT_ID_TOO_LONG).toContain('40');
  });
});

describe('isStoredStudentId', () => {
  it('accepts only an already-trimmed valid ID', () => {
    expect(isStoredStudentId('7B-14')).toBe(true);
    expect(isStoredStudentId(' 7B-14 ')).toBe(false);
    expect(isStoredStudentId('')).toBe(false);
    expect(isStoredStudentId('x'.repeat(41))).toBe(false);
    expect(isStoredStudentId('7B\n14')).toBe(false);
    expect(isStoredStudentId('7B\u202e14')).toBe(false); // a bidi override is never stored text
    expect(isStoredStudentId('7B\u200b14')).toBe(false);
    expect(isStoredStudentId(undefined)).toBe(false);
    expect(isStoredStudentId(7)).toBe(false);
  });
});

describe('requireStudentId (Logiscool username, required since 2026-12-05)', () => {
  it('refuses missing, empty and spaces-only with the missing message', () => {
    for (const raw of [undefined, '', '   ']) {
      expect(requireStudentId(raw), JSON.stringify(raw)).toEqual({ ok: false, message: STUDENT_ID_MISSING });
    }
  });

  it('accepts a valid username, trimmed', () => {
    expect(requireStudentId(' sara.k7 ')).toEqual({ ok: true, studentId: 'sara.k7' });
  });

  it('keeps the other checks', () => {
    expect(requireStudentId('x'.repeat(41))).toEqual({ ok: false, message: STUDENT_ID_TOO_LONG });
    expect(requireStudentId('a\nb')).toEqual({ ok: false, message: STUDENT_ID_BAD_CHARS });
    expect(requireStudentId(7)).toEqual({ ok: false, message: STUDENT_ID_BAD_CHARS });
  });

  it('names the field in plain words', () => {
    expect(STUDENT_ID_MISSING).toBe('Type your Logiscool username.');
    expect(STUDENT_ID_TOO_LONG).toContain('Logiscool username');
    expect(STUDENT_ID_BAD_CHARS).toContain('Logiscool username');
  });
});
