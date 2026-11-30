import { useId } from 'preact/hooks';
import type { Choice } from '../quiz/types';
import { describeDrawing, type ViewBox } from './drawings';
import { Drawing } from './Drawing';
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
};

/** Real radio buttons or checkboxes that look like cards. */
export function ChoiceInputs({ kind, choices, selected, onSelect, labelledBy, viewBox, disabled }: ChoiceInputsProps) {
  const name = useId();
  const compact = choices.every((c) => c.drawing || (c.text ?? '').length <= SHORT_TEXT);
  const change = (id: string, on: boolean) => {
    if (kind === 'radio') onSelect([id]);
    else onSelect(choices.map((c) => c.id).filter((other) => (other === id ? on : selected.includes(other))));
  };
  return (
    <div class={`choices ${compact ? 'compact' : ''}`} role={kind === 'radio' ? 'radiogroup' : 'group'} aria-labelledby={labelledBy}>
      {choices.map((choice, i) => {
        const on = selected.includes(choice.id);
        return (
          <label key={choice.id} class={`choice ${on ? 'selected' : ''} ${choice.drawing ? 'has-drawing' : ''}`}>
            <input
              type={kind}
              name={name}
              value={choice.id}
              checked={on}
              disabled={disabled}
              onChange={(e) => change(choice.id, e.currentTarget.checked)}
            />
            <span class="choice-label" dir="auto">{plainText(choiceName(choice, i))}</span>
            {choice.drawing && (
              <Drawing segments={choice.drawing} viewBox={viewBox} label={describeDrawing(choice.drawing)} />
            )}
          </label>
        );
      })}
    </div>
  );
}
