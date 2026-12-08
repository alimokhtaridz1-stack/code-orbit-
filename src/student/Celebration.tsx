import { useEffect, useState } from 'preact/hooks';
import { streakBadge } from '../quiz/streak';
import { Icon } from '../ui/icons';

/** One celebration to play: the streak it is for, and a number that changes each time, so it plays again. */
export type Burst = { streak: number; seq: number };

/** How long a celebration stays on the page. The CSS animations end a little before this. */
export const CELEBRATION_MS = 1_600;
/** Bright palette fills only (theme.css). */
const COLOURS = ['--sun', '--pink', '--cyan', '--green', '--violet', '--orange', '--blue'];
const PIECES = 16;

const reducedMotion = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/** Confetti and stars flying out from the middle: plain spans that CSS animates once. */
function pieces() {
  return Array.from({ length: PIECES }, (_, i) => {
    const angle = Math.round((360 / PIECES) * i + (i % 2 ? 9 : -6));
    const style = {
      '--a': `${angle}deg`,
      '--d': `${90 + ((i * 37) % 70)}px`,
      '--spin': `${(i % 2 ? 1 : -1) * (180 + ((i * 53) % 180))}deg`,
      '--c': `var(${COLOURS[i % COLOURS.length]})`,
      '--delay': `${(i % 4) * 30}ms`,
    };
    return <span key={i} class={i % 3 === 0 ? 'spark star' : 'spark'} style={style} />;
  });
}

/**
 * A short streak celebration: a badge such as "3 in a row!" and a burst of confetti and stars. It sits in a polite
 * live region anchored just above the thing it celebrates (out of the page flow, inside a `.celebrate-at` parent),
 * never takes clicks and never moves the keyboard. `align` says which edge of that parent the badge lines up
 * with; `delayMs` waits before it plays. With reduced motion only the badge fades in and out. Nothing keeps
 * running: the pieces are removed after CELEBRATION_MS.
 */
export function Celebration({ burst, align = 'end', delayMs = 0 }: { burst: Burst | null; align?: 'start' | 'end'; delayMs?: number }) {
  const [shown, setShown] = useState<Burst | null>(null);
  useEffect(() => {
    if (!burst) return undefined;
    let end: ReturnType<typeof setTimeout> | undefined;
    const begin = setTimeout(() => {
      setShown(burst);
      end = setTimeout(() => setShown(null), CELEBRATION_MS);
    }, delayMs);
    return () => {
      clearTimeout(begin);
      if (end) clearTimeout(end);
    };
  }, [burst?.seq]);
  const calm = shown ? reducedMotion() : false;
  return (
    <div class={`celebration ${align}`} aria-live="polite">
      {shown && (
        <div key={shown.seq} class={`celebration-play${calm ? ' calm' : ''}`}>
          {!calm && <div class="burst" aria-hidden="true">{pieces()}</div>}
          <p class="streak-badge"><Icon name="star" />{streakBadge(shown.streak)}</p>
        </div>
      )}
    </div>
  );
}
