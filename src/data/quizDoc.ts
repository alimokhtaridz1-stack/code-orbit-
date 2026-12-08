import { Timestamp, type DocumentData } from 'firebase/firestore';
import { contentSummary, decodeContent, InvalidContentError, isVersionError, UNSUPPORTED_MESSAGE, type QuizContent } from '../quiz/content';
import { QUIZ_ID_PATTERN } from '../quiz/quizId';
import { LIMITS } from '../quiz/validate';
import { TRY_LIMITS, type QuizSettings } from '../quiz/settings';
import { AppError } from './errors';
import type { AttemptRecord, QuizStatus } from './schema';

/** The public part of a saved quiz link, checked and turned into plain values. It has no question copy. */
export type PublicQuiz = {
  id: string;
  teacherId: string;
  label: string;
  name: string;
  status: QuizStatus;
  createdAt: Date;
  courseName: string;
  /** One per section ID, in the same order. */
  sectionTitles: string[];
  questionCount: number;
  sectionIds: string[];
  sectionCounts: Record<string, number>;
  /** Questions drawn for each try. An older quiz without the field uses every question. */
  questionsPerTry: number;
  practiceMode: boolean;
  /** Students see the link's ranking (top 10 nicknames and star counts). An older quiz without the field has it on. */
  ranking: boolean;
  timeLimitMinutes: number;
  opensAt: Date | null;
  closesAt: Date | null;
  tryLimit: QuizSettings['tryLimit'];
  shuffle: boolean;
  showAnswers: boolean;
};
/** A quiz with its question copy, as its teacher reads it. Shared by the teacher module and the student page (until G2). */
export type Quiz = PublicQuiz & { content: QuizContent };
export type QuizSummary = Pick<Quiz, 'id' | 'teacherId' | 'name' | 'status' | 'createdAt' | 'opensAt' | 'closesAt'>;

export { UNSUPPORTED_MESSAGE } from '../quiz/content';
const unsupported = (): AppError => new AppError('invalid', UNSUPPORTED_MESSAGE);

// The broken part is kept as the cause (for the console), not shown.
const invalid = (what: string): AppError =>
  new AppError('invalid', 'This quiz cannot open because some saved information is broken. Ask your teacher for a new link.', { cause: new Error(what) });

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

const isCounts = (v: unknown): v is Record<string, number> =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((n) => Number.isInteger(n) && (n as number) >= 1);

/**
 * Checks the public part of a saved quiz. Refuses it as `invalid` if its counts, section IDs, titles, time limit
 * or settings are not allowed values. A quiz saved without questionsPerTry, practiceMode or ranking uses every
 * question, without practice checks, with the ranking.
 */
export function parsePublicQuiz(id: string, d: DocumentData): PublicQuiz {
  if (!QUIZ_ID_PATTERN.test(id) || typeof d.label !== 'string' || id !== `${d.label}-${id.slice(-16)}`) throw invalid('link ID');
  if (typeof d.teacherId !== 'string' || d.teacherId === '') throw invalid('teacher');
  if (typeof d.name !== 'string' || d.name.trim() === '') throw invalid('name');
  if (!isStatus(d.status)) throw invalid('status');
  const createdAt = toDate(d.createdAt);
  if (!createdAt) throw invalid('created time');
  if (typeof d.contentVersion === 'number' && d.contentVersion > 1) throw unsupported();
  if (d.contentVersion !== 1) throw invalid('version');
  if (!Number.isInteger(d.questionCount) || d.questionCount < 1) throw invalid('question count');
  const ids: unknown = d.sectionIds;
  if (!Array.isArray(ids) || ids.length < 1 || !ids.every((x) => typeof x === 'string') || new Set(ids).size !== ids.length) throw invalid('sections');
  if (!isCounts(d.sectionCounts) || !sameCounts(Object.fromEntries(ids.map((x: string) => [x, d.sectionCounts[x]])), d.sectionCounts)
    || ids.reduce((n: number, x: string) => n + (d.sectionCounts[x] as number), 0) !== d.questionCount) {
    throw invalid('section counts');
  }
  const titles: unknown = d.sectionTitles ?? ids;
  if (!Array.isArray(titles) || titles.length !== ids.length || !titles.every((t) => typeof t === 'string')) throw invalid('sections');
  const courseName: unknown = d.courseName ?? '';
  if (typeof courseName !== 'string') throw invalid('course');
  const perTry: unknown = d.questionsPerTry ?? d.questionCount;
  if (!Number.isInteger(perTry) || (perTry as number) < 1 || (perTry as number) > d.questionCount) throw invalid('questions per try');
  const practiceMode: unknown = d.practiceMode ?? false;
  if (typeof practiceMode !== 'boolean') throw invalid('settings');
  const ranking: unknown = d.ranking ?? true;
  if (typeof ranking !== 'boolean') throw invalid('settings');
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
    courseName,
    sectionTitles: [...titles],
    questionCount: d.questionCount,
    sectionIds: [...ids],
    sectionCounts: { ...d.sectionCounts },
    questionsPerTry: perTry as number,
    practiceMode,
    ranking,
    timeLimitMinutes: d.timeLimitMinutes,
    opensAt: dateOrNull(d.opensAt, 'opens'),
    closesAt: dateOrNull(d.closesAt, 'closes'),
    tryLimit: d.tryLimit,
    shuffle: d.shuffle,
    showAnswers: d.showAnswers,
  };
}

/**
 * Checks a saved quiz with its private question copy (`quizzes/{id}/private/content`, `contentDoc`). Refuses it
 * as `invalid` if the copy is missing or cannot be read, or if the public counts, section IDs or titles do not
 * match it.
 */
export function parseQuiz(id: string, d: DocumentData, contentDoc: DocumentData | undefined): Quiz {
  const pub = parsePublicQuiz(id, d);
  if (!contentDoc) throw invalid('questions');
  if (typeof contentDoc.contentVersion === 'number' && contentDoc.contentVersion > 1) throw unsupported();
  if (contentDoc.contentVersion !== 1 || typeof contentDoc.contentJson !== 'string') throw invalid('version');
  let content: QuizContent;
  try {
    content = decodeContent(contentDoc.contentJson);
  } catch (e) {
    if (e instanceof InvalidContentError) throw isVersionError(e) ? unsupported() : invalid('questions');
    throw e;
  }
  const s = contentSummary(content);
  if (pub.questionCount !== s.questionCount) throw invalid('question count');
  if (pub.sectionIds.length !== s.sectionIds.length || s.sectionIds.some((x, i) => pub.sectionIds[i] !== x)) throw invalid('sections');
  if (!sameCounts(s.sectionCounts, pub.sectionCounts)) throw invalid('section counts');
  if (content.sections.some((sec, i) => pub.sectionTitles[i] !== sec.title)) throw invalid('sections');
  if (pub.courseName !== content.courseName) throw invalid('course');
  return { ...pub, content };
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
  const indexes: unknown = d.questionIndexes;
  if (Array.isArray(indexes) && indexes.every((x) => Number.isInteger(x) && x >= 0 && x < LIMITS.contentQuestions.max)) r.questionIndexes = [...indexes];
  if (r.status === 'finished') {
    const finishedAt = toDate(d.finishedAt);
    if (finishedAt) r.finishedAt = finishedAt;
    if (typeof d.totalScore === 'number') r.totalScore = d.totalScore;
    r.sectionScores = counts(d.sectionScores);
    if (typeof d.secondsUsed === 'number') r.secondsUsed = d.secondsUsed;
    if (d.endedBy === 'student' || d.endedBy === 'timer') r.endedBy = d.endedBy;
    if (Array.isArray(d.questionResults)) r.questionResults = d.questionResults.map((x: unknown) => (x === 1 ? 1 : 0));
    if (Number.isInteger(d.stars) && d.stars >= 0 && d.stars <= 3) r.stars = d.stars;
  }
  return r;
}
