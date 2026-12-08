import type { CodeNode } from '../quiz/types';
import { splitSlots } from './codeText';

type Style = 'blox' | 'scratch';

function BlockText({ text, style }: { text: string; style: Style }) {
  return (
    <>
      {splitSlots(text, style).map((part, i) =>
        part.slot ? <span key={i} class="slot">{part.text}</span> : part.text)}
    </>
  );
}

/** Stacked blocks for the blox and scratch styles. Loops and ifs wrap around the blocks inside them. */
export function BlockScript({ nodes, style }: { nodes: CodeNode[]; style: Style }) {
  return (
    <div class="script">
      {nodes.map((node, i) =>
        node.kind === 'block' ? (
          <div key={i} class={`blk role-${node.role}`}><BlockText text={node.text} style={style} /></div>
        ) : (
          <div key={i} class="wrap-block">
            <div class="blk role-control"><BlockText text={node.text} style={style} /></div>
            <BlockScript nodes={node.body} style={style} />
            <div class="wrap-end" />
          </div>
        ))}
    </div>
  );
}
