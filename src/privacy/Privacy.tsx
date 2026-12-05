import type { ComponentChildren } from 'preact';
import { NOT_READY, type PrivacyDetails } from '../config';
import { AUTO_DELETE, AUTO_DELETE_DELAY } from '../quiz/retention';
import { BOARD_SIZE } from '../quiz/stars';
import { Icon } from '../ui/icons';
import { Layout } from '../ui/Layout';
import { DEVICE_PRIVACY, HEARTBEAT_PRIVACY, NAME_SHOWN, SIGN_IN_PROVIDER } from './copy';
import './privacy.css';

/** Shown in place of a detail the trainer has not given yet (test builds only: production builds stop). */
export const MISSING_DETAIL = 'The site owner has not added this yet.';

/** The sections below, in page order, for the Contents links at the top. The words match the headings. */
const CONTENTS: { id: string; title: string }[] = [
  { id: 'short', title: 'In short' },
  { id: 'saved', title: 'What is saved' },
  { id: 'who', title: 'Who can see it' },
  { id: 'device', title: 'On this device' },
  { id: 'how-long', title: 'Where and how long' },
  { id: 'deletion', title: 'Asking for deletion' },
  { id: 'teachers', title: 'Teachers' },
  { id: 'services', title: 'Other services' },
];

function Section({ id, title, standout, children }: { id: string; title: string; standout?: boolean; children: ComponentChildren }) {
  return (
    <section class={`panel stack${standout ? ' privacy-standout' : ''}`} aria-labelledby={`privacy-${id}`}>
      <h2 id={`privacy-${id}`}>{title}</h2>
      {children}
    </section>
  );
}

/** An email address becomes a mail link and a web address a link; anything else stays text. */
function Contact({ value }: { value: string }) {
  if (/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(value)) return <a href={`mailto:${value}`}>{value}</a>;
  if (/^https:\/\/[^\s<>"]+$/.test(value)) return <a href={value} rel="noopener noreferrer">{value}</a>;
  return <span dir="auto">{value}</span>;
}

const Missing = () => <strong>{MISSING_DETAIL}</strong>;

/**
 * The privacy page (design section 11, additions 6.8 and the server marking design), in short, plain sentences.
 * `details` is null while the trainer's contact, data location or retention period is missing.
 */
export function PrivacyPage({ details }: { details: PrivacyDetails | null }) {
  return (
    <Layout area="plain" title="Privacy" backLink={{ href: './', label: 'Back to Code Orbit' }}>
      {!details && (
        <section class="panel stack">
          <p class="message error" role="alert">
            <Icon name="alert" />
            <span><strong>{NOT_READY}</strong> Some privacy details are missing. Use only made-up nicknames until the site owner adds them.</span>
          </p>
        </section>
      )}

      <nav class="panel stack privacy-contents" aria-label="Contents">
        <h2>Contents</h2>
        <ul>
          {CONTENTS.map((item) => (
            <li key={item.id}><a href={`#privacy-${item.id}`}>{item.title}</a></li>
          ))}
        </ul>
      </nav>

      <Section id="short" title="In short" standout>
        <ul class="stack tight">
          <li>Students type their Logiscool username and a nickname. There are no student accounts.</li>
          <li>Only your teacher sees your username. Other students only see nicknames.</li>
          <li>Do not enter your Logiscool password.</li>
          <li>Results are for practice, not grades.</li>
          <li>{AUTO_DELETE}</li>
        </ul>
      </Section>

      <Section id="saved" title="What is saved">
        <p>For each try: your Logiscool username, nickname, start and finish times, score, stars and which questions were right.</p>
        <p>Your username is kept apart from your try, where only your teacher can read it.</p>
        <p>Code Orbit also keeps your answers to mark them. Your teacher does not see your answers.</p>
        <p>To stop misuse, it counts tries per network, using a scrambled address that is deleted within a day.</p>
        <p>No email, photo, address or password. No ads and no tracking.</p>
      </Section>

      <Section id="who" title="Who can see it">
        <ul class="stack tight">
          <li>Your teacher, for their own quiz links only.</li>
          <li>Other students see the ranking only, if it is on: the top {BOARD_SIZE} nicknames and star counts. It never shows your username.</li>
          <li>The site owner approves teachers and sees quiz names, but not your results or username.</li>
        </ul>
      </Section>

      <Section id="device" title="On this device">
        <p>{DEVICE_PRIVACY}</p>
        <p>On a shared computer, press <strong>Not you? Change</strong> on the quiz page to clear it.</p>
        <p>{HEARTBEAT_PRIVACY} It does not hold your nickname or answers. No cookies.</p>
      </Section>

      <Section id="how-long" title="Where and how long">
        <p>Kept in Google Firebase, in: {details ? <span dir="auto">{details.location}</span> : <Missing />}</p>
        <p>{details ? <span dir="auto">{details.retention}</span> : <Missing />}</p>
        <p><strong>{AUTO_DELETE}</strong> {AUTO_DELETE_DELAY} Teachers can delete tries sooner.</p>
      </Section>

      <Section id="deletion" title="Asking for deletion" standout>
        <p>Ask your teacher. Tell them the quiz and your nickname.</p>
        <p>You or your parent can also contact: {details ? <Contact value={details.contact} /> : <Missing />}</p>
      </Section>

      <Section id="teachers" title="Teachers">
        <p>Teachers sign in with Google or with email and password. Code Orbit saves their name, email and when they were approved. {NAME_SHOWN} It appears as <strong>Added by</strong> in the question bank.</p>
        <p>{SIGN_IN_PROVIDER} Google keeps the password. Wrong teacher codes are counted for up to 24 hours to stop guessing.</p>
        <p>This is not a Logiscool login. Never enter your Logiscool password.</p>
      </Section>

      <Section id="services" title="Other services">
        <p>Google provides the website hosting, Firebase and teacher sign-in (with reCAPTCHA on the teacher sign-in page only). They may use technical data, such as your IP address, to run the site.</p>
      </Section>
    </Layout>
  );
}
