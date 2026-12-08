// Checks what the built website contains: production builds need the public Firebase settings, never include
// the emulator test sign-in, and the student code never includes Firebase Auth.
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { build, type Rollup } from 'vite';

const root = resolve(import.meta.dirname, '../..');
const SETTINGS = {
  VITE_FIREBASE_API_KEY: 'test-key', VITE_FIREBASE_AUTH_DOMAIN: 'example.invalid', VITE_FIREBASE_PROJECT_ID: 'demo-x', VITE_FIREBASE_APP_ID: 'test-app',
};

/** Builds the data modules as entries, in memory. Returns the code each entry loads, with its imports. */
async function buildData(env: Record<string, string>): Promise<Record<string, string>> {
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const out = await build({
    configFile: false, root, logLevel: 'silent', mode: 'production',
    build: {
      write: false, minify: false,
      rollupOptions: {
        input: { student: resolve(root, 'src/data/student.ts'), teacher: resolve(root, 'src/data/teacher.ts'), auth: resolve(root, 'src/data/auth.ts') },
        preserveEntrySignatures: 'strict', // keep every export, so nothing the pages may use is left out
      },
    },
  }) as Rollup.RollupOutput;
  const chunks = new Map(out.output.filter((o): o is Rollup.OutputChunk => o.type === 'chunk').map((c) => [c.fileName, c]));
  const loaded = (c: Rollup.OutputChunk, seen = new Set<string>()): string => {
    if (seen.has(c.fileName)) return '';
    seen.add(c.fileName);
    return c.code + c.imports.map((f) => loaded(chunks.get(f)!, seen)).join('\n');
  };
  const result: Record<string, string> = {};
  for (const c of chunks.values()) if (c.isEntry) result[c.name] = loaded(c);
  return result;
}

afterEach(() => { vi.unstubAllEnvs(); });

describe('built data code', () => {
  it('production: no test sign-in, and the student code has no Firebase Auth', async () => {
    const code = await buildData(SETTINGS);
    expect(Object.values(code).join('\n')).not.toContain('__testSignIn');
    expect(code.auth).toContain('identitytoolkit');
    expect(code.student).not.toContain('identitytoolkit');
    expect(code.student).not.toContain('signInWithIdp');
    expect(code.student).toContain('test-key');
  }, 60_000);

  it('emulator builds include the test sign-in', async () => {
    const code = await buildData({ VITE_USE_EMULATORS: 'true' });
    expect(code.auth).toContain('__testSignIn');
    expect(code.student).not.toContain('identitytoolkit');
  }, 60_000);

  it('a production build stops with a clear error when public Firebase settings are missing', async () => {
    for (const k of Object.keys(SETTINGS)) vi.stubEnv(k, '');
    vi.stubEnv('VITE_USE_EMULATORS', '');
    await expect(build({ root, configFile: resolve(root, 'vite.config.ts'), logLevel: 'silent', mode: 'production', build: { write: false } }))
      .rejects.toThrow(/Firebase settings are missing: VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_APP_ID/);
  }, 60_000);
});

describe('firebaseSettings', async () => {
  const { firebaseSettings } = await import('../../src/config');
  it('uses the made-up project with the emulators and needs every public setting otherwise', () => {
    expect(firebaseSettings({ VITE_USE_EMULATORS: 'true' }).projectId).toBe('demo-code-orbit');
    expect(firebaseSettings({ ...SETTINGS, VITE_FIREBASE_APP_ID: ' test-app ' })).toEqual({
      apiKey: 'test-key', authDomain: 'example.invalid', projectId: 'demo-x', appId: 'test-app',
    });
    expect(() => firebaseSettings({ ...SETTINGS, VITE_FIREBASE_PROJECT_ID: ' ' })).toThrow('Firebase settings are missing: VITE_FIREBASE_PROJECT_ID.');
  });
});
