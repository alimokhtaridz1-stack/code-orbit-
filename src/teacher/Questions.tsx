import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { AppError } from '../data/errors';
import { deleteQuestion, listCourses, listQuestions, type SavedQuestion } from '../data/teacher';
import { builtInQuestions, type QuestionDef } from '../quiz/content';
import type { Course } from '../quiz/courses';
import { TEMPLATES } from '../quiz/templates/registry';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { useErrorCheck, type TeacherPageProps } from './access';
import { LiveMessages, type Note } from './LiveMessages';
import { Preview } from './Preview';
import { ANSWER_TYPES, newSession, QuestionForm, questionSession, useEditors, type EditorSlot } from './QuestionForm';

type Data = { courses: Course[]; questions: SavedQuestion[] };
type State = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; data: Data };

/** The built-in questions are the same in courses 221 and 212. */
const BUILT_IN: readonly QuestionDef[] = builtInQuestions('221');

/** What kind of question this is, in words. */
export function questionKind(q: QuestionDef): string {
  if (q.kind === 'generated') {
    const t = TEMPLATES.find((x) => x.id === q.templateId);
    return `Changing values: ${q.templateId}${t ? ` ${t.title}` : ''}`;
  }
  return `Fixed: ${ANSWER_TYPES.find((t) => t.id === q.fixed.answerType)?.label ?? ''}`;
}

/** Questions > My questions and Add question. The open forms are kept by App (see QuestionForm). */
export function Questions({ person, page }: TeacherPageProps & { page: 'questions' | 'add' }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [note, setNote] = useState<Note | null>(null);
  const [open, setOpen] = useState<string | null>(null); // the question whose preview is shown
  const [confirm, setConfirm] = useState<SavedQuestion | null>(null);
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
    try {
      const [courses, questions] = await Promise.all([listCourses(), listQuestions(person.uid)]);
      if (n === run.current) setState({ kind: 'ready', data: { courses, questions } });
    } catch (e) {
      if (n === run.current) setState({ kind: 'error', error: checkError(e) });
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
    <Dialog title="Discard your changes?" confirmLabel="Discard changes" onCancel={() => setDiscard(null)}
      onConfirm={() => { setDiscard(null); discard(); }}>
      <p>The question has changes that are not saved. They will be lost.</p>
    </Dialog>
  );
  const remove = async (q: SavedQuestion) => {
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
        onSaved={() => void load(true)}
        {...(page === 'add' ? { onNew: newForm } : { onClose: closeForm })}
      />
    </div>
  );
  const problem = state.kind === 'error' && (
    <section class="panel stack">
      <p role="alert" class="message error">{state.error.message}</p>
      <div class="row"><button type="button" class="btn" onClick={() => void load()}>Try again</button></div>
    </section>
  );

  if (page === 'add') {
    return (
      <div class="stack">
        <p class="soft small">
          Each question belongs to one course and section. Other teachers cannot browse your questions, but anyone with an open quiz link can load that quiz&apos;s questions and answers.
        </p>
        {form}
        {!editor && state.kind === 'loading' && <section class="panel"><p class="soft">Loading courses...</p></section>}
        {!editor && problem}
        {!editor && state.kind === 'ready' && !hasCourse && (
          <section class="panel"><p class="soft">There are no courses for new questions yet. Ask the owner to add a course.</p></section>
        )}
        {discardDialog}
      </div>
    );
  }

  const courseName = (id: string) => courses.find((c) => c.id === id)?.name ?? id;
  const sectionName = (courseId: string, sectionId: string) =>
    courses.find((c) => c.id === courseId)?.sections.find((s) => s.id === sectionId)?.title ?? sectionId;
  const previewButton = (id: string, title: string) => (
    <button type="button" class="btn alt small-btn" aria-expanded={open === id} aria-label={`${open === id ? 'Hide preview' : 'Preview'}: ${title}`}
      onClick={() => setOpen(open === id ? null : id)}>
      {open === id ? 'Hide preview' : 'Preview'}
    </button>
  );

  return (
    <div class="stack">
      <div class="row between">
        <a class="btn" href="#add">Add question</a>
        <button type="button" class="btn alt small-btn" onClick={() => { setNote(null); void load(); }}>
          <Icon name="refresh" /> Refresh
        </button>
      </div>
      <LiveMessages note={note} focusRef={statusRef} />
      {form}
      {problem}
      <section class="panel stack" aria-labelledby="my-questions">
        <h2 id="my-questions" tabIndex={-1} ref={headingRef}>My questions</h2>
        {state.kind === 'loading' && <p class="soft">Loading your questions...</p>}
        {state.kind === 'ready' && questions.length === 0 && (
          <p class="soft">You have no questions yet. Add one, or duplicate a built-in question below.</p>
        )}
        {questions.length > 0 && (
          <ul class="card-list">
            {questions.map((sq) => {
              const q = sq.question;
              return (
                <li key={sq.id} class="stack tight">
                  <h3 dir="auto">{q.title}</h3>
                  <span class="small soft">{questionKind(q)}</span>
                  <span class="small soft"><bdi>{courseName(sq.courseId)}</bdi> / <bdi>{sectionName(sq.courseId, q.sectionId)}</bdi></span>
                  <div class="row">
                    {previewButton(sq.id, q.title)}
                    <button type="button" class="btn alt small-btn" aria-label={`Edit: ${q.title}`}
                      onClick={() => openForm(() => questionSession(q, sq.courseId, courses, 'edit'))}>Edit</button>
                    <button type="button" class="btn alt small-btn" aria-label={`Duplicate: ${q.title}`}
                      onClick={() => openForm(() => questionSession(q, sq.courseId, courses, 'duplicate'))}>Duplicate</button>
                    <button type="button" class="btn alt small-btn" aria-label={`Delete: ${q.title}`} onClick={() => setConfirm(sq)}>Delete</button>
                  </div>
                  {open === sq.id && <Preview question={q} />}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section class="panel stack" aria-labelledby="built-in-questions">
        <h2 id="built-in-questions">Built-in questions</h2>
        <p class="small soft">Courses 221 and 212 have these. You cannot change them, but you can duplicate one and change the copy.</p>
        <ul class="item-list built-in-list">
          {BUILT_IN.map((q) => q.kind === 'generated' && (
            <li key={q.id}>
              <span class="grow"><span class="chip">{q.templateId}</span> {q.title}</span>
              {previewButton(q.id, q.title)}
              <button type="button" class="btn alt small-btn" aria-label={`Duplicate: ${q.title}`} disabled={state.kind !== 'ready' || !hasCourse}
                onClick={() => openForm(() => questionSession(q, undefined, courses, 'duplicate'))}>Duplicate</button>
              {open === q.id && <div class="full"><Preview question={q} /></div>}
            </li>
          ))}
        </ul>
      </section>
      {confirm && (
        <Dialog title="Delete this question?" confirmLabel="Delete question" onCancel={() => setConfirm(null)} onConfirm={() => void remove(confirm)}>
          <p dir="auto"><strong>{confirm.question.title}</strong></p>
          <p>This cannot be undone. Quiz links that already use it keep their own copy.</p>
        </Dialog>
      )}
      {discardDialog}
    </div>
  );
}
