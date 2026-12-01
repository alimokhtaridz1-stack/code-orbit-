import type { Ref } from 'preact';
import type { Answer, QuestionInstance } from '../data/schema';
import { AnswerView } from './AnswerView';
import type { ViewBox } from './drawings';
import { Explanation } from './Explanation';
import { correctAnswer, givenAnswer } from './shownAnswer';
import { Verdict, type VerdictWords } from './Verdict';

export type QuestionResultProps = {
  question: QuestionInstance;
  answer: Answer | undefined;
  correct: boolean;
  viewBox: ViewBox;
  /** Other words for the verdict (practice checks). */
  words?: VerdictWords;
  /** Makes the result focusable, so the page can move the keyboard to it after a check. */
  focusRef?: Ref<HTMLDivElement>;
};

/** The bottom part of a question in review mode. */
export function QuestionResult({ question, answer, correct, viewBox, words, focusRef }: QuestionResultProps) {
  return (
    <div class="stack question-result" ref={focusRef} tabIndex={focusRef ? -1 : undefined}>
      <Verdict correct={correct} {...(words ? { words } : {})} />
      <div class="answer-pair">
        <div class={`answer-box your-answer ${correct ? 'good' : 'bad'}`}>
          <div class="answer-title">Your answer</div>
          <AnswerView answer={givenAnswer(question, answer)} viewBox={viewBox} />
        </div>
        <div class="answer-box correct-answer good">
          <div class="answer-title">Correct answer</div>
          <AnswerView answer={correctAnswer(question)} viewBox={viewBox} />
        </div>
      </div>
      <Explanation lines={question.explanation} />
    </div>
  );
}
