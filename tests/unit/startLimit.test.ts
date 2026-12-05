// The start limit's pure parts (functions/src/startLimit.ts): the 10-minute window, the network's shard ids,
// the shard sum and which networks are counted. The server tests (tests/functions/startLimit.test.ts) run the
// Firestore part against the emulators.
import { describe, expect, it } from 'vitest';
import {
  countsNetwork, NETWORK_START_LIMIT, NICKNAME_START_LIMIT, shardIds, START_LIMITS, START_SHARDS, START_WINDOW_MS, sumShards, windowEnd,
  windowOf,
} from '../../functions/src/startLimit';
import { clientAddress, networkOf } from '../../functions/src/codeLock';

const MIN = 60_000;
const T0 = Date.parse('2027-03-01T10:00:00Z');
const KEY = 'a'.repeat(64);

describe('the limits', () => {
  it('are 10 starts per nickname per link and 600 per network in a 10-minute window, kept in startLimits', () => {
    expect(START_WINDOW_MS).toBe(10 * MIN);
    expect(NICKNAME_START_LIMIT).toBe(10);
    expect(NETWORK_START_LIMIT).toBe(600);
    expect(START_SHARDS).toBe(4);
    expect(START_LIMITS).toBe('startLimits');
  });
});

describe('windowOf: fixed 10-minute windows', () => {
  it('is the same inside a window and the next one at its end', () => {
    expect(windowOf(T0)).toBe(T0 / START_WINDOW_MS);
    expect(windowOf(T0 + 10 * MIN - 1)).toBe(windowOf(T0));
    expect(windowOf(T0 + 10 * MIN)).toBe(windowOf(T0) + 1);
    expect(windowOf(T0 - 1)).toBe(windowOf(T0) - 1);
    expect(Number.isInteger(windowOf(T0 + 123_456))).toBe(true);
  });

  it('windowEnd is the start of the next window', () => {
    expect(windowEnd(windowOf(T0))).toBe(T0 + 10 * MIN);
    expect(windowEnd(windowOf(T0 + 9 * MIN))).toBe(T0 + 10 * MIN);
  });
});

describe('shardIds: where a network is counted in a window', () => {
  const NET = '203.0.113.42';
  const w = windowOf(T0);

  it('gives START_SHARDS different ids, the same ones every time inside a window', () => {
    const ids = shardIds(NET, w, KEY);
    expect(ids).toHaveLength(START_SHARDS);
    expect(new Set(ids).size).toBe(START_SHARDS);
    expect(shardIds(NET, windowOf(T0 + 9 * MIN), KEY)).toEqual(ids);
    // Valid Firestore document ids: no slashes, not too long.
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{64}-\d$/);
  });

  it('differ across windows and networks', () => {
    const ids = shardIds(NET, w, KEY);
    const next = shardIds(NET, w + 1, KEY);
    const other = shardIds('203.0.113.43', w, KEY);
    for (const id of next) expect(ids).not.toContain(id);
    for (const id of other) expect(ids).not.toContain(id);
  });

  it('depend on the random server key, and refuse a missing or short key', () => {
    const ids = shardIds(NET, w, KEY);
    for (const id of shardIds(NET, w, 'b'.repeat(64))) expect(ids).not.toContain(id);
    expect(() => shardIds(NET, w, '')).toThrow();
    expect(() => shardIds(NET, w, 'short')).toThrow();
  });

  it('never contain the address', () => {
    for (const net of [NET, '2001:db8:1:2::/64', '8.8.8.8']) {
      for (const id of shardIds(net, w, KEY)) {
        expect(id).not.toContain(net);
        expect(id).not.toContain(net.replace(/\./g, '-'));
        expect(id).not.toContain(net.split(/[.:]/).join(''));
      }
    }
  });
});

describe('sumShards: the starts counted in a window', () => {
  const live = T0 + 20 * MIN;

  it('adds the counts of live shards', () => {
    expect(sumShards([{ count: 3, expireAt: live }, { count: 5, expireAt: live }], T0)).toBe(8);
    expect(sumShards([], T0)).toBe(0);
  });

  it('ignores missing, expired and broken shards', () => {
    expect(sumShards([undefined, { count: 4, expireAt: live }, undefined], T0)).toBe(4);
    expect(sumShards([{ count: 50, expireAt: T0 }, { count: 50, expireAt: T0 - 1 }], T0)).toBe(0);
    expect(sumShards([
      { count: -3, expireAt: live }, { count: 1.5, expireAt: live }, { count: '7', expireAt: live }, { count: Number.NaN, expireAt: live },
      { count: 2 }, { count: 2, expireAt: 'later' }, { expireAt: live }, {},
    ], T0)).toBe(0);
  });
});

describe('countsNetwork: only public networks are counted', () => {
  it('counts public IPv4 addresses and public IPv6 /64s', () => {
    for (const n of ['203.0.113.42', '8.8.8.8', '198.18.0.1', networkOf('2001:db8:1:2:3:4:5:6'), networkOf('2a00:1450::1')]) {
      expect(countsNetwork(n), n).toBe(true);
    }
  });

  it('does not count loopback, private, link-local or unknown addresses (the emulator and tests without X-Forwarded-For)', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.16.9.9', '169.254.1.1', '100.64.0.1', '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) {
      expect(countsNetwork(networkOf(ip)), ip).toBe(false);
    }
    expect(countsNetwork('unknown')).toBe(false);
    expect(countsNetwork('')).toBe(false);
    expect(countsNetwork('not an address')).toBe(false);
  });

  it('a request without X-Forwarded-For from the emulator is not counted; one through Google\'s front end is', () => {
    expect(countsNetwork(networkOf(clientAddress(undefined, '127.0.0.1')))).toBe(false);
    expect(countsNetwork(networkOf(clientAddress(undefined, '::ffff:127.0.0.1')))).toBe(false);
    expect(countsNetwork(networkOf(clientAddress('10.0.0.1, 203.0.113.9', '169.254.1.1')))).toBe(true);
  });
});
