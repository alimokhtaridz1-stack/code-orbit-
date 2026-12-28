import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { getAccess, watchUser, type Person } from '../data/auth';
import { toAppError, type AppError } from '../data/errors';
import { addMissingStarterCourses } from '../data/owner';
import { starterCoursesOnce } from '../data/starterCourses';
import { Layout, type MenuItem, type TabItem } from '../ui/Layout';
import { AccessCheck, type TeacherPageProps } from './access';
import { Courses } from './Courses';
import { DirtyContext } from './dirty';
import { CreateQuiz } from './CreateQuiz';
import { Classes } from './Classes';
import { Homework } from '../homework/Homework';
import { Home } from './Home';
import { EditorContext, LockedDrafts, type Editors, type EditorStore } from './QuestionForm';
import { Questions } from './Questions';
import { Results } from './Results';
import { AccessRequest, SignIn, SignOutButton, VerifyEmail } from './SignIn';
import { Teachers } from './Teachers';
import './teacher.css';

export const PAGES = ['home', 'create', 'results', 'questions', 'add', 'classes', 'homework', 'teachers', 'courses'] as const;
export type PageId = (typeof PAGES)[number];
export const OWNER_ONLY = 'Only the site owner can open Settings.';

/** The page in the part of the address after #. Anything else is Home. */
export function pageFromHash(hash: string): PageId {
  const id = hash.replace(/^#/, '');
  return (PAGES as readonly string[]).includes(id) ? (id as PageId) : 'home';
}

type Gate =
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'verify'; person: Person }
  | { kind: 'broken' }
  | { kind: 'failed'; person: Person; error: AppError }
  | { kind: 'waiting'; person: Person; requested: boolean; ended: boolean }
  | { kind: 'in'; person: Person; access: 'teacher' | 'owner' };

/** Sign-in, the access check, and the teacher pages. Access is checked again often, because the owner can remove it. */
export function App() {
  const [gate, setGate] = useState<Gate>({ kind: 'loading' });
  const [page, setPage] = useState<PageId>(() => pageFromHash(window.location.hash));
  const person = useRef<Person | null>(null);
  const run = useRef(0);
  const hadAccess = useRef(false); // had teacher access, so losing it shows a message
  const ended = useRef(false);
  // Open question forms live here, outside the access check, so losing access does not remove what was typed.
  const [editors, setEditors] = useState<Editors>({ add: null, questions: null });
  const update = useCallback<EditorStore['update']>((slot, fn) => setEditors((all) => ({ ...all, [slot]: fn(all[slot]) })), []);
  const store = useMemo(() => ({ editors, update }), [editors, update]);
  // Unsaved-changes flags from the Create link and Courses forms, for the sign-out question.
  const [dirtyFlags, setDirtyFlags] = useState<Record<string, boolean>>({});
  const setDirty = useCallback((id: string, dirty: boolean) => {
    setDirtyFlags((all) => (all[id] === dirty ? all : { ...all, [id]: dirty }));
  }, []);
  const anyDirty = Object.values(dirtyFlags).some(Boolean)
    || [editors.add, editors.questions].some((e) => e !== null && e.dirty);
  const dirtyStore = useMemo(() => ({ anyDirty, setDirty }), [anyDirty, setDirty]);

  const startersChecked = useRef(false);
  /** `quiet` keeps the current page on screen while checking, and ignores a failed check. */
  const check = async (p: Person | null, quiet: boolean) => {
    const n = ++run.current;
    // An email that is not verified yet has no access at all (the rules refuse it), so nothing is checked.
    if (p && !p.verified) {
      setGate({ kind: 'verify', person: p });
      return;
    }
    if (!quiet) setGate({ kind: 'loading' });
    try {
      const access = await getAccess(p);
      if (n !== run.current) return;
      if (!p || access === 'signed-out') {
        setGate({ kind: 'signedOut' });
      } else if (access === 'teacher' || access === 'owner') {
        // Once per page load, for every teacher and the owner: the server adds any starter course that is new in
        // the code (for example 312). Not waited for: the course lists already offer a missing starter course
        // (listCourses), and saving a question in one asks the server again (saveQuestion). If the server does not
        // answer, the owner's page adds it itself (the rules let only the owner); the daily job is the backstop.
        if (!startersChecked.current) {
          startersChecked.current = true;
          const owner = access === 'owner';
          void starterCoursesOnce().then((done) => {
            if (done) return undefined;
            startersChecked.current = false; // asked again on the next access check
            return owner ? addMissingStarterCourses() : undefined;
          }).catch(() => undefined);
        }
        hadAccess.current = true;
        ended.current = false;
        setGate({ kind: 'in', person: p, access });
      } else {
        if (hadAccess.current) ended.current = true;
        hadAccess.current = false;
        setGate({ kind: 'waiting', person: p, requested: access === 'requested', ended: ended.current && access === 'none' });
      }
    } catch (e) {
      if (n !== run.current || quiet || !p) return;
      setGate({ kind: 'failed', person: p, error: toAppError(e) });
    }
  };
  const recheck = () => {
    if (person.current) void check(person.current, true);
  };

  useEffect(() => {
    let stop = () => undefined as void;
    try {
      stop = watchUser((p) => {
        if (p?.uid !== person.current?.uid) {
          hadAccess.current = false;
          ended.current = false;
          setEditors({ add: null, questions: null });
        }
        person.current = p;
        void check(p, false);
      });
    } catch (e) {
      // For example a site built without its Firebase settings. The details go to the browser console only:
      // the page never shows setup instructions.
      console.error(e);
      setGate({ kind: 'broken' });
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') recheck();
    };
    const onHash = () => setPage(pageFromHash(window.location.hash));
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('hashchange', onHash);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  if (gate.kind === 'loading') {
    return (
      <Layout area="plain" homeHref="#home" title="Teacher sign-in">
        <section class="panel stack" aria-busy="true"><p role="status">Checking your access…</p><div class="skeleton" aria-hidden="true"><span class="skeleton-line skeleton-line-title" /><span class="skeleton-line" /><span class="skeleton-line skeleton-line-short" /></div></section>
      </Layout>
    );
  }
  if (gate.kind === 'signedOut') return <SignIn />;
  if (gate.kind === 'verify') {
    return (
      <VerifyEmail
        person={gate.person}
        onVerified={(p) => {
          person.current = p;
          void check(p, false);
        }}
      />
    );
  }
  if (gate.kind === 'broken') {
    return (
      <Layout area="plain" homeHref="#home" title="Teacher sign-in">
        <section class="panel stack">
          <p role="alert">Sign-in is not available right now. Ask the site owner.</p>
        </section>
      </Layout>
    );
  }
  if (gate.kind === 'failed') {
    return (
      <Layout area="plain" homeHref="#home" title="Could not check your access" user={{ name: gate.person.name || gate.person.email }} extra={<SignOutButton />}>
        <section class="panel stack">
          <p role="alert">{gate.error.message}</p>
          <div class="row">
            <button type="button" class="btn" onClick={() => void check(gate.person, false)}>Try again</button>
          </div>
        </section>
      </Layout>
    );
  }
  if (gate.kind === 'waiting') {
    const unsaved = [editors.questions, editors.add].filter((e) => e !== null && e.dirty);
    return (
      <AccessRequest person={gate.person} requested={gate.requested} ended={gate.ended} onChanged={() => check(gate.person, true)}>
        <LockedDrafts sessions={unsaved.map((e) => e!)} />
      </AccessRequest>
    );
  }
  return (
    <AccessCheck.Provider value={recheck}>
      <EditorContext.Provider value={store}>
        <DirtyContext.Provider value={dirtyStore}>
          <TeacherPages person={gate.person} access={gate.access} page={page} />
        </DirtyContext.Provider>
      </EditorContext.Provider>
    </AccessCheck.Provider>
  );
}

const GROUPS: { id: string; label: string; icon: MenuItem['icon']; pages: { id: PageId; label: string }[]; owner?: boolean }[] = [
  { id: 'home', label: 'Home', icon: 'home', pages: [{ id: 'home', label: 'Home' }] },
  { id: 'quizzes', label: 'Quiz links', icon: 'quizzes', pages: [{ id: 'create', label: 'Create link' }, { id: 'results', label: 'Student results' }] },
  { id: 'questions', label: 'Questions', icon: 'questions', pages: [{ id: 'questions', label: 'Question bank' }, { id: 'add', label: 'Add question' }] },
  { id: 'classes', label:'My classes',icon:'courses',pages:[{id:'classes',label:'My classes'}]},
  { id: 'homework', label: 'Homework', icon: 'courses', pages: [{ id: 'homework', label: 'Homework' }] },
  { id: 'settings', label: 'Settings', icon: 'settings', pages: [{ id: 'teachers', label: 'Teachers' }, { id: 'courses', label: 'Courses' }], owner: true },
];

function TeacherPages({ person, access, page }: TeacherPageProps & { page: PageId }) {
  // Moving to another page starts reading at its heading. The first page shown keeps the
  // browser's own focus, and same-page updates never move focus.
  const shownPage = useRef<PageId | null>(null);
  useEffect(() => {
    if (shownPage.current === null || shownPage.current === page) {
      shownPage.current = page;
      return;
    }
    shownPage.current = page;
    document.querySelector<HTMLElement>('h1')?.focus();
  }, [page]);
  const owner = access === 'owner';
  const group = GROUPS.find((g) => g.pages.some((p) => p.id === page))!;
  const allowed = !group.owner || owner;
  useEffect(() => {
    const original = document.title;
    const label = group.pages.find(p => p.id === page)?.label;
    document.title = (allowed ? label || group.label : 'Access denied') + ' - MyLogiBoard';
    return () => { document.title = original; };
  }, [group, page, allowed]);
  const menu: MenuItem[] = GROUPS.filter((g) => !g.owner || owner).map((g) => ({
    id: g.id, label: g.label, icon: g.icon, href: `#${g.pages[0]!.id}`, current: g === group,
  }));
  const tabs: TabItem[] = allowed && group.pages.length > 1
    ? group.pages.map((p) => ({ id: p.id, label: p.label, href: `#${p.id}`, current: p.id === page }))
    : [];
  const props = { person, access };
  let body;
  if (!allowed) body = <section class="panel"><p role="alert">{OWNER_ONLY}</p></section>;
  else if (page === 'home') body = <Home {...props} />;
  else if(page==='classes')body=<Classes {...props}/>;
  else if (page === 'homework') body = <Homework {...props} />;
  else if (page === 'teachers') body = <Teachers {...props} />;
  else if (page === 'courses') body = <Courses {...props} />;
  else if (page === 'create') body = <CreateQuiz {...props} />;
  else if (page === 'results') body = <Results {...props} />;
  else body = <Questions {...props} page={page} />;
  return (
    <Layout
      area="teacher"
      title={group.label}
      user={{ name: person.name || person.email, detail: owner ? 'Owner' : 'Teacher' }}
      menu={menu}
      tabs={tabs}
      extra={<SignOutButton />}
    >
      {body}
    </Layout>
  );
}
