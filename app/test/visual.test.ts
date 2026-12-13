import './env';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { APP_DIR, P } from '../shared/store';
import { EXAMPLES, SPECS, bitWidth, bitsOf, cellsOf, checkVisual, checkVisualFile, rowsOf, visualBlocks, visualHelp } from '../shared/visual';
import { listVisuals, visualsStamp } from '../shared/visuals';

const ok = (src: string) => assert.deepEqual(checkVisual(src), []);
const fails = (src: string, re: RegExp) => {
  const p = checkVisual(src);
  assert.ok(p.some((l) => re.test(l)), `expected ${re} in:\n${p.join('\n') || '(no problem reported)'}`);
};

test('visual: every example of `gym visual-help` is a drawing the check accepts', () => {
  for (const e of EXAMPLES) assert.deepEqual(checkVisual(e.source), [], e.name);
});

test('visual: the help names every component with its signature, taken from the library', () => {
  const help = visualHelp();
  for (const s of SPECS) assert.match(help, new RegExp(`^${s.name}\\(`, 'm'), s.name);
  assert.match(help, /^Arr\(values: \(string \| number\)\[\] \| string, pointers\?: Record<string, number>, marks\?: \{now\?: number\[\], ref\?: number\[\], good\?: number\[\], bad\?: number\[\], off\?: number\[\]\}, label\?: string\)$/m);
  assert.match(help, /```visual\nroot = Visual\(/);
});

test('visual: a string is one cell per character, and a value defined once is reused', () => {
  ok('root = Visual("Palindrome", [Arr("racecar", {i: 0, j: 6})])');
  ok('root = Visual("Two", [x, y])\nv = [4, 8]\nx = Arr(v)\ny = Arr(v, {i: 1})');
});

test('visual: what the parser reports comes back with the statement it is in', () => {
  fails('root = Visual("x", [a])\na = Arrr([1, 2])', /`a`: Unknown component "Arrr"/);
  fails('root = Visual("x", [a])\na = Arr()', /`a`: missing required field "\/values"/);
  fails('root = Visual("x", [a])\na = Arr([1, 2], "lo")', /`a`: field "\/pointers" expects object but got string/);
  fails('root = Visual("x", [a])', /`a` is used but never defined/);
  fails('root = Visual("x", [a])\na = Arr([1])\nb = Arr([2])', /`b` is defined but nothing uses it/);
});

test('visual: text that is no drawing, or stops half way, is refused', () => {
  fails('just some words', /nothing to draw/);
  fails('a = Arr([1, 2])', /No root statement/);
  fails('', /nothing to draw/);
});

test('visual: an index, a pointer, a bit or a cell outside the drawing is named', () => {
  fails('root = Visual("x", [Arr([1, 2, 3], null, {now: [3]})])', /marks\.now has 3, but the indexes run from 0 to 2/);
  fails('root = Visual("x", [Arr([1, 2, 3], {hi: 4})])', /pointer hi is at 4/);
  ok('root = Visual("x", [Arr([1, 2, 3], {lo: 3, hi: -1})])'); // one past either end is where a finished search leaves them
  fails('root = Visual("x", [Bits(5, 4, {now: [4]})])', /marks\.now has 4, but the bit positions run from 0 to 3/);
  fails('root = Visual("x", [Bits(300, 8)])', /300 does not fit in 8 bits/);
  fails('root = Visual("x", [Bits(1.5)])', /not a whole number/);
  fails('root = Visual("x", [Grid(["ab", "cd"], {good: [[2, 0]]})])', /marks\.good has \[2,0\]/);
  ok('root = Visual("x", [Grid([[1, 2], [3, 4]], {good: [[1, 1]]}, "dp")])');
});

test('visual: steps need two frames, a short caption, and a line that the code has', () => {
  const steps = (body: string, code = '') => `root = Visual("x", [Steps([${body}]${code})])`;
  fails(steps('Step("only one", [Arr([1])])'), /1 step: a walk-through needs at least 2/);
  fails(steps(`Step("${'w'.repeat(111)}", [Arr([1])]), Step("b", [Arr([1])])`), /caption is 111 characters/);
  fails(steps('Step("a", [Arr([1])], 1), Step("b", [Arr([1])])'), /line is given, but its Steps has no code/);
  fails(steps('Step("a", [Arr([1])], 3), Step("b", [Arr([1])])', ', "int x;\\nx = 1;"'), /line 3, but the code has lines 1 to 2/);
  fails(steps('Step("a", []), Step("b", [Arr([1])])'), /show is empty/);
  ok(steps('Step("a", [Arr([1])], 2), Step("b", [Vars({x: 1})], 1)', ', "int x;\\nx = 1;"'));
});

test('visual: a quiz needs an answer among its options; a comparison one label per value', () => {
  fails('root = Visual("x", [Quiz("q?", ["a", "b"], 2)])', /answer 2, but the options are numbered 0 to 1/);
  fails('root = Visual("x", [Quiz("q?", ["a"], 0)])', /1 options: from 2 to 5/);
  fails('root = Visual("x", [Quiz("q?", ["a", "a"], 0)])', /two options are the same/);
  fails('root = Visual("x", [Compare(["a", "b"], [1])])', /2 labels for 1 values/);
  ok('root = Visual("x", [Compare(["a", "b"], [1, 20], "steps", "computed: n = 20")])');
});

test('visual: $variables and tool calls are not part of a drawing', () => {
  fails('$n = 3\nroot = Visual("x", [Arr([1, 2])])', /\$variables, Query and Mutation are not part of a drawing/);
});

test('visual: the blocks of a file are found by their fence, and each problem says which drawing it is in', () => {
  const good = 'root = Visual("x", [Arr([1])])';
  const md = `# Title\n\ntext\n\n\`\`\`visual\n${good}\n\`\`\`\n\n\`\`\`cpp\nint x;\n\`\`\`\n\n~~~visual\nroot = Visual("y", [Arr([])])\n~~~\n`;
  assert.deepEqual(visualBlocks(md).map((b) => [b.line, b.source.split('\n')[0]]), [[5, good], [13, 'root = Visual("y", [Arr([])])']]);
  const r = checkVisualFile(md);
  assert.equal(r.blocks, 2);
  assert.deepEqual(r.problems.length, 1);
  assert.match(r.problems[0], /^drawing 2 \(line 13\): .*Arr: values is empty/);
  // a fence quoted inside a longer fence is an example, not a drawing
  assert.equal(visualBlocks('````md\n```visual\nroot = nonsense\n```\n````\n').length, 0);
  assert.deepEqual(checkVisualFile('no drawing here'), { blocks: 0, problems: [] });
});

test('visual: bits and cells are worked out the same for the page and the check', () => {
  assert.deepEqual(bitsOf(12, 8), [0, 0, 0, 0, 1, 1, 0, 0]);
  assert.deepEqual(bitsOf(-1, 4), [1, 1, 1, 1]);
  assert.deepEqual(bitsOf(2 ** 32 - 1, 32).length, 32);
  assert.deepEqual([bitWidth(255), bitWidth(256), bitWidth(-128), bitWidth(-129), bitWidth(70000), bitWidth(5, 4)], [8, 16, 8, 16, 32, 4]);
  assert.deepEqual(cellsOf('abc'), ['a', 'b', 'c']);
  assert.deepEqual(cellsOf([1, 'x']), ['1', 'x']);
  assert.deepEqual(rowsOf(['*', '***']), [['*', '', ''], ['*', '*', '*']]);
});

const cli = (...args: string[]) => spawnSync(process.execPath, [path.join(APP_DIR, 'dist', 'shared', 'cli.js'), ...args], { encoding: 'utf8' });
const fence = (source: string) => '```visual\n' + source + '\n```\n';

test('visuals: no folder yet is no cards; then newest first, the title from the first heading, other files left out', () => {
  assert.deepEqual(listVisuals(), []);
  assert.equal(visualsStamp(), '');
  fs.mkdirSync(path.join(P.visuals(), 'src'), { recursive: true });
  fs.writeFileSync(path.join(P.visuals(), 'older.md'), `# The older one\n\n${fence(EXAMPLES[0].source)}`);
  fs.utimesSync(path.join(P.visuals(), 'older.md'), new Date('2026-12-01T10:00:00Z'), new Date('2026-12-01T10:00:00Z'));
  fs.writeFileSync(path.join(P.visuals(), 'newer.md'), fence(EXAMPLES[1].source)); // no heading: the key stands in
  fs.writeFileSync(path.join(P.visuals(), 'src', 'trace.cpp'), 'int main() {}\n');
  fs.writeFileSync(path.join(P.visuals(), 'Not A Key.md'), '# skipped\n');
  const before = visualsStamp();
  assert.deepEqual(listVisuals().map((c) => [c.key, c.title, c.updated.slice(0, 10)]), [['newer', 'newer', new Date().toISOString().slice(0, 10)], ['older', 'The older one', '2026-12-01']]);
  fs.appendFileSync(path.join(P.visuals(), 'older.md'), '\nmore\n');
  assert.notEqual(visualsStamp(), before, 'the stamp changes when a card is written');
});

test('gym check-visual: OK for a file that draws, the reasons and exit 1 for one that does not; with no file, every drawing', () => {
  const good = path.join(P.visuals(), 'older.md');
  let r = cli('check-visual', good);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^visuals\/older\.md: OK, 1 drawing$/m);
  fs.mkdirSync(P.advice(), { recursive: true });
  fs.writeFileSync(path.join(P.advice(), 'outside-x.md'), `# X\n\n## Better way\n\n${fence('root = Visual("x", [Arr([1], null, {now: [4]})])')}`);
  fs.writeFileSync(path.join(P.advice(), 'outside-plain.md'), '# No drawing here\n');
  r = cli('check-visual');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /visuals\/older\.md: OK/);
  assert.match(r.stderr, /advice\/outside-x\.md:\n- line 5: `root`: Arr: marks\.now has 4, but the indexes run from 0 to 0/);
  assert.doesNotMatch(r.stdout + r.stderr, /outside-plain/, 'a file without a drawing is not named when every file is checked');
  r = cli('check-visual', path.join(P.advice(), 'outside-plain.md'));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no ```visual block in this file/);
});

test('gym visual-help prints the components and examples', () => {
  const r = cli('visual-help');
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trimEnd(), visualHelp());
});

test('visual: a step may ask him to predict, and a wrong option may say why not', () => {
  ok('root = Visual("x", [Steps([a, b])])\na = Step("start", [Arr([1, 2], {i: 0}), Quiz("next?", ["0", "1"], 1, "one right", ["it moves", ""])])\nb = Step("moved", [Arr([1, 2], {i: 1})])');
  fails('root = Visual("x", [Steps([a, b])])\na = Step("start", [Quiz("next?", ["0", "1"], 1)])\nb = Step("moved", [Arr([1, 2])])', /show has only a Quiz/);
  fails('root = Visual("x", [Quiz("q?", ["a", "b"], 0, "w", ["only one"])])', /whyNot has 1 lines for 2 options/);
});

test('visual: ref marks the cells a step reads', () => {
  ok('root = Visual("x", [Grid([[1, 1], [1, 2]], {now: [[1, 1]], ref: [[0, 1], [1, 0]]})])');
  fails('root = Visual("x", [Arr([1, 2], null, {ref: [2]})])', /marks\.ref has 2, but the indexes run from 0 to 1/);
});

test('visual: null skips an argument in the middle', () => {
  ok('root = Visual("x", [Bits(256, null, null, "x"), Steps([a, b], "int i;")])\na = Step("start", [Arr([1])], null)\nb = Step("end", [Arr([2])], 1)');
});
