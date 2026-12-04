import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  cancelRequest, emailSignIn, emailSignUp, refreshUser, requestAccess, resendVerification, sendReset, signIn, signOut, type Person,
} from '../data/auth';
import type * as EmailAuth from '../data/emailAuth';
import { toAppError } from '../data/errors';
import { popupFailed, REDIRECT_FAILED, REDIRECT_NAVIGATION_TIMEOUT_MS } from '../data/googleSignIn';
import { NAME_SHOWN } from '../privacy/copy';
import { GoogleLogo } from '../public/GoogleLogo';
import { TeacherWelcome } from '../public/TeacherWelcome';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';
import { Layout } from '../ui/Layout';
import { useDirty } from './dirty';

export const LOGISCOOL_HINT = 'This is not a Logiscool login. Never use your Logiscool password here.';
export const POPUPS = 'Google sign-in did not finish. Allow pop-ups for this site, then try again. Or sign in with email below.';
export const REQUEST_SENT = "Your account is waiting for the site owner's approval. Check back later.";
export { NAME_SHOWN } from '../privacy/copy';
export const CHECK_EMAIL = 'Open the link in that email to verify your address. Then come back to this page and press the button below.';
export const RESENT = 'We sent the email again. Check your spam folder too.';
export const ACCESS_ENDED = 'Your teacher access has ended. Ask the site owner if you think this is a mistake.';
export const OWNER_APPROVES = 'New accounts are approved by the site owner.';
export const CODE_INVITE = 'Enter your teacher code to start now.';

const PrivacyLink = () => <p class="small"><a href="privacy.html">Privacy notice</a></p>;
const outside = { target: '_blank', rel: 'noopener noreferrer' } as const;

/** Signs out. The page changes when Firebase reports it. With unsaved changes it asks first. */
export function SignOutButton() {
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const { anyDirty } = useDirty();
  const leave = () => {
    setAsking(false);
    signOut().then(() => setError(''), (e) => setError(toAppError(e).message));
  };
  return (
    <span class="row">
      <button type="button" class="btn alt small-btn" onClick={() => (anyDirty ? setAsking(true) : leave())}>
        Sign out
      </button>
      {error && <span role="alert" class="small">{error}</span>}
      {asking && (
        <Dialog title="Sign out?" confirmLabel="Sign out" cancelLabel="Stay" onCancel={() => setAsking(false)} onConfirm={leave}>
          <p>You have unsaved changes. They will be lost.</p>
        </Dialog>
      )}
    </span>
  );
}

type EmailMode = 'signIn' | 'signUp' | 'reset';
/** Sign-in needs no heading: it is the card's own form. The other two say what changed. */
const EMAIL_TITLES: Record<EmailMode, string> = { signIn: '', signUp: 'Create an account', reset: 'Reset your password' };

type EmailAuthLoad = {
  mod: typeof EmailAuth | null;
  failed: boolean;
  retry: () => void;
};

/**
 * The email sign-in messages and checks (emailAuth.ts), loaded after the page opens so the Google
 * button and the welcome never wait for them. Null until they arrive. A failed load is forgotten,
 * not kept: Try again loads the messages afresh instead of replaying the same failure for ever.
 */
function useEmailAuth(): EmailAuthLoad {
  const [mod, setMod] = useState<typeof EmailAuth | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    import('../data/emailAuth').then(
      (m) => {
        if (alive) setMod(m);
      },
      () => {
        if (alive) setFailed(true);
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt]);
  const retry = () => {
    setFailed(false);
    setAttempt((a) => a + 1);
  };
  return { mod, failed, retry };
}

/** The email messages could not be loaded: say so plainly and offer another try. */
const EmailFormFailed = ({ onRetry }: { onRetry: () => void }) => (
  <div class="stack">
    <p role="alert" class="message error"><Icon name="alert" /><span>Could not connect. Check your internet and try again.</span></p>
    <div class="row">
      <button type="button" class="btn alt" onClick={onRetry}>Try again</button>
    </div>
  </div>
);

/** While the email form loads: its shape, so the card does not jump when it arrives. */
const EmailFormLoading = () => (
  <div class="stack" aria-busy="true">
    <p role="status" class="small soft">Loading the email sign-in form…</p>
    <div class="boot-bar" aria-hidden="true" />
    <div class="boot-bar" aria-hidden="true" />
    <div class="boot-bar boot-bar-short" aria-hidden="true" />
  </div>
);

/** Runs one sign-in step: busy while it runs, its error shown after. */
function useStep() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (fn: () => Promise<void>, onError?: (e: unknown) => void) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(toAppError(e).message);
      onError?.(e);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export function SignIn({ redirectError = '' }: { redirectError?: string }) {
  const google = useStep();
  const setGoogleError = google.setError;
  const [popupHint, setPopupHint] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  // The full-page sign-in normally leaves this page at once. If the page is still here after a
  // short wait, the move to Google was stopped, so the button comes back with a plain message
  // instead of staying disabled for ever.
  useEffect(() => {
    if (!redirecting) return undefined;
    const t = setTimeout(() => {
      setRedirecting(false);
      setGoogleError(REDIRECT_FAILED);
    }, REDIRECT_NAVIGATION_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [redirecting, setGoogleError]);
  const googleSignIn = () => {
    setPopupHint(false);
    setRedirecting(false);
    void google.run(async () => {
      const person = await signIn();
      // No person: the pop-up failed and the full-page sign-in is taking this page to Google.
      if (person === null) setRedirecting(true);
    }, (e) => {
      // Decided at once, in the same render as the error: a pop-up failure shows only its polite
      // hint, never a generic error first and the hint after.
      setPopupHint(popupFailed(e));
    });
  };
  return (
    <Layout area="plain" homeHref="#home" title="Teacher sign-in">
      <div class="signin signin-welcome stack">
        <TeacherWelcome />
        <section class="panel stack signin-card" aria-label="Sign in">
          {redirectError && <p role="alert" class="message error"><Icon name="alert" /><span>{redirectError}</span></p>}
          <div class="stack tight">
            <button type="button" class="google-btn" disabled={google.busy || redirecting} onClick={googleSignIn}>
              <GoogleLogo />
              <span>{google.busy || redirecting ? 'Signing in…' : 'Sign in with Google'}</span>
            </button>
            {redirecting && <p role="status" class="small soft">Taking you to Google to sign in…</p>}
            <p class="small soft">{NAME_SHOWN}</p>
          </div>
          {google.error && !popupHint && <p role="alert" class="message error"><Icon name="alert" /><span>{google.error}</span></p>}
          {/* A pop-up that was blocked, closed, cancelled or silent shows only this hint, announced politely. The region
              is always there (hidden and out of the layout while empty), so screen readers announce the hint when it appears. */}
          <div role="status" class={popupHint ? undefined : 'visually-hidden'}>{popupHint && <p class="message small">{POPUPS}</p>}</div>
          <p class="or"><span>or</span></p>
          <EmailSignIn />
        </section>
        <p class="small student-line"><a href="./">Student?</a> Open the quiz link your teacher gave you.</p>
        <div class="stack tight small soft signin-notes">
          <p>
            This site is protected by reCAPTCHA and the Google <a href="https://policies.google.com/privacy" {...outside}>Privacy Policy</a> and{' '}
            <a href="https://policies.google.com/terms" {...outside}>Terms of Service</a> apply.
          </p>
          <PrivacyLink />
        </div>
      </div>
    </Layout>
  );
}

const EyeIcon = ({ open }: { open: boolean }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false" fill="none" stroke="currentColor"
    stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    {!open && <path d="M4 4l16 16" />}
  </svg>
);

type PasswordProps = {
  id: string; value: string; autoComplete: string; describedBy?: string; invalid?: boolean;
  inputRef?: (el: HTMLInputElement | null) => void; onInput: (v: string) => void; what?: string;
};

/** A password (or code) field with a button that shows or hides what is typed. */
function PasswordInput({ id, value, autoComplete, describedBy, invalid, inputRef, onInput, what = 'password' }: PasswordProps) {
  const [shown, setShown] = useState(false);
  return (
    <div class="password-field">
      <input id={id} ref={inputRef} {...(shown ? { type: 'text' as const } : { type: 'password' as const })} dir="ltr" autoComplete={autoComplete} spellcheck={false} autoCapitalize="off"
        value={value} aria-invalid={invalid ? 'true' : undefined} aria-describedby={describedBy} onInput={(e) => onInput(e.currentTarget.value)} />
      <button type="button" class="eye-btn" aria-label={shown ? `Hide ${what}` : `Show ${what}`} aria-pressed={shown}
        aria-controls={id} onClick={() => setShown((s) => !s)}>
        <EyeIcon open={!shown} />
      </button>
    </div>
  );
}

type EmailField = 'name' | 'email' | 'password';

/** Email and password: sign in, create an account, or reset the password. */
function EmailSignIn() {
  const { mod: ea, failed, retry } = useEmailAuth();
  const [mode, setMode] = useState<EmailMode>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<EmailField, string>>>({});
  const step = useStep();
  const heading = useRef<HTMLHeadingElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const passwordField = useRef<HTMLInputElement | null>(null);
  const first = useRef(true);
  useEffect(() => {
    // After switching, start reading at the new form: its heading, or the Email field when it has none.
    if (first.current) first.current = false;
    else (heading.current ?? emailField.current)?.focus();
  }, [mode]);

  if (failed) return <EmailFormFailed onRetry={retry} />;
  if (!ea) return <EmailFormLoading />;
  const { BAD_EMAIL, NAME_NEEDED, PASSWORD_HINT, RESET_SENT, passwordProblem, signUpName } = ea;

  const go = (m: EmailMode) => {
    setMode(m);
    setPassword('');
    setSent('');
    setFieldErrors({});
    step.setError('');
  };
  /** Plain checks that need no server. They never say whether an email has an account. */
  const validate = (): Partial<Record<EmailField, string>> => {
    const out: Partial<Record<EmailField, string>> = {};
    if (mode === 'signUp' && signUpName(name) === '') out.name = NAME_NEEDED;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) out.email = BAD_EMAIL;
    if (mode === 'signUp') {
      const problem = passwordProblem(password);
      if (problem) out.password = problem;
    } else if (mode === 'signIn' && password === '') out.password = 'Enter your password.';
    return out;
  };
  const submit = (e: Event) => {
    e.preventDefault();
    setSent('');
    const found = validate();
    setFieldErrors(found);
    const firstBad = (['name', 'email', 'password'] as EmailField[]).find((f) => found[f]);
    if (firstBad) {
      step.setError('');
      ({ name: nameField.current, email: emailField.current, password: passwordField.current })[firstBad]?.focus();
      return;
    }
    void step.run(async () => {
      if (mode === 'signIn') await emailSignIn(email, password);
      else if (mode === 'signUp') await emailSignUp(name, email, password);
      else {
        await sendReset(email);
        setSent(RESET_SENT);
      }
    });
  };
  const fieldError = (f: EmailField) => fieldErrors[f] && <p id={`email-${f}-error`} class="field-error small">{fieldErrors[f]}</p>;
  const described = (f: EmailField, hint?: string) => [hint, fieldErrors[f] ? `email-${f}-error` : undefined].filter(Boolean).join(' ') || undefined;
  const switcher = (m: EmailMode, label: string, cls = 'text-btn') => (
    <button type="button" class={cls} onClick={() => go(m)}>{label}</button>
  );
  const title = EMAIL_TITLES[mode];

  return (
    <div class="stack">
      {title && <h2 class="form-title" ref={heading} tabIndex={-1}>{title}</h2>}
      <form class="stack" onSubmit={submit} noValidate>
        <fieldset class="stack lock" disabled={step.busy}>
          {mode === 'signUp' && (
            <div class="stack tight">
              <label for="email-name">Your name</label>
              <input id="email-name" ref={nameField} type="text" dir="auto" autoComplete="name" maxLength={200} value={name}
                aria-invalid={fieldErrors.name ? 'true' : undefined} aria-describedby={described('name', 'email-name-hint')}
                onInput={(e) => setName(e.currentTarget.value)} />
              <p id="email-name-hint" class="small soft">Other teachers see it next to questions you add.</p>
              {fieldError('name')}
            </div>
          )}
          <div class="stack tight">
            <label for="email-address">Email</label>
            <input id="email-address" ref={emailField} type="email" dir="ltr" autoComplete={mode === 'signUp' ? 'email' : 'username'} spellcheck={false}
              autoCapitalize="off" value={email} aria-invalid={fieldErrors.email ? 'true' : undefined} aria-describedby={described('email')}
              onInput={(e) => setEmail(e.currentTarget.value)} />
            {fieldError('email')}
          </div>
          {mode !== 'reset' && (
            <div class="stack tight">
              <div class="label-row">
                <label for="email-password">Password</label>
                {mode === 'signIn' && switcher('reset', 'Forgot password?', 'text-btn small')}
              </div>
              <PasswordInput id="email-password" value={password} autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
                invalid={!!fieldErrors.password} inputRef={(el) => { passwordField.current = el; }}
                describedBy={described('password', mode === 'signUp' ? 'email-password-hint email-password-hint2' : 'email-password-hint')} onInput={setPassword} />
              {mode === 'signUp' ? (
                <>
                  <p id="email-password-hint" class="small soft">{PASSWORD_HINT}</p>
                  <p id="email-password-hint2" class="small soft">{LOGISCOOL_HINT}</p>
                </>
              ) : (
                <p id="email-password-hint" class="small soft">{LOGISCOOL_HINT}</p>
              )}
              {fieldError('password')}
            </div>
          )}
          {mode === 'signUp' && <p class="small soft">We'll email you a link to verify your address.</p>}
          <button type="submit" class="btn wide">
            {step.busy ? 'Please wait…' : mode === 'signIn' ? 'Sign in' : mode === 'signUp' ? 'Create account' : 'Send reset link'}
          </button>
        </fieldset>
      </form>
      {step.error && <p role="alert" class="message error"><Icon name="alert" /><span>{step.error}</span></p>}
      {sent && <p role="status" class="message">{sent}</p>}
      {mode === 'signIn' && (
        <div class="stack tight">
          <p class="small soft">{OWNER_APPROVES}</p>
          <div class="row">{switcher('signUp', 'Create an account')}</div>
        </div>
      )}
      {mode === 'signUp' && <div class="row">{switcher('signIn', 'I already have an account')}</div>}
      {mode === 'reset' && <div class="row">{switcher('signIn', 'Back to sign in')}</div>}
    </div>
  );
}

/**
 * An email-and-password account whose email is not verified yet. `onVerified` gets the account read again, once it
 * is verified.
 */
export function VerifyEmail({ person, onVerified }: { person: Person; onVerified: (p: Person) => void }) {
  const { mod: ea, failed, retry } = useEmailAuth();
  const step = useStep();
  const [wait, setWait] = useState<number | null>(null); // sign-up has just sent one; the wait starts when the messages arrive
  const [note, setNote] = useState('');
  useEffect(() => {
    if (ea && wait === null) setWait(ea.RESEND_SECONDS);
  }, [ea, wait]);
  useEffect(() => {
    if (wait === null || wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => (w === null ? w : w - 1)), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (failed) {
    return (
      <Layout area="plain" homeHref="#home" title="Check your email" user={{ name: person.name || person.email }} extra={<SignOutButton />}>
        <section class="panel stack"><EmailFormFailed onRetry={retry} /></section>
      </Layout>
    );
  }
  if (!ea || wait === null) {
    return (
      <Layout area="plain" homeHref="#home" title="Check your email" user={{ name: person.name || person.email }} extra={<SignOutButton />}>
        <section class="panel stack"><EmailFormLoading /></section>
      </Layout>
    );
  }
  const { NOT_VERIFIED_YET, RESEND_SECONDS } = ea;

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
    <Layout area="plain" homeHref="#home" title="Check your email" user={{ name: person.name || person.email }} extra={<SignOutButton />}>
      <section class="panel stack">
        <p>We sent an email to <bdi>{person.email}</bdi>.</p>
        <p>{CHECK_EMAIL}</p>
        <div class="row">
          <button type="button" class="btn" disabled={step.busy} onClick={() => void check()}>I&apos;ve verified, continue</button>
          <button type="button" class="btn alt" disabled={step.busy || wait > 0} onClick={() => void resend()}>Send the email again</button>
        </div>
        {wait > 0
          ? <p class="small soft">You can send it again in {wait} seconds.</p>
          : <p class="small soft" role="status">You can send the email again now.</p>}
        {step.error && <p role="alert" class="message error"><Icon name="alert" /><span>{step.error}</span></p>}
        {note && <p role="status" class="message">{note}</p>}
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
  const [checkedAt, setCheckedAt] = useState<Date | null>(null);
  const idText = useRef<HTMLElement>(null);

  const act = async (fn: () => Promise<void>, isCheck = false) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      await onChanged();
      // Still on this screen after checking: say when the check happened.
      if (isCheck) setCheckedAt(new Date());
    } catch (e) {
      setError(toAppError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const checkAgain = () => void act(async () => undefined, true);
  const checkedText = checkedAt
    ? `Checked ${checkedAt.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} — still waiting`
    : '';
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
    <Layout area="plain" homeHref="#home" title={requested ? 'Waiting for approval' : 'Ask for access'} user={{ name: person.name || person.email }} extra={<SignOutButton />}>
      <section class="panel stack access-panel">
        {ended && <p role="alert" class="message error"><Icon name="alert" /><span>{ACCESS_ENDED}</span></p>}
        {requested
          ? <p>{REQUEST_SENT}</p>
          : !ended && <p>You don't have teacher access yet.</p>}
        <p class="soft">You are signed in as <bdi>{person.email}</bdi>.</p>
        <div class="row">
          {requested ? (
            <>
              <button type="button" class="btn" disabled={busy} onClick={checkAgain}>Check again</button>
              <button type="button" class="btn alt" disabled={busy} onClick={() => void act(() => cancelRequest(person.uid))}>Cancel request</button>
            </>
          ) : (
            <>
              <button type="button" class="btn" disabled={busy} onClick={() => void act(() => requestAccess(person))}>Ask for access</button>
              <button type="button" class="btn alt" disabled={busy} onClick={checkAgain}>Check again</button>
            </>
          )}
        </div>
        {checkedText && <p class="small soft" role="status">{checkedText}</p>}
        {error && <p role="alert" class="message error"><Icon name="alert" /><span>{error}</span></p>}
      </section>
      {/* After the owner removed this account, only the owner can let it back in (the server refuses the code too). */}
      {!ended && <CodeForm onApproved={onChanged} />}
      {children}
      <div class="row small soft access-foot">
        <span>User ID: <code class="user-id" data-testid="user-id" ref={idText}>{person.uid}</code></span>
        <button type="button" class="text-btn small" onClick={() => void copy()}>Copy user ID</button>
        <span role="status">{copied}</span>
        <a href="privacy.html">Privacy notice</a>
      </div>
    </Layout>
  );
}

/**
 * "Have a teacher code?": the code goes only to the server, which approves the account at once if it is right. The
 * page never knows the code; wrong tries are counted and locked on the server.
 */
function CodeForm({ onApproved }: { onApproved: () => Promise<void> }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const codeField = useRef<HTMLInputElement | null>(null);

  const fail = (text: string) => {
    setNote({ text, error: true });
    requestAnimationFrame(() => codeField.current?.focus());
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (busy) return;
    if (!code.trim()) {
      fail('Enter the teacher code.');
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const { codeMessage, redeemCode } = await import('../data/teacherCode');
      const reply = await redeemCode(code);
      setCode('');
      if (reply.result !== 'ok') fail(codeMessage(reply));
      else {
        setNote({ text: codeMessage(reply), error: false });
        window.location.hash = '#home';
        await onApproved();
      }
    } catch (err) {
      fail(toAppError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="panel stack code-panel" aria-labelledby="code-title">
      <h2 id="code-title" class="small-title">Have a teacher code?</h2>
      <p class="soft small" id="code-hint">{CODE_INVITE}</p>
      <form class="stack tight" onSubmit={(e) => void submit(e)} noValidate>
        <label for="teacher-code">Teacher code</label>
        <PasswordInput id="teacher-code" value={code} autoComplete="off" what="code" onInput={setCode}
          invalid={!!note?.error} inputRef={(el) => { codeField.current = el; }}
          describedBy={note?.error ? 'code-hint code-error' : 'code-hint'} />
        <div class="row">
          <button type="submit" class="btn" disabled={busy}>{busy ? 'Checking…' : 'Use code'}</button>
        </div>
      </form>
      {note && (note.error
        ? <p id="code-error" role="alert" class="message error"><Icon name="alert" /><span>{note.text}</span></p>
        : <p role="status" class="message">{note.text}</p>)}
    </section>
  );
}
