import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { APP_NAME } from '../config';
import { finishRedirectSignIn, watchUser, type Person } from '../data/auth';
import { toAppError } from '../data/errors';
import { Planet } from '../ui/icons';
import { Layout } from '../ui/Layout';
import { SignIn } from './SignIn';
import './teacher.css';
import '../public/public.css';

type TeacherApp = typeof import('./App').App;
type BootState = 'boot' | 'signedOut' | 'app' | 'broken' | 'loadFailed';

/**
 * The teacher page starts light: the sign-in form and the welcome, with no teacher pages loaded.
 * A full-page Google sign-in is completed first (finishRedirectSignIn); once a person is signed in,
 * the teacher pages load as their own chunk. While signed out, that chunk warms in the background
 * so signing in feels instant.
 */
function Boot() {
  const [state, setState] = useState<BootState>('boot');
  const [redirectError, setRedirectError] = useState('');
  const [TeacherPages, setTeacherPages] = useState<TeacherApp | null>(null);
  const appLoad = useRef<Promise<TeacherApp> | null>(null);
  const stateRef = useRef<BootState>('boot');
  stateRef.current = state;

  const loadApp = (): Promise<TeacherApp> => {
    appLoad.current ??= import('./App').then((m) => m.App);
    return appLoad.current;
  };

  useEffect(() => {
    let alive = true;
    let redirectDone = false;
    let person: Person | null | undefined; // undefined: the sign-in state is not known yet
    let stop = () => undefined as void;

    const decide = () => {
      if (!alive || !redirectDone || person === undefined || stateRef.current === 'app') return;
      if (person) {
        loadApp().then(
          (App) => {
            if (!alive) return;
            setTeacherPages(() => App);
            setState('app');
            stop(); // the teacher pages watch the sign-in themselves from here
          },
          () => {
            appLoad.current = null;
            if (alive) setState('loadFailed');
          },
        );
      } else if (stateRef.current === 'boot') {
        setState('signedOut');
        // Warm the teacher pages in the background. A failed warm-up forgets the load, so signing in
        // retries it instead of landing on the failure page for a load nobody asked for yet.
        const warm = () => {
          const load = loadApp();
          void load.catch(() => {
            if (appLoad.current === load) appLoad.current = null;
          });
        };
        if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(warm, { timeout: 4000 });
        else setTimeout(warm, 1500);
      }
    };

    // The redirect check normally settles at once. If its helper window hangs, the sign-in form
    // still opens after a short wait; a late redirect result is handled when it arrives (a person
    // loads the teacher pages, an error appears on the form).
    const gateTimer = setTimeout(() => {
      redirectDone = true;
      decide();
    }, 1500);
    // Last resort: if the sign-in state itself never arrives (a helper window that loads but never
    // answers), open the form instead of leaving the skeleton up for ever. The form opens quietly:
    // a slow first visit is not a failed sign-in, so no error is shown for one nobody attempted.
    // A real full-page failure still arrives through finishRedirectSignIn below, and a person who
    // arrives later still loads the teacher pages.
    const watchdog = setTimeout(() => {
      if (person === undefined) {
        person = null;
        redirectDone = true;
        decide();
      }
    }, 12_000);
    finishRedirectSignIn().then(
      (p) => {
        clearTimeout(gateTimer);
        redirectDone = true;
        if (p) person = p;
        decide();
      },
      (e: unknown) => {
        clearTimeout(gateTimer);
        redirectDone = true;
        if (alive) setRedirectError(toAppError(e).message);
        decide();
      },
    );
    try {
      stop = watchUser((p) => {
        person = p;
        decide();
      });
    } catch (e) {
      // For example a site built without its Firebase settings. The details go to the browser console only.
      console.error(e);
      setState('broken');
    }
    return () => {
      alive = false;
      clearTimeout(gateTimer);
      clearTimeout(watchdog);
      stop();
    };
  }, []);

  const retryLoad = () => {
    appLoad.current = null;
    setState('boot');
    loadApp().then(
      (App) => {
        setTeacherPages(() => App);
        setState('app');
      },
      () => {
        appLoad.current = null;
        setState('loadFailed');
      },
    );
  };

  if (state === 'app' && TeacherPages) return <TeacherPages />;
  if (state === 'signedOut') return <SignIn redirectError={redirectError} />;
  if (state === 'broken') {
    return (
      <Layout area="plain" homeHref="#home" title="Teacher sign-in">
        <section class="panel stack">
          <p role="alert">Sign-in is not available right now. Ask the site owner.</p>
        </section>
      </Layout>
    );
  }
  if (state === 'loadFailed') {
    return (
      <Layout area="plain" homeHref="#home" title="Teacher sign-in">
        <section class="panel stack">
          <p role="alert">Could not connect. Check your internet and try again.</p>
          <div class="row">
            <button type="button" class="btn" onClick={retryLoad}>Try again</button>
          </div>
        </section>
      </Layout>
    );
  }
  return (
    <>
      <div class="boot" aria-hidden="true">
        <div class="boot-head">
          <span class="boot-brand"><Planet /><span>{APP_NAME}</span></span>
        </div>
        <div class="boot-main">
          <h1>Teacher sign-in</h1>
          <div class="boot-card boot-card-narrow" />
        </div>
      </div>
      <p class="boot-status" role="status">Loading MyLogiBoard…</p>
    </>
  );
}

// The page starts with the same skeleton in teacher.html; replace it with the boot component.
const root = document.getElementById('app')!;
root.replaceChildren();
render(<Boot />, root);
