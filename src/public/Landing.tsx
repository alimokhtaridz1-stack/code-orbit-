import { AUTO_DELETE, RETENTION_DAYS } from '../quiz/retention';
import { Icon } from '../ui/icons';
import { GoogleLogo } from './GoogleLogo';

/** The one-line privacy summary: what the privacy page says is saved, and when it is deleted. */
export const PRIVACY_LINE =
  `We save a nickname, an optional class name or student ID, and answers, progress, scores and stars to mark and resume tries. Everything is deleted after ${RETENTION_DAYS} days. No real names, no student accounts, no ads.`;

/**
 * The public landing page for a visitor with no quiz link. The page frame (Layout) gives it the one h1;
 * this component is everything under it: what Code Orbit is, the teacher and student paths, short answers to
 * common questions, and privacy.
 * It loads no Firebase code: teachers sign in on the teacher page.
 */
export function Landing() {
  return (
    <div class="landing stack">
      <div class="landing-top">
        <p class="landing-lede">
          Free coding practice for Logiscool students: Visual Programming, Mix and Python.
          Teachers share a quiz link, students practise, and teachers see what to teach next.
        </p>
        <p class="landing-signin"><a class="landing-signin-link" href="teacher.html">Teacher sign-in</a></p>
      </div>

      <section aria-labelledby="landing-paths">
        <h2 id="landing-paths" class="visually-hidden">Two ways in</h2>
        <div class="landing-paths">
          <section class="panel stack landing-card" aria-labelledby="landing-teachers">
            <h3 id="landing-teachers">For teachers</h3>
            <p>Make a quiz link, share it with your class, and see the results.</p>
            <p class="landing-cta">
              <a class="google-btn" href="teacher.html"><GoogleLogo /><span>Sign in with Google</span></a>
            </p>
            <p class="small soft card-note">New teachers are approved by the site owner.</p>
          </section>
          <section class="panel stack landing-card landing-card-student" aria-labelledby="landing-students">
            <h3 id="landing-students"><span class="card-icon"><Icon name="start" /></span>I&apos;m a student: open your quiz link</h3>
            <ol class="landing-steps">
              <li>Open the quiz link from your teacher.</li>
              <li>Type a nickname, not your real name.</li>
              <li>Start the quiz.</li>
            </ol>
            <p class="small soft card-note">No account or password needed.</p>
          </section>
        </div>
      </section>

      <section class="stack" aria-labelledby="landing-faq">
        <h2 id="landing-faq">Questions and answers</h2>
        <div class="landing-faq">
          <details>
            <summary>Is Code Orbit free?</summary>
            <p>Yes, for students and teachers.</p>
          </details>
          <details>
            <summary>Do students need an account?</summary>
            <p>No. Students open the quiz link and type a nickname.</p>
          </details>
          <details>
            <summary>What name do students use?</summary>
            <p>A nickname, never a real name. Use the same nickname each time.</p>
          </details>
          <details>
            <summary>Is Code Orbit made by Logiscool?</summary>
            <p>No. It is unofficial practice and is not made or approved by Logiscool.</p>
          </details>
          <details>
            <summary>How long are results kept?</summary>
            <p>{AUTO_DELETE} See the <a href="privacy.html">privacy page</a> for details.</p>
          </details>
        </div>
      </section>

      <section class="panel stack landing-privacy" aria-labelledby="landing-privacy">
        <h2 id="landing-privacy"><span class="card-icon"><Icon name="lock" /></span>Private by design</h2>
        <p>{PRIVACY_LINE}</p>
        <p><a href="privacy.html">Read the privacy page</a></p>
      </section>
    </div>
  );
}
