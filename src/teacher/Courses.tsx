import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { AppError } from '../data/errors';
import { addMissingStarterCourses, addStarterCourses, saveCourse } from '../data/owner';
import { starterCoursesOnce } from '../data/starterCourses';
import { listCourses } from '../data/teacher';
import { starterNote, type Course } from '../quiz/courses';
import { LIMITS, validateCourse, type FieldError } from '../quiz/validate';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { useErrorCheck, type TeacherPageProps } from './access';
import { useReportDirty } from './dirty';
import { LiveMessages, type Note } from './LiveMessages';

type State = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; courses: Course[] };
type Editing = { kind: 'new' } | { kind: 'edit'; course: Course } | null;

/** Settings > Courses (owner only). Courses and sections can be added, renamed, reordered and hidden, never deleted. */
export function Courses(_props: TeacherPageProps) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [note, setNote] = useState<Note | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [formKey, setFormKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);
  const statusRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const checkError = useErrorCheck();

  const load = async (quiet = false) => {
    const n = ++run.current;
    if (!quiet) setState({ kind: 'loading' });
    try {
      // A starter course new in the code is saved first: by the server, or else by this owner page itself.
      if (!(await starterCoursesOnce())) await addMissingStarterCourses().catch(() => undefined);
      const courses = await listCourses({ unsavedStarters: false });
      if (n === run.current) setState({ kind: 'ready', courses });
    } catch (e) {
      if (n === run.current) setState({ kind: 'error', error: checkError(e) });
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const addStarters = async () => {
    setBusy(true);
    setNote(null);
    try {
      setNote({ text: starterNote(await addStarterCourses()), error: false });
    } catch (e) {
      setNote({ text: checkError(e).message, error: true });
    } finally {
      setBusy(false);
      await load(true);
    }
  };
  const open = (e: Editing) => {
    setNote(null);
    setEditing(e);
    setFormKey((k) => k + 1);
  };
  const saved = async () => {
    setEditing(null);
    setNote({ text: 'The course was saved.', error: false });
    statusRef.current?.focus(); // the form and its buttons are gone
    await load(true);
  };
  const cancel = () => {
    setEditing(null);
    headingRef.current?.focus();
  };

  const courses = state.kind === 'ready' ? state.courses : [];
  const form = (e: NonNullable<Editing>) => (
    <CourseForm
      key={formKey}
      initial={e.kind === 'edit' ? e.course : { id: '', name: '', active: true, sections: [{ id: 's1', title: '' }] }}
      isNew={e.kind === 'new'}
      takenIds={new Set(courses.map((c) => c.id))}
      onSaved={() => void saved()}
      onCancel={cancel}
    />
  );

  return (
    <div class="stack">
      <div class="row between">
        <div class="row">
          {courses.length === 0 && state.kind === 'ready' ? (
            <button type="button" class="btn" disabled={busy} onClick={() => void addStarters()}>Add starter courses</button>
          ) : null}
          <button type="button" class={courses.length === 0 ? 'btn alt' : 'btn'} disabled={editing?.kind === 'new'} onClick={() => open({ kind: 'new' })}>Add a course</button>
        </div>
        <button type="button" class="btn alt small-btn" onClick={() => { setNote(null); void load(); }}>
          <Icon name="refresh" /> Refresh
        </button>
      </div>
      <p class="soft small">
        Courses and sections cannot be deleted: hide a course instead. Changes affect only new quiz links.
      </p>
      {courses.length > 0 && (
        <div class="row">
          <button type="button" class="btn alt small-btn" disabled={busy} onClick={() => void addStarters()}>Add starter courses</button>
          <span class="small soft">Adds any missing starter courses.</span>
        </div>
      )}
      <LiveMessages note={note} focusRef={statusRef} />
      {editing?.kind === 'new' && form(editing)}
      <section class="panel stack" aria-labelledby="courses-title">
        <h2 id="courses-title" tabIndex={-1} ref={headingRef}>Courses</h2>
        {state.kind === 'loading' && <p class="soft">Loading courses…</p>}
        {state.kind === 'error' && (
          <>
            <p role="alert" class="message error"><Icon name="alert" /><span>{state.error.message}</span></p>
            <div class="row"><button type="button" class="btn" onClick={() => void load()}>Try again</button></div>
          </>
        )}
        {state.kind === 'ready' && courses.length === 0 && <p class="soft">No courses yet. Add the starter courses to begin.</p>}
        {courses.length > 0 && (
          <ul class="card-list">
            {courses.map((c) => (
              <li key={c.id} class="stack tight">
                {editing?.kind === 'edit' && editing.course.id === c.id ? form(editing) : (
                  <>
                    <div class="row between">
                      <h3 dir="auto">{c.name}</h3>
                      <span class="chip">{c.sections.length} {c.sections.length === 1 ? 'section' : 'sections'}</span>
                    </div>
                    <span class="small soft">ID: <code>{c.id}</code></span>
                    <span class={`chip ${c.active ? 'open' : 'closed'}`} title={c.active ? 'Shown for new quizzes and questions' : 'Hidden from new quizzes and questions'}>
                      {c.active ? 'Shown' : 'Hidden'}
                    </span>
                    <ol class="course-sections">
                      {c.sections.map((s) => <li key={s.id}><span dir="auto">{s.title}</span></li>)}
                    </ol>
                    <div class="row">
                      <button type="button" class="btn alt small-btn" onClick={() => open({ kind: 'edit', course: c })}>Edit course</button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

type Section = { id: string; title: string };
type FormProps = { initial: Course; isNew: boolean; takenIds: Set<string>; onSaved: () => void; onCancel: () => void };

/** Adds or edits one course. The course ID is shown but never edited after the course is saved. Section IDs are never shown. */
function CourseForm({ initial, isNew, takenIds, onSaved, onCancel }: FormProps) {
  const uid = useId();
  const [id, setId] = useState(initial.id);
  const [name, setName] = useState(initial.name);
  const [active, setActive] = useState(initial.active);
  const [sections, setSections] = useState<Section[]>(initial.sections.map((s) => ({ ...s })));
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState('');
  const [moved, setMoved] = useState<{ index: number; dir: 'up' | 'down' } | null>(null);
  const [announce, setAnnounce] = useState('');
  const [askingCancel, setAskingCancel] = useState(false);
  const checkError = useErrorCheck();
  const savedIds = new Set(isNew ? [] : initial.sections.map((s) => s.id));
  const dirty = id !== initial.id || name !== initial.name || active !== initial.active
    || JSON.stringify(sections) !== JSON.stringify(initial.sections.map((s) => ({ id: s.id, title: s.title })));
  useReportDirty('courses', dirty);

  const fieldId = (path: string): string => {
    const m = /^sections\.(\d+)/.exec(path);
    if (m) return `${uid}-section-${m[1]}`;
    if (path === 'sections') return `${uid}-add`;
    return `${uid}-${path === 'id' && !isNew ? 'name' : path}`;
  };
  const errorFor = (path: string) => errors.filter((e) => e.path === path || (path.startsWith('sections.') && e.path.startsWith(`${path}.`)));
  const errorText = (path: string) => {
    const list = errorFor(path);
    return list.length === 0 ? null : <p id={`${fieldId(path)}-error`} class="field-error small">{list.map((e) => e.message).join(' ')}</p>;
  };
  const described = (path: string, hint?: string) => {
    const ids = [hint, errorFor(path).length > 0 ? `${fieldId(path)}-error` : undefined].filter(Boolean).join(' ');
    return ids || undefined;
  };

  const setTitle = (i: number, title: string) => setSections((all) => all.map((s, j) => (j === i ? { ...s, title } : s)));
  const move = (i: number, by: -1 | 1) => {
    const item = sections[i]!;
    const next = [...sections];
    next.splice(i, 1);
    next.splice(i + by, 0, item);
    setSections(next);
    setMoved({ index: i + by, dir: by < 0 ? 'up' : 'down' });
    setAnnounce(`${item.title.trim() || 'The unnamed section'} is now section ${i + by + 1} of ${next.length}.`);
  };
  // Keeps the keyboard on the moved section's button, or its other button when that one is now turned off.
  useLayoutEffect(() => {
    if (!moved) return;
    const same = document.getElementById(`${uid}-${moved.dir}-${moved.index}`) as HTMLButtonElement | null;
    const other = document.getElementById(`${uid}-${moved.dir === 'up' ? 'down' : 'up'}-${moved.index}`) as HTMLButtonElement | null;
    (same && !same.disabled ? same : other)?.focus();
    setMoved(null);
  }, [moved]);
  const addSection = () => setSections((all) => {
    const used = new Set(all.map((s) => s.id));
    let n = all.length + 1;
    while (used.has(`s${n}`)) n++;
    return [...all, { id: `s${n}`, title: '' }];
  });
  /** Only a section that was never saved can be removed; saved sections stay (courses are never deleted). */
  const removeSection = (i: number) => {
    setSections((all) => all.filter((_, j) => j !== i));
    setAnnounce(`Section ${i + 1} removed.`);
    requestAnimationFrame(() => document.getElementById(`${uid}-add`)?.focus());
  };

  const save = async (e: Event) => {
    e.preventDefault();
    if (saving) return;
    const course: Course = { id: id.trim(), name, active, sections: sections.map((s) => ({ id: s.id, title: s.title })) };
    const found = validateCourse(course);
    if (isNew && takenIds.has(course.id)) found.unshift({ path: 'id', message: 'A course with this ID already exists.' });
    setErrors(found);
    setFailure('');
    if (found.length > 0) {
      document.getElementById(fieldId(found[0]!.path))?.focus();
      return;
    }
    setSaving(true);
    try {
      await saveCourse(course);
      onSaved();
    } catch (err) {
      setFailure(checkError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const title = isNew ? 'New course' : `Edit ${initial.name}`;
  const heading = isNew ? 'New course' : <>Edit <bdi>{initial.name}</bdi></>;
  return (
    <form class="panel stack course-form" aria-label={title} onSubmit={(e) => void save(e)} noValidate>
      <h3>{heading}</h3>
      {isNew ? (
        <div class="stack tight">
          <label for={`${uid}-id`}>Course ID</label>
          <input id={`${uid}-id`} type="text" autocomplete="off" spellcheck={false} value={id}
            aria-invalid={errorFor('id').length > 0} aria-describedby={described('id', `${uid}-id-hint`)}
            onInput={(e) => setId(e.currentTarget.value)} />
          <p id={`${uid}-id-hint`} class="small soft">Letters, numbers, hyphens or underscores. The ID cannot be changed later.</p>
          {errorText('id')}
        </div>
      ) : (
        <p class="small soft">ID: <code>{initial.id}</code> (cannot be changed)</p>
      )}
      <div class="stack tight">
        <label for={`${uid}-name`}>Course name</label>
        <input id={`${uid}-name`} type="text" autocomplete="off" dir="auto" maxLength={LIMITS.courseNameLength * 2} value={name}
          aria-invalid={errorFor('name').length > 0} aria-describedby={described('name')}
          onInput={(e) => setName(e.currentTarget.value)} />
        {errorText('name')}
      </div>
      <label class="row check">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.currentTarget.checked)} />
        Show this course for new quizzes and questions
      </label>
      <fieldset class="stack tight">
        <legend>Sections, in order</legend>
        <ol class="section-edit">
          {sections.map((s, i) => {
            const path = `sections.${i}`;
            return (
              <li key={s.id} class="stack tight">
                <label for={`${uid}-section-${i}`}>Section {i + 1} name</label>
                <div class="row">
                  <input id={`${uid}-section-${i}`} type="text" autocomplete="off" dir="auto" class="grow" value={s.title}
                    aria-invalid={errorFor(path).length > 0} aria-describedby={described(path)}
                    onInput={(e) => setTitle(i, e.currentTarget.value)} />
                  <button type="button" id={`${uid}-up-${i}`} class="btn alt icon-btn" aria-label={`Move section ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                    <Icon name="up" />
                  </button>
                  <button type="button" id={`${uid}-down-${i}`} class="btn alt icon-btn" aria-label={`Move section ${i + 1} down`} disabled={i === sections.length - 1} onClick={() => move(i, 1)}>
                    <Icon name="down" />
                  </button>
                  {!savedIds.has(s.id) && (
                    <button type="button" class="btn danger-alt icon-btn" aria-label={`Remove section ${i + 1}`} disabled={sections.length <= LIMITS.courseSections.min} onClick={() => removeSection(i)}>
                      <Icon name="cross" />
                    </button>
                  )}
                </div>
                {!savedIds.has(s.id) && <span class="small soft">New section — not saved yet, so it can be removed.</span>}
                {errorText(path)}
              </li>
            );
          })}
        </ol>
        <p class="visually-hidden" aria-live="polite">{announce}</p>
        <div class="row">
          <button type="button" id={`${uid}-add`} class="btn alt small-btn" disabled={sections.length >= LIMITS.courseSections.max} onClick={addSection}>
            Add section
          </button>
        </div>
        {errorText('sections')}
      </fieldset>
      {failure && <p role="alert" class="message error"><Icon name="alert" /><span>{failure}</span></p>}
      <div class="row">
        <button type="submit" class="btn" disabled={saving}>{saving ? 'Saving…' : 'Save course'}</button>
        <button type="button" class="btn alt" disabled={saving} onClick={() => (dirty ? setAskingCancel(true) : onCancel())}>Cancel</button>
        {dirty && <span class="chip">Unsaved changes</span>}
      </div>
      {askingCancel && (
        <Dialog title="Cancel without saving?" confirmLabel="Discard changes" cancelLabel="Keep editing" confirmVariant="danger"
          onCancel={() => setAskingCancel(false)} onConfirm={() => { setAskingCancel(false); onCancel(); }}>
          <p>You have unsaved changes. They will be lost.</p>
        </Dialog>
      )}
    </form>
  );
}
