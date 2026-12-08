import type { TemplateDef } from '../../types';
import { m1Templates } from './m1';
import { m2Templates } from './m2';
import { m3Templates } from './m3';
import { m4Templates } from './m4';
import { m5Templates } from './m5';
import { m6Templates } from './m6';
import { m7Templates } from './m7';
import { m8Templates } from './m8';
import { m9Templates } from './m9';

/** The Mix types of course 312, section by section. */
export const MIX_TEMPLATE_DEFS: readonly TemplateDef[] = [
  ...m1Templates,
  ...m2Templates,
  ...m3Templates,
  ...m4Templates,
  ...m5Templates,
  ...m6Templates,
  ...m7Templates,
  ...m8Templates,
  ...m9Templates,
];
