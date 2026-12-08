import { ALL_TEMPLATES, defaultParameters, getTemplate } from './templates/registry';
import type { AnswerType, Parameters, Picture, Template, TemplateId } from './types';
import { hasTwoValueSets } from './values';

export type FixedContent = {
  answerType: AnswerType;
  prompt: string;
  explanation: string;
  picture?: Picture;
  options: { id: string; text: string }[]; // order options are saved in the correct order
  correctIds: string[];
  accepted: string[];
};
export type QuestionDef = { id: string; sectionId: string; title: string } & (
  | { kind: 'generated'; templateId: TemplateId; templateVersion: number; parameters: Parameters }
  | { kind: 'fixed'; fixed: FixedContent }
);
export type QuizContent = {
  version: 1;
  courseId: string;
  courseName: string;
  sections: { id: string; title: string; questions: QuestionDef[] }[];
};
export type FieldError = { path: string; message: string };

/** One shared definition of every limit. Forms and rules should use these. */
export const LIMITS = {
  idLength: 64,
  titleLength: 80,
  courseNameLength: 80,
  sectionTitleLength: 80,
  promptLength: 1000,
  optionLength: 200,
  acceptedLength: 200,
  explanationLength: 2000,
  altLength: 300,
  singleOptions: { min: 2, max: 6 },
  multipleOptions: { min: 2, max: 6 },
  orderOptions: { min: 2, max: 8 },
  acceptedAnswers: { min: 1, max: 10 },
  words: { min: 2, max: 100 },
  wordLetters: { min: 4, max: 8 },
  courseSections: { min: 1, max: 20 },
  contentSections: { min: 1, max: 20 },
  contentQuestions: { min: 1, max: 120 }, // the owner raised it from 60 to 100, then to 120 on 2026-12-08, so one 312 link holds all 114 Mix questions
  maxBytes: 900_000, // a saved copy must be smaller than this many UTF-8 bytes
} as const;

export const PICTURE_FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(png|jpe?g|webp)$/;
const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const WORD_PATTERN = /^[a-z]+$/;
const ANSWER_TYPES: readonly string[] = ['single', 'multiple', 'order', 'text'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
/** Text length in Unicode characters after trimming. */
export const textLength = (s: string): number => [...s.trim()].length;
/**
 * The form used to compare answers and options: Unicode NFC, trimmed, lowercase.
 * Look-alike forms (for example e + accent and a single accented e) become the same text.
 */
export const compareKey = (s: string): string => s.normalize('NFC').trim().toLowerCase().normalize('NFC');
/** Firestore reserves names that start and end with two underscores, such as __proto__. */
const RESERVED_ID = /^__.*__$/;
export const isSafeId = (v: unknown): v is string =>
  isStr(v) && v.length > 0 && v.length <= LIMITS.idLength && ID_PATTERN.test(v) && !RESERVED_ID.test(v);
const idMessage = (what: string): string =>
  `${what}: use 1-${LIMITS.idLength} letters, numbers, hyphens or underscores, and do not start and end with two underscores (__).`;
export const utf8Bytes = (s: string): number => new TextEncoder().encode(s).length;
const noDot = (prefix: string) => prefix.replace(/\.$/, '');

function checkText(errs: FieldError[], path: string, v: unknown, max: number, what: string): void {
  if (!isStr(v)) errs.push({ path, message: `${what} must be text.` });
  else if (textLength(v) < 1) errs.push({ path, message: `${what} cannot be empty.` });
  else if (textLength(v) > max) errs.push({ path, message: `${what} can have at most ${max} characters.` });
}

function checkId(errs: FieldError[], path: string, v: unknown, what: string): void {
  if (!isSafeId(v)) {
    errs.push({ path, message: idMessage(what) });
  }
}

/** Reports keys that are not allowed. Returns true if there were none. */
function checkKeys(errs: FieldError[], prefix: string, o: Obj, allowed: readonly string[]): boolean {
  let ok = true;
  for (const key of Object.keys(o)) {
    if (!allowed.includes(key)) {
      errs.push({ path: prefix + key, message: `"${key}" cannot be saved here. Remove it.` });
      ok = false;
    }
  }
  return ok;
}

function optionLimits(type: unknown): { min: number; max: number } | undefined {
  if (type === 'single') return LIMITS.singleOptions;
  if (type === 'multiple') return LIMITS.multipleOptions;
  if (type === 'order') return LIMITS.orderOptions;
  return undefined;
}

function checkOptions(errs: FieldError[], path: string, type: unknown, options: unknown): string[] {
  const ids: string[] = [];
  if (!Array.isArray(options)) {
    errs.push({ path, message: 'Choices must be a list.' });
    return ids;
  }
  const limits = optionLimits(type);
  if (type === 'text') {
    if (options.length > 0) errs.push({ path, message: 'A typed answer has no choices. Remove them.' });
  } else if (limits && (options.length < limits.min || options.length > limits.max)) {
    errs.push({ path, message: `Use ${limits.min}-${limits.max} choices.` });
  }
  let reported = false;
  const report = (message: string) => {
    if (!reported) errs.push({ path, message });
    reported = true;
  };
  const seenText = new Set<string>();
  const seenId = new Set<string>();
  for (const o of options) {
    if (!isObj(o)) { report('Each choice needs an ID and text.'); continue; }
    if (Object.keys(o).some((k) => k !== 'id' && k !== 'text')) report('A choice can only have an ID and text.');
    if (!isSafeId(o.id)) report(idMessage('Each choice ID'));
    else {
      if (seenId.has(o.id)) report('Choice IDs must be different.');
      seenId.add(o.id);
      ids.push(o.id);
    }
    if (!isStr(o.text) || textLength(o.text) < 1) report('Choices cannot be empty.');
    else if (textLength(o.text) > LIMITS.optionLength) report(`Each choice can have at most ${LIMITS.optionLength} characters.`);
    else {
      const key = compareKey(o.text);
      if (seenText.has(key)) report('Choices must be different. Capital letters and outside spaces do not count.');
      seenText.add(key);
    }
  }
  return ids;
}

function checkCorrectIds(errs: FieldError[], path: string, type: unknown, correct: unknown, ids: string[]): void {
  if (!Array.isArray(correct) || !correct.every(isStr)) {
    errs.push({ path, message: 'Correct answers must be a list of choice IDs.' });
    return;
  }
  if (type === 'single' && correct.length !== 1) errs.push({ path, message: 'Choose exactly one correct answer.' });
  else if (type === 'multiple' && correct.length < 1) errs.push({ path, message: 'Choose at least one correct answer.' });
  else if (type === 'order' && correct.length > 0) {
    errs.push({ path, message: 'Do not mark correct answers. The saved order is the answer.' });
  } else if (type === 'text' && correct.length > 0) {
    errs.push({ path, message: 'A typed answer has no correct choices. Remove them.' });
  } else if (new Set(correct).size !== correct.length) errs.push({ path, message: 'A correct answer is listed twice.' });
  else if (correct.some((id) => !ids.includes(id))) errs.push({ path, message: 'A correct answer does not match any choice.' });
}

function checkAccepted(errs: FieldError[], path: string, type: unknown, accepted: unknown): void {
  if (!Array.isArray(accepted)) {
    errs.push({ path, message: 'Accepted answers must be a list.' });
    return;
  }
  if (type !== 'text') {
    if (accepted.length > 0) errs.push({ path, message: 'Only typed-answer questions have accepted answers. Remove them.' });
    return;
  }
  const { min, max } = LIMITS.acceptedAnswers;
  const keys = new Set<string>();
  let problem = accepted.length < min || accepted.length > max ? `Use ${min}-${max} accepted answers.` : '';
  for (const item of accepted) {
    if (!isStr(item) || textLength(item) < 1) problem ||= 'Accepted answers cannot be empty.';
    else if (textLength(item) > LIMITS.acceptedLength) {
      problem ||= `Each accepted answer can have at most ${LIMITS.acceptedLength} characters.`;
    } else {
      const key = compareKey(item);
      if (keys.has(key)) problem ||= 'Accepted answers must be different. Capital letters and outside spaces do not count.';
      keys.add(key);
    }
  }
  if (problem) errs.push({ path, message: problem });
}

function checkPicture(errs: FieldError[], path: string, pic: unknown): void {
  if (!isObj(pic)) {
    errs.push({ path, message: 'The picture needs a file name and a description.' });
    return;
  }
  checkKeys(errs, `${path}.`, pic, ['file', 'alt']);
  if (!isStr(pic.file) || !PICTURE_FILE.test(pic.file)) {
    errs.push({
      path: `${path}.file`,
      message: 'Use a simple file name: lowercase letters, numbers and single hyphens, then .png, .jpg, .jpeg or .webp.',
    });
  }
  checkText(errs, `${path}.alt`, pic.alt, LIMITS.altLength, 'The picture description');
}

function checkFixed(errs: FieldError[], prefix: string, f: unknown): void {
  const p = (name: string) => prefix + name;
  if (!isObj(f)) {
    errs.push({ path: noDot(prefix), message: "This question's data is missing." });
    return;
  }
  checkKeys(errs, prefix, f, ['answerType', 'prompt', 'explanation', 'picture', 'options', 'correctIds', 'accepted']);
  const type = f.answerType;
  if (!isStr(type) || !ANSWER_TYPES.includes(type)) {
    errs.push({ path: p('answerType'), message: 'Choose one of: choose one, choose all, type an answer, put in order.' });
  }
  checkText(errs, p('prompt'), f.prompt, LIMITS.promptLength, 'The question');
  checkText(errs, p('explanation'), f.explanation, LIMITS.explanationLength, 'The explanation');
  if (f.picture !== undefined) checkPicture(errs, p('picture'), f.picture);
  const ids = checkOptions(errs, p('options'), type, f.options);
  checkCorrectIds(errs, p('correctIds'), type, f.correctIds, ids);
  checkAccepted(errs, p('accepted'), type, f.accepted);
}

const cleanNumber = (n: number) => Number(n.toFixed(10));
const GRID_TOLERANCE = 1e-9;

/**
 * The grid value nearest to `value`, counting steps from the rule min.
 * Returns undefined if `value` is more than 1e-9 away from it, so only rounding noise passes.
 */
export function snapToGrid(value: number, rule: { min: number; step: number }): number | undefined {
  const snapped = cleanNumber(rule.min + Math.round((value - rule.min) / rule.step) * rule.step);
  return Math.abs(value - snapped) <= GRID_TOLERANCE ? snapped : undefined;
}

function checkRanges(errs: FieldError[], prefix: string, ranges: unknown, t: Template | undefined): boolean {
  const base = `${prefix}ranges`;
  if (!isObj(ranges)) {
    errs.push({ path: base, message: 'Ranges must be an object.' });
    return false;
  }
  let ok = true;
  for (const [name, r] of Object.entries(ranges)) {
    const path = `${base}.${name}`;
    const rule = t && Object.hasOwn(t.ranges, name) ? t.ranges[name] : undefined;
    if (t && !rule) {
      errs.push({ path, message: `This question type has no range called "${name}".` });
      ok = false;
    } else if (!isObj(r)) {
      errs.push({ path, message: 'A range needs a min and a max.' });
      ok = false;
    } else if (!checkKeys(errs, `${path}.`, r, ['min', 'max'])) {
      ok = false;
    } else if (
      typeof r.min !== 'number' || typeof r.max !== 'number' || !Number.isFinite(r.min) || !Number.isFinite(r.max)
    ) {
      errs.push({ path, message: 'Min and max must be numbers.' });
      ok = false;
    } else if (r.min > r.max) {
      errs.push({ path, message: 'Min cannot be more than max.' });
      ok = false;
    } else if (rule) {
      const eps = GRID_TOLERANCE;
      if (r.min < rule.min - eps || r.max > rule.max + eps) {
        errs.push({ path, message: `Use values from ${rule.min} to ${rule.max}. You can make the range smaller, not bigger.` });
        ok = false;
      } else if (snapToGrid(r.min, rule) === undefined || snapToGrid(r.max, rule) === undefined) {
        errs.push({ path, message: `Use steps of ${rule.step}, starting from ${rule.min}.` });
        ok = false;
      }
    }
  }
  return ok;
}

function checkWords(errs: FieldError[], path: string, words: unknown, t: Template | undefined): boolean {
  if (t && !t.usesWords) {
    errs.push({ path, message: 'This question type does not use a word list. Remove it.' });
    return false;
  }
  const { min, max } = LIMITS.words;
  const { min: lmin, max: lmax } = LIMITS.wordLetters;
  const fail = (message: string) => { errs.push({ path, message }); return false; };
  if (!Array.isArray(words)) return fail('Words must be a list.');
  if (words.length < min || words.length > max) return fail(`Use ${min}-${max} words.`);
  const seen = new Set<string>();
  for (const w of words) {
    const word = isStr(w) ? w.toLowerCase() : '';
    if (!WORD_PATTERN.test(word) || word.length < lmin || word.length > lmax) {
      return fail(`Each word needs ${lmin}-${lmax} letters from a to z, with no spaces.`);
    }
    if (new Set(word).size !== word.length) return fail(`"${word}" uses a letter twice. Use words with different letters.`);
    if (seen.has(word)) return fail(`"${word}" is in the list twice.`);
    seen.add(word);
  }
  return true;
}

function checkGenerated(errs: FieldError[], prefix: string, q: Obj): void {
  const p = (name: string) => prefix + name;
  let t: Template | undefined;
  if (!isStr(q.templateId)) {
    errs.push({ path: p('templateId'), message: 'Choose a question type.' });
  } else if (!ALL_TEMPLATES.some((x) => x.id === q.templateId)) {
    errs.push({ path: p('templateId'), message: 'This question type does not exist.' });
  } else if (typeof q.templateVersion !== 'number' || !Number.isInteger(q.templateVersion)) {
    errs.push({ path: p('templateVersion'), message: 'The question type version must be a whole number.' });
  } else {
    t = getTemplate(q.templateId, q.templateVersion);
    if (!t) errs.push({ path: p('templateVersion'), message: 'This version of the question type is not supported.' });
  }
  if (!isObj(q.parameters)) {
    errs.push({ path: p('parameters'), message: 'This question is missing its settings.' });
    return;
  }
  const params = q.parameters;
  let ok = checkKeys(errs, p('parameters.'), params, ['ranges', 'words']);
  if (!checkRanges(errs, p('parameters.'), params.ranges, t)) ok = false;
  if (params.words !== undefined && !checkWords(errs, p('parameters.words'), params.words, t)) ok = false;
  if (!t || !ok) return;
  // Everything is checked now, so the template can be called safely.
  const effective: Parameters = { ranges: { ...defaultParameters(t).ranges } };
  for (const [name, r] of Object.entries(params.ranges as Record<string, { min: number; max: number }>)) {
    effective.ranges[name] = { min: r.min, max: r.max };
  }
  if (params.words !== undefined) effective.words = (params.words as string[]).map((w) => w.toLowerCase());
  let enough = false;
  try {
    enough = hasTwoValueSets(t, effective);
  } catch {
    enough = false;
  }
  if (!enough) {
    errs.push({
      path: p('parameters'),
      message: 'These settings do not make enough different questions. Make the ranges wider or add more words.',
    });
  }
}

/** Checks one question. `prefix` goes in front of every path, such as "sections.0.questions.2.". */
export function validateQuestion(q: unknown, prefix = ''): FieldError[] {
  const errs: FieldError[] = [];
  try {
    if (!isObj(q)) return [{ path: noDot(prefix), message: 'The question is missing.' }];
    const p = (name: string) => prefix + name;
    if (q.kind !== 'generated' && q.kind !== 'fixed') {
      errs.push({ path: p('kind'), message: 'The question must be a changing-values question or a fixed question.' });
    }
    const own = q.kind === 'generated' ? ['templateId', 'templateVersion', 'parameters'] : q.kind === 'fixed' ? ['fixed'] : [];
    checkKeys(errs, prefix, q, ['id', 'sectionId', 'title', 'kind', ...own]);
    checkId(errs, p('id'), q.id, 'The question ID');
    checkId(errs, p('sectionId'), q.sectionId, 'The section ID');
    checkText(errs, p('title'), q.title, LIMITS.titleLength, 'The title');
    if (q.kind === 'generated') checkGenerated(errs, prefix, q);
    else if (q.kind === 'fixed') checkFixed(errs, p('fixed.'), q.fixed);
  } catch {
    errs.push({ path: noDot(prefix), message: 'The question could not be checked.' });
  }
  return errs;
}

/** Checks the sections list shared by courses and quiz copies. `each` checks one section's extra fields. */
function checkSectionList(
  errs: FieldError[], path: string, sections: unknown, size: { min: number; max: number },
  each?: (s: Obj, i: number) => void,
): void {
  if (!Array.isArray(sections)) {
    errs.push({ path, message: 'Sections must be a list.' });
    return;
  }
  if (sections.length < size.min || sections.length > size.max) {
    errs.push({ path, message: `Use ${size.min}-${size.max} sections.` });
  }
  const seen = new Set<string>();
  sections.forEach((s: unknown, i) => {
    const sp = `${path}.${i}`;
    if (!isObj(s)) {
      errs.push({ path: sp, message: 'The section is missing.' });
      return;
    }
    checkKeys(errs, `${sp}.`, s, each ? ['id', 'title', 'questions'] : ['id', 'title']);
    checkId(errs, `${sp}.id`, s.id, 'The section ID');
    if (isStr(s.id)) {
      if (seen.has(s.id)) errs.push({ path: `${sp}.id`, message: 'Section IDs must be different.' });
      seen.add(s.id);
    }
    checkText(errs, `${sp}.title`, s.title, LIMITS.sectionTitleLength, 'The section name');
    each?.(s, i);
  });
}

/** Checks a course. */
export function validateCourse(c: unknown): FieldError[] {
  const errs: FieldError[] = [];
  if (!isObj(c)) return [{ path: '', message: 'The course is missing.' }];
  checkKeys(errs, '', c, ['id', 'name', 'active', 'sections']);
  checkId(errs, 'id', c.id, 'The course ID');
  checkText(errs, 'name', c.name, LIMITS.courseNameLength, 'The course name');
  if (typeof c.active !== 'boolean') errs.push({ path: 'active', message: 'Active must be yes or no.' });
  checkSectionList(errs, 'sections', c.sections, LIMITS.courseSections);
  return errs;
}

/** Checks a whole saved quiz copy, including its size. */
export function validateContent(c: unknown): FieldError[] {
  const errs: FieldError[] = [];
  try {
    if (!isObj(c)) return [{ path: '', message: 'The quiz copy is missing.' }];
    checkKeys(errs, '', c, ['version', 'courseId', 'courseName', 'sections']);
    if (c.version !== 1) errs.push({ path: 'version', message: 'This quiz copy version is not supported.' });
    checkId(errs, 'courseId', c.courseId, 'The course ID');
    checkText(errs, 'courseName', c.courseName, LIMITS.courseNameLength, 'The course name');
    const questionIds = new Set<string>();
    let total = 0;
    checkSectionList(errs, 'sections', c.sections, LIMITS.contentSections, (s, i) => {
      const qp = `sections.${i}.questions`;
      if (!Array.isArray(s.questions) || s.questions.length === 0) {
        errs.push({ path: qp, message: 'A section must have at least one question. Remove empty sections.' });
        return;
      }
      s.questions.forEach((q: unknown, j) => {
        total++;
        const prefix = `${qp}.${j}.`;
        errs.push(...validateQuestion(q, prefix));
        if (!isObj(q)) return;
        if (isStr(q.sectionId) && q.sectionId !== s.id) {
          errs.push({ path: `${prefix}sectionId`, message: 'The question is in the wrong section.' });
        }
        if (isStr(q.id)) {
          if (questionIds.has(q.id)) errs.push({ path: `${prefix}id`, message: 'Question IDs must be different.' });
          questionIds.add(q.id);
        }
      });
    });
    const { min, max } = LIMITS.contentQuestions;
    if (Array.isArray(c.sections) && (total < min || total > max)) {
      errs.push({ path: 'sections', message: `A quiz needs ${min}-${max} questions. This one has ${total}.` });
    }
    if (errs.length === 0 && utf8Bytes(JSON.stringify(c)) >= LIMITS.maxBytes) {
      errs.push({ path: 'sections', message: 'The quiz is too big to save. Choose fewer or shorter questions.' });
    }
  } catch {
    errs.push({ path: '', message: 'The quiz copy could not be checked.' });
  }
  return errs;
}


/** A deep copy with trimmed text and lowercase words. Call it only on valid questions. */
export function normalizeQuestion(q: QuestionDef): QuestionDef {
  const head = { id: q.id, sectionId: q.sectionId, title: q.title.trim() };
  if (q.kind === 'generated') {
    const ranges: Parameters['ranges'] = {};
    const rules = getTemplate(q.templateId, q.templateVersion)?.ranges ?? {};
    for (const [name, r] of Object.entries(q.parameters.ranges)) {
      const rule = rules[name];
      const snap = (n: number) => (rule && snapToGrid(n, rule)) ?? cleanNumber(n);
      ranges[name] = { min: snap(r.min), max: snap(r.max) };
    }
    const parameters: Parameters = { ranges };
    if (q.parameters.words) parameters.words = q.parameters.words.map((w) => w.toLowerCase());
    return { kind: 'generated', ...head, templateId: q.templateId, templateVersion: q.templateVersion, parameters };
  }
  const f = q.fixed;
  const fixed: FixedContent = {
    answerType: f.answerType,
    prompt: f.prompt.trim(),
    explanation: f.explanation.trim(),
    options: f.options.map((o) => ({ id: o.id, text: o.text.trim() })),
    correctIds: [...f.correctIds],
    accepted: f.accepted.map((a) => a.trim()),
  };
  if (f.picture) fixed.picture = { file: f.picture.file, alt: f.picture.alt.trim() };
  return { kind: 'fixed', ...head, fixed };
}
