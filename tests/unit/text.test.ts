import { describe, expect, it } from 'vitest';
import { seeded } from '../../src/quiz/random';
import { textTemplates } from '../../src/quiz/templates/text';
import type { CodeNode, QuestionBody, TemplateDef, Values } from '../../src/quiz/types';
import { listValueSets } from '../../src/quiz/values';
import { WORDS } from '../../src/quiz/words';

const byId = (id: string): TemplateDef => textTemplates.find((t) => t.id === id)!;
const num = (v: Values, k: string): number => Number(v[k]);
const NO_LIMITS = { ranges: {} };
const rng = seeded(1);
const textOf = (n: CodeNode): string => n.text;

function answer(q: QuestionBody): string {
  if (q.key.type !== 'single') throw new Error('not single');
  const id = q.key.choiceId;
  return q.choices.find((c) => c.id === id)!.text!;
}

function checkFour(q: QuestionBody, mistakes: string[]): string[] {
  expect(q.choices.length).toBe(4);
  const texts = q.choices.map((c) => c.text!);
  expect(new Set(texts).size).toBe(4);
  expect(new Set(q.choices.map((c) => c.id)).size).toBe(4);
  // The first mistake is always a choice; the others change so the answer's place is not always the same.
  const first = mistakes.find((m) => m !== answer(q));
  if (first !== undefined) expect(texts).toContain(first);
  return texts;
}

const lines = (q: QuestionBody, prefix: string): string[] => q.explanation.filter((l) => l.startsWith(prefix));

describe('text templates', () => {
  it('has 4 templates for both courses, with the same course list for every one', () => {
    expect(textTemplates.map((t) => t.id)).toEqual(['9A', '9B', '9C', '9D', '9E', '9F', '9G', '9H']);
    for (const t of textTemplates) {
      expect(t.version).toBe(1);
      expect(t.answerType).toBe('single');
      expect(t.courseIds).toEqual(['221', '212']);
      expect(t.expand).toBeUndefined();
    }
    expect(byId('9A').usesWords).toBe(true);
    expect(byId('9B').usesWords).toBe(true);
    expect(byId('9C').usesWords).toBe(true);
    expect(byId('9D').usesWords).toBe(false);
  });

  it('uses the catalogue ranges and the built-in or custom words', () => {
    const r = (id: string, k: string) => [byId(id).ranges[k]!.min, byId(id).ranges[k]!.max, byId(id).ranges[k]!.step];
    expect(r('9A', 'I')).toEqual([2, 7, 1]);
    expect(r('9B', 'I')).toEqual([2, 7, 1]);
    expect(r('9C', 'M')).toEqual([1.5, 2.5, 0.5]);
    expect(r('9C', 'S')).toEqual([1, 4, 1]);
    expect(r('9D', 'N')).toEqual([3, 7, 1]);
    expect(byId('9C').fields(NO_LIMITS).M).toEqual([1.5, 2, 2.5]);
    expect(byId('9A').fields(NO_LIMITS).word).toEqual([...WORDS]);
    expect(byId('9A').fields({ ranges: {}, words: ['orbit'] }).word).toEqual(['orbit']);
    expect(Object.keys(byId('9D').fields(NO_LIMITS))).toEqual(['N', 'mark']);
    expect(byId('9D').fields(NO_LIMITS).mark).toEqual(['#', '*', '+']);
  });

  it('checks I against the second-last letter', () => {
    for (const id of ['9A', '9B']) {
      expect(byId(id).isValid({ word: 'cats', I: 2 })).toBe(true);
      expect(byId(id).isValid({ word: 'cats', I: 3 })).toBe(true);
      expect(byId(id).isValid({ word: 'cats', I: 4 })).toBe(false); // last letter
      expect(byId(id).isValid({ word: 'cats', I: 1 })).toBe(false);
      expect(byId(id).isValid({ word: 'planets', I: 6 })).toBe(true);
      expect(byId(id).isValid({ word: 'planets', I: 7 })).toBe(false);
      expect(byId(id).isValid({ word: 'abcdefgh', I: 7 })).toBe(true);
      expect(byId(id).isValid({ word: 'abcdefgh', I: 8 })).toBe(false);
    }
    expect(byId('9C').isValid({ word: 'cats', M: 1.5, S: 4 })).toBe(true);
    expect(byId('9C').isValid({ word: 'cats', M: 1.5, S: 7 })).toBe(false); // would go below 0
    expect(byId('9D').isValid({ N: 3, mark: '#' })).toBe(true);
    expect(byId('9D').isValid({ N: 0, mark: '#' })).toBe(false);
    expect(byId('9D').isValid({ N: 3, mark: 'x' })).toBe(false);
  });

  it('9A: finds the letter, with the shown steps, for every word and value', () => {
    const sets = listValueSets(byId('9A'), NO_LIMITS);
    expect(sets.length).toBeGreaterThan(100);
    for (const v of sets) {
      const word = String(v.word);
      const I = num(v, 'I');
      const q = byId('9A').build(v, rng);
      expect(q.code!.style).toBe('steps');
      const steps = q.code!.scripts[0]!.map(textOf);
      expect(steps).toEqual([`Set word to "${word}"`, `Set answer to letter ${I} of word`]);
      // Reads the shown steps.
      const shownWord = /^Set word to "([a-z]+)"$/.exec(steps[0]!)![1]!;
      const shownIndex = Number(/^Set answer to letter (\d+) of word$/.exec(steps[1]!)![1]);
      const letter = shownWord.charAt(shownIndex - 1);
      expect(answer(q)).toBe(letter);
      const texts = checkFour(q, [word[I - 2]!, word[I]!, word[0]!]);
      for (const t of texts) expect(word).toContain(t); // nearby letters come from the same word
      expect(q.explanation.at(-1)).toBe(`So the answer is ${letter}.`);
      expect(lines(q, 'Step ').length).toBe(2);
    }
  });

  it('9A: works for custom words with repeated letters', () => {
    for (const word of ['hello', 'apple', 'tomato', 'balloon']) {
      for (let I = 2; I < word.length; I++) {
        const q = byId('9A').build({ word, I }, rng);
        expect(answer(q)).toBe(word[I - 1]);
        expect(new Set(q.choices.map((c) => c.text)).size).toBe(4);
      }
    }
  });

  it('9B: moves the letter, for every word and value', () => {
    const sets = listValueSets(byId('9B'), NO_LIMITS);
    expect(sets.length).toBeGreaterThan(100);
    for (const v of sets) {
      const word = String(v.word);
      const I = num(v, 'I');
      const q = byId('9B').build(v, rng);
      const letters = word.split('');
      const expected = [...letters.slice(0, I - 1), ...letters.slice(I), letters[I - 1]!].join(', ');
      expect(answer(q)).toBe(expected);
      // Reads and runs the shown steps.
      const steps = q.code!.scripts[0]!.map(textOf);
      expect(q.code!.style).toBe('steps');
      expect(steps.length).toBe(3);
      const list = /^Put the letters of the word into the list letters: ([a-z, ]+)$/.exec(steps[0]!)![1]!.split(', ');
      const copy = Number(/^Copy item (\d+) of letters to the end of letters$/.exec(steps[1]!)![1]);
      const del = Number(/^Delete item (\d+) of letters$/.exec(steps[2]!)![1]);
      list.push(list[copy - 1]!);
      list.splice(del - 1, 1);
      expect(list.join(', ')).toBe(expected);
      const mistakes = [
        word.split('').join(', '), // copy deleted again
        [...letters, letters[I - 1]!].join(', '), // original not deleted
        // the next item (I + 1) is moved to the end instead
        [...letters.slice(0, I), ...letters.slice(I + 1), letters[I]!].join(', '),
      ];
      const texts = checkFour(q, mistakes);
      for (const t of texts) expect(t.split(', ').every((l) => word.includes(l))).toBe(true);
      expect(q.explanation.at(-1)).toBe(`So the final list is ${expected}.`);
    }
  });

  it('9B: gives the example from the brief and works for custom words with repeated letters', () => {
    expect(answer(byId('9B').build({ word: 'cats', I: 2 }, rng))).toBe('c, t, s, a');
    const q = byId('9B').build({ word: 'cats', I: 2 }, rng);
    expect(q.explanation).toEqual([
      'The list letters starts as: c, a, t, s.',
      'Step 2: copy item 2 (a) to the end: c, a, t, s, a.',
      'Step 3: delete item 2 (the original a): c, t, s, a.',
      'So the final list is c, t, s, a.',
    ]);
    for (const word of ['hello', 'apple', 'tomato', 'balloon']) {
      for (let I = 2; I < word.length; I++) {
        const out = byId('9B').build({ word, I }, rng);
        expect(new Set(out.choices.map((c) => c.text)).size).toBe(4);
      }
    }
  });

  it('9C: counts the points, for every word and value', () => {
    const sets = listValueSets(byId('9C'), NO_LIMITS);
    expect(sets.length).toBeGreaterThan(100);
    for (const v of sets) {
      const word = String(v.word);
      const M = num(v, 'M');
      const S = num(v, 'S');
      const q = byId('9C').build(v, rng);
      expect(q.code!.style).toBe('steps');
      const [script] = q.code!.scripts;
      expect(script![0]!.text).toBe(`Set word to "${word}"`);
      expect(script![1]!.text).toBe(`Set points to the length of word times ${M}`);
      const loop = script![2]!;
      if (loop.kind !== 'loop') throw new Error('no loop');
      expect(loop.text).toBe(S === 1 ? 'Repeat 1 time' : `Repeat ${S} times`);
      expect(loop.body.map(textOf)).toEqual(['Wait 1 second', 'Take away 1 from points']);
      // Reads and runs the shown steps.
      const shownWord = /^Set word to "([a-z]+)"$/.exec(script![0]!.text)![1]!;
      let points = shownWord.length * Number(/times (\S+)$/.exec(script![1]!.text)![1]);
      for (let i = 0; i < Number(/^Repeat (\d+) times?$/.exec(loop.text)![1]); i++) points -= 1;
      const text = Number.isInteger(points) ? String(points) : points.toFixed(1);
      expect(answer(q)).toBe(text);
      expect(answer(q)).toMatch(/^\d+(\.5)?$/);
      const all = checkFour(q, [String(word.length * M), String(word.length * M - (S + 1)), String(word.length - S)].filter((n) => Number(n) >= 0));
      for (const t of all) expect(t).toMatch(/^\d+(\.5)?$/);
      expect(q.explanation.at(-1)).toBe(`So ${text} points are left after ${S} ${S === 1 ? 'second' : 'seconds'}.`);
      expect(lines(q, 'Second ').length).toBe(S);
    }
  });

  it('9C: gives the example from the brief', () => {
    expect(answer(byId('9C').build({ word: 'orbit', M: 1.5, S: 2 }, rng))).toBe('5.5');
    expect(answer(byId('9C').build({ word: 'orbit', M: 2, S: 2 }, rng))).toBe('8');
  });

  it('9D: builds the text, for every N and sign', () => {
    const places = new Set<number>();
    for (const v of listValueSets(byId('9D'), NO_LIMITS)) {
      const N = num(v, 'N');
      const mark = String(v.mark);
      for (let seed = 1; seed <= 20; seed++) {
        const q = byId('9D').build(v, seeded(seed));
        expect(q.code!.style).toBe('steps');
        const [script] = q.code!.scripts;
        expect(script!.map(textOf)).toEqual(['Set text to "-"', `Repeat ${N} times`, 'Add "-" to the end of text']);
        const loop = script![1]!;
        if (loop.kind !== 'loop') throw new Error('no loop');
        expect(loop.body.map(textOf)).toEqual([`Add "${mark}" to the end of text`]);
        // Reads and runs the shown steps.
        let text = '-';
        for (let i = 0; i < Number(/^Repeat (\d+) times$/.exec(loop.text)![1]); i++) text += mark;
        text += '-';
        expect(answer(q)).toBe(text);
        const texts = q.choices.map((c) => c.text!);
        expect(new Set(texts).size).toBe(4);
        for (const t of texts) expect(t.replaceAll(mark, '#')).toMatch(/^-?#{1,9}-?$/);
        places.add(texts.filter((t) => t.length < text.length).length);
        expect(lines(q, 'Round ').length).toBe(N);
        expect(q.explanation.at(-1)).toBe(`So the final text is ${text}.`);
      }
    }
    // The right answer is not always the middle length.
    expect(places.size).toBeGreaterThanOrEqual(3);
    expect(answer(byId('9D').build({ N: 3, mark: '#' }, rng))).toBe('-###-');
  });

  it('9D: works when N is 1', () => {
    const q = byId('9D').build({ N: 1, mark: '*' }, rng);
    expect(answer(q)).toBe('-*-');
    expect(new Set(q.choices.map((c) => c.text)).size).toBe(4);
  });
});
