import { useState } from 'preact/hooks';
import { BUILT_IN_LABEL, type Author } from '../data/bank';
import type { Answer, Attempt } from '../data/schema';
import { createAttempt } from '../quiz/attempt';
import type { QuestionDef, QuizContent } from '../quiz/content';
import { cryptoRng } from '../quiz/random';
import { AnswerView } from '../ui/AnswerView';
import { sharedViewBox } from '../ui/drawings';
import { Explanation } from '../ui/Explanation';
import { Icon } from '../ui/icons';
import { Question } from '../ui/Question';
import { correctAnswer } from '../ui/shownAnswer';

/** A one-question quiz copy, made the same way as for students. */
function makeTry(question: QuestionDef, previous?: Attempt): Attempt {
  const content: QuizContent = {
    version: 1, courseId: 'preview', courseName: 'Preview',
    sections: [{ id: question.sectionId, title: 'Preview', questions: [question] }],
  };
  return createAttempt(content, cryptoRng, previous, { shuffle: false });
}

type Made = { kind: 'ok'; attempt: Attempt } | { kind: 'error'; message: string };
const tryMake = (question: QuestionDef, previous?: Attempt): Made => {
  try {
    return { kind: 'ok', attempt: makeTry(question, previous) };
  } catch (e) {
    return { kind: 'error', message: e instanceof Error ? e.message : 'This question could not be shown.' };
  }
};

/** The small "Added by" label of a question. The name is teacher-written text, isolated in <bdi>. */
export function AddedBy({ author }: { author: Author }) {
  if (author.kind === 'builtIn') return <span class="small soft">{BUILT_IN_LABEL}</span>;
  if (author.kind === 'you') return <span class="small soft">Added by you</span>;
  return <span class="small soft">Added by <bdi>{author.name}</bdi></span>;
}

/** A valid question as students see it, with its answer and explanation. Changing-value questions can show new values. */
export function Preview({ question, author, onHide }: { question: QuestionDef; author: Author; onHide?: () => void }) {
  const [made, setMade] = useState<Made>(() => tryMake(question));
  const [answer, setAnswer] = useState<Answer>();
  if (made.kind === 'error') {
    return (
      <div class="stack tight">
        <p role="alert" class="message error"><Icon name="alert" /><span>{made.message}</span></p>
        {onHide && <div class="row"><button type="button" class="btn alt small-btn" onClick={onHide}>Hide preview</button></div>}
      </div>
    );
  }
  const shown = made.attempt.questions[0]!;
  const viewBox = sharedViewBox(shown.choices.flatMap((c) => (c.drawing ? [c.drawing] : [])));
  const changing = question.kind === 'generated';
  const newValues = () => {
    setMade(tryMake(question, made.attempt));
    setAnswer(undefined);
  };
  return (
    <div class="preview stack">
      <div class="row between">
        <h3>Preview</h3>
        <AddedBy author={author} />
      </div>
      {changing && (
        <div class="row between">
          <p class="small soft">Values change for each student.</p>
          <button type="button" class="btn alt small-btn" onClick={newValues}><Icon name="refresh" /> New values</button>
        </div>
      )}
      <Question key={shown.valueKey ?? ''} question={shown} answer={answer} onAnswer={setAnswer} />
      <section class="answer-key" aria-label="Answer">
        <div>
          <div class="answer-title">Correct answer</div>
          <AnswerView answer={correctAnswer(shown)} viewBox={viewBox} />
        </div>
        <Explanation lines={shown.explanation} />
      </section>
      {onHide && (
        <div class="row">
          <button type="button" class="btn alt small-btn" onClick={onHide}>Hide preview</button>
        </div>
      )}
    </div>
  );
}
