// Checks what a student's page sends to the quiz server, by shape and size, before anything is read.
// Pure: no Firebase imports, so the unit tests can load it.
import type { Answer } from '../../src/data/schema';
import { QUIZ_ID_PATTERN } from '../../src/quiz/quizId';
import { cleanStudentId } from '../../src/quiz/studentId';
import { isSafeId, LIMITS } from '../../src/quiz/validate';

export const MAX_PAYLOAD_BYTES = 64 * 1024;
/** One answer: at most this many characters in all its texts and IDs together. */
export const MAX_ANSWER_CHARS = 2000;
const MAX_NICKNAME_INPUT = 100;
const MAX_KEY = 48;
const MAX_IDS = 20;
const TRY_ID = /^[0-9a-f]{32}$/;

/**
 * The page sent something the server cannot use. The message is a plain sentence the page can show;
 * `detail` says what was wrong, for the server log only (students never see it).
 */
export class PayloadError extends Error {
  readonly detail: string;
  constructor(message: string, detail = message) {
    super(message);
    this.name = 'PayloadError';
    this.detail = detail;
  }
}

export type StartInput = { classCode?:string; quizId: string; nickname: string; previousTryId?: string; studentId?: string; reviewNotice?: true };
export type TryRef = { quizId: string; tryId: string; nicknameKey: string };
export type ResumeInput = TryRef & { answers: Record<string, Answer> };
export type CheckInput = TryRef & { questionId: string; answer: Answer };
export type FinishInput = TryRef & { answers: Record<string, Answer>; endedBy: 'student' | 'timer' };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const chars = (s: string): number => [...s].length;
const bad = (what: string): PayloadError => new PayloadError('Something went wrong. Try again.', `The quiz server could not read the request: ${what}.`);

function object(data: unknown, required: string[], optional: string[] = []): Obj {
  if (!isObj(data)) throw bad('it is not an object');
  let size: number;
  try {
    size = new TextEncoder().encode(JSON.stringify(data)).length;
  } catch {
    throw bad('it is not plain data');
  }
  if (size > MAX_PAYLOAD_BYTES) throw new PayloadError('Something went wrong. Try again.', 'The request is too big for the quiz server.');
  const allowed = new Set([...required, ...optional]);
  for (const k of Object.keys(data)) if (!allowed.has(k)) throw bad(`"${k}" is not expected`);
  for (const k of required) if (!Object.hasOwn(data, k)) throw bad(`"${k}" is missing`);
  return data;
}

function quizId(v: unknown): string {
  if (typeof v !== 'string' || !QUIZ_ID_PATTERN.test(v)) throw bad('the quiz link is not valid');
  return v;
}
function tryId(v: unknown): string {
  if (typeof v !== 'string' || !TRY_ID.test(v)) throw bad('the try ID is not valid');
  return v;
}
function nicknameKey(v: unknown): string {
  if (typeof v !== 'string' || v.length < 1 || chars(v) > MAX_KEY) throw bad('the nickname key is not valid');
  return v;
}
function ids(v: unknown): string[] {
  if (!Array.isArray(v) || v.length > MAX_IDS || !v.every((x) => typeof x === 'string')) throw bad('an answer is not valid');
  return [...v];
}

/** One answer, by type, with exactly its fields. */
export function parseAnswer(v: unknown): Answer {
  if (!isObj(v) || typeof v.type !== 'string') throw bad('an answer is not valid');
  let a: Answer;
  let texts: string[];
  if (v.type === 'single') {
    object(v, ['type', 'choiceId']);
    if (typeof v.choiceId !== 'string') throw bad('an answer is not valid');
    a = { type: 'single', choiceId: v.choiceId };
    texts = [v.choiceId];
  } else if (v.type === 'multiple') {
    object(v, ['type', 'choiceIds']);
    texts = ids(v.choiceIds);
    a = { type: 'multiple', choiceIds: texts };
  } else if (v.type === 'order') {
    object(v, ['type', 'itemIds']);
    texts = ids(v.itemIds);
    a = { type: 'order', itemIds: texts };
  } else if (v.type === 'text') {
    object(v, ['type', 'value']);
    if (typeof v.value !== 'string') throw bad('an answer is not valid');
    a = { type: 'text', value: v.value };
    texts = [v.value];
  } else {
    throw bad('an answer is not valid');
  }
  if (texts.reduce((n, s) => n + chars(s), 0) > MAX_ANSWER_CHARS) {
    throw new PayloadError(`An answer is too long. Use ${MAX_ANSWER_CHARS} characters or fewer.`);
  }
  return a;
}

function answers(v: unknown): Record<string, Answer> {
  if (!isObj(v)) throw bad('the answers are not valid');
  const keys = Object.keys(v);
  if (keys.length > LIMITS.contentQuestions.max) throw bad('there are too many answers');
  const out: Record<string, Answer> = {};
  for (const k of keys) {
    if (!isSafeId(k)) throw bad('a question ID is not valid');
    out[k] = parseAnswer(v[k]);
  }
  return out;
}

function tryRef(d: Obj): TryRef {
  return { quizId: quizId(d.quizId), tryId: tryId(d.tryId), nicknameKey: nicknameKey(d.nicknameKey) };
}

export function parseReviewInput(data: unknown) {
  const d = object(data, ['quizId', 'tryId']);
  return { quizId: quizId(d.quizId), tryId: tryId(d.tryId) };
}

export function parseStartInput(data: unknown): StartInput {
  const d = object(data, ['quizId', 'nickname'], ['previousTryId', 'studentId', 'reviewNotice','classCode']);
  if (typeof d.nickname !== 'string' || chars(d.nickname) > MAX_NICKNAME_INPUT) throw bad('the nickname is not valid');
  const out: StartInput = { quizId: quizId(d.quizId), nickname: d.nickname };
  if (d.reviewNotice !== undefined) {
    if (d.reviewNotice !== true) throw bad('invalid review notice');
    out.reviewNotice = true;
  }
  if (d.previousTryId !== undefined) out.previousTryId = tryId(d.previousTryId);
  // The optional class name / student ID (teacher only). An invalid one is refused with the
  // friendly message the start page shows, never silently dropped. Empty means not provided.
  if(typeof d.classCode==="string"&&/^[A-Z0-9]{6}$/.test(d.classCode))out.classCode=d.classCode;
  const sid = cleanStudentId(d.studentId);
  if (!sid.ok) throw new PayloadError(sid.message);
  if (sid.studentId !== undefined) out.studentId = sid.studentId;
  return out;
}

export function parseResumeInput(data: unknown): ResumeInput {
  const d = object(data, ['quizId', 'tryId', 'nicknameKey'], ['answers']);
  return { ...tryRef(d), answers: d.answers === undefined ? {} : answers(d.answers) };
}

export function parseCheckInput(data: unknown): CheckInput {
  const d = object(data, ['quizId', 'tryId', 'nicknameKey', 'questionId', 'answer']);
  if (!isSafeId(d.questionId)) throw bad('the question ID is not valid');
  return { ...tryRef(d), questionId: d.questionId, answer: parseAnswer(d.answer) };
}

export function parseFinishInput(data: unknown): FinishInput {
  const d = object(data, ['quizId', 'tryId', 'nicknameKey', 'answers', 'endedBy']);
  if (d.endedBy !== 'student' && d.endedBy !== 'timer') throw bad('the finish reason is not valid');
  return { ...tryRef(d), answers: answers(d.answers), endedBy: d.endedBy };
}
