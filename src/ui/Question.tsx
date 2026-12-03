import type { Ref } from 'preact';
import { useId } from 'preact/hooks';
import type { Answer, QuestionInstance } from '../data/schema';
import type { StudentQuestion } from '../quiz/studentView';
import { ChoiceInputs } from './ChoiceInputs';
import { CodeView } from './CodeView';
import { Drawing } from './Drawing';
import { describeDrawing, GRID, sharedViewBox } from './drawings';
import { OrderInput } from './OrderInput';
import { plainText } from './plainText';
import { QuestionPicture } from './QuestionPicture';
import { QuestionResult } from './QuestionResult';
import type { VerdictWords } from './Verdict';

/**
 * Turns on review mode. `correct` is the mark for this question; `words` changes the verdict's words, and
 * `focusRef` lets the page move the keyboard to the result (practice checks).
 */
export type QuestionReview = { correct: boolean; words?: VerdictWords; focusRef?: Ref<HTMLDivElement> };
/**
 * A question with its answer key (teacher previews, and results that show answers), or as the quiz server sends
 * it to a student, without one. Review mode needs the key.
 */
export type ShownQuestion = QuestionInstance | StudentQuestion;
const hasKey = (q: ShownQuestion): q is QuestionInstance => 'key' in q;
export const answerTypeOf = (q: ShownQuestion): Answer['type'] => (hasKey(q) ? q.key.type : q.answerType);

export type QuestionProps = {
  question: ShownQuestion;
  answer?: Answer; // undefined if there is no answer yet
  onAnswer: (answer: Answer) => void; // always a complete answer. Not called in review mode
  review?: QuestionReview;
  /** The drawing-grid note: in full, or folded away after the first drawing question of a try. */
  gridNote?: 'full' | 'collapsed';
};

const INSTRUCTIONS: Record<Answer['type'], string> = {
  single: 'Choose one answer.',
  multiple: 'Choose all correct answers.',
  text: 'Type your answer.',
  order: 'Drag the items into order, or use the arrow buttons. If the order is already right, choose Use this order.',
};

/** The items in the order of the answer, or as given if there is no usable answer. */
function orderedChoices(question: ShownQuestion, answer: Answer | undefined) {
  if (answer?.type !== 'order') return question.choices;
  const items = answer.itemIds.flatMap((id) => question.choices.find((c) => c.id === id) ?? []);
  return new Set(items).size === question.choices.length && items.length === question.choices.length
    ? items
    : question.choices;
}

/** One question with its code, picture or target. The page keeps the answer. */
export function Question({ question: q, answer, onAnswer, review, gridNote = 'full' }: QuestionProps) {
  const id = useId();
  const type = answerTypeOf(q);
  const drawings = q.choices.flatMap((c) => (c.drawing ? [c.drawing] : []));
  if (q.target) drawings.push(q.target);
  const viewBox = sharedViewBox(drawings);
  // The help line is shown only when answering, so review mode points at the prompt alone.
  const labelledBy = review ? `${id}-prompt` : `${id}-prompt ${id}-help`;
  const selected =
    answer?.type === 'single' ? [answer.choiceId] : answer?.type === 'multiple' ? answer.choiceIds : [];
  // In review the choice cards show the correct answer and the student's wrong picks, from the answer key.
  let reviewMarks: { correct: string[]; wrongPicks: string[] } | undefined;
  if (review && hasKey(q)) {
    if (q.key.type === 'single') {
      const picked = answer?.type === 'single' ? [answer.choiceId] : [];
      const right = q.key.choiceId;
      reviewMarks = { correct: [right], wrongPicks: picked.filter((id) => id !== right) };
    } else if (q.key.type === 'multiple') {
      const correctIds = new Set(q.key.choiceIds);
      const picked = answer?.type === 'multiple' ? answer.choiceIds : [];
      reviewMarks = { correct: [...q.key.choiceIds], wrongPicks: picked.filter((id) => !correctIds.has(id)) };
    }
  }

  return (
    <div class="question">
      <p class="prompt" id={`${id}-prompt`} dir="auto">{plainText(q.prompt)}</p>
      {q.notes.map((note, i) => <p key={i} class="note" dir="auto">{plainText(note)}</p>)}
      {drawings.length > 0 && (gridNote === 'collapsed' ? (
        <details class="grid-note">
          <summary>About the drawing</summary>
          <p class="note">
            Each small square is {GRID} steps wide. X goes right and Y goes up. The dot is the start, at (0, 0).
          </p>
        </details>
      ) : (
        <p class="note">
          Each small square is {GRID} steps wide. X goes right and Y goes up. The dot is the start, at (0, 0).
        </p>
      ))}
      <div class={`question-parts ${q.code || q.target || q.picture ? 'two' : ''}`}>
        {(q.code || q.target || q.picture) && (
          <div class="stack question-media">
            {q.picture && <QuestionPicture picture={q.picture} />}
            {q.target && (
              <figure class="target">
                <figcaption>Target drawing</figcaption>
                <Drawing segments={q.target} viewBox={viewBox} label={`Target drawing. ${describeDrawing(q.target)}`} />
              </figure>
            )}
            {q.code && <CodeView code={q.code} />}
          </div>
        )}
        <div class="answer-area">
          {!review && <p class="soft" id={`${id}-help`}>{INSTRUCTIONS[type]}</p>}
          {type === 'single' && (
            <ChoiceInputs
              kind="radio" choices={q.choices} selected={selected} viewBox={viewBox} labelledBy={labelledBy}
              disabled={!!review} onSelect={([choiceId]) => onAnswer({ type, choiceId: choiceId! })}
              {...(reviewMarks ? { review: reviewMarks } : {})}
            />
          )}
          {type === 'multiple' && (
            <ChoiceInputs
              kind="checkbox" choices={q.choices} selected={selected} viewBox={viewBox} labelledBy={labelledBy}
              disabled={!!review} onSelect={(choiceIds) => onAnswer({ type, choiceIds })}
              {...(reviewMarks ? { review: reviewMarks } : {})}
            />
          )}
          {type === 'text' && !review && (
            <>
              <label class="answer-label" id={`${id}-answer-label`} for={`${id}-answer`}>Your answer</label>
              <input
                id={`${id}-answer`}
                type="text" dir="auto" autocomplete="off" autocapitalize="off" spellcheck={false}
                aria-labelledby={`${labelledBy} ${id}-answer-label`} value={answer?.type === 'text' ? answer.value : ''}
                onInput={(e) => onAnswer({ type, value: e.currentTarget.value })}
              />
            </>
          )}
          {type === 'order' && !review && (
            <OrderInput
              key={`${q.questionId} ${('valueKey' in q ? q.valueKey : undefined) ?? ''}`}
              items={orderedChoices(q, answer)} answered={answer?.type === 'order'} labelledBy={labelledBy}
              onOrder={(itemIds) => onAnswer({ type, itemIds })}
            />
          )}
        </div>
      </div>
      {review && hasKey(q) && (
        <QuestionResult
          question={q} answer={answer} correct={review.correct} viewBox={viewBox}
          {...(review.words ? { words: review.words } : {})} {...(review.focusRef ? { focusRef: review.focusRef } : {})}
        />
      )}
    </div>
  );
}
