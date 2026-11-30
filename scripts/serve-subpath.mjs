// Serves dist/ only at http://127.0.0.1:4173/code-orbit/, like a site in a subfolder.
// Set BASE_PATH to use another subfolder, for example BASE_PATH=/code-orbit-/ when the
// repository has that name. Run `npm run build` first. Stops with an error if the port is
// already in use.
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = '127.0.0.1';
const PORT = 4173;
const BASE = basePath(process.env.BASE_PATH ?? '/code-orbit/');

/** The subfolder with exactly one "/" at each end, or an error if it is not a simple path. */
function basePath(value) {
  const parts = value.split('/').filter((part) => part !== '');
  if (parts.some((part) => part === '.' || part === '..' || !/^[A-Za-z0-9._~-]+$/.test(part))) {
    throw new Error(`BASE_PATH is not a simple path: ${value}`);
  }
  return parts.length === 0 ? '/' : `/${parts.join('/')}/`;
}
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');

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

/** The file for this request address, or undefined if there is none inside dist/. */
async function findFile(url) {
  // The raw address is used because URL() would remove "..", which must be refused.
  const address = url.split(/[?#]/, 1)[0];
  if (!address.startsWith(BASE)) return undefined;
  let name;
  try {
    name = decodeURIComponent(address.slice(BASE.length));
  } catch {
    return undefined;
  }
  if (/[\\:\0]/.test(name) || name.split('/').includes('..')) return undefined;
  if (name === '' || name.endsWith('/')) name += 'index.html';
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
  const file = await findFile(request.url ?? '');
  if (!file) {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
    return;
  }
  response.writeHead(200, {
    'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
    'X-Content-Type-Options': 'nosniff',
  });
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
server.listen(PORT, HOST, () => console.log(`Serving dist/ at http://${HOST}:${PORT}${BASE}`));
