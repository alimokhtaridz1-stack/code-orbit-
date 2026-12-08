import { describe, expect, it } from 'vitest';
import { keyAction, type KeyInput, type KeyQuestion } from '../../src/student/keyboard';

const single: KeyQuestion = { answerType: 'single', choices: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }] };
const multiple: KeyQuestion = { answerType: 'multiple', choices: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
const text: KeyQuestion = { answerType: 'text', choices: [] };
const order: KeyQuestion = { answerType: 'order', choices: [{ id: 'a' }, { id: 'b' }] };
const key = (k: string, extra: Partial<KeyInput> = {}): KeyInput => ({ key: k, ...extra });

describe('keyAction: number keys', () => {
  it('picks the numbered choice of a single-choice question', () => {
    expect(keyAction(key('1'), single, undefined, 0, 5)).toEqual({ kind: 'answer', answer: { type: 'single', choiceId: 'a' } });
    expect(keyAction(key('4'), single, { type: 'single', choiceId: 'a' }, 0, 5)).toEqual({ kind: 'answer', answer: { type: 'single', choiceId: 'd' } });
  });

  it('does nothing for a number past the choices, or a fifth choice', () => {
    expect(keyAction(key('4'), multiple, undefined, 0, 5)).toBeNull();
    expect(keyAction(key('5'), single, undefined, 0, 5)).toBeNull();
    expect(keyAction(key('0'), single, undefined, 0, 5)).toBeNull();
  });

  it('ticks and unticks a multiple-choice question, keeping the shown order', () => {
    expect(keyAction(key('3'), multiple, undefined, 0, 5)).toEqual({ kind: 'answer', answer: { type: 'multiple', choiceIds: ['c'] } });
    expect(keyAction(key('1'), multiple, { type: 'multiple', choiceIds: ['c'] }, 0, 5))
      .toEqual({ kind: 'answer', answer: { type: 'multiple', choiceIds: ['a', 'c'] } });
    expect(keyAction(key('3'), multiple, { type: 'multiple', choiceIds: ['a', 'c'] }, 0, 5))
      .toEqual({ kind: 'answer', answer: { type: 'multiple', choiceIds: ['a'] } });
  });

  it('ignores numbers on text and order questions', () => {
    expect(keyAction(key('1'), text, undefined, 0, 5)).toBeNull();
    expect(keyAction(key('2'), order, undefined, 0, 5)).toBeNull();
  });
});

describe('keyAction: arrow keys', () => {
  it('moves between questions, and stops at the ends', () => {
    expect(keyAction(key('ArrowRight'), single, undefined, 0, 5)).toEqual({ kind: 'go', to: 1 });
    expect(keyAction(key('ArrowLeft'), single, undefined, 2, 5)).toEqual({ kind: 'go', to: 1 });
    expect(keyAction(key('ArrowLeft'), single, undefined, 0, 5)).toBeNull();
    expect(keyAction(key('ArrowRight'), single, undefined, 4, 5)).toBeNull();
  });

  it('leaves arrows to the radio group and the question numbers', () => {
    expect(keyAction(key('ArrowRight', { inRadiogroup: true }), single, undefined, 0, 5)).toBeNull();
    expect(keyAction(key('ArrowLeft', { inNav: true }), single, undefined, 2, 5)).toBeNull();
  });
});

describe('keyAction: keys that must do nothing', () => {
  it('ignores modified, repeated, dialog and typing keys', () => {
    for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }, { dialogOpen: true }, { inEditable: true }]) {
      expect(keyAction(key('1', extra), single, undefined, 0, 5)).toBeNull();
      expect(keyAction(key('ArrowRight', extra), single, undefined, 0, 5)).toBeNull();
    }
  });

  it('ignores other keys', () => {
    expect(keyAction(key('a'), single, undefined, 0, 5)).toBeNull();
    expect(keyAction(key('Enter'), single, undefined, 0, 5)).toBeNull();
    expect(keyAction(key('ArrowDown'), single, undefined, 0, 5)).toBeNull();
  });
});
