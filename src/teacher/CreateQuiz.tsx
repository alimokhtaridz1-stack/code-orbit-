import { classes,type Group } from '../data/classes';
import { buildContent,encodeContent } from '../quiz/content';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { bankAuthor, type UnsupportedQuestion } from '../data/bank';
import type { AppError } from '../data/errors';
import {
  createQuiz, getPublicQuiz, IdTakenError, listCourses, listQuizzes, loadBank, newQuizId,
  type PublicQuiz, type Quiz, type QuizSummary, type SavedQuestion,
} from '../data/teacher';
import type { QuestionDef } from '../quiz/content';
import type { Course } from '../quiz/courses';
import { isValidLabel, suggestLabel } from '../quiz/quizId';
import { defaultQuestionsPerTry, TRY_LIMITS, validateSettings, type QuizSettings } from '../quiz/settings';
import { timeLimitMinutes } from '../quiz/timer';
import { LIMITS, textLength } from '../quiz/validate';
import { Icon } from '../ui/icons';
import { LevelChip } from '../ui/LevelChip';
import { useErrorCheck, when, type TeacherPageProps } from './access';
import { useReportDirty } from './dirty';
import { chosenQuestions, createOnce, defaultPick, filterPickSections, pickerSections, quizLink, type PickEntry } from './linkForm';
import { LiveMessages, type Note } from './LiveMessages';
import { AddedBy, Preview } from './Preview';
import { questionKind } from './Questions';
import {
  COPIED, COPY_FAILED, copyLink, DELETED, LABEL_HINT, QuizActions,
  tryLimitLabel, type QuizChange,
} from './QuizActions';

export const COUNT_RANGE = `Choose 1-${LIMITS.contentQuestions.max} questions.`;
/** A save whose reply was lost had worked: that link is kept, without the changes made since. */
export const ALREADY_SAVED = 'This link was saved before your last changes. To change its settings, find it under Your quiz links below. To change its questions, use Duplicate.';
const UNSUPPORTED = 'Not available for new links.';

type Data = { courses: Course[]; bank: SavedQuestion[]; unsupported: UnsupportedQuestion[] };
type Load = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; data: Data };

/** The form. Label, questions per try and time limit follow the other fields until the teacher changes them. */
type Form = {
  name: string;
  courseId: string;
  label: string | null;
  picked: Set<string>;
  /** Copies from the old link when duplicating, by question ID. "Use the newer version" removes one. */
  kept: Map<string, QuestionDef>;
  perTry: string | null;
  time: string | null;
  opens: string;
  closes: string;
  tryLimit: QuizSettings['tryLimit'];
  shuffle: boolean;
  showAnswers: boolean;
  practiceMode: boolean;
  ranking: boolean;
};
type Field = 'name' | 'courseId' | 'label' | 'questions' | 'perTry' | 'time' | 'opens' | 'closes';

const newForm = (courseId: string): Form => ({
  name: '', courseId, label: null, picked: defaultPick(courseId), kept: new Map(), perTry: null, time: null,
  opens: '', closes: '', tryLimit: 0, shuffle: true, showAnswers: true, practiceMode: false, ranking: true,
});

/** A date-time field's value (local time) as milliseconds, or null when empty. NaN when it cannot be read. */
const parseLocal = (v: string): number | null => (v.trim() === '' ? null : new Date(v).getTime());
const wholeNumber = (v: string): number | undefined => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : undefined);
/** Cuts text to `max` characters without splitting one. */
const cut = (s: string, max: number) => [...s].slice(0, max).join('');

/** A quiz to duplicate, handed over from another page (Student results). */
let handedOver: Quiz | null = null;
/** Opens Create link with the form filled from this quiz, as its own Duplicate button does. */
export function handOffDuplicate(quiz: Quiz): void {
  handedOver = quiz;
  window.location.hash = '#create';
}

/**
 * Quizzes > Create link: the form for a new quiz link (name, course, label, questions from the shared bank,
 * settings), the link once it is saved, and the teacher's quiz links with their actions.
 */
export function CreateQuiz({ person,group,published }: TeacherPageProps & {group?:Group;published?:()=>void}) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [form, setForm] = useState<Form>(() => newForm(''));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [note, setNote] = useState<Note | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ id: string; link: string; name: string; alreadySaved: boolean } | null>(null);
  const [copyNote, setCopyNote] = useState<Note | null>(null);
  const [open, setOpen] = useState<string | null>(null); // the shown preview
  const [checkedNewer, setCheckedNewer] = useState<Set<string>>(new Set());
  const [listVersion, setListVersion] = useState(0);
  const [listCount, setListCount] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [folded, setFolded] = useState<Set<string>>(new Set()); // picker sections the teacher folded
  const run = useRef(0);
  const busy = useRef(false);
  /** The ID of this form's link, made once and kept until saving is confirmed (a repeat then saves nothing new). */
  const idRef = useRef<{ id: string; label: string } | null>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const formTop = useRef<HTMLElement>(null);
  const focusName = useRef(false);
  const checkError = useErrorCheck();
  const u = useId();

  const loadAll = async () => {
    const n = ++run.current;
    setLoad({ kind: 'loading' });
    try {
      const [courses, bank] = await Promise.all([listCourses(), loadBank()]);
      if (n !== run.current) return;
      setLoad({ kind: 'ready', data: { courses, bank: bank.questions, unsupported: bank.unsupported } });
      setForm((f) => (f.courseId !== '' && courses.some((c) => c.active && c.id === f.courseId) ? f : newForm(group?.course ?? courses.find((c) => c.active)?.id ?? '')));
    } catch (e) {
      if (n === run.current) setLoad({ kind: 'error', error: checkError(e) });
    }
  };
  useEffect(() => {
    void loadAll();
  }, [person.uid]);

  useLayoutEffect(() => {
    if (!focusName.current) return;
    focusName.current = false;
    nameRef.current?.focus();
  });

  const data = load.kind === 'ready' ? load.data : null;
  const active = data?.courses.filter((c) => c.active) ?? [];
  const course = active.find((c) => c.id === form.courseId);
  const sections = course && data ? pickerSections(course, data.bank, data.unsupported, form.kept) : [];
  const shownSections = filterPickSections(sections, search);
  const chosen = chosenQuestions(sections, form.picked);
  const count = chosen.length;
  // Unsaved changes, for the sign-out question: anything typed or picked beyond a fresh form.
  const pickedDirty = (() => {
    const fresh = defaultPick(form.courseId);
    if (form.picked.size !== fresh.size) return true;
    for (const id of form.picked) if (!fresh.has(id)) return true;
    return false;
  })();
  const formDirty = !done && (form.name.trim() !== '' || form.label !== null || form.perTry !== null || form.time !== null
    || form.opens !== '' || form.closes !== '' || form.tryLimit !== 0 || !form.shuffle || !form.showAnswers
    || form.practiceMode || !form.ranking || form.kept.size > 0 || pickedDirty);
  useReportDirty('create', formDirty);
  // New labels come from the course and quiz name only; the teacher's name is never in a link.
  const label = form.label ?? suggestLabel({ courseId: form.courseId, quizName: form.name });
  const perTryText = form.perTry ?? String(defaultQuestionsPerTry(count));
  const perTryNumber = wholeNumber(perTryText);
  const perTryOk = perTryNumber !== undefined && perTryNumber >= 1 && perTryNumber <= count;
  const timeText = form.time ?? String(timeLimitMinutes(perTryOk ? perTryNumber : defaultQuestionsPerTry(count)));

  const set = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));
  const pick = (ids: string[], on: boolean) => setForm((f) => {
    const picked = new Set(f.picked);
    for (const id of ids) {
      if (on) picked.add(id);
      else picked.delete(id);
    }
    return { ...f, picked };
  });
  const chooseCourse = (select: HTMLSelectElement) => {
    const courseId = select.value;
    if (courseId === form.courseId) return;
    if ((pickedDirty || form.kept.size) && !confirm('Switch courses and replace your selected questions? Your quiz name and settings will stay the same.')) {
      select.value = form.courseId;
      return;
    }
    setForm((f) => ({ ...f, courseId, picked: defaultPick(courseId), kept: new Map() }));
    setOpen(null);
  };

  /** Checks every field. Returns the errors, by field, in page order. */
  const validate = (): Partial<Record<Field, string>> => {
    const out: Partial<Record<Field, string>> = {};
    const name = form.name.trim();
    if (textLength(name) < 1 || textLength(name) > LIMITS.titleLength) out.name = `Give the quiz a name of 1-${LIMITS.titleLength} characters.`;
    if (!course) out.courseId = 'Choose a course.';
    if (!isValidLabel(label)) out.label = 'Use 3-40 characters: lowercase letters a-z, numbers and single hyphens, with no hyphen at the start or end.';
    if (count < LIMITS.contentQuestions.min || count > LIMITS.contentQuestions.max) out.questions = COUNT_RANGE;
    else if (!perTryOk) out.perTry = `Questions per try must be a whole number from 1 to ${count}.`;
    const time = wholeNumber(timeText);
    const opens = parseLocal(form.opens);
    const closes = parseLocal(form.closes);
    for (const e of validateSettings({ ...settingsOf(), timeLimitMinutes: time ?? NaN, opensAt: opens, closesAt: closes }, Date.now())) {
      const field: Field | undefined = e.path === 'timeLimitMinutes' ? 'time' : e.path === 'opensAt' ? 'opens' : e.path === 'closesAt' ? 'closes' : undefined;
      if (field && !out[field]) out[field] = e.message;
    }
    return out;
  };
  const settingsOf = (): QuizSettings => ({
    opensAt: parseLocal(form.opens), closesAt: parseLocal(form.closes), tryLimit: form.tryLimit, shuffle: form.shuffle,
    showAnswers: form.showAnswers, timeLimitMinutes: wholeNumber(timeText) ?? 0, questionsPerTry: perTryNumber ?? 0,
    practiceMode: form.practiceMode, ranking: form.ranking,
  });

  const FIELD_IDS: Record<Field, string> = {
    name: `${u}-name`, courseId: `${u}-course`, label: `${u}-label`, questions: `${u}-picker`, perTry: `${u}-per-try`,
    time: `${u}-time`, opens: `${u}-opens`, closes: `${u}-closes`,
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (busy.current) return; // a second click while saving does nothing
    const found = validate();
    setErrors(found);
    const first = (Object.keys(FIELD_IDS) as Field[]).find((f) => found[f]);
    if (first) {
      setNote({ text: 'Some parts need changes. See the messages next to them.', error: true });
      const el = document.getElementById(FIELD_IDS[first]);
      if (first === 'questions') document.getElementById(`${u}-pick-search`)?.focus();
      else (el?.matches('input, select') ? el : el?.querySelector<HTMLElement>('input:enabled, button'))?.focus();
      return;
    }
    if (!course) return;
    busy.current = true;
    setSaving(true);
    setNote(null);
    const name = form.name.trim();
    if (!idRef.current || idRef.current.label !== label) idRef.current = { id: newQuizId(label), label };
    const settings = settingsOf();
    try {
      if(group){
        await classes('publish',{id:group.id,quizId:idRef.current.id,name,
          contentJson:encodeContent(buildContent(course,chosen)),minutes:settings.timeLimitMinutes,
          count:settings.questionsPerTry,practice:form.practiceMode,
          shuffle:form.shuffle,showAnswers:form.showAnswers});
        published?.();
        return;
      }
      const { id, alreadySaved } = await createOnce(idRef.current.id, () => newQuizId(label), async (id) => {
        idRef.current = { id, label };
        await createQuiz(id, person.uid, name, label, course, chosen, settings);
      }, (err) => (err instanceof IdTakenError ? (err.mine ? 'mine' : 'other') : false));
      setDone({ id, link: quizLink(id, window.location.href), name, alreadySaved });
      setCopyNote(null);
      setListVersion((v) => v + 1);
      requestAnimationFrame(() => doneRef.current?.focus());
    } catch (err) {
      // The ID is kept: saving again finds the quiz if it was saved after all, and makes no second one.
      setNote({ text: checkError(err).message, error: true });
      noteRef.current?.focus();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const another = () => {
    idRef.current = null;
    setDone(null);
    setNote(null);
    setErrors({});
    setOpen(null);
    setCheckedNewer(new Set());
    setForm(newForm(form.courseId));
    focusName.current = true;
  };

  const duplicate = (quiz: Quiz) => {
    // The quiz list can show before the courses and question bank have loaded. Fill the form once they have.
    if (load.kind === 'loading') {
      handedOver = quiz;
      return;
    }
    const c = active.find((x) => x.id === quiz.content.courseId);
    if (!c) {
      setNote({ text: 'The course of this quiz is not available for new links. Ask the site owner to show the course again.', error: true });
      formTop.current?.scrollIntoView({ block: 'start' });
      noteRef.current?.focus();
      return;
    }
    const questions = quiz.content.sections.flatMap((s) => s.questions);
    const known = new Set(c.sections.map((s) => s.id));
    const left = questions.filter((q) => !known.has(q.sectionId)).length;
    idRef.current = null;
    setDone(null);
    setErrors({});
    setOpen(null);
    setCheckedNewer(new Set());
    setForm({
      // A copy is a new link, so its label is suggested afresh (course and name only), never the old label.
      name: cut(`${quiz.name} (copy)`, LIMITS.titleLength), courseId: c.id, label: null,
      picked: new Set(questions.map((q) => q.id)), kept: new Map(questions.map((q) => [q.id, q])),
      perTry: String(quiz.questionsPerTry), time: String(quiz.timeLimitMinutes), opens: '', closes: '',
      tryLimit: quiz.tryLimit, shuffle: quiz.shuffle, showAnswers: quiz.showAnswers, practiceMode: quiz.practiceMode, ranking: quiz.ranking,
    });
    setNote(left > 0
      ? { text: `${left} ${left === 1 ? 'question of the old link is' : 'questions of the old link are'} left out. This course no longer has ${left === 1 ? 'its section' : 'their sections'}.`, error: true }
      : { text: `The form has the questions and settings of "${quiz.name}". Check them, then create the new link.`, error: false });
    formTop.current?.scrollIntoView({ block: 'start' });
    focusName.current = true;
  };
  // Duplicate fetches the whole quiz first, so it calls back after an await: always use the latest render's
  // duplicate, which knows whether the courses and bank have loaded by then.
  const duplicateRef = useRef(duplicate);
  duplicateRef.current = duplicate;
  const [duplicateLatest] = useState(() => (quiz: Quiz) => duplicateRef.current(quiz));
  useEffect(() => {
    if (group || load.kind !== 'ready' || !handedOver) return;
    const quiz = handedOver;
    handedOver = null;
    duplicate(quiz);
  }, [load.kind]);

  const copy = async () => {
    if (!done) return;
    const ok = await copyLink(done.link, () => {
      linkRef.current?.focus();
      linkRef.current?.select();
    });
    setCopyNote({ text: ok ? COPIED : COPY_FAILED, error: !ok });
  };

  const err = (f: Field) => errors[f] && <p id={`${FIELD_IDS[f]}-error`} class="field-error small">{errors[f]}</p>;
  const described = (f: Field, hint?: string) => {
    const ids = [hint, errors[f] ? `${FIELD_IDS[f]}-error` : undefined].filter(Boolean).join(' ');
    return { 'aria-invalid': errors[f] ? ('true' as const) : undefined, 'aria-describedby': ids || undefined };
  };
  const toggle = (id: string, label: string, value: boolean, onChange: (v: boolean) => void) => (
    <div class="stack tight">
      <label class="row check" for={id}>
        <input id={id} type="checkbox" checked={value} onChange={(e) => onChange(e.currentTarget.checked)} />
        {label}
      </label>
    </div>
  );

  const row = (entry: PickEntry) => {
    if (entry.unsupported) {
      const x = entry.unsupported;
      return (
        <li key={entry.id} class="pick-row unsupported">
          <label class="row check pick">
            <input type="checkbox" disabled checked={false} aria-describedby={`${u}-${entry.id}-warn`} />
            <span class="pick-title" dir="auto">{x.title}</span>
          </label>
          <AddedBy author={x.teacherId === person.uid ? { kind: 'you' } : { kind: 'teacher', name: x.teacherName }} />
          <p id={`${u}-${entry.id}-warn`} class="small warn"><Icon name="alert" /> {UNSUPPORTED}</p>
        </li>
      );
    }
    const q = entry.question;
    const author = entry.bank ? bankAuthor(entry.bank, person.uid) : null;
    const key = entry.id;
    const newerKey = `${entry.id}/newer`;
    const title = q.title;
    return (
      <li key={entry.id} class="pick-row">
        <label class="row check pick">
          <input type="checkbox" checked={form.picked.has(entry.id)} onChange={(e) => pick([entry.id], e.currentTarget.checked)} />
          <span class="pick-title" dir="auto">{title}</span>
        </label>
        {entry.kept === 'newer' && (
          <p class="small kept-note"><Icon name="alert" /> Uses the copy saved in the old link. The question bank has a newer version.</p>
        )}
        {entry.kept === 'gone' && (
          <p class="small kept-note"><Icon name="alert" /> Uses the copy saved in the old link. It is no longer in the question bank.</p>
        )}
        <div class="row between pick-foot">
          <div class="row pick-meta">
            <span class="small soft">{questionKind(q)}</span>
            <LevelChip question={q} />
            {author ? <AddedBy author={author} /> : <span class="small soft">From the old link</span>}
          </div>
          <div class="row pick-buttons">
          <button type="button" class="btn alt small-btn" aria-expanded={open === key} aria-label={`${open === key ? 'Hide preview' : 'Preview'}: ${title}`}
            onClick={() => setOpen(open === key ? null : key)}>{open === key ? 'Hide preview' : 'Preview'}</button>
          {entry.kept === 'newer' && (
            <>
              <button type="button" class="btn alt small-btn" aria-expanded={open === newerKey} aria-label={`${open === newerKey ? 'Hide the newer version' : 'Preview the newer version'}: ${title}`}
                onClick={() => {
                  setOpen(open === newerKey ? null : newerKey);
                  setCheckedNewer((s) => new Set(s).add(entry.id));
                }}>{open === newerKey ? 'Hide the newer version' : 'Preview the newer version'}</button>
              <button type="button" class="btn alt small-btn" aria-label={`Use the newer version: ${title}`} disabled={!checkedNewer.has(entry.id)}
                aria-describedby={checkedNewer.has(entry.id) ? undefined : `${u}-${entry.id}-newer-hint`}
                onClick={() => {
                  setForm((f) => { const kept = new Map(f.kept); kept.delete(entry.id); return { ...f, kept }; });
                  setOpen(null);
                }}>Use the newer version</button>
            </>
          )}
          </div>
        </div>
        {entry.kept === 'newer' && !checkedNewer.has(entry.id) && (
          <p id={`${u}-${entry.id}-newer-hint`} class="small soft">Check the newer version&apos;s preview before using it.</p>
        )}
        {open === key && <Preview question={q} author={author ?? { kind: 'you' }} />}
        {open === newerKey && entry.newer && author && <Preview question={entry.newer} author={author} />}
      </li>
    );
  };

  const formBody = (
    <form class="stack" onSubmit={(e) => void submit(e)} noValidate>
      <fieldset class="stack lock" disabled={saving}>
        <div class="form-grid">
          <div class="stack tight">
            <label for={FIELD_IDS.name}>Quiz name</label>
            <input id={FIELD_IDS.name} ref={nameRef} type="text" dir="auto" value={form.name} {...described('name', `${u}-name-hint`)}
              onInput={(e) => set({ name: e.currentTarget.value })} />
            <p id={`${u}-name-hint`} class="small soft">1-{LIMITS.titleLength} characters · {textLength(form.name)} / {LIMITS.titleLength}</p>
            {err('name')}
          </div>
          <div class="stack tight">
            <label for={FIELD_IDS.courseId}>Course</label>
            <select disabled={!!group} id={FIELD_IDS.courseId} value={form.courseId} {...described('courseId')} onChange={(e) => chooseCourse(e.currentTarget)}>
              {!course && <option value="">Choose a course</option>}
              {active.map((c) => <option key={c.id} value={c.id} dir="auto">{c.name}</option>)}
            </select>
            {err('courseId')}
          </div>
{!group&&<>          <div class="stack tight">
            <div class="row">
              <label for={FIELD_IDS.label}>Link label</label>
              {form.label === null && <span class="chip">Suggested</span>}
            </div>
            <input id={FIELD_IDS.label} type="text" dir="ltr" value={label} spellcheck={false} autoCapitalize="off" {...described('label', `${u}-label-hint`)}
              onInput={(e) => set({ label: e.currentTarget.value })} />
            <p id={`${u}-label-hint`} class="small soft">{LABEL_HINT}</p>
            {err('label')}
          </div></>}
        </div>

        <fieldset id={FIELD_IDS.questions} class="stack picker" aria-describedby={errors.questions ? `${FIELD_IDS.questions}-error` : `${u}-picker-hint`}>
          <legend>Questions</legend>
          <p id={`${u}-picker-hint`} class="small soft">
            Up to {LIMITS.contentQuestions.max} questions per link, in section order.
          </p>
          <div class="row between picker-head">
            <p class="pick-total" role="status">{count === 1 ? '1 question selected' : `${count} questions selected`}</p>
            <button type="button" class="btn alt small-btn" disabled={form.picked.size === 0} onClick={() => set({ picked: new Set() })}>Clear all</button>
          </div>
          <div class="stack tight">
            <label for={`${u}-pick-search`}>Search questions</label>
            <input id={`${u}-pick-search`} type="text" dir="auto" value={search} placeholder="Type part of a question title"
              onInput={(e) => setSearch(e.currentTarget.value)} />
          </div>
          {err('questions')}
          {course && sections.length === 0 && <p class="soft">There are no questions for this course yet. Add some in the question bank.</p>}
          {course && sections.length > 0 && shownSections.length === 0 && <p class="soft">No questions match this search.</p>}
          {shownSections.map((s) => {
            const full = sections.find((x) => x.id === s.id)!;
            const usable = full.entries.filter((x) => !x.unsupported).map((x) => x.id);
            const n = usable.filter((id) => form.picked.has(id)).length;
            return (
              <details key={s.id} class="pick-section" open={search.trim() !== '' || !folded.has(s.id)}
                onToggle={(e) => setFolded((all) => {
                  const next = new Set(all);
                  if (e.currentTarget.open) next.delete(s.id); else next.add(s.id);
                  return next;
                })}>
                <summary class="pick-summary">
                  <span dir="auto">{s.title}</span>
                  <span class="small soft"> — {n} chosen</span>
                </summary>
                <div class="stack tight">
                  <div class="row">
                    <button type="button" class="btn alt small-btn" aria-label={`Select all: ${s.title}`} disabled={n === usable.length} onClick={() => pick(usable, true)}>Select all</button>
                    <button type="button" class="btn alt small-btn" aria-label={`Clear: ${s.title}`} disabled={n === 0} onClick={() => pick(usable, false)}>Clear</button>
                  </div>
                  <ul class="pick-list" aria-label={s.title}>{s.entries.map(row)}</ul>
                </div>
              </details>
            );
          })}
        </fieldset>

        <div class="form-grid">
          <div class="stack tight">
            <label for={FIELD_IDS.perTry}>Questions per try</label>
            <input id={FIELD_IDS.perTry} type="number" inputMode="numeric" min={1} max={Math.max(1, count)} value={perTryText} {...described('perTry', `${u}-per-try-hint`)}
              onInput={(e) => set({ perTry: e.currentTarget.value })} />
            <p id={`${u}-per-try-hint`} class="small soft">Each try draws this many from the selected questions.</p>
            {err('perTry')}
          </div>
          <div class="stack tight">
            <label for={FIELD_IDS.time}>Time limit (minutes)</label>
            <input id={FIELD_IDS.time} type="number" inputMode="numeric" min={5} max={120} step={5} value={timeText} {...described('time', `${u}-time-hint`)}
              onInput={(e) => set({ time: e.currentTarget.value })} />
            <p id={`${u}-time-hint`} class="small soft">5 to 120 minutes, in steps of 5.</p>
            {err('time')}
          </div>
{!group&&<>          <div class="stack tight">
            <label for={`${u}-tries`}>Try limit</label>
            <select id={`${u}-tries`} value={String(form.tryLimit)}
              onChange={(e) => set({ tryLimit: Number(e.currentTarget.value) as QuizSettings['tryLimit'] })}>
              {TRY_LIMITS.map((n) => <option key={n} value={String(n)}>{tryLimitLabel(n)}</option>)}
            </select>
          </div>
          <div class="stack tight">
            <label for={FIELD_IDS.opens}>Opens (optional)</label>
            <input id={FIELD_IDS.opens} type="datetime-local" value={form.opens} {...described('opens', `${u}-dates-hint`)}
              onInput={(e) => set({ opens: e.currentTarget.value })} />
            {err('opens')}
          </div>
          <div class="stack tight">
            <label for={FIELD_IDS.closes}>Closes (optional)</label>
            <input id={FIELD_IDS.closes} type="datetime-local" value={form.closes} {...described('closes', `${u}-dates-hint`)}
              onInput={(e) => set({ closes: e.currentTarget.value })} />
            <p id={`${u}-dates-hint`} class="small soft">Leave empty to open now and keep it open.</p>
            {err('closes')}
          </div></>}
        </div>
        <div class="form-grid">
          {toggle(`${u}-shuffle`, 'Shuffle questions and choices', form.shuffle, (v) => set({ shuffle: v }))}
          {toggle(`${u}-answers`, 'Show answers after finishing', form.showAnswers, (v) => set({ showAnswers: v }))}
          {toggle(`${u}-practice`, 'Practice mode (students check each answer)', form.practiceMode, (v) => set({ practiceMode: v }))}
          {!group&&toggle(`${u}-ranking`, 'Show the top 10 ranking', form.ranking, (v) => set({ ranking: v }))}
        </div>
        <div class="row between sticky-bar">
          <span>{count} chosen</span>
          <span class="row">
            {saving && <span class="soft" role="status">{group?'Creating quiz…':'Creating the link…'}</span>}
            <button type="submit" class="btn">{group?'Create quiz':'Create link'}</button>
          </span>
        </div>
      </fieldset>
    </form>
  );

  return (
    <div class="stack">
{!group&&<>      <div class="row">
        <button type="button" class="btn alt small-btn" onClick={() => document.getElementById('quiz-links')?.scrollIntoView({ block: 'start' })}>
          Your quiz links{listCount === null ? '' : ` (${listCount})`}
        </button>
      </div></>}
      <section class="panel stack" aria-labelledby={`${u}-new`} ref={formTop}>
        <h2 id={`${u}-new`}>{group?'New quiz':'New quiz link'}</h2>
        <LiveMessages note={note} focusRef={noteRef} />
        {load.kind === 'loading' && <p class="soft">Loading courses and questions…</p>}
        {load.kind === 'error' && (
          <>
            <p role="alert" class="message error"><Icon name="alert" /><span>{load.error.message}</span></p>
            <div class="row"><button type="button" class="btn" onClick={() => void loadAll()}>Try again</button></div>
          </>
        )}
        {load.kind === 'ready' && active.length === 0 && (
          <p class="soft">There are no courses for new links yet. Ask the site owner to add a course.</p>
        )}
        {load.kind === 'ready' && active.length > 0 && !done && formBody}
        {done && (
          <div class="stack link-done">
            <div class="message" tabIndex={-1} ref={doneRef}>
              <Icon name="check" />
              {done.alreadySaved ? (
                <span>{ALREADY_SAVED}</span>
              ) : (
                <span>The link for <strong dir="auto">{done.name}</strong> is ready. Share it with your students.</span>
              )}
            </div>
            <div class="stack tight">
              <label for={`${u}-link`}>Quiz link</label>
              <input id={`${u}-link`} ref={linkRef} type="text" class="link-input" readOnly value={done.link} dir="ltr" />
            </div>
            <div class="row">
              <button type="button" class="btn" onClick={() => void copy()}>Copy link</button>
              <a class="btn alt" href={done.link} target="_blank" rel="noopener">Open link</a>
              <button type="button" class="btn alt" onClick={another}>Create another link</button>
            </div>
            <LiveMessages note={copyNote} />
          </div>
        )}
      </section>
{!group&&<>      <QuizList person={person} version={listVersion} onDuplicate={duplicateLatest} onCount={setListCount} /></>}
    </div>
  );
}

type ListState = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; quizzes: QuizSummary[] };

/** The teacher's quiz links, newest first, each with its actions. Loads when opened, after changes and with Refresh. */
function QuizList({ person, version, onDuplicate, onCount }: {
  person: TeacherPageProps['person']; version: number; onDuplicate: (q: Quiz) => void; onCount: (n: number) => void;
}) {
  const [state, setState] = useState<ListState>({ kind: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [linkSearch, setLinkSearch] = useState('');
  const [facts, setFacts] = useState<Map<string, PublicQuiz>>(new Map());
  const run = useRef(0);
  const noteRef = useRef<HTMLDivElement>(null);
  const checkError = useErrorCheck();

  /** Course, questions per try and minutes for each card; the cards show at once and gain facts as they load. */
  const loadFacts = async (quizzes: QuizSummary[], n: number) => {
    const settled = await Promise.allSettled(quizzes.map((q) => getPublicQuiz(q.id)));
    if (n !== run.current) return;
    const next = new Map<string, PublicQuiz>();
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') next.set(quizzes[i]!.id, r.value);
    });
    setFacts(next);
  };

  const load = async (quiet: boolean) => {
    const n = ++run.current;
    if (!quiet) setState({ kind: 'loading' });
    else setRefreshing(true);
    try {
      const quizzes = await listQuizzes(person.uid);
      if (n === run.current) {
        setState({ kind: 'ready', quizzes });
        onCount(quizzes.length);
        void loadFacts(quizzes, n);
      }
    } catch (e) {
      if (n === run.current && !(quiet && state.kind === 'ready')) setState({ kind: 'error', error: checkError(e) });
    } finally {
      if (n === run.current) setRefreshing(false);
    }
  };
  useEffect(() => {
    void load(version > 0);
  }, [person.uid, version]);

  const changed = (change: QuizChange) => {
    if (change === 'deleted') {
      setNote({ text: DELETED, error: false });
      noteRef.current?.focus();
    }
    void load(true);
  };

  return (
    <section class="panel stack" aria-labelledby="quiz-links">
      <div class="row between">
        <h2 id="quiz-links">Your quiz links</h2>
        <button type="button" class="btn alt small-btn" onClick={() => { setNote(null); void load(false); }}>
          <Icon name="refresh" /> Refresh
        </button>
      </div>
      <LiveMessages note={note} focusRef={noteRef} />
      {state.kind === 'loading' && <p class="soft">Loading your quiz links…</p>}
      {state.kind === 'error' && (
        <>
          <p role="alert" class="message error"><Icon name="alert" /><span>{state.error.message}</span></p>
          <div class="row"><button type="button" class="btn" onClick={() => void load(false)}>Try again</button></div>
        </>
      )}
      {state.kind === 'ready' && state.quizzes.length === 0 && (refreshing
        ? <p class="soft">Loading your quiz links…</p>
        : <p class="soft">You have no quiz links yet. Create one above.</p>)}
      {state.kind === 'ready' && state.quizzes.length > 0 && (
        <div class="stack tight">
          <label for="quiz-links-search">Search links</label>
          <input id="quiz-links-search" type="text" dir="auto" value={linkSearch} placeholder="Type part of a link name"
            onInput={(e) => setLinkSearch(e.currentTarget.value)} />
        </div>
      )}
      {state.kind === 'ready' && state.quizzes.length > 0 && state.quizzes.every((q) => !q.name.toLowerCase().includes(linkSearch.trim().toLowerCase())) && (
        <div class="stack tight">
          <p class="soft">No link matches “{linkSearch.trim()}”.</p>
          <div class="row"><button type="button" class="btn alt" onClick={() => setLinkSearch('')}>Clear search</button></div>
        </div>
      )}
      {state.kind === 'ready' && state.quizzes.length > 0 && (
        <ul class="card-list">
          {state.quizzes.filter((q) => q.name.toLowerCase().includes(linkSearch.trim().toLowerCase())).map((q) => (
            <li key={q.id} class="stack tight quiz-card">
              <div class="row between">
                <h3 dir="auto">{q.name}</h3>
                <span class={`chip ${q.status === 'closed' ? 'closed' : 'open'}`}>{q.status === 'closed' ? 'Closed' : 'Open'}</span>
              </div>
              <p class="small soft">
                Created {when(q.createdAt)}
                {q.opensAt && <> · Opens {when(q.opensAt)}</>}
                {q.closesAt && <> · Closes {when(q.closesAt)}</>}
              </p>
              {facts.get(q.id) && (
                <p class="small soft">
                  {facts.get(q.id)!.courseName && <><span dir="auto">{facts.get(q.id)!.courseName}</span> · </>}
                  {facts.get(q.id)!.questionsPerTry} {facts.get(q.id)!.questionsPerTry === 1 ? 'question' : 'questions'} per try · {facts.get(q.id)!.timeLimitMinutes} minutes
                </p>
              )}
              <QuizActions quiz={q} onChanged={changed} onDuplicate={onDuplicate} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
