// Visuals: drawings the coach writes for him (owner, 2026-12-12: "explanations can be made using this ... the coach
// should have this"). A drawing is a fenced block ```visual in any markdown of the gym (visuals/, advice/, notes/, an
// editorial), written in OpenUI Lang (openui.com, MIT): one `name = Component(args)` per line, starting at `root`.
// This module is the vocabulary: the components the coach may use and what each takes. It has no renderer and needs
// neither node nor the browser, so three places share it:
//   - the page draws a block with these components (client/src/ui/visual/, through OpenUI's React Renderer);
//   - `gym check-visual` checks a file the coach wrote, with the same parser, before he sees it;
//   - `gym visual-help` prints the components for the coach, so its skill file never repeats (or misses) one.
import './zod-csp'; // first: see that file
import { createLibrary, createParser, defineComponent } from '@openuidev/lang-core';
import { z } from 'zod/v4';

/** The fence's language: ```visual */
export const VISUAL_LANG = 'visual';
export const LIMITS = { cells: 64, gridRows: 24, bits: 32, steps: 40, caption: 110, title: 60, options: 5, bars: 6, question: 200, option: 80, why: 160, source: 20_000 };

// ---- the components (key order = argument order: required first) ----------------------------------------------------

const value = z.union([z.string(), z.number()]);
const at = z.array(z.number());
const marks = z.object({ now: at.optional(), ref: at.optional(), good: at.optional(), bad: at.optional(), off: at.optional() });
const cellMarks = z.object({ now: z.array(at).optional(), ref: z.array(at).optional(), good: z.array(at).optional(), bad: z.array(at).optional(), off: z.array(at).optional() });
const spec = <T extends z.ZodObject>(name: string, description: string, props: T) => defineComponent({ name, description, props, component: null });

const Arr = spec('Arr', 'An array, or a string (one character per cell), with its indexes. pointers: name → index, drawn under that cell; -1 and n are allowed (before the first cell, after the last). marks: indexes. Inside Steps a pointer that moved leaves its name in grey where it stood.', z.object({
  values: z.union([z.array(value), z.string()]),
  pointers: z.record(z.string(), z.number()).optional(),
  marks: marks.optional(),
  label: z.string().optional(),
}));
const Bits = spec('Bits', 'A number in binary, bit 0 on the right. width: how many bits to draw (default 8, or as many as the number needs). marks: bit positions. Bits that follow each other stand as one stack, every row as wide as the widest, so an operation lines up (x, x - 1, x & (x - 1)).', z.object({
  value: z.number(),
  width: z.number().optional(),
  marks: marks.optional(),
  label: z.string().optional(),
}));
const Grid = spec('Grid', 'A matrix, a DP table, or a character pattern (rows as strings). marks: [row, column] pairs.', z.object({
  rows: z.union([z.array(z.array(value)), z.array(z.string())]),
  marks: cellMarks.optional(),
  label: z.string().optional(),
}));
const Vars = spec('Vars', 'Named values: the variables at this point, or what a map or a set holds. Inside Steps a value that changed since the step before shows "old → new" by itself.', z.object({
  values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
  label: z.string().optional(),
}));
const Quiz = spec('Quiz', 'A question he answers with a click. answer: the index of the right option (0 = the first). why: one line shown once he is right. whyNot: one line per option, shown when he picks that one: the mistake behind it ("" for the right option). Inside a Step it makes him predict the next step.', z.object({
  question: z.string(),
  options: z.array(z.string()),
  answer: z.number(),
  why: z.string().optional(),
  whyNot: z.array(z.string()).optional(),
}));
const Step = spec('Step', 'One frame of Steps. The first step is the start; each later one is one decision and the change it makes. caption: what just happened and why, at most 12 words. show: the state AFTER it (and, if you like, one Quiz that makes him predict the next step). line: the line of the Steps code that just ran (1 = its first line).', z.object({
  caption: z.string(),
  show: z.array(z.union([Arr.ref, Bits.ref, Grid.ref, Vars.ref, Quiz.ref])),
  line: z.number().optional(),
}));
const Steps = spec('Steps', 'A walk-through he steps through (buttons, or ← →). code: the C++ being traced, drawn beside the frames with the current line lit.', z.object({
  steps: z.array(Step.ref),
  code: z.string().optional(),
}));
const Compare = spec('Compare', 'Numbers side by side as bars (steps, ms, bytes). note: where the numbers come from ("computed: N·Q at N = Q = 2·10^5").', z.object({
  labels: z.array(z.string()),
  values: z.array(z.number()),
  unit: z.string().optional(),
  note: z.string().optional(),
}));
const Ask = spec('Ask', 'A button that sends this question to you in the chat: a follow-up he is likely to want. At most 2 in a drawing.', z.object({
  question: z.string(),
}));
const Visual = spec('Visual', 'The drawing: a title (what it shows, at most 8 words) and its parts, top to bottom.', z.object({
  title: z.string(),
  children: z.array(z.union([Steps.ref, Arr.ref, Bits.ref, Grid.ref, Vars.ref, Quiz.ref, Compare.ref, Ask.ref])),
}));

/** Every component, the root first. The page gives each its renderer (client/src/ui/visual/parts.tsx). */
export const SPECS = [Visual, Steps, Step, Arr, Bits, Grid, Vars, Quiz, Compare, Ask];
/** What each renderer is given. A part inside another (a Step's `show`) arrives as a parsed element, not as these. */
export interface Props {
  Visual: z.infer<typeof Visual.props>; Steps: z.infer<typeof Steps.props>; Step: z.infer<typeof Step.props>; Arr: z.infer<typeof Arr.props>;
  Bits: z.infer<typeof Bits.props>; Grid: z.infer<typeof Grid.props>; Vars: z.infer<typeof Vars.props>; Quiz: z.infer<typeof Quiz.props>;
  Compare: z.infer<typeof Compare.props>; Ask: z.infer<typeof Ask.props>;
}
export const ROOT = 'Visual';
const library = createLibrary({ root: ROOT, components: SPECS });

// ---- what the page and the check both need to know about a value ------------------------------------------------------

export const MARKS = ['now', 'ref', 'good', 'bad', 'off'] as const;
export type Marks = Partial<Record<(typeof MARKS)[number], number[]>>;
export type CellMarks = Partial<Record<(typeof MARKS)[number], number[][]>>;

/** The cells of an Arr: a string is one character per cell. */
export const cellsOf = (values: unknown): string[] => (typeof values === 'string' ? [...values] : Array.isArray(values) ? values.map(String) : []);
/** The rows of a Grid, each padded to the widest row (a pattern's rows may end early). */
export function rowsOf(rows: unknown): string[][] {
  const out = Array.isArray(rows) ? rows.map(cellsOf) : [];
  const w = Math.max(0, ...out.map((r) => r.length));
  return out.map((r) => [...r, ...Array<string>(w - r.length).fill('')]);
}
/** How many bits a Bits draws: the width asked for, else 8, 16 or 32, whichever first holds the value. */
export function bitWidth(v: number, width?: number): number {
  if (width != null) return width; // null: the coach skipped the argument
  for (const w of [8, 16]) if (v >= -(2 ** (w - 1)) && v < 2 ** w) return w;
  return 32;
}
/** The bits of `v` as 0/1, the highest first; a negative number in two's complement of that width. */
export function bitsOf(v: number, width: number): number[] {
  const u = BigInt.asUintN(width, BigInt(Math.trunc(v)));
  return Array.from({ length: width }, (_, i) => Number((u >> BigInt(width - 1 - i)) & 1n));
}

// ---- checking a drawing --------------------------------------------------------------------------------------------

interface El { type: 'element'; typeName: string; props: Record<string, any>; statementId?: string; componentId?: string; hasDynamicProps?: boolean }
const isEl = (v: unknown): v is El => !!v && typeof v === 'object' && (v as El).type === 'element';
let parser: ReturnType<typeof createParser> | null = null;

/** What is wrong with one drawing's source; empty when the page will draw all of it. Each line names the statement. */
export function checkVisual(source: string): string[] {
  if (source.length > LIMITS.source) return [`the drawing is ${source.length} characters long: keep one under ${LIMITS.source} (one idea per drawing)`];
  parser ??= createParser(library.toJSONSchema(), ROOT);
  const r = parser.parse(source);
  const out: string[] = [];
  // a part written inside another statement has the id `<statement>.<n>`: the statement is what the coach can find
  const where = (e: { statementId?: string; componentId?: string; component?: string }) => {
    const id = (e.statementId ?? e.componentId)?.replace(/\.\d+$/, '');
    return id ? `\`${id}\`: ` : e.component ? `${e.component}: ` : '';
  };
  for (const e of r.meta.errors) out.push(where(e) + e.message);
  for (const name of r.meta.unresolved) out.push(`\`${name}\` is used but never defined`);
  for (const name of r.meta.orphaned) out.push(`\`${name}\` is defined but nothing uses it, so it is not drawn: put it in its parent's list, or delete the line`);
  if (Object.keys(r.stateDeclarations).length || r.queryStatements.length || r.mutationStatements.length) out.push('$variables, Query and Mutation are not part of a drawing: write plain values');
  if (!r.root) return out.length ? out : ['nothing to draw: the first line must be `root = Visual("title", [...])`'];
  if (r.meta.incomplete) out.push('the drawing stops in the middle of a statement (an unclosed bracket or quote)');

  const walk = (el: El, inSteps: boolean, code: string | null) => {
    const p = el.props;
    const bad = (msg: string) => out.push(where(el) + `${el.typeName}: ${msg}`);
    const intsIn = (name: string, xs: unknown, lo: number, hi: number, what: string) => {
      for (const x of Array.isArray(xs) ? xs : []) if (!Number.isInteger(x) || x < lo || x > hi) bad(`${name} has ${JSON.stringify(x)}, but ${what} run from ${lo} to ${hi}`);
    };
    if (el.hasDynamicProps) bad('write plain values (no $variables, no @functions)');
    switch (el.typeName) {
      case 'Visual': {
        if (!String(p.title ?? '').trim()) bad('the title is empty');
        else if (String(p.title).length > LIMITS.title) bad(`the title is ${String(p.title).length} characters: at most ${LIMITS.title}`);
        if (!p.children?.length) bad('it has no parts');
        if ((p.children ?? []).filter((c: El) => c.typeName === 'Ask').length > 2) bad('more than 2 Ask buttons');
        break;
      }
      case 'Steps': {
        const n = p.steps?.length ?? 0;
        if (n < 2) bad(`${n} step${n === 1 ? '' : 's'}: a walk-through needs at least 2 (for one state, put the Arr straight into the Visual)`);
        if (n > LIMITS.steps) bad(`${n} steps: at most ${LIMITS.steps} (trace a smaller input)`);
        if (typeof p.code === 'string' && !p.code.trim()) bad('code is empty: leave the argument out');
        break;
      }
      case 'Step': {
        const cap = String(p.caption ?? '');
        if (!cap.trim()) bad('the caption is empty');
        else if (cap.length > LIMITS.caption) bad(`the caption is ${cap.length} characters: at most ${LIMITS.caption} (about 12 words)`);
        if (!p.show?.length) bad('show is empty: a step shows the state after it');
        else if ((p.show as El[]).every((c) => c.typeName === 'Quiz')) bad('show has only a Quiz: a step shows a state too (an Arr, Bits, Grid or Vars)');
        if ((p.show ?? []).filter((c: El) => c.typeName === 'Quiz').length > 1) bad('more than one Quiz in a step');
        if (p.line != null) {
          const lines = code === null ? 0 : code.replace(/\n+$/, '').split('\n').length;
          if (code === null) bad('line is given, but its Steps has no code');
          else if (!Number.isInteger(p.line) || p.line < 1 || p.line > lines) bad(`line ${p.line}, but the code has lines 1 to ${lines}`);
        }
        break;
      }
      case 'Arr': {
        const n = cellsOf(p.values).length;
        if (!n) bad('values is empty');
        if (n > LIMITS.cells) bad(`${n} cells: at most ${LIMITS.cells} (trace a smaller input)`);
        for (const m of MARKS) intsIn(`marks.${m}`, p.marks?.[m], 0, n - 1, 'the indexes');
        for (const [name, i] of Object.entries(p.pointers ?? {})) if (!Number.isInteger(i) || (i as number) < -1 || (i as number) > n) bad(`pointer ${name} is at ${JSON.stringify(i)}, but a pointer sits from -1 (before the first cell) to ${n} (after the last)`);
        break;
      }
      case 'Bits': {
        if (!Number.isInteger(p.value) || p.value < -(2 ** 31) || p.value >= 2 ** 32) bad(`value ${p.value} is not a whole number that fits 32 bits`);
        if (p.width != null && (!Number.isInteger(p.width) || p.width < 1 || p.width > LIMITS.bits)) bad(`width ${p.width}: from 1 to ${LIMITS.bits}`);
        else if (Number.isInteger(p.value)) {
          const w = bitWidth(p.value, p.width);
          if (p.value >= 2 ** w || p.value < -(2 ** (w - 1))) bad(`${p.value} does not fit in ${w} bits`);
          for (const m of MARKS) intsIn(`marks.${m}`, p.marks?.[m], 0, w - 1, 'the bit positions');
        }
        break;
      }
      case 'Grid': {
        const rows = rowsOf(p.rows);
        const w = rows[0]?.length ?? 0;
        if (!rows.length || !w) bad('rows is empty');
        if (rows.length > LIMITS.gridRows || w > LIMITS.cells) bad(`${rows.length} rows of ${w}: at most ${LIMITS.gridRows} rows of ${LIMITS.cells}`);
        for (const m of MARKS) for (const rc of p.marks?.[m] ?? []) {
          if (!Array.isArray(rc) || rc.length !== 2 || !Number.isInteger(rc[0]) || !Number.isInteger(rc[1]) || rc[0] < 0 || rc[0] >= rows.length || rc[1] < 0 || rc[1] >= w) {
            bad(`marks.${m} has ${JSON.stringify(rc)}, but a cell is [row, column] with rows 0 to ${rows.length - 1} and columns 0 to ${w - 1}`);
          }
        }
        break;
      }
      case 'Vars':
        if (!Object.keys(p.values ?? {}).length) bad('values is empty');
        break;
      case 'Quiz': {
        const n = p.options?.length ?? 0;
        if (!String(p.question ?? '').trim()) bad('the question is empty');
        else if (String(p.question).length > LIMITS.question) bad(`the question is over ${LIMITS.question} characters`);
        if ((p.options ?? []).some((o: string) => !String(o).trim() || String(o).length > LIMITS.option)) bad(`an option is empty or over ${LIMITS.option} characters`);
        if (n < 2 || n > LIMITS.options) bad(`${n} options: from 2 to ${LIMITS.options}`);
        else if (!Number.isInteger(p.answer) || p.answer < 0 || p.answer >= n) bad(`answer ${p.answer}, but the options are numbered 0 to ${n - 1}`);
        if (new Set(p.options ?? []).size !== n) bad('two options are the same');
        if (typeof p.why === 'string' && p.why.length > LIMITS.why) bad(`why is over ${LIMITS.why} characters: one line`);
        if (Array.isArray(p.whyNot)) {
          if (p.whyNot.length !== n) bad(`whyNot has ${p.whyNot.length} lines for ${n} options: one per option, "" for the right one`);
          else if (p.whyNot.some((w: string) => String(w).length > LIMITS.why)) bad(`a whyNot line is over ${LIMITS.why} characters`);
        }
        break;
      }
      case 'Compare': {
        const n = p.labels?.length ?? 0;
        if (n !== (p.values?.length ?? 0)) bad(`${n} labels for ${p.values?.length ?? 0} values`);
        else if (n < 2 || n > LIMITS.bars) bad(`${n} bars: from 2 to ${LIMITS.bars}`);
        if ((p.values ?? []).some((v: number) => !(v >= 0) || !Number.isFinite(v))) bad('a value is negative or not a number');
        break;
      }
      case 'Ask':
        if (!String(p.question ?? '').trim()) bad('the question is empty');
        else if (String(p.question).length > LIMITS.question) bad(`the question is over ${LIMITS.question} characters`);
        break;
    }
    const steps = el.typeName === 'Steps';
    for (const v of Object.values(p)) for (const c of Array.isArray(v) ? v : [v]) if (isEl(c)) walk(c, inSteps || steps, steps ? (typeof p.code === 'string' ? p.code : null) : code);
  };
  walk(r.root as El, false, null);
  return out;
}

/** The ```visual blocks of a markdown file: each one's source and the line its fence opens on (1 = the first). */
export function visualBlocks(markdown: string): { line: number; source: string }[] {
  const out: { line: number; source: string }[] = [];
  const lines = markdown.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const open = /^ {0,3}(`{3,}|~{3,})\s*([\w+#-]*)\s*$/.exec(lines[i]);
    if (!open) continue;
    const close = new RegExp(`^ {0,3}${open[1][0]}{${open[1].length},}\\s*$`);
    let j = i + 1;
    while (j < lines.length && !close.test(lines[j])) j++;
    if (open[2] === VISUAL_LANG) out.push({ line: i + 1, source: lines.slice(i + 1, j).join('\n') });
    i = j; // any other fence is skipped whole: a ```visual quoted inside a ```md example is not a drawing
  }
  return out;
}

/** Checks every drawing of a markdown file. `problems` is empty when all of them draw. */
export function checkVisualFile(markdown: string): { blocks: number; problems: string[] } {
  const blocks = visualBlocks(markdown);
  const problems = blocks.flatMap((b, k) => checkVisual(b.source).map((p) => `${blocks.length > 1 ? `drawing ${k + 1} (line ${b.line})` : `line ${b.line}`}: ${p}`));
  return { blocks: blocks.length, problems };
}

// ---- what the coach reads: `gym visual-help` ------------------------------------------------------------------------

export const EXAMPLES: { name: string; source: string }[] = [
  {
    name: 'A walk-through with code (binary search for 7)',
    source: `root = Visual("Binary search for 7", [steps])
a = [1, 3, 4, 5, 7, 8, 9]
code = "int lo = 0, hi = n - 1;\\nwhile (lo <= hi) {\\n    int mid = lo + (hi - lo) / 2;\\n    if (a[mid] == x) return mid;\\n    if (a[mid] < x) lo = mid + 1;\\n    else hi = mid - 1;\\n}"
steps = Steps([s0, s1, s2, s3], code)
s0 = Step("Start: the whole array is in play", [Arr(a, {lo: 0, hi: 6}), Vars({lo: 0, hi: 6})], 1)
s1 = Step("a[3] is 5, smaller than 7: lo = mid + 1", [Arr(a, {lo: 4, mid: 3, hi: 6}, {now: [3], off: [0, 1, 2, 3]}), Vars({lo: 4, hi: 6, mid: 3})], 5)
s2 = Step("a[5] is 8, bigger than 7: hi = mid - 1", [Arr(a, {lo: 4, mid: 5, hi: 4}, {now: [5], off: [0, 1, 2, 3, 5, 6]}), Vars({lo: 4, hi: 4, mid: 5})], 6)
s3 = Step("a[4] is 7: found, return 4", [Arr(a, {lo: 4, mid: 4, hi: 4}, {good: [4], off: [0, 1, 2, 3, 5, 6]}), Vars({lo: 4, hi: 4, mid: 4})], 4)`,
  },
  {
    name: 'An operation on bits, then a question',
    source: `root = Visual("x & (x - 1) clears the lowest set bit", [x, y, z, q])
x = Bits(12, 8, {now: [2]}, "x")
y = Bits(11, 8, {now: [2, 1, 0]}, "x - 1")
z = Bits(8, 8, {now: [2]}, "x & (x - 1)")
q = Quiz("How many times can you do this to 13 before it is 0?", ["2", "3", "4"], 1, "13 is 1101: three set bits, one cleared each time.", ["Count the 1s in 1101: there are more than two.", "", "Only a set bit is cleared, and 1101 has three of them."])`,
  },
  {
    name: 'A pattern, numbers as bars, and a follow-up button',
    source: `root = Visual("Hollow diamond: edge cells of a 5 x 5", [g, c, more])
g = Grid(["  *  ", " * * ", "*   *", " * * ", "  *  "], {now: [[1, 3]]}, "(1, 3): abs(1 - 2) + abs(3 - 2) == 2")
c = Compare(["check every cell", "print only the edge"], [25, 8], "cells", "computed: 5 x 5 cells, 8 of them on the edge")
more = Ask("Why does abs(i - c) + abs(j - c) == c give the edge?")`,
  },
];

/** The text of `gym visual-help`: the language in a few lines, each component's signature (from the library, so it
 *  cannot drift from what the page draws), the marks, the limits and three examples that `checkVisual` accepts. */
export function visualHelp(): string {
  const parts = library.toSpec().components;
  return [
    'VISUALS: a drawing is a fenced block whose language is `visual`, inside any markdown file of the gym.',
    '',
    'THE LANGUAGE (OpenUI Lang)',
    '- One statement per line: `name = Component(arg, arg)` or `name = [values]`. The first line is `root = Visual(...)`.',
    '- Arguments go by position, in the order shown below. Arguments marked ? may be left off the end; write null to skip one in the middle.',
    '- Strings in double quotes; \\n for a new line and \\" for a quote inside one. Numbers, true/false, [lists] and {name: value} objects as in JSON (object keys need no quotes).',
    '- A name defined on its own line can be used anywhere, before or after. Define a value once (`a = [1, 3, 4]`) and reuse it in every step.',
    '- A name that nothing uses is not drawn. No `$variables`, no `@functions`, no Query or Mutation.',
    '',
    'COMPONENTS',
    ...SPECS.map((s) => `${parts[s.name].signature}\n    ${s.description}`),
    '',
    'MARKS (the same five everywhere; colour is never the only sign: say it in the caption too)',
    '- now: the cell this step is about (in a still picture: the cell your label is about).',
    '- ref: the cells it reads or compares with (dp[i-1][j] and dp[i][j-1] while dp[i][j] is now).',
    '- good: a match found, the answer.   bad: a mismatch, what is wrong.',
    '- off: out of play (the half that was thrown away). Never for a value that just changed: that one is now.',
    '',
    'LIMITS',
    `- Arr at most ${LIMITS.cells} cells, Grid ${LIMITS.gridRows} rows, Bits ${LIMITS.bits} bits, Steps 2 to ${LIMITS.steps} steps, a caption ${LIMITS.caption} characters, a title ${LIMITS.title}, Quiz 2 to ${LIMITS.options} options, Compare 2 to ${LIMITS.bars} bars.`,
    '',
    ...EXAMPLES.flatMap((e) => [`EXAMPLE: ${e.name}`, '```visual', e.source, '```', '']),
    'After writing: `gym check-visual <file>` must print OK before you tell him.',
  ].join('\n');
}
