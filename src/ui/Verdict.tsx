import { Icon } from './icons';

/** Correct or Incorrect as a word and an icon, so it does not rely on colour. */
export function Verdict({ correct }: { correct: boolean }) {
  return (
    <span class={`verdict ${correct ? 'good' : 'bad'}`}>
      <Icon name={correct ? 'check' : 'cross'} />{correct ? 'Correct' : 'Incorrect'}
    </span>
  );
}
