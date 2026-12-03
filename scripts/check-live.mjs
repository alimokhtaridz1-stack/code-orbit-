// Checks the published site after a deploy: `node scripts/check-live.mjs https://code-practice-uae-2027.web.app`
// (the last step of .github/workflows/deploy.yml).
// For the student page (/), the teacher page (/teacher) and the privacy page (/privacy) it checks that:
// - the page answers 200;
// - the page's scripts answer 200 and one of them holds the notice "Unofficial practice quiz. Not made or approved by
//   Logiscool." (the pages draw it with JavaScript, so it is in a script, not in the HTML);
// - with a dist/ folder next to it, the page is the one just built (so the new release is live, not an old one).
// Hosting can take a few seconds to serve a new release everywhere, so a failed check is tried again a few times.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Same text as NOTICE in src/config.ts (a unit test checks this). */
export const NOTICE = 'Unofficial practice quiz. Not made or approved by Logiscool.';
/** Address on the site -> file in dist/. */
export const PAGES = { '/': 'index.html', '/teacher': 'teacher.html', '/privacy': 'privacy.html' };

/** The script files a page loads or preloads, as addresses relative to the site. */
export function scriptsOf(html) {
  const out = new Set();
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*\s(?:src|href)="([^"]+\.js)"/g)) out.add(m[1].replace(/^\.?\//, '/'));
  return [...out];
}

/**
 * Problems with one page, as plain sentences (empty when it is fine).
 * @param {string} base the site address, without a trailing slash
 * @param {string} page an address from PAGES
 * @param {typeof fetch} fetchImpl
 * @param {string | undefined} built the page from dist/, if there is one
 */
export async function checkPage(base, page, fetchImpl, built) {
  const res = await fetchImpl(base + page, { redirect: 'manual', cache: 'no-store' });
  if (res.status !== 200) return [`${page} answered ${res.status}, not 200.`];
  const html = await res.text();
  const problems = [];
  if (built !== undefined && html !== built) problems.push(`${page} is not the page that was just built (an older release is still live).`);
  const scripts = scriptsOf(html);
  if (scripts.length === 0) return [...problems, `${page} loads no scripts.`];
  let hasNotice = false;
  for (const script of scripts) {
    const r = await fetchImpl(base + script, { cache: 'no-store' });
    if (r.status !== 200) {
      problems.push(`${page}: ${script} answered ${r.status}, not 200.`);
      continue;
    }
    if ((await r.text()).includes(NOTICE)) hasNotice = true;
  }
  if (!hasNotice) problems.push(`${page} does not show the notice "${NOTICE}".`);
  return problems;
}

/**
 * Checks every page, trying again while there are problems. Returns the problems of the last try (empty = all fine).
 * @param {{ base: string; fetchImpl?: typeof fetch; dist?: string; tries?: number; waitMs?: number; log?: (line: string) => void }} opts
 */
export async function checkLive({ base, fetchImpl = fetch, dist, tries = 6, waitMs = 10000, log = () => {} }) {
  const site = base.replace(/\/+$/, '');
  const built = {};
  if (dist) for (const file of Object.values(PAGES)) built[file] = await readFile(path.join(dist, file), 'utf8').catch(() => undefined);
  let problems = [];
  for (let attempt = 1; attempt <= tries; attempt++) {
    problems = [];
    for (const [page, file] of Object.entries(PAGES)) {
      try {
        problems.push(...(await checkPage(site, page, fetchImpl, built[file])));
      } catch (e) {
        problems.push(`${page} could not be opened (${e instanceof Error ? e.message : String(e)}).`);
      }
    }
    if (problems.length === 0) return [];
    if (attempt < tries) {
      log(`Not ready yet (try ${attempt} of ${tries}): ${problems.join(' ')}`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.argv[2];
  if (!base) {
    console.error('Usage: node scripts/check-live.mjs https://your-site.web.app');
    process.exit(2);
  }
  const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
  const problems = await checkLive({ base, dist, log: (line) => console.log(line) });
  if (problems.length > 0) {
    for (const p of problems) console.error(`::error title=Live site check::${p}`);
    console.error('The live site check failed. Open the site and check it, or roll back in Firebase > Hosting > release history.');
    process.exit(1);
  }
  console.log(`The live site is fine: ${Object.keys(PAGES).join(', ')} answer 200, are the new release and show the notice.`);
}
