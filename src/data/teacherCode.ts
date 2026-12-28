// The teacher code form (teacher pages only): sends the code to the server function redeemTeacherCode, which
// alone knows the code. Called with a plain fetch in the callable protocol, so the student page's files stay the
// same (no shared Functions chunk). The code is never stored or logged here.
import { emulatorHosts, functionsRegion } from '../config';
import { idToken } from './auth';
import { AppError } from './errors';
import { EMULATORS, firebaseApp } from './firebase';

export type CodeReply = { result: 'ok' } | { result: 'wrong'; triesLeft: number } | { result: 'locked'; minutes?: number };

export const CODE_OK = 'Code accepted. Opening the teacher pages…';
export const CODE_SITE_BUSY = 'Too many tries. Try later, or ask the site owner.';
const CALL_TIMEOUT_MS = 70_000;

const waitText = (minutes: number): string => {
  if (minutes <= 90) return minutes === 1 ? '1 minute' : `${minutes} minutes`;
  const hours = Math.ceil(minutes / 60);
  return hours === 1 ? '1 hour' : `${hours} hours`;
};

/** What the form says for each answer. Never anything about the code itself. */
export function codeMessage(r: CodeReply): string {
  if (r.result === 'ok') return CODE_OK;
  if (r.result === 'wrong') return `That code is not right. You have ${r.triesLeft === 1 ? '1 try' : `${r.triesLeft} tries`} left.`;
  if (r.minutes === undefined) return CODE_SITE_BUSY;
  return `Too many tries. Try again in ${waitText(r.minutes)}, or ask the site owner.`;
}

/** The address of a server function the teacher pages call with a plain fetch. */
export function functionUrl(name: string): string {
  const project = firebaseApp().options.projectId ?? '';
  const region = functionsRegion();
  if (EMULATORS) return `http://${emulatorHosts().functions}/${project}/${region}/${name}`;
  return `https://${region}-${project}.cloudfunctions.net/${name}`;
}

const isReply = (v: unknown): v is CodeReply => {
  const r = v as { result?: unknown; triesLeft?: unknown; minutes?: unknown } | null;
  if (!r || typeof r !== 'object') return false;
  if (r.result === 'ok') return true;
  if (r.result === 'wrong') return Number.isInteger(r.triesLeft);
  return r.result === 'locked' && (r.minutes === undefined || Number.isInteger(r.minutes));
};

/** Sends the code. A refusal (codes off, not verified, already a teacher) becomes an AppError with a plain sentence. */
export async function redeemCode(code: string): Promise<CodeReply> {
  const reply = await teacherCall('redeemTeacherCode', { code });
  if (!isReply(reply)) throw new AppError('unknown', 'Something went wrong. Try again.');
  return reply;
}

export async function teacherCall(name: 'redeemTeacherCode' | 'reviewTry' | 'homework' | 'classroom', data: Record<string, unknown>): Promise<unknown> {
  const token = await idToken();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), CALL_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(functionUrl(name), {
      method: 'POST', signal: stop.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ data }),
    });
  } catch (e) {
    throw new AppError('connection', 'Could not connect. Check your internet and try again.', { cause: e });
  } finally {
    clearTimeout(timer);
  }
  let body: { result?: unknown; error?: { status?: unknown; message?: unknown } };
  try {
    body = await res.json() as typeof body;
  } catch (e) {
    throw new AppError('unknown', 'Something went wrong. Try again.', { cause: e });
  }
  if (body.error) {
    const text = typeof body.error.message === 'string' ? body.error.message : '';
    const plain = /^[A-Z][^\n]{0,200}[.!]$/.test(text) && body.error.status !== 'INTERNAL';
    throw new AppError(body.error.status === 'PERMISSION_DENIED' || body.error.status === 'UNAUTHENTICATED' ? 'denied' : 'invalid',
      plain ? text : 'Something went wrong. Try again.');
  }
  return body.result;
}
