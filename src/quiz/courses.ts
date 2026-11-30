export type Course = { id: string; name: string; active: boolean; sections: { id: string; title: string }[] };

const SECTION_TITLES = [
  'Pen: order the commands',
  'Pen: predict the drawing',
  'Variables and nested loops',
  'Clones and coordinates',
  'Lists and random numbers',
  'List items and conditions',
  'Signals and timing (LEGO-style)',
  'Loops and clones (Scratch-style)',
  'Text handling',
];

const sections = (): Course['sections'] => SECTION_TITLES.map((title, i) => ({ id: `s${i + 1}`, title }));

/** Both courses have the same 9 sections and the same questions. */
export const STARTER_COURSES: readonly Course[] = [
  { id: '221', name: '221 - Blox Advanced fast', active: true, sections: sections() },
  { id: '212', name: '212 - Blox Advanced normal 2', active: true, sections: sections() },
];
