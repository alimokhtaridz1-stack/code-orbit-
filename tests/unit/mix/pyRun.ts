/**
 * A small, separate interpreter for the Python the 312 (Mix) questions show. Tests only: it runs the code a
 * question shows and the tests compare what it says with the question's marked answer. It is written apart
 * from the templates on purpose, so a template whose code and answer disagree is caught.
 *
 * It knows: `when started:` and `when stage.started:` (run the body), assignments (also to list items),
 * `+= -= *=`, if/elif/else, while, for ... in range(...) or a list, def/return, pass, and expressions with
 * numbers, "text", lists, [i], len, range, randrange (not used), append, pop, + - * / % //, comparisons,
 * and, or, not. `say(x)` and `showVariable(ref x)` record what is shown. Text + number joins them, the way
 * Scoolcode does ("Logiscool" + 0 is "Logiscool0").
 */

export type PyValue = number | string | boolean | PyValue[] | PyFunc | null;
type PyFunc = { kind: 'func'; params: string[]; body: Line[] };
type Line = { indent: number; text: string; no: number };

class Return { constructor(readonly value: PyValue) {} }
export class PyError extends Error {}

const isFunc = (v: PyValue): v is PyFunc => typeof v === 'object' && v !== null && !Array.isArray(v) && (v as PyFunc).kind === 'func';

export function show(v: PyValue): string {
  if (Array.isArray(v)) return `[${v.map((x) => (typeof x === 'string' ? `'${x}'` : show(x))).join(', ')}]`;
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v === null) return 'None';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toFixed(10)));
  return String(v);
}

// ---------- expressions ----------

type Tok = { t: 'num' | 'str' | 'name' | 'op'; v: string };

function tokenize(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === ' ') { i++; continue; }
    if (/\d/.test(c)) {
      let j = i; while (j < s.length && /[\d.]/.test(s[j]!)) j++;
      out.push({ t: 'num', v: s.slice(i, j) }); i = j; continue;
    }
    if (c === '"' || c === "'") {
      const j = s.indexOf(c, i + 1); if (j < 0) throw new PyError(`open text in ${s}`);
      out.push({ t: 'str', v: s.slice(i + 1, j) }); i = j + 1; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < s.length && /\w/.test(s[j]!)) j++;
      out.push({ t: 'name', v: s.slice(i, j) }); i = j; continue;
    }
    const two = s.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '//'].includes(two)) { out.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/%<>()[],.'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new PyError(`cannot read "${c}" in ${s}`);
  }
  return out;
}

class Expr {
  private p = 0;
  constructor(private readonly toks: Tok[], private readonly env: Env) {}
  static eval(text: string, env: Env): PyValue {
    const e = new Expr(tokenize(text), env);
    const v = e.or();
    if (e.p !== e.toks.length) throw new PyError(`extra text in ${text}`);
    return v;
  }
  private peek(v?: string): boolean { const t = this.toks[this.p]; return !!t && (v === undefined || t.v === v) && (t.t === 'op' || t.t === 'name'); }
  private take(v: string): void { if (this.toks[this.p]?.v !== v) throw new PyError(`expected ${v}`); this.p++; }
  private or(): PyValue { let a = this.and(); while (this.peek('or')) { this.p++; const b = this.and(); a = truthy(a) ? a : b; } return a; }
  private and(): PyValue { let a = this.not(); while (this.peek('and')) { this.p++; const b = this.not(); a = truthy(a) ? b : a; } return a; }
  private not(): PyValue { if (this.peek('not')) { this.p++; return !truthy(this.not()); } return this.cmp(); }
  private cmp(): PyValue {
    const a = this.add();
    const t = this.toks[this.p];
    if (t && t.t === 'op' && ['==', '!=', '<', '>', '<=', '>='].includes(t.v)) {
      this.p++; const b = this.add();
      switch (t.v) {
        case '==': return eq(a, b); case '!=': return !eq(a, b);
        case '<': return num(a) < num(b); case '>': return num(a) > num(b);
        case '<=': return num(a) <= num(b); default: return num(a) >= num(b);
      }
    }
    return a;
  }
  private add(): PyValue {
    let a = this.mul();
    for (;;) {
      if (this.peek('+')) { this.p++; const b = this.mul(); a = plus(a, b); }
      else if (this.peek('-')) { this.p++; a = num(a) - num(this.mul()); }
      else return a;
    }
  }
  private mul(): PyValue {
    let a = this.unary();
    for (;;) {
      if (this.peek('*')) { this.p++; a = num(a) * num(this.unary()); }
      else if (this.peek('/')) { this.p++; a = num(a) / num(this.unary()); }
      else if (this.peek('//')) { this.p++; a = Math.floor(num(a) / num(this.unary())); }
      else if (this.peek('%')) { this.p++; const b = num(this.unary()); a = ((num(a) % b) + b) % b; }
      else return a;
    }
  }
  private unary(): PyValue { if (this.peek('-')) { this.p++; return -num(this.unary()); } return this.postfix(); }
  private args(): PyValue[] {
    this.take('(');
    const out: PyValue[] = [];
    while (!this.peek(')')) { out.push(this.or()); if (this.peek(',')) this.p++; }
    this.take(')');
    return out;
  }
  private postfix(): PyValue {
    let v = this.atom();
    for (;;) {
      if (this.peek('[')) { this.p++; const i = num(this.or()); this.take(']'); v = item(v, i); }
      else if (this.peek('.')) {
        this.p++; const name = this.toks[this.p++]!.v;
        const args = this.args();
        if (!Array.isArray(v)) throw new PyError(`.${name} on a non-list`);
        if (name === 'append') { v.push(args[0]!); v = null; }
        else if (name === 'pop') { if (v.length === 0) throw new PyError('pop from an empty list'); v = v.pop()!; }
        else throw new PyError(`unknown list command ${name}`);
      } else return v;
    }
  }
  private atom(): PyValue {
    const t = this.toks[this.p++];
    if (!t) throw new PyError('missing value');
    if (t.t === 'num') return Number(t.v);
    if (t.t === 'str') return t.v;
    if (t.v === '(') { const v = this.or(); this.take(')'); return v; }
    if (t.v === '[') {
      const out: PyValue[] = [];
      while (!this.peek(']')) { out.push(this.or()); if (this.peek(',')) this.p++; }
      this.take(']');
      return out;
    }
    if (t.t !== 'name') throw new PyError(`unexpected ${t.v}`);
    if (t.v === 'True') return true;
    if (t.v === 'False') return false;
    if (this.peek('(')) return this.env.call(t.v, this.args());
    return this.env.get(t.v);
  }
}

function truthy(v: PyValue): boolean { return Array.isArray(v) ? v.length > 0 : !!v; }
function num(v: PyValue): number { if (typeof v === 'number') return v; if (typeof v === 'boolean') return v ? 1 : 0; throw new PyError(`not a number: ${show(v)}`); }
function eq(a: PyValue, b: PyValue): boolean { return show(a) === show(b) && typeof a === typeof b; }
function plus(a: PyValue, b: PyValue): PyValue {
  if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
  if (typeof a === 'string' || typeof b === 'string') return show(a) + show(b);
  return num(a) + num(b);
}
function item(v: PyValue, i: number): PyValue {
  if (!Array.isArray(v) && typeof v !== 'string') throw new PyError('[ ] on a non-list');
  if (!Number.isInteger(i) || i < 0 || i >= v.length) throw new PyError(`index ${i} is outside the list`);
  return v[i]!;
}

// ---------- statements ----------

class Env {
  readonly said: string[] = [];
  steps = 0;
  constructor(readonly globals: Map<string, PyValue>, readonly locals?: Map<string, PyValue>, readonly root?: Env) {}
  get(name: string): PyValue {
    if (this.locals?.has(name)) return this.locals.get(name)!;
    if (this.globals.has(name)) return this.globals.get(name)!;
    throw new PyError(`unknown name ${name}`);
  }
  // Scoolcode Mix projects use variables made outside a function inside it without `global`; a name that
  // already exists outside and not as a parameter is changed outside, as the lesson projects expect.
  set(name: string, v: PyValue): void {
    if (this.locals && !this.locals.has(name) && this.globals.has(name)) { this.globals.set(name, v); return; }
    (this.locals ?? this.globals).set(name, v);
  }
  out(): Env { return this.root ?? this; }
  call(name: string, args: PyValue[]): PyValue {
    if (name === 'len') { const a = args[0]!; if (!Array.isArray(a) && typeof a !== 'string') throw new PyError('len of a non-list'); return a.length; }
    if (name === 'range') {
      const [a, b, s] = args.length === 1 ? [0, num(args[0]!), 1] : [num(args[0]!), num(args[1]!), args[2] === undefined ? 1 : num(args[2])];
      const out: number[] = [];
      for (let i = a; s > 0 ? i < b : i > b; i += s) out.push(i);
      return out;
    }
    if (name === 'say') { this.out().said.push(show(args[0] ?? '')); return null; }
    if (name === 'str') return show(args[0]!);
    const f = this.get(name);
    if (!isFunc(f)) throw new PyError(`${name} is not a function`);
    const env = new Env(this.globals, new Map(f.params.map((p, i) => [p, args[i] ?? null])), this.out());
    try { run(f.body, env); } catch (r) { if (r instanceof Return) return r.value; throw r; }
    return null;
  }
}

function block(lines: Line[], from: number): { body: Line[]; next: number } {
  const head = lines[from]!;
  let j = from + 1;
  while (j < lines.length && lines[j]!.indent > head.indent) j++;
  return { body: lines.slice(from + 1, j), next: j };
}

const strip = (s: string): string => s.replace(/^\((.*)\)$/, '$1');

function run(lines: Line[], env: Env): void {
  let i = 0;
  while (i < lines.length) {
    const l = lines[i]!;
    const text = l.text;
    if (++env.out().steps > 100_000) throw new PyError('the code does not stop');
    let m: RegExpMatchArray | null;
    if ((m = text.match(/^when (stage\.)?started:$/))) { const b = block(lines, i); run(b.body, env); i = b.next; continue; }
    if ((m = text.match(/^def (\w+)\(([^)]*)\):$/))) {
      const b = block(lines, i);
      env.globals.set(m[1]!, { kind: 'func', params: m[2]!.split(',').map((s) => s.trim()).filter(Boolean), body: b.body });
      i = b.next; continue;
    }
    if ((m = text.match(/^if (.+):$/))) {
      let handled = false;
      let b = block(lines, i);
      if (truthy(Expr.eval(strip(m[1]!), env))) { run(b.body, env); handled = true; }
      i = b.next;
      while (i < lines.length && lines[i]!.indent === l.indent && /^(elif .+|else):$/.test(lines[i]!.text)) {
        const t = lines[i]!.text;
        b = block(lines, i);
        if (!handled) {
          const em = t.match(/^elif (.+):$/);
          if (!em || truthy(Expr.eval(strip(em[1]!), env))) { run(b.body, env); handled = true; }
        }
        i = b.next;
      }
      continue;
    }
    if ((m = text.match(/^while (.+):$/))) {
      const b = block(lines, i);
      while (truthy(Expr.eval(strip(m[1]!), env))) {
        if (++env.out().steps > 100_000) throw new PyError('the loop does not stop');
        run(b.body, env);
      }
      i = b.next; continue;
    }
    if ((m = text.match(/^for (\w+) in (.+):$/))) {
      const b = block(lines, i);
      const seq = Expr.eval(m[2]!, env);
      if (!Array.isArray(seq)) throw new PyError('for over a non-list');
      for (const x of [...seq]) { env.set(m[1]!, x); run(b.body, env); }
      i = b.next; continue;
    }
    if (text === 'pass') { i++; continue; }
    if ((m = text.match(/^return(?: (.+))?$/))) throw new Return(m[1] ? Expr.eval(m[1], env) : null);
    if ((m = text.match(/^showVariable\(ref (\w+)\)$/))) { env.out().said.push(show(env.get(m[1]!))); i++; continue; }
    if ((m = text.match(/^(\w+)\[(.+)\] = (.+)$/))) {
      const list = env.get(m[1]!); const k = num(Expr.eval(m[2]!, env));
      if (!Array.isArray(list)) throw new PyError('item of a non-list');
      item(list, k); list[k] = Expr.eval(m[3]!, env); i++; continue;
    }
    if ((m = text.match(/^(\w+) ?(\+|-|\*)= (.+)$/))) {
      const a = env.get(m[1]!); const b = Expr.eval(m[3]!, env);
      env.set(m[1]!, m[2] === '+' ? plus(a, b) : m[2] === '-' ? num(a) - num(b) : num(a) * num(b)); i++; continue;
    }
    if ((m = text.match(/^(\w+) = (.+)$/))) { env.set(m[1]!, Expr.eval(m[2]!, env)); i++; continue; }
    Expr.eval(text, env); i++;
  }
}

/** Runs the lines (4 spaces per indent) and returns everything the actor says, in order. Throws PyError. */
export function pyRun(source: readonly string[], preset: Record<string, PyValue> = {}): { said: string[]; vars: Map<string, PyValue> } {
  const lines: Line[] = source
    .map((raw, no) => ({ raw, no }))
    .filter(({ raw }) => raw.trim() !== '' && !raw.trim().startsWith('#'))
    .map(({ raw, no }) => {
      const indent = raw.length - raw.trimStart().length;
      if (indent % 4 !== 0) throw new PyError(`line ${no + 1}: the indent is not a multiple of 4`);
      return { indent: indent / 4, text: raw.trim(), no };
    });
  const env = new Env(new Map(Object.entries(preset)));
  run(lines, env);
  return { said: env.said, vars: env.globals };
}
