import type { Answer, Attempt } from '../data/schema';

export type SavedTry = {
  tryId: string;
  nicknameKey: string;
  contentVersion: string;
  startedAt: number;
  plannedEnd: number;
  attempt: Attempt;
  answers: Record<string, Answer>;
};
export type DeviceRecord = {
  v: 1;
  nickname: string;
  triesStarted: Record<string, number>; // by nickname key
  current: SavedTry | null;
};
export type Resumable =
  | { state: 'none' }
  | { state: 'running'; saved: SavedTry }
  | { state: 'expired'; saved: SavedTry };

const PROBE_KEY = 'code-orbit:probe';
const MAX_DEPTH = 40;
const empty = (): DeviceRecord => ({ v: 1, nickname: '', triesStarted: {}, current: null });

// ---- shape checks: nothing from storage is trusted ----
type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isStrArr = (x: unknown): x is string[] => Array.isArray(x) && x.every(isStr);
const isArrOf = <T>(x: unknown, ok: (e: unknown) => e is T): x is T[] => Array.isArray(x) && x.every(ok);

// Reject any object key that could poison prototypes, at any depth.
function clean(x: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  if (Array.isArray(x)) return x.every((e) => clean(e, depth + 1));
  if (isObj(x)) {
    return Object.keys(x).every((k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && clean(x[k], depth + 1));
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
      return isObj(x.pen) && isNum(x.pen.rounds) && isObj(x.pen.commands) &&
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
function isSavedTry(x: unknown): x is SavedTry {
  return isObj(x) && isStr(x.tryId) && isStr(x.nicknameKey) && isStr(x.contentVersion) &&
    isNum(x.startedAt) && isNum(x.plannedEnd) && x.plannedEnd > x.startedAt &&
    isObj(x.attempt) && Array.isArray(x.attempt.questions) && x.attempt.questions.every(isQuestion) &&
    isAnswers(x.answers);
}

/** Returns a validated record, or null when anything is off. */
function parse(raw: string): DeviceRecord | null {
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!isObj(data) || data.v !== 1 || !isStr(data.nickname) || !isObj(data.triesStarted)) return null;
  if (!clean(data)) return null;
  const tries: Record<string, number> = {};
  for (const [k, n] of Object.entries(data.triesStarted)) {
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) return null;
    tries[k] = n;
  }
  if (data.current !== null && !isSavedTry(data.current)) return null;
  return { v: 1, nickname: data.nickname, triesStarted: tries, current: data.current };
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

  private read(): DeviceRecord {
    if (!this.ok || !this.storage) return empty();
    try {
      const raw = this.storage.getItem(this.key);
      if (raw === null) return empty();
      return parse(raw) ?? empty();
    } catch {
      this.ok = false;
      return empty();
    }
  }

  private write(rec: DeviceRecord): void {
    if (!this.ok || !this.storage) return;
    try { this.storage.setItem(this.key, JSON.stringify(rec)); } catch { this.ok = false; }
  }

  /** Reads the record. A try saved for another content version is dropped (not trusted). */
  load(contentVersion: string): DeviceRecord {
    this.version = contentVersion;
    const rec = this.read();
    if (rec.current && rec.current.contentVersion !== contentVersion) rec.current = null;
    return rec;
  }

  saveNickname(n: string): void {
    const rec = this.read();
    rec.nickname = n;
    this.write(rec);
  }

  startTry(t: SavedTry): void {
    const rec = this.read();
    rec.triesStarted[t.nicknameKey] = (rec.triesStarted[t.nicknameKey] ?? 0) + 1;
    rec.current = t;
    this.write(rec);
  }

  saveAnswers(answers: Record<string, Answer>): void {
    const rec = this.read();
    if (!rec.current) return;
    rec.current = { ...rec.current, answers };
    this.write(rec);
  }

  finishTry(): void {
    const rec = this.read();
    rec.current = null;
    this.write(rec);
  }

  forget(): void {
    if (!this.storage) return;
    try { this.storage.removeItem(this.key); } catch { this.ok = false; }
  }

  /** Never gives a resumed try more time: at or after the planned end, or with a clock set back before the start, it is expired. */
  resumable(nicknameKey: string, now: number): Resumable {
    if (this.version === null) return { state: 'none' };
    const saved = this.read().current;
    if (!saved || saved.contentVersion !== this.version || saved.nicknameKey !== nicknameKey) return { state: 'none' };
    if (!Number.isFinite(now) || now >= saved.plannedEnd || now < saved.startedAt) return { state: 'expired', saved };
    return { state: 'running', saved };
  }
}
