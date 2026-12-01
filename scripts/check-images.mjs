// Checks the pictures in public/images before publishing: `npm run check:images`.
// Every file must have a safe name (the same rule as the question checks), be a PNG, JPEG or WebP whose
// first bytes match its name, and be 2 MB or less. SVG files are refused, because they can contain code.
import { readdir, open, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Lowercase letters, numbers and single hyphens, then .png, .jpg, .jpeg or .webp. Same as PICTURE_FILE in src/quiz/validate.ts. */
export const PICTURE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(png|jpe?g|webp)$/;
export const MAX_PICTURE_BYTES = 2 * 1024 * 1024;

/** The kind of picture from its first bytes, or undefined. */
function kindOf(bytes) {
  const starts = (sig, at = 0) => sig.every((b, i) => bytes[at + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (starts([0xff, 0xd8, 0xff])) return 'jpeg';
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
  return undefined;
}

async function firstBytes(file, count) {
  const handle = await open(file, 'r');
  try {
    const buffer = new Uint8Array(count);
    const { bytesRead } = await handle.read(buffer, 0, count, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/**
 * Checks every file in `dir` (not in subfolders: a subfolder is a problem too). Returns one message per problem,
 * each starting with the file name. An empty list means no problems. A missing folder has no pictures, so no problems.
 * @param {string} dir
 * @returns {Promise<string[]>}
 */
export async function checkImages(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    if (error && error.code === 'ENOENT') return [];
    throw error;
  }
  const problems = [];
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const name = entry.name;
    const file = path.join(dir, name);
    if (!entry.isFile()) {
      problems.push(`${name}: only picture files can be in the images folder, not folders or links.`);
      continue;
    }
    if (/\.svg$/i.test(name)) {
      problems.push(`${name}: SVG files are not allowed, because they can contain code. Use PNG, JPEG or WebP.`);
      continue;
    }
    const match = PICTURE_NAME.exec(name);
    if (!match) {
      problems.push(`${name}: use only lowercase letters, numbers and single hyphens, ending in .png, .jpg, .jpeg or .webp.`);
      continue;
    }
    if ((await stat(file)).size > MAX_PICTURE_BYTES) {
      problems.push(`${name}: this picture is larger than 2 MB. Use a smaller file.`);
      continue;
    }
    const expected = match[1] === 'png' ? 'png' : match[1] === 'webp' ? 'webp' : 'jpeg';
    if (kindOf(await firstBytes(file, 12)) !== expected) {
      problems.push(`${name}: the file contents do not match its name. It must really be a ${expected.toUpperCase()} picture.`);
    }
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'images');
  const problems = await checkImages(dir);
  if (problems.length > 0) {
    console.error(`Picture check failed (public/images):\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log('Picture check passed.');
}
