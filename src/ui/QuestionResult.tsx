import type { Ref } from 'preact';
import type { Answer, QuestionInstance } from '../data/schema';
import { AnswerView } from './AnswerView';
import type { ViewBox } from './drawings';
import { Explanation } from './Explanation';
import { correctAnswer, givenAnswer } from './shownAnswer';
import { Verdict, type VerdictWords } from './Verdict';

export type QuestionResultProps = {
  trainer?: 'visible' | 'private';
  question: QuestionInstance;
  answer: Answer | undefined;
  correct: boolean;
  viewBox: ViewBox;
  /** Other words for the verdict (practice checks). */
  words?: VerdictWords;
  /** Makes the result focusable, so the page can move the keyboard to it after a check. */
  focusRef?: Ref<HTMLDivElement>;
};

/**
 * The bottom part of a question in review mode. A right answer shows one box: it is the correct answer, so
 * saying it twice helps nobody. A wrong answer shows both, so they can be compared.
 */
export function QuestionResult({ question, answer, correct, viewBox, words, focusRef, trainer }: QuestionResultProps) {
  const hasExplanation = question.explanation.some((line) => line.trim() !== '');
  return (
    <div class="stack question-result" ref={focusRef} tabIndex={focusRef ? -1 : undefined}>
      <Verdict correct={correct} {...(words ? { words } : {})} />
      <div class="answer-pair">
        {(!correct || trainer) && (
          <div class={`answer-box ${trainer ? 'student-answer' : 'your-answer'} ${correct ? 'good' : 'bad'}`}>
            <div class="answer-title">{trainer ? 'Student answer' : 'Your answer'}</div>
            {trainer === 'private' ? <p>Private for this earlier try</p> :
              <AnswerView answer={givenAnswer(question, answer)} viewBox={viewBox} />}
          </div>
        )}
        <div class="answer-box correct-answer good">
          <div class="answer-title">Correct answer</div>
          <AnswerView answer={correctAnswer(question)} viewBox={viewBox} />
        </div>
      </div>
      {hasExplanation ? (
        <Explanation lines={question.explanation} />
      ) : (trainer || !correct) && (
        <div class="explanation">
          <div class="answer-title">Explanation</div>
          <p>{trainer ? 'No explanation was provided.' : 'Look at the correct answer above — what is different from yours?'}</p>
        </div>
      )}
    </div>
  );
}
