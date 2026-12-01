// Automatic deletion: each try (and its built questions) gets `expireAt`, and Firestore TTL deletes it then.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { AUTO_DELETE, AUTO_DELETE_DELAY, expireAtMillis, RETENTION_DAYS } from '../../src/quiz/retention';

const DAY = 86_400_000;

describe('retention', () => {
  it('keeps tries 90 days', () => {
    expect(RETENTION_DAYS).toBe(90);
  });

  it('expireAt is exactly 90 days after the start', () => {
    expect(expireAtMillis(0)).toBe(90 * DAY);
    // 1 December 2026 (UTC) plus 90 days is 1 March 2027 (UTC), at the same time of day.
    const start = Date.UTC(2026, 11, 1, 9, 30, 15, 250);
    expect(expireAtMillis(start)).toBe(Date.UTC(2027, 2, 1, 9, 30, 15, 250));
    expect(expireAtMillis(start) - start).toBe(RETENTION_DAYS * DAY);
  });

  it('refuses a start that is not a time', () => {
    expect(() => expireAtMillis(Number.NaN)).toThrow();
    expect(() => expireAtMillis(Number.POSITIVE_INFINITY)).toThrow();
  });

  it('says it plainly, with the TTL delay', () => {
    expect(AUTO_DELETE).toBe('Tries are deleted automatically 90 days after they start.');
    expect(AUTO_DELETE_DELAY).toMatch(/within 24 hours/);
  });

  it('SETUP says it plainly too', () => {
    const setup = readFileSync('SETUP.md', 'utf8').replace(/\s+/g, ' ');
    expect(setup).toContain(AUTO_DELETE);
    expect(setup).toMatch(/within 24 hours/);
    expect(setup).not.toMatch(/Nothing is deleted automatically/);
  });

  it('the privacy page uses the sentence and no longer says nothing is deleted', () => {
    const page = readFileSync('src/privacy/Privacy.tsx', 'utf8');
    expect(page).toContain('AUTO_DELETE');
    expect(page).not.toMatch(/Nothing is deleted automatically/);
  });
});

describe('TTL policies in firestore.indexes.json', () => {
  type Override = { collectionGroup: string; fieldPath: string; ttl?: boolean; indexes: unknown[] };
  const spec = JSON.parse(readFileSync('firestore.indexes.json', 'utf8')) as { indexes: unknown[]; fieldOverrides: Override[] };

  it('deletes tries and their built questions at expireAt, with expireAt not indexed', () => {
    const ttl = spec.fieldOverrides.filter((f) => f.ttl === true);
    expect(ttl.map((f) => `${f.collectionGroup}.${f.fieldPath}`).sort()).toEqual(['attempts.expireAt', 'private.expireAt']);
    for (const f of ttl) expect(f.indexes).toEqual([]);
  });

  it('passes the firebase-tools deploy check', () => {
    // The same check `firebase deploy --only firestore:indexes` runs before it sends anything.
    const require = createRequire(import.meta.url);
    const { FirestoreApi } = require('firebase-tools/lib/firestore/api') as { FirestoreApi: new () => { validateSpec(s: unknown): void } };
    expect(() => new FirestoreApi().validateSpec(spec)).not.toThrow();
    expect(() => new FirestoreApi().validateSpec({ ...spec, fieldOverrides: [{ collectionGroup: 'attempts', fieldPath: 'expireAt', ttl: 'yes', indexes: [] }] })).toThrow();
  });
});
