export type Rng = () => number; // 0 <= value < 1
export type Range = { min: number; max: number };
export type RangeRule = Range & { step: number; label: string };
export type Parameters = { ranges: Record<string, Range>; words?: string[] };
export type Scalar = number | string | boolean;
export type Values = Record<string, Scalar | number[] | string[]>;
export type AnswerType = 'single' | 'multiple' | 'text' | 'order';
/** The 74 Blox question types of courses 221 and 212. */
export type BloxTemplateId =
  | '1A' | '1B' | '1C' | '2A' | '2B' | '2C' | '3A' | '3B' | '3C'
  | '4A' | '4B' | '4C' | '5A' | '5B' | '5C' | '6A' | '6B' | '6C'
  | '7A' | '7B' | '7C' | '8A' | '8B' | '8C' | '9A' | '9B' | '9C' | '9D'
  | '1D' | '1E' | '1F' | '2D' | '2E' | '2F' | '3D' | '3E' | '3F'
  | '4D' | '4E' | '4F' | '5D' | '5E' | '5F' | '6D' | '6E' | '6F'
  | '7D' | '7E' | '7F' | '8D' | '8E' | '8F' | '9E' | '9F' | '9G' | '9H'
  | '10A' | '10B' | '10C' | '10D' | '11A' | '11B' | '11C' | '11D'
  | '12A' | '12B' | '12C' | '12D' | '12E' | '12F' | '12G' | '12H' | '12I' | '12J';
type MixLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L' | 'M' | 'N' | 'O' | 'P' | 'Q' | 'R';
/** The Mix (Python) question types of course 312: M, the section 1-9, then a letter. The registry says which exist. */
export type MixTemplateId = `M${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}${MixLetter}`;
/** The Python question types of course 431 (Python Basic): P, the section 1-8, then a letter. The registry says which exist. */
export type PyTemplateId = `P${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}${MixLetter}`;
export type TemplateId = BloxTemplateId | MixTemplateId | PyTemplateId;
export type Segment = { x1: number; y1: number; x2: number; y2: number };
export type PenCommand = { op: 'down' | 'up' } | { op: 'move' | 'right' | 'left'; amount: number };
export type CodeNode =
  | {
      kind: 'block';
      role: 'event' | 'motion' | 'pen' | 'variable' | 'clone' | 'list' | 'signal' | 'wait' | 'motor' | 'step';
      text: string;
    }
  | { kind: 'loop' | 'if'; text: string; body: CodeNode[] };
/**
 * 'python' is Python code (courses 312 and 431): one script, one 'step' block per line, the line's text with its leading spaces.
 */
export type CodeDisplay = { style: 'blox' | 'lego' | 'scratch' | 'steps' | 'python'; scripts: CodeNode[][] };
/**
 * `mono`: the text is code, shown in a code font with its line breaks and spaces.
 * `out`: the text is what a program prints, shown like a console (also in a code font, line breaks kept).
 */
export type Choice = { id: string; text?: string; drawing?: Segment[]; mono?: boolean; out?: boolean };
export type AnswerKey =
  | { type: 'single'; choiceId: string }
  | { type: 'multiple'; choiceIds: string[] }
  | { type: 'text'; accepted: string[] }
  | { type: 'order'; itemIds: string[]; pen?: { rounds: number; commands: Record<string, PenCommand> } };
export type Picture = { file: string; alt: string };
export type QuestionBody = {
  prompt: string;
  notes: string[];
  code?: CodeDisplay;
  target?: Segment[];
  picture?: Picture;
  choices: Choice[]; // also holds items to put in order
  key: AnswerKey;
  explanation: string[];
};
export interface Template {
  id: TemplateId;
  version: 1;
  title: string;
  answerType: AnswerType;
  sectionId: string; // set by the registry from TEMPLATE_CONCEPT, so it always matches the concept
  courseIds: string[];
  ranges: Record<string, RangeRule>;
  usesWords: boolean;
  fields(p: Parameters): Record<string, readonly Scalar[]>;
  isValid(v: Values): boolean;
  expand?(v: Values, rng: Rng): Values; // only 6A-6F: adds random lists, positions and increases
  build(v: Values, rng: Rng): QuestionBody; // rng chooses only section 5 statements
}
/** A template as written in its file: the registry adds the section. */
export type TemplateDef = Omit<Template, 'sectionId'>;
