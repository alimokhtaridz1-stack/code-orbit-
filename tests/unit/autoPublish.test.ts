// Auto-publish from GitHub (.github/workflows/deploy.yml, called by tests.yml) and its one-time Google Cloud setup
// (scripts/setup-github-deploy.sh), plus the live site check that ends each publish (scripts/check-live.mjs).
// The workflow can only be run on GitHub, so these tests read the files as text.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkLive, NOTICE as LIVE_NOTICE, scriptsOf } from '../../scripts/check-live.mjs';
import { NOTICE } from '../../src/config.ts';

const root = resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');
const deploy = read('.github/workflows/deploy.yml');
const tests = read('.github/workflows/tests.yml');
const setup = read('scripts/setup-github-deploy.sh');

/** The workflow without comment lines, so a comment cannot satisfy a check. */
const code = (yml: string) => yml.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');
/** The lines of a top-level or job block, from its key up to the next line indented the same or less. */
function block(yml: string, key: string, indent: number): string {
  const lines = yml.split('\n');
  const start = lines.findIndex((l) => l === `${' '.repeat(indent)}${key}:` || l.startsWith(`${' '.repeat(indent)}${key}: `));
  if (start < 0) return '';
  const out = [lines[start]];
  for (const l of lines.slice(start + 1)) {
    if (l.trim() !== '' && l.length - l.trimStart().length <= indent) break;
    out.push(l);
  }
  return out.join('\n');
}
const permissionLines = (b: string) => b.split('\n').slice(1).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).sort();

const PROVIDER = 'projects/175922670367/locations/global/workloadIdentityPools/github/providers/code-orbit';
const SERVICE_ACCOUNT = 'github-deploy@code-orbit-8545e.iam.gserviceaccount.com';
const CONDITION =
  "assertion.repository == '${REPO}' && assertion.repository_owner == '${OWNER}' && assertion.ref == '${BRANCH_REF}'";

describe('the Deploy workflow', () => {
  const d = code(deploy);
  const job = block(d, 'deploy', 2);

  it('runs only when Tests calls it, or by hand', () => {
    expect(block(d, 'on', 0).split('\n').slice(1).map((l) => l.trim()).filter(Boolean)).toEqual(['workflow_call:', 'workflow_dispatch:']);
  });

  it('runs only for this repository, the branch build/quiz-app, and a push or a manual run', () => {
    const guard = /\n {4}if: >-\n((?: {6}.*\n)+)/.exec(job)?.[1]?.replace(/\s+/g, ' ').trim();
    expect(guard).toBe(
      "github.repository == 'alimokhtaridz1-stack/code-orbit-' && github.ref == 'refs/heads/build/quiz-app' && " +
        "(github.event_name == 'push' || github.event_name == 'workflow_dispatch')",
    );
  });

  it('asks for nothing but reading the code and a sign-in token', () => {
    expect(permissionLines(block(d, 'permissions', 0))).toEqual(['contents: read', 'id-token: write']);
    expect(permissionLines(block(job, 'permissions', 4))).toEqual(['contents: read', 'id-token: write']);
  });

  it('publishes one at a time and never stops a publish half-way, in the production environment', () => {
    expect(job).toMatch(/\n {4}concurrency:\n {6}group: deploy-production\n {6}cancel-in-progress: false\n/);
    expect(job).toMatch(/\n {4}environment: production\n/);
  });

  it('checks out the exact tested commit without keeping the GitHub token', () => {
    expect(d).toMatch(/uses: actions\/checkout@[0-9a-f]{40} # v[\d.]+\n {8}with:\n(?: {10}#.*\n)* {10}ref: \$\{\{ github\.sha \}\}\n {10}persist-credentials: false\n/);
  });

  it('pins every action to a full commit', () => {
    const uses = [...d.matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThanOrEqual(3);
    for (const u of uses) expect(u).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
  });

  it('uses no GitHub secrets', () => {
    expect(deploy).not.toMatch(/secrets\./);
    expect(deploy).not.toMatch(/credentials_json|GOOGLE_APPLICATION_CREDENTIALS:/);
  });

  it('signs in keylessly as github-deploy and tests the sign-in in that step', () => {
    const auth = /- name: Sign in to Google Cloud\n {8}id: auth\n {8}uses: google-github-actions\/auth@[0-9a-f]{40} # v3\.0\.0\n {8}with:\n([\s\S]*?)\n {6}- /.exec(d)?.[1] ?? '';
    expect(auth).toContain(`workload_identity_provider: ${PROVIDER}`);
    expect(auth).toContain(`service_account: ${SERVICE_ACCOUNT}`);
    expect(auth).toContain('token_format: access_token');
    expect(d).toMatch(/if: failure\(\) && steps\.auth\.outcome == 'failure'\n {8}run: \|\n {10}echo "::error title=Not published::.*setup-github-deploy\.sh"/);
  });

  it('reads the production settings from Secret Manager without printing them, and never the teacher code', () => {
    expect(d).toContain('gcloud secrets versions access latest --secret=CODE_ORBIT_ENV_PRODUCTION --project code-orbit-8545e > .env.production.local');
    expect(d).toContain("printf 'FUNCTIONS_REGION=%s\\n' 'me-central1' > functions/.env.code-orbit-8545e");
    expect(d).not.toMatch(/\b(?:cat|less|more|head|tail)\b[^\n]*\.env/);
    expect(d).not.toMatch(/TEACHER_INVITE_CODE|SCHEDULE_REGION/);
  });

  it('publishes functions, Firestore and Hosting to the real project after signing in, then checks the live site', () => {
    const steps = [...d.matchAll(/- name: (.+)/g)].map((m) => m[1]);
    expect(steps.indexOf('Sign in to Google Cloud')).toBeLessThan(steps.indexOf('Production settings from Secret Manager'));
    expect(steps.indexOf('Production settings from Secret Manager')).toBeLessThan(steps.indexOf('Publish'));
    expect(steps.indexOf('Publish')).toBeLessThan(steps.indexOf('Check the live site'));
    expect(d).toContain(['npx firebase', 'deploy --only functions,firestore,hosting --project code-orbit-8545e --non-interactive --force'].join(' '));
    expect(d).toContain('node scripts/check-live.mjs https://code-practice-uae-2027.web.app');
  });
});

describe('the Tests workflow', () => {
  const t = code(tests);
  const job = block(t, 'deploy', 2);

  it('calls Deploy only after every test passed on a push to build/quiz-app in this repository', () => {
    expect(job).toMatch(/\n {4}needs: tests\n/);
    expect(job).toMatch(/\n {4}uses: \.\/\.github\/workflows\/deploy\.yml\s*$/);
    const guard = /\n {4}if: >-\n((?: {6}.*\n)+)/.exec(job)?.[1]?.replace(/\s+/g, ' ').trim();
    expect(guard).toBe(
      "success() && github.event_name == 'push' && github.ref == 'refs/heads/build/quiz-app' && github.repository == 'alimokhtaridz1-stack/code-orbit-'",
    );
    expect(permissionLines(block(job, 'permissions', 4))).toEqual(['contents: read', 'id-token: write']);
  });

  it('keeps only reading rights for the tests, and never cancels a run on build/quiz-app', () => {
    expect(permissionLines(block(t, 'permissions', 0))).toEqual(['contents: read']);
    expect(block(t, 'concurrency', 0)).toContain("cancel-in-progress: ${{ github.ref != 'refs/heads/build/quiz-app' }}");
  });

  it('pins every action to a full commit and uses no secrets', () => {
    for (const m of t.matchAll(/^\s*-?\s*uses:\s*(\S+)/gm)) expect(m[1]).toMatch(/^(?:[\w.-]+\/[\w.-]+@[0-9a-f]{40}|\.\/\.github\/workflows\/deploy\.yml)$/);
    expect(tests).not.toMatch(/secrets\./);
  });
});

describe('the one-time setup script', () => {
  it('is valid bash that stops on the first error', () => {
    expect(setup.startsWith('#!/usr/bin/env bash\n')).toBe(true);
    expect(setup).toMatch(/^set -euo pipefail$/m);
    const r = spawnSync('bash', ['-n', join(root, 'scripts/setup-github-deploy.sh')], { encoding: 'utf8' });
    if (r.error) return; // no bash on this computer
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
  });

  it('only trusts GitHub tokens from this repository, its owner, build/quiz-app, deploy.yml and a push or manual run', () => {
    expect(setup).toContain(CONDITION);
    expect(setup).toContain("assertion.job_workflow_ref == '${REPO}/.github/workflows/deploy.yml@${BRANCH_REF}'");
    expect(setup).toContain("assertion.event_name in ['push', 'workflow_dispatch']");
    expect(setup).not.toContain('startsWith');
    expect(setup).toContain('REPO=alimokhtaridz1-stack/code-orbit-\n');
    expect(setup).toContain('OWNER=alimokhtaridz1-stack\n');
    expect(setup).toContain('BRANCH_REF=refs/heads/build/quiz-app\n');
    expect(setup).toContain('--issuer-uri="https://token.actions.githubusercontent.com"');
    expect(setup).toContain('google.subject=assertion.sub,attribute.repository=assertion.repository');
    expect(setup).toContain('principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${REPO}');
  });

  it('creates the names the workflow uses', () => {
    expect(setup).toContain('PROJECT_ID=code-orbit-8545e\n');
    expect(setup).toContain('PROJECT_NUMBER=175922670367\n');
    expect(setup).toContain('SA_NAME=github-deploy\n');
    expect(setup).toContain('POOL=github\n');
    expect(setup).toContain('PROVIDER=code-orbit\n');
    expect(setup).toContain('ENV_SECRET=CODE_ORBIT_ENV_PRODUCTION\n');
  });

  it('never prints the settings file and never reads or sets the teacher code', () => {
    const lines = setup.split('\n').filter((l) => !/^\s*#/.test(l));
    for (const l of lines) {
      if (/ENV_FILE|\.env/.test(l)) expect(l).not.toMatch(/\b(?:cat|echo|printf|less|more|head|tail|say)\b[^\n]*\$\{?ENV_FILE\b(?!\s+is missing)/);
      expect(l).not.toMatch(/set -x|secrets versions access[^|]*\$\{?TEACHER_SECRET|secrets versions add "\$TEACHER_SECRET"/);
    }
    expect(setup).toMatch(/versions access latest --secret="\$ENV_SECRET"[^\n]*\| cmp -s - "\$ENV_FILE"/);
    expect(setup).not.toMatch(/functions:secrets:set/);
  });

  it('stops with a plain message when the settings file is missing', () => {
    expect(setup).toContain('[ -s "$ENV_FILE" ] || stop "$ENV_FILE is missing or empty in this folder.');
  });

  it('holds no email address', () => {
    const emails = [...setup.matchAll(/[\w.+-]+@[\w-]+\.[\w.-]+/g)].map((m) => m[0]);
    expect(emails.every((e) => e.endsWith('.gserviceaccount.com') || e.startsWith('${'))).toBe(true);
    expect(deploy.match(/[\w.+-]+@[\w-]+\.[\w.-]+/g)?.every((e) => e.endsWith('.gserviceaccount.com'))).toBe(true);
  });

  it('ends with the plain next step', () => {
    expect(setup.trimEnd().endsWith('say "Done. Push to build/quiz-app, and the site updates after the tests pass."')).toBe(true);
  });
});

describe('the live site check', () => {
  const site = 'https://site.example';
  const page = (script: string, preload: string) =>
    `<!doctype html><script type="module" crossorigin src="./assets/${script}"></script><link rel="modulepreload" crossorigin href="./assets/${preload}">`;
  const pages: Record<string, string> = { '/': page('index.js', 'copy.js'), '/teacher': page('teacher.js', 'copy.js'), '/privacy': page('privacy.js', 'copy.js') };
  const assets: Record<string, string> = { '/assets/index.js': 'x', '/assets/teacher.js': 'y', '/assets/privacy.js': 'z', '/assets/copy.js': `const n="${NOTICE}"` };
  const fakeFetch = (over: Record<string, { status: number; body?: string }> = {}) =>
    (async (url: string | URL | Request) => {
      const p = String(url).slice(site.length);
      const hit = over[p] ?? (p in pages ? { status: 200, body: pages[p] } : p in assets ? { status: 200, body: assets[p] } : { status: 404 });
      return new Response(hit.body ?? '', { status: hit.status });
    }) as typeof fetch;

  it('uses the same notice as the site', () => {
    expect(LIVE_NOTICE).toBe(NOTICE);
  });

  it('finds the scripts a page loads and preloads', () => {
    expect(scriptsOf(pages['/']!)).toEqual(['/assets/index.js', '/assets/copy.js']);
  });

  it('passes when every page answers 200 and shows the notice', async () => {
    expect(await checkLive({ base: site + '/', fetchImpl: fakeFetch(), tries: 1 })).toEqual([]);
  });

  it('fails when a page is missing or the notice is gone, after trying again', async () => {
    const log: string[] = [];
    const problems = await checkLive({
      base: site,
      fetchImpl: fakeFetch({ '/teacher': { status: 404 }, '/assets/copy.js': { status: 200, body: 'no notice' } }),
      tries: 2,
      waitMs: 0,
      log: (l) => log.push(l),
    });
    expect(problems).toContain('/teacher answered 404, not 200.');
    expect(problems).toContain(`/ does not show the notice "${NOTICE}".`);
    expect(log).toHaveLength(1);
  });

  it('fails when the live pages are not the ones just built', async () => {
    const dist = await mkdtemp(join(tmpdir(), 'live-'));
    try {
      await writeFile(join(dist, 'index.html'), pages['/']!);
      await writeFile(join(dist, 'teacher.html'), 'a newer page');
      await writeFile(join(dist, 'privacy.html'), pages['/privacy']!);
      const problems = await checkLive({ base: site, fetchImpl: fakeFetch(), dist, tries: 1 });
      expect(problems).toEqual(['/teacher is not the page that was just built (an older release is still live).']);
    } finally {
      await rm(dist, { recursive: true, force: true });
    }
  });
});
