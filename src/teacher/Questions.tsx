import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { AppError } from '../data/errors';
import { bankAuthor, groupBank, type BankQuestion } from '../data/bank';
import { deleteQuestion, listBank, listCourses, type SavedQuestion } from '../data/teacher';
import type { QuestionDef } from '../quiz/content';
import type { Course } from '../quiz/courses';
import { TEMPLATES } from '../quiz/templates/registry';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { LevelChip } from '../ui/LevelChip';
import { useErrorCheck, type TeacherPageProps } from './access';
import { LiveMessages, type Note } from './LiveMessages';
import { bankCount, dedupeBuiltIns, filterBankByTitle } from './questionSearch';
import { AddedBy, Preview } from './Preview';
import { ANSWER_TYPES, newSession, QuestionForm, questionSession, useEditors, type EditorSlot } from './QuestionForm';

type Data = { courses: Course[]; questions: SavedQuestion[] };
type State = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; data: Data };
type View = 'all' | 'mine';

export const SHARING = 'All teachers can see and use every question. Only the teacher who added a question can change or delete it.';

/** What kind of question this is, in words. Question type codes are never shown. */
export function questionKind(q: QuestionDef): string {
  if (q.kind === 'generated') {
    const t = TEMPLATES.find((x) => x.id === q.templateId);
    return t ? `Changing values · ${t.title}` : 'Changing values';
  }
  return `Fixed · ${ANSWER_TYPES.find((t) => t.id === q.fixed.answerType)?.label ?? ''}`;
}

/**
 * Questions > Question bank and Add question. The bank shows every teacher's questions and the built-in ones
 * (All questions), or only the signed-in teacher's (My questions), by course and section. The open forms are
 * kept by App (see QuestionForm).
 */
export function Questions({ person, page }: TeacherPageProps & { page: 'questions' | 'add' }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [note, setNote] = useState<Note | null>(null);
  const [open, setOpen] = useState<string | null>(null); // the question whose preview is shown
  const [confirm, setConfirm] = useState<BankQuestion | null>(null);
  const [view, setView] = useState<View>('all');
  const [courseFilter, setCourseFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const previewBtns = useRef(new Map<string, HTMLButtonElement>());
  const [discard, setDiscard] = useState<(() => void) | null>(null); // waits for "Discard changes"

  const run = useRef(0);
  const statusRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formSlot = useRef<HTMLDivElement>(null);
  const formFocus = useRef(false);
  const checkError = useErrorCheck();
  const { editors, update } = useEditors();
  const slot: EditorSlot = page;
  const editor = editors[slot];

  const load = async (quiet = false) => {
    const n = ++run.current;
    if (!quiet) setState({ kind: 'loading' });
    else setRefreshing(true);
    try {
      const [courses, questions] = await Promise.all([listCourses(), listBank()]);
      if (n === run.current) setState({ kind: 'ready', data: { courses, questions } });
    } catch (e) {
      if (n !== run.current) return;
      const error = checkError(e);
      // A quiet refresh that fails keeps the list on screen and says so in a note.
      if (quiet && state.kind === 'ready') setNote({ text: error.message, error: true });
      else setState({ kind: 'error', error });
    } finally {
      if (n === run.current) setRefreshing(false);
    }
  };
  useEffect(() => {
    setNote(null);
    void load(state.kind === 'ready');
  }, [person.uid, page]);

  const courses = state.kind === 'ready' ? state.data.courses : [];
  const questions = state.kind === 'ready' ? state.data.questions : [];
  const hasCourse = courses.some((c) => c.active);

  // Add question always has a form: a new one when none is open.
  useEffect(() => {
    if (page === 'add' && !editors.add && state.kind === 'ready' && hasCourse) update('add', () => newSession(courses));
  }, [page, editors.add, state.kind, hasCourse]);

  /** Runs `action`, which replaces or closes the open form, after asking first if the form has unsaved changes. */
  const leaveForm = (action: () => void) => {
    if (editor?.dirty) setDiscard(() => action);
    else action();
  };
  // Focus moves to a newly opened form in a layout effect, before the page paints.
  const focusForm = () => { formFocus.current = true; };
  useLayoutEffect(() => {
    if (!formFocus.current || !editor) return;
    formFocus.current = false;
    formSlot.current?.querySelector<HTMLElement>('input, select, textarea')?.focus();
  }, [editor?.form.id]);
  const openForm = (make: () => ReturnType<typeof newSession>) => leaveForm(() => {
    setNote(null);
    update('questions', make);
    focusForm();
  });
  const closeForm = () => leaveForm(() => {
    update('questions', () => null);
    headingRef.current?.focus();
  });
  const newForm = () => leaveForm(() => {
    update('add', () => newSession(courses));
    focusForm();
  });
  const discardDialog = discard && (
    <Dialog title="Discard your changes?" confirmLabel="Discard changes" confirmVariant="danger" onCancel={() => setDiscard(null)}
      onConfirm={() => { setDiscard(null); discard(); }}>
      <p>The question has changes that are not saved. They will be lost.</p>
    </Dialog>
  );
  const remove = async (q: BankQuestion) => {
    setConfirm(null);
    setNote(null);
    try {
      await deleteQuestion(q.id);
      setNote({ text: 'The question was deleted.', error: false });
      if (editors.questions?.form.id === q.id) update('questions', () => null);
      setOpen(null);
    } catch (e) {
      setNote({ text: checkError(e).message, error: true });
    }
    statusRef.current?.focus(); // the Delete button is gone or covered
    await load(true);
  };

  const form = editor && (
    <div ref={formSlot}>
      <QuestionForm
        key={editor.form.id}
        session={editor}
        update={(fn) => update(slot, (s) => (s ? fn(s) : s))}
        teacherId={person.uid}
        teacherName={person.name}
        onSaved={() => void load(true)}
        {...(page === 'add' ? { onNew: newForm } : { onClose: closeForm })}
      />
    </div>
  );
  const problem = state.kind === 'error' && (
    <section class="panel stack">
      <p role="alert" class="message error"><Icon name="alert" /><span>{state.error.message}</span></p>
      <div class="row"><button type="button" class="btn" onClick={() => void load()}>Try again</button></div>
    </section>
  );

  if (page === 'add') {
    return (
      <div class="stack">
        <p class="soft small">{SHARING}</p>
        {form}
        {!editor && state.kind === 'loading' && <section class="panel"><p class="soft">Loading courses…</p></section>}
        {!editor && problem}
        {!editor && state.kind === 'ready' && !hasCourse && (
          <section class="panel"><p class="soft">There are no courses for new questions yet. Ask the site owner to add a course.</p></section>
        )}
        {discardDialog}
      </div>
    );
  }

  const grouped = groupBank(courses, questions, {
    ...(courseFilter ? { courseId: courseFilter } : {}),
    ...(courseFilter && sectionFilter ? { sectionId: sectionFilter } : {}),
    ...(view === 'mine' ? { teacherId: person.uid } : {}),
  });
  // With every course shown, a built-in question (in 221 and 212) appears once, with its course chips.
  const deduped = courseFilter === '' ? dedupeBuiltIns(grouped) : { groups: grouped, coursesById: new Map<string, string[]>() };
  const groups = filterBankByTitle(deduped.groups, search);
  const shownCount = bankCount(groups);
  const filtered = courseFilter !== '' || search.trim() !== '';
  const hasMine = questions.some((q) => q.teacherId === person.uid);
  const filterCourse = courses.find((c) => c.id === courseFilter);
  const heading = view === 'all' ? 'All questions' : 'My questions';
  const key = (q: BankQuestion) => `${q.courseId}/${q.id}`; // a built-in question is listed in each of its courses
  const hidePreview = (k: string) => {
    setOpen(null);
    requestAnimationFrame(() => previewBtns.current.get(k)?.focus());
  };
  const previewButton = (k: string, title: string) => (
    <button type="button" class="btn alt small-btn" aria-expanded={open === k} aria-label={`${open === k ? 'Hide preview' : 'Preview'}: ${title}`}
      ref={(el) => { if (el) previewBtns.current.set(k, el); else previewBtns.current.delete(k); }}
      onClick={() => (open === k ? hidePreview(k) : setOpen(k))}>
      {open === k ? 'Hide preview' : 'Preview'}
    </button>
  );
  const duplicate = (bq: BankQuestion) => {
    const into = courses.some((c) => c.id === bq.courseId && c.active) ? bq.courseId : undefined;
    openForm(() => questionSession(bq.question, bq.builtIn ? into : bq.courseId, courses, 'duplicate', bq.teacherId === person.uid));
  };
  const row = (bq: BankQuestion) => {
    const q = bq.question;
    const author = bankAuthor(bq, person.uid);
    const k = key(bq);
    const inCourses = bq.builtIn ? deduped.coursesById.get(bq.id) : undefined;
    return (
      <li key={k} class="stack tight">
        <h5 dir="auto">{q.title}</h5>
        <span class="chip">{questionKind(q)}</span>
        <LevelChip question={q} />
        <AddedBy author={author} />
        {inCourses && inCourses.length > 1 && (
          <span class="chip" aria-label={`In courses ${inCourses.join(' and ')}`}>{inCourses.join(' + ')}</span>
        )}
        <div class="row">
          {previewButton(k, q.title)}
          {author.kind === 'you' && (
            <button type="button" class="btn alt small-btn" aria-label={`Edit: ${q.title}`}
              onClick={() => openForm(() => questionSession(q, bq.courseId, courses, 'edit'))}>Edit</button>
          )}
          <button type="button" class="btn alt small-btn" aria-label={`Duplicate: ${q.title}`} disabled={state.kind !== 'ready' || !hasCourse}
            onClick={() => duplicate(bq)}>Duplicate</button>
          {author.kind === 'you' && (
            <button type="button" class="btn danger small-btn" aria-label={`Delete: ${q.title}`} onClick={() => setConfirm(bq)}>Delete</button>
          )}
        </div>
        {open === k && <Preview question={q} author={author} onHide={() => hidePreview(k)} />}
      </li>
    );
  };

  return (
    <div class="stack">
      <div class="row between">
        <a class="btn" href="#add">Add question</a>
        <span class="row">
          {refreshing && <span class="small soft" role="status">Updating…</span>}
          <button type="button" class="btn alt small-btn" disabled={refreshing} onClick={() => { setNote(null); void load(true); }}>
            <Icon name="refresh" /> Refresh
          </button>
        </span>
      </div>
      <LiveMessages note={note} focusRef={statusRef} />
      {form}
      {problem}
      <section class="panel stack bank" aria-labelledby="bank-questions">
        <h2 id="bank-questions" tabIndex={-1} ref={headingRef}>{state.kind === 'ready' ? `${heading} (${shownCount})` : heading}</h2>
        <p class="small soft">{SHARING}</p>
        <div class="form-grid">
          <div class="stack tight">
            <label for="bank-search">Search questions</label>
            <input id="bank-search" type="text" dir="auto" value={search} placeholder="Type part of a question title"
              onInput={(e) => { setSearch(e.currentTarget.value); setOpen(null); }} />
          </div>
          <div class="stack tight">
            <label for="bank-view">Show</label>
            <select id="bank-view" value={view} onChange={(e) => { setView(e.currentTarget.value as View); setOpen(null); }}>
              <option value="all">All questions</option>
              <option value="mine">My questions</option>
            </select>
          </div>
          <div class="stack tight">
            <label for="bank-course">Course</label>
            <select id="bank-course" value={courseFilter} onChange={(e) => { setCourseFilter(e.currentTarget.value); setSectionFilter(''); setOpen(null); }}>
              <option value="">All courses</option>
              {courses.map((c) => <option key={c.id} value={c.id} dir="auto">{c.name}</option>)}
            </select>
          </div>
          <div class="stack tight">
            <label for="bank-section">Section</label>
            <select id="bank-section" value={sectionFilter} disabled={!filterCourse} aria-describedby={filterCourse ? undefined : 'bank-section-hint'}
              onChange={(e) => { setSectionFilter(e.currentTarget.value); setOpen(null); }}>
              <option value="">All sections</option>
              {(filterCourse?.sections ?? []).map((x) => <option key={x.id} value={x.id} dir="auto">{x.title}</option>)}
            </select>
            {!filterCourse && <span id="bank-section-hint" class="small soft">Choose a course first.</span>}
          </div>
        </div>
        {filtered && (
          <div class="row">
            <button type="button" class="btn alt small-btn" onClick={() => { setSearch(''); setCourseFilter(''); setSectionFilter(''); setOpen(null); }}>Clear filters</button>
          </div>
        )}
        {state.kind === 'loading' && <p class="soft">Loading the questions…</p>}
        {state.kind === 'ready' && view === 'mine' && !hasMine && (
          <p class="soft">You have no questions yet. Add one, or duplicate one from All questions.</p>
        )}
        {state.kind === 'ready' && groups.length === 0 && (view === 'all' || hasMine) && (
          <p class="soft">{filtered ? 'No questions match these filters.' : 'There are no questions yet.'}</p>
        )}
        {groups.map((c) => (
          <div key={c.id} class="stack">
            <h3 dir="auto">{c.name}</h3>
            {c.sections.map((sec) => (
              <div key={sec.id} class="stack tight">
                <div class="row">
                  <h4 class="small-title" dir="auto">{sec.title}</h4>
                  <span class="chip">{sec.questions.length} {sec.questions.length === 1 ? 'question' : 'questions'}</span>
                </div>
                <ul class="card-list" aria-label={`${c.name}: ${sec.title}`}>{sec.questions.map(row)}</ul>
              </div>
            ))}
          </div>
        ))}
      </section>
      {confirm && (
        <Dialog title="Delete this question?" confirmLabel="Delete question" confirmVariant="danger" onCancel={() => setConfirm(null)} onConfirm={() => void remove(confirm)}>
          <p dir="auto"><strong>{confirm.question.title}</strong></p>
          <p>This cannot be undone. Quiz links that already use it keep their own copy.</p>
        </Dialog>
      )}
      {discardDialog}
    </div>
  );
}
