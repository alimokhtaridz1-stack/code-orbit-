import type { QuestionBody } from '../quiz/types';

export type Answer =
  | { type: 'single'; choiceId: string }
  | { type: 'multiple'; choiceIds: string[] }
  | { type: 'text'; value: string }
  | { type: 'order'; itemIds: string[] };

export type QuestionInstance = QuestionBody & { questionId: string; sectionId: string; valueKey?: string };
export type Attempt = { questions: QuestionInstance[] };
export type Score = { total: number; bySection: Record<string, number>; correct: Record<string, boolean> };

export type AttemptRecord = {
  id: string;
  nickname: string;
  nicknameKey: string;
  status: 'started' | 'finished';
  startedAt: Date;
  questionCount: number;
  sectionCounts: Record<string, number>;
  finishedAt?: Date;
  totalScore?: number;
  sectionScores?: Record<string, number>;
  secondsUsed?: number;
  endedBy?: 'student' | 'timer';
  /**
   * The drawn questions: 0-based indexes into the quiz's content order (sections in order, then questions),
   * unique and ascending. Saved by the quiz server when the try starts. Older tries have none: their results
   * then cover every question of the quiz.
   */
  questionIndexes?: number[];
  /** 1 right, 0 wrong, one per drawn question, in the order of questionIndexes. Saved on finish. */
  questionResults?: (0 | 1)[];
  /** Blue stars the quiz server gave this try when it finished (0-3). Tries finished before stars existed have none. */
  stars?: number;
};

export type NicknameGroup = {
  key: string;
  nickname: string;
  tries: number;
  finished: number;
  unfinished: number;
  inProgress: number;
  best: number | null;
  latest: number | null;
  needsPractice: string | 'none' | null;
  /** Stars on the finished tries. */
  stars: number;
  lastActive: Date;
  records: AttemptRecord[];
};

export type ResultsSummary = {
  nicknames: number;
  finishedTries: number;
  unfinishedTries: number;
  inProgressTries: number;
  averageBest: number | null;
  groups: NicknameGroup[];
};

/**
 * Saved Firestore documents, as the database rules (firestore.rules) check them.
 * `T` is the Firestore timestamp type, so this file does not load Firebase.
 * Every write must have exactly these fields.
 */
export type OwnerDoc<T> = { createdAt: T };
export type TeacherRequestDoc<T> = { name: string; email: string; createdAt: T };
export type TeacherDoc<T> = { name: string; email: string; approvedAt: T; approvedBy: string };
export type CourseDoc<T> = { name: string; sections: { id: string; title: string }[]; active: boolean; createdAt: T; updatedAt: T };
export type QuestionDoc<T> = {
  teacherId: string; teacherName: string; courseId: string; sectionId: string; contentVersion: 1; contentJson: string; createdAt: T; updatedAt: T;
};
export type QuizStatus = 'open' | 'closed';
/**
 * `quizzes/{label}-{code}`: the public part, which anyone with the ID can read while it is open. It has no
 * question copy (see QuizContentDoc). After creating, a teacher can change only name, status, tryLimit, shuffle,
 * showAnswers, practiceMode and ranking.
 */
export type QuizDoc<T> = {
  teacherId: string;
  label: string;
  name: string;
  status: QuizStatus;
  createdAt: T;
  contentVersion: 1;
  courseName: string;
  /** One per section ID, in the same order. */
  sectionTitles: string[];
  questionCount: number;
  /** Questions drawn for each try, 1 to questionCount. Fixed after creating. */
  questionsPerTry: number;
  practiceMode: boolean;
  /** Students see the link's ranking. */
  ranking: boolean;
  sectionIds: string[];
  sectionCounts: Record<string, number>;
  timeLimitMinutes: number;
  opensAt: T | null;
  closesAt: T | null;
  tryLimit: 0 | 1 | 2 | 3 | 5;
  shuffle: boolean;
  showAnswers: boolean;
};
/** `quizzes/{quizId}/private/content`: the fixed question copy with answers. Only its teacher (and the quiz server) reads it. */
export type QuizContentDoc = { contentVersion: 1; contentJson: string };
/** `quizSummaries/{quizId}`: always created, changed and deleted with its quiz, in one batch. */
export type QuizSummaryDoc<T> = Pick<QuizDoc<T>, 'teacherId' | 'name' | 'status' | 'createdAt' | 'opensAt' | 'closesAt'>;
/**
 * `quizzes/{quizId}/attempts/{32 lowercase hex characters}` when a try starts. Only the quiz server writes tries
 * (the rules refuse every client write except the teacher's nickname change). The counts are the drawn ones.
 * The built questions, with their keys, are in `attempts/{tryId}/private/built`, which only the server reads.
 */
export type StartedTryDoc<T> = {
  nickname: string;
  nicknameKey: string;
  status: 'started';
  startedAt: T;
  questionCount: number;
  sectionCounts: Record<string, number>;
  questionIndexes: number[];
  /**
   * When the daily cleanup (and the TTL backstop) deletes the try: startedAt plus RETENTION_DAYS (src/quiz/retention.ts). Its
   * `private/built` doc has the same field. Tries saved before automatic deletion have none.
   */
  expireAt: T;
};
/** The fields added once, when a try finishes. */
export type FinishTryFields<T> = {
  status: 'finished';
  finishedAt: T;
  totalScore: number;
  sectionScores: Record<string, number>;
  secondsUsed: number;
  endedBy: 'student' | 'timer';
  questionResults: (0 | 1)[];
};
/**
 * `quizzes/{quizId}/public/board`: the link's ranking, written only by the quiz server, readable while the quiz is
 * open with ranking on. Nicknames and star counts only: no times, scores or try counts.
 */
export type BoardDoc<T> = { top: { nickname: string; stars: number }[]; players: number; updatedAt: T };
export type FinishedTryDoc<T> = Omit<StartedTryDoc<T>, 'status'> & FinishTryFields<T>;
/**
 * `quizzes/{quizId}/attemptIdentities/{tryId}`: the optional class name / student ID of one try, written
 * only by the quiz server when the try starts (never on the try itself). Only the quiz's teacher can read
 * it (firestore.rules); students never see it. It has the try's `expireAt` and is deleted with the try:
 * by teacher deletes, the daily cleanup and the TTL backstop. There is no nickname key here: the teacher
 * joins it to its try by ID, so renaming or merging nicknames never makes it stale.
 */
export type AttemptIdentityDoc<T> = { studentId: string; createdAt: T; expireAt: T };
