import { useId } from 'preact/hooks';
import type { Choice } from '../quiz/types';
import { describeDrawing, type ViewBox } from './drawings';
import { Drawing } from './Drawing';
import { Icon } from './icons';
import { plainText } from './plainText';
import { choiceName } from './shownAnswer';

const SHORT_TEXT = 20;

export type ChoiceInputsProps = {
  kind: 'radio' | 'checkbox';
  choices: Choice[];
  selected: string[];
  onSelect: (ids: string[]) => void; // always every selected id, in the shown order
  labelledBy: string;
  viewBox: ViewBox;
  disabled: boolean;
  /** In review: the correct choices, and the student's picks that were wrong. */
  review?: { correct: readonly string[]; wrongPicks: readonly string[] };
};

/** Real radio buttons or checkboxes that look like cards. The first four carry their keyboard number. */
export function ChoiceInputs({ kind, choices, selected, onSelect, labelledBy, viewBox, disabled, review }: ChoiceInputsProps) {
  const name = useId();
  // Console output is never squeezed into two columns: a wrapped line would look like two printed lines.
  const compact = !choices.some((c) => c.out)
    && choices.every((c) => c.drawing || ((c.text ?? '').length <= SHORT_TEXT && !(c.text ?? '').includes('\n')));
  const change = (id: string, on: boolean) => {
    if (kind === 'radio') onSelect([id]);
    else onSelect(choices.map((c) => c.id).filter((other) => (other === id ? on : selected.includes(other))));
  };
  return (
    <div class={`choices ${compact ? 'compact' : ''}`} role={kind === 'radio' ? 'radiogroup' : 'group'} aria-labelledby={labelledBy}>
      {choices.map((choice, i) => {
        const on = selected.includes(choice.id);
        const mark = review ? (review.correct.includes(choice.id) ? 'correct' : review.wrongPicks.includes(choice.id) ? 'wrong' : '') : '';
        return (
          <label key={choice.id} class={`choice ${on ? 'selected' : ''} ${mark === 'correct' ? 'review-correct' : mark === 'wrong' ? 'review-wrong' : ''} ${choice.drawing ? 'has-drawing' : ''}`}>
            {i < 4 && <span class="choice-key" aria-hidden="true">{i + 1}</span>}
            <input
              type={kind}
              name={name}
              value={choice.id}
              checked={on}
              disabled={disabled}
              onChange={(e) => change(choice.id, e.currentTarget.checked)}
            />
            {choice.out
              ? <OutputLabel text={choiceName(choice, i)} />
              : choice.mono
              ? <code class="choice-label choice-code" dir="ltr">{choiceName(choice, i)}</code>
              : <span class="choice-label" dir="auto">{plainText(choiceName(choice, i))}</span>}
            {on && <Icon name="check" class="choice-tick" />}
            {mark === 'correct' && <span class="review-tag">Correct answer</span>}
            {mark === 'wrong' && <span class="review-tag">Your answer</span>}
            {choice.drawing && (
              <Drawing segments={choice.drawing} viewBox={viewBox} label={describeDrawing(choice.drawing)} />
            )}
          </label>
        );
      })}
    </div>
  );
}

/** Printed output, shown like a console. A screen reader hears how many lines there are and each line. */
function OutputLabel({ text }: { text: string }) {
  const lines = text.split('\n');
  if (lines.length < 2) return <samp class="choice-label choice-code choice-out" dir="ltr">{text}</samp>;
  return (
    <span class="choice-out-wrap">
      <samp class="choice-label choice-code choice-out" dir="ltr" aria-hidden="true">{text}</samp>
      <span class="visually-hidden">{`${lines.length} lines: ${lines.join(', ')}`}</span>
    </span>
  );
}
