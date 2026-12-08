import type { CodeDisplay, CodeNode } from '../quiz/types';

type BlockNode = Extract<CodeNode, { kind: 'block' }>;

/** Values inside blocks: variable names, list names, menu choices and numbers. */
const SLOT_PATTERNS = {
  blox: [
    /(?<=^set )(?!direction )\w+(?= to )/,
    /(?<=^When I Receive )\w+/,
    /(?<=^(?:increment|decrement) ).+?(?= by:)/,
    /(?<=^repeat until )\w+(?= [<>])/,
    /(?<=^if item \d+ of )\w+/,
    /(?<=value of )\w+/,
    /(?<=^add value of \w+ to )\w+/,
    /(?<= of )\w+(?= variable )/,
    /(?<=^create clone of:? )\w+/,
  ],
  scratch: [
    /(?<=^set )\w+(?= to )/,
    /(?<=^change )\w+(?= by )/,
    /(?<=^repeat until )\w+(?= [<>])/,
    /(?<=^create clone of )\w+/,
  ],
};
const NUMBER = /(?<![\w.-])-?\d+(?:\.\d+)?(?![\w.])/;
const SLOTS = {
  blox: new RegExp([...SLOT_PATTERNS.blox, NUMBER].map((r) => r.source).join('|'), 'g'),
  scratch: new RegExp([...SLOT_PATTERNS.scratch, NUMBER].map((r) => r.source).join('|'), 'g'),
};

export type TextPart = { text: string; slot: boolean };

/** Splits block text into words and values. Joining the parts gives exactly the same text. */
export function splitSlots(text: string, style: 'blox' | 'scratch'): TextPart[] {
  const parts: TextPart[] = [];
  let at = 0;
  for (const match of text.matchAll(SLOTS[style])) {
    if (match.index > at) parts.push({ text: text.slice(at, match.index), slot: false });
    parts.push({ text: match[0], slot: true });
    at = match.index + match[0].length;
  }
  if (at < text.length) parts.push({ text: text.slice(at), slot: false });
  return parts;
}

/** Replaces symbols that screen readers often skip, and starts with a capital letter. */
function speak(text: string): string {
  const words = text
    .replace(/ < /g, ' is less than ')
    .replace(/ > /g, ' is greater than ')
    .replace(/ = /g, ' equals ')
    .replace(/(^|\s)-(?=\d)/g, '$1minus ')
    .replace(/"-"/g, 'a dash')
    .replace(/"#"/g, 'a hash sign');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function speakLego(node: BlockNode, script: number): string {
  if (node.role === 'event') {
    return script === 0 ? `When the ${node.text} key is pressed` : `When the signal ${node.text} is received`;
  }
  if (node.role === 'signal') return `Send the signal ${node.text}`;
  if (node.role === 'wait') return `Wait ${node.text.replace(/ s$/, ' seconds')}`;
  if (node.role === 'motor') return 'Turn the motor';
  return speak(node.text);
}

/** The code as lines of text, with "End repeat" and "End if" to show the nesting. */
export function codeLines(code: CodeDisplay): string[] {
  // Python: each line read with its number and how far it is moved in, since the spaces carry the meaning.
  if (code.style === 'python') {
    return code.scripts.flat().map((node, i) => {
      const level = Math.floor((node.text.length - node.text.trimStart().length) / 4);
      return `Line ${i + 1}${level > 0 ? `, moved in ${level}` : ''}: ${node.text.trim()}`;
    });
  }
  const lines: string[] = [];
  const add = (nodes: CodeNode[], script: number, numbers: string) => {
    nodes.forEach((node, i) => {
      const number = `${numbers}${i + 1}`;
      const prefix = code.style === 'steps' ? `Step ${number}: ` : '';
      if (node.kind === 'block') {
        lines.push(prefix + (code.style === 'lego' ? speakLego(node, script) : speak(node.text)));
        return;
      }
      // A LEGO-style loop only has its round count under the icon.
      const head = code.style === 'lego' && node.kind === 'loop' ? `Repeat ${node.text}` : speak(node.text);
      lines.push(`${prefix}${head}:`);
      add(node.body, script, `${number}.`);
      lines.push(node.kind === 'loop' ? 'End repeat' : 'End if');
    });
  };
  code.scripts.forEach((script, i) => {
    if (code.scripts.length > 1) lines.push(`Script ${i + 1}:`);
    add(script, i, '');
  });
  return lines;
}
