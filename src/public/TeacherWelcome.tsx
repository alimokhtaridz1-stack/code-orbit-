/**
 * The short welcome beside (on phones, above) the teacher sign-in form: what Code Orbit is and how it works,
 * in three steps. It is part of the sign-in page, so a teacher who lands here first knows what signing in gives them.
 */
export function TeacherWelcome() {
  return (
    <section class="teacher-welcome stack" aria-labelledby="teacher-welcome-title">
      <h2 id="teacher-welcome-title">Welcome, teacher</h2>
      <p class="welcome-lede">
        Practice quizzes for the Logiscool Visual Programming Exam (courses 221 and 212).
        Sign in to create links and see results.
      </p>
      <ol class="welcome-steps">
        <li><span class="step-badge" aria-hidden="true">1</span><span>Create a quiz link for your class.</span></li>
        <li><span class="step-badge" aria-hidden="true">2</span><span>Students open the link and practise with a nickname.</span></li>
        <li><span class="step-badge" aria-hidden="true">3</span><span>See scores and the concepts to teach next.</span></li>
      </ol>
      <p class="small soft welcome-note">
        <span class="welcome-note-text">Students never sign in here. They use the quiz link you give them. </span>
        <a href="./">See how Code Orbit works</a>
      </p>
    </section>
  );
}
