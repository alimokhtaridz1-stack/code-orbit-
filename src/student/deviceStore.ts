import type { Answer, Attempt, FinishData } from '../data/schema';

/** startedAt, plannedEnd and seenAt are all device-clock milliseconds. */
export type SavedTry = {
  tryId: string;
  nicknameKey: string;
  contentVersion: string;
  startedAt: number;
  plannedEnd: number;
  /** Latest clock reading ever seen for this try; only moves forward (clock-rollback guard). */
  seenAt: number;
  attempt: Attempt;
  answers: Record<string, Answer>;
  /**
   * Set when Finish was pressed (or the time ran out): the result exactly as it is sent. The try can never be
   * continued after this; opening the page sends this same result again and shows it.
   */
  finishing?: FinishData;
};
export type DeviceRecord = {
  v: 1;
  nickname: string;
  triesStarted: Record<string, number>; // by nickname key
  current: SavedTry | null;
  /** The attempt of the last finished try (retry rules use it). Damaged or for another content version: null. */
  previous: Attempt | null;
};
type Stored = DeviceRecord & { previousVersion: string | null };
export type Resumable =
  | { state: 'none' }
  | { state: 'running'; saved: SavedTry }
  | { state: 'expired'; saved: SavedTry }
  | { state: 'finishing'; saved: SavedTry & { finishing: FinishData } };

const PROBE_KEY = 'code-orbit:probe';
const MAX_DEPTH = 40;
const MAX_PEN_ROUNDS = 50; // templates use 2-10 rounds
const emptyStored = (): Stored => ({ v: 1, nickname: '', triesStarted: Object.create(null), current: null, previous: null, previousVersion: null });
const publicRecord = (r: Stored): DeviceRecord => ({ v: 1, nickname: r.nickname, triesStarted: r.triesStarted, current: r.current, previous: r.previous });

// ---- shape checks: nothing from storage is trusted ----
type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isIntIn = (x: unknown, lo: number, hi: number): boolean => typeof x === 'number' && Number.isInteger(x) && x >= lo && x <= hi;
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
  isObj(x) && isStr(x.id) && (x.text === undefined || isStr(x.text)) &&
  (x.drawing === undefined || isArrOf(x.drawing, isSegment as (e: unknown) => e is unknown));
const ROLES = ['event', 'motion', 'pen', 'variable', 'clone', 'list', 'signal', 'wait', 'motor', 'step'];
function isNode(x: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH || !isObj(x) || !isStr(x.text)) return false;
  if (x.kind === 'block') return isStr(x.role) && ROLES.includes(x.role);
  if (x.kind === 'loop' || x.kind === 'if') return Array.isArray(x.body) && x.body.every((n) => isNode(n, depth + 1));
  return false;
}
const isPenCommand = (x: unknown): boolean => {
  if (!isObj(x)) return false;
  if (x.op === 'down' || x.op === 'up') return true;
  return (x.op === 'move' || x.op === 'right' || x.op === 'left') && isNum(x.amount);
};
function isKey(x: unknown): boolean {
  if (!isObj(x)) return false;
  switch (x.type) {
    case 'single': return isStr(x.choiceId);
    case 'multiple': return isStrArr(x.choiceIds);
    case 'text': return isStrArr(x.accepted);
    case 'order': {
      if (!isStrArr(x.itemIds)) return false;
      if (x.pen === undefined) return true;
      return isObj(x.pen) && isIntIn(x.pen.rounds, 1, MAX_PEN_ROUNDS) && isObj(x.pen.commands) &&
        Object.values(x.pen.commands).every(isPenCommand);
    }
    default: return false;
  }
}
function isQuestion(x: unknown): boolean {
  if (!isObj(x)) return false;
  if (!isStr(x.questionId) || !isStr(x.sectionId) || !isStr(x.prompt)) return false;
  if (x.valueKey !== undefined && !isStr(x.valueKey)) return false;
  if (!isStrArr(x.notes) || !isStrArr(x.explanation)) return false;
  if (!Array.isArray(x.choices) || !x.choices.every(isChoice)) return false;
  if (!isKey(x.key)) return false;
  if (x.target !== undefined && !(Array.isArray(x.target) && x.target.every(isSegment))) return false;
  if (x.picture !== undefined && !(isObj(x.picture) && isStr(x.picture.file) && isStr(x.picture.alt))) return false;
  if (x.code !== undefined) {
    const c = x.code;
    if (!isObj(c) || !['blox', 'lego', 'scratch', 'steps'].includes(c.style as string)) return false;
    if (!Array.isArray(c.scripts) || !c.scripts.every((s) => Array.isArray(s) && s.every((n) => isNode(n)))) return false;
  }
  return true;
}
function isAnswer(x: unknown): boolean {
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
const isAttempt = (x: unknown): x is Attempt =>
  isObj(x) && Array.isArray(x.questions) && x.questions.every(isQuestion);
const isCount = (x: unknown): boolean => isIntIn(x, 0, Number.MAX_SAFE_INTEGER);
function toFinishData(x: unknown): FinishData | null {
  if (!isObj(x) || !isObj(x.score)) return null;
  const s = x.score;
  if (!isCount(s.total) || !isObj(s.bySection) || !Object.values(s.bySection).every(isCount)) return null;
  if (!isObj(s.correct) || !Object.values(s.correct).every((v) => typeof v === 'boolean')) return null;
  if (!isNum(x.secondsUsed) || x.secondsUsed < 0) return null;
  if (x.endedBy !== 'student' && x.endedBy !== 'timer') return null;
  if (!Array.isArray(x.questionResults) || !x.questionResults.every((r) => r === 0 || r === 1)) return null;
  const bySection: Record<string, number> = Object.create(null);
  for (const [k, v] of Object.entries(s.bySection)) bySection[k] = v as number;
  const correct: Record<string, boolean> = Object.create(null);
  for (const [k, v] of Object.entries(s.correct)) correct[k] = v as boolean;
  return {
    score: { total: s.total as number, bySection, correct },
    secondsUsed: x.secondsUsed, endedBy: x.endedBy, questionResults: [...(x.questionResults as (0 | 1)[])],
  };
}
function toSavedTry(x: unknown): SavedTry | null {
  if (!(isObj(x) && isStr(x.tryId) && isStr(x.nicknameKey) && isStr(x.contentVersion) &&
    isNum(x.startedAt) && isNum(x.plannedEnd) && x.plannedEnd > x.startedAt &&
    isNum(x.seenAt) && x.seenAt >= x.startedAt &&
    isAttempt(x.attempt) && isAnswers(x.answers))) return null;
  let finishing: FinishData | null = null;
  if (x.finishing !== undefined) {
    finishing = toFinishData(x.finishing);
    if (!finishing) return null;
  }
  const answers: Record<string, Answer> = Object.create(null);
  for (const [k, a] of Object.entries(x.answers)) answers[k] = a as Answer;
  return {
    tryId: x.tryId, nicknameKey: x.nicknameKey, contentVersion: x.contentVersion,
    startedAt: x.startedAt, plannedEnd: x.plannedEnd, seenAt: x.seenAt,
    attempt: x.attempt, answers, ...(finishing ? { finishing } : {}),
  };
}

/** Returns a validated record, or null when anything is off. A bad `previous` alone only resets previous. */
function parse(raw: string): Stored | null {
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!isObj(data) || data.v !== 1 || !isStr(data.nickname) || !isObj(data.triesStarted)) return null;
  if (!clean(data)) return null;
  const tries: Record<string, number> = Object.create(null);
  for (const [k, n] of Object.entries(data.triesStarted)) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) return null;
    tries[k] = n;
  }
  let current: SavedTry | null = null;
  if (data.current !== null) {
    current = toSavedTry(data.current);
    if (!current) return null;
  }
  const goodPrev = isAttempt(data.previous) && isStr(data.previousVersion);
  return {
    v: 1, nickname: data.nickname, triesStarted: tries, current,
    previous: goodPrev ? (data.previous as Attempt) : null,
    previousVersion: goodPrev ? (data.previousVersion as string) : null,
  };
}

export class DeviceStore {
  private storage: Storage | null;
  private ok: boolean;
  private readonly key: string;
  private version: string | null = null;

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

  private read(): Stored {
    if (!this.ok || !this.storage) return emptyStored();
    let rec: Stored;
    try {
      const raw = this.storage.getItem(this.key);
      rec = (raw === null ? null : parse(raw)) ?? emptyStored();
    } catch {
      this.ok = false;
      return emptyStored();
    }
    // Once the content version is known, data for another version is dropped here, so it is never written back.
    if (this.version !== null) {
      if (rec.current && rec.current.contentVersion !== this.version) rec.current = null;
      if (rec.previousVersion !== this.version) { rec.previous = null; rec.previousVersion = null; }
    }
    return rec;
  }

  private write(rec: Stored): void {
    if (!this.ok || !this.storage) return;
    try { this.storage.setItem(this.key, JSON.stringify(rec)); } catch { this.ok = false; }
  }

  load(contentVersion: string): DeviceRecord {
    this.version = contentVersion;
    return publicRecord(this.read());
  }

  saveNickname(n: string): void {
    const rec = this.read();
    rec.nickname = n;
    this.write(rec);
  }

  startTry(t: SavedTry): void {
    const rec = this.read();
    rec.triesStarted[t.nicknameKey] = (rec.triesStarted[t.nicknameKey] ?? 0) + 1;
    rec.current = { ...t, seenAt: Math.max(t.seenAt, t.startedAt) };
    this.write(rec);
  }

  saveAnswers(answers: Record<string, Answer>, now?: number): void {
    const rec = this.read();
    if (!rec.current || rec.current.finishing) return; // answers are fixed once Finish is pressed
    rec.current = { ...rec.current, answers, seenAt: Math.max(rec.current.seenAt, now ?? 0) };
    this.write(rec);
  }

  /** Freezes the try with this ID as finished: its final answers and the result being sent. */
  markFinishing(tryId: string, data: FinishData, answers: Record<string, Answer>): void {
    const rec = this.read();
    if (!rec.current || rec.current.tryId !== tryId) return;
    rec.current = { ...rec.current, answers, finishing: data };
    this.write(rec);
  }

  /** Removes the running try; its attempt becomes `previous`. Nickname and counts stay. */
  finishTry(): void {
    const rec = this.read();
    if (rec.current) {
      rec.previous = rec.current.attempt;
      rec.previousVersion = rec.current.contentVersion;
    }
    rec.current = null;
    this.write(rec);
  }

  /** Removes the running try without keeping it as previous, for a try that does not fit the quiz. */
  discardTry(): void {
    const rec = this.read();
    if (!rec.current) return;
    rec.current = null;
    this.write(rec);
  }

  forget(): void {
    if (!this.storage) return;
    try { this.storage.removeItem(this.key); } catch { this.ok = false; }
  }

  /**
   * Never gives a resumed try more time. The clock only counts forward: the latest reading seen
   * (`seenAt`) is kept, so setting the clock back gains nothing, while a small correction is harmless.
   * `maxDurationMs` caps a hand-edited plannedEnd at startedAt + maxDurationMs.
   */
  resumable(nicknameKey: string, now: number, maxDurationMs?: number): Resumable {
    if (this.version === null) return { state: 'none' };
    const rec = this.read();
    const saved = rec.current;
    if (!saved || saved.nicknameKey !== nicknameKey) return { state: 'none' };
    if (saved.finishing) return { state: 'finishing', saved: { ...saved, finishing: saved.finishing } };
    if (!Number.isFinite(now)) return { state: 'expired', saved };
    const effectiveNow = Math.max(now, saved.seenAt);
    let end = saved.plannedEnd;
    if (maxDurationMs !== undefined && Number.isFinite(maxDurationMs)) end = Math.min(end, saved.startedAt + maxDurationMs);
    if (effectiveNow > saved.seenAt) {
      rec.current = { ...saved, seenAt: effectiveNow };
      this.write(rec);
    }
    return effectiveNow >= end ? { state: 'expired', saved } : { state: 'running', saved };
  }
}
