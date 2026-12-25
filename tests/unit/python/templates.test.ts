import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { conceptOf, PY_CONCEPTS } from '../../../src/quiz/concepts';
import { levelIdOf, PY_LEVEL } from '../../../src/quiz/levels';
import { seeded } from '../../../src/quiz/random';
import { FOREVER, LAST, LAST_NUMBER, NOTHING, OUT, STARS } from '../../../src/quiz/templates/python/kit';
import { defaultParameters, PY_TEMPLATES } from '../../../src/quiz/templates/registry';
import type { QuestionBody, Template } from '../../../src/quiz/types';
import { hasTwoValueSets, pickValues, valueKey } from '../../../src/quiz/values';

const TRIES = 120;

/** Many tries of one type, each with new values, as students would get them. */
function tries(t: Template, count = TRIES): QuestionBody[] {
  const out: QuestionBody[] = [];
  let previous: string | undefined;
  for (let i = 1; i <= count; i++) {
    const rng = seeded(i * 7919 + t.id.charCodeAt(1) * 31 + t.id.charCodeAt(2));
    const v = pickValues(t, defaultParameters(t), rng, previous);
    previous = valueKey(v);
    out.push(t.build(v, rng));
  }
  return out;
}

const codeText = (q: QuestionBody): string[] => (q.code?.style === 'python' ? q.code.scripts.flat().map((n) => n.text) : []);
const rightText = (q: QuestionBody): string => {
  const k = q.key;
  if (k.type === 'single') return q.choices.find((c) => c.id === k.choiceId)!.text!;
  if (k.type === 'text') return k.accepted[0]!;
  throw new Error('no single answer');
};
const rightTexts = (q: QuestionBody): string[] => {
  const k = q.key;
  if (k.type !== 'multiple') throw new Error('not choose one or more');
  return q.choices.filter((c) => k.choiceIds.includes(c.id)).map((c) => c.text!);
};

/** What the user types, from the question's note. */
function typedInput(q: QuestionBody): string[] {
  for (const note of q.notes) {
    const m = note.match(/^The user types (.+?)(?:, each followed by Enter| and presses Enter)\.$/);
    if (m) return m[1]!.split(', then ');
  }
  return [];
}

type Run = { status: 'ok' | 'error' | 'forever'; out: string; error: string };
const HARNESS = fileURLToPath(new URL('./run_many.py', import.meta.url));

/** Runs every program in real Python 3, in one process. */
function python(jobs: { code: string; stdin?: string[] }[]): Run[] {
  const python = process.env.PYTHON_3 || (process.platform === 'win32' ? 'python' : 'python3');
  const r = spawnSync(python, ['-I', HARNESS], { input: JSON.stringify(jobs), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000 });
  if (r.status !== 0) throw new Error(`Python 3 failed: ${r.error?.message ?? ''} ${r.stderr}`);
  return JSON.parse(r.stdout) as Run[];
}

const lines = (s: string) => s.split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n+$/, '');

/** What a run gives as an answer to the question's prompt. */
function answerFromRun(prompt: string, run: Run): string {
  if (run.status === 'forever') return FOREVER;
  if (run.status === 'error') return `Error (${run.error})`;
  const out = lines(run.out);
  if (prompt === OUT) return out === '' ? NOTHING : out;
  if (prompt === LAST || prompt === LAST_NUMBER) return out.split('\n').filter((l) => l.trim() !== '').pop() ?? NOTHING;
  if (prompt === STARS) return String([...run.out].filter((c) => c === '*').length);
  throw new Error(`no rule for ${prompt}`);
}

const ORACLE_LIST =
  'P1C P1E P1F P1G P1H P1I P1J P1K P1L P1N P2C P2D P2E P2F P2G P2H P2J P2K P2L P2N P3D P3E P3F P3G P3H ' +
  'P3I P3J P3K P3M P3N P4B P4C P4D P4E P4F P4H P4I P4J P4K P4L P5A P5B P5C P5E P5F P5G P5H P5J P5K P6B ' +
  'P6C P6E P6F P6H P6I P6J P6K P6L P6M P6N P6P P7A P7B P7C P7D P7E P7F P7G P7H P7I P7J P7K P7L P7M P8D ' +
  'P8E P8F P8G P8H P8I P8J';
const RUN_PROMPTS = new Set([OUT, LAST, LAST_NUMBER, STARS]);
/** The types whose programs real Python runs (the rest are facts, choices of code lines, orders or turtle shapes). */
const ORACLE_TYPES = ORACLE_LIST.split(' ').sort();
const OUTPUT_PHRASE = (t: string) => t === NOTHING || t === FOREVER || t.startsWith('Error (');

describe('Python (431) question types', () => {
  it('has the 105 approved types: 47 Easy, 45 Medium, 13 Hard, each with a level', () => {
    expect(PY_TEMPLATES).toHaveLength(105);
    expect(Object.keys(PY_LEVEL).sort()).toEqual(PY_TEMPLATES.map((t) => t.id).sort());
    const count = (l: string) => PY_TEMPLATES.filter((t) => levelIdOf(t.id) === l).length;
    expect([count('easy'), count('medium'), count('hard')]).toEqual([47, 45, 13]);
  });

  it('each type has a P ID, a Python concept and the 431 section of that concept', () => {
    for (const t of PY_TEMPLATES) {
      expect(t.id, t.id).toMatch(/^P[1-8][A-R]$/);
      const index = PY_CONCEPTS.findIndex((c) => c.id === conceptOf(t.id));
      expect(index, t.id).toBe(Number(t.id[1]) - 1);
      expect(t.sectionId, t.id).toBe(`p${index + 1}`);
      expect(t.courseIds, t.id).toEqual(['431']);
      expect(hasTwoValueSets(t, defaultParameters(t)), t.id).toBe(true);
    }
  });

  for (const t of PY_TEMPLATES) {
    it(`${t.id} builds sound questions on many tries`, () => {
      const seen = new Set<string>();
      for (const q of tries(t)) {
        expect(q.prompt.trim(), t.id).not.toBe('');
        expect(q.explanation.length, t.id).toBeGreaterThan(0);
        expect([q.prompt, ...q.notes, ...q.choices.map((c) => c.text ?? ''), ...q.explanation].join(' '), t.id).not.toMatch(/\b(easy|medium|hard)\b/i);
        for (const line of codeText(q)) expect((line.length - line.trimStart().length) % 4, `${t.id}: ${line}`).toBe(0);
        const k = q.key;
        expect(k.type, t.id).toBe(t.answerType);
        if (k.type === 'single' || k.type === 'multiple') {
          expect(q.choices, t.id).toHaveLength(4);
          expect(new Set(q.choices.map((c) => c.text?.trim())).size, `${t.id}: ${q.choices.map((c) => c.text).join(' / ')}`).toBe(4);
          const ids = q.choices.map((c) => c.id);
          if (k.type === 'single') expect(ids, t.id).toContain(k.choiceId);
          else for (const id of k.choiceIds) expect(ids, t.id).toContain(id);
          for (const c of q.choices) {
            // Console-style only for printed output; a phrase like "Nothing is printed" is plain text.
            if (c.out) expect(OUTPUT_PHRASE(c.text!), `${t.id}: ${c.text}`).toBe(false);
            if (c.out) expect(RUN_PROMPTS.has(q.prompt), `${t.id}: console choices answer a "what is printed" question`).toBe(true);
          }
        } else if (k.type === 'text') {
          expect(q.choices, t.id).toHaveLength(0);
          for (const a of k.accepted) expect(a, t.id).toMatch(/^-?\d+(\.0)?$/);
        } else {
          expect(q.choices.length, t.id).toBeGreaterThanOrEqual(3);
          expect(k.itemIds.map((id) => q.choices.findIndex((c) => c.id === id)), `${t.id} is never shown in the right order`)
            .not.toEqual(q.choices.map((_, i) => i));
        }
        seen.add(JSON.stringify([q.prompt, q.code, q.choices]));
      }
      expect(seen.size, `${t.id} should change between tries`).toBeGreaterThan(1);
    });

    it(`${t.id}: each try looks different from the try before it on the results page`, () => {
      const shown = (q: QuestionBody) => {
        const k = q.key;
        const answer = k.type === 'single' ? q.choices.find((c) => c.id === k.choiceId)!.text
          : k.type === 'multiple' ? rightTexts(q).join('|')
          : k.type === 'text' ? k.accepted[0] : JSON.stringify(k.itemIds.map((id) => q.choices.find((c) => c.id === id)!.text));
        return JSON.stringify([q.prompt, q.code, answer, q.explanation]);
      };
      const list = tries(t, 40).map(shown);
      for (let i = 1; i < list.length; i++) expect(list[i], `${t.id}, try ${i + 1}`).not.toBe(list[i - 1]);
    });
  }

  it('every program a question asks about prints the marked answer in real Python 3', () => {
    const cases: { id: string; q: QuestionBody }[] = [];
    for (const t of PY_TEMPLATES) {
      for (const q of tries(t, 60)) {
        if (RUN_PROMPTS.has(q.prompt) && (q.key.type === 'single' || q.key.type === 'text')) cases.push({ id: t.id, q });
      }
    }
    // Every type that asks what a program prints is checked. A type that stops asking it shows up here.
    expect([...new Set(cases.map((c) => c.id))].sort()).toEqual(ORACLE_TYPES);
    const runs = python(cases.map(({ q }) => ({ code: codeText(q).join('\n'), stdin: typedInput(q) })));
    const wrong = cases
      .map(({ id, q }, i) => ({ id, code: codeText(q).join('\n'), want: rightText(q), got: answerFromRun(q.prompt, runs[i]!) }))
      .filter((c) => c.want !== c.got);
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('no wrong choice of a "what is printed" question is what Python prints', () => {
    const cases: QuestionBody[] = [];
    for (const t of PY_TEMPLATES) for (const q of tries(t, 30)) if (RUN_PROMPTS.has(q.prompt) && q.key.type === 'single') cases.push(q);
    const runs = python(cases.map((q) => ({ code: codeText(q).join('\n'), stdin: typedInput(q) })));
    const clash = cases.filter((q, i) => {
      const got = answerFromRun(q.prompt, runs[i]!);
      return q.choices.filter((c) => c.text === got).length !== 1;
    });
    expect(clash.map((q) => [codeText(q).join('\n'), q.choices.map((c) => c.text)]).slice(0, 3)).toEqual([]);
  });

  const byId = (id: string) => PY_TEMPLATES.find((t) => t.id === id)!;

  it('P3C: the code is fine exactly when Python accepts it', () => {
    const qs = tries(byId('P3C'), 40);
    const runs = python(qs.map((q) => ({ code: codeText(q).join('\n') })));
    qs.forEach((q, i) => {
      const fine = rightText(q).startsWith('No');
      expect(runs[i]!.status === 'ok', codeText(q).join('\n')).toBe(fine);
    });
  });

  it('P2B: the allowed names are exactly the ones Python accepts', () => {
    for (const q of tries(byId('P2B'), 6)) {
      const runs = python(q.choices.map((c) => ({ code: `${c.text} = 1` })));
      q.choices.forEach((c, i) => expect(runs[i]!.status === 'ok', c.text).toBe(rightTexts(q).includes(c.text!)));
    }
  });

  it('P2M: the right lines swap a and b, the wrong ones do not', () => {
    for (const q of tries(byId('P2M'), 4)) {
      const runs = python(q.choices.map((c) => ({ code: `a = 1\nb = 2\n${c.text}\nprint(a, b)` })));
      q.choices.forEach((c, i) => expect(runs[i]!.out.trim() === '2 1', c.text).toBe(rightTexts(q).includes(c.text!)));
    }
  });

  it('P4G: the right lines start a loop that never stops', () => {
    for (const q of tries(byId('P4G'), 4)) {
      const runs = python(q.choices.map((c) => ({ code: `${c.text}\n    pass` })));
      q.choices.forEach((c, i) => expect(runs[i]!.status === 'forever', c.text).toBe(rightTexts(q).includes(c.text!)));
    }
  });

  it('P6D: the right lines print the last item', () => {
    for (const q of tries(byId('P6D'), 6)) {
      const name = q.prompt.match(/last item of (\w+)\?/)![1]!;
      const runs = python(q.choices.map((c) => ({ code: `${name} = [4, 7, 9]\n${c.text}` })));
      q.choices.forEach((c, i) => expect(runs[i]!.out.trim() === '9', c.text).toBe(rightTexts(q).includes(c.text!)));
    }
  });

  it('P5L: the lines in the right order make a program that does what the question asks', () => {
    for (const q of tries(byId('P5L'), 20)) {
      const k = q.key;
      if (k.type !== 'order') throw new Error('order');
      const program = k.itemIds.map((id) => q.choices.find((c) => c.id === id)!.text).join('\n');
      const top = Number(q.prompt.match(/1 to (\d+)/)![1]);
      const nums = Array.from({ length: top }, (_, i) => i + 1);
      const want = q.prompt.includes('adds') ? nums.reduce((a, b) => a + b, 0) : nums.reduce((a, b) => a * b, 1);
      expect(python([{ code: program }])[0]!.out.trim(), program).toBe(String(want));
    }
  });

  it('P2I: the right order goes from the biggest value to the smallest in Python', () => {
    for (const q of tries(byId('P2I'), 20)) {
      const k = q.key;
      if (k.type !== 'order') throw new Error('order');
      const items = k.itemIds.map((id) => q.choices.find((c) => c.id === id)!.text!);
      const values = python(items.map((e) => ({ code: `print(${e})` }))).map((r) => Number(r.out));
      expect([...values].sort((a, b) => b - a), items.join(', ')).toEqual(values);
    }
  });
  it('follows the catalogue sizes: lists have 3 to 6 items; Easy code is short and its numbers stay below 20', () => {
    for (const t of PY_TEMPLATES) {
      const easy = levelIdOf(t.id) === 'easy';
      for (const q of tries(t, 60)) {
        const code = codeText(q);
        for (const line of code) {
          const m = line.match(/^\w+ = \[(.*)\]$/);
          if (m && m[1]!.trim() !== '') expect(m[1]!.split(',').length, `${t.id}: ${line}`).toBeGreaterThanOrEqual(3);
          if (m) expect(m[1]!.split(',').length, `${t.id}: ${line}`).toBeLessThanOrEqual(6);
        }
        if (easy && !/^P8[AB]$/.test(t.id)) {
          // At most 6 lines: a loop needs its start values before it.
          expect(code.length, `${t.id}: ${code.join(' / ')}`).toBeLessThanOrEqual(6);
          for (const num of code.join(' ').replace(/"[^"]*"/g, '').match(/\d+/g) ?? []) expect(Number(num), `${t.id}: ${code.join(' / ')}`).toBeLessThan(20);
        }
      }
    }
  });

  /** Exactly the right choices do the job in real Python; the wrong ones do not. */
  function onlyRightWork(id: string, program: (choice: string, q: QuestionBody) => string, works: (r: Run, q: QuestionBody) => boolean, count = 12) {
    for (const q of tries(byId(id), count)) {
      const runs = python(q.choices.map((c) => ({ code: program(c.text!, q) })));
      const right = q.key.type === 'multiple' ? rightTexts(q) : [rightText(q)];
      q.choices.forEach((c, i) => expect(works(runs[i]!, q), `${id}: ${c.text}`).toBe(right.includes(c.text!)));
    }
  }
  const VARS_SET = 'x = 5\ny = 2\nscore = 10\nlives = 0\ncount = 3\n';

  it('P1D: only the right line prints the text changed as asked', () => {
    onlyRightWork('P1D', (c) => c, (r, q) => {
      const text = q.choices.map((c) => c.text!).find((c) => c === rightText(q))!.match(/"(.*)"/)![1]!;
      const want = q.prompt.includes('capital letters?') ? text.toUpperCase() : text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();
      return r.status === 'ok' && r.out.trim() === want;
    });
  });

  it('P2A: only the right line makes a whole-number variable with the number', () => {
    onlyRightWork('P2A', (c, q) => {
      const [, name, k] = q.prompt.match(/variable (\w+) with the number (\d+)/)!;
      return `${c}\nprint(type(${name}) is int and ${name} == ${k})`;
    }, (r) => r.status === 'ok' && r.out.trim() === 'True');
  });

  it('P3B, P4A: only the right line starts an if or a loop that Python accepts', () => {
    onlyRightWork('P3B', (c) => `${VARS_SET}${c}\n    pass`, (r) => r.status === 'ok');
    onlyRightWork('P4A', (c) => `${VARS_SET}${c}\n    break`, (r) => r.status === 'ok');
  });

  it('P6A: only the right line makes an empty list', () => {
    onlyRightWork('P6A', (c) => `${c}\nprint(${c.split(' ')[0]} == [])`, (r) => r.status === 'ok' && r.out.trim() === 'True');
  });

  it('P5D and P5I: only the right loop gives the numbers asked for', () => {
    onlyRightWork('P5D', (c) => `${c}\n    print(i, end=" ")`, (r, q) => {
      const k = Number(q.prompt.match(/from (\d+) to 0/)![1]);
      return r.out.trim() === Array.from({ length: k + 1 }, (_, i) => k - i).join(' ');
    });
    onlyRightWork('P5I', (c) => `${c}\n    print(i, end=" ")`, (r, q) => {
      const top = Number(q.prompt.match(/from 2 to (\d+)/)![1]);
      return r.out.trim() === Array.from({ length: top / 2 }, (_, i) => 2 * (i + 1)).join(' ');
    }, 6);
  });

  it('P3C: the reason given is the error Python finds', () => {
    const qs = tries(byId('P3C'), 40);
    const runs = python(qs.map((q) => ({ code: codeText(q).join('\n') })));
    qs.forEach((q, i) => {
      const r = runs[i]!;
      const why = rightText(q);
      const want = why.startsWith('No') ? 'ok' : why.includes('spaces') ? 'IndentationError' : 'SyntaxError';
      expect(r.status === 'ok' ? 'ok' : r.error, codeText(q).join('\n')).toBe(want);
    });
  });
});
