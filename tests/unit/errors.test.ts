import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AppError, popupFailed, SERVER_UNREACHABLE, studentMessage, toAppError } from '../../src/data/errors';
import { DEFAULT_FUNCTIONS_REGION, emulatorHosts, functionsRegion } from '../../src/config';

/** An error as the Firebase Functions client gives it: code `functions/<code>`, message `<text> [<HTTP status>]`. */
const fnError = (code: string, message: string) => Object.assign(new Error(message), { code: `functions/${code}` });

describe('toAppError for the quiz server', () => {
  it('keeps the plain sentence the server sent, without the HTTP status', () => {
    const e = toAppError(fnError('not-found', 'This try was not found. Start a new try. [404]'));
    expect(e).toBeInstanceOf(AppError);
    expect(e.kind).toBe('unavailable');
    expect(e.message).toBe('This try was not found. Start a new try.');
    expect(toAppError(fnError('invalid-argument', 'Your nickname is too short. Use at least 2 characters. [400]')))
      .toMatchObject({ kind: 'invalid', message: 'Your nickname is too short. Use at least 2 characters.' });
    expect(toAppError(fnError('failed-precondition', 'This quiz is not open yet. Try again when it opens. [400]')))
      .toMatchObject({ kind: 'invalid', message: 'This quiz is not open yet. Try again when it opens.' });
  });

  it('a server that cannot be reached is a connection problem with its own message', () => {
    for (const [code, message] of [['internal', 'internal [0]'], ['unavailable', 'unavailable [503]'], ['deadline-exceeded', 'deadline-exceeded']]) {
      expect(toAppError(fnError(code!, message!)), code).toMatchObject({ kind: 'connection', message: SERVER_UNREACHABLE });
    }
    expect(SERVER_UNREACHABLE).toBe('Could not reach the quiz server. Check your internet and try again.');
  });

  it('a server error is unknown, with a plain message (never the raw text)', () => {
    const e = toAppError(fnError('internal', 'Something went wrong on the quiz server. Try again. [500]'));
    expect(e.kind).toBe('unknown');
    expect(e.message).toBe('Something went wrong on the quiz server. Try again.');
    expect(toAppError(fnError('internal', 'Response is missing data field.')).message).toBe('Something went wrong on the quiz server. Try again.');
  });

  it('a quota or rate limit gives the busy message; refusals are denied', () => {
    expect(toAppError(fnError('resource-exhausted', 'resource-exhausted [429]'))).toMatchObject({
      kind: 'limit', message: 'The quiz server is busy right now. Try again in a few minutes.',
    });
    expect(toAppError(fnError('permission-denied', 'permission-denied [403]')).kind).toBe('denied');
    expect(toAppError(fnError('unauthenticated', 'unauthenticated [401]')).kind).toBe('denied');
  });

  it('text that is not a plain sentence is replaced by the usual message', () => {
    expect(toAppError(fnError('not-found', 'not-found [404]')).message).toBe('This quiz is not available. Check the link or ask your teacher.');
    expect(toAppError(fnError('invalid-argument', 'Backend error status: X [400]')).message).toBe('Some saved information is broken. Ask the site owner for help.');
  });
});

describe('studentMessage', () => {
  it('never mentions the owner: default denied and invalid messages ask the teacher instead', () => {
    expect(new AppError('denied').message).toBe('You are not allowed to do this. Ask the site owner if you need access.');
    expect(studentMessage(new AppError('denied'))).toBe('You are not allowed to do this. Ask your teacher for help.');
    expect(studentMessage(new AppError('invalid'))).toBe('Some saved information is broken. Ask your teacher for help.');
    expect(studentMessage(fnError('invalid-argument', 'Backend error status: X [400]'))).toBe('Some saved information is broken. Ask your teacher for help.');
    expect(studentMessage(Object.assign(new Error('x'), { code: 'permission-denied' }))).not.toMatch(/owner/i);
  });

  it('keeps every other message as it is', () => {
    expect(studentMessage(new AppError('invalid', 'Your nickname is too short.'))).toBe('Your nickname is too short.');
    expect(studentMessage(new AppError('connection'))).toBe('Could not connect. Check your internet and try again.');
    expect(studentMessage(new AppError('limit'))).toBe('The quiz server is busy right now. Try again in a few minutes.');
  });
});

describe('popupFailed', () => {
  const authError = (code: string) => Object.assign(new Error(code), { code });
  it('is true when the Google sign-in window was blocked or closed, also after toAppError', () => {
    for (const code of ['auth/popup-blocked', 'auth/popup-closed-by-user']) {
      expect(popupFailed(authError(code)), code).toBe(true);
      expect(popupFailed(toAppError(authError(code))), code).toBe(true);
    }
  });

  it('is false for other errors', () => {
    expect(popupFailed(toAppError(authError('auth/network-request-failed')))).toBe(false);
    expect(popupFailed(toAppError(authError('auth/cancelled-popup-request')))).toBe(false); // a second click, not a blocked window
    expect(popupFailed(new AppError('unknown'))).toBe(false);
    expect(popupFailed(undefined)).toBe(false);
  });
});

describe('quiz server settings', () => {
  it('the region defaults to the server default and can be set at build', () => {
    expect(functionsRegion({})).toBe(DEFAULT_FUNCTIONS_REGION);
    expect(functionsRegion({ VITE_FUNCTIONS_REGION: ' us-central1 ' })).toBe('us-central1');
    const server = readFileSync(resolve(import.meta.dirname, '../../functions/src/index.ts'), 'utf8');
    expect(server).toContain(`process.env.FUNCTIONS_REGION || '${DEFAULT_FUNCTIONS_REGION}'`);
  });

  it('the functions emulator defaults to firebase.json', () => {
    expect(emulatorHosts({}).functions).toBe('127.0.0.1:5001');
    expect(emulatorHosts({ VITE_FUNCTIONS_EMULATOR_HOST: 'localhost:6001' }).functions).toBe('localhost:6001');
    const json = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../firebase.json'), 'utf8'));
    expect(`${json.emulators.functions.host}:${json.emulators.functions.port}`).toBe('127.0.0.1:5001');
  });
});
