import { useId } from 'preact/hooks';
import type { QuestionInstance } from '../data/schema';

export type GuideStyle = 'lego' | 'scratch';

/** The guides a section needs: one for each LEGO-style or Scratch-style code style in its questions. */
export function guideStyles(questions: readonly QuestionInstance[]): GuideStyle[] {
  const styles = new Set(questions.map((q) => q.code?.style));
  return (['lego', 'scratch'] as const).filter((s) => styles.has(s));
}

const GUIDES: Record<GuideStyle, { title: string; points: string[] }> = {
  lego: {
    title: 'How to read LEGO-style code',
    points: [
      'Each script is a row of picture blocks. Read it from left to right. The text under a block goes with it.',
      'The first block says when the script starts: a key means a button is pressed, and an envelope with an arrow going in means a signal arrives.',
      'An hourglass waits for that many seconds. An envelope with an arrow going out sends a signal. The green block turns the motor.',
      'Blocks inside a loop frame run again and again. The number of times is at the bottom of the frame, next to the loop arrow.',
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
export function Guide({ style, onClose }: { style: GuideStyle; onClose: () => void }) {
  const id = useId();
  const guide = GUIDES[style];
  return (
    <section class="guide stack" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>{guide.title}</h3>
      <ul>
        {guide.points.map((p) => <li key={p}>{p}</li>)}
      </ul>
      <p class="soft small">The timer keeps running while you read this.</p>
      <div class="row">
        <button type="button" class="btn alt" onClick={onClose}>Close guide</button>
      </div>
    </section>
  );
}
