import type { QuestionBody } from '../quiz/types';

export type Answer =
  | { type: 'single'; choiceId: string }
  | { type: 'multiple'; choiceIds: string[] }
  | { type: 'text'; value: string }
  | { type: 'order'; itemIds: string[] };

export type QuestionInstance = QuestionBody & { questionId: string; sectionId: string; valueKey?: string };
export type Attempt = { questions: QuestionInstance[] };
export type Score = { total: number; bySection: Record<string, number>; correct: Record<string, boolean> };
export type FinishData = { score: Score; secondsUsed: number; endedBy: 'student' | 'timer' };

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
  /** 1 right, 0 wrong, one per question in the order shown. Saved on finish. */
  questionResults?: (0 | 1)[];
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
