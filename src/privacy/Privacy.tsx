import type { ComponentChildren } from 'preact';
import { NOT_READY, type PrivacyDetails } from '../config';
import { AUTO_DELETE, AUTO_DELETE_DELAY } from '../quiz/retention';
import { BOARD_SIZE, RANKING_PRIVACY } from '../quiz/stars';
import { Layout } from '../ui/Layout';
import { DEVICE_PRIVACY, HEARTBEAT_PRIVACY, NAME_SHOWN, SERVER_PRIVACY, SIGN_IN_PROVIDER } from './copy';
import './privacy.css';

/** Shown in place of a detail the trainer has not given yet (test builds only: production builds stop). */
export const MISSING_DETAIL = 'The site owner has not added this yet.';

function Section({ id, title, children }: { id: string; title: string; children: ComponentChildren }) {
  return (
    <section class="panel stack" aria-labelledby={`privacy-${id}`}>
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
    <Layout area="plain" title="Privacy">
      {!details && (
        <section class="panel stack">
          <p class="message error" role="alert"><strong>{NOT_READY}</strong> Some privacy details are missing. Use only made-up nicknames until the site owner adds them.</p>
        </section>
      )}

      <Section id="short" title="In short">
        <p>Code Orbit is a practice quiz for the Visual Programming exam. Students do not sign in. They type a nickname only.</p>
        <p>Please use a made-up nickname, not your real name. Your teacher uses your nickname to see how your practice is going.</p>
        <p>Results are for practice. They are not official grades.</p>
      </Section>

      <Section id="saved" title="What is saved">
        <p>{SERVER_PRIVACY}</p>
        <p>For each try, this means your nickname, when you started and finished, and how long you took. It also means what ended the try (you or the timer). It also means your score for each section, your blue stars, and which questions were right or wrong.</p>
        <p>The quiz server keeps the questions of each try and your answers. It needs them to mark your answers and to let you continue your try. The correct answers never reach your device before your results. In practice mode, you see each correct answer after you check that question.</p>
      </Section>

      <Section id="not-saved" title="What is not saved">
        <p>Code Orbit does not ask for or save a student's real name, email, account, photo or address. It has no ads and no tracking.</p>
      </Section>

      <Section id="why" title="Why it is saved">
        <p>Your tries are saved so the quiz server can mark them fairly. They also show your teacher what the class finds easy or hard.</p>
        <p>Your teacher may use this to help you practise. Nothing is used for anything else.</p>
      </Section>

      <Section id="who" title="Who can see it">
        <ul class="stack">
          <li>Your teacher can see the nickname, scores, times, stars, number of tries and which questions were right or wrong. They see this only for their own quiz links.</li>
          <li>Other teachers cannot see your results. The site owner approves teachers and can see quiz names, but not your results.</li>
          <li>Other students can see only the ranking, if it is on. See below.</li>
        </ul>
      </Section>

      <Section id="ranking" title="The ranking">
        <p>{RANKING_PRIVACY}</p>
        <p>If you are in the top {BOARD_SIZE}, the ranking shows your nickname with your star count. It shows no scores, times or tries. It is only for that quiz link.</p>
      </Section>

      <Section id="teachers" title="Teachers">
        <p>Teachers sign in with Google, or with email and password. Code Orbit saves the teacher's name, email and user ID, and when they were approved (by the site owner or with a teacher code). If the site owner removes a teacher, Code Orbit keeps a note of when, so a teacher code cannot add them back.</p>
        <p>Wrong teacher code tries are counted for up to 24 hours after the last one, with a scrambled network address, to stop guessing.</p>
        <p>{SIGN_IN_PROVIDER} Google keeps the password. Code Orbit never saves it.</p>
        <p>{NAME_SHOWN} It appears as <strong>Added by</strong> in the shared question bank.</p>
        <p>This is not a Logiscool login. Never enter your Logiscool password.</p>
      </Section>

      <Section id="device" title="On this device">
        <p>{DEVICE_PRIVACY}</p>
        <p>On a shared computer, press <strong>Not you?</strong> on the quiz page to remove everything for that quiz.</p>
        <p>{HEARTBEAT_PRIVACY} It holds only dates and the names of the Firebase parts in use. It does not hold your nickname or answers.</p>
        <p>Code Orbit uses no cookies. A teacher stays signed in only until they close the browser.</p>
      </Section>

      <Section id="where" title="Where it is kept">
        <p>Saved tries and quiz links are kept in Google Firebase, in this location: {details ? <span dir="auto">{details.location}</span> : <Missing />}</p>
        <p>The website itself is on Firebase Hosting, run by Google.</p>
      </Section>

      <Section id="how-long" title="How long it is kept">
        <p>{details ? <span dir="auto">{details.retention}</span> : <Missing />}</p>
        <p><strong>{AUTO_DELETE}</strong> {AUTO_DELETE_DELAY}</p>
        <p>Teachers can delete tries sooner, at any time. Closing a quiz link does not delete its results.</p>
      </Section>

      <Section id="deletion" title="Asking for deletion">
        <p>Ask your teacher to delete your tries. Tell them the quiz and your nickname. Teachers can delete tries at any time.</p>
        <p>You or your parent can also contact: {details ? <Contact value={details.contact} /> : <Missing />}</p>
      </Section>

      <Section id="services" title="Other services">
        <p>Google runs the website (Firebase Hosting), Firebase and teacher sign-in, including reCAPTCHA on the teacher sign-in page. They may use technical data, such as your IP address, to run the site. Student pages do not use reCAPTCHA. Code Orbit adds no other services.</p>
      </Section>
    </Layout>
  );
}
