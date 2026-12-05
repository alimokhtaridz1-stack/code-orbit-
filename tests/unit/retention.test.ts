// Automatic deletion: each try (and its built questions) gets `expireAt`. A daily job on the quiz server
// (cleanupOldTries) deletes everything past it; Firestore TTL policies are a backstop.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { AUTO_DELETE, AUTO_DELETE_DELAY, expireAtMillis, isExpired, RETENTION_DAYS } from '../../src/quiz/retention';

const DAY = 86_400_000;

describe('retention', () => {
  it('keeps tries 30 days', () => {
    expect(RETENTION_DAYS).toBe(30);
  });

  it('expireAt is exactly 30 days after the start', () => {
    expect(expireAtMillis(0)).toBe(30 * DAY);
    // 1 December 2026 (UTC) plus 30 days is 31 December 2026 (UTC), at the same time of day.
    const start = Date.UTC(2026, 11, 1, 9, 30, 15, 250);
    expect(expireAtMillis(start)).toBe(Date.UTC(2026, 11, 31, 9, 30, 15, 250));
    expect(expireAtMillis(start) - start).toBe(RETENTION_DAYS * DAY);
  });

  it('a try is expired from the exact millisecond of expireAt, not one millisecond before', () => {
    const start = Date.UTC(2026, 11, 1, 9, 30, 15, 250);
    const expireAt = expireAtMillis(start);
    expect(isExpired(expireAt, expireAt)).toBe(true);
    expect(isExpired(expireAt, expireAt + 1)).toBe(true);
    expect(isExpired(expireAt, expireAt - 1)).toBe(false);
    expect(isExpired(expireAt, start + 29 * DAY)).toBe(false);
    expect(isExpired(expireAt, start + 30 * DAY)).toBe(true);
  });

  it('refuses a start that is not a time', () => {
    expect(() => expireAtMillis(Number.NaN)).toThrow();
    expect(() => expireAtMillis(Number.POSITIVE_INFINITY)).toThrow();
  });

  it('says it plainly, with the daily delay, in short sentences', () => {
    expect(AUTO_DELETE).toBe('Tries are deleted automatically 30 days after they start.');
    expect(AUTO_DELETE_DELAY).toBe('Deletion runs once a day, so it can take up to one more day.');
    for (const sentence of [AUTO_DELETE, AUTO_DELETE_DELAY]) expect(sentence.split(' ').length).toBeLessThanOrEqual(25);
  });

  it('SETUP says it plainly too, and no 90-day period is left anywhere', () => {
    const setup = readFileSync('SETUP.md', 'utf8').replace(/\s+/g, ' ');
    expect(setup).toContain(AUTO_DELETE);
    expect(setup).toContain(AUTO_DELETE_DELAY);
    expect(setup).toContain('VITE_RETENTION_PERIOD=30 days after each try. Then it is deleted automatically.');
    expect(setup).not.toMatch(/Nothing is deleted automatically/);
    for (const file of ['SETUP.md', 'README.md', 'src/quiz/retention.ts', 'src/privacy/Privacy.tsx', 'functions/src/index.ts', 'functions/src/cleanup.ts']) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/\b90[ -]?days?\b/i);
    }
  });

  it('the privacy page uses the sentence and no longer says nothing is deleted', () => {
    const page = readFileSync('src/privacy/Privacy.tsx', 'utf8');
    expect(page).toContain('AUTO_DELETE');
    expect(page).not.toMatch(/Nothing is deleted automatically/);
    // The start limit's network counters (startLimits) are named, with their scrambled address and deletion.
    expect(page).toContain('counts how many tries are started from each network. It keeps only a scrambled form of the network address, and deletes it automatically, usually within a day.');
  });
});

describe('expireAt in firestore.indexes.json: TTL backstop plus the index the daily cleanup queries', () => {
  type Override = { collectionGroup: string; fieldPath: string; ttl?: boolean; indexes: unknown[] };
  const spec = JSON.parse(readFileSync('firestore.indexes.json', 'utf8')) as { indexes: unknown[]; fieldOverrides: Override[] };

  it('keeps the TTL policies on tries, built questions and student IDs, with only a collection-group ascending index', () => {
    const ttl = spec.fieldOverrides.filter((f) => f.ttl === true);
    expect(ttl.map((f) => `${f.collectionGroup}.${f.fieldPath}`).sort())
      .toEqual(['attemptIdentities.expireAt', 'attempts.expireAt', 'codeTries.expireAt', 'private.expireAt', 'startLimits.expireAt']);
    // cleanupOldTries runs collectionGroup(...).where('expireAt', '<=', now).orderBy('expireAt') on all three groups.
    for (const f of ttl.filter((x) => x.collectionGroup !== 'codeTries' && x.collectionGroup !== 'startLimits')) expect(f.indexes).toEqual([{ order: 'ASCENDING', queryScope: 'COLLECTION_GROUP' }]);
  });

  it('student IDs have the composite index the teacher history query needs, and no single-field index', () => {
    // loadStudentIdHistory queries attemptIdentities by studentId, newest first (src/data/teacher.ts).
    // Without this composite index that query fails in production; the emulator ignores indexes, so
    // this spec is the only guard. The single-field exemption stays: every studentId query uses the composite.
    const indexes = spec.indexes as { collectionGroup: string; queryScope: string; fields: { fieldPath: string; order: string }[] }[];
    expect(indexes).toContainEqual({
      collectionGroup: 'attemptIdentities', queryScope: 'COLLECTION',
      fields: [{ fieldPath: 'studentId', order: 'ASCENDING' }, { fieldPath: 'createdAt', order: 'DESCENDING' }],
    });
    expect(spec.fieldOverrides.find((f) => f.collectionGroup === 'attemptIdentities' && f.fieldPath === 'studentId'))
      .toEqual({ collectionGroup: 'attemptIdentities', fieldPath: 'studentId', indexes: [] });
  });

  it('wrong teacher code tries (codeTries) are deleted by TTL after expireAt; nothing queries them by date', () => {
    expect(spec.fieldOverrides.find((f) => f.collectionGroup === 'codeTries')).toEqual({ collectionGroup: 'codeTries', fieldPath: 'expireAt', ttl: true, indexes: [] });
  });

  it('start limit counters (startLimits) are deleted by TTL after expireAt; nothing queries them by date', () => {
    expect(spec.fieldOverrides.find((f) => f.collectionGroup === 'startLimits')).toEqual({ collectionGroup: 'startLimits', fieldPath: 'expireAt', ttl: true, indexes: [] });
  });

  it('passes the firebase-tools deploy check', () => {
    // The same check `firebase deploy --only firestore:indexes` runs before it sends anything.
    const require = createRequire(import.meta.url);
    const { FirestoreApi } = require('firebase-tools/lib/firestore/api') as { FirestoreApi: new () => { validateSpec(s: unknown): void } };
    expect(() => new FirestoreApi().validateSpec(spec)).not.toThrow();
    expect(() => new FirestoreApi().validateSpec({ ...spec, fieldOverrides: [{ collectionGroup: 'attempts', fieldPath: 'expireAt', ttl: 'yes', indexes: [] }] })).toThrow();
  });
});
