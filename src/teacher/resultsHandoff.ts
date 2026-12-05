// The one-time handoff from Home to Student results: Home stores the quiz to open, Results reads
// it once when it loads and clears it. Kept in sessionStorage so a reload does not reopen it.
// Tested in tests/unit/resultsHandoff.test.ts.

export const RESULTS_QUIZ_KEY = 'code-orbit:results-quiz';

/** The part of sessionStorage this handoff uses, so tests can pass a plain store. */
export type HandoffStore = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

const sessionStore = (): HandoffStore | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null; // storage can be refused (private mode, blocked cookies): the handoff is then skipped
  }
};

/** Asks the results page to open with this quiz chosen. */
export function handOffResults(quizId: string, store: HandoffStore | null = sessionStore()): void {
  try {
    store?.setItem(RESULTS_QUIZ_KEY, quizId);
  } catch {
    // A refused store only loses the preselection; Results still opens with the newest quiz.
  }
}

/** The quiz Home asked for, or null. Reading it clears it, so it is used once. */
export function takeResultsHandoff(store: HandoffStore | null = sessionStore()): string | null {
  try {
    const id = store?.getItem(RESULTS_QUIZ_KEY) ?? null;
    store?.removeItem(RESULTS_QUIZ_KEY);
    return id && id.trim() !== '' ? id : null;
  } catch {
    return null;
  }
}
