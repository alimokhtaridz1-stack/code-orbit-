import type { QuestionDef } from '../quiz/content';
import { levelOf } from '../quiz/levels';

/** Teacher pages only: Easy, Medium or Hard for a built-in question. Students never see it. */
export function LevelChip({ question }: { question: QuestionDef }) {
  const level = levelOf(question);
  if (!level) return null;
  return <span class="chip level" aria-label={`Level: ${level.title}`}>{level.title}</span>;
}
