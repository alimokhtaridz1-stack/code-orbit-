import type { ComponentChildren } from 'preact';
import { useEffect, useId, useState } from 'preact/hooks';
import type { Board } from '../data/student';
import { cleanNickname } from '../quiz/nickname';
import { ordinal, sharedPlaces, STAR_PERCENTS, STAR_RULE, starsText, withMine, type Standing } from '../quiz/stars';

export const RANKING_FAILED = 'The ranking could not be loaded. Check your internet, then load it again.';
export function StarKey() {
  return (
    <div class="ranking-stars-rule" role="img" aria-label={STAR_RULE}>
      {[STAR_PERCENTS.one, STAR_PERCENTS.two, 100].map((threshold,i) => (
        <span key={threshold}>{threshold}% <b>{String.fromCodePoint(9733).repeat(i+1)}</b></span>
      ))}
    </div>
  );
}
/** The ranking shows on the left from this width; below it, folded above the results. */
const WIDE = '(min-width: 1024px)';

/** The link's ranking as the page knows it: read when the page opens and after each finish, never live. */
export type RankingView = {
  board: { state: 'loading' } | { state: 'failed' } | { state: 'ready'; board: Board };
  /** This student: nickname and key, and their stars and place from the quiz server (when known). */
  me: { nickname: string; key: string; standing?: Standing };
  /** Loads the ranking again, after a failed load. */
  onRetry?: () => void;
};

function useWide(): boolean {
  const query = (): MediaQueryList | null => {
    try {
      return window.matchMedia(WIDE);
    } catch {
      return null;
    }
  };
  const [wide, setWide] = useState(() => query()?.matches ?? true);
  useEffect(() => {
    const q = query();
    if (!q) return undefined;
    const change = () => setWide(q.matches);
    q.addEventListener('change', change);
    return () => q.removeEventListener('change', change);
  }, []);
  return wide;
}

/** Blue stars as text: a star sign (hidden from screen readers) and the count, read as "5 stars". */
export function StarCount({ n }: { n: number }) {
  return (
    <span class="star-count">
      <span class="star-sign" aria-hidden="true">★</span>
      <span aria-hidden="true">{n}</span>
      <span class="visually-hidden">{starsText(n)}</span>
    </span>
  );
}

function Medal() {
  return (
    <svg class="medal" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path class="medal-ribbon" d="M8 2.5h3l2 6h-3zM16 2.5h-3l-2 6h3z" />
      <circle class="medal-disc" cx="12" cy="15" r="6.5" />
    </svg>
  );
}

/** The top 10 with places (ties share one), the student's row highlighted, else their own line below. */
function RankingList({ view, rule = STAR_RULE }: { view: RankingView; rule?: string | false }) {
  const { board, me } = view;
  if (board.state === 'loading') return <p class="soft small">Loading the ranking…</p>;
  if (board.state === 'failed') {
    return (
      <>
        <p class="soft small">{RANKING_FAILED}</p>
        {view.onRetry && (
          <div class="row">
            <button type="button" class="btn alt small-btn" onClick={view.onRetry}>Load ranking again</button>
          </div>
        )}
      </>
    );
  }
  const standing = me.standing;
  const isMine = (row: { nickname: string }) => {
    const c = cleanNickname(row.nickname);
    return c.ok && c.key === me.key;
  };
  const { rows, mine } = standing
    ? withMine(board.board.top, { nickname: me.nickname, stars: standing.stars }, isMine)
    : { rows: board.board.top, mine: board.board.top.findIndex(isMine) };
  const places = sharedPlaces(rows);
  const players = Math.max(standing?.players ?? 0, board.board.players, rows.length);
  return (
    <>
      {rows.length === 0 ? (
        !rule && <p class="soft small">No stars yet.</p>
      ) : (
        <ol class="ranking-list">
          {rows.map((r, i) => {
            const place = places[i]!;
            const you = i === mine;
            return (
              <li key={`${i}-${r.nickname}`} class={`ranking-row${you ? ' you' : ''}${place <= 3 ? ` top${place}` : ''}`} aria-current={you ? 'true' : undefined}>
                <span class="ranking-place">{place <= 3 && <Medal />}{ordinal(place)}</span>
                {/* The full nickname always shows (it wraps; it is never cut off), with the same text as a tooltip. */}
                <bdi class="ranking-name" dir="auto" title={r.nickname}>{r.nickname}</bdi>
                {you && <span class="ranking-you">You</span>}
                <StarCount n={r.stars} />
              </li>
            );
          })}
        </ol>
      )}
      {rule && <StarKey />}
      {standing && mine < 0 && standing.place !== null && standing.stars > 0 && (
          <p class="ranking-me">
            You: {ordinal(standing.place)} of {players} · <StarCount n={standing.stars} />
          </p>
      )}
    </>
  );
}

/**
 * The page with the link's ranking: on the left at 1024 px and wider, otherwise folded in a "Ranking" box below
 * the score panel (or not shown, with `narrow: 'hide'`). Without `view` the page has no ranking. `rule`: the star rule
 * shown under the list (the link's own mode's rule on a student page), or false for none.
 */
export function WithRanking({ view, narrow = 'fold', rule = STAR_RULE, children }: { view?: RankingView; narrow?: 'fold' | 'hide'; rule?: string | false; children: ComponentChildren }) {
  const id = useId();
  const wide = useWide();
  if (!view) return <>{children}</>;
  if (!wide) {
    if (narrow === 'hide') return <>{children}</>;
    return (
      <div class="ranked-narrow">
        {children}
        <details class="panel ranking-fold" open={view.board.state === 'ready' && view.board.board.top.length > 0}>
          <summary>Ranking</summary>
          <div class="stack tight ranking-body"><RankingList view={view} rule={rule} /></div>
        </details>
      </div>
    );
  }
  return (
    <div class="ranked">
      <aside class="panel ranking" aria-labelledby={`${id}-ranking`}>
        <h2 id={`${id}-ranking`}>Ranking</h2>
        <div class="stack tight ranking-body"><RankingList view={view} rule={rule} /></div>
      </aside>
      <div class="ranked-main">{children}</div>
    </div>
  );
}
