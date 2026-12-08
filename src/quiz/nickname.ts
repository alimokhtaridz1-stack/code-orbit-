export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 16;
/** Letters, marks, numbers, space, _ and -, 2-16 characters. The database rules and the form use the same limits. */
export const NICKNAME_PATTERN = /^[\p{L}\p{M}\p{N} _-]{2,16}$/u;

/**
 * Letters and marks that browsers draw as nothing (Unicode default-ignorable). They are refused.
 * The database rules have no property for this, so they must use this same list of code point ranges.
 */
export const NICKNAME_HIDDEN_RANGES: readonly (readonly [number, number])[] = [
  [0x034f, 0x034f], [0x115f, 0x1160], [0x17b4, 0x17b5], [0x180b, 0x180d], [0x180f, 0x180f],
  [0x3164, 0x3164], [0xfe00, 0xfe0f], [0xffa0, 0xffa0], [0xe0100, 0xe01ef],
];
const hasHidden = (s: string): boolean =>
  [...s].some((ch) => { const cp = ch.codePointAt(0)!; return NICKNAME_HIDDEN_RANGES.some(([lo, hi]) => cp >= lo && cp <= hi); });

export type NicknameResult = { ok: true; nickname: string; key: string } | { ok: false; message: string };

/** NFKC, trim, one space for each run of spaces. Then check the length and the characters. */
export function cleanNickname(raw: string): NicknameResult {
  const nickname = String(raw).normalize('NFKC').trim().replace(/\s+/gu, ' ');
  const length = [...nickname].length;
  if (length < NICKNAME_MIN) return { ok: false, message: `Your nickname is too short. Use at least ${NICKNAME_MIN} characters.` };
  if (length > NICKNAME_MAX) return { ok: false, message: `Your nickname is too long. Use ${NICKNAME_MAX} characters or fewer.` };
  if (!NICKNAME_PATTERN.test(nickname) || hasHidden(nickname)) {
    return { ok: false, message: 'Use only letters, numbers, spaces, - and _. No emoji or other symbols.' };
  }
  return { ok: true, nickname, key: nickname.toLowerCase() };
}
