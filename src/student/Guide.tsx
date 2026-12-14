import { useId } from 'preact/hooks';
import type { CodeDisplay } from '../quiz/types';

export type GuideStyle = 'lego' | 'scratch' | 'python';

/**
 * The guides a question needs: one if its code is LEGO-style or Scratch-style, or Python code of course 431
 * (its types are P1A ... P8J; the Mix code of 312 has none).
 */
export function guideStyles(question: { code?: CodeDisplay; templateId?: string }): GuideStyle[] {
  const style = question.code?.style;
  if (style === 'python') return /^P[1-8][A-R]$/.test(question.templateId ?? '') ? ['python'] : [];
  return style === 'lego' || style === 'scratch' ? [style] : [];
}

const GUIDES: Record<GuideStyle, { title: string; points: string[] }> = {
  lego: {
    title: 'How to read LEGO-style code',
    points: [
      'Each script is a row of picture blocks. Read it from left to right. The text under a block goes with it.',
      'The first block says when the script starts. A key means a button is pressed. An envelope with an arrow going in means a signal arrives.',
      'The hourglass waits for the seconds shown under it. An envelope with an arrow going out sends a signal. The green block turns the motor.',
      'Blocks inside a loop frame run again and again. The number of times is at the bottom of the frame, next to the loop arrow.',
    ],
  },
  python: {
    title: 'How to read Python code',
    points: [
      'Read the code from top to bottom. Each print starts a new line in the console, unless it has end="...".',
      'Lists and text count from 0: the first item is [0], the second is [1].',
      'range(a, b) stops before b. A slice like [a:b] also stops before b.',
      'The spaces at the start of a line show which lines are inside an if or a loop.',
    ],
  },
  scratch: {
    title: 'How to read Scratch-style code',
    points: [
      'Each script is a stack of blocks. Read it from top to bottom.',
      'The block at the top says when the script starts, for example when the flag is clicked.',
      'Blocks inside a loop run again and again. "repeat until" checks its condition first, and stops when the condition is true.',
    ],
  },
};

/** A short guide to one code style. It does not stop the timer. */
export function Guide({ style, onClose, id: regionId }: { style: GuideStyle; onClose: () => void; id?: string }) {
  const id = useId();
  const guide = GUIDES[style];
  return (
    <section class="guide stack" id={regionId} aria-labelledby={`${id}-title`}>
      <div class="row between guide-head">
        <h3 id={`${id}-title`}>{guide.title}</h3>
        <button type="button" class="btn alt small-btn guide-close" onClick={onClose}>Close guide</button>
      </div>
      <ol class="guide-steps">
        {guide.points.map((p) => <li key={p}>{p}</li>)}
      </ol>
      <p class="guide-timer-note">The timer keeps running while you read this.</p>
    </section>
  );
}
