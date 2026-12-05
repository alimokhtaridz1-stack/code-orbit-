// The teacher code's pure parts: the constant-time compare, the input check, the lockout maths and the caller's
// network. No Firebase imports, so the unit tests can load it (tests/unit/teacherCode.test.ts).
// The code itself is never logged, stored or sent back: only its keyed hash is compared.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

/** Wrong tries before a lock, per account and per network. */
export const MAX_TRIES = 5;
export const FIRST_LOCK_MS = 60 * 60_000;
export const MAX_LOCK_MS = 24 * 60 * 60_000;
/** Counters are kept this long after the last wrong try (Firestore TTL on expireAt deletes them). */
export const KEEP_MS = 24 * 60 * 60_000;
/** Wrong tries per clock hour across the whole site. Above it, every code try is refused until the hour ends. */
export const SITE_LIMIT = 30;
export const SITE_WINDOW_MS = 60 * 60_000;
/** A shorter code (such as "off") turns codes off, so a weak code can never be used. */
export const MIN_CODE_LENGTH = 12;
export const MAX_GUESS_LENGTH = 200;

// A fixed key: both sides are hashed with it, so the compare always works on two 32-byte digests.
const COMPARE_KEY = 'code-orbit/teacher-code/compare/v1';

const chars = (s: string): number => [...s].length;

/** Spaces around the code are ignored, and Unicode is compared in one form (NFC). Letter case counts. */
export const normaliseCode = (s: string): string => s.trim().normalize('NFC');

/** Codes are on only with a code of at least 12 characters. */
export const codeIsOn = (secret: string | undefined): secret is string =>
  typeof secret === 'string' && chars(normaliseCode(secret)) >= MIN_CODE_LENGTH;

const digest = (s: string): Buffer => createHmac('sha256', COMPARE_KEY).update(normaliseCode(s), 'utf8').digest();

/** Compares in constant time: the time does not depend on how much of the guess is right, or on its length. */
export function codeMatches(guess: string, secret: string): boolean {
  return timingSafeEqual(digest(guess), digest(secret));
}

/** The guess from `{ code }`: a string of 1-200 characters that is not only spaces. Anything else gives null. */
export function parseCode(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data) || Object.getPrototypeOf(data) !== Object.prototype) return null;
  const keys = Object.keys(data);
  if (keys.length !== 1 || keys[0] !== 'code') return null;
  const code = (data as { code: unknown }).code;
  if (typeof code !== 'string' || code.length > MAX_GUESS_LENGTH * 2 || chars(code) > MAX_GUESS_LENGTH) return null;
  if (normaliseCode(code) === '') return null;
  return code;
}

// ---------- Lockout ----------

/** One account's or one network's wrong tries since its last lock, how many locks, and until when it is locked. */
export type Counter = { fails: number; locks: number; lockedUntil: number };
export const FRESH: Counter = { fails: 0, locks: 0, lockedUntil: 0 };

const count = (v: unknown): number => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : 0);

/** A saved counter. A missing or expired one (TTL may delete late) is fresh. */
export function readCounter(d: { fails?: unknown; locks?: unknown; lockedUntil?: unknown; expireAt?: unknown } | undefined, now: number): Counter {
  if (!d || typeof d.expireAt !== 'number' || !(d.expireAt > now)) return FRESH;
  const lockedUntil = typeof d.lockedUntil === 'number' && Number.isFinite(d.lockedUntil) ? d.lockedUntil : 0;
  return { fails: Math.min(count(d.fails), MAX_TRIES - 1), locks: count(d.locks), lockedUntil };
}

/** How long a lock lasts: 1 hour, then twice as long each time, at most 24 hours. */
export const lockMs = (locks: number): number => Math.min(FIRST_LOCK_MS * 2 ** Math.max(0, locks - 1), MAX_LOCK_MS);

export const lockLeft = (c: Counter, now: number): number => Math.max(0, c.lockedUntil - now);

export const triesLeft = (c: Counter): number => MAX_TRIES - c.fails;

/** One more wrong try. The fifth locks: the tries start again from 0 when the lock ends. */
export function afterWrong(c: Counter, now: number): Counter {
  const fails = c.fails + 1;
  if (fails < MAX_TRIES) return { ...c, fails };
  const locks = c.locks + 1;
  return { fails: 0, locks, lockedUntil: now + lockMs(locks) };
}

/** The whole site's wrong tries in the current clock hour. */
export type SiteCount = { windowStart: number; fails: number };

export function readSite(d: { windowStart?: unknown; fails?: unknown } | undefined, now: number): SiteCount {
  const windowStart = now - (now % SITE_WINDOW_MS);
  if (!d || d.windowStart !== windowStart) return { windowStart, fails: 0 };
  return { windowStart, fails: count(d.fails) };
}

export const siteFull = (s: SiteCount): boolean => s.fails >= SITE_LIMIT;
export const afterSiteWrong = (s: SiteCount): SiteCount => ({ ...s, fails: s.fails + 1 });

// ---------- The caller's network ----------

const V4_PRIVATE = [/^10\./, /^127\./, /^0\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./];
/** A public address: not loopback, private, shared (CGNAT), link-local or unspecified. */
export function isPublic(ip: string): boolean {
  if (isIP(ip) === 4) return !V4_PRIVATE.some((r) => r.test(ip));
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:') && isIP(v6.slice(7)) === 4) return isPublic(v6.slice(7));
  return !(v6 === '::' || v6 === '::1' || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6));
}

/**
 * The caller's address. Google's front end adds the address it saw to the end of X-Forwarded-For; a client can only
 * add made-up addresses before it. So the right-most public address is used, then the right-most address of any
 * kind, then the connection's own address.
 */
export function clientAddress(forwardedFor: string | string[] | undefined, socketIp: string | undefined): string {
  const list = (Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor ?? '')
    .split(',').map((s) => s.trim()).filter((s) => isIP(s) !== 0);
  const pick = [...list].reverse().find(isPublic) ?? list[list.length - 1] ?? socketIp;
  return pick || 'unknown';
}

/** Eight 16-bit groups of an IPv6 address, or null. */
function v6Groups(ip: string): number[] | null {
  let text = ip.toLowerCase();
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (v4) {
    const p = v4[1]!.split('.').map(Number);
    text = `${text.slice(0, -v4[1]!.length)}${((p[0]! << 8) | p[1]!).toString(16)}:${((p[2]! << 8) | p[3]!).toString(16)}`;
  }
  const [head, tail] = text.split('::');
  const part = (s: string | undefined) => (s ? s.split(':').map((g) => parseInt(g, 16)) : []);
  const a = part(head);
  const b = part(tail);
  const groups = tail === undefined ? a : [...a, ...Array<number>(8 - a.length - b.length).fill(0), ...b];
  return groups.length === 8 && groups.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? groups : null;
}

/** The network to count tries for: an IPv4 address, or an IPv6 address's /64 (one home or school). */
export function networkOf(ip: string): string {
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return ip;
  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:') && isIP(lower.slice(7)) === 4) return lower.slice(7);
  const g = v6Groups(lower);
  return g ? `${g.slice(0, 4).map((x) => x.toString(16)).join(':')}::/64` : lower;
}

/** A keyed hash of the network: the address cannot be read back from it without the code. */
export const networkKey = (network: string, secret: string): string =>
  createHmac('sha256', normaliseCode(secret)).update(`network:${network}`, 'utf8').digest('hex');
