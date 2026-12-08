/** Readable, hard-to-guess quiz link IDs: `<label>-<code>`. */

export const QUIZ_CODE_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
const CODE_LENGTH = 16;
const LABEL_MIN = 3;
const LABEL_MAX = 40;
const LABEL_BODY = '[a-z0-9]+(?:-[a-z0-9]+)*';

/** A whole quiz ID: a 3-40 character label, a hyphen, and a 16 character code. */
export const QUIZ_ID_PATTERN = new RegExp(
  `^(?=[a-z0-9-]{${LABEL_MIN},${LABEL_MAX}}-[${QUIZ_CODE_ALPHABET}]{${CODE_LENGTH}}$)${LABEL_BODY}-[${QUIZ_CODE_ALPHABET}]{${CODE_LENGTH}}$`,
);

const LABEL_PATTERN = new RegExp(`^${LABEL_BODY}$`);

export function isValidLabel(label: string): boolean {
  return label.length >= LABEL_MIN && label.length <= LABEL_MAX && LABEL_PATTERN.test(label);
}

/**
 * Builds a neutral label from the course and the quiz name only. The teacher's name is never part of a new
 * link: students see the link, and the 16-character code after the label is what keeps links apart. Existing
 * links keep their IDs; only new labels change.
 */
export function suggestLabel(parts: { courseId: string; quizName: string }): string {
  const label = [parts.courseId, parts.quizName]
    .join(' ')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, LABEL_MAX)
    .replace(/-+$/, '');
  return label.length < LABEL_MIN ? 'quiz' : label;
}

function cryptoBytes(n: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

/** 16 random characters. Bytes of 248 or more are skipped so every character is equally likely. */
export function makeQuizCode(randomBytes: (n: number) => Uint8Array = cryptoBytes): string {
  const size = QUIZ_CODE_ALPHABET.length;
  const limit = size * Math.floor(256 / size);
  let code = '';
  while (code.length < CODE_LENGTH) {
    for (const byte of randomBytes(CODE_LENGTH - code.length + 8)) {
      if (byte < limit) {
        code += QUIZ_CODE_ALPHABET[byte % size];
        if (code.length === CODE_LENGTH) break;
      }
    }
  }
  return code;
}

export function makeQuizId(label: string, code: string = makeQuizCode()): string {
  if (!isValidLabel(label)) throw new Error(`Invalid quiz label: ${label}`);
  return `${label}-${code}`;
}
