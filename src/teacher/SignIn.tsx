import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { cancelRequest, requestAccess, signIn, signOut, type Person } from '../data/auth';
import { toAppError } from '../data/errors';
import { NAME_SHOWN } from '../privacy/copy';
import { Layout } from '../ui/Layout';

export const NOT_LOGISCOOL = 'This is not a Logiscool login. Never enter your Logiscool password.';
export const POPUPS = 'Sign-in opens a Google window. If nothing opens, your browser may have blocked pop-ups. Allow pop-ups for this site, then try again.';
export const REQUEST_SENT = 'Your request was sent. The site owner has not approved it yet.';
export { NAME_SHOWN } from '../privacy/copy';
export const ACCESS_ENDED = 'Your teacher access has ended. Ask the site owner if you think this is a mistake.';

const PrivacyLink = () => <p class="small"><a href="privacy.html">Privacy notice</a></p>;

/** Signs out. The page changes when Firebase reports it. */
export function SignOutButton() {
  const [error, setError] = useState('');
  return (
    <span class="row">
      <button type="button" class="btn alt small-btn" onClick={() => signOut().then(() => setError(''), (e) => setError(toAppError(e).message))}>
        Sign out
      </button>
      {error && <span role="alert" class="small">{error}</span>}
    </span>
  );
}

export function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const start = async () => {
    setBusy(true);
    setError('');
    try {
      await signIn();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Layout area="plain" title="Teacher sign-in">
      <section class="panel stack">
        <p>Teachers sign in with Google to make quiz links and see results. Students do not sign in.</p>
        <p class="soft">{NAME_SHOWN}</p>
        <p class="message"><strong>{NOT_LOGISCOOL}</strong></p>
        <p class="soft">{POPUPS}</p>
        <div class="row">
          <button type="button" class="btn" disabled={busy} onClick={() => void start()}>
            {busy ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
        {error && <p role="alert" class="message error">{error}</p>}
        <PrivacyLink />
      </section>
    </Layout>
  );
}

type AccessRequestProps = {
  person: Person; requested: boolean; ended: boolean; onChanged: () => Promise<void>;
  children?: ComponentChildren; // shown after the request, such as a form that was open when access ended
};

/** A signed-in person without teacher access: their user ID, and their access request. */
export function AccessRequest({ person, requested, ended, onChanged, children }: AccessRequestProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const idText = useRef<HTMLElement>(null);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(person.uid);
      setCopied('User ID copied.');
    } catch {
      const sel = window.getSelection();
      if (idText.current && sel) sel.selectAllChildren(idText.current);
      setCopied('Copying did not work. The user ID is selected, so you can copy it yourself.');
    }
  };

  return (
    <Layout area="plain" title={requested ? 'Access requested' : 'Ask for access'} user={{ name: person.name || person.email }} extra={<SignOutButton />}>
      <section class="panel stack">
        {ended && <p role="alert" class="message error">{ACCESS_ENDED}</p>}
        <p>You are signed in as <bdi>{person.email}</bdi>.</p>
        {requested
          ? <p class="message">{REQUEST_SENT}</p>
          : <p>You do not have teacher access yet. Ask the site owner for access. They see your Google name and email.</p>}
        <div class="row">
          {requested ? (
            <>
              <button type="button" class="btn" disabled={busy} onClick={() => void act(async () => undefined)}>Check again</button>
              <button type="button" class="btn alt" disabled={busy} onClick={() => void act(() => cancelRequest(person.uid))}>Cancel request</button>
            </>
          ) : (
            <>
              <button type="button" class="btn" disabled={busy} onClick={() => void act(() => requestAccess(person))}>Ask for access</button>
              <button type="button" class="btn alt" disabled={busy} onClick={() => void act(async () => undefined)}>Check again</button>
            </>
          )}
        </div>
        {error && <p role="alert" class="message error">{error}</p>}
      </section>
      {children}
      <section class="panel stack">
        <h2>Your user ID</h2>
        <p><code class="user-id" data-testid="user-id" ref={idText}>{person.uid}</code></p>
        <div class="row">
          <button type="button" class="btn alt small-btn" onClick={() => void copy()}>Copy user ID</button>
          <span role="status" class="small">{copied}</span>
        </div>
        <p class="soft small">Setting up this site? The site owner copies this user ID into an owner record in the Firebase console. The setup guide explains each step.</p>
        <PrivacyLink />
      </section>
    </Layout>
  );
}
