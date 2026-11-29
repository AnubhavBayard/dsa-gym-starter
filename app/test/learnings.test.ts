import './env';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { parseLearnings } from '../shared/learnings';
import { APP_DIR } from '../shared/store';

test('learnings: the blank seeded file parses into empty sections', () => {
  const l = parseLearnings(fs.readFileSync(path.join(APP_DIR, 'templates', 'gym', 'learnings.md'), 'utf8'));
  assert.equal(l.title, 'Learnings — New student'); // the coach's first-session trigger
  assert.equal(l.focus.length, 1);
  assert.equal(l.mistakes.length + l.concepts.length + l.goingWell.length + l.teaching.length, 0);
});

test('learnings: a filled-in file parses into its sections', () => {
  const l = parseLearnings(fs.readFileSync(path.join(APP_DIR, 'test', 'fixtures', 'learnings-sample.md'), 'utf8'));
  assert.match(l.title, /^Learnings/);
  assert.match(l.updated ?? '', /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(l.focus.length, 3);
  assert.equal(l.mistakes.length, 7);
  const m = l.mistakes.find((x) => x.tag === 'container-misuse')!;
  assert.equal(m.seen, 2);
  assert.match(m.what, /`s\.push_back\(x\)`/, 'code spans survive');
  assert.match(m.fix, /^Insert into a set/);
  assert.ok(l.concepts.length >= 9 && l.concepts.every((c) => c.name));
  assert.ok(l.goingWell.length >= 3 && l.teaching.length >= 4);
  assert.deepEqual(l.other.map((o) => o.title), ['Problems done outside the app']); // a section the contract does not name passes through
});

test('learnings: the contract form, a pipe inside code, wrapped items, unknown sections', () => {
  const l = parseLearnings([
    '# Learnings — Someone', '', 'Last updated: 2026-12-01', '',
    '## Next focus', '', '1. Binary search from memory', '2. A long item that wraps', '   onto a second line', '',
    '## Active mistakes', '', '| Tag | Seen | Last seen | What happened | The fix |', '|---|---|---|---|---|',
    '| off-by-one | 3 | 2026-11-30 | Wrote `a | b` and looped to `<= n` | Loop to `< n` |', '',
    '## Fixed', '', '| Tag | Fixed on | The fix |', '|---|---|---|', '| missing-braces | 2026-11-25 | Always write braces |', '',
    '## Concepts so far', '', '| Concept | Status | Note |', '|---|---|---|', '| map | practised | `mp[x]++` counts |', '| deque | Introduced | |', '| heap | mastered | |', '',
    '## Going well', '', '- Asks why', '',
    '## How he wants to be taught', '', '- Explain the tool, he writes the code', '',
    '## Scratch', '', 'free text', '',
  ].join('\n'));
  assert.equal(l.title, 'Learnings — Someone');
  assert.equal(l.updated, '2026-12-01');
  assert.deepEqual(l.focus, ['Binary search from memory', 'A long item that wraps onto a second line']);
  assert.deepEqual(l.mistakes, [{ tag: 'off-by-one', seen: 3, lastSeen: '2026-11-30', what: 'Wrote `a | b` and looped to `<= n`', fix: 'Loop to `< n`' }]);
  assert.deepEqual(l.fixed, [{ tag: 'missing-braces', fixedOn: '2026-11-25', fix: 'Always write braces' }]);
  assert.deepEqual(l.concepts, [
    { name: 'map', status: 'practised', note: '`mp[x]++` counts' },
    { name: 'deque', status: 'introduced', note: '' },
    { name: 'heap', status: null, note: '' }, // a status outside the four is not guessed
  ]);
  assert.deepEqual(l.goingWell, ['Asks why']);
  assert.deepEqual(l.teaching, ['Explain the tool, he writes the code']);
  assert.deepEqual(l.other, [{ title: 'Scratch', markdown: 'free text' }]);
  assert.deepEqual(parseLearnings('').focus, []);
  assert.equal(parseLearnings('## Fixed\n\n(none yet)\n').fixed.length, 0);
});
