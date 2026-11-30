import { render } from 'preact';
import { Layout, type MenuItem } from '../ui/Layout';

const MENU: MenuItem[] = [
  { id: 'start', label: 'Start', icon: 'start', current: true, href: './' },
  { id: 'results', label: 'Results', icon: 'results', disabled: true },
];

function Page() {
  return (
    <Layout area="student" title="Start" user={{ name: 'Welcome', detail: 'Student' }} menu={MENU}>
      <section class="panel"><p>Quiz</p></section>
    </Layout>
  );
}

render(<Page />, document.getElementById('app')!);
