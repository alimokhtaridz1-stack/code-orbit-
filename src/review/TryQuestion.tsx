import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import type { Answer, Attempt } from '../data/schema';
import { createAttempt } from '../quiz/attempt';
import { buildContent, type QuestionDef } from '../quiz/content';
import { STARTER_COURSES } from '../quiz/courses';
import { isCorrect } from '../quiz/marking';
import { seeded } from '../quiz/random';
import { AnswerView } from '../ui/AnswerView';
import { sharedViewBox } from '../ui/drawings';
import { Explanation } from '../ui/Explanation';
import { Icon } from '../ui/icons';
import { Question } from '../ui/Question';
import { correctAnswer } from '../ui/shownAnswer';
import { Verdict } from '../ui/Verdict';

export type TryQuestionProps = {
  def: QuestionDef;
  seed: number; // the page shows the same first values each time it opens
  name: string; // tells the buttons of different cards apart
  children?: (attempt: Attempt) => ComponentChildren; // shown above the question
};

/** A question the trainer can try. It is made the same way as for students, with a one-question quiz copy. */
export function TryQuestion({ def, seed, name, children }: TryQuestionProps) {
  const rng = useRef(seeded(seed));
  const make = (previous?: Attempt) =>
    createAttempt(buildContent(STARTER_COURSES.find((c) => c.sections.some((s) => s.id === def.sectionId)) ?? STARTER_COURSES[0]!, [def]), rng.current, previous);
  const [attempt, setAttempt] = useState(() => make());
  const [answer, setAnswer] = useState<Answer>();
  const [checked, setChecked] = useState<boolean>();
  const [showResults, setShowResults] = useState(false);

  const question = attempt.questions[0]!;
  const viewBox = sharedViewBox(question.choices.flatMap((c) => (c.drawing ? [c.drawing] : [])));
  const newValues = () => {
    setAttempt(make(attempt));
    setAnswer(undefined);
    setChecked(undefined);
    setShowResults(false);
  };

  return (
    <>
      {children?.(attempt)}
      <Question
        question={question}
        answer={answer}
        onAnswer={(next) => {
          setAnswer(next);
          setChecked(undefined);
        }}
        {...(showResults ? { review: { correct: isCorrect(question, answer) } } : {})}
      />
      <div class="row try-buttons">
        {!showResults && (
          <button type="button" class="btn" aria-label={`Check my answer for ${name}`}
            onClick={() => setChecked(isCorrect(question, answer))}>
            Check my answer
          </button>
        )}
        {def.kind === 'generated' && (
          <button type="button" class="btn alt" aria-label={`New values for ${name}`} onClick={newValues}>
            <Icon name="refresh" /> New values
          </button>
        )}
        <button type="button" class="btn alt" aria-pressed={showResults} onClick={() => setShowResults(!showResults)}>
          {showResults ? 'Show question' : 'Show results view'}
        </button>
        <span class="try-result" role="status">
          {!showResults && checked !== undefined && <Verdict correct={checked} />}
        </span>
      </div>
      {!showResults && (
        <section class="answer-key" aria-label={`Answer for ${name}`}>
          <div>
            <div class="answer-title">Correct answer</div>
            <AnswerView answer={correctAnswer(question)} viewBox={viewBox} />
          </div>
          <Explanation lines={question.explanation} />
        </section>
      )}
    </>
  );
}
