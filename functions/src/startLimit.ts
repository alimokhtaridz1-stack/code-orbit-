// The start limit's pure parts: the 10-minute window, where a network's starts are counted, and which networks
// are counted. No Firebase imports, so the unit tests can load it (tests/unit/startLimit.test.ts). The Firestore
// part is startGate.ts.
//
// Two limits on startTry, both per fixed 10-minute window:
// - per nickname per link: counted from the saved tries themselves (no extra documents);
// - per network across the whole site: counted in startLimits, spread over a few shard documents so a whole
//   classroom behind one address does not fight over one document. A shard's id is a keyed hash of the window
//   and the network, so the stored ids change every window and do not contain the address. Firestore TTL
//   (expireAt) deletes them once the window is over.
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { isPublic } from './codeLock';

export const START_WINDOW_MS = 10 * 60_000;
/** Tries one nickname can start on one link in 10 minutes. */
export const NICKNAME_START_LIMIT = 10;
/** Tries one network can start across the whole site in one 10-minute window. */
export const NETWORK_START_LIMIT = 200;
/** Shard documents per network per window. */
export const START_SHARDS = 4;
/** The collection of network counters (firestore.rules: no client access). */
export const START_LIMITS = 'startLimits';

// A fixed key: the ids only need to be different for each window and network, and not show the address.
const SHARD_KEY = 'code-orbit/start-limit/v1';

/** The number of the fixed 10-minute window `now` is in. */
export const windowOf = (now: number): number => Math.floor(now / START_WINDOW_MS);

/** When a window ends (the next one starts). */
export const windowEnd = (window: number): number => (window + 1) * START_WINDOW_MS;

/** The shard document ids of a network in a window: the same all through the window, new in the next one. */
export function shardIds(network: string, window: number): string[] {
  const h = createHmac('sha256', SHARD_KEY).update(`${window}:${network}`, 'utf8').digest('hex');
  return Array.from({ length: START_SHARDS }, (_, i) => `${h}-${i}`);
}

/** A shard as read: its count and its expireAt in milliseconds. */
export type Shard = { count?: unknown; expireAt?: unknown } | undefined;

/** The starts counted in a window. Missing, expired (TTL may delete late) and broken shards count 0. */
export function sumShards(shards: readonly Shard[], now: number): number {
  let sum = 0;
  for (const s of shards) {
    if (!s || typeof s.expireAt !== 'number' || !(s.expireAt > now)) continue;
    if (Number.isInteger(s.count) && (s.count as number) > 0) sum += s.count as number;
  }
  return sum;
}

/**
 * Whether a network (networkOf in codeLock.ts: an IPv4 address or an IPv6 /64) is counted. Only public ones:
 * in production Google's front end always adds the caller's public address. Loopback and private addresses (the
 * emulator, tests without X-Forwarded-For) and anything unreadable are not counted.
 */
export function countsNetwork(network: string): boolean {
  if (isIP(network) === 4) return isPublic(network);
  if (network.endsWith('::/64')) {
    const prefix = network.slice(0, -3);
    // The all-zero /64 holds :: and ::1 (unspecified and loopback).
    if (isIP(prefix) !== 6 || /^(0+:){4}:$/.test(prefix)) return false;
    return isPublic(prefix);
  }
  return false;
}
