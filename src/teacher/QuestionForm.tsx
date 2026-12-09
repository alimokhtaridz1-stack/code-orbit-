import { createContext } from 'preact';
import { useContext, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { newQuestionId, saveQuestion } from '../data/teacher';
import type { QuestionDef } from '../quiz/content';
import type { Course } from '../quiz/courses';
import { defaultParameters, findTemplate, templatesForCourse } from '../quiz/templates/registry';
import type { AnswerType, Parameters, Template, TemplateId } from '../quiz/types';
import { compareKey, LIMITS, PICTURE_FILE, textLength, validateQuestion, type FieldError } from '../quiz/validate';
import { Icon } from '../ui/icons';
import { QuestionPicture } from '../ui/QuestionPicture';
import { useErrorCheck } from './access';
import { LiveMessages, type Note } from './LiveMessages';
import { Preview } from './Preview';

export type Row = { id: string; text: string };
export type OptionRow = Row & { correct: boolean };

/** Everything typed in the question form, as typed. */
export type FormState = {
  id: string; // made when the form opens, so saving twice changes the same question
  courseId: string;
  sectionId: string;
  title: string;
  kind: 'fixed' | 'generated';
  answerType: AnswerType;
  prompt: string;
  explanation: string;
  options: OptionRow[]; // order items are kept in the correct order
  accepted: Row[];
  usePicture: boolean;
  pictureFile: string;
  pictureAlt: string;
  picturePermission: boolean;
  templateId: TemplateId | '';
  ranges: Record<string, { min: string; max: string }>;
  useWords: boolean;
  words: string;
};

/**
 * One open question form. It is kept by App, outside the access check, so a teacher whose access ends
 * while editing still sees everything they typed.
 */
export type EditorSession = {
  form: FormState;
  courses: Course[];
  mode: 'new' | 'edit' | 'duplicate';
  errors: FieldError[];
  note: Note | null;
  dirty: boolean; // changed since it was last saved
  shownPicture: string; // the picture file that passed Check picture
};
export type EditorSlot = 'add' | 'questions';
export type Editors = Record<EditorSlot, EditorSession | null>;
export type EditorStore = { editors: Editors; update: (slot: EditorSlot, fn: (s: EditorSession | null) => EditorSession | null) => void };
export const EditorContext = createContext<EditorStore>({ editors: { add: null, questions: null }, update: () => undefined });
export const useEditors = (): EditorStore => useContext(EditorContext);

export const ANSWER_TYPES: { id: AnswerType; label: string }[] = [
  { id: 'single', label: 'Choose one' },
  { id: 'multiple', label: 'Choose all' },
  { id: 'text', label: 'Type an answer' },
  { id: 'order', label: 'Put in order' },
];
export const SAVED = 'The question was saved.';
export const MAX_PICTURE_BYTES = 2 * 1024 * 1024;

/** The types a teacher can choose for a course (Mix for 312, Blox for the others), plus the one already chosen. */
const typeChoices = (courseId: string, chosen: Template | undefined): readonly Template[] => {
  const list = templatesForCourse(courseId);
  return chosen && !list.includes(chosen) ? [chosen, ...list] : list;
};

const firstSection = (courses: Course[], courseId: string): string =>
  courses.find((c) => c.id === courseId)?.sections[0]?.id ?? '';
const blankRows = (prefix: string, n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i + 1}`, text: '' }));
const rangeText = (ranges: Parameters['ranges']) =>
  Object.fromEntries(Object.entries(ranges).map(([k, r]) => [k, { min: String(r.min), max: String(r.max) }]));
const cut = (s: string, max: number): string => [...s].slice(0, max).join('');

function blankForm(courses: Course[]): FormState {
  const course = courses.find((c) => c.active);
  return {
    id: newQuestionId(), courseId: course?.id ?? '', sectionId: course?.sections[0]?.id ?? '', title: '',
    kind: 'fixed', answerType: 'single', prompt: '', explanation: '',
    options: blankRows('o', 2).map((r) => ({ ...r, correct: false })), accepted: blankRows('a', 1),
    usePicture: false, pictureFile: '', pictureAlt: '', picturePermission: false,
    templateId: '', ranges: {}, useWords: false, words: '',
  };
}

function session(form: FormState, courses: Course[], mode: EditorSession['mode']): EditorSession {
  return { form, courses, mode, errors: [], note: null, dirty: mode === 'duplicate', shownPicture: '' };
}

export const newSession = (courses: Course[]): EditorSession => session(blankForm(courses), courses, 'new');

/**
 * A form for a saved question (`edit`) or for a copy of any question (`duplicate`, with a new ID).
 * A copy of a built-in question goes to course 221 or 212 when they are shown, otherwise to the first shown course.
 */
/** `confirmed`: the picture permission was ticked by this teacher (false for a copy of another teacher's question). */
export function questionSession(q: QuestionDef, courseId: string | undefined, courses: Course[], mode: 'edit' | 'duplicate', confirmed = true): EditorSession {
  const form = blankForm(courses);
  if (mode === 'edit') form.id = q.id;
  let course = courseId ?? '';
  if (!courseId) {
    const shown = courses.filter((c) => c.active);
    course = (shown.find((c) => c.id === '221') ?? shown.find((c) => c.id === '212') ?? shown[0])?.id ?? '';
  }
  form.courseId = course;
  const sections = courses.find((c) => c.id === course)?.sections ?? [];
  form.sectionId = sections.some((s) => s.id === q.sectionId) ? q.sectionId : firstSection(courses, course);
  form.title = mode === 'duplicate' ? cut(`Copy of ${q.title}`, LIMITS.titleLength) : q.title;
  if (q.kind === 'generated') {
    const t = findTemplate(q.templateId);
    form.kind = 'generated';
    form.templateId = q.templateId;
    form.ranges = rangeText({ ...(t ? defaultParameters(t).ranges : {}), ...q.parameters.ranges });
    form.useWords = !!q.parameters.words;
    form.words = q.parameters.words?.join(' ') ?? '';
  } else {
    const f = q.fixed;
    form.kind = 'fixed';
    form.answerType = f.answerType;
    form.prompt = f.prompt;
    form.explanation = f.explanation;
    if (f.answerType !== 'text') form.options = f.options.map((o) => ({ ...o, correct: f.correctIds.includes(o.id) }));
    if (f.accepted.length > 0) form.accepted = f.accepted.map((text, i) => ({ id: `a${i + 1}`, text }));
    if (f.picture) {
      form.usePicture = true;
      form.pictureFile = f.picture.file;
      form.pictureAlt = f.picture.alt;
      form.picturePermission = confirmed; // confirmed when this teacher first saved it
    }
  }
  return session(form, courses, mode);
}

/**
 * A number as a teacher types it: an optional minus, digits, and an optional decimal part after "." or ",".
 * A comma before exactly three digits (1,000) could be a thousands mark, so it is refused.
 */
export const parseNumber = (s: string): number | undefined => {
  const t = s.trim();
  if (!/^-?\d+(?:[.,]\d+)?$/.test(t) || /,\d{3}$/.test(t)) return undefined;
  return Number(t.replace(',', '.'));
};
export const splitWords = (s: string): string[] => s.split(/[\s,;]+/).filter(Boolean);

/** Checks the form and makes the question. Errors use the paths of validateQuestion, plus a few of the form's own. */
export function checkForm(f: FormState, courses: Course[]): { def: QuestionDef | null; errors: FieldError[] } {
  const errors: FieldError[] = [];
  const course = courses.find((c) => c.id === f.courseId);
  if (!course) errors.push({ path: 'courseId', message: 'Choose a course.' });
  else if (!course.sections.some((s) => s.id === f.sectionId)) errors.push({ path: 'sectionId', message: 'Choose a section of this course.' });
  const head = { id: f.id, sectionId: f.sectionId, title: f.title };
  let def: QuestionDef;
  if (f.kind === 'generated') {
    const t = findTemplate(f.templateId);
    if (!t) {
      errors.push(...validateQuestion({ ...head, kind: 'fixed', fixed: undefined }).filter((e) => e.path === 'title'));
      errors.push({ path: 'templateId', message: 'Choose a question type.' });
      return { def: null, errors };
    }
    const ranges: Parameters['ranges'] = {};
    let numbersOk = true;
    for (const name of Object.keys(t.ranges)) {
      const r = f.ranges[name] ?? { min: '', max: '' };
      const min = parseNumber(r.min);
      const max = parseNumber(r.max);
      // One message for the range, shown once and linked to each field that is not a number.
      const message = min === undefined && max === undefined ? 'Min and max must be numbers, such as 20 or 2.5.'
        : min === undefined ? 'Min must be a number, such as 20 or 2.5.'
        : max === undefined ? 'Max must be a number, such as 20 or 2.5.' : '';
      if (message) {
        errors.push({ path: `parameters.ranges.${name}.number`, message });
        numbersOk = false;
      } else ranges[name] = { min: min!, max: max! };
    }
    const parameters: Parameters = { ranges };
    if (t.usesWords && f.useWords) parameters.words = splitWords(f.words);
    def = { ...head, kind: 'generated', templateId: t.id, templateVersion: t.version, parameters };
    errors.push(...validateQuestion(def).filter((e) => numbersOk || e.path !== 'parameters'));
  } else {
    const type = f.answerType;
    const options = type === 'text' ? [] : f.options.map((o) => ({ id: o.id, text: o.text }));
    const correctIds = type === 'single' || type === 'multiple' ? f.options.filter((o) => o.correct).map((o) => o.id) : [];
    const accepted = type === 'text' ? f.accepted.map((a) => a.text) : [];
    def = {
      ...head, kind: 'fixed',
      fixed: {
        answerType: type, prompt: f.prompt, explanation: f.explanation, options, correctIds, accepted,
        ...(f.usePicture ? { picture: { file: f.pictureFile.trim(), alt: f.pictureAlt } } : {}),
      },
    };
    const word = type === 'order' ? 'Items' : 'Choices';
    const itemErrors = [
      ...eachRow('fixed.options', options.map((o) => o.text), LIMITS.optionLength, {
        empty: `${word} cannot be empty.`,
        long: `Each ${type === 'order' ? 'item' : 'choice'} can have at most ${LIMITS.optionLength} characters.`,
        same: `${word} must be different. Capital letters and outside spaces do not count.`,
      }),
      ...eachRow('fixed.accepted', accepted, LIMITS.acceptedLength, {
        empty: 'Accepted answers cannot be empty.',
        long: `Each accepted answer can have at most ${LIMITS.acceptedLength} characters.`,
        same: 'Accepted answers must be different. Capital letters and outside spaces do not count.',
      }),
    ];
    // The list-wide message says the same as the messages beside each item, so only its count message is kept.
    const covered = (e: FieldError) =>
      (e.path === 'fixed.options' || e.path === 'fixed.accepted')
      && itemErrors.some((x) => x.path.startsWith(`${e.path}.`)) && !e.message.startsWith('Use ');
    errors.push(...validateQuestion(def).filter((e) => !covered(e)), ...itemErrors);
    if (f.usePicture && !f.picturePermission) {
      errors.push({ path: 'fixed.picture.permission', message: 'Tick this box to confirm that you may use this picture and that it shows no student information.' });
    }
  }
  return { def: errors.length === 0 ? def : null, errors };
}

function eachRow(path: string, texts: string[], max: number, m: { empty: string; long: string; same: string }): FieldError[] {
  const out: FieldError[] = [];
  const seen = new Set<string>();
  texts.forEach((text, i) => {
    if (textLength(text) < 1) out.push({ path: `${path}.${i}`, message: m.empty });
    else if (textLength(text) > max) out.push({ path: `${path}.${i}`, message: m.long });
    else {
      const key = compareKey(text);
      if (seen.has(key)) out.push({ path: `${path}.${i}`, message: m.same });
      seen.add(key);
    }
  });
  return out;
}

type PictureKind = 'png' | 'jpeg' | 'webp';
/** The picture type from the first bytes of the file, or undefined if it is not PNG, JPEG or WebP. */
export function pictureKind(b: Uint8Array): PictureKind | undefined {
  const starts = (bytes: number[], at = 0) => bytes.every((x, i) => b[at + i] === x);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (starts([0xff, 0xd8, 0xff])) return 'jpeg';
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
  return undefined;
}

/**
 * Checks a picture in the site's images folder with a same-site request: it must exist, be a PNG, JPEG or WebP
 * that matches its name (by its first bytes), and be 2 MB or less. Returns a message, or null if it is fine.
 * Call it only with a name that matches PICTURE_FILE.
 */
export async function checkPictureFile(file: string): Promise<string | null> {
  const notFound = `"${file}" could not be found. Check the name, or ask the site owner to add it.`;
  const wrongType = 'The file name does not match the picture type. Use a PNG, JPEG or WebP picture with a matching name.';
  const tooBig = 'This picture is larger than 2 MB. Use a smaller file.';
  let res: Response;
  try {
    // A relative address, so it also works when the site is in a subfolder. The name cannot leave the folder.
    res = await fetch(`images/${file}`, { cache: 'no-store', credentials: 'same-origin', redirect: 'error' });
  } catch {
    return 'The picture could not be checked. Check your internet and try again.';
  }
  if (!res.ok) return notFound;
  const type = (res.headers.get('content-type') ?? '').toLowerCase();
  if (type.startsWith('text/html')) return notFound; // a site that answers every address with a page
  if (Number(res.headers.get('content-length')) > MAX_PICTURE_BYTES) return tooBig;
  let blob: Blob;
  try {
    blob = await res.blob();
  } catch {
    return 'The picture could not be checked. Check your internet and try again.';
  }
  if (blob.size > MAX_PICTURE_BYTES) return tooBig;
  const kind = pictureKind(new Uint8Array(await blob.slice(0, 12).arrayBuffer()));
  const ext = file.slice(file.lastIndexOf('.') + 1);
  const expected: PictureKind = ext === 'png' ? 'png' : ext === 'webp' ? 'webp' : 'jpeg';
  if (kind !== expected) return wrongType;
  if (type && type !== `image/${expected}` && !type.startsWith(`image/${expected};`)) return wrongType;
  return null;
}

type FormProps = {
  session: EditorSession;
  update: (fn: (s: EditorSession) => EditorSession) => void;
  /** Access ended: the text stays readable and selectable, but nothing can change. */
  locked?: boolean;
  teacherId?: string;
  /** The teacher's Google name, saved with the question for other teachers to see. */
  teacherName?: string;
  onSaved?: () => void;
  onNew?: () => void;
  onClose?: () => void;
};

/** Adds, edits or duplicates one question. Errors show beside their fields, and focus moves to the first one. */
export function QuestionForm({ session: s, update, locked = false, teacherId, teacherName = '', onSaved, onNew, onClose }: FormProps) {
  const u = useId();
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<QuestionDef | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<{ key: 'options' | 'accepted'; index: number; row: OptionRow } | null>(null);
  const [moveNote, setMoveNote] = useState('');
  const [previewKey, setPreviewKey] = useState(0);
  /** Where focus goes once the new errors or message are on screen. */
  const pendingFocus = useRef<'error' | 'note' | null>(null);
  const [moved, setMoved] = useState<{ index: number; dir: 'up' | 'down' } | null>(null);
  const [focusAfter, setFocusAfter] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const checkError = useErrorCheck();
  const f = s.form;
  const readOnly = locked || busy;
  const template = findTemplate(f.templateId);

  // Errors and messages are kept by App, so they can reach the page in a later render than this form's own state.
  // Focus moves after they are shown and the form is no longer busy (busy turns off checkboxes, which cannot take focus).
  // A layout effect, so focus has moved before the page paints and the teacher (or a test) types elsewhere.
  useLayoutEffect(() => {
    if (busy || !pendingFocus.current) return;
    if (pendingFocus.current === 'error') formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    else noteRef.current?.focus();
    pendingFocus.current = null;
  }, [s.errors, s.note, busy]);
  useLayoutEffect(() => {
    if (!focusAfter) return;
    document.getElementById(focusAfter)?.focus();
    setFocusAfter('');
  }, [focusAfter]);
  useLayoutEffect(() => {
    if (!moved) return;
    const same = document.getElementById(`${u}-${moved.dir}-${moved.index}`) as HTMLButtonElement | null;
    const other = document.getElementById(`${u}-${moved.dir === 'up' ? 'down' : 'up'}-${moved.index}`) as HTMLButtonElement | null;
    (same && !same.disabled ? same : other)?.focus();
    setMoved(null);
  }, [moved]);

  /** Every change clears the saved message and the preview, which no longer match. */
  const set = (change: Partial<FormState> | ((f: FormState) => Partial<FormState>)) => {
    if (locked) return;
    setPreview(null);
    setPreviewError(null);
    update((old) => {
      const next = { ...old.form, ...(typeof change === 'function' ? change(old.form) : change) };
      return { ...old, form: next, dirty: true, note: null, shownPicture: next.pictureFile === old.form.pictureFile ? old.shownPicture : '' };
    });
  };

  // Field IDs and errors. A list-wide error is shown after its list and marks the list's first control.
  const errorsAt = (path: string) => s.errors.filter((e) => e.path === path);
  const errorId = (path: string) => `${u}-err-${path.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const errorText = (path: string) => {
    const list = errorsAt(path);
    return list.length === 0 ? null : <p id={errorId(path)} class="field-error small">{list.map((e) => e.message).join(' ')}</p>;
  };
  /** aria-invalid and aria-describedby for a control that shows the errors of these paths. */
  const a11y = (paths: string[], hint?: string) => {
    const bad = paths.filter((p) => errorsAt(p).length > 0);
    const ids = [hint, ...bad.map(errorId)].filter(Boolean).join(' ');
    return { 'aria-invalid': bad.length > 0 ? ('true' as const) : undefined, 'aria-describedby': ids || undefined };
  };
  const handled = new Set([
    'courseId', 'sectionId', 'title', 'templateId', 'parameters', 'parameters.words',
    'fixed.answerType', 'fixed.prompt', 'fixed.explanation', 'fixed.options', 'fixed.correctIds', 'fixed.accepted',
    'fixed.picture', 'fixed.picture.file', 'fixed.picture.alt', 'fixed.picture.permission',
  ]);
  const otherErrors = s.errors.filter((e) => !handled.has(e.path) && !/^fixed\.(options|accepted)\.\d+$/.test(e.path) && !e.path.startsWith('parameters.ranges.'));

  const fullCheck = async (): Promise<QuestionDef | null> => {
    const { def, errors } = checkForm(f, s.courses);
    if (f.kind === 'fixed' && f.usePicture && !errors.some((e) => e.path === 'fixed.picture.file')) {
      const message = await checkPictureFile(f.pictureFile.trim());
      if (message) errors.push({ path: 'fixed.picture.file', message });
    }
    pendingFocus.current = errors.length > 0 ? 'error' : null;
    update((old) => ({ ...old, errors, note: null }));
    if (errors.length > 0) return null;
    return def;
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy || locked) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const save = (e: Event) => {
    e.preventDefault();
    void run(async () => {
      setPreview(null);
      const def = await fullCheck();
      if (!def || !teacherId) return;
      try {
        await saveQuestion({ id: f.id, teacherId, teacherName, courseId: f.courseId, question: def });
        pendingFocus.current = 'note';
        update((old) => ({ ...old, mode: 'edit', dirty: false, note: { text: SAVED, error: false } }));
        onSaved?.();
      } catch (err) {
        const message = checkError(err).message;
        pendingFocus.current = 'note';
        update((old) => ({ ...old, note: { text: message, error: true } }));
      }
    });
  };
  const showPreview = () => void run(async () => {
    const def = await fullCheck();
    setPreview(def);
    setPreviewKey((k) => k + 1);
    // A draft that does not build yet says so in the preview area instead of showing nothing.
    setPreviewError(def ? null : 'This draft cannot be previewed yet. Fix the messages above, then preview again.');
  });
  const checkPicture = () => void run(async () => {
    const file = f.pictureFile.trim();
    let message: string | null = null;
    if (!PICTURE_FILE.test(file)) message = validateQuestion({ id: 'x', sectionId: 'x', title: 'x', kind: 'fixed', fixed: { picture: { file, alt: 'x' } } })
      .find((e) => e.path === 'fixed.picture.file')?.message ?? 'The file name is not valid.';
    else message = await checkPictureFile(file);
    pendingFocus.current = message ? 'error' : null;
    update((old) => ({
      ...old,
      errors: [...old.errors.filter((x) => x.path !== 'fixed.picture.file'), ...(message ? [{ path: 'fixed.picture.file', message }] : [])],
      shownPicture: message ? '' : file,
    }));
  });

  const course = s.courses.find((c) => c.id === f.courseId);
  const courseChoices = s.courses.filter((c) => c.active || c.id === f.courseId);
  const isOrder = f.answerType === 'order';
  const what = isOrder ? 'item' : 'choice';
  const What = isOrder ? 'Item' : 'Choice';
  const limits = isOrder ? LIMITS.orderOptions : f.answerType === 'multiple' ? LIMITS.multipleOptions : LIMITS.singleOptions;
  const optionsError = errorsAt('fixed.options').length > 0;
  const correctError = errorsAt('fixed.correctIds').length > 0;

  const setOption = (i: number, change: Partial<OptionRow>) => set((old) => ({
    options: old.options.map((o, j) => {
      if (j === i) return { ...o, ...change };
      // Choose one: ticking one choice unticks the others.
      return change.correct && old.answerType === 'single' ? { ...o, correct: false } : o;
    }),
  }));
  const addRow = (key: 'options' | 'accepted', prefix: string) => set((old) => {
    const used = new Set(old[key].map((r) => r.id));
    let n = old[key].length + 1;
    while (used.has(`${prefix}${n}`)) n++;
    return { [key]: [...old[key], { id: `${prefix}${n}`, text: '', correct: false }] };
  });
  const removeRow = (key: 'options' | 'accepted', i: number) => {
    const rows = key === 'options' ? f.options : f.accepted;
    const field = key === 'options' ? 'option' : 'accepted';
    const row = rows[i]!;
    // One step of Undo: the removed row, with its text, can come back where it was.
    setRemoved({ key, index: i, row: key === 'options' ? { ...(row as OptionRow) } : { ...row, correct: false } });
    // The keyboard goes to the row that takes its place, or the one before, or the Add button.
    setFocusAfter(i < rows.length - 1 ? `${u}-${field}-${i}` : i > 0 ? `${u}-${field}-${i - 1}` : `${u}-add-${key}`);
    set((old) => ({ [key]: old[key].filter((_, j) => j !== i) }));
  };
  const undoRemove = () => {
    if (!removed) return;
    const { key, index, row } = removed;
    setRemoved(null);
    set((old) => {
      const next = [...old[key]];
      next.splice(Math.min(index, next.length), 0, key === 'options' ? row : { id: row.id, text: row.text });
      // Choose one keeps exactly one correct choice: a restored correct row unticks the others.
      const fixed = key === 'options' && old.answerType === 'single' && row.correct
        ? (next as OptionRow[]).map((o) => ({ ...o, correct: o.id === row.id }))
        : next;
      return { [key]: fixed };
    });
    setFocusAfter(`${u}-${key === 'options' ? 'option' : 'accepted'}-${index}`);
  };
  const move = (i: number, by: -1 | 1) => {
    set((old) => {
      const next = [...old.options];
      const [item] = next.splice(i, 1);
      next.splice(i + by, 0, item!);
      return { options: next };
    });
    setMoved({ index: i + by, dir: by < 0 ? 'up' : 'down' });
    setMoveNote(`Item ${i + by + 1} of ${f.options.length}`);
  };
  const chooseTemplate = (id: string) => set((old) => {
    const t = findTemplate(id);
    const oldTitle = findTemplate(old.templateId)?.title;
    return {
      templateId: (t?.id ?? '') as FormState['templateId'],
      ranges: t ? rangeText(defaultParameters(t).ranges) : {},
      useWords: false, words: '',
      title: t && (old.title.trim() === '' || old.title === oldTitle) ? t.title : old.title,
    };
  });

  const heading = s.mode === 'new' ? 'New question' : s.mode === 'edit' ? 'Edit question' : 'Copy of a question';
  const text = (props: { id: string; value: string; onInput: (v: string) => void; area?: boolean; describedBy?: ReturnType<typeof a11y>; max: number; class?: string }) => {
    const shared = {
      id: props.id, dir: 'auto' as const, value: props.value, readOnly, autocomplete: 'off', class: props.class,
      maxLength: props.max * 2, ...props.describedBy,
      onInput: (e: Event) => props.onInput((e.currentTarget as HTMLInputElement).value),
    };
    return props.area ? <textarea rows={3} {...shared} /> : <input type="text" {...shared} />;
  };

  return (
    <form ref={formRef} class="panel stack question-form" aria-label={heading} onSubmit={save} noValidate>
      <h3>{heading}</h3>
      {locked && <p class="message">Saving is turned off. You can still select and copy your text.</p>}
      <div class="form-grid">
        <div class="stack tight">
          <label for={`${u}-courseId`}>Course</label>
          <select id={`${u}-courseId`} value={f.courseId} disabled={readOnly} {...a11y(['courseId'])}
            onChange={(e) => {
              const id = e.currentTarget.value;
              set((old) => ({ courseId: id, sectionId: s.courses.find((c) => c.id === id)?.sections.some((x) => x.id === old.sectionId) ? old.sectionId : firstSection(s.courses, id) }));
            }}>
            {!course && <option value="">Choose a course</option>}
            {courseChoices.map((c) => <option key={c.id} value={c.id} dir="auto">{c.name}</option>)}
          </select>
          {errorText('courseId')}
        </div>
        <div class="stack tight">
          <label for={`${u}-sectionId`}>Section</label>
          <select id={`${u}-sectionId`} value={f.sectionId} disabled={readOnly} {...a11y(['sectionId'])}
            onChange={(e) => set({ sectionId: e.currentTarget.value })}>
            {!course?.sections.some((x) => x.id === f.sectionId) && <option value="">Choose a section</option>}
            {(course?.sections ?? []).map((x) => <option key={x.id} value={x.id} dir="auto">{x.title}</option>)}
          </select>
          {errorText('sectionId')}
        </div>
      </div>
      <div class="stack tight">
        <label for={`${u}-title`}>Title</label>
        {text({ id: `${u}-title`, value: f.title, onInput: (v) => set({ title: v }), max: LIMITS.titleLength, describedBy: a11y(['title'], `${u}-title-hint`) })}
        <p id={`${u}-title-hint`} class="small soft">Shown to teachers only. 1-{LIMITS.titleLength} characters.</p>
        {errorText('title')}
      </div>
      <fieldset class="stack tight">
        <legend>Kind of question</legend>
        <div class="row">
          <label class="row check"><input type="radio" name={`${u}-kind`} checked={f.kind === 'fixed'} disabled={readOnly} onChange={() => set({ kind: 'fixed' })} /> Fixed question</label>
          <label class="row check"><input type="radio" name={`${u}-kind`} checked={f.kind === 'generated'} disabled={readOnly} onChange={() => set({ kind: 'generated' })} /> Changing values</label>
        </div>
        <p class="small soft">
          {f.kind === 'fixed' ? 'You write the question, the answers and the explanation.' : 'Choose a type and its ranges. Each student gets new values.'}
        </p>
      </fieldset>

      {f.kind === 'fixed' ? (
        <>
          <fieldset class="stack tight">
            <legend>Answer type</legend>
            <div class="row">
              {ANSWER_TYPES.map((t) => (
                <label key={t.id} class="row check">
                  <input type="radio" name={`${u}-type`} checked={f.answerType === t.id} disabled={readOnly} onChange={() => set({ answerType: t.id })} /> {t.label}
                </label>
              ))}
            </div>
            {errorText('fixed.answerType')}
          </fieldset>
          <div class="stack tight">
            <label for={`${u}-prompt`}>Question</label>
            {text({ id: `${u}-prompt`, value: f.prompt, area: true, onInput: (v) => set({ prompt: v }), max: LIMITS.promptLength, describedBy: a11y(['fixed.prompt'], `${u}-prompt-count`) })}
            <p id={`${u}-prompt-count`} class="small soft counter">{textLength(f.prompt)} / {LIMITS.promptLength} characters</p>
            {errorText('fixed.prompt')}
          </div>

          {f.answerType === 'text' ? (
            <fieldset class="stack tight">
              <legend>Accepted answers</legend>
              <p id={`${u}-accepted-hint`} class="small soft">
                {LIMITS.acceptedAnswers.min}-{LIMITS.acceptedAnswers.max} answers. Capital letters, spaces at the start or end, and different forms of the same letter do not count.
              </p>
              <ol class="option-list">
                {f.accepted.map((r, i) => (
                  <li key={r.id} class="stack tight">
                    <label for={`${u}-accepted-${i}`}>Accepted answer {i + 1}</label>
                    <div class="row option-row">
                      {text({
                        id: `${u}-accepted-${i}`, value: r.text, class: 'grow', max: LIMITS.acceptedLength,
                        onInput: (v) => set((old) => ({ accepted: old.accepted.map((x, j) => (j === i ? { ...x, text: v } : x)) })),
                        describedBy: a11y([`fixed.accepted.${i}`, ...(i === 0 ? ['fixed.accepted'] : [])], i === 0 ? `${u}-accepted-hint` : undefined),
                      })}
                      {!locked && f.accepted.length > LIMITS.acceptedAnswers.min && (
                        <button type="button" class="btn alt icon-btn" aria-label={`Remove accepted answer ${i + 1}`} disabled={busy} onClick={() => removeRow('accepted', i)}>
                          <Icon name="cross" />
                        </button>
                      )}
                    </div>
                    <p class="small soft counter">{textLength(r.text)} / {LIMITS.acceptedLength} characters</p>
                    {errorText(`fixed.accepted.${i}`)}
                  </li>
                ))}
              </ol>
              {errorText('fixed.accepted')}
              {!locked && removed?.key === 'accepted' && (
                <div class="row">
                  <span class="small soft" role="status">Accepted answer removed.</span>
                  <button type="button" class="btn alt small-btn" disabled={busy} onClick={undoRemove}>Undo</button>
                </div>
              )}
              {!locked && (
                <div class="row">
                  <button type="button" id={`${u}-add-accepted`} class="btn alt small-btn" disabled={busy || f.accepted.length >= LIMITS.acceptedAnswers.max} onClick={() => addRow('accepted', 'a')}>
                    Add accepted answer
                  </button>
                </div>
              )}
            </fieldset>
          ) : (
            <fieldset class="stack tight">
              <legend>{isOrder ? 'Items, in the correct order' : 'Choices'}</legend>
              <p id={`${u}-options-hint`} class="small soft">
                {limits.min}-{limits.max} different {what}s.{' '}
                {f.answerType === 'single' ? 'Mark exactly one as correct.' : f.answerType === 'multiple' ? 'Mark every correct choice.' : 'Put them in the right order.'}
              </p>
              <ol class="option-list">
                {f.options.map((o, i) => (
                  <li key={o.id} class={`stack tight option-item${o.correct && f.answerType !== 'order' ? ' correct-row' : ''}`}>
                    <label for={`${u}-option-${i}`}>{What} {i + 1}</label>
                    {o.correct && f.answerType !== 'order' && <span class="chip good">Correct</span>}
                    <div class="row option-row">
                      {text({
                        id: `${u}-option-${i}`, value: o.text, class: 'grow', max: LIMITS.optionLength,
                        onInput: (v) => setOption(i, { text: v }),
                        describedBy: a11y([`fixed.options.${i}`, ...(i === 0 && optionsError ? ['fixed.options'] : [])], i === 0 ? `${u}-options-hint` : undefined),
                      })}
                      {(f.answerType === 'single' || f.answerType === 'multiple') && (
                        <label class="row check">
                          <input
                            type={f.answerType === 'single' ? 'radio' : 'checkbox'} name={`${u}-correct`} checked={o.correct} disabled={readOnly}
                            aria-label={`${What} ${i + 1} is correct`} {...a11y(i === 0 && correctError ? ['fixed.correctIds'] : [])}
                            onChange={(e) => setOption(i, { correct: e.currentTarget.checked })}
                          />
                          Correct
                        </label>
                      )}
                      {isOrder && !locked && (
                        <>
                          <button type="button" id={`${u}-up-${i}`} class="btn alt icon-btn" aria-label={`Move item ${i + 1} up`} disabled={busy || i === 0} onClick={() => move(i, -1)}>
                            <Icon name="up" />
                          </button>
                          <button type="button" id={`${u}-down-${i}`} class="btn alt icon-btn" aria-label={`Move item ${i + 1} down`} disabled={busy || i === f.options.length - 1} onClick={() => move(i, 1)}>
                            <Icon name="down" />
                          </button>
                        </>
                      )}
                      {!locked && f.options.length > limits.min && (
                        <button type="button" class="btn alt icon-btn" aria-label={`Remove ${what} ${i + 1}`} disabled={busy} onClick={() => removeRow('options', i)}>
                          <Icon name="cross" />
                        </button>
                      )}
                    </div>
                    <p class="small soft counter">{textLength(o.text)} / {LIMITS.optionLength} characters</p>
                    {errorText(`fixed.options.${i}`)}
                  </li>
                ))}
              </ol>
              {isOrder && <p class="visually-hidden" aria-live="polite">{moveNote}</p>}
              {errorText('fixed.options')}
              {errorText('fixed.correctIds')}
              {!locked && removed?.key === 'options' && (
                <div class="row">
                  <span class="small soft" role="status">{What} removed.</span>
                  <button type="button" class="btn alt small-btn" disabled={busy} onClick={undoRemove}>Undo</button>
                </div>
              )}
              {!locked && (
                <div class="row">
                  <button type="button" id={`${u}-add-options`} class="btn alt small-btn" disabled={busy || f.options.length >= limits.max} onClick={() => addRow('options', 'o')}>
                    Add {what}
                  </button>
                </div>
              )}
            </fieldset>
          )}

          <div class="stack tight">
            <label for={`${u}-explanation`}>Explanation</label>
            {text({ id: `${u}-explanation`, value: f.explanation, area: true, onInput: (v) => set({ explanation: v }), max: LIMITS.explanationLength, describedBy: a11y(['fixed.explanation'], `${u}-explanation-count`) })}
            <p id={`${u}-explanation-count`} class="small soft counter">{textLength(f.explanation)} / {LIMITS.explanationLength} characters</p>
            {errorText('fixed.explanation')}
          </div>

          <fieldset class="stack tight">
            <legend>Picture</legend>
            <label class="row check">
              <input type="checkbox" checked={f.usePicture} disabled={readOnly} onChange={(e) => set({ usePicture: e.currentTarget.checked })} /> Add a picture
            </label>
            {f.usePicture && (
              <>
                <p class="small soft">Ask the site owner to add the picture first.</p>
                <div class="stack tight">
                  <label for={`${u}-file`}>Picture file name</label>
                  <div class="row">
                    <input id={`${u}-file`} type="text" class="grow" dir="ltr" autocomplete="off" spellcheck={false} value={f.pictureFile} readOnly={readOnly}
                      {...a11y(['fixed.picture.file', 'fixed.picture'], `${u}-file-hint`)} onInput={(e) => set({ pictureFile: e.currentTarget.value })} />
                    {!locked && <button type="button" class="btn alt small-btn" disabled={busy} onClick={checkPicture}>Check picture</button>}
                  </div>
                  <p id={`${u}-file-hint`} class="small soft">
                    For example loop-example.png: lowercase letters, numbers and single hyphens. PNG, JPEG or WebP, up to 2 MB.
                  </p>
                  {errorText('fixed.picture.file')}
                  {errorText('fixed.picture')}
                  {s.shownPicture && s.shownPicture === f.pictureFile.trim() && (
                    <div class="picture-check stack tight">
                      <p class="small" role="status">The picture was found.</p>
                      <QuestionPicture picture={{ file: s.shownPicture, alt: f.pictureAlt }} />
                    </div>
                  )}
                </div>
                <div class="stack tight">
                  <label for={`${u}-alt`}>Picture description</label>
                  {text({ id: `${u}-alt`, value: f.pictureAlt, area: true, onInput: (v) => set({ pictureAlt: v }), max: LIMITS.altLength, describedBy: a11y(['fixed.picture.alt'], `${u}-alt-hint`) })}
                  <p id={`${u}-alt-hint`} class="small soft">Say what the picture shows, for students who cannot see it. 1-{LIMITS.altLength} characters.</p>
                  {errorText('fixed.picture.alt')}
                </div>
                <div class="stack tight">
                  <label class="row check">
                    <input type="checkbox" checked={f.picturePermission} disabled={readOnly} {...a11y(['fixed.picture.permission'], `${u}-permission-hint`)}
                      onChange={(e) => set({ picturePermission: e.currentTarget.checked })} />
                    I have permission to use this picture, and it shows no student information.
                  </label>
                  <p id={`${u}-permission-hint`} class="small soft">Get Logiscool&apos;s permission before using its screenshots.</p>
                  {errorText('fixed.picture.permission')}
                </div>
              </>
            )}
          </fieldset>
        </>
      ) : (
        <>
          <div class="stack tight">
            <label for={`${u}-template`}>Question type</label>
            <select id={`${u}-template`} value={f.templateId} disabled={readOnly} {...a11y(['templateId'])} onChange={(e) => chooseTemplate(e.currentTarget.value)}>
              <option value="">Choose a type</option>
              {typeChoices(f.courseId, template).map((t) => <option key={t.id} value={t.id}>{t.title} ({t.id})</option>)}
            </select>
            {errorText('templateId')}
          </div>
          {template && (
            <fieldset class="stack tight">
              <legend>Ranges</legend>
              <p class="small soft">You can make a range smaller than the full range, not bigger.</p>
              <div class="range-grid">
                {Object.entries(template.ranges).map(([name, rule], k) => {
                  const r = f.ranges[name] ?? { min: '', max: '' };
                  const path = `parameters.ranges.${name}`;
                  const hint = `${u}-range-${name}-hint`;
                  const setEnd = (end: 'min' | 'max', v: string) => set((old) => ({ ranges: { ...old.ranges, [name]: { ...(old.ranges[name] ?? { min: '', max: '' }), [end]: v } } }));
                  return (
                    <fieldset key={name} class="stack tight range">
                      <legend dir="auto">{rule.label}</legend>
                      <div class="row">
                        {(['min', 'max'] as const).map((end) => (
                          <div key={end} class="stack tight grow">
                            <label for={`${u}-range-${name}-${end}`}><span class="visually-hidden">{rule.label} </span>{end === 'min' ? 'Min' : 'Max'}</label>
                            <input id={`${u}-range-${name}-${end}`} type="text" inputMode="decimal" dir="ltr" autocomplete="off" value={r[end]} readOnly={readOnly}
                              {...a11y([...(parseNumber(r[end]) === undefined ? [`${path}.number`] : []), ...(end === 'min' ? [path] : []), ...(end === 'min' && k === 0 ? ['parameters'] : [])], hint)}
                              onInput={(e) => setEnd(end, e.currentTarget.value)} />
                          </div>
                        ))}
                      </div>
                      <p id={hint} class="small soft">From {rule.min} to {rule.max}, in steps of {rule.step}.</p>
                      {errorText(`${path}.number`)}
                      {errorText(path)}
                    </fieldset>
                  );
                })}
              </div>
              {errorText('parameters')}
            </fieldset>
          )}
          {template?.usesWords && (
            <fieldset class="stack tight">
              <legend>Words</legend>
              <label class="row check">
                <input type="checkbox" checked={f.useWords} disabled={readOnly} onChange={(e) => set({ useWords: e.currentTarget.checked })} /> Use my own word list
              </label>
              {!f.useWords && <p class="small soft">The built-in word list is used.</p>}
              {f.useWords && (
                <div class="stack tight">
                  <label for={`${u}-words`}>Words</label>
                  <textarea id={`${u}-words`} rows={3} dir="ltr" autocomplete="off" spellcheck={false} value={f.words} readOnly={readOnly}
                    {...a11y(['parameters.words'], `${u}-words-hint`)} onInput={(e) => set({ words: e.currentTarget.value })} />
                  <p id={`${u}-words-hint`} class="small soft">
                    {LIMITS.words.min}-{LIMITS.words.max} words, separated by spaces, commas or new lines. Each word needs {LIMITS.wordLetters.min}-{LIMITS.wordLetters.max} different letters from a to z. They are saved in lowercase.
                  </p>
                  {errorText('parameters.words')}
                </div>
              )}
            </fieldset>
          )}
        </>
      )}

      {otherErrors.length > 0 && <p class="message error"><Icon name="alert" /><span>{otherErrors.map((e) => e.message).join(' ')}</span></p>}
      <LiveMessages note={s.note} focusRef={noteRef} />
      {!locked && (
        <div class="row sticky-bar">
          <button type="submit" class="btn" disabled={busy || !s.dirty}>{busy ? 'Working…' : 'Save question'}</button>
          <button type="button" class="btn alt" disabled={busy} onClick={showPreview}>Preview</button>
          {s.dirty && <span class="chip">Unsaved changes</span>}
          {onNew && s.mode !== 'new' && <button type="button" class="btn alt" disabled={busy} onClick={onNew}>Add another question</button>}
          {onClose && <button type="button" class="btn alt" disabled={busy} onClick={onClose}>Close</button>}
        </div>
      )}
      {!locked && previewError && (
        <section class="stack tight" aria-label="Preview">
          <h4 class="small-title">Preview</h4>
          <p role="alert" class="message error preview-error"><Icon name="alert" /><span>{previewError}</span></p>
        </section>
      )}
      {preview && !locked && (
        <section class="stack tight" aria-label="Preview">
          <h4 class="small-title">Preview</h4>
          <Preview key={previewKey} question={preview} author={{ kind: 'you' }} />
        </section>
      )}
    </form>
  );
}

/** The open question forms of a teacher whose access ended: everything typed stays readable and selectable. */
export function LockedDrafts({ sessions }: { sessions: EditorSession[] }) {
  if (sessions.length === 0) return null;
  return (
    <section class="panel stack" aria-labelledby="locked-drafts">
      <h2 id="locked-drafts">Your question was not saved</h2>
      <p>Copy what you typed before you leave this page.</p>
      {sessions.map((s) => <QuestionForm key={s.form.id} session={s} update={() => undefined} locked />)}
    </section>
  );
}
