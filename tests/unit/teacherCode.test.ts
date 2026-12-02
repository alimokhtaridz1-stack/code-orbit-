// The teacher code's pure parts (functions/src/codeLock.ts): the constant-time compare, the input check, the
// lockout maths and the caller's network. The server tests (tests/functions/teacherCode.test.ts) run the whole
// function against the emulators.
import { describe, expect, it } from 'vitest';
import {
  afterSiteWrong, afterWrong, clientAddress, codeIsOn, codeMatches, FIRST_LOCK_MS, FRESH, KEEP_MS, lockLeft, lockMs, MAX_LOCK_MS,
  MAX_TRIES, networkKey, networkOf, parseCode, readCounter, readSite, SITE_LIMIT, SITE_WINDOW_MS, siteFull, triesLeft,
} from '../../functions/src/codeLock';

const CODE = 'made-up-unit-code-41';
const HOUR = 3_600_000;

describe('codeMatches: constant-time compare of the guess and the code', () => {
  it('equal codes match; spaces around them and Unicode forms do not matter', () => {
    expect(codeMatches(CODE, CODE)).toBe(true);
    expect(codeMatches(`  ${CODE}\n`, CODE)).toBe(true);
    expect(codeMatches(CODE, ` ${CODE} `)).toBe(true);
    // é as one character (NFC) and as e + accent (NFD).
    expect(codeMatches('café-orbit-2027', 'café-orbit-2027')).toBe(true);
  });

  it('different codes, other cases, longer, shorter and empty guesses do not match', () => {
    expect(codeMatches('made-up-unit-code-42', CODE)).toBe(false);
    expect(codeMatches(CODE.toUpperCase(), CODE)).toBe(false);
    expect(codeMatches(`${CODE}x`, CODE)).toBe(false);
    expect(codeMatches(CODE.slice(0, -1), CODE)).toBe(false);
    expect(codeMatches('', CODE)).toBe(false);
    expect(codeMatches('x'.repeat(200), CODE)).toBe(false);
    expect(codeMatches('é', 'e')).toBe(false);
  });
});

describe('codeIsOn: a missing, short or "off" code turns codes off', () => {
  it('needs at least 12 characters after trimming', () => {
    expect(codeIsOn(undefined)).toBe(false);
    expect(codeIsOn('')).toBe(false);
    expect(codeIsOn('off')).toBe(false);
    expect(codeIsOn('abcdefghijk')).toBe(false); // 11
    expect(codeIsOn('   abcdefghijk   ')).toBe(false);
    expect(codeIsOn('abcdefghijkl')).toBe(true); // 12
    expect(codeIsOn('\u{1F680}'.repeat(12))).toBe(true); // counted as characters, not UTF-16 units
    expect(codeIsOn('\u{1F680}'.repeat(6))).toBe(false); // 12 UTF-16 units, 6 characters
  });
});

describe('parseCode: what the page may send', () => {
  it('a string of 1-200 characters in { code }', () => {
    expect(parseCode({ code: CODE })).toBe(CODE);
    expect(parseCode({ code: 'x' })).toBe('x');
    expect(parseCode({ code: 'x'.repeat(200) })).toBe('x'.repeat(200));
  });

  it('anything else is refused (and is not counted as a try)', () => {
    for (const bad of [
      undefined, null, 'code', 42, [], { code: '' }, { code: '   ' }, { code: 42 }, { code: ['a'] }, { code: null },
      { code: 'x'.repeat(201) }, { code: 'ok-code', extra: 1 }, {}, Object.create({ code: 'x' }),
    ]) {
      expect(parseCode(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe('the lockout maths', () => {
  const now = 1_800_000_000_000;

  it('5 wrong tries lock for 1 hour; each further lock doubles, up to 24 hours', () => {
    let c = FRESH;
    for (let i = 1; i < MAX_TRIES; i++) {
      c = afterWrong(c, now);
      expect(lockLeft(c, now)).toBe(0);
      expect(triesLeft(c)).toBe(MAX_TRIES - i);
    }
    c = afterWrong(c, now);
    expect(lockLeft(c, now)).toBe(FIRST_LOCK_MS);
    expect(FIRST_LOCK_MS).toBe(HOUR);
    expect(c).toEqual({ fails: 0, locks: 1, lockedUntil: now + HOUR });
    expect([1, 2, 3, 4, 5, 6, 7, 50, 2000].map(lockMs)).toEqual([1, 2, 4, 8, 16, 24, 24, 24, 24].map((h) => h * HOUR));
    expect(MAX_LOCK_MS).toBe(24 * HOUR);
  });

  it('after a lock ends there are 5 new tries, and the next lock is longer', () => {
    let c = { fails: 0, locks: 1, lockedUntil: now + HOUR };
    const later = now + HOUR;
    expect(lockLeft(c, later)).toBe(0);
    for (let i = 0; i < MAX_TRIES; i++) c = afterWrong(c, later);
    expect(c).toEqual({ fails: 0, locks: 2, lockedUntil: later + 2 * HOUR });
  });

  it('readCounter: a missing or expired counter is fresh (TTL can delete late); bad values are cleaned', () => {
    expect(readCounter(undefined, now)).toEqual(FRESH);
    expect(readCounter({ fails: 3, locks: 1, lockedUntil: now + HOUR, expireAt: now }, now)).toEqual(FRESH);
    expect(readCounter({ fails: 3, locks: 1, lockedUntil: now + HOUR, expireAt: now + 1 }, now)).toEqual({ fails: 3, locks: 1, lockedUntil: now + HOUR });
    expect(readCounter({ fails: -2, locks: 'x', lockedUntil: null, expireAt: now + KEEP_MS }, now)).toEqual(FRESH);
    expect(readCounter({ fails: 99, locks: 2.5, lockedUntil: now, expireAt: now + KEEP_MS }, now)).toEqual({ fails: MAX_TRIES - 1, locks: 0, lockedUntil: now });
    expect(KEEP_MS).toBe(24 * HOUR);
  });

  it('the whole site: 30 wrong tries per clock hour, then refused for the rest of that hour', () => {
    const start = now - (now % SITE_WINDOW_MS);
    let s = readSite(undefined, now);
    expect(s).toEqual({ windowStart: start, fails: 0 });
    for (let i = 0; i < SITE_LIMIT; i++) {
      expect(siteFull(s)).toBe(false);
      s = afterSiteWrong(s);
    }
    expect(SITE_LIMIT).toBe(30);
    expect(siteFull(s)).toBe(true);
    // Saved and read back within the hour: still full. In the next hour: empty again.
    expect(siteFull(readSite(s, start + SITE_WINDOW_MS - 1))).toBe(true);
    expect(readSite(s, start + SITE_WINDOW_MS)).toEqual({ windowStart: start + SITE_WINDOW_MS, fails: 0 });
    expect(readSite({ windowStart: start, fails: 'x' }, now)).toEqual({ windowStart: start, fails: 0 });
  });
});

describe("the caller's network", () => {
  it('uses the right-most public address of X-Forwarded-For (Google adds the real one last; a client can only add to the left)', () => {
    expect(clientAddress('203.0.113.7', '127.0.0.1')).toBe('203.0.113.7');
    expect(clientAddress('1.2.3.4, 203.0.113.7', '127.0.0.1')).toBe('203.0.113.7');
    expect(clientAddress('1.2.3.4,203.0.113.7, 10.0.0.1', '169.254.1.1')).toBe('203.0.113.7');
    expect(clientAddress(['9.9.9.9', '203.0.113.8'], undefined)).toBe('203.0.113.8');
    expect(clientAddress('not-an-ip, 203.0.113.9, junk', undefined)).toBe('203.0.113.9');
    expect(clientAddress(undefined, '127.0.0.1')).toBe('127.0.0.1');
    expect(clientAddress('10.1.2.3', '127.0.0.1')).toBe('10.1.2.3');
    expect(clientAddress('', undefined)).toBe('unknown');
  });

  it('one IPv6 /64 is one network (a home or school gets a whole /64); IPv4 inside IPv6 is IPv4', () => {
    expect(networkOf('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64');
    expect(networkOf('2001:db8:1:2::1')).toBe('2001:db8:1:2::/64');
    expect(networkOf('2001:0DB8:0001:0002:0:0:0:9')).toBe('2001:db8:1:2::/64');
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(networkOf('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(networkOf('203.0.113.7')).toBe('203.0.113.7');
    expect(networkOf('unknown')).toBe('unknown');
  });

  it('networkKey is a keyed hash: no address in it, the same for one network, different per code', () => {
    const k = networkKey('203.0.113.7', CODE);
    expect(k).toMatch(/^[0-9a-f]{64}$/);
    expect(k).not.toContain('203');
    expect(networkKey('203.0.113.7', CODE)).toBe(k);
    expect(networkKey('203.0.113.8', CODE)).not.toBe(k);
    expect(networkKey('203.0.113.7', `${CODE}-new`)).not.toBe(k);
  });
});

describe('codeMessage: what the teacher page says (src/data/teacherCode.ts)', () => {
  it('neutral sentences: tries left, wait time, or the whole-site limit; nothing about the code', async () => {
    const { codeMessage, CODE_OK, CODE_SITE_BUSY } = await import('../../src/data/teacherCode');
    expect(codeMessage({ result: 'ok' })).toBe(CODE_OK);
    expect(codeMessage({ result: 'wrong', triesLeft: 4 })).toBe('That code is not right. You have 4 tries left.');
    expect(codeMessage({ result: 'wrong', triesLeft: 1 })).toBe('That code is not right. You have 1 try left.');
    expect(codeMessage({ result: 'locked', minutes: 60 })).toBe('Too many tries. Try again in 60 minutes, or ask the site owner.');
    expect(codeMessage({ result: 'locked', minutes: 1 })).toBe('Too many tries. Try again in 1 minute, or ask the site owner.');
    expect(codeMessage({ result: 'locked', minutes: 120 })).toBe('Too many tries. Try again in 2 hours, or ask the site owner.');
    expect(codeMessage({ result: 'locked', minutes: 1440 })).toBe('Too many tries. Try again in 24 hours, or ask the site owner.');
    expect(codeMessage({ result: 'locked' })).toBe(CODE_SITE_BUSY);
    expect(CODE_SITE_BUSY).toBe('Too many tries. Try later, or ask the site owner.');
  });
});
