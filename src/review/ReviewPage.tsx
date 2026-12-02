import { STARTER_COURSES } from '../quiz/courses';
import { TEMPLATES } from '../quiz/templates/registry';
import { Icon } from '../ui/icons';
import { Layout } from '../ui/Layout';
import { DialogExample } from './DialogExample';
import { SAMPLES } from './samples';
import { TryQuestion } from './TryQuestion';
import { ANSWER_TYPES, TypeCard } from './TypeCard';

/** The starter sections that have built-in types (Start and Signals and cloning have none yet). */
const SECTIONS = STARTER_COURSES[0]!.sections.filter((s) => TEMPLATES.some((t) => t.sectionId === s.id));

/** All 28 built-in question types, then examples of teacher-written questions and shared parts. */
export function ReviewPage() {
  return (
    <Layout area="plain" title="Question review">
      <p class="trainer-note">
        <Icon name="alert" />
        <span>
          This page is <strong>only for the trainer</strong>. It is <strong>not part of the published site</strong>.
          Please check all {TEMPLATES.length} question types. New values makes another version, like a student's next try.
        </span>
      </p>
      <div class="review-columns">
        <nav class="section-nav" aria-label="Sections">
          <ol>
            {SECTIONS.map((section, i) => (
              <li key={section.id}><a href={`#section-${section.id}`}><span class="order-number">{i + 1}</span>{section.title}</a></li>
            ))}
          </ol>
          <a href="#samples">Fixed question examples</a>
          <a href="#parts">Page layouts and dialog</a>
        </nav>
        <div class="stack review-sections">
          {SECTIONS.map((section, i) => (
            <section key={section.id} class="stack" id={`section-${section.id}`} aria-labelledby={`heading-${section.id}`}>
              <h2 id={`heading-${section.id}`}>{i + 1}. {section.title}</h2>
              {TEMPLATES.filter((t) => t.sectionId === section.id).map((t) => (
                <TypeCard key={t.id} template={t} seed={TEMPLATES.indexOf(t) + 1} />
              ))}
            </section>
          ))}

          <section class="stack" id="samples" aria-labelledby="heading-samples">
            <h2 id="heading-samples">Fixed question examples</h2>
            <p class="soft">Teachers will be able to write questions like these. This is made-up data.</p>
            {SAMPLES.map((def, i) => def.kind === 'fixed' && (
              <article key={def.id} class="panel stack sample-card" id={def.id} aria-labelledby={`title-${def.id}`}>
                <h3 id={`title-${def.id}`}>{def.title}</h3>
                <p class="soft small">Answer type: {ANSWER_TYPES[def.fixed.answerType]}</p>
                <TryQuestion def={def} seed={100 + i} name={def.title} />
              </article>
            ))}
          </section>

          <section class="panel stack" id="parts" aria-labelledby="heading-parts">
            <h2 id="heading-parts">Page layouts and dialog</h2>
            <p>This page uses the plain layout. These examples use the layouts with a menu:</p>
            <div class="row">
              <a class="btn alt" href="review.html?layout=student">Student layout</a>
              <a class="btn alt" href="review.html?layout=teacher">Teacher layout</a>
            </div>
            <DialogExample />
          </section>
        </div>
      </div>
    </Layout>
  );
}
