import type { QuestionDef } from './content';
import type { BloxTemplateId, MixTemplateId, PyTemplateId, TemplateId } from './types';

/**
 * How hard each built-in question type is, for teachers only (the owner's decision, 2026-12-08).
 * Shown on the teacher question bank, the link form and the review page. Never sent to students:
 * the student view does not include it, and question text never names a level.
 */
export const LEVELS = [
  { id: 'easy', title: 'Easy' },
  { id: 'medium', title: 'Medium' },
  { id: 'hard', title: 'Hard' },
] as const;

export type LevelId = (typeof LEVELS)[number]['id'];
export type Level = (typeof LEVELS)[number];

export const TEMPLATE_LEVEL: Record<BloxTemplateId, LevelId> = {
  '1A': 'medium', '1B': 'medium', '1C': 'hard', '1D': 'easy', '1E': 'easy', '1F': 'medium',
  '2A': 'medium', '2B': 'medium', '2C': 'medium', '2D': 'easy', '2E': 'easy', '2F': 'easy',
  '3A': 'medium', '3B': 'hard', '3C': 'hard', '3D': 'easy', '3E': 'medium', '3F': 'medium',
  '4A': 'medium', '4B': 'medium', '4C': 'hard', '4D': 'easy', '4E': 'easy', '4F': 'medium',
  '5A': 'hard', '5B': 'medium', '5C': 'hard', '5D': 'easy', '5E': 'easy', '5F': 'medium',
  '6A': 'hard', '6B': 'hard', '6C': 'hard', '6D': 'medium', '6E': 'medium', '6F': 'medium',
  '7A': 'medium', '7B': 'medium', '7C': 'hard', '7D': 'easy', '7E': 'easy', '7F': 'medium',
  '8A': 'medium', '8B': 'hard', '8C': 'medium', '8D': 'easy', '8E': 'easy', '8F': 'easy',
  '9A': 'medium', '9B': 'hard', '9C': 'hard', '9D': 'medium', '9E': 'easy', '9F': 'easy', '9G': 'medium', '9H': 'easy',
  '10A': 'medium', '10B': 'easy', '10C': 'easy', '10D': 'easy',
  '11A': 'medium', '11B': 'hard', '11C': 'easy', '11D': 'medium',
  '12A': 'easy', '12B': 'hard', '12C': 'easy', '12D': 'medium', '12E': 'medium',
  '12F': 'medium', '12G': 'medium', '12H': 'medium', '12I': 'medium', '12J': 'easy',
};

/**
 * The levels of the Mix types of course 312, from the approved catalogue: mostly Easy, few Hard, because most
 * students are young (the owner's decision, 2026-12-08). Teachers only, like TEMPLATE_LEVEL.
 */
export const MIX_LEVEL: Partial<Record<MixTemplateId, LevelId>> = {
  M1A: 'easy', M1B: 'easy', M1C: 'easy', M1D: 'easy', M1E: 'easy', M1F: 'easy', M1G: 'easy', M1H: 'medium', M1I: 'medium', M1J: 'easy', M1K: 'medium', M1L: 'medium', M1M: 'easy', M1N: 'easy', M1O: 'easy', M1P: 'easy', M1Q: 'easy', M1R: 'medium',
  M2A: 'easy', M2B: 'easy', M2C: 'medium', M2D: 'easy', M2E: 'easy', M2F: 'hard', M2G: 'medium', M2H: 'medium', M2I: 'easy', M2J: 'medium', M2K: 'medium', M2L: 'medium', M2M: 'medium', M2N: 'hard', M2O: 'easy', M2P: 'medium', M2Q: 'easy',
  M3A: 'easy', M3B: 'easy', M3C: 'easy', M3D: 'easy', M3E: 'easy', M3F: 'easy', M3G: 'medium', M3H: 'easy', M3I: 'easy', M3J: 'easy', M3K: 'easy', M3L: 'medium', M3M: 'medium', M3N: 'hard', M3O: 'easy',
  M4A: 'easy', M4B: 'easy', M4C: 'hard', M4D: 'medium', M4E: 'easy', M4F: 'medium', M4G: 'medium', M4H: 'medium', M4I: 'easy', M4J: 'medium', M4K: 'easy', M4L: 'easy', M4M: 'medium',
  M5A: 'easy', M5B: 'easy', M5C: 'easy', M5D: 'medium', M5E: 'medium', M5F: 'medium', M5G: 'medium', M5H: 'easy', M5I: 'easy', M5J: 'medium', M5K: 'hard', M5L: 'easy',
  M6A: 'easy', M6B: 'easy', M6C: 'easy', M6D: 'medium', M6E: 'easy', M6F: 'medium', M6G: 'easy', M6H: 'medium', M6I: 'medium', M6J: 'hard', M6K: 'medium', M6L: 'medium',
  M7A: 'easy', M7B: 'easy', M7C: 'medium', M7D: 'medium', M7E: 'medium', M7F: 'hard', M7G: 'medium', M7H: 'easy',
  M8A: 'easy', M8B: 'easy', M8C: 'easy', M8D: 'hard', M8E: 'hard', M8F: 'medium', M8G: 'easy', M8H: 'medium', M8I: 'medium', M8J: 'medium',
  M9A: 'easy', M9B: 'easy', M9C: 'easy', M9D: 'easy', M9E: 'easy', M9F: 'medium', M9G: 'medium', M9H: 'medium', M9I: 'easy',
};

/**
 * The levels of the Python types of course 431, from the approved catalogue (the owner's decision, 2026-12-14):
 * few Hard, because most students are young. Teachers only, like TEMPLATE_LEVEL.
 */
export const PY_LEVEL: Partial<Record<PyTemplateId, LevelId>> = {
  P1A: 'easy', P1B: 'medium', P1C: 'easy', P1D: 'easy', P1E: 'easy', P1F: 'medium', P1G: 'easy', P1H: 'medium', P1I: 'easy', P1J: 'medium', P1K: 'easy', P1L: 'medium', P1M: 'easy', P1N: 'medium',
  P2A: 'easy', P2B: 'medium', P2C: 'easy', P2D: 'medium', P2E: 'easy', P2F: 'medium', P2G: 'easy', P2H: 'medium', P2I: 'hard', P2J: 'easy', P2K: 'medium', P2L: 'easy', P2M: 'medium', P2N: 'easy',
  P3A: 'medium', P3B: 'easy', P3C: 'easy', P3D: 'easy', P3E: 'medium', P3F: 'medium', P3G: 'hard', P3H: 'hard', P3I: 'easy', P3J: 'hard', P3K: 'easy', P3L: 'easy', P3M: 'medium', P3N: 'medium',
  P4A: 'easy', P4B: 'easy', P4C: 'medium', P4D: 'medium', P4E: 'easy', P4F: 'medium', P4G: 'medium', P4H: 'hard', P4I: 'easy', P4J: 'hard', P4K: 'easy', P4L: 'medium',
  P5A: 'easy', P5B: 'easy', P5C: 'medium', P5D: 'medium', P5E: 'medium', P5F: 'easy', P5G: 'medium', P5H: 'hard', P5I: 'medium', P5J: 'easy', P5K: 'easy', P5L: 'medium',
  P6A: 'easy', P6B: 'easy', P6C: 'easy', P6D: 'medium', P6E: 'easy', P6F: 'medium', P6G: 'medium', P6H: 'easy', P6I: 'hard', P6J: 'easy', P6K: 'medium', P6L: 'medium', P6M: 'medium', P6N: 'easy', P6O: 'medium', P6P: 'hard',
  P7A: 'easy', P7B: 'easy', P7C: 'easy', P7D: 'medium', P7E: 'easy', P7F: 'medium', P7G: 'hard', P7H: 'medium', P7I: 'medium', P7J: 'hard', P7K: 'medium', P7L: 'medium', P7M: 'easy',
  P8A: 'easy', P8B: 'easy', P8C: 'easy', P8D: 'medium', P8E: 'hard', P8F: 'medium', P8G: 'medium', P8H: 'hard', P8I: 'medium', P8J: 'easy',
};

/** The level ID of a built-in type, Blox, Mix or Python. Undefined for an ID that is not a built-in type. */
export function levelIdOf(id: TemplateId): LevelId | undefined {
  if (Object.hasOwn(PY_LEVEL, id)) return PY_LEVEL[id as PyTemplateId];
  if (Object.hasOwn(MIX_LEVEL, id)) return MIX_LEVEL[id as MixTemplateId];
  return Object.hasOwn(TEMPLATE_LEVEL, id) ? TEMPLATE_LEVEL[id as BloxTemplateId] : undefined;
}

/** The level of a built-in question. Teacher-written questions have none. */
export function levelOf(q: QuestionDef): Level | undefined {
  if (q.kind !== 'generated') return undefined;
  const id = levelIdOf(q.templateId);
  return LEVELS.find((l) => l.id === id);
}
