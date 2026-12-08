import { plainText } from './plainText';

const isRow = (line: string): boolean => line.startsWith('|');
const cells = (line: string): string[] => line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** Lines in a row that start with "|" are one table: the first line is its heading. Other lines are paragraphs. */
export function explanationParts(lines: readonly string[]): ({ kind: 'text'; text: string } | { kind: 'table'; head: string[]; rows: string[][] })[] {
  const out: ReturnType<typeof explanationParts> = [];
  for (const line of lines) {
    const last = out[out.length - 1];
    if (!isRow(line)) out.push({ kind: 'text', text: line });
    else if (last?.kind === 'table') last.rows.push(cells(line));
    else out.push({ kind: 'table', head: cells(line), rows: [] });
  }
  return out;
}

/** The reasons for the correct answer, one paragraph for each part. Step tables show how values change. */
export function Explanation({ lines }: { lines: string[] }) {
  if (lines.length === 0) return null;
  return (
    <div class="explanation">
      <div class="answer-title">Explanation</div>
      {explanationParts(lines).map((part, i) => (part.kind === 'text'
        ? <p key={i} dir="auto">{plainText(part.text)}</p>
        : (
          <div key={i} class="trace-wrap table-scroll" dir="ltr">
            <table class="trace">
              <thead><tr>{part.head.map((h, j) => <th key={j} scope="col">{h}</th>)}</tr></thead>
              <tbody>{part.rows.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )))}
    </div>
  );
}
