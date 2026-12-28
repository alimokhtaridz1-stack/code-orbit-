import { render } from 'preact';
import { Landing } from '../public/Landing';
import { Layout } from '../ui/Layout';
import '../public/public.css';

// The quiz link in the address, read here so the landing page never loads the quiz code.
const quizId = new URLSearchParams(window.location.search).get('quiz');

const root = document.getElementById('app')!;

if(new URLSearchParams(location.search).has('class')){
  import('./Classroom').then(({Classroom})=>{
    root.replaceChildren();
    render(<Classroom/>,root);
  });
} else if (quizId === null) {
  // No quiz link: the public landing page. It needs no Firebase code, so it renders at once
  // and the heavy quiz code is never downloaded.
  root.replaceChildren();
  render(
    <Layout area="plain" title="Open your quiz link">
      <Landing />
    </Layout>,
    root,
  );
} else {
  // A quiz link: load the quiz app as its own chunk. The skeleton in index.html stays on
  // screen until it arrives, so first paint never waits for the quiz code.
  import('./App').then(
    ({ App }) => {
      root.replaceChildren();
      render(<App quizId={quizId} />, root);
    },
    () => {
      root.replaceChildren();
      render(
        <Layout area="plain" title="Could not load the quiz">
          <section class="panel stack">
            <p role="alert">Could not connect. Check your internet and try again.</p>
            <div class="row">
              <button type="button" class="btn" onClick={() => window.location.reload()}>Try again</button>
            </div>
          </section>
        </Layout>,
        root,
      );
    },
  );
}
