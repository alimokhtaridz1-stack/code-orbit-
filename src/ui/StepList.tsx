import type { CodeNode } from '../quiz/types';

/** Plain-language steps, numbered 1, 2, 3 and 3.1, 3.2 inside a loop or an if. */
export function StepList({ nodes, parent = '' }: { nodes: CodeNode[]; parent?: string }) {
  return (
    <div class="steps">
      {nodes.map((node, i) => {
        const number = `${parent}${i + 1}`;
        return (
          <div key={i} class="step">
            <span class="step-number">{number}</span>
            <span class="step-text">{node.text}</span>
            {node.kind !== 'block' && <StepList nodes={node.body} parent={`${number}.`} />}
          </div>
        );
      })}
    </div>
  );
}
