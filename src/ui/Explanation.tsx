import { plainText } from './plainText';

/** The reasons for the correct answer, one paragraph for each part. */
export function Explanation({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <div class="explanation">
      <div class="answer-title">Explanation</div>
      {lines.map((line, i) => <p key={i} dir="auto">{plainText(line)}</p>)}
    </div>
  );
}
