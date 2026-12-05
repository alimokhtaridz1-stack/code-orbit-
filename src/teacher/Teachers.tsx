import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppError } from '../data/errors';
import {
  approveTeacher, closeQuiz, listAllQuizzes, listRequests, listTeachers, rejectRequest, removeTeacher,
  type Teacher, type TeacherRequest,
} from '../data/owner';
import type { QuizSummary } from '../data/quizDoc';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { useErrorCheck, when, type TeacherPageProps } from './access';
import { LiveMessages, type Note } from './LiveMessages';
import { CLOSE_NOTE } from './QuizActions';

export const REMOVE_WARNING = 'Their access ends now. Their questions, quizzes and results are kept. If they know the teacher code, change it.';
/** approvedBy on a teacher record the teacher code made (functions/src/teacherCode.ts); the owner's has their user ID. */
export const BY_CODE = 'invite-code';

type Data = { requests: TeacherRequest[]; teachers: Teacher[]; quizzes: QuizSummary[] };
type State = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; data: Data };
type Confirm =
  | { kind: 'approve'; request: TeacherRequest }
  | { kind: 'reject'; request: TeacherRequest }
  | { kind: 'remove'; teacher: Teacher; quizzes: QuizSummary[] }
  | { kind: 'close'; quiz: QuizSummary };

/** Settings > Teachers (owner only): access requests, teachers, and closing their links. No questions or results. */
export function Teachers({ person }: TeacherPageProps) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [note, setNote] = useState<Note | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useRef(0);
  const statusRef = useRef<HTMLDivElement>(null);
  const checkError = useErrorCheck();

  /** `quiet` keeps the lists on screen while loading (after a change). */
  const load = async (quiet = false) => {
    const n = ++run.current;
    if (!quiet) setState({ kind: 'loading' });
    try {
      const [requests, teachers, quizzes] = await Promise.all([listRequests(), listTeachers(), listAllQuizzes()]);
      if (n === run.current) setState({ kind: 'ready', data: { requests, teachers, quizzes } });
    } catch (e) {
      if (n === run.current) setState({ kind: 'error', error: checkError(e) });
    }
  };
  useEffect(() => {
    void load();
  }, []);

  /** Runs a change; the message shows only after Firebase confirms it. */
  const change = async (fn: () => Promise<void>, done: ComponentChildren) => {
    setConfirm(null);
    setBusy(true);
    setNote(null);
    try {
      await fn();
      setNote({ text: done, error: false });
      await load(true);
    } catch (e) {
      setNote({ text: checkError(e).message, error: true });
      await load(true);
    } finally {
      setBusy(false);
      // The button that started the change may be gone, so focus moves to the message.
      statusRef.current?.focus();
    }
  };

  const top = (
    <div class="row end">
      <button type="button" class="btn alt small-btn" onClick={() => { setNote(null); void load(); }}>
        <Icon name="refresh" /> Refresh
      </button>
    </div>
  );
  const message = <LiveMessages note={note} focusRef={statusRef} />;

  if (state.kind !== 'ready') {
    return (
      <div class="stack">
        {top}
        {message}
        <section class="panel stack">
          {state.kind === 'loading' ? <p class="soft">Loading teachers…</p> : (
            <>
              <p role="alert" class="message error"><Icon name="alert" /><span>{state.error.message}</span></p>
              <div class="row"><button type="button" class="btn" onClick={() => void load()}>Try again</button></div>
            </>
          )}
        </section>
      </div>
    );
  }

  const { requests, teachers, quizzes } = state.data;
  const teacherIds = new Set(teachers.map((t) => t.uid));
  const quizzesOf = (uid: string) => quizzes.filter((q) => q.teacherId === uid);
  const others = new Map<string, QuizSummary[]>();
  for (const q of quizzes) {
    if (teacherIds.has(q.teacherId) || q.teacherId === person.uid) continue;
    others.set(q.teacherId, [...(others.get(q.teacherId) ?? []), q]);
  }
  const quizList = (list: QuizSummary[]) => list.length === 0 ? <p class="soft small">No quizzes.</p> : (
    <ul class="item-list">
      {list.map((q) => (
        <li key={q.id}>
          <span class="grow" dir="auto">{q.name}</span>
          <span class={`chip ${q.status}`}>{q.status === 'open' ? 'Open' : 'Closed'}</span>
          {q.status === 'open' && (
            <button type="button" class="btn danger-alt small-btn" disabled={busy} aria-label={`Close link: ${q.name}`}
              onClick={() => setConfirm({ kind: 'close', quiz: q })}>
              Close link
            </button>
          )}
        </li>
      ))}
    </ul>
  );
  const quizDetails = (list: QuizSummary[]) => {
    const openCount = list.filter((q) => q.status === 'open').length;
    return (
      <details class="teacher-quizzes">
        <summary>{list.length} {list.length === 1 ? 'quiz' : 'quizzes'} · {openCount} open</summary>
        {quizList(list)}
      </details>
    );
  };

  return (
    <div class="stack">
      {message}
      <section class="panel stack" aria-labelledby="requests-title">
        <div class="row between">
          <h2 id="requests-title">Access requests</h2>
          <button type="button" class="btn alt small-btn" onClick={() => { setNote(null); void load(); }}>
            <Icon name="refresh" /> Refresh
          </button>
        </div>
        {requests.length === 0 ? <p class="soft">No access requests.</p> : (
          <ul class="card-list">
            {requests.map((r) => (
              <li key={r.uid} class="stack tight">
                <h3 dir="auto">{r.name}</h3>
                <span class="soft" dir="auto">{r.email}</span>
                <span class="small soft">Asked {when(r.createdAt)}</span>
                <div class="row">
                  <button type="button" class="btn small-btn" disabled={busy} onClick={() => setConfirm({ kind: 'approve', request: r })}>
                    Approve
                  </button>
                  <button type="button" class="btn danger-alt small-btn" disabled={busy} onClick={() => setConfirm({ kind: 'reject', request: r })}>
                    Reject
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section class="panel stack" aria-labelledby="teachers-title">
        <h2 id="teachers-title">Teachers</h2>
        {teachers.length === 0 ? <p class="soft">No teachers yet. Approve an access request to add one.</p> : (
          <ul class="card-list">
            {teachers.map((t) => (
              <li key={t.uid} class="stack tight">
                <h3 dir="auto">{t.name}</h3>
                <span class="soft" dir="auto">{t.email}</span>
                <span class="small soft">{t.approvedBy === BY_CODE ? 'Approved with the code' : 'Approved'} {when(t.approvedAt)}</span>
                <h3 class="small-title">Quizzes</h3>
                {quizDetails(quizzesOf(t.uid))}
                <div class="row">
                  <button type="button" class="btn danger-alt small-btn" disabled={busy}
                    onClick={() => setConfirm({ kind: 'remove', teacher: t, quizzes: quizzesOf(t.uid) })}>
                    Remove teacher
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {others.size > 0 && (
        <section class="panel stack" aria-labelledby="others-title">
          <h2 id="others-title">Quizzes of removed teachers</h2>
          <p class="soft small">
            Their links stay open until you close them.
          </p>
          <ul class="card-list">
            {[...others].map(([uid, list]) => (
              <li key={uid} class="stack tight">
                <span class="chip bad">Removed</span>
                <span class="small soft">User ID: <code>{uid}</code></span>
                {quizDetails(list)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {confirm?.kind === 'approve' && (
        <Dialog title="Approve this teacher?" confirmLabel="Approve" onCancel={() => setConfirm(null)}
          onConfirm={() => void change(() => approveTeacher(confirm.request.uid, person.uid), <><bdi>{confirm.request.name}</bdi> can now use the teacher pages.</>)}>
          <p>Approve <bdi>{confirm.request.name}</bdi> (<bdi>{confirm.request.email}</bdi>)? They will be able to use the teacher pages.</p>
        </Dialog>
      )}
      {confirm?.kind === 'reject' && (
        <Dialog title="Reject this request?" confirmLabel="Reject request" confirmVariant="danger" onCancel={() => setConfirm(null)}
          onConfirm={() => void change(() => rejectRequest(confirm.request.uid), 'The request was rejected.')}>
          <p><bdi>{confirm.request.name}</bdi> (<bdi>{confirm.request.email}</bdi>) will not get access. They can ask again.</p>
        </Dialog>
      )}
      {confirm?.kind === 'remove' && (
        <Dialog title="Remove this teacher?" confirmLabel="Remove teacher" confirmVariant="danger" onCancel={() => setConfirm(null)}
          onConfirm={() => void change(() => removeTeacher(confirm.teacher.uid, person.uid), <><bdi>{confirm.teacher.name}</bdi> was removed.</>)}>
          <p><bdi>{confirm.teacher.name}</bdi> (<bdi>{confirm.teacher.email}</bdi>)</p>
          <p class="message">{REMOVE_WARNING}</p>
          <h3 class="small-title">Their quizzes</h3>
          {confirm.quizzes.length === 0 ? <p class="soft">They have no quizzes.</p> : (
            <ul class="plain-list">
              {confirm.quizzes.map((q) => (
                <li key={q.id}><bdi>{q.name}</bdi>: {q.status === 'open' ? 'Open' : 'Closed'}</li>
              ))}
            </ul>
          )}
        </Dialog>
      )}
      {confirm?.kind === 'close' && (
        <Dialog title="Close this link?" confirmLabel="Close link" confirmVariant="danger" onCancel={() => setConfirm(null)}
          onConfirm={() => void change(() => closeQuiz(confirm.quiz.id), 'The link was closed.')}>
          <p dir="auto"><strong>{confirm.quiz.name}</strong></p>
          <p>{CLOSE_NOTE}</p>
        </Dialog>
      )}
    </div>
  );
}

