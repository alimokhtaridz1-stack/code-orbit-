/** Colour classes for one line of Mix (Python) code, like the Scoolcode editor. Display only. */
export type PyPart = { text: string; kind: 'keyword' | 'num' | 'string' | 'call' | 'plain' };

const KEYWORDS = new Set(['when', 'for', 'in', 'if', 'elif', 'else', 'while', 'def', 'return', 'pass', 'and', 'not', 'True', 'False', 'ref']);

export function pythonParts(line: string): PyPart[] {
  const out: PyPart[] = [];
  const re = /("[^"]*"?|'[^']*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)(\s*\()?|(\s+|[^\w\s"']+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    if (m[1] !== undefined) out.push({ text: m[1], kind: 'string' });
    else if (m[2] !== undefined) out.push({ text: m[2], kind: 'num' });
    else if (m[3] !== undefined) {
      const word = m[3];
      out.push({ text: word, kind: KEYWORDS.has(word) ? 'keyword' : m[4] !== undefined ? 'call' : 'plain' });
      if (m[4] !== undefined) out.push({ text: m[4], kind: 'plain' });
    } else out.push({ text: m[0], kind: 'plain' });
  }
  return out;
}
