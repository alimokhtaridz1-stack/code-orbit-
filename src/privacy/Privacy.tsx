import type { ComponentChildren } from 'preact';
import { NOT_READY, type PrivacyDetails } from '../config';
import { AUTO_DELETE, AUTO_DELETE_DELAY } from '../quiz/retention';
import { BOARD_SIZE, RANKING_PRIVACY } from '../quiz/stars';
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
  { id: 'not-saved', title: 'What is not saved' },
  { id: 'why', title: 'Why it is saved' },
  { id: 'who', title: 'Who can see it' },
  { id: 'ranking', title: 'The ranking' },
  { id: 'teachers', title: 'Teachers' },
  { id: 'device', title: 'On this device' },
  { id: 'where', title: 'Where it is kept' },
  { id: 'how-long', title: 'How long it is kept' },
  { id: 'deletion', title: 'Asking for deletion' },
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
    <Layout area="plain" title="Privacy" backLink={{ href: './', label: 'Back to MyLogiBoard' }}>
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
        <p>For a standalone quiz, enter a nickname. You can add a class name or student ID if you want.</p>
        <p>Please use a made-up nickname, not your real name. Your teacher uses your nickname to see how your practice is going.</p>
        <p>To join a class, use the class code or link and your Logiscool username. Choose a nickname the first time you join your branch. We don’t check your username with Logiscool.</p>
        <p>On standalone quiz links, your class name / student ID is optional. Only your teacher can see it, so they can tell which student each nickname is. Do not enter your Logiscool password.</p>
      </Section>

      <Section id="saved" title="What is saved">
        <p>We save your username and nickname on your class list. Your teacher can see them for their own class. We also save your username as the student ID for each class try.</p>
        <p>For each try, MyLogiBoard saves in Google Firebase: your nickname, and your class name / student ID if you added one. It also saves when you started and finished, how long you took, what ended the try (you or the timer), your score for each section, your blue stars, which questions were right or wrong, and how many tries you did.</p>
        <p>Your class name / student ID is kept apart from your try, where only your teacher can read it. It is never put on the try itself, and other students never see it.</p>
        <p>MyLogiBoard saves your questions and answers so you can continue a try and get your score. After you finish, the teacher who made the quiz can review your answers with you.</p>
        <p>To stop misuse, the quiz server counts class entry requests. It also counts how many tries are started from each network. It keeps only a scrambled form of the network address, and deletes it automatically, usually within a day.</p>
      </Section>

      <Section id="not-saved" title="What is not saved">
        <p>MyLogiBoard does not ask for or save a student's real name, email, Logiscool password, photo or address. It has no ads and no tracking.</p>
        <p>It never asks for a password. Do not enter your Logiscool password. The class name / student ID box takes only the text you type there, such as your class and number.</p>
      </Section>

      <Section id="why" title="Why it is saved">
        <p>Your tries are saved to mark them, and so your teacher can see what the class finds easy or hard.</p>
        <p>Your class name / student ID is saved so your teacher can tell which student a nickname is, on different quiz links too.</p>
        <p>Your teacher may use this to help you practise. For classes, your username also helps us find your branch nickname when you come back.</p>
      </Section>

      <Section id="who" title="Who can see it">
        <ul class="stack">
          <li>Your teacher can see your results and class name / student ID only for their own quiz links. Answers from older tries that promised privacy stay hidden.</li>
          <li>Other teachers cannot see your results. The site owner approves teachers and can see quiz names, but not your results or your class name / student ID.</li>
          <li>Other students can see the branch ranking and any standalone quiz rankings your teacher turns on. They never see your class name / student ID. See below.</li>
        </ul>
      </Section>

      <Section id="ranking" title="The ranking">
        <p>Students and teachers in your branch can see your nickname and stars on the branch ranking after your first star. Stars from all your classes in that branch count together. Your username stays off the ranking. A new semester clears the ranking.</p>
        <p>For standalone quizzes, the following applies. {RANKING_PRIVACY}</p>
        <p>If you are in the top {BOARD_SIZE}, the ranking shows your nickname with your star count. It shows no scores, times or tries. It never shows your class name / student ID. It is only for that quiz link.</p>
      </Section>

      <Section id="teachers" title="Teachers">
        <p>Teachers sign in with Google, or with email and password. MyLogiBoard saves the teacher's name, email and user ID, and when they were approved (by the site owner or with a teacher code). If the site owner removes a teacher, MyLogiBoard keeps a note of when, so a teacher code cannot add them back.</p>
        <p>To stop guessing, tries with a wrong teacher code are counted for up to 24 hours after the last one, with a scrambled network address.</p>
        <p>{SIGN_IN_PROVIDER} Google keeps the password. MyLogiBoard never saves it.</p>
        <p>{NAME_SHOWN} It appears as <strong>Added by</strong> in the shared question bank.</p>
        <p>This is not a Logiscool login. Never enter your Logiscool password.</p>
      </Section>

      <Section id="device" title="On this device">
        <p>For a class quiz, this tab keeps your username, nickname, class code and progress so you can refresh during a try. Finish and press Exit before sharing a device.</p>
        <p>On standalone quiz links, this is what happens. {DEVICE_PRIVACY}</p>
        <p>On a shared computer, press <strong>Not you? Change</strong> on the quiz page to remove everything for that quiz, including your nickname and your class name / student ID.</p>
        <p>{HEARTBEAT_PRIVACY} It holds only dates and the names of the Firebase parts in use. It does not hold your nickname or answers.</p>
        <p>MyLogiBoard uses no cookies. A teacher stays signed in on their browser until they press Sign out.</p>
      </Section>

      <Section id="where" title="Where it is kept">
        <p>Saved tries and quiz links are kept in Google Firebase, in this location: {details ? <span dir="auto">{details.location}</span> : <Missing />}</p>
      </Section>

      <Section id="how-long" title="How long it is kept">
        <p>{details ? <span dir="auto">{details.retention}</span> : <Missing />}</p>
        <p><strong>{AUTO_DELETE}</strong> {AUTO_DELETE_DELAY}</p>
        <p>We keep your class list while the class is active. Daily cleanup marks past semesters as archived and removes your username and nickname from each class list 30 days after archiving. We keep a coded version of your username and your nickname in your branch so you can use the same nickname next semester.</p>
        <p>The student ID saved with a try is deleted together with that try. For standalone quizzes on this device, your nickname and your class name / student ID stay until you clear them.</p>
        <p>Saved homework, including pictures and the author’s display name, is shared with approved trainers. They can download a PDF or make a separate copy. PDFs are generated on your device. Only the author or site owner can edit or delete an assignment. Deleted homework can be restored for 30 days. Deleting it does not remove other trainers’ copies or downloads.</p>
        <p>Teachers can delete tries sooner, at any time. Closing a quiz link does not delete its results.</p>
      </Section>

      <Section id="deletion" title="Asking for deletion" standout>
        <p>Ask your teacher to delete your tries. Tell them the quiz and your nickname. Deleting a try removes the ID saved with it. To request removal from a class list or your branch profile, contact the site owner.</p>
        <p>You or your parent can also contact: {details ? <Contact value={details.contact} /> : <Missing />}</p>
      </Section>

      <Section id="services" title="Other services">
        <p>Google provides the website hosting, Firebase and teacher sign-in, including reCAPTCHA on the teacher sign-in page. They may use technical data, such as your IP address, to run the site. Student pages do not use reCAPTCHA. MyLogiBoard adds no other services.</p>
      </Section>
    </Layout>
  );
}
