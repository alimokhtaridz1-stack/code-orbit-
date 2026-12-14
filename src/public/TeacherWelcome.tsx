/**
 * The short welcome beside (on phones, above) the teacher sign-in form: what Code Orbit is and how it works,
 * in three steps. It is part of the sign-in page, so a teacher who lands here first knows what signing in gives them.
 */
export function TeacherWelcome() {
  return (
    <section class="teacher-welcome stack" aria-labelledby="teacher-welcome-title">
      <h2 id="teacher-welcome-title">Welcome, teacher</h2>
      <p class="welcome-lede">
        Free coding practice for Logiscool students: Visual Programming, Mix and Python.
      </p>
      <ol class="welcome-steps">
        <li><span class="step-badge" aria-hidden="true">1</span><span>Make a quiz link.</span></li>
        <li><span class="step-badge" aria-hidden="true">2</span><span>Students practise with a nickname.</span></li>
        <li><span class="step-badge" aria-hidden="true">3</span><span>See what to teach next.</span></li>
      </ol>
      <p class="small soft welcome-note">
        <a href="./">About Code Orbit</a>
      </p>
    </section>
  );
}
