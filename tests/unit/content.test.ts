import { describe, expect, it } from 'vitest';
import { STARTER_COURSES, type Course } from '../../src/quiz/courses';
import { defaultParameters, getTemplate, TEMPLATES } from '../../src/quiz/templates/registry';
import { listValueSets } from '../../src/quiz/values';
import {
  buildContent, builtInQuestions, contentSummary, decodeContent, encodeContent, InvalidContentError,
} from '../../src/quiz/content';
import {
  LIMITS, compareKey, isSafeId, validateContent, validateCourse, validateQuestion,
  type FixedContent, type QuestionDef, type QuizContent,
} from '../../src/quiz/validate';

type FixedQ = Extract<QuestionDef, { kind: 'fixed' }>;
type GeneratedQ = Extract<QuestionDef, { kind: 'generated' }>;

const course221 = STARTER_COURSES[0]!;
const paths = (errors: { path: string }[]) => errors.map((e) => e.path);
const errorsFor = (q: unknown) => paths(validateQuestion(q));
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const opts = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `o${i}`, text: `Option ${i}` }));
const fixedBase = (over: Partial<FixedContent> = {}): FixedContent => ({
  answerType: 'single', prompt: 'Which one?', explanation: 'Because.',
  options: [{ id: 'a', text: 'Yes' }, { id: 'b', text: 'No' }], correctIds: ['a'], accepted: [], ...over,
});
const fixedQ = (over: Partial<FixedContent> = {}, extra: Record<string, unknown> = {}): FixedQ =>
  ({ kind: 'fixed', id: 'q1', sectionId: 's1', title: 'My question', fixed: fixedBase(over), ...extra }) as FixedQ;
const single = fixedQ();
const generated = (parameters: unknown, extra: Record<string, unknown> = {}) =>
  ({ kind: 'generated', id: 'g1', sectionId: 's1', title: 'Gaps', templateId: '1A', templateVersion: 1, parameters, ...extra });
const rangesOf = (id: string) => defaultParameters(getTemplate(id as never, 1)!).ranges;
const gen1A = (parameters: unknown = { ranges: rangesOf('1A') }, extra: Record<string, unknown> = {}) => generated(parameters, extra);
const gen9 = (id: string, parameters: unknown) => generated(parameters, { templateId: id, sectionId: 's9' });

/** n different words, each with 4 different letters. */
function distinctWords(n: number): string[] {
  const l = 'abcdefghijklmnopqrstuvwxyz';
  return Array.from({ length: n }, (_, i) => {
    const x = i % 26; const k = Math.floor(i / 26);
    return [x, x + 1, x + 2, x + 3 + k].map((j) => l[j % 26]).join('');
  });
}

describe('validateQuestion: accepts good questions', () => {
  it('accepts every built-in question', () => {
    for (const q of builtInQuestions('221')) expect(validateQuestion(q), q.id).toEqual([]);
  });
  it('accepts a fixed question of each type', () => {
    expect(validateQuestion(single)).toEqual([]);
    expect(validateQuestion(fixedQ({ answerType: 'multiple', correctIds: ['a', 'b'] }))).toEqual([]);
    expect(validateQuestion(fixedQ({ answerType: 'order', options: opts(3), correctIds: [] }))).toEqual([]);
    expect(validateQuestion(fixedQ({ answerType: 'text', options: [], correctIds: [], accepted: ['x'] }))).toEqual([]);
  });
  it('lets any template be used in any section', () => {
    expect(validateQuestion(gen1A(undefined, { sectionId: 's9' }))).toEqual([]);
    expect(validateQuestion(gen1A(undefined, { sectionId: 'my-new_section' }))).toEqual([]);
  });
});

describe('validateQuestion: common fields', () => {
  it('reports the brief examples', () => {
    expect(errorsFor({ ...single, fixed: { ...single.fixed, correctIds: ['a', 'b'] } })).toContain('fixed.correctIds');
    expect(errorsFor(fixedQ({ options: [{ id: 'a', text: 'Yes' }, { id: 'b', text: ' yes ' }] }))).toContain('fixed.options');
    expect(errorsFor(gen1A({ ranges: { A: { min: 1, max: 4 } } }))).toContain('parameters.ranges.A');
  });
  it.each([['null', null], ['a string', 'x'], ['an array', []], ['a number', 5], ['undefined', undefined]])(
    'rejects %s without throwing', (_n, v) => {
      expect(validateQuestion(v).length).toBeGreaterThan(0);
    });
  it.each(['id', 'sectionId'])('limits %s to safe characters and 64 characters', (field) => {
    const e = (v: unknown) => errorsFor({ ...single, [field]: v });
    expect(e('a'.repeat(64))).toEqual([]);
    expect(e('A_b-9')).toEqual([]);
    for (const bad of ['', 'a'.repeat(65), 'a b', 'a.b', 'a/b', 'é', 5, null]) expect(e(bad)).toContain(field);
  });
  it('limits the title to 1-80 characters after trimming', () => {
    const t = (v: unknown) => errorsFor({ ...single, title: v });
    expect(t('a')).toEqual([]);
    expect(t('a'.repeat(80))).toEqual([]);
    expect(t('😀'.repeat(80))).toEqual([]);
    expect(t(' ' + 'a'.repeat(80) + ' ')).toEqual([]);
    expect(t('😀'.repeat(81))).toContain('title');
    expect(t('a'.repeat(81))).toContain('title');
    expect(t('   ')).toContain('title');
    expect(t('')).toContain('title');
    expect(t(7)).toContain('title');
  });
  it('rejects unknown kinds', () => {
    expect(errorsFor({ ...single, kind: 'other' })).toContain('kind');
  });
  it('rejects unknown keys at every level', () => {
    expect(errorsFor({ ...single, extra: 1 })).toContain('extra');
    expect(errorsFor({ ...single, fixed: { ...single.fixed, extra: 1 } })).toContain('fixed.extra');
    expect(errorsFor(fixedQ({ picture: { file: 'a.png', alt: 'x', extra: 1 } as never }))).toContain('fixed.picture.extra');
    expect(errorsFor(gen1A(undefined, { extra: 1 }))).toContain('extra');
    expect(errorsFor(gen1A({ ranges: rangesOf('1A'), extra: 1 }))).toContain('parameters.extra');
    expect(errorsFor(gen1A({ ranges: { L: { min: 30, max: 60, extra: 1 } } }))).toContain('parameters.ranges.L.extra');
    expect(errorsFor(gen1A(undefined, { fixed: fixedBase() }))).toContain('fixed');
    expect(errorsFor({ ...single, templateId: '1A' })).toContain('templateId');
  });
});

describe('validateQuestion: fixed content limits (both sides)', () => {
  it.each([
    ['prompt', 1000, (v: string) => fixedBase({ prompt: v })],
    ['explanation', 2000, (v: string) => fixedBase({ explanation: v })],
    ['options', 200, (v: string) => fixedBase({ options: [{ id: 'a', text: v }, { id: 'b', text: 'No' }] })],
    ['accepted', 200, (v: string) => fixedBase({ answerType: 'text', options: [], correctIds: [], accepted: [v] })],
  ])('%s allows 1..%i characters', (field, max, make) => {
    const e = (v: string) => paths(validateQuestion(fixedQ(make(v))));
    expect(e('a')).toEqual([]);
    expect(e('a'.repeat(max))).toEqual([]);
    expect(e('😀'.repeat(max))).toEqual([]);
    expect(e('😀'.repeat(max + 1))).toContain(`fixed.${field}`);
    expect(e('')).toContain(`fixed.${field}`);
    expect(e('  \n ')).toContain(`fixed.${field}`);
    expect(e(' ' + 'a'.repeat(max) + ' ')).toEqual([]);
  });
  it('limits the picture description to 1-300 characters', () => {
    const e = (alt: string) => errorsFor(fixedQ({ picture: { file: 'cat.png', alt } }));
    expect(e('a')).toEqual([]);
    expect(e('a'.repeat(300))).toEqual([]);
    expect(e('a'.repeat(301))).toContain('fixed.picture.alt');
    expect(e(' ')).toContain('fixed.picture.alt');
  });
  it.each([
    ['cat.png', true], ['my-cat-2.jpg', true], ['a.jpeg', true], ['a.webp', true],
    ['Cat.png', false], ['cat.gif', false], ['cat.PNG', false], ['../cat.png', false], ['a/b.png', false],
    ['a\\b.png', false], ['cat..png', false], ['-cat.png', false], ['cat-.png', false], ['cat--x.png', false],
    ['cat_x.png', false], ['cat.png.exe', false], ['cat', false], ['', false], ['<img src=x>.png', false],
    [' cat.png', false], ['cat.svg', false],
  ])('picture file %j valid=%s', (file, ok) => {
    const e = errorsFor(fixedQ({ picture: { file, alt: 'A cat' } }));
    expect(e.includes('fixed.picture.file')).toBe(!ok);
  });
  it('rejects a bad picture shape', () => {
    expect(errorsFor(fixedQ({ picture: 'x' as never }))).toContain('fixed.picture');
    expect(errorsFor(fixedQ({ picture: { file: 'a.png' } as never }))).toContain('fixed.picture.alt');
  });
  it.each([
    ['single', 2, 6, (n: number) => fixedBase({ options: opts(n), correctIds: ['o0'] })],
    ['multiple', 2, 6, (n: number) => fixedBase({ answerType: 'multiple', options: opts(n), correctIds: ['o0'] })],
    ['order', 2, 8, (n: number) => fixedBase({ answerType: 'order', options: opts(n), correctIds: [] })],
  ])('%s allows %i..%i options', (_t, min, max, make) => {
    const e = (n: number) => paths(validateQuestion(fixedQ(make(n))));
    expect(e(min)).toEqual([]);
    expect(e(max)).toEqual([]);
    expect(e(min - 1)).toContain('fixed.options');
    expect(e(max + 1)).toContain('fixed.options');
  });
  it('limits accepted answers to 1-10', () => {
    const make = (n: number) => fixedBase({
      answerType: 'text', options: [], correctIds: [], accepted: Array.from({ length: n }, (_, i) => `a${i}`),
    });
    expect(errorsFor(fixedQ(make(1)))).toEqual([]);
    expect(errorsFor(fixedQ(make(10)))).toEqual([]);
    expect(errorsFor(fixedQ(make(0)))).toContain('fixed.accepted');
    expect(errorsFor(fixedQ(make(11)))).toContain('fixed.accepted');
  });
  it('checks correct answers by type', () => {
    expect(errorsFor(fixedQ({ correctIds: [] }))).toContain('fixed.correctIds');
    expect(errorsFor(fixedQ({ correctIds: ['zzz'] }))).toContain('fixed.correctIds');
    expect(errorsFor(fixedQ({ answerType: 'multiple', correctIds: [] }))).toContain('fixed.correctIds');
    expect(errorsFor(fixedQ({ answerType: 'multiple', correctIds: ['a', 'a'] }))).toContain('fixed.correctIds');
    expect(errorsFor(fixedQ({ answerType: 'multiple', correctIds: ['a', 'x'] }))).toContain('fixed.correctIds');
    expect(errorsFor(fixedQ({ answerType: 'order', correctIds: ['a'] }))).toContain('fixed.correctIds');
  });
  it('checks option ids and duplicates', () => {
    const o = (options: unknown) => errorsFor({ ...single, fixed: { ...single.fixed, options } });
    expect(o([{ id: 'a', text: 'x' }, { id: 'a', text: 'y' }])).toContain('fixed.options');
    expect(o([{ id: '', text: 'x' }, { id: 'b', text: 'y' }])).toContain('fixed.options');
    expect(o([{ id: 'a'.repeat(65), text: 'x' }, { id: 'b', text: 'y' }])).toContain('fixed.options');
    expect(o([{ id: 'a'.repeat(64), text: 'x' }, { id: 'b', text: 'y' }])).not.toContain('fixed.options');
    expect(o([{ id: 'a', text: 'Ab' }, { id: 'b', text: 'aB' }])).toContain('fixed.options');
    expect(o([{ id: 'a', text: 'x', more: 1 }, { id: 'b', text: 'y' }])).toContain('fixed.options');
    expect(o('nope')).toContain('fixed.options');
    expect(o([null, 5])).toContain('fixed.options');
  });
  it('rejects duplicate accepted answers ignoring case and outside spaces', () => {
    expect(errorsFor(fixedQ({ answerType: 'text', options: [], correctIds: [], accepted: ['Hello', ' hello '] }))).toContain('fixed.accepted');
  });
  it('requires text questions to have no options and others an empty accepted list', () => {
    expect(errorsFor(fixedQ({ answerType: 'text', options: opts(2), correctIds: [], accepted: ['x'] }))).toContain('fixed.options');
    expect(errorsFor(fixedQ({ answerType: 'text', options: [], correctIds: ['a'], accepted: ['x'] }))).toContain('fixed.correctIds');
    expect(errorsFor(fixedQ({ accepted: ['x'] }))).toContain('fixed.accepted');
  });
  it('rejects an unknown answer type', () => {
    expect(errorsFor(fixedQ({ answerType: 'weird' as never }))).toContain('fixed.answerType');
  });
  it('does not throw on odd input', () => {
    const odd = [
      { kind: 'fixed' }, { kind: 'fixed', fixed: null }, { kind: 'fixed', fixed: [] }, { kind: 'generated' },
      { kind: 'generated', parameters: 5 }, { kind: 'generated', templateId: {}, parameters: {} },
      gen1A({ ranges: { L: null } }), gen1A({ ranges: [] }), gen1A({ ranges: { L: [] } }),
    ];
    for (const v of odd) expect(() => validateQuestion(v)).not.toThrow();
  });
});

describe('validateQuestion: generated questions', () => {
  it('checks the template id and version', () => {
    expect(errorsFor(gen1A(undefined, { templateId: 'ZZ' }))).toContain('templateId');
    expect(errorsFor(gen1A(undefined, { templateId: 5 }))).toContain('templateId');
    expect(errorsFor(gen1A(undefined, { templateVersion: 2 }))).toContain('templateVersion');
    expect(errorsFor(gen1A(undefined, { templateVersion: '1' }))).toContain('templateVersion');
    expect(errorsFor(gen1A(undefined, { templateVersion: 1.5 }))).toContain('templateVersion');
  });
  it('uses the template default for a missing range', () => {
    expect(errorsFor(gen1A({ ranges: {} }))).toEqual([]);
    expect(errorsFor(gen1A({ ranges: { L: { min: 30, max: 50 } } }))).toEqual([]);
  });
  it('requires ranges to be an object', () => {
    expect(errorsFor(gen1A({}))).toContain('parameters.ranges');
    expect(errorsFor(gen1A('x'))).toContain('parameters');
  });
  it('rejects unknown range names', () => {
    expect(errorsFor(gen1A({ ranges: { Q: { min: 1, max: 2 } } }))).toContain('parameters.ranges.Q');
  });
  it('allows narrower but not wider ranges', () => {
    const e = (min: number, max: number) => errorsFor(gen1A({ ranges: { L: { min, max }, G: { min: 10, max: 20 } } }));
    expect(e(30, 60)).toEqual([]);
    expect(e(40, 50)).toEqual([]);
    expect(e(20, 60)).toContain('parameters.ranges.L');
    expect(e(30, 70)).toContain('parameters.ranges.L');
    expect(e(60, 30)).toContain('parameters.ranges.L');
  });
  it('requires min and max on the template step grid', () => {
    const e = (min: number, max: number) => errorsFor(gen1A({ ranges: { L: { min, max } } }));
    expect(e(35, 60)).toContain('parameters.ranges.L');
    expect(e(30, 55)).toContain('parameters.ranges.L');
  });
  it('compares decimals safely (9C: M 1.5-2.5 step 0.5)', () => {
    const e = (min: number, max: number) => errorsFor(gen9('9C', { ranges: { M: { min, max } } }));
    expect(e(1.5, 2.5)).toEqual([]);
    expect(e(2, 2.5)).toEqual([]);
    expect(e(0.1 + 1.4, 2.5)).toEqual([]);
    expect(e(1.5, 2.1)).toContain('parameters.ranges.M');
    expect(e(1.4, 2.5)).toContain('parameters.ranges.M');
  });
  it.each([[NaN], [Infinity], [-Infinity]])('rejects non-finite number %s', (n) => {
    expect(errorsFor(gen1A({ ranges: { L: { min: n, max: 60 } } }))).toContain('parameters.ranges.L');
    expect(errorsFor(gen1A({ ranges: { L: { min: 30, max: n } } }))).toContain('parameters.ranges.L');
  });
  it('rejects non-number min or max and missing keys', () => {
    expect(errorsFor(gen1A({ ranges: { L: { min: '30', max: 60 } } }))).toContain('parameters.ranges.L');
    expect(errorsFor(gen1A({ ranges: { L: { min: 30 } } }))).toContain('parameters.ranges.L');
  });
  it('needs at least two valid value sets', () => {
    expect(errorsFor(gen1A({ ranges: { L: { min: 30, max: 30 }, G: { min: 10, max: 10 } } }))).toContain('parameters');
  });
  it('accepts templates that need only one base set (6A)', () => {
    expect(errorsFor(generated({ ranges: rangesOf('6A') }, { templateId: '6A', sectionId: 's6' }))).toEqual([]);
  });
  it('checks custom words', () => {
    const w = (words: unknown, id = '9A') => errorsFor(gen9(id, { ranges: rangesOf(id), words }));
    expect(w(['cats', 'dogs'])).toEqual([]);
    expect(w(['Cats', 'DOGS'])).toEqual([]);
    expect(w(['cats'])).toContain('parameters.words');
    expect(w(['cats', 'Cats'])).toContain('parameters.words');
    expect(w(['cat', 'dogs'])).toContain('parameters.words');
    expect(w(['abcdefgh', 'dogs'])).toEqual([]);
    expect(w(['abcdefghi', 'dogs'])).toContain('parameters.words');
    expect(w(['book', 'dogs'])).toContain('parameters.words');
    expect(w(['caté', 'dogs'])).toContain('parameters.words');
    expect(w(['ca ts', 'dogs'])).toContain('parameters.words');
    expect(w([5, 'dogs'])).toContain('parameters.words');
    expect(w('cats')).toContain('parameters.words');
    expect(new Set(distinctWords(101)).size).toBe(101);
    expect(w(distinctWords(100))).toEqual([]);
    expect(w(distinctWords(101))).toContain('parameters.words');
  });
  it('refuses words on templates that do not use words', () => {
    expect(errorsFor(gen1A({ ranges: rangesOf('1A'), words: ['cats', 'dogs'] }))).toContain('parameters.words');
  });
  it('does not call into templates with bad ranges (no crash, no slowness)', () => {
    const start = Date.now();
    const e = errorsFor(gen1A({ ranges: { L: { min: 0, max: 1e12 }, G: { min: 1e-12, max: 1e12 } } }));
    expect(e).toContain('parameters.ranges.L');
    expect(Date.now() - start).toBeLessThan(500);
  });
});

describe('validateCourse', () => {
  it('accepts the starter courses', () => {
    for (const c of STARTER_COURSES) expect(validateCourse(c)).toEqual([]);
  });
  const sec = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, title: `Section ${i}` }));
  const course = (over: Record<string, unknown> = {}) => ({ id: 'c1', name: 'Course', active: true, sections: sec(1), ...over });
  const cp = (over: Record<string, unknown>) => paths(validateCourse(course(over)));
  it('limits sections to 1-20', () => {
    expect(cp({ sections: sec(1) })).toEqual([]);
    expect(cp({ sections: sec(20) })).toEqual([]);
    expect(cp({ sections: sec(0) })).toContain('sections');
    expect(cp({ sections: sec(21) })).toContain('sections');
  });
  it('limits the name and section titles to 1-80', () => {
    expect(cp({ name: 'a'.repeat(80) })).toEqual([]);
    expect(cp({ name: 'a'.repeat(81) })).toContain('name');
    expect(cp({ name: ' ' })).toContain('name');
    expect(cp({ sections: [{ id: 'a', title: 'a'.repeat(81) }] })).toContain('sections.0.title');
    expect(cp({ sections: [{ id: 'a', title: '' }] })).toContain('sections.0.title');
  });
  it('checks ids, duplicates, active and unknown keys', () => {
    expect(cp({ id: 'a b' })).toContain('id');
    expect(cp({ id: 'a'.repeat(65) })).toContain('id');
    expect(cp({ sections: [{ id: 'a', title: 'x' }, { id: 'a', title: 'y' }] })).toContain('sections.1.id');
    expect(cp({ sections: [{ id: 'a b', title: 'x' }] })).toContain('sections.0.id');
    expect(cp({ active: 'yes' })).toContain('active');
    expect(cp({ extra: 1 })).toContain('extra');
    expect(cp({ sections: [{ id: 'a', title: 'x', extra: 1 }] })).toContain('sections.0.extra');
  });
  it.each([null, 'x', [], 3])('rejects %j without throwing', (v) => {
    expect(validateCourse(v).length).toBeGreaterThan(0);
  });
});

describe('builtInQuestions', () => {
  it.each(['221', '212'])('gives 74 questions for %s, in the sections of their concepts, every section filled', (id) => {
    const qs = builtInQuestions(id);
    expect(qs).toHaveLength(74);
    expect(qs.map((q) => q.id)).toEqual(TEMPLATES.map((t) => `builtin-${t.id}-v1`));
    const counts: Record<string, number> = {};
    for (const q of qs) counts[q.sectionId] = (counts[q.sectionId] ?? 0) + 1;
    expect(counts).toEqual({ s1: 5, s2: 8, s3: 12, s4: 6, s5: 7, s6: 8, s7: 4, s8: 14, s9: 10 });
  });
  it('uses each template section, title, version and default parameters', () => {
    for (const q of builtInQuestions('221')) {
      const t = TEMPLATES.find((x) => q.id === `builtin-${x.id}-v1`)!;
      expect(q).toEqual({
        kind: 'generated', id: q.id, sectionId: t.sectionId, title: t.title, templateId: t.id,
        templateVersion: 1, parameters: defaultParameters(t),
      });
    }
  });
  it('gives nothing for other courses', () => {
    expect(builtInQuestions('999')).toEqual([]);
    expect(builtInQuestions('')).toEqual([]);
  });
  it('returns fresh copies', () => {
    const a = builtInQuestions('221');
    a[0]!.title = 'changed';
    expect(builtInQuestions('221')[0]!.title).not.toBe('changed');
  });
});

describe('buildContent and contentSummary', () => {
  it('summarises the default 74 questions', () => {
    const content = buildContent(course221, builtInQuestions('221'));
    expect(contentSummary(content).questionCount).toBe(74);
    expect(contentSummary(content).sectionIds).toEqual(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9']);
    expect(contentSummary(content).sectionCounts).toEqual({ s1: 5, s2: 8, s3: 12, s4: 6, s5: 7, s6: 8, s7: 4, s8: 14, s9: 10 });
    expect(content.version).toBe(1);
    expect(content.courseId).toBe('221');
    expect(content.courseName).toBe(course221.name);
    expect(validateContent(content)).toEqual([]);
  });
  it('follows course section order, keeps chosen order, leaves out empty sections', () => {
    const a = fixedQ({}, { id: 'a', sectionId: 's3' });
    const b = fixedQ({}, { id: 'b', sectionId: 's1' });
    const c = fixedQ({}, { id: 'c', sectionId: 's3' });
    const content = buildContent(course221, [a, b, c]);
    expect(content.sections.map((s) => s.id)).toEqual(['s1', 's3']);
    expect(content.sections[1]!.questions.map((q) => q.id)).toEqual(['a', 'c']);
    expect(content.sections[0]!.title).toBe(course221.sections[0]!.title);
  });
  it('throws a clear error for a question whose section is not in the course', () => {
    expect(() => buildContent(course221, [fixedQ({}, { sectionId: 'zzz' })])).toThrow('is in a section that is not in this course. Choose another question.');
  });
  it('stores trimmed text and lowercase words', () => {
    const q = fixedQ(
      { prompt: '  Hi  ', options: [{ id: 'a', text: ' Yes ' }, { id: 'b', text: 'No' }], explanation: ' E ' },
      { title: ' T ' },
    );
    const g = gen9('9A', { ranges: rangesOf('9A'), words: ['Cats', 'DOGS'] }) as unknown as QuestionDef;
    const content = buildContent(course221, [q, g]);
    const fq = content.sections[0]!.questions[0] as FixedQ;
    expect(fq.title).toBe('T');
    expect(fq.fixed.prompt).toBe('Hi');
    expect(fq.fixed.options[0]!.text).toBe('Yes');
    expect(fq.fixed.explanation).toBe('E');
    const gq = content.sections[1]!.questions[0] as GeneratedQ;
    expect(gq.parameters.words).toEqual(['cats', 'dogs']);
  });
  it('is a deep copy: later changes to the course or questions do not change it', () => {
    const course: Course = clone(course221);
    const qs = builtInQuestions('221');
    const fixed = fixedQ({}, { id: 'fx', sectionId: 's1' });
    const content = buildContent(course, [...qs, fixed]);
    const before = JSON.stringify(content);
    course.name = 'Renamed';
    course.sections[0]!.title = 'Renamed section';
    course.sections.reverse();
    const first = qs[0] as GeneratedQ;
    first.title = 'Changed';
    for (const r of Object.values(first.parameters.ranges)) r.min = 999;
    fixed.fixed.options[0]!.text = 'Changed';
    fixed.fixed.correctIds.push('b');
    expect(JSON.stringify(content)).toBe(before);
  });
  it('does not change its inputs', () => {
    const q = fixedQ({ prompt: '  Hi  ' });
    const before = JSON.stringify(q);
    buildContent(course221, [q]);
    expect(JSON.stringify(q)).toBe(before);
  });
});

describe('validateContent', () => {
  const good = (): QuizContent => buildContent(course221, builtInQuestions('221'));
  const q = (i: number, section = 's1') => fixedQ({}, { id: `q${i}`, sectionId: section }) as QuestionDef;
  const content = (sections: QuizContent['sections']): QuizContent => ({ version: 1, courseId: 'c', courseName: 'C', sections });
  it('accepts good content', () => expect(validateContent(good())).toEqual([]));
  it('limits questions to 1-100', () => {
    const many = (n: number) => content([{ id: 's1', title: 'S', questions: Array.from({ length: n }, (_, i) => q(i)) }]);
    expect(LIMITS.contentQuestions).toEqual({ min: 1, max: 100 });
    expect(validateContent(many(1))).toEqual([]);
    expect(validateContent(many(100))).toEqual([]);
    expect(paths(validateContent(many(101)))).toContain('sections');
    expect(paths(validateContent(content([])))).toContain('sections');
  });
  it('limits sections to 1-20', () => {
    const secs = (n: number) => content(Array.from({ length: n }, (_, i) => ({ id: `s${i}`, title: 'S', questions: [q(i, `s${i}`)] })));
    expect(validateContent(secs(20))).toEqual([]);
    expect(paths(validateContent(secs(21)))).toContain('sections');
    expect(paths(validateContent(secs(0)))).toContain('sections');
  });
  it('rejects empty sections, duplicate section ids and wrong-section questions', () => {
    expect(paths(validateContent(content([{ id: 's1', title: 'S', questions: [] }])))).toContain('sections.0.questions');
    expect(paths(validateContent(content([
      { id: 's1', title: 'S', questions: [q(1)] }, { id: 's1', title: 'T', questions: [q(2)] },
    ])))).toContain('sections.1.id');
    expect(paths(validateContent(content([{ id: 's1', title: 'S', questions: [q(1, 's2')] }])))).toContain('sections.0.questions.0.sectionId');
  });
  it('rejects duplicate question ids', () => {
    const e = validateContent(content([
      { id: 's1', title: 'S', questions: [q(1), q(1)] }, { id: 's2', title: 'T', questions: [q(1, 's2')] },
    ]));
    expect(paths(e)).toContain('sections.0.questions.1.id');
    expect(paths(e)).toContain('sections.1.questions.0.id');
  });
  it('prefixes question error paths', () => {
    const bad = fixedQ({ correctIds: [] }, { id: 'x' }) as QuestionDef;
    const c = content([{ id: 's1', title: 'S', questions: [q(1), q(2), bad] }]);
    expect(paths(validateContent(c))).toContain('sections.0.questions.2.fixed.correctIds');
  });
  it('rejects unknown versions and keys', () => {
    expect(paths(validateContent({ ...good(), version: 2 }))).toContain('version');
    expect(paths(validateContent({ ...good(), extra: 1 }))).toContain('extra');
    const c = good() as unknown as { sections: Record<string, unknown>[] };
    c.sections[0]!.extra = 1;
    expect(paths(validateContent(c))).toContain('sections.0.extra');
  });
  it('rejects an unsupported template version', () => {
    const c = clone(buildContent(course221, builtInQuestions("221")));
    (c.sections[0]!.questions[0] as GeneratedQ & { templateVersion: number }).templateVersion = 2;
    expect(paths(validateContent(c))).toContain('sections.0.questions.0.templateVersion');
  });
  it('checks the course name and ids', () => {
    expect(paths(validateContent({ ...good(), courseName: '' }))).toContain('courseName');
    expect(paths(validateContent({ ...good(), courseName: 'a'.repeat(81) }))).toContain('courseName');
    expect(paths(validateContent({ ...good(), courseId: 'a b' }))).toContain('courseId');
    expect(paths(validateContent({ ...good(), sections: 'x' }))).toContain('sections');
  });
  it.each([null, 'x', [], 5, undefined])('rejects %j without throwing', (v) => {
    expect(validateContent(v).length).toBeGreaterThan(0);
  });
});

describe('encodeContent and decodeContent', () => {
  const content = buildContent(course221, builtInQuestions('221'));
  it('round-trips', () => {
    expect(decodeContent(encodeContent(content))).toEqual(content);
  });
  it('throws InvalidContentError on bad JSON, wrong shapes and unknown versions', () => {
    expect(() => decodeContent('{bad')).toThrow(InvalidContentError);
    expect(() => decodeContent('')).toThrow(InvalidContentError);
    expect(() => decodeContent('null')).toThrow(InvalidContentError);
    expect(() => decodeContent('[]')).toThrow(InvalidContentError);
    expect(() => decodeContent(JSON.stringify({ ...content, version: 2 }))).toThrow(InvalidContentError);
    expect(() => decodeContent(JSON.stringify({ ...content, extra: 1 }))).toThrow(InvalidContentError);
    const c = clone(content);
    (c.sections[0]!.questions[0] as GeneratedQ & { templateVersion: number }).templateVersion = 2;
    expect(() => decodeContent(JSON.stringify(c))).toThrow(InvalidContentError);
  });
  it('carries the field errors on the error', () => {
    try {
      decodeContent(JSON.stringify({ ...content, courseName: '' }));
      expect.unreachable();
    } catch (e) {
      expect((e as InvalidContentError).errors.map((x) => x.path)).toContain('courseName');
    }
  });
  it('encodeContent refuses invalid content', () => {
    expect(() => encodeContent({ ...content, courseName: '' })).toThrow(InvalidContentError);
    expect(() => encodeContent(null as never)).toThrow(InvalidContentError);
  });
  it('refuses copies of 900,000 UTF-8 bytes or more and accepts smaller ones', () => {
    const big = (n: number) => buildContent(course221, Array.from({ length: 60 }, (_, i) => fixedQ({
      prompt: '😀'.repeat(1000), explanation: '😀'.repeat(n), correctIds: ['o0'],
      options: opts(6).map((o) => ({ ...o, text: `${o.id}${'😀'.repeat(190)}` })),
    }, { id: `q${i}` })));
    const bytes = (c: QuizContent) => new TextEncoder().encode(JSON.stringify(c)).length;
    expect(LIMITS.maxBytes).toBe(900_000);
    const small = big(100);
    expect(bytes(small)).toBeLessThan(LIMITS.maxBytes);
    expect(() => encodeContent(small)).not.toThrow();
    const large = big(2000);
    expect(bytes(large)).toBeGreaterThanOrEqual(LIMITS.maxBytes);
    expect(() => encodeContent(large)).toThrow(InvalidContentError);
    expect(() => decodeContent(JSON.stringify(large))).toThrow(InvalidContentError);
  });
  it('saves and loads HTML-looking text as normal text', () => {
    const text = '<img src=x onerror=1>';
    const q = fixedQ({ prompt: text, options: [{ id: 'a', text }, { id: 'b', text: 'b' }] }, { title: text });
    const back = decodeContent(encodeContent(buildContent(course221, [q])));
    const fq = back.sections[0]!.questions[0] as FixedQ;
    expect(fq.title).toBe(text);
    expect(fq.fixed.prompt).toBe(text);
    expect(fq.fixed.options[0]!.text).toBe(text);
  });
  it('contentSummary of decoded content matches', () => {
    expect(contentSummary(decodeContent(encodeContent(content)))).toEqual(contentSummary(content));
  });
});

describe('range values stay exactly on the template step grid', () => {
  const t9A = getTemplate('9A', 1)!; // I: 2-7, step 1
  const t9C = getTemplate('9C', 1)!; // M: 1.5-2.5, step 0.5
  const q9A = (range: unknown) => gen9('9A', { ranges: { I: range } });
  const q9C = (range: unknown) => gen9('9C', { ranges: { M: range } });
  const withQuestion = (q: unknown) => ({ version: 1, courseId: 'c', courseName: 'C', sections: [{ id: 's1', title: 'S', questions: [{ ...(q as object), sectionId: 's1' }] }] });

  it('rejects a near miss on a step-1 template, for min and max', () => {
    expect(errorsFor(q9A({ min: 2.0000001, max: 7 }))).toContain('parameters.ranges.I');
    expect(errorsFor(q9A({ min: 2, max: 6.9999999 }))).toContain('parameters.ranges.I');
    expect(errorsFor(q9A({ min: 3.0000001, max: 6 }))).toContain('parameters.ranges.I');
    expect(errorsFor(q9A({ min: 3, max: 6.0000001 }))).toContain('parameters.ranges.I');
  });
  it('rejects the same near misses through decodeContent', () => {
    for (const range of [{ min: 3.0000001, max: 6 }, { min: 3, max: 6.0000001 }]) {
      expect(() => decodeContent(JSON.stringify(withQuestion({ ...q9A(range), id: 'x' })))).toThrow(InvalidContentError);
    }
  });
  it('rejects a near miss on a decimal step (0.5)', () => {
    expect(errorsFor(q9C({ min: 2.0000001, max: 2.5 }))).toContain('parameters.ranges.M');
    expect(errorsFor(q9C({ min: 1.5, max: 2.4999999 }))).toContain('parameters.ranges.M');
  });
  it('rejects bounds that are a hair outside the template range', () => {
    expect(errorsFor(q9A({ min: 1.9999999, max: 7 }))).toContain('parameters.ranges.I');
  });
  it('accepts floating-point noise and saves exactly 1.5', () => {
    const noisy = 0.1 + 1.4;
    const noisy2 = 2.5 + 1e-12;
    const q = { ...q9C({ min: noisy, max: noisy2 }), id: 'x' };
    expect(errorsFor(q)).toEqual([]);
    const content = buildContent(course221, [q as unknown as QuestionDef]);
    const back = decodeContent(encodeContent(content));
    const r = (back.sections[0]!.questions[0] as GeneratedQ).parameters.ranges.M!;
    expect(r.min).toBe(1.5);
    expect(r.max).toBe(2.5);
    expect(JSON.stringify(content)).toContain('"min":1.5');
  });
  it('every value a decoded question can use is exactly on the grid', () => {
    const q = { ...q9C({ min: 0.1 + 1.4, max: 2.5 }), id: 'x' } as unknown as QuestionDef;
    const back = decodeContent(encodeContent(buildContent(course221, [q])));
    const params = (back.sections[0]!.questions[0] as GeneratedQ).parameters;
    const sets = listValueSets(t9C, params);
    expect(sets.length).toBeGreaterThan(1);
    for (const v of sets) {
      expect(Number.isInteger((Number(v.M) - 1.5) / 0.5)).toBe(true);
      expect(Number.isInteger(Number(v.S))).toBe(true);
    }
    const q2 = { ...q9A({ min: 3, max: 6 }), id: 'y' } as unknown as QuestionDef;
    const p2 = (decodeContent(encodeContent(buildContent(course221, [q2]))).sections[0]!.questions[0] as GeneratedQ).parameters;
    for (const v of listValueSets(t9A, p2)) expect(Number.isInteger(Number(v.I))).toBe(true);
  });
});

describe('reserved and unsafe IDs', () => {
  it('isSafeId refuses __proto__ and every __name__ form (Firestore reserves them)', () => {
    for (const bad of ['__proto__', '__a__', '____', '__constructor__', '__x__']) expect(isSafeId(bad)).toBe(false);
    for (const ok of ['constructor', 'toString', 'hasOwnProperty', '__a', 'a__', '_a_', 'a__b__c']) expect(isSafeId(ok)).toBe(true);
  });
  it('refuses them for course, section, question and option IDs with a clear message', () => {
    const bad = '__proto__';
    const course = clone(course221) as unknown as { id: string };
    course.id = bad;
    expect(validateCourse(course).find((e) => e.path === 'id')?.message).toMatch(/two underscores|__/);
    const q = fixedQ({}, { id: bad });
    expect(validateQuestion(q).find((e) => e.path === 'id')?.message).toMatch(/__/);
    expect(paths(validateQuestion(fixedQ({}, { sectionId: '__s__' })))).toContain('sectionId');
    const opt = fixedQ({ options: [{ id: '__a__', text: 'Yes' }, { id: 'b', text: 'No' }], correctIds: ['b'] });
    expect(validateQuestion(opt).find((e) => e.path === 'fixed.options')?.message).toMatch(/__/);
    const c = clone(buildContent(course221, builtInQuestions("221")));
    c.sections[0]!.id = '__proto__';
    expect(paths(validateContent(c))).toContain('sections.0.id');
    const c2 = clone(buildContent(course221, builtInQuestions("221")));
    c2.courseId = '__x__';
    expect(paths(validateContent(c2))).toContain('courseId');
  });
  it('compareKey is NFC, trim and lowercase, so look-alike forms are duplicates', () => {
    expect(compareKey(' é ')).toBe(compareKey('é'));
    expect(compareKey('أ')).toBe(compareKey('أ'));
    expect(compareKey(' ABC ')).toBe('abc');
    const optionsErr = validateQuestion(fixedQ({ options: [{ id: 'a', text: 'é' }, { id: 'b', text: 'é' }], correctIds: ['a'] }));
    expect(paths(optionsErr)).toContain('fixed.options');
    const acceptedErr = validateQuestion(fixedQ({ answerType: 'text', options: [], correctIds: [], accepted: ['أ', 'أ'] }));
    expect(paths(acceptedErr)).toContain('fixed.accepted');
  });
});
