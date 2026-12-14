import { useEffect, useRef, useState } from 'preact/hooks';
import { STARTER_COURSES } from '../quiz/courses';
import { ALL_TEMPLATES, TEMPLATES } from '../quiz/templates/registry';
import { Icon } from '../ui/icons';
import { Layout } from '../ui/Layout';
import { DialogExample } from './DialogExample';
import { SAMPLES } from './samples';
import { TryQuestion } from './TryQuestion';
import { ANSWER_TYPES, TypeCard } from './TypeCard';

/**
 * The starter sections with built-in types: the Blox ones of 221/212, then the Mix ones of 312 (marked 312), then the
 * Python ones of 431 (marked 431).
 */
const MIX_COURSE = STARTER_COURSES.find((c) => c.id === '312')!;
const PY_COURSE = STARTER_COURSES.find((c) => c.id === '431')!;
const SECTIONS = [
  ...STARTER_COURSES[0]!.sections.filter((s) => TEMPLATES.some((t) => t.sectionId === s.id)),
  ...MIX_COURSE.sections.map((s) => ({ id: s.id, title: `312: ${s.title}` })),
  ...PY_COURSE.sections.map((s) => ({ id: s.id, title: `431: ${s.title}` })),
];

/** Every part the section links jump to, in page order. */
const NAV_IDS = [...SECTIONS.map((s) => `section-${s.id}`), 'samples', 'parts'];

/**
 * Which part is on screen now, for the section links. The part crossing the middle band of the
 * screen counts as current; the first part starts as current before anything scrolls.
 */
function useCurrentSection(): string {
  const [current, setCurrent] = useState(NAV_IDS[0]!);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const seen = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setCurrent(entry.target.id);
      },
      { rootMargin: '-40% 0px -55% 0px' },
    );
    for (const id of NAV_IDS) {
      const el = document.getElementById(id);
      if (el) seen.observe(el);
    }
    return () => seen.disconnect();
  }, []);
  return current;
}

/** All built-in question types (Blox, then Mix), then examples of teacher-written questions and shared parts. */
export function ReviewPage() {
  const current = useCurrentSection();
  const nav = useRef<HTMLElement>(null);
  // On narrow screens the links are one sideways row; keep the current chip in sight inside it.
  useEffect(() => {
    const bar = nav.current;
    const chip = bar?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!bar || !chip || bar.scrollWidth <= bar.clientWidth) return;
    // The sticky bar is the chip's offset parent, so offsetLeft is its place inside the row.
    const left = chip.offsetLeft;
    if (left < bar.scrollLeft || left + chip.offsetWidth > bar.scrollLeft + bar.clientWidth) {
      bar.scrollLeft = left - 8;
    }
  }, [current]);
  const mark = (id: string) => (current === id ? ('true' as const) : undefined);
  return (
    <Layout area="plain" title="Question review">
      <p class="trainer-note">
        <Icon name="alert" />
        <span>
          This page is <strong>only for the teacher</strong>. It is <strong>not part of the published site</strong>.
          Please check all {ALL_TEMPLATES.length} question types. Press New values to make a new version of the question, like a student's next try.
        </span>
      </p>
      <div class="review-columns">
        <nav class="section-nav" aria-label="Sections" ref={nav}>
          <ol>
            {SECTIONS.map((section, i) => (
              <li key={section.id}>
                <a href={`#section-${section.id}`} aria-current={mark(`section-${section.id}`)}>
                  <span class="order-number">{i + 1}</span>{section.title}
                </a>
              </li>
            ))}
          </ol>
          <a href="#samples" aria-current={mark('samples')}>Fixed question examples</a>
          <a href="#parts" aria-current={mark('parts')}>Page layouts and dialog</a>
        </nav>
        <div class="stack review-sections">
          {SECTIONS.map((section, i) => (
            <section key={section.id} class="stack" id={`section-${section.id}`} aria-labelledby={`heading-${section.id}`}>
              <h2 id={`heading-${section.id}`}>{i + 1}. {section.title}</h2>
              {ALL_TEMPLATES.filter((t) => t.sectionId === section.id).map((t) => (
                <TypeCard key={t.id} template={t} seed={ALL_TEMPLATES.indexOf(t) + 1} />
              ))}
            </section>
          ))}

          <section class="stack" id="samples" aria-labelledby="heading-samples">
            <h2 id="heading-samples">Fixed question examples</h2>
            <p class="soft">Teachers can write questions like these. This is made-up data.</p>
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
