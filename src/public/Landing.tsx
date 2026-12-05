import { AUTO_DELETE } from '../quiz/retention';
import { Icon } from '../ui/icons';
import { GoogleLogo } from './GoogleLogo';

/**
 * The public landing page for a visitor with no quiz link. The page frame (Layout) gives it the one h1;
 * this component is everything under it: what Code Orbit is, the teacher and student paths, how it works,
 * a picture of the teacher results page drawn in HTML and CSS, and short answers to common questions.
 * It loads no Firebase code: teachers sign in on the teacher page.
 */
export function Landing() {
  return (
    <div class="landing stack">
      <div class="landing-top">
        <p class="landing-lede">
          Free practice quizzes for the Logiscool Visual Programming Exam (courses 221 and 212).
        </p>
        <p class="landing-signin"><a class="landing-signin-link" href="teacher.html">Teacher sign-in</a></p>
      </div>

      <section aria-labelledby="landing-paths">
        <h2 id="landing-paths" class="visually-hidden">Two ways in</h2>
        <div class="landing-paths">
          <section class="panel stack landing-card" aria-labelledby="landing-teachers">
            <h3 id="landing-teachers">For teachers</h3>
            <p>Make a quiz link, share it with your class and see what to teach next.</p>
            <p class="landing-cta">
              <a class="google-btn" href="teacher.html"><GoogleLogo /><span>Sign in with Google</span></a>
            </p>
            <p class="small soft card-note">New teacher accounts need approval.</p>
          </section>
          <section class="panel stack landing-card landing-card-student" aria-labelledby="landing-students">
            <h3 id="landing-students"><span class="card-icon"><Icon name="start" /></span>For students</h3>
            <p>Open the quiz link from your teacher.</p>
          </section>
        </div>
      </section>

      <section class="stack" aria-labelledby="landing-how">
        <h2 id="landing-how">How Code Orbit works</h2>
        <ol class="landing-how">
          <li>
            <span class="step-badge" aria-hidden="true">1</span>
            <div class="stack tight">
              <h3>A teacher creates a quiz link</h3>
              <p>Pick questions, set a time limit and share the link.</p>
            </div>
          </li>
          <li>
            <span class="step-badge" aria-hidden="true">2</span>
            <div class="stack tight">
              <h3>Students open the link and practise</h3>
              <p>They type their Logiscool username and a nickname, answer the questions and earn stars.</p>
            </div>
          </li>
          <li>
            <span class="step-badge" aria-hidden="true">3</span>
            <div class="stack tight">
              <h3>The teacher sees what to teach next</h3>
              <p>See scores and the concepts the class found hardest.</p>
            </div>
          </li>
        </ol>
      </section>

      <section class="stack" aria-labelledby="landing-results">
        <h2 id="landing-results">See results at a glance</h2>
        <DashboardIllustration />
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
            <p>No. They open the quiz link and type their Logiscool username and a nickname. There is no student password.</p>
          </details>
          <details>
            <summary>Who sees the Logiscool username?</summary>
            <p>Only the student&apos;s teacher. Other students only see nicknames in the ranking.</p>
          </details>
          <details>
            <summary>Is Code Orbit made by Logiscool?</summary>
            <p>No. Code Orbit is unofficial practice. It is not made or approved by Logiscool.</p>
          </details>
          <details>
            <summary>What does the teacher see?</summary>
            <p>Usernames, nicknames, scores, stars and the hardest concepts. Results can be downloaded as a spreadsheet.</p>
          </details>
          <details>
            <summary>How long are results kept?</summary>
            <p>{AUTO_DELETE}</p>
          </details>
        </div>
      </section>

      <section class="panel stack landing-privacy" aria-labelledby="landing-privacy">
        <h2 id="landing-privacy"><span class="card-icon"><Icon name="lock" /></span>Private by design</h2>
        <ul class="landing-privacy-list">
          <li>We keep the Logiscool username, nickname, scores and stars.</li>
          <li>Only the teacher sees the username.</li>
          <li>No student accounts and no ads.</li>
          <li>{AUTO_DELETE}</li>
        </ul>
        <p><a href="privacy.html">Read the privacy page</a></p>
      </section>
    </div>
  );
}

/**
 * The teacher results page, drawn in HTML and CSS with made-up numbers, so the landing loads no picture
 * and stays fast. The drawing itself is decoration for screen readers; the caption says what it shows.
 */
function DashboardIllustration() {
  return (
    <figure class="dash-figure">
      <div class="dash" aria-hidden="true">
        <div class="dash-head">
          <span class="dash-dot dash-dot-pink" />
          <span class="dash-dot dash-dot-sun" />
          <span class="dash-dot dash-dot-green" />
          <span class="dash-title">Student results</span>
        </div>
        <div class="dash-stats">
          <div><span class="dash-num">18</span><span class="dash-label">Nicknames</span></div>
          <div><span class="dash-num">42</span><span class="dash-label">Finished tries</span></div>
          <div><span class="dash-num">76%</span><span class="dash-label">Average best score</span></div>
          <div><span class="dash-num">3</span><span class="dash-label">In progress</span></div>
        </div>
        <div class="dash-cols">
          <div class="dash-box">
            <p class="dash-box-title">Teach next</p>
            <div class="dash-bar-row"><span>Nested loops</span><span class="dash-bar"><span class="dash-fill fill-54" /></span><span class="dash-pct">54%</span></div>
            <div class="dash-bar-row"><span>Signals</span><span class="dash-bar"><span class="dash-fill fill-63" /></span><span class="dash-pct">63%</span></div>
            <div class="dash-bar-row"><span>Cloning</span><span class="dash-bar"><span class="dash-fill fill-71" /></span><span class="dash-pct">71%</span></div>
          </div>
          <div class="dash-box">
            <p class="dash-box-title">Best scores</p>
            <div class="dash-row"><span>CodeCat</span><span class="dash-stars"><Icon name="star" /><Icon name="star" /><Icon name="star" /></span><span class="dash-pct">91%</span></div>
            <div class="dash-row"><span>OrbitFox</span><span class="dash-stars"><Icon name="star" /><Icon name="star" /></span><span class="dash-pct">82%</span></div>
            <div class="dash-row"><span>PixelBee</span><span class="dash-stars"><Icon name="star" /><Icon name="star" /></span><span class="dash-pct">74%</span></div>
          </div>
        </div>
      </div>
      <figcaption class="small soft">
        Example results page (made-up numbers).
      </figcaption>
    </figure>
  );
}
