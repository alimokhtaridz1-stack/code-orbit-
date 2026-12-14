import type { TemplateDef } from '../../types';
import { p1Templates } from './p1';
import { p2Templates } from './p2';
import { p3Templates } from './p3';
import { p4Templates } from './p4';
import { p5Templates } from './p5';
import { p6Templates } from './p6';
import { p7Templates } from './p7';
import { p8Templates } from './p8';

/** The Python types of course 431, section by section. */
export const PY_TEMPLATE_DEFS: readonly TemplateDef[] = [
  ...p1Templates,
  ...p2Templates,
  ...p3Templates,
  ...p4Templates,
  ...p5Templates,
  ...p6Templates,
  ...p7Templates,
  ...p8Templates,
];
