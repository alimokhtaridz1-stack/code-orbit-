// Serves dist/ at http://127.0.0.1:4173/ like Firebase Hosting: the headers from firebase.json ("hosting"), including
// each page's Content-Security-Policy, and cleanUrls (/teacher serves teacher.html; /teacher.html moves to /teacher).
// Run `npm run build` first. Stops with an error if the port is already in use.
//
// EMULATOR_ORIGINS (space-separated, for example "http://127.0.0.1:8080 http://127.0.0.1:9099") is added to the
// connect-src of every page that connects anywhere, so an emulator build can reach the local emulators. Only this
// test server does that: firebase.json never names the emulators.
import { createReadStream } from 'node:fs';
import { readFile, realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanUrlRedirect, fileForPath, headersFor, parseCsp, withConnectSources } from './hosting.mjs';

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT ?? 4173);
const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { hosting } = JSON.parse(await readFile(path.join(projectRoot, 'firebase.json'), 'utf8'));
const ROOT = path.join(projectRoot, hosting.public);
const EMULATORS = (process.env.EMULATOR_ORIGINS ?? '').split(/\s+/).filter(Boolean);
if (EMULATORS.some((o) => !/^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(o))) {
  throw new Error(`EMULATOR_ORIGINS may only name local emulator addresses: ${EMULATORS.join(' ')}`);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

/** The headers from firebase.json for this path, with the emulators added to a page's connect-src. */
function headersAt(urlPath) {
  const headers = headersFor(hosting, urlPath);
  const csp = headers['content-security-policy'];
  if (csp && EMULATORS.length > 0 && (parseCsp(csp).get('connect-src') ?? []).join(' ') !== "'none'") {
    headers['content-security-policy'] = withConnectSources(csp, EMULATORS);
  }
  return headers;
}

/** The file inside dist/ for this request path, or undefined. Dot files are never served (firebase.json ignores them). */
async function findFile(urlPath) {
  const name = fileForPath(hosting, urlPath);
  if (!name || name.split('/').some((p) => p.startsWith('.'))) return undefined;
  try {
    const root = await realpath(ROOT);
    const file = await realpath(path.join(root, name));
    if (!file.startsWith(root + path.sep) || !(await stat(file)).isFile()) return undefined;
    return file;
  } catch {
    return undefined;
  }
}

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  // The raw address is used because URL() would remove "..", which must be refused.
  const raw = request.url ?? '/';
  const query = raw.includes('?') ? raw.slice(raw.indexOf('?')) : '';
  let urlPath;
  try {
    urlPath = decodeURIComponent(raw.split(/[?#]/, 1)[0]);
  } catch {
    response.writeHead(400).end();
    return;
  }
  const moved = cleanUrlRedirect(hosting, urlPath) ?? (hosting.trailingSlash === false && urlPath.length > 1 && urlPath.endsWith('/') ? urlPath.slice(0, -1) : undefined);
  if (moved !== undefined) {
    response.writeHead(301, { ...headersAt(urlPath), Location: `${moved}${query}` }).end();
    return;
  }
  const file = await findFile(urlPath);
  if (!file) {
    response.writeHead(404, { ...headersAt(urlPath), 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  response.writeHead(200, { ...headersAt(urlPath), 'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream' });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  createReadStream(file).on('error', () => response.destroy()).pipe(response);
});

server.on('error', (error) => {
  console.error(`The server could not start: ${error.message}`);
  process.exitCode = 1;
});
server.listen(PORT, HOST, () => console.log(`Serving ${hosting.public}/ like Firebase Hosting at http://${HOST}:${PORT}/`));
