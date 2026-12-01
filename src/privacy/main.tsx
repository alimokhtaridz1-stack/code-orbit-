import { render } from 'preact';
import { Layout } from '../ui/Layout';
import { RANKING_PRIVACY } from '../quiz/stars';

function Page() {
  return (
    <Layout area="plain" title="Privacy">
      <section class="panel"><p>Privacy</p></section>
      <section class="panel stack" aria-labelledby="privacy-ranking">
        <h2 id="privacy-ranking">Ranking</h2>
        <p>{RANKING_PRIVACY} The ranking shows only nicknames and star counts for that link: no scores, times or tries.</p>
      </section>
    </Layout>
  );
}

render(<Page />, document.getElementById('app')!);
