import { describe, expect, it } from 'vitest';
import { handOffResults, RESULTS_QUIZ_KEY, takeResultsHandoff, type HandoffStore } from '../../src/teacher/resultsHandoff';

function store(): HandoffStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
  };
}

describe('results handoff', () => {
  it('stores the quiz under the shared key and reads it back once', () => {
    const s = store();
    handOffResults('quiz-1', s);
    expect(s.map.get(RESULTS_QUIZ_KEY)).toBe('quiz-1');
    expect(RESULTS_QUIZ_KEY).toBe('code-orbit:results-quiz');
    expect(takeResultsHandoff(s)).toBe('quiz-1');
    // Read once: a second read (a reload) finds nothing.
    expect(takeResultsHandoff(s)).toBeNull();
    expect(s.map.size).toBe(0);
  });

  it('gives null when nothing was handed off, and clears a blank value', () => {
    const s = store();
    expect(takeResultsHandoff(s)).toBeNull();
    s.setItem(RESULTS_QUIZ_KEY, '  ');
    expect(takeResultsHandoff(s)).toBeNull();
    expect(s.map.size).toBe(0);
  });

  it('a newer handoff replaces the older one', () => {
    const s = store();
    handOffResults('quiz-1', s);
    handOffResults('quiz-2', s);
    expect(takeResultsHandoff(s)).toBe('quiz-2');
  });

  it('survives a store that refuses, and a missing store', () => {
    const refusing: HandoffStore = {
      getItem: () => { throw new Error('refused'); },
      setItem: () => { throw new Error('refused'); },
      removeItem: () => { throw new Error('refused'); },
    };
    expect(() => handOffResults('quiz-1', refusing)).not.toThrow();
    expect(takeResultsHandoff(refusing)).toBeNull();
    expect(() => handOffResults('quiz-1', null)).not.toThrow();
    expect(takeResultsHandoff(null)).toBeNull();
  });
});
