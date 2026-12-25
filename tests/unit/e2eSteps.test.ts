// scripts/test-e2e.mjs runs these steps. On Windows it failed: with `shell: true` Node joined the arguments with
// spaces, so "npx playwright test" reached firebase as three arguments, and a folder with a space broke the path.
import { describe, expect, it } from 'vitest';
import { e2eSteps, quoteArg } from '../../scripts/e2e-steps.mjs';
import { RELEASE_SETTING_NAMES } from '../../src/config';

const NODE = '/usr/bin/node';

describe('quoteArg', () => {
  it('leaves plain words alone on every platform', () => {
    for (const platform of ['win32', 'linux', 'darwin'] as const) {
      expect(quoteArg('--trace', platform)).toBe('--trace');
      expect(quoteArg('tests/e2e/home.spec.ts', platform)).toBe('tests/e2e/home.spec.ts');
    }
  });

  it('uses double quotes for cmd.exe on Windows, and single quotes for sh elsewhere', () => {
    expect(quoteArg('teacher can sign in', 'win32')).toBe('"teacher can sign in"');
    expect(quoteArg("it's here", 'linux')).toBe(`'it'\\''s here'`);
    expect(quoteArg('a b', 'darwin')).toBe(`'a b'`);
  });

  it('refuses text that cmd.exe would change on Windows', () => {
    for (const bad of ['say "hi"', '100%', 'a&b', 'a|b', 'a^b', 'a<b', 'a>b']) {
      expect(() => quoteArg(bad, 'win32'), bad).toThrow(/Windows/);
    }
  });
});

describe('e2eSteps', () => {
  for (const [platform, root] of [['win32', 'C:\\Users\\Ali M\\code-orbit'], ['linux', '/home/a b/code-orbit']] as const) {
    it(`on ${platform}, runs Node with each tool's script, with no shell and the folder as one argument`, () => {
      const steps = e2eSteps({ root, platform, names: ['teacher can sign in', '--trace', 'off'], node: NODE });
      expect(steps.map((s) => s.label)).toEqual(['build the site', 'build the quiz server', 'run the browser tests']);
      for (const step of steps) {
        expect(step.command).toBe(NODE);
        expect(step.args[0]).toMatch(/\.(m?js)$/);
      }
      const sep = platform === 'win32' ? '\\' : '/';
      expect(steps[0]!.args.slice(1)).toEqual(['build', '--logLevel', 'warn']);
      expect(steps[0]!.args[0]).toBe([root, 'node_modules', 'vite', 'bin', 'vite.js'].join(sep));
      expect(steps[1]!.args).toEqual(['build.mjs']);
      expect(steps[1]!.cwd).toBe([root, 'functions'].join(sep));
      const [firebase, ...rest] = steps[2]!.args;
      expect(firebase).toBe([root, 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js'].join(sep));
      expect(rest.slice(0, 5)).toEqual(['emulators:exec', '--project', 'demo-code-orbit', '--only', 'auth,firestore,functions,storage']);
      // The script that firebase runs inside the emulators is one argument.
      expect(rest).toHaveLength(6);
      const quoted = platform === 'win32' ? '"teacher can sign in"' : `'teacher can sign in'`;
      expect(rest[5]).toBe(`npx playwright test ${quoted} --trace off`);
      expect(steps[2]!.env.CODE_ORBIT_E2E).toBe('true');
      expect(steps[0]!.env.VITE_USE_EMULATORS).toBe('true');
      for (const name of RELEASE_SETTING_NAMES) expect(steps[0]!.env[name], name).toBe('');
    });
  }

  it('passes --trace on to Playwright only, never to firebase or vite (npm run check uses -- --trace off)', () => {
    for (const platform of ['win32', 'linux'] as const) {
      for (const names of [['--trace', 'off'], ['--trace=on'], ['--trace', 'retain-on-failure', 'tests/e2e/home.spec.ts']]) {
        const steps = e2eSteps({ root: platform === 'win32' ? 'C:\\code orbit' : '/code orbit', platform, names, node: NODE });
        const script = steps[2]!.args.at(-1)!;
        expect(script, `${platform} ${names.join(' ')}`).toBe(`npx playwright test ${names.join(' ')}`);
        for (const step of steps) {
          const own = step === steps[2] ? step.args.slice(0, -1) : step.args;
          expect(own.some((a) => a.startsWith('--trace')), `${platform} ${step.label}`).toBe(false);
        }
      }
    }
  });
});
