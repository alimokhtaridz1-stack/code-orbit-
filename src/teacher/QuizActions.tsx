import { useEffect, useId, useRef, useState } from 'preact/hooks';
import {
  deleteQuiz, getPublicQuiz, getQuiz, renameQuiz, setQuizStatus, updateQuizSettings,
  type PublicQuiz, type Quiz, type QuizPatch, type QuizSummary,
} from '../data/teacher';
import { TRY_LIMITS, type QuizSettings } from '../quiz/settings';
import { LIMITS, textLength } from '../quiz/validate';
import { Dialog } from '../ui/Dialog';
import { useErrorCheck, when } from './access';
import { deleteStoppedNote } from './changeNotes';
import { quizLink } from './linkForm';
import { LiveMessages, type Note } from './LiveMessages';

export const COPIED = 'Link copied.';
export const COPY_FAILED = 'Could not copy the link. It is selected: copy it with your keyboard or menu.';
export const LABEL_HINT = "Students can see this. Don't use students' names.";
export const TRY_LIMIT_HINT = 'Students can get around this by changing device or nickname.';
export const PRACTICE_HINT = 'Students see right or wrong and the correct answer after each question. Use for practice, not exam-style tries.';
export const RANKING_HINT = 'Students see the top 10 nicknames and star counts for this link. Ask students not to use real names.';
export const SHUFFLE_HINT = 'Each try mixes the questions inside each section, and the choices.';
export const ANSWERS_HINT = 'After finishing, students see the correct answers and explanations.';
/** Closing a link: the same words for the teacher and the owner. */
export const CLOSE_NOTE = 'Students cannot start new tries. Tries already started can still be finished.';
export const DELETED = 'The quiz and its results were deleted.';

export const tryLimitLabel = (n: QuizSettings['tryLimit']): string => (n === 0 ? 'Unlimited' : n === 1 ? '1 try' : `${n} tries`);

/** Copies the link. If the browser refuses, `select` selects the link text so the teacher can copy it by hand. */
export async function copyLink(link: string, select: () => void): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(link);
    return true;
  } catch {
    select();
    return false;
  }
}

/** What changed, so the page can load its list again (and say when a quiz is gone). */
export type QuizChange = 'renamed' | 'status' | 'settings' | 'deleted';

type Panel = null | 'rename' | 'settings';
type Editable = Pick<PublicQuiz, 'tryLimit' | 'shuffle' | 'showAnswers' | 'practiceMode' | 'ranking'>;
type SettingsState = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; quiz: PublicQuiz; edit: Editable };

/**
 * The actions of one quiz link: its address with Copy link, Rename, Close or Reopen (closing asks first), Settings
 * (what may change after creating), Duplicate (loads the saved questions for the Create link form) and Delete
 * (asks first; closes the link, deletes the results in groups, then the quiz; if it stops partway it says so
 * and offers to continue). `quiz` is the summary, or a whole Quiz (Results uses this too). `locked` turns the
 * actions off while the page makes another change (Results, while merging or deleting tries).
 */
export function QuizActions({ quiz, onChanged, onDuplicate, locked = false }: {
  quiz: QuizSummary; onChanged: (change: QuizChange) => void; onDuplicate: (quiz: Quiz) => void; locked?: boolean;
}) {
  const [note, setNote] = useState<Note | null>(null);
  const [working, setBusy] = useState(false);
  const busy = working || locked;
  const [panel, setPanel] = useState<Panel>(null);
  const [confirm, setConfirm] = useState<null | 'close' | 'delete'>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [incomplete, setIncomplete] = useState(false);
  const [newName, setNewName] = useState(quiz.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const [settings, setSettings] = useState<SettingsState>({ kind: 'loading' });
  const linkRef = useRef<HTMLSpanElement>(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const settingsRef = useRef<HTMLFormElement>(null);
  const checkError = useErrorCheck();
  const u = useId();
  const link = quizLink(quiz.id, window.location.href);
  const closed = quiz.status === 'closed';
  const named = (action: string) => `${action}: ${quiz.name}`;

  // An opened panel gets the focus: the name field, or the settings form.
  useEffect(() => {
    if (panel === 'rename') nameRef.current?.focus();
    else if (panel === 'settings') settingsRef.current?.focus();
  }, [panel]);

  const say = (text: string, error = false, focus = true) => {
    setNote({ text, error });
    if (focus) noteRef.current?.focus();
  };
  /** Runs one change, with the buttons locked until Firebase answers. */
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try {
      await work();
    } catch (e) {
      say(checkError(e).message, true);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    const ok = await copyLink(link, () => {
      const el = linkRef.current;
      const sel = window.getSelection();
      if (!el || !sel) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
    });
    setNote({ text: ok ? COPIED : COPY_FAILED, error: !ok });
  };

  const saveName = (e: Event) => {
    e.preventDefault();
    const name = newName.trim();
    if (textLength(name) < 1 || textLength(name) > LIMITS.titleLength) {
      setNameError(`The quiz name must have 1-${LIMITS.titleLength} characters.`);
      return;
    }
    setNameError(null);
    void run(async () => {
      await renameQuiz(quiz.id, name);
      setPanel(null);
      say('The quiz was renamed.');
      onChanged('renamed');
    });
  };

  const setStatus = (status: 'open' | 'closed') => {
    setConfirm(null);
    void run(async () => {
      await setQuizStatus(quiz.id, status);
      say(status === 'closed' ? 'The link was closed. Students cannot start it now.' : 'The link was opened again.');
      onChanged('status');
    });
  };

  const openSettings = async () => {
    if (panel === 'settings') { setPanel(null); return; }
    setPanel('settings');
    setSettings({ kind: 'loading' });
    try {
      const q = await getPublicQuiz(quiz.id);
      setSettings({ kind: 'ready', quiz: q, edit: { tryLimit: q.tryLimit, shuffle: q.shuffle, showAnswers: q.showAnswers, practiceMode: q.practiceMode, ranking: q.ranking } });
    } catch (e) {
      setSettings({ kind: 'error', message: checkError(e).message });
    }
  };
  const saveSettings = (e: Event) => {
    e.preventDefault();
    if (settings.kind !== 'ready') return;
    const patch: QuizPatch = {};
    for (const k of ['tryLimit', 'shuffle', 'showAnswers', 'practiceMode', 'ranking'] as const) {
      if (settings.edit[k] !== settings.quiz[k]) (patch as Record<string, unknown>)[k] = settings.edit[k];
    }
    void run(async () => {
      await updateQuizSettings(quiz.id, patch);
      setSettings({ ...settings, quiz: { ...settings.quiz, ...settings.edit } });
      setPanel(null);
      say('The settings were saved.');
      onChanged('settings');
    });
  };
  const edit = (change: Partial<Editable>) => {
    if (settings.kind === 'ready') setSettings({ ...settings, edit: { ...settings.edit, ...change } });
  };

  const duplicate = () => void run(async () => {
    const full = await getQuiz(quiz.id);
    onDuplicate(full);
  });

  const remove = () => {
    setConfirm(null);
    if (busy) return;
    setBusy(true);
    setNote(null);
    setProgress('Deleting...');
    noteRef.current?.focus();
    // A closed link, or one an earlier delete closed (Continue deleting), may already have lost results.
    let closed = quiz.status === 'closed' || incomplete;
    void (async () => {
      try {
        await deleteQuiz(quiz.id, quiz.teacherId, (done, total) => {
          setProgress(`Deleting... ${done} of ${total} results deleted.`);
        }, () => { closed = true; });
        setProgress(null);
        onChanged('deleted');
      } catch (e) {
        setProgress(null);
        const err = checkError(e);
        // Continue deleting is offered only once the link is closed; before that, Delete starts again.
        if (closed) setIncomplete(true);
        say(deleteStoppedNote({ closed, kind: err.kind }, err.message), true);
        if (closed) onChanged('status');
      } finally {
        setBusy(false);
      }
    })();
  };

  const check = (id: string, label: string, value: boolean, set: (v: boolean) => void, hint: string) => (
    <div class="stack tight">
      <label class="row check" for={id}>
        <input id={id} type="checkbox" checked={value} aria-describedby={`${id}-hint`} onChange={(e) => set(e.currentTarget.checked)} />
        {label}
      </label>
      <p id={`${id}-hint`} class="small soft">{hint}</p>
    </div>
  );

  return (
    <div class="stack tight quiz-actions">
      <p class="link-line small"><span class="link-text" ref={linkRef}>{link}</span></p>
      <div class="row action-row">
        <button type="button" class="btn alt small-btn" aria-label={named('Copy link')} onClick={() => void copy()}>Copy link</button>
        <button type="button" class="btn alt small-btn" aria-label={named('Rename')} aria-expanded={panel === 'rename'} disabled={busy}
          onClick={() => { setNewName(quiz.name); setNameError(null); setPanel(panel === 'rename' ? null : 'rename'); }}>Rename</button>
        {closed ? (
          <button type="button" class="btn alt small-btn" aria-label={named('Reopen link')} disabled={busy} onClick={() => setStatus('open')}>Reopen link</button>
        ) : (
          <button type="button" class="btn alt small-btn" aria-label={named('Close link')} disabled={busy} onClick={() => setConfirm('close')}>Close link</button>
        )}
        <button type="button" class="btn alt small-btn" aria-label={named('Settings')} aria-expanded={panel === 'settings'} disabled={busy}
          onClick={() => void openSettings()}>Settings</button>
        <button type="button" class="btn alt small-btn" aria-label={named('Duplicate')} disabled={busy} onClick={duplicate}>Duplicate</button>
        {incomplete ? (
          <button type="button" class="btn small-btn" aria-label={named('Continue deleting')} disabled={busy} onClick={remove}>Continue deleting</button>
        ) : (
          <button type="button" class="btn alt small-btn" aria-label={named('Delete')} disabled={busy} onClick={() => setConfirm('delete')}>Delete</button>
        )}
      </div>
      {progress && <p class="small soft" role="status">{progress}</p>}
      <LiveMessages note={note} focusRef={noteRef} />

      {panel === 'rename' && (
        <form class="stack tight inline-form" onSubmit={saveName}>
          <label for={`${u}-name`}>New name</label>
          <input id={`${u}-name`} ref={nameRef} type="text" value={newName} dir="auto" disabled={busy} maxLength={200}
            aria-invalid={nameError ? 'true' : undefined} aria-describedby={nameError ? `${u}-name-error` : undefined}
            onInput={(e) => setNewName(e.currentTarget.value)} />
          {nameError && <p id={`${u}-name-error`} class="field-error small">{nameError}</p>}
          <p class="small soft">Renaming does not change the link.</p>
          <div class="row">
            <button type="submit" class="btn small-btn" disabled={busy}>Save name</button>
            <button type="button" class="btn alt small-btn" onClick={() => setPanel(null)}>Cancel</button>
          </div>
        </form>
      )}

      {panel === 'settings' && (
        <form class="inline-form" ref={settingsRef} tabIndex={-1} aria-label={named('Link settings')} onSubmit={saveSettings}>
          <fieldset class="stack" disabled={busy}>
            <legend>Link settings</legend>
            {settings.kind === 'loading' && <p class="soft" role="status">Loading the settings...</p>}
            {settings.kind === 'error' && <p role="alert" class="message error">{settings.message}</p>}
            {settings.kind === 'ready' && (
              <>
                <ul class="plain-list small soft">
                  <li>Questions: {settings.quiz.questionCount}</li>
                  <li>Questions per try: {settings.quiz.questionsPerTry} (fixed when the link was made)</li>
                  <li>Time limit: {settings.quiz.timeLimitMinutes} minutes (fixed when the link was made)</li>
                  <li>Opens: {settings.quiz.opensAt ? when(settings.quiz.opensAt) : 'when created'} · Closes: {settings.quiz.closesAt ? when(settings.quiz.closesAt) : 'not set'}</li>
                </ul>
                <div class="stack tight">
                  <label for={`${u}-tries`}>Try limit</label>
                  <select id={`${u}-tries`} value={String(settings.edit.tryLimit)} aria-describedby={`${u}-tries-hint`}
                    onChange={(e) => edit({ tryLimit: Number(e.currentTarget.value) as QuizSettings['tryLimit'] })}>
                    {TRY_LIMITS.map((n) => <option key={n} value={String(n)}>{tryLimitLabel(n)}</option>)}
                  </select>
                  <p id={`${u}-tries-hint`} class="small soft">{TRY_LIMIT_HINT}</p>
                </div>
                {check(`${u}-shuffle`, 'Shuffle questions and choices', settings.edit.shuffle, (v) => edit({ shuffle: v }), SHUFFLE_HINT)}
                {check(`${u}-answers`, 'Show answers after finishing', settings.edit.showAnswers, (v) => edit({ showAnswers: v }), ANSWERS_HINT)}
                {check(`${u}-practice`, 'Practice mode', settings.edit.practiceMode, (v) => edit({ practiceMode: v }), PRACTICE_HINT)}
                {check(`${u}-ranking`, 'Ranking', settings.edit.ranking, (v) => edit({ ranking: v }), RANKING_HINT)}
                <div class="row">
                  <button type="submit" class="btn small-btn">Save settings</button>
                  <button type="button" class="btn alt small-btn" onClick={() => setPanel(null)}>Cancel</button>
                </div>
              </>
            )}
          </fieldset>
        </form>
      )}

      {confirm === 'close' && (
        <Dialog title="Close this link?" confirmLabel="Close link" onCancel={() => setConfirm(null)} onConfirm={() => setStatus('closed')}>
          <p dir="auto"><strong>{quiz.name}</strong></p>
          <p>{CLOSE_NOTE} You can open the link again later.</p>
        </Dialog>
      )}
      {confirm === 'delete' && (
        <Dialog title="Delete this quiz?" confirmLabel="Delete quiz" onCancel={() => setConfirm(null)} onConfirm={remove}>
          <p dir="auto"><strong>{quiz.name}</strong></p>
          <p>Its link stops working, and all its student results are deleted. This cannot be undone.</p>
        </Dialog>
      )}
    </div>
  );
}
