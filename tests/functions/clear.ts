// Clearing the Firestore emulator between server tests. The ranking triggers (rankOnTry, rankOnQuiz) run after a
// test's last call and hold Firestore transactions for a moment; a clear that lands on one of them gets
// "409 Transaction lock timeout" from the emulator. That is the emulator's own lock, not a test result, so the
// clear waits and tries again (at most 5 times), and any other error, or the 5th failure, still fails the test.
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing';

export async function clearFirestore(env: RulesTestEnvironment, tries = 5): Promise<void> {
  for (let i = 1; ; i++) {
    try {
      await env.clearFirestore();
      return;
    } catch (e) {
      const lock = String(e instanceof Error ? e.message : e).includes('Transaction lock timeout');
      if (!lock || i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
}
