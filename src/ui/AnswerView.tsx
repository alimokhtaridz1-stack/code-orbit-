import { describeDrawing, type ViewBox } from './drawings';
import { Drawing } from './Drawing';
import { plainText } from './plainText';
import type { ShownAnswer } from './shownAnswer';

/** An answer people can read: text, a drawing, or items in order. A blank answer says "No answer". */
export function AnswerView({ answer, viewBox }: { answer: ShownAnswer; viewBox: ViewBox }) {
  if (answer.values.length === 0) return <p class="no-answer">No answer</p>;
  const List = answer.ordered ? 'ol' : 'ul';
  return (
    <List class={`shown-answer ${answer.values.length === 1 ? 'one' : ''}`}>
      {answer.values.map((value, i) => (
        <li key={i}>
          {value.out
            ? <samp class="shown-value choice-code choice-out" dir="ltr">{value.text}</samp>
            : value.mono
            ? <code class="shown-value choice-code" dir="ltr">{value.text}</code>
            : <span class="shown-value" dir="auto">{plainText(value.text)}</span>}
          {value.drawing && (
            <Drawing segments={value.drawing} viewBox={viewBox} label={describeDrawing(value.drawing)} />
          )}
        </li>
      ))}
    </List>
  );
}
