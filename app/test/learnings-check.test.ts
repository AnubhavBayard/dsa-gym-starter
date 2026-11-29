import './env';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { checkLearnings } from '../shared/learnings-check';
import { APP_DIR } from '../shared/store';

const TEMPLATE = fs.readFileSync(path.join(APP_DIR, 'templates', 'gym', 'learnings.md'), 'utf8');
// The template ships blank, so the breaks are made on a filled-in sample.
const SAMPLE = fs.readFileSync(path.join(APP_DIR, 'test', 'fixtures', 'learnings-sample.md'), 'utf8');
const swap = (from: string | RegExp, to: string) => {
  const t = SAMPLE.replace(from, to);
  assert.notEqual(t, SAMPLE, `the sample no longer contains ${from}`);
  return checkLearnings(t);
};

test('the seeded learnings.md follows the contract', () => {
  assert.deepEqual(checkLearnings(TEMPLATE), []);
  assert.deepEqual(checkLearnings(SAMPLE), []);
  assert.ok(TEMPLATE.indexOf('## Next focus') < TEMPLATE.indexOf('## Active mistakes'), 'Next focus comes first');
});

test('check-learnings names each break of the contract', () => {
  assert.match(swap(/^Last updated: .*$/m, 'Last updated: 2026-11-20 (seeded)').join(), /Last updated: YYYY-MM-DD/);
  assert.match(swap('## Next focus\n', '## Next focus\n\n4. one\n5. two\n').join(), /1 to 3 items, found 5/);
  assert.match(swap(/^1\. .*$/m, '1. ' + 'word '.repeat(15).trim()).join(), /item 1: 15 words, at most 14/);
  assert.match(swap('| explained |', '| learnt |').join(), /status "learnt" must be one of introduced, explained, practised, solid/);
  assert.match(swap('(none yet)', '- nothing fixed').join(), /"## Fixed": a table with the columns Tag \| Fixed on \| The fix, or the single line/);
  assert.match(swap('## Going well\n', '## Going well\n\n- ' + 'w '.repeat(17).trim() + '\n').join(), /bullet 1: 17 words, at most 16/);
  assert.match(swap('## Concepts so far', '## Concepts').join(), /"## Concepts so far" is missing/);
  const moved = SAMPLE.replace(/## Next focus\n[\s\S]*?(?=## Active mistakes)/, '') + '\n## Next focus\n\n1. Binary search.\n';
  assert.match(checkLearnings(moved).join(), /sections must come in this order/);
  assert.match(swap(/\| 2 \| 2026-11-20 \|/, '| two | 2026-11-20 |').join(), /Seen must be a number/);
});

test('check-learnings: a `|` inside code in a cell is text, not a column', () => {
  assert.deepEqual(swap('`int best;`', '`if (a || b)` and `x | y`'), []);
  assert.match(swap('`int best;`', 'a | b').join(), /row 2: needs 5 cells/);
});

test('a section the page does not know is allowed', () => {
  assert.deepEqual(checkLearnings(TEMPLATE + '\n## Extra\n\nanything\n'), []);
});
