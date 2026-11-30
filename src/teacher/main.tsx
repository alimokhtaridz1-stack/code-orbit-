import { render } from 'preact';
import { Layout } from '../ui/Layout';

function Page() {
  return (
    <Layout area="plain" title="Teacher">
      <section class="panel"><p>Teacher</p></section>
    </Layout>
  );
}

render(<Page />, document.getElementById('app')!);
