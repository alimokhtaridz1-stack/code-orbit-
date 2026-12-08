import { useState } from 'preact/hooks';
import { Layout, type MenuItem, type TabItem } from '../ui/Layout';

const none = () => undefined;
const STUDENT_MENU: MenuItem[] = [
  { id: 'start', label: 'Start', icon: 'start', current: true, onSelect: none },
  { id: 'results', label: 'Results', icon: 'results', disabled: true, hint: 'Results appear after you finish' },
];
const TEACHER_MENU: MenuItem[] = [
  { id: 'quizzes', label: 'Quizzes', icon: 'quizzes', current: true, href: 'review.html?layout=teacher' },
  { id: 'questions', label: 'Questions', icon: 'questions', onSelect: none },
];
const TEACHER_TABS: TabItem[] = [
  { id: 'create', label: 'Create link', current: true, onSelect: none },
  { id: 'results', label: 'Student results', onSelect: none },
];

/** Sample content, so the trainer can see the menu layouts. Only the review page uses it. */
export function LayoutExample({ area }: { area: 'student' | 'teacher' }) {
  const student = area === 'student';
  const [sample, setSample] = useState(student ? 'Star7' : '221 exam practice');
  return (
    <Layout
      area={area}
      title={student ? 'Start' : 'Quizzes'}
      user={student ? { name: 'Star7', detail: 'Student' } : { name: 'Sample teacher', detail: 'Signed in with Google' }}
      menu={student ? STUDENT_MENU : TEACHER_MENU}
      tabs={student ? [] : TEACHER_TABS}
      extra={student && <span class="chip">Course 221</span>}
    >
      <section class="panel stack">
        <h2>{student ? 'Sample start page' : 'Sample teacher page'}</h2>
        <p class="soft">This shows the menu and the look. The buttons do nothing. The real page comes later.</p>
        <label class="stack">
          {student ? 'Nickname' : 'Quiz name'}
          <input
            type="text" autocomplete="off" value={sample}
            onInput={(e) => setSample(e.currentTarget.value)}
          />
        </label>
        <div class="row">
          <button type="button" class="btn">{student ? 'Start quiz' : 'Create link'}</button>
          <a class="btn alt" href="review.html">Back to question review</a>
        </div>
      </section>
    </Layout>
  );
}
