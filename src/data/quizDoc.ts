import type { DocumentData } from 'firebase/firestore';
import { contentSummary, decodeContent, InvalidContentError, isVersionError, type QuizContent } from '../quiz/content';
import { LIMITS } from '../quiz/validate';
import { dateOrNull, invalid, isStatus, parsePublicQuiz, sameCounts, toDate, unsupported, type PublicQuiz } from './publicQuiz';
import type { AttemptRecord } from './schema';

export { isTimeLimit, parsePublicQuiz, toDate, UNSUPPORTED_MESSAGE, type PublicQuiz } from './publicQuiz';

/** A quiz with its question copy, as its teacher reads it. Shared by the teacher module and the student page (until G2). */
export type Quiz = PublicQuiz & { content: QuizContent };
export type QuizSummary = Pick<Quiz, 'id' | 'teacherId' | 'name' | 'status' | 'createdAt' | 'opensAt' | 'closesAt'>;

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
