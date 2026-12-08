import type { CodeNode } from '../quiz/types';
import { pythonParts } from './pythonTokens';

/** Mix (Python) code with line numbers and Scoolcode-like colours. Each block node is one line; spaces are kept. */
export function PythonView({ nodes }: { nodes: CodeNode[] }) {
  return (
    <ol class="py-lines">
      {nodes.map((node, i) => (
        <li key={i} class="py-line">
          <span class="py-number">{i + 1}</span>
          <code class="py-text">
            {pythonParts(node.text).map((p, j) => (p.kind === 'plain' ? p.text : <span key={j} class={`py-${p.kind}`}>{p.text}</span>))}
          </code>
        </li>
      ))}
    </ol>
  );
}
