import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  cancelRequest, emailSignIn, emailSignUp, refreshUser, requestAccess, resendVerification, sendReset, signIn, signOut, type Person,
} from '../data/auth';
import { NOT_VERIFIED_YET, PASSWORD_HINT, RESEND_SECONDS, RESET_SENT } from '../data/emailAuth';
import { toAppError } from '../data/errors';
import { NAME_SHOWN, SIGN_IN_PROVIDER } from '../privacy/copy';
import { Layout } from '../ui/Layout';

export const NOT_LOGISCOOL = 'This is not a Logiscool login. Never enter your Logiscool password.';
export const POPUPS = 'Sign-in opens a Google window. If nothing opens, your browser may have blocked pop-ups. Allow pop-ups for this site, then try again.';
export const REQUEST_SENT = 'Your request was sent. The site owner has not approved it yet.';
export { NAME_SHOWN, SIGN_IN_PROVIDER } from '../privacy/copy';
export const CHECK_EMAIL = 'Open the link in that email to verify your address. Then come back to this page and press the button below.';
export const RESENT = 'We sent the email again. Check your spam folder too.';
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

type EmailMode = 'signIn' | 'signUp' | 'reset';
const EMAIL_TITLES: Record<EmailMode, string> = { signIn: 'Sign in with email', signUp: 'Create an account', reset: 'Reset your password' };

/** Runs one sign-in step: busy while it runs, its error shown after. */
function useStep() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export function SignIn() {
  const google = useStep();
  return (
    <Layout area="plain" title="Teacher sign-in">
      <section class="panel stack">
        <p>Teachers sign in to make quiz links and see results. Students do not sign in.</p>
        <p class="soft">{NAME_SHOWN}</p>
        <p class="message"><strong>{NOT_LOGISCOOL}</strong></p>
      </section>
      <section class="panel stack" aria-labelledby="google-title">
        <h2 id="google-title">With Google</h2>
        <p class="soft">{POPUPS}</p>
        <div class="row">
          <button type="button" class="btn" disabled={google.busy} onClick={() => void google.run(async () => { await signIn(); })}>
            {google.busy ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
        {google.error && <p role="alert" class="message error">{google.error}</p>}
      </section>
      <EmailSignIn />
      <section class="panel stack">
        <p class="soft small">{SIGN_IN_PROVIDER}</p>
        <PrivacyLink />
      </section>
    </Layout>
  );
}

/** Email and password: sign in, create an account, or reset the password. */
function EmailSignIn() {
  const [mode, setMode] = useState<EmailMode>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState('');
  const step = useStep();
  const heading = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else heading.current?.focus(); // after switching, start reading at the new form
  }, [mode]);

  const go = (m: EmailMode) => {
    setMode(m);
    setPassword('');
    setSent('');
    step.setError('');
  };
  const submit = (e: Event) => {
    e.preventDefault();
    setSent('');
    void step.run(async () => {
      if (mode === 'signIn') await emailSignIn(email, password);
      else if (mode === 'signUp') await emailSignUp(name, email, password);
      else {
        await sendReset(email);
        setSent(RESET_SENT);
      }
    });
  };
  const switcher = (m: EmailMode, label: string) => (
    <button type="button" class="text-btn" onClick={() => go(m)}>{label}</button>
  );

  return (
    <section class="panel stack" aria-labelledby="email-title">
      <h2 id="email-title" ref={heading} tabIndex={-1}>{EMAIL_TITLES[mode]}</h2>
      <form class="stack" onSubmit={submit} noValidate>
        <fieldset class="stack lock" disabled={step.busy}>
          {mode === 'signUp' && (
            <div class="stack tight">
              <label for="email-name">Your name</label>
              <input id="email-name" type="text" dir="auto" autoComplete="name" maxLength={200} value={name} aria-describedby="email-name-hint"
                onInput={(e) => setName(e.currentTarget.value)} />
              <p id="email-name-hint" class="small soft">Other teachers see it next to questions you add.</p>
            </div>
          )}
          <div class="stack tight">
            <label for="email-address">Email</label>
            <input id="email-address" type="email" dir="ltr" autoComplete={mode === 'signUp' ? 'email' : 'username'} spellcheck={false}
              autoCapitalize="off" value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
          </div>
          {mode !== 'reset' && (
            <div class="stack tight">
              <label for="email-password">Password</label>
              <input id="email-password" type="password" dir="ltr" autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
                value={password} aria-describedby={mode === 'signUp' ? 'email-password-hint' : undefined}
                onInput={(e) => setPassword(e.currentTarget.value)} />
              {mode === 'signUp' && <p id="email-password-hint" class="small soft">{PASSWORD_HINT}</p>}
            </div>
          )}
          {mode === 'signUp' && <p class="small soft">We send you an email to check the address. The site owner then approves your account.</p>}
          <div class="row">
            <button type="submit" class="btn">
              {step.busy ? 'Please wait...' : mode === 'signIn' ? 'Sign in' : mode === 'signUp' ? 'Create account' : 'Send reset link'}
            </button>
          </div>
        </fieldset>
      </form>
      {step.error && <p role="alert" class="message error">{step.error}</p>}
      <p role="status" class={sent ? 'message' : undefined}>{sent}</p>
      <div class="row">
        {mode === 'signIn' && <>{switcher('reset', 'Forgot your password?')}{switcher('signUp', 'Create an account')}</>}
        {mode === 'signUp' && switcher('signIn', 'I already have an account')}
        {mode === 'reset' && switcher('signIn', 'Back to sign in')}
      </div>
    </section>
  );
}

/**
 * An email-and-password account whose email is not verified yet. `onVerified` gets the account read again, once it
 * is verified.
 */
export function VerifyEmail({ person, onVerified }: { person: Person; onVerified: (p: Person) => void }) {
  const step = useStep();
  const [wait, setWait] = useState(RESEND_SECONDS); // sign-up has just sent one
  const [note, setNote] = useState('');
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const check = () => step.run(async () => {
    setNote('');
    const p = await refreshUser();
    if (p?.verified) onVerified(p);
    else step.setError(NOT_VERIFIED_YET);
  });
  const resend = () => step.run(async () => {
    setNote('');
    await resendVerification();
    setWait(RESEND_SECONDS);
    setNote(RESENT);
  });

  return (
    <Layout area="plain" title="Check your email" user={{ name: person.name || person.email }} extra={<SignOutButton />}>
      <section class="panel stack">
        <p>We sent an email to <bdi>{person.email}</bdi>.</p>
        <p>{CHECK_EMAIL}</p>
        <div class="row">
          <button type="button" class="btn" disabled={step.busy} onClick={() => void check()}>I&apos;ve verified, continue</button>
          <button type="button" class="btn alt" disabled={step.busy || wait > 0} onClick={() => void resend()}>Send the email again</button>
        </div>
        {wait > 0 && <p class="small soft">You can send it again in {wait} seconds.</p>}
        {step.error && <p role="alert" class="message error">{step.error}</p>}
        <p role="status" class={note ? 'message' : undefined}>{note}</p>
        <p class="soft small">No email? Check your spam folder. Wrong address? Sign out and create the account again.</p>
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
          : <p>You do not have teacher access yet. Ask the site owner for access. They see your name and email.</p>}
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
