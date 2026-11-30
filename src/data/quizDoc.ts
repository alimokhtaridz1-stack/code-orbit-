import { Timestamp, type DocumentData } from 'firebase/firestore';
import { contentSummary, decodeContent, InvalidContentError, type QuizContent } from '../quiz/content';
import { QUIZ_ID_PATTERN } from '../quiz/quizId';
import { TRY_LIMITS, type QuizSettings } from '../quiz/settings';
import { AppError } from './errors';
import type { AttemptRecord, QuizStatus } from './schema';

/** A saved quiz link, checked and turned into plain values. Shared by the student and teacher modules. */
export type Quiz = {
  id: string;
  teacherId: string;
  label: string;
  name: string;
  status: QuizStatus;
  createdAt: Date;
  content: QuizContent;
  questionCount: number;
  sectionIds: string[];
  sectionCounts: Record<string, number>;
  timeLimitMinutes: number;
  opensAt: Date | null;
  closesAt: Date | null;
  tryLimit: QuizSettings['tryLimit'];
  shuffle: boolean;
  showAnswers: boolean;
};
export type QuizSummary = Pick<Quiz, 'id' | 'teacherId' | 'name' | 'status' | 'createdAt' | 'opensAt' | 'closesAt'>;

/** For a quiz saved by a newer version of the site, with a question type or copy version this site does not have. */
export const UNSUPPORTED_MESSAGE = 'This quiz uses a question type that this site does not support. Ask your teacher for a new link.';
const unsupported = (): AppError => new AppError('invalid', UNSUPPORTED_MESSAGE);
const isVersionError = (e: InvalidContentError): boolean =>
  e.errors.some((x) => x.path === 'version' || x.path.endsWith('templateVersion') || x.path.endsWith('templateId'));

const invalid = (what: string): AppError => new AppError('invalid', `This quiz's saved data is not valid (${what}). Ask the teacher to create a new link.`);

export const toDate = (v: unknown): Date | undefined => (v instanceof Timestamp ? v.toDate() : undefined);
const dateOrNull = (v: unknown, what: string): Date | null => {
  if (v === null) return null;
  const d = toDate(v);
  if (!d) throw invalid(what);
  return d;
};
const isStatus = (v: unknown): v is QuizStatus => v === 'open' || v === 'closed';
export const isTimeLimit = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 5 && (v as number) <= 120 && (v as number) % 5 === 0;

function sameCounts(a: Record<string, number>, b: unknown): boolean {
  if (typeof b !== 'object' || b === null || Array.isArray(b)) return false;
  const bk = Object.keys(b);
  return bk.length === Object.keys(a).length && bk.every((k) => Object.hasOwn(a, k) && a[k] === (b as Record<string, unknown>)[k]);
}

/**
 * Checks a saved quiz. Refuses it as `invalid` if its question copy cannot be read, or if its saved counts,
 * section IDs or time limit do not match the copy and the allowed values.
 */
export function parseQuiz(id: string, d: DocumentData): Quiz {
  if (!QUIZ_ID_PATTERN.test(id) || typeof d.label !== 'string' || id !== `${d.label}-${id.slice(-16)}`) throw invalid('link ID');
  if (typeof d.teacherId !== 'string' || d.teacherId === '') throw invalid('teacher');
  if (typeof d.name !== 'string' || d.name.trim() === '') throw invalid('name');
  if (!isStatus(d.status)) throw invalid('status');
  const createdAt = toDate(d.createdAt);
  if (!createdAt) throw invalid('created time');
  if (typeof d.contentVersion === 'number' && d.contentVersion > 1) throw unsupported();
  if (d.contentVersion !== 1 || typeof d.contentJson !== 'string') throw invalid('version');
  let content: QuizContent;
  try {
    content = decodeContent(d.contentJson);
  } catch (e) {
    if (e instanceof InvalidContentError) throw isVersionError(e) ? unsupported() : invalid('questions');
    throw e;
  }
  const s = contentSummary(content);
  if (d.questionCount !== s.questionCount) throw invalid('question count');
  if (!Array.isArray(d.sectionIds) || d.sectionIds.length !== s.sectionIds.length || s.sectionIds.some((x, i) => d.sectionIds[i] !== x)) {
    throw invalid('sections');
  }
  if (!sameCounts(s.sectionCounts, d.sectionCounts)) throw invalid('section counts');
  if (!isTimeLimit(d.timeLimitMinutes)) throw invalid('time limit');
  if (!TRY_LIMITS.includes(d.tryLimit)) throw invalid('try limit');
  if (typeof d.shuffle !== 'boolean' || typeof d.showAnswers !== 'boolean') throw invalid('settings');
  return {
    id,
    teacherId: d.teacherId,
    label: d.label,
    name: d.name,
    status: d.status,
    createdAt,
    content,
    ...s,
    timeLimitMinutes: d.timeLimitMinutes,
    opensAt: dateOrNull(d.opensAt, 'opens'),
    closesAt: dateOrNull(d.closesAt, 'closes'),
    tryLimit: d.tryLimit,
    shuffle: d.shuffle,
    showAnswers: d.showAnswers,
  };
}

export function parseSummary(id: string, d: DocumentData): QuizSummary {
  const createdAt = toDate(d.createdAt);
  if (typeof d.teacherId !== 'string' || typeof d.name !== 'string' || !isStatus(d.status) || !createdAt) throw invalid('summary');
  return {
    id, teacherId: d.teacherId, name: d.name, status: d.status, createdAt,
    opensAt: dateOrNull(d.opensAt ?? null, 'opens'), closesAt: dateOrNull(d.closesAt ?? null, 'closes'),
  };
}

const counts = (v: unknown): Record<string, number> => {
  const out: Record<string, number> = {};
  if (typeof v === 'object' && v !== null) for (const [k, n] of Object.entries(v)) if (typeof n === 'number') out[k] = n;
  return out;
};

/** A saved try as the results pages use it. The rules already checked its fields. */
export function parseAttempt(id: string, d: DocumentData): AttemptRecord {
  const startedAt = toDate(d.startedAt);
  if (!startedAt || typeof d.nickname !== 'string' || typeof d.nicknameKey !== 'string') throw invalid('try');
  const r: AttemptRecord = {
    id,
    nickname: d.nickname,
    nicknameKey: d.nicknameKey,
    status: d.status === 'finished' ? 'finished' : 'started',
    startedAt,
    questionCount: typeof d.questionCount === 'number' ? d.questionCount : 0,
    sectionCounts: counts(d.sectionCounts),
  };
  if (r.status === 'finished') {
    const finishedAt = toDate(d.finishedAt);
    if (finishedAt) r.finishedAt = finishedAt;
    if (typeof d.totalScore === 'number') r.totalScore = d.totalScore;
    r.sectionScores = counts(d.sectionScores);
    if (typeof d.secondsUsed === 'number') r.secondsUsed = d.secondsUsed;
    if (d.endedBy === 'student' || d.endedBy === 'timer') r.endedBy = d.endedBy;
    if (Array.isArray(d.questionResults)) r.questionResults = d.questionResults.map((x: unknown) => (x === 1 ? 1 : 0));
  }
  return r;
}
