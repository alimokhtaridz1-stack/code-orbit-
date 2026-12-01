import { Icon } from './icons';

/** The words for right and wrong. Practice checks say Right and Not right. */
export type VerdictWords = { good: string; bad: string };
const MARKED: VerdictWords = { good: 'Correct', bad: 'Incorrect' };

/** Correct or Incorrect as a word and an icon, so it does not rely on colour. */
export function Verdict({ correct, words = MARKED }: { correct: boolean; words?: VerdictWords }) {
  return (
    <span class={`verdict ${correct ? 'good' : 'bad'}`}>
      <Icon name={correct ? 'check' : 'cross'} />{correct ? words.good : words.bad}
    </span>
  );
}
