import { render } from 'preact';
import { Layout } from '../ui/Layout';

function Page() {
  return (
    <Layout area="plain" title="Privacy">
      <section class="panel"><p>Privacy</p></section>
    </Layout>
  );
}

render(<Page />, document.getElementById('app')!);
