import type { ComponentChildren } from 'preact';
import type { CodeNode } from '../quiz/types';

/** Our own pictures, drawn on a 48 x 48 grid. */
const PICTURES = {
  key: (
    <>
      <rect x="8" y="10" width="32" height="30" rx="6" />
      <rect x="14" y="13" width="20" height="18" rx="4" />
      <path d="M24 17v9M20 23l4 4 4-4" />
    </>
  ),
  receive: (
    <>
      <path d="M6 20v20h36V20L24 32z" />
      <path d="M6 20l8-5M42 20l-8-5M24 5v17M18 17l6 6 6-6" />
    </>
  ),
  send: (
    <>
      <path d="M4 14h26v22H4zM4 15l13 11 13-11" />
      <path d="M33 25h11M39 19l6 6-6 6" />
    </>
  ),
  hourglass: (
    <>
      <path d="M12 6h24M12 42h24M15 6c0 10 9 11 9 18s-9 8-9 18M33 6c0 10-9 11-9 18s9 8 9 18" />
      <path d="M19 38l5-6 5 6z" class="fill" />
    </>
  ),
  motor: (
    <>
      <rect x="5" y="18" width="24" height="20" rx="4" />
      <path d="M29 28h6M11 18v20M17 18v20" />
      <circle cx="38" cy="28" r="4" />
      <path d="M27 12a12 12 0 0 1 16 5M44 10v8h-8" />
    </>
  ),
  loop: <path d="M12 30a13 13 0 1 1 5 7M8 23l4 8 8-4" />,
};
type PictureName = keyof typeof PICTURES;

function Picture({ name }: { name: PictureName }) {
  return <svg class="lego-icon" data-icon={name} viewBox="0 0 48 48" focusable="false">{PICTURES[name]}</svg>;
}

function Tile({ picture, text, colour }: { picture: PictureName; text: ComponentChildren; colour: 'yellow' | 'green' }) {
  return (
    <div class="lego-block">
      <div class={`lego-tile ${colour}`}><Picture name={picture} /></div>
      <span class="lego-label">{text}</span>
    </div>
  );
}

/** The first script starts with a key press. Later scripts start when a signal arrives. */
function pictureFor(role: Extract<CodeNode, { kind: 'block' }>['role'], script: number): PictureName {
  if (role === 'event') return script === 0 ? 'key' : 'receive';
  if (role === 'signal') return 'send';
  return role === 'wait' ? 'hourglass' : 'motor';
}

function LegoBlocks({ nodes, script }: { nodes: CodeNode[]; script: number }) {
  return (
    <>
      {nodes.map((node, i) =>
        node.kind === 'block' ? (
          <Tile
            key={i}
            picture={pictureFor(node.role, script)}
            text={node.text}
            colour={node.role === 'motor' ? 'green' : 'yellow'}
          />
        ) : (
          <div key={i} class="lego-loop">
            <div class="lego-loop-body">
              <LegoBlocks nodes={node.body} script={script} />
            </div>
            <div class="lego-loop-foot">
              <Picture name="loop" />
              <span class="lego-label">{node.text}</span>
            </div>
          </div>
        ))}
    </>
  );
}

/** One row of picture blocks, from left to right. */
export function LegoScript({ nodes, index }: { nodes: CodeNode[]; index: number }) {
  return <div class="lego-script"><LegoBlocks nodes={nodes} script={index} /></div>;
}
