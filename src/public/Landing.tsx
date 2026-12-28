import { Icon } from '../ui/icons';

// Keep the public page independent of Firebase.
export function Landing() {
  return (
    <div class="landing stack">
      <div class="landing-top">
        <p class="landing-lede">
          Practise Visual Programming, Mix and Python.
        </p>
        <p class="landing-signin"><a class="landing-signin-link" href="teacher.html">Teacher sign-in</a></p>
      </div>

      <section aria-labelledby="landing-paths">
        <h2 id="landing-paths" class="visually-hidden">Two ways in</h2>
        <div class="landing-paths">
          <section class="panel stack landing-card" aria-labelledby="landing-teachers">
            <h3 id="landing-teachers">For teachers</h3>
            <p>Create a quiz and share it with your class.</p>
            <p class="landing-cta">
              <a class="google-btn" href="teacher.html"><span>Sign in as a trainer</span></a>
            </p>
          </section>
          <section class="panel stack landing-card landing-card-student" aria-labelledby="landing-students">
            <h3 id="landing-students"><span class="card-icon"><Icon name="start" /></span>For students</h3>
            <a class="btn" href="/?class=">Join a class</a>
            <ol class="landing-steps">
              <li>Open the quiz link from your teacher.</li>
              <li>Type a nickname, not your real name.</li>
              <li>Start the quiz.</li>
            </ol>
            <p class="small soft card-note">No account or password needed.</p>
          </section>
        </div>
      </section>

      <p class="small"><a href="privacy.html">Privacy</a></p>
    </div>
  );
}
