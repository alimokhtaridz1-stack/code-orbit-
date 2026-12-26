import type { Answer } from '../data/schema';
import { cleanNickname } from '../quiz/nickname';
import { cleanStudentId, isStoredStudentId } from '../quiz/studentId';
import type { StudentQuestion } from '../quiz/studentView';
import { addProgress, boundProgressHistories, type ProgressEntry } from './progress';

export type FinishReason = 'student' | 'timer';

/**
 * A try on this device. It holds the questions as the quiz server sent them, never their answer keys.
 * startedAt, endsAt and seenAt are device-clock milliseconds: endsAt is the server's end moved onto this clock
 * when the start was confirmed. The server decides at the finish; these only run the timer.
 */
export type SavedTry = {
  tryId: string;
  nicknameKey: string;
  startedAt: number;
  endsAt: number;
  /** Latest clock reading ever seen for this try; only moves forward (clock-rollback guard, Review Focus 1). */
  seenAt: number;
  questions: StudentQuestion[];
  answers: Record<string, Answer>;
  /**
   * Practice checks already made, by question ID: right or wrong only. The correct answer and explanation stay
   * on the server; resumeTry gives them again.
   */
  checks: Record<string, StoredCheck>;
  /**
   * The question IDs of `checks` in the order they were checked, for the streak (an object cannot keep the order
   * of IDs that look like numbers). Saved once there is a check.
   */
  checkOrder?: string[];
  /** Set once the student has reached the last question, so Finish stays shown after a reload. */
  reachedLast?: true;
  /** Last question shown in this try, zero-based. */
  position?: number;
  /** Questions marked for review, by question ID. Device only: marks are never sent to the quiz server. */
  marked?: string[];
  /** Set on a weak-first practice try, so its best streak still counts in the order shown after a reload. */
  weakFirst?: true;
  /**
   * Set when Finish was pressed (or the time ran out). The try can never be continued after this; opening the
   * page sends the same finish again, and the quiz server gives the stored result if the first one arrived.
   */
  finishing?: { endedBy: FinishReason };
};
export type StoredCheck = { right: boolean };
export type DeviceRecord = {
  v: 2;
  nickname: string;
  /**
   * The optional class name / student ID remembered with the nickname, so the student does not type it
   * each time. Only the quiz's teacher ever sees it (the quiz server keeps it in `attemptIdentities`).
   * Absent when none was given, or after the student cleared it.
   */
  studentId?: string;
  triesStarted: Record<string, number>; // by nickname key
  current: SavedTry | null;
  /** The last finished try and its nickname key, so the same nickname's next start gets different questions and values. */
  previous: { tryId: string; nicknameKey: string } | null;
  // ---- progress history (Agent 4, round 3): additive section, separate from identity fields ----
  /**
   * Finished tries on this device, by nickname key, for the results page's "Your progress on this
   * device" view (see progress.ts). Made only from results the quiz server sent here; never sent
   * anywhere. Absent until a try finishes with storage available.
   */
  progress?: Record<string, ProgressEntry[]>;
};
export type Resumable =
  | { state: 'none' }
  | { state: 'running'; saved: SavedTry }
  | { state: 'expired'; saved: SavedTry }
  | { state: 'finishing'; saved: SavedTry & { finishing: { endedBy: FinishReason } } };

const PROBE_KEY = 'code-orbit:probe';
const MAX_DEPTH = 40;
const TRY_ID = /^[0-9a-f]{32}$/;
const emptyRecord = (): DeviceRecord => ({ v: 2, nickname: '', triesStarted: Object.create(null), current: null, previous: null });

// ---- shape checks: nothing from storage is trusted ----
type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStrArr = (x: unknown): x is string[] => Array.isArray(x) && x.every(isStr);
const isArrOf = <T>(x: unknown, ok: (e: unknown) => e is T): x is T[] => Array.isArray(x) && x.every(ok);

// Reject a `__proto__` key at any depth. Maps are rebuilt without a prototype, so other names are safe keys.
function clean(x: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  if (Array.isArray(x)) return x.every((e) => clean(e, depth + 1));
  if (isObj(x)) {
    return Object.keys(x).every((k) => k !== '__proto__' && clean(x[k], depth + 1));
  }
  return true;
}

const isSegment = (x: unknown): boolean =>
  isObj(x) && isNum(x.x1) && isNum(x.y1) && isNum(x.x2) && isNum(x.y2);
const isChoice = (x: unknown): boolean =>
  isObj(x) && isStr(x.id) && (x.text === undefined || isStr(x.text)) && (x.mono === undefined || x.mono === true) && (x.out === undefined || x.out === true) &&
  (x.drawing === undefined || isArrOf(x.drawing, isSegment as (e: unknown) => e is unknown));
const ROLES = ['event', 'motion', 'pen', 'variable', 'clone', 'list', 'signal', 'wait', 'motor', 'step'];
function isNode(x: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH || !isObj(x) || !isStr(x.text)) return false;
  if (x.kind === 'block') return isStr(x.role) && ROLES.includes(x.role);
  if (x.kind === 'loop' || x.kind === 'if') return Array.isArray(x.body) && x.body.every((n) => isNode(n, depth + 1));
  return false;
}
export function isAnswer(x: unknown): boolean {
  if (!isObj(x)) return false;
  switch (x.type) {
    case 'single': return isStr(x.choiceId);
    case 'multiple': return isStrArr(x.choiceIds);
    case 'text': return isStr(x.value);
    case 'order': return isStrArr(x.itemIds);
    default: return false;
  }
}
function isAnswers(x: unknown): x is Record<string, Answer> {
  return isObj(x) && Object.values(x).every(isAnswer);
}
const ANSWER_TYPES = ['single', 'multiple', 'text', 'order'];
const QUESTION_FIELDS = new Set(['questionId', 'sectionId', 'answerType', 'prompt', 'notes', 'code', 'target', 'picture', 'choices', 'templateId']);
/** A question as the server sends it. A field that is not part of a student question (a key) refuses it. */
export function isQuestion(x: unknown): boolean {
  if (!isObj(x) || !Object.keys(x).every((k) => QUESTION_FIELDS.has(k))) return false;
  if (!isStr(x.questionId) || !isStr(x.sectionId) || !isStr(x.prompt)) return false;
  if (!ANSWER_TYPES.includes(x.answerType as string)) return false;
  if (x.templateId !== undefined && !isStr(x.templateId)) return false;
  if (!isStrArr(x.notes)) return false;
  if (!Array.isArray(x.choices) || !x.choices.every(isChoice)) return false;
  if (x.target !== undefined && !(Array.isArray(x.target) && x.target.every(isSegment))) return false;
  if (x.picture !== undefined && !(isObj(x.picture) && isStr(x.picture.file) && isStr(x.picture.alt))) return false;
  if (x.code !== undefined) {
    const c = x.code;
    if (!isObj(c) || !['blox', 'lego', 'scratch', 'steps', 'python'].includes(c.style as string)) return false;
    if (!Array.isArray(c.scripts) || !c.scripts.every((sc) => Array.isArray(sc) && sc.every((n) => isNode(n)))) return false;
  }
  return true;
}
function isQuestions(x: unknown): x is StudentQuestion[] {
  return Array.isArray(x) && x.length > 0 && x.every(isQuestion) &&
    new Set(x.map((q) => (q as StudentQuestion).questionId)).size === x.length;
}
const isCheck = (x: unknown): x is StoredCheck =>
  isObj(x) && Object.keys(x).length === 1 && typeof x.right === 'boolean';
const isReason = (x: unknown): x is FinishReason => x === 'student' || x === 'timer';
const isTryId = (x: unknown): x is string => isStr(x) && TRY_ID.test(x);

/** The order of checking: every ID once, and each one a stored check. */
const isCheckOrder = (x: unknown, checks: Obj): x is string[] =>
  isStrArr(x) && new Set(x).size === x.length && x.every((id) => Object.hasOwn(checks, id));

function toSavedTry(x: unknown): SavedTry | null {
  if (!(isObj(x) && isTryId(x.tryId) && isStr(x.nicknameKey) &&
    isNum(x.startedAt) && isNum(x.endsAt) && x.endsAt > x.startedAt &&
    isNum(x.seenAt) && x.seenAt >= x.startedAt &&
    isQuestions(x.questions) && isAnswers(x.answers) && isObj(x.checks) && Object.values(x.checks).every(isCheck))) return null;
  if (x.checkOrder !== undefined && !isCheckOrder(x.checkOrder, x.checks)) return null;
  let finishing: { endedBy: FinishReason } | undefined;
  if (x.finishing !== undefined) {
    if (!isObj(x.finishing) || !isReason(x.finishing.endedBy)) return null;
    finishing = { endedBy: x.finishing.endedBy };
  }
  const answers: Record<string, Answer> = Object.create(null);
  for (const [k, a] of Object.entries(x.answers)) answers[k] = a as Answer;
  const checks: Record<string, StoredCheck> = Object.create(null);
  for (const [k, c] of Object.entries(x.checks)) checks[k] = { right: (c as StoredCheck).right };
  // Marks never score, so damaged marks are dropped and the try is kept: only unique IDs of its questions stay.
  const questionIds = new Set(x.questions.map((q) => q.questionId));
  const marked = isStrArr(x.marked) && new Set(x.marked).size === x.marked.length && x.marked.every((id) => questionIds.has(id))
    ? [...x.marked] : undefined;
  return {
    tryId: x.tryId, nicknameKey: x.nicknameKey, startedAt: x.startedAt, endsAt: x.endsAt, seenAt: x.seenAt,
    questions: x.questions, answers, checks, ...(isStrArr(x.checkOrder) ? { checkOrder: [...x.checkOrder] } : {}),
    ...(typeof x.position === 'number' && Number.isInteger(x.position) && x.position >= 0 && x.position < x.questions.length ? { position: x.position } : {}),
    ...(x.reachedLast === true ? { reachedLast: true as const } : {}),
    ...(marked && marked.length > 0 ? { marked } : {}),
    ...(x.weakFirst === true ? { weakFirst: true as const } : {}),
    ...(finishing ? { finishing } : {}),
  };
}

/** Returns a validated record, or null when anything is off. A record of an older version is not used. A bad `previous` alone only resets previous. */
function parse(raw: string, now: number = Date.now()): DeviceRecord | null {
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!isObj(data) || data.v !== 2 || !isStr(data.nickname) || !isObj(data.triesStarted)) return null;
  if (!clean(data)) return null;
  const tries: Record<string, number> = Object.create(null);
  for (const [k, n] of Object.entries(data.triesStarted)) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) return null;
    tries[k] = n;
  }
  let current: SavedTry | null = null;
  if (data.current !== null && data.current !== undefined) {
    current = toSavedTry(data.current);
    if (!current) return null;
  }
  const p = data.previous;
  const previous = isObj(p) && Object.keys(p).length === 2 && isTryId(p.tryId) && isStr(p.nicknameKey)
    ? { tryId: p.tryId, nicknameKey: p.nicknameKey } : null;
  const progress = parseProgressRecord(data.progress, now);
  // A remembered student ID that is not valid stored text is dropped on its own; the try and counts stay.
  const studentId = isStoredStudentId(data.studentId) ? data.studentId : undefined;
  return { v: 2, nickname: data.nickname, ...(studentId ? { studentId } : {}), triesStarted: tries, current, previous, ...(progress ? { progress } : {}) };
}

// ---- progress history (Agent 4, round 3) ----
/**
 * The stored progress histories by nickname key, checked and bounded with progress.ts: damaged
 * entries and entries older than 30 days are dropped, and at most the 20 most recently updated
 * nickname histories stay. Progress is a nicety, never a reason to lose a try: a bad history loses
 * only itself, and an empty result means no progress field at all.
 */
function parseProgressRecord(x: unknown, now: number): Record<string, ProgressEntry[]> | undefined {
  const out = boundProgressHistories(x, now);
  return Object.keys(out).length > 0 ? out : undefined;
}

/** The checked question IDs in the order of checking (a try saved without an order: in key order). */
function checkedIds(t: Pick<SavedTry, 'checks' | 'checkOrder'>): string[] {
  const ids = (t.checkOrder ?? []).filter((id) => Object.hasOwn(t.checks, id));
  for (const id of Object.keys(t.checks)) if (!ids.includes(id)) ids.push(id);
  return ids;
}

/** A try's practice checks in the order they were made. */
export function checksInOrder(t: Pick<SavedTry, 'checks' | 'checkOrder'>): { questionId: string; right: boolean }[] {
  return checkedIds(t).map((questionId) => ({ questionId, right: t.checks[questionId]!.right }));
}

export class DeviceStore {
  private storage: Storage | null;
  private ok: boolean;
  private readonly key: string;

  constructor(quizId: string, storage: Storage | null) {
    this.key = `code-orbit:quiz:${quizId}`;
    this.storage = storage;
    this.ok = false;
    if (storage) {
      try {
        storage.setItem(PROBE_KEY, '1');
        storage.removeItem(PROBE_KEY);
        this.ok = true;
      } catch { /* blocked or full */ }
    }
  }

  get available(): boolean { return this.ok; }

  private read(): DeviceRecord {
    if (!this.ok || !this.storage) return emptyRecord();
    try {
      const raw = this.storage.getItem(this.key);
      return (raw === null ? null : parse(raw)) ?? emptyRecord();
    } catch {
      this.ok = false;
      return emptyRecord();
    }
  }

  /** True when the record was written to the device. */
  private write(rec: DeviceRecord): boolean {
    if (!this.ok || !this.storage) return false;
    try { this.storage.setItem(this.key, JSON.stringify(rec)); } catch { this.ok = false; }
    return this.ok;
  }

  load(): DeviceRecord {
    return this.read();
  }

  saveNickname(n: string): void {
    const rec = this.read();
    rec.nickname = n;
    this.write(rec);
  }

  // ---- student ID (round 3): the optional class name / student ID remembered with the nickname ----

  /**
   * Remembers the nickname with its optional class name / student ID, as one pair, so a new student's
   * start never keeps the last student's ID. An empty or missing ID clears the remembered one; an
   * invalid ID is never stored (the start page checks it first and shows the message).
   */
  saveIdentity(nickname: string, studentId?: string): void {
    const rec = this.read();
    rec.nickname = nickname;
    const sid = cleanStudentId(studentId);
    if (sid.ok && sid.studentId) rec.studentId = sid.studentId;
    else delete rec.studentId;
    this.write(rec);
  }

  /** Removes only the remembered student ID. The nickname, counts and any running try stay. */
  clearStudentId(): void {
    const rec = this.read();
    if (!rec.studentId) return;
    delete rec.studentId;
    this.write(rec);
  }

  /** The remembered student ID, but only when it was remembered for this nickname key. */
  studentIdFor(nicknameKey: string): string | undefined {
    const rec = this.read();
    if (!rec.studentId) return undefined;
    const c = cleanNickname(rec.nickname);
    return c.ok && c.key === nicknameKey ? rec.studentId : undefined;
  }

  startTry(t: SavedTry): void {
    const rec = this.read();
    rec.triesStarted[t.nicknameKey] = (rec.triesStarted[t.nicknameKey] ?? 0) + 1;
    rec.current = { ...t, seenAt: Math.max(t.seenAt, t.startedAt) };
    this.write(rec);
  }

  /** Keeps the answers of the running try. True only when they were written to the device. */
  saveAnswers(answers: Record<string, Answer>, now?: number): boolean {
    const rec = this.read();
    if (!rec.current || rec.current.finishing) return false; // answers are fixed once Finish is pressed
    rec.current = { ...rec.current, answers, seenAt: Math.max(rec.current.seenAt, now ?? 0) };
    return this.write(rec);
  }

  /** Keeps the review marks of the try with this ID: unique IDs of its questions only. Marks are never sent anywhere. */
  saveMarked(tryId: string, marked: readonly string[]): void {
    const rec = this.read();
    if (!rec.current || rec.current.tryId !== tryId || rec.current.finishing) return;
    const ids = new Set(rec.current.questions.map((q) => q.questionId));
    const clean = [...new Set(marked)].filter((id) => ids.has(id));
    const { marked: _old, ...rest } = rec.current;
    rec.current = { ...rest, ...(clean.length > 0 ? { marked: clean } : {}) };
    this.write(rec);
  }

  savePosition(tryId: string, position: number): void {
    const rec = this.read();
    if (!rec.current || rec.current.tryId !== tryId || rec.current.finishing ||
        !Number.isInteger(position) || position < 0 || position >= rec.current.questions.length) return;
    rec.current = { ...rec.current, position };
    this.write(rec);
  }

  /** Keeps that the student has reached the last question of the try with this ID. */
  saveReachedLast(tryId: string): void {
    const rec = this.read();
    if (!rec.current || rec.current.tryId !== tryId || rec.current.finishing || rec.current.reachedLast) return;
    rec.current = { ...rec.current, reachedLast: true };
    this.write(rec);
  }

  /**
   * Keeps whether a practice check of the try with this ID was right, and nothing else of the server's reply.
   * A stored check never changes (the server's is stored too).
   */
  saveCheck(tryId: string, questionId: string, check: StoredCheck): void {
    const rec = this.read();
    // A try already finishing is frozen: a Check reply that arrives after Finish never changes it.
    if (!rec.current || rec.current.tryId !== tryId || rec.current.finishing || Object.hasOwn(rec.current.checks, questionId)) return;
    rec.current.checkOrder = [...checkedIds(rec.current), questionId];
    rec.current.checks[questionId] = { right: check.right === true };
    this.write(rec);
  }

  /** Freezes the try with this ID as finished, with its final answers. A try already frozen stays as it was. */
  markFinishing(tryId: string, endedBy: FinishReason, answers: Record<string, Answer>): void {
    const rec = this.read();
    if (!rec.current || rec.current.tryId !== tryId || rec.current.finishing) return;
    rec.current = { ...rec.current, answers, finishing: { endedBy } };
    this.write(rec);
  }

  /** Removes the running try; its ID and nickname key become `previous`. Nickname and counts stay. */
  finishTry(): void {
    const rec = this.read();
    if (rec.current) rec.previous = { tryId: rec.current.tryId, nicknameKey: rec.current.nicknameKey };
    rec.current = null;
    this.write(rec);
  }

  /** Removes the running try without keeping it as previous. */
  discardTry(): void {
    const rec = this.read();
    if (!rec.current) return;
    rec.current = null;
    this.write(rec);
  }

  // ---- progress history (Agent 4, round 3) ----
  /** This nickname's progress history on this device, oldest first. Empty when there is none. */
  progressFor(nicknameKey: string): ProgressEntry[] {
    return this.read().progress?.[nicknameKey] ?? [];
  }

  /**
   * Adds one finished try to this nickname's progress history (see progress.ts for the rules). The
   * stored histories are bounded again on the way out, so saving the 21st nickname's progress
   * drops the least recently updated history instead of growing the record without limit.
   */
  saveProgress(nicknameKey: string, entry: ProgressEntry): void {
    const rec = this.read();
    const progress: Record<string, ProgressEntry[]> = Object.create(null);
    for (const [k, v] of Object.entries(rec.progress ?? {})) progress[k] = v;
    progress[nicknameKey] = addProgress(progress[nicknameKey] ?? [], entry);
    const now = Number.isFinite(entry.at) && entry.at > 0 ? entry.at : Date.now();
    const bounded = boundProgressHistories(progress, now, nicknameKey);
    if (Object.keys(bounded).length > 0) rec.progress = bounded;
    else delete rec.progress;
    this.write(rec);
  }

  /** Clears this nickname's progress history on this device. Tries and counts stay. */
  clearProgress(nicknameKey: string): void {
    const rec = this.read();
    if (!rec.progress || !Object.hasOwn(rec.progress, nicknameKey)) return;
    const progress: Record<string, ProgressEntry[]> = Object.create(null);
    for (const [k, v] of Object.entries(rec.progress)) if (k !== nicknameKey) progress[k] = v;
    if (Object.keys(progress).length > 0) rec.progress = progress;
    else delete rec.progress;
    this.write(rec);
  }

  forget(): void {
    if (!this.storage) return;
    try { this.storage.removeItem(this.key); } catch { this.ok = false; }
  }

  /**
   * Never gives a resumed try more time (Review Focus 1). The clock only counts forward: the latest reading seen
   * (`seenAt`) is kept, so setting the clock back gains nothing, while a small correction is harmless.
   * `maxDurationMs` caps a hand-edited endsAt at startedAt + maxDurationMs.
   */
  resumable(nicknameKey: string, now: number, maxDurationMs?: number): Resumable {
    const rec = this.read();
    const saved = rec.current;
    if (!saved || saved.nicknameKey !== nicknameKey) return { state: 'none' };
    if (saved.finishing) return { state: 'finishing', saved: { ...saved, finishing: saved.finishing } };
    if (!Number.isFinite(now)) return { state: 'expired', saved };
    const effectiveNow = Math.max(now, saved.seenAt);
    let end = saved.endsAt;
    if (maxDurationMs !== undefined && Number.isFinite(maxDurationMs)) end = Math.min(end, saved.startedAt + maxDurationMs);
    let current = saved;
    if (effectiveNow > saved.seenAt) {
      current = { ...saved, seenAt: effectiveNow };
      rec.current = current;
      this.write(rec);
    }
    return effectiveNow >= end ? { state: 'expired', saved: current } : { state: 'running', saved: current };
  }
}
