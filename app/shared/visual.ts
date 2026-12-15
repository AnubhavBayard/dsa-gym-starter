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
export const LIMITS = { cells: 64, gridRows: 24, bits: 32, steps: 40, caption: 110, title: 60, options: 5, bars: 6, question: 200, option: 80, why: 160, source: 20_000, treeNodes: 31, graphNodes: 12, graphEdges: 30, listNodes: 16, node: 8, stages: 10, stageProblems: 6, sceneSide: 40, sceneItems: 40, calls: 8, call: 44 };
/** A gym problem's id (= PROBLEM_ID in shared/store.ts, which needs node). */
const PROBLEM = /^p\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ---- the components (key order = argument order: required first) ----------------------------------------------------

const value = z.union([z.string(), z.number()]);
const at = z.array(z.number());
const marks = z.object({ now: at.optional(), ref: at.optional(), good: at.optional(), bad: at.optional(), off: at.optional() });
const cellMarks = z.object({ now: z.array(at).optional(), ref: z.array(at).optional(), good: z.array(at).optional(), bad: z.array(at).optional(), off: z.array(at).optional() });
/** Marks that name a node of a Graph (by its name) or an edge ([from, to]). */
const markSet = <T extends z.ZodType>(t: T) => z.object({ now: z.array(t).optional(), ref: z.array(t).optional(), good: z.array(t).optional(), bad: z.array(t).optional(), off: z.array(t).optional() });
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
const Tree = spec('Tree', 'A tree, node 0 at the top (the root). A node is named by its index in values. children: for each node, the indexes of its children, left to right ([] for a leaf; the lists of leaves at the end may be left off). In a binary tree write null for a missing child: [null, 4] is a right child only. pointers: name → node, drawn under it. marks: nodes. edgeMarks: [parent, child] pairs.', z.object({
  values: z.array(value),
  children: z.array(z.array(z.number().nullable())),
  pointers: z.record(z.string(), z.number()).optional(),
  marks: marks.optional(),
  edgeMarks: cellMarks.optional(),
  label: z.string().optional(),
}));
const Graph = spec('Graph', 'A small graph. nodes: their names (numbers or short strings); edges, marks and layers name nodes by these. edges: [from, to] or [from, to, weight]. directed: true draws arrows. Drawn on a circle; give layers (rows of node names, top to bottom: BFS levels, a topological order, every node in one row) to draw it in rows. edgeMarks: [from, to] pairs.', z.object({
  nodes: z.array(value),
  edges: z.array(z.array(value)),
  directed: z.boolean().optional(),
  marks: markSet(value).optional(),
  edgeMarks: markSet(z.array(value)).optional(),
  layers: z.array(z.array(value)).optional(),
  label: z.string().optional(),
}));
const List = spec('List', 'A linked list: boxes joined by arrows, from the head (node 0) to null. A node is named by its index. pointers: name → node, drawn over it; the number of nodes is the null at the end (fast = null). cycle: the node the last one points back to (then there is no null). marks: nodes.', z.object({
  values: z.array(value),
  pointers: z.record(z.string(), z.number()).optional(),
  marks: marks.optional(),
  cycle: z.number().optional(),
  label: z.string().optional(),
}));
const item = z.object({
  id: z.string().optional(), x: z.number(), y: z.number(), w: z.number(), h: z.number(),
  text: value.optional(), look: z.enum(['box', 'round', 'solid', 'frame', 'label']).optional(), mark: z.enum(['now', 'ref', 'good', 'bad', 'off']).optional(), over: z.boolean().optional(),
});
const Scene = spec('Scene', 'The real things of the problem, placed freely: the disks and pegs of Tower of Hanoi, water in jugs, people in a queue, a robot on a floor. w, h: the size of the stage in units of your choice; x runs right, y runs DOWN, and an item is its top left corner and its size. items: what can move, each with an id. Inside Steps an item keeps its id, and it slides and resizes from its old place to its new one; one that is new fades in. over: true lifts it up, across and down instead of straight (a disk off its peg). ground: what never moves (pegs, floor, walls), drawn behind and without ids: define it once and reuse it. look: box (default), round (a person, a ball), solid (filled: pegs, floor, water), frame (an empty outline around other items: a window), label (text only).', z.object({
  w: z.number(),
  h: z.number(),
  items: z.array(item),
  ground: z.array(item).optional(),
  label: z.string().optional(),
}));
const Calls = spec('Calls', 'The call stack of a recursion: the calls open at this moment, the first one first, the one that is running last. Write each parameter with its name, so he sees what his variables hold in that call: "solve(n=2, from=A, to=B)".', z.object({
  calls: z.array(z.string()),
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
  show: z.array(z.union([Arr.ref, Bits.ref, Grid.ref, Vars.ref, Tree.ref, Graph.ref, List.ref, Scene.ref, Calls.ref, Quiz.ref])),
  line: z.number().optional(),
}));
const Steps = spec('Steps', 'A walk-through he steps through (buttons, or ← →) or plays. code: the C++ being traced, drawn beside the frames with the current line lit.', z.object({
  steps: z.array(Step.ref),
  code: z.string().optional(),
}));
const Compare = spec('Compare', 'Numbers side by side as bars (steps, ms, bytes). note: where the numbers come from ("computed: N·Q at N = Q = 2·10^5"). of: what a full bar stands for; give it for every percent, mastery or score (100), or the largest value fills its bar.', z.object({
  labels: z.array(z.string()),
  values: z.array(z.number()),
  unit: z.string().optional(),
  note: z.string().optional(),
  of: z.number().optional(),
}));
const Stage = spec('Stage', 'One stop of a Roadmap. title: what it is, at most 8 words. problems: ids of gym problems ("p0001-find-in-sorted"); each is drawn with its name and its live state, and opens with a click. note: one line, why this one now or what to watch. done: true only for a finished stage without problems; one with problems is done when he has solved them all.', z.object({
  title: z.string(),
  problems: z.array(z.string()).optional(),
  note: z.string().optional(),
  done: z.boolean().optional(),
}));
const Roadmap = spec('Roadmap', 'A plan as a path of stages, top to bottom: what comes next, an order to learn things in. Use this for any plan, never Steps. The first stage that is not done is drawn as the one he is at, and it moves on by itself as he solves.', z.object({
  stages: z.array(Stage.ref),
  label: z.string().optional(),
}));
const Ask = spec('Ask', 'A button that sends this question to you in the chat: a follow-up he is likely to want. At most 2 in a drawing.', z.object({
  question: z.string(),
}));
const Visual = spec('Visual', 'The drawing: a title (what it shows, at most 8 words) and its parts, top to bottom.', z.object({
  title: z.string(),
  children: z.array(z.union([Steps.ref, Arr.ref, Bits.ref, Grid.ref, Vars.ref, Tree.ref, Graph.ref, List.ref, Scene.ref, Calls.ref, Quiz.ref, Compare.ref, Roadmap.ref, Ask.ref])),
}));

/** Every component, the root first. The page gives each its renderer (client/src/ui/visual/parts.tsx). */
export const SPECS = [Visual, Steps, Step, Arr, Bits, Grid, Vars, Tree, Graph, List, Scene, Calls, Quiz, Compare, Roadmap, Stage, Ask];
/** What each renderer is given. A part inside another (a Step's `show`) arrives as a parsed element, not as these. */
export interface Props {
  Visual: z.infer<typeof Visual.props>; Steps: z.infer<typeof Steps.props>; Step: z.infer<typeof Step.props>; Arr: z.infer<typeof Arr.props>;
  Bits: z.infer<typeof Bits.props>; Grid: z.infer<typeof Grid.props>; Vars: z.infer<typeof Vars.props>; Quiz: z.infer<typeof Quiz.props>;
  Compare: z.infer<typeof Compare.props>; Roadmap: z.infer<typeof Roadmap.props>; Stage: z.infer<typeof Stage.props>; Ask: z.infer<typeof Ask.props>;
  Tree: z.infer<typeof Tree.props>; Graph: z.infer<typeof Graph.props>; List: z.infer<typeof List.props>;
  Scene: z.infer<typeof Scene.props>; Calls: z.infer<typeof Calls.props>;
}
export const ROOT = 'Visual';
const library = createLibrary({ root: ROOT, components: SPECS });

// ---- what the page and the check both need to know about a value ------------------------------------------------------

export const MARKS = ['now', 'ref', 'good', 'bad', 'off'] as const;
export const LOOKS = ['box', 'round', 'solid', 'frame', 'label'] as const;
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
    const tooLong = (what: string, xs: unknown) => {
      for (const x of Array.isArray(xs) ? xs : []) if (String(x).length > LIMITS.node) bad(`${what} ${JSON.stringify(x)} is over ${LIMITS.node} characters: a node holds a short value`);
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
        const stage = new Map<string, string>(); // a stage that changes size between steps would make everything on it jump
        for (const c of ((p.steps ?? []) as El[]).flatMap((x) => (x?.props?.show ?? []) as El[])) {
          if (c?.typeName !== 'Scene') continue;
          const name = c.props.label ?? '', size = `${c.props.w} x ${c.props.h}`, first = stage.get(name) ?? size;
          if (first !== size) { bad(`the Scene${name ? ` "${name}"` : ''} is ${first} in one step and ${size} in another: one size in every step`); break; }
          stage.set(name, size);
        }
        break;
      }
      case 'Step': {
        const cap = String(p.caption ?? '');
        if (!cap.trim()) bad('the caption is empty');
        else if (cap.length > LIMITS.caption) bad(`the caption is ${cap.length} characters: at most ${LIMITS.caption} (about 12 words)`);
        if (!p.show?.length) bad('show is empty: a step shows the state after it');
        else if ((p.show as El[]).every((c) => c.typeName === 'Quiz')) bad('show has only a Quiz: a step shows a state too (a Scene, an Arr, Bits, Grid, Vars, Tree, Graph, List or Calls)');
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
      case 'Tree': {
        const n = p.values?.length ?? 0;
        if (!n) bad('values is empty');
        if (n > LIMITS.treeNodes) bad(`${n} nodes: at most ${LIMITS.treeNodes} (draw a smaller tree)`);
        tooLong('a value', p.values);
        const kids: unknown[] = p.children ?? [];
        if (kids.length > n) bad(`children has ${kids.length} lists for ${n} nodes: one list per node, in the order of values`);
        const parent = new Map<number, number>();
        kids.forEach((list, i) => {
          for (const c of Array.isArray(list) ? list : []) {
            if (c === null) continue;
            if (!Number.isInteger(c) || c < 0 || c >= n) bad(`node ${i} has child ${JSON.stringify(c)}, but the nodes run from 0 to ${n - 1}`);
            else if (c === 0) bad(`node ${i} has child 0, but node 0 is the root`);
            else if (c === i) bad(`node ${i} lists itself as its child`);
            else if (parent.has(c)) bad(`node ${c} is a child of both ${parent.get(c)} and ${i}: a node has one parent`);
            else parent.set(c, i);
          }
        });
        const orphans = Array.from({ length: n }, (_, i) => i).filter((i) => i > 0 && !parent.has(i));
        if (orphans.length) bad(`no parent for node ${orphans.join(', ')}: put each node but 0 (the root) in one children list`);
        else {
          const seen = new Set([0]);
          for (const i of seen) for (const c of (Array.isArray(kids[i]) ? kids[i] : []) as unknown[]) if (typeof c === 'number' && parent.get(c) === i) seen.add(c);
          if (seen.size < n) bad(`node ${[...parent.keys()].filter((i) => !seen.has(i)).join(', ')}: a loop of children, not under node 0 (a tree has no loop)`);
        }
        for (const m of MARKS) intsIn(`marks.${m}`, p.marks?.[m], 0, n - 1, 'the nodes');
        for (const [name, i] of Object.entries(p.pointers ?? {})) if (!Number.isInteger(i) || (i as number) < 0 || (i as number) >= n) bad(`pointer ${name} is at ${JSON.stringify(i)}, but the nodes run from 0 to ${n - 1}`);
        for (const m of MARKS) for (const pc of p.edgeMarks?.[m] ?? []) {
          if (!Array.isArray(pc) || pc.length !== 2 || parent.get(pc[1]) !== pc[0]) bad(`edgeMarks.${m} has ${JSON.stringify(pc)}, but an edge is a [parent, child] pair of the tree`);
        }
        break;
      }
      case 'Graph': {
        const names: string[] = (p.nodes ?? []).map(String);
        const has = new Set(names);
        const all = `(the nodes are ${names.join(', ')})`;
        if (!names.length) bad('nodes is empty');
        if (names.length > LIMITS.graphNodes) bad(`${names.length} nodes: at most ${LIMITS.graphNodes} (draw a smaller graph)`);
        const twice = names.find((x, k) => names.indexOf(x) !== k);
        if (twice !== undefined) bad(`node ${twice} is listed twice: every node has its own name`);
        tooLong('a node name', p.nodes);
        const key = (a: unknown, b: unknown) => (p.directed ? [String(a), String(b)] : [String(a), String(b)].sort()).join('\n');
        const arrow = (e: unknown[]) => `${JSON.stringify(e[0])} ${p.directed ? '→' : '-'} ${JSON.stringify(e[1])}`;
        const edges = new Set<string>();
        if ((p.edges?.length ?? 0) > LIMITS.graphEdges) bad(`${p.edges.length} edges: at most ${LIMITS.graphEdges}`);
        for (const e of p.edges ?? []) {
          if (!Array.isArray(e) || e.length < 2 || e.length > 3) { bad(`edge ${JSON.stringify(e)}: write [from, to] or [from, to, weight]`); continue; }
          const missing = e.slice(0, 2).filter((x) => !has.has(String(x)));
          if (missing.length) bad(`edge ${JSON.stringify(e)} names node ${missing.map((x) => JSON.stringify(x)).join(' and ')}, which is not in nodes ${all}`);
          else if (String(e[0]) === String(e[1])) bad(`edge ${JSON.stringify(e)} goes from a node to itself: a loop is not drawn`);
          else if (edges.has(key(e[0], e[1]))) bad(`edge ${arrow(e)} is given twice`);
          else edges.add(key(e[0], e[1]));
          if (e.length === 3) tooLong('a weight', [e[2]]);
        }
        for (const m of MARKS) for (const x of p.marks?.[m] ?? []) if (!has.has(String(x))) bad(`marks.${m} has ${JSON.stringify(x)}, which is not in nodes ${all}`);
        for (const m of MARKS) for (const e of p.edgeMarks?.[m] ?? []) {
          if (!Array.isArray(e) || e.length !== 2 || !edges.has(key(e[0], e[1]))) bad(`edgeMarks.${m} has ${JSON.stringify(e)}, but there is no such edge: write [from, to] of an edge in edges`);
        }
        if (Array.isArray(p.layers)) {
          const placed = new Set<string>();
          for (const x of p.layers.flat()) {
            if (!has.has(String(x))) bad(`layers name ${JSON.stringify(x)}, which is not in nodes ${all}`);
            else if (placed.has(String(x))) bad(`node ${x} is in two layers: each node goes in one row`);
            placed.add(String(x));
          }
          const left = names.filter((x) => !placed.has(x));
          if (left.length) bad(`layers leave out node ${left.join(', ')}: every node goes in one row`);
          const where = new Map((p.layers as unknown[][]).flatMap((row, y) => row.map((x, k): [string, number[]] => [String(x), [y, k]])));
          for (const e of p.edges ?? []) {
            const [a, b] = Array.isArray(e) ? [where.get(String(e[0])), where.get(String(e[1]))] : [];
            if (a && b && a[0] === b[0] && Math.abs(a[1] - b[1]) > 1) bad(`edge ${arrow(e)} joins two nodes of one row with others between them, so it would pass behind those: put the two side by side, or leave layers out`);
          }
        }
        break;
      }
      case 'List': {
        const n = p.values?.length ?? 0;
        if (!n) bad('values is empty');
        if (n > LIMITS.listNodes) bad(`${n} nodes: at most ${LIMITS.listNodes} (trace a shorter list)`);
        tooLong('a value', p.values);
        const cycle = p.cycle != null;
        if (cycle && (!Number.isInteger(p.cycle) || p.cycle < 0 || p.cycle >= n)) bad(`cycle is ${JSON.stringify(p.cycle)}, but the nodes run from 0 to ${n - 1}: cycle is the node the last one points back to`);
        for (const m of MARKS) intsIn(`marks.${m}`, p.marks?.[m], 0, n - 1, 'the nodes');
        for (const [name, i] of Object.entries(p.pointers ?? {})) {
          if (!Number.isInteger(i) || (i as number) < 0 || (i as number) > (cycle ? n - 1 : n)) {
            bad(cycle ? `pointer ${name} is at ${JSON.stringify(i)}, but the nodes run from 0 to ${n - 1} (a list with a cycle has no null)` : `pointer ${name} is at ${JSON.stringify(i)}, but a pointer sits from 0 (the head) to ${n} (the null after the last node)`);
          }
        }
        break;
      }
      case 'Scene': {
        const side = (v: unknown) => typeof v === 'number' && v > 0 && v <= LIMITS.sceneSide;
        if (!side(p.w) || !side(p.h)) { bad(`the stage is ${p.w} x ${p.h}: each side is over 0 and at most ${LIMITS.sceneSide}`); break; }
        const items: any[] = p.items ?? [], ground: any[] = p.ground ?? [];
        if (!items.length) bad('items is empty: what moves goes there (what never moves goes in ground)');
        if (items.length + ground.length > LIMITS.sceneItems) bad(`${items.length + ground.length} items: at most ${LIMITS.sceneItems} with the ground (use a smaller input)`);
        const ids = new Set<string>();
        for (const it of items) {
          if (!it?.id) bad(`an item at (${it?.x}, ${it?.y}) has no id: without one it cannot move`);
          else if (ids.has(it.id)) bad(`two items have the id ${JSON.stringify(it.id)}`);
          else ids.add(it.id);
        }
        for (const it of [...items, ...ground]) {
          const name = `item ${JSON.stringify(it?.id ?? it?.text ?? 'of the ground')}`;
          if (![it?.x, it?.y, it?.w, it?.h].every(Number.isFinite)) { bad(`${name} needs numbers for x, y, w and h`); continue; }
          if (it.w < 0 || it.h < 0) bad(`${name} has a negative size`);
          // a hair of slack: thirds and tenths do not add up exactly
          else if (it.x < -1e-6 || it.y < -1e-6 || it.x + it.w > p.w + 1e-6 || it.y + it.h > p.h + 1e-6) bad(`${name} stands from (${it.x}, ${it.y}) to (${it.x + it.w}, ${it.y + it.h}), outside the ${p.w} x ${p.h} stage`);
          if (it.look != null && !LOOKS.includes(it.look)) bad(`${name} has look ${JSON.stringify(it.look)}: one of ${LOOKS.join(', ')}`);
          if (it.mark != null && !MARKS.includes(it.mark)) bad(`${name} has mark ${JSON.stringify(it.mark)}: one of ${MARKS.join(', ')}`);
          // in a narrow dock the stage is about 280px wide and a letter 7px
          const room = Math.max(1, Math.floor((it.w / p.w) * 40));
          if (it.text != null && String(it.text).length > room) bad(`${name} has room for ${room} character${room === 1 ? '' : 's'} at its width, but its text is ${JSON.stringify(it.text)}: make it wider or the text shorter`);
        }
        break;
      }
      case 'Calls': {
        const n = p.calls?.length ?? 0;
        if (!n) bad('calls is empty: leave the part out, or show the call that just returned in the caption');
        if (n > LIMITS.calls) bad(`${n} calls deep: at most ${LIMITS.calls} (use a smaller input)`);
        for (const c of p.calls ?? []) if (!String(c).trim() || String(c).length > LIMITS.call) bad(`the call ${JSON.stringify(c)} is empty or over ${LIMITS.call} characters`);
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
        else if (p.of != null && !(p.of > 0 && p.of >= Math.max(...p.values))) bad(`of is ${p.of}: it is the most a value can be, and no value may pass it`);
        break;
      }
      case 'Roadmap': {
        const n = p.stages?.length ?? 0;
        if (n < 2 || n > LIMITS.stages) bad(`${n} stage${n === 1 ? '' : 's'}: from 2 to ${LIMITS.stages}`);
        break;
      }
      case 'Stage': {
        const title = String(p.title ?? '').trim();
        if (!title) bad('the title is empty');
        else if (title.length > LIMITS.title) bad(`the title is ${title.length} characters: at most ${LIMITS.title}`);
        if (typeof p.note === 'string' && p.note.length > LIMITS.caption) bad(`the note is ${p.note.length} characters: at most ${LIMITS.caption}, one line`);
        if ((p.problems?.length ?? 0) > LIMITS.stageProblems) bad(`${p.problems.length} problems: at most ${LIMITS.stageProblems} in a stage`);
        if (p.done && p.problems?.length) bad('done is for a stage without problems: one with problems is done when he has solved them all, which the app knows');
        for (const id of p.problems ?? []) if (!PROBLEM.test(id)) bad(`problems has ${JSON.stringify(id)}, which is not a problem id: write it as the folder in problems/ is called ("p0001-find-in-sorted"). Anything else goes in the note`);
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
  {
    name: 'A linked list with a cycle, step by step',
    source: `root = Visual("Slow and fast meet inside the cycle", [walk])
a = [3, 1, 4, 1, 5]
walk = Steps([s0, s1, s2, s3])
s0 = Step("Start: slow and fast at the head", [List(a, {slow: 0, fast: 0}, null, 2)])
s1 = Step("slow moves one node, fast moves two", [List(a, {slow: 1, fast: 2}, {now: [1, 2]}, 2)])
s2 = Step("fast is inside the cycle now", [List(a, {slow: 2, fast: 4}, {now: [2, 4]}, 2)])
s3 = Step("fast goes 5, 4, 1 and lands on slow: a cycle", [List(a, {slow: 3, fast: 3}, {good: [3]}, 2)])`,
  },
  {
    name: 'A graph in layers, and the tree a BFS makes of it',
    source: `root = Visual("BFS from 0: the edges it keeps", [g, t])
g = Graph([0, 1, 2, 3, 4], [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4]], false, {good: [0]}, {good: [[0, 1], [0, 2], [1, 3], [3, 4]], off: [[2, 3]]}, [[0], [1, 2], [3], [4]], "the graph, by distance from 0")
t = Tree([0, 1, 2, 3, 4], [[1, 2], [3], [], [4]], {start: 0}, null, null, "the BFS tree")`,
  },
  {
    name: 'A plan as a roadmap, with where he stands',
    source: `root = Visual("Your road to two pointers", [road, m])
road = Roadmap([a, b, c])
a = Stage("Binary search, typed from memory", ["p0001-find-in-sorted", "p0002-first-and-last-sorted"], "Lowest mastery of what you have studied")
b = Stage("Sorting, then one pass", null, "Two new problems: I build them when you get here")
c = Stage("Two pointers")
m = Compare(["bits", "arrays", "binary search"], [67, 19, 0], "mastery", "measured: gym stats, 14 Dec", 100)`,
  },
  {
    name: 'The real things of a problem, moved by the code (Tower of Hanoi, 2 disks)',
    source: `root = Visual("Tower of Hanoi: 2 disks from A to C", [walk])
code = "void solve(int n, char from, char to, char via) {\\n    if (n == 0) return;\\n    solve(n - 1, from, via, to);\\n    moveDisk(n, from, to);\\n    solve(n - 1, via, to, from);\\n}"
pegs = [{x: 0, y: 6, w: 24, h: 0.4, look: "solid"}, {x: 3.8, y: 2, w: 0.4, h: 4, look: "solid"}, {x: 11.8, y: 2, w: 0.4, h: 4, look: "solid"}, {x: 19.8, y: 2, w: 0.4, h: 4, look: "solid"}, {x: 3, y: 6.6, w: 2, h: 1.2, text: "A", look: "label"}, {x: 11, y: 6.6, w: 2, h: 1.2, text: "B", look: "label"}, {x: 19, y: 6.6, w: 2, h: 1.2, text: "C", look: "label"}]
walk = Steps([s0, s1, s2, s3], code)
s0 = Step("Start: both disks on A, all must go to C", [Scene(24, 8, [{id: "1", x: 2, y: 3, w: 4, h: 1.5, text: 1}, {id: "2", x: 1, y: 4.5, w: 6, h: 1.5, text: 2}], pegs), Calls(["solve(n=2, from=A, to=C, via=B)"])], 1)
s1 = Step("Disk 2 is blocked, so disk 1 steps aside to B", [Scene(24, 8, [{id: "1", x: 10, y: 4.5, w: 4, h: 1.5, text: 1, mark: "now", over: true}, {id: "2", x: 1, y: 4.5, w: 6, h: 1.5, text: 2}], pegs), Calls(["solve(n=2, from=A, to=C, via=B)", "solve(n=1, from=A, to=B, via=C)"])], 4)
s2 = Step("Disk 2 is free: it goes to C", [Scene(24, 8, [{id: "1", x: 10, y: 4.5, w: 4, h: 1.5, text: 1}, {id: "2", x: 17, y: 4.5, w: 6, h: 1.5, text: 2, mark: "now", over: true}], pegs), Calls(["solve(n=2, from=A, to=C, via=B)"])], 4)
s3 = Step("Disk 1 follows from B onto disk 2: done", [Scene(24, 8, [{id: "1", x: 18, y: 3, w: 4, h: 1.5, text: 1, mark: "now", over: true}, {id: "2", x: 17, y: 4.5, w: 6, h: 1.5, text: 2}], pegs), Calls(["solve(n=2, from=A, to=C, via=B)", "solve(n=1, from=B, to=C, via=A)"])], 4)`,
  },
];

/** The text of `gym visual-help`: the language in a few lines, each component's signature (from the library, so it
 *  cannot drift from what the page draws), the marks, the limits and the examples, which `checkVisual` accepts. */
export function visualHelp(): string {
  const parts = library.toSpec().components;
  return [
    'VISUALS: a drawing is a fenced block whose language is `visual`, inside any markdown file of the gym.',
    '',
    'WHICH PART: if the problem is about things you could point at (disks, jugs, people, a robot, coins), draw those things with Scene and let the code move them. A table of variables alone is a dry run, not a picture. Add Calls for a recursion and Vars for the few values that decide. If the code walks an array, a grid, a tree, a graph or a list, use that part.',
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
    `- Arr at most ${LIMITS.cells} cells, Grid ${LIMITS.gridRows} rows, Bits ${LIMITS.bits} bits, Steps 2 to ${LIMITS.steps} steps, a caption ${LIMITS.caption} characters, a title ${LIMITS.title}, Quiz 2 to ${LIMITS.options} options, Compare 2 to ${LIMITS.bars} bars, Roadmap 2 to ${LIMITS.stages} stages of at most ${LIMITS.stageProblems} problems.`,
    `- Tree at most ${LIMITS.treeNodes} nodes, Graph ${LIMITS.graphNodes} nodes and ${LIMITS.graphEdges} edges, List ${LIMITS.listNodes} nodes; a node's value, name or weight at most ${LIMITS.node} characters.`,
    `- Scene at most ${LIMITS.sceneSide} units a side and ${LIMITS.sceneItems} items with the ground, the same size in every step; Calls ${LIMITS.calls} deep, ${LIMITS.call} characters each.`,
    '',
    ...EXAMPLES.flatMap((e) => [`EXAMPLE: ${e.name}`, '```visual', e.source, '```', '']),
    'After writing: `gym check-visual <file>` must print OK before you tell him.',
  ].join('\n');
}
