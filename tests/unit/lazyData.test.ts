import { describe, expect, it } from 'vitest';
import { lazyLoader } from '../../src/student/lazyData';

describe('lazyLoader', () => {
  it('shares one load between callers while it runs and after it succeeds', async () => {
    let loads = 0;
    const load = lazyLoader(async () => {
      loads++;
      return { ok: true };
    });
    const first = load();
    expect(load()).toBe(first);
    await expect(first).resolves.toEqual({ ok: true });
    await expect(load()).resolves.toEqual({ ok: true });
    expect(loads).toBe(1);
  });

  it('gives the first caller the failure, then loads afresh so Try again can recover', async () => {
    let loads = 0;
    const load = lazyLoader(async () => {
      loads++;
      if (loads === 1) throw new Error('chunk failed');
      return { ok: true };
    });
    await expect(load()).rejects.toThrow('chunk failed');
    await expect(load()).resolves.toEqual({ ok: true });
    expect(loads).toBe(2);
    // The recovered load is then shared like any other success.
    await expect(load()).resolves.toEqual({ ok: true });
    expect(loads).toBe(2);
  });

  it('keeps failing afresh while the load keeps failing, never caching a rejection', async () => {
    let loads = 0;
    const load = lazyLoader(async () => {
      loads++;
      throw new Error(`failure ${loads}`);
    });
    await expect(load()).rejects.toThrow('failure 1');
    await expect(load()).rejects.toThrow('failure 2');
    expect(loads).toBe(2);
  });
});
