export const NICKNAME_MIN = 2;
export const NICKNAME_MAX = 16;
/** Letters, marks, numbers, space, _ and -, 2-16 characters. The database rules and the form use the same limits. */
export const NICKNAME_PATTERN = /^[\p{L}\p{M}\p{N} _-]{2,16}$/u;

export type NicknameResult = { ok: true; nickname: string; key: string } | { ok: false; message: string };

/** NFKC, trim, one space for each run of spaces. Then check the length and the characters. */
export function cleanNickname(raw: string): NicknameResult {
  const nickname = String(raw).normalize('NFKC').trim().replace(/\s+/gu, ' ');
  const length = [...nickname].length;
  if (length < NICKNAME_MIN) return { ok: false, message: `Your nickname is too short. Use at least ${NICKNAME_MIN} characters.` };
  if (length > NICKNAME_MAX) return { ok: false, message: `Your nickname is too long. Use ${NICKNAME_MAX} characters or fewer.` };
  if (!NICKNAME_PATTERN.test(nickname)) {
    return { ok: false, message: 'Use only letters, numbers, spaces, - and _. No emoji or other symbols.' };
  }
  return { ok: true, nickname, key: nickname.toLowerCase() };
}
