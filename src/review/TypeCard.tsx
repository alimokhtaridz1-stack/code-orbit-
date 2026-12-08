import { builtInQuestions } from '../quiz/content';
import type { AnswerType, Template } from '../quiz/types';
import { WORDS } from '../quiz/words';
import { levelIdOf, LEVELS } from '../quiz/levels';
import { Icon } from '../ui/icons';
import { lessonsFor, rangeText, wordingToCheck } from './details';
import { TryQuestion } from './TryQuestion';

export const ANSWER_TYPES: Record<AnswerType, string> = {
  single: 'Choose one',
  multiple: 'Choose all correct answers',
  text: 'Type an answer',
  order: 'Put in order',
};

/** Everything the trainer needs to check one built-in question type. */
export function TypeCard({ template: t, seed }: { template: Template; seed: number }) {
  const def = builtInQuestions(t.courseIds[0]!).find((q) => q.kind === 'generated' && q.templateId === t.id)!;
  return (
    <article class="panel stack type-card" id={`type-${t.id}`} aria-labelledby={`title-${t.id}`}>
      <h3 class="row" id={`title-${t.id}`}><span class="chip">{t.id}</span> {t.title}</h3>
      <dl class="details">
        <div><dt>Courses</dt><dd>{t.courseIds.join(' and ')}</dd></div>
        <div><dt>Related lessons</dt><dd>{lessonsFor(t)}</dd></div>
        <div><dt>Level (teachers only)</dt><dd>{LEVELS.find((l) => l.id === levelIdOf(t.id))?.title ?? ''}</dd></div>
        <div><dt>Answer type</dt><dd>{ANSWER_TYPES[t.answerType]}</dd></div>
        <div>
          <dt>Number ranges</dt>
          <dd>
            <ul>
              {Object.entries(t.ranges).map(([name, rule]) => <li key={name}>{rangeText(rule)}</li>)}
              {t.usesWords && <li>Words: the built-in list of {WORDS.length} words</li>}
            </ul>
          </dd>
        </div>
      </dl>
      <TryQuestion def={def} seed={seed} name={t.id}>
        {(attempt) =>
          wordingToCheck(attempt.questions[0]!.code).map((wording) => (
            <p key={wording} class="check-note">
              <Icon name="alert" />
              <span>Please check in SchoolCode: <strong>{wording}</strong> was not seen in official material.</span>
            </p>
          ))}
      </TryQuestion>
    </article>
  );
}
