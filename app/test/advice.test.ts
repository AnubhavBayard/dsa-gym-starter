import './env';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ADVICE_LOCK_MS, adviceStamp, listAdvice } from '../shared/advice';
import { appendJsonl, P } from '../shared/store';

const write = (name: string, text: string) => {
  fs.mkdirSync(P.advice(), { recursive: true });
  fs.writeFileSync(path.join(P.advice(), name), text);
};
const card = (key: string, now: number) => listAdvice(now).find((c) => c.key === key);
const T0 = Date.parse('2026-12-08T10:00:00Z');
const P1 = 'p0001-find-in-sorted';

test('advice: no folder gives an empty list', () => {
  assert.deepEqual(listAdvice(T0), []);
});

test('advice: an outside card is open at once, its title from "# ", its parts from the "## " headings', () => {
  const text = '# Hollow Diamond\n\n## Trick\nx\n\n## Small upgrades\ny\n';
  write('outside-hollow-diamond.md', text);
  const c = card('outside-hollow-diamond', T0)!;
  assert.equal(c.title, 'Hollow Diamond');
  assert.equal(c.problem, null);
  assert.deepEqual(c.parts, ['Trick', 'Small upgrades']);
  assert.equal(c.locked, false);
  assert.equal(c.unlockAt, null);
  assert.equal(c.text, text);
});

test('advice: an unsolved app card is locked for 5 minutes from when it was first seen, and sent without its text', () => {
  fs.mkdirSync(P.problem(P1), { recursive: true });
  write(`${P1}.md`, '# Find in Sorted\n\n## Better way\nsecret\n');
  const c = card(P1, T0)!;
  assert.equal(c.problem, P1);
  assert.equal(c.locked, true);
  assert.equal(c.text, null);
  assert.deepEqual(c.parts, ['Better way'], 'a locked card names its parts, never their text');
  assert.equal(c.unlockAt, new Date(T0 + ADVICE_LOCK_MS).toISOString());
  assert.equal(card(P1, T0 + ADVICE_LOCK_MS - 1)!.locked, true);
  const open = card(P1, T0 + ADVICE_LOCK_MS)!;
  assert.equal(open.locked, false);
  assert.match(open.text!, /secret/);
});

test('advice: the coach rewriting a locked card does not restart its clock', () => {
  write(`${P1}.md`, '# Find in Sorted\n\n## Better way\nrewritten\n');
  assert.equal(card(P1, T0 + 60_000)!.unlockAt, new Date(T0 + ADVICE_LOCK_MS).toISOString());
});

test('advice: a solved problem\'s card is open at once', () => {
  const id = 'p0002-first-and-last-sorted';
  fs.mkdirSync(P.problem(id), { recursive: true });
  write(`${id}.md`, '# First and Last\n\n## Trick\nt\n');
  appendJsonl(P.data('submissions.jsonl'), { n: 1, ts: '2026-12-08T15:30:00+05:30', problem: id, verdict: 'AC' });
  const c = card(id, T0)!;
  assert.equal(c.locked, false);
  assert.equal(c.unlockAt, null);
  assert.match(c.text!, /Trick/);
});

test('advice: stray files are ignored, a problem-like key with no problem folder is an outside card, newest first', () => {
  write('README.txt', 'x');
  write('Bad Name.md', '# x');
  write('p0999-not-a-problem.md', '# Somewhere else\n');
  const cards = listAdvice(T0);
  assert.ok(!cards.some((c) => /readme|bad/i.test(c.key)), cards.map((c) => c.key).join(', '));
  assert.equal(cards.find((c) => c.key === 'p0999-not-a-problem')!.problem, null);
  const later = new Date(Date.now() + 3_600_000); // the other files were written at the real time, not at T0
  fs.utimesSync(path.join(P.advice(), 'outside-hollow-diamond.md'), later, later);
  assert.equal(listAdvice(T0)[0].key, 'outside-hollow-diamond');
});

test('advice: the stamp changes when a card changes', () => {
  const before = adviceStamp();
  write('outside-new.md', '# New\n');
  const added = adviceStamp();
  assert.notEqual(added, before);
  write('outside-new.md', '# New\n\n## Trick\nmore\n');
  assert.notEqual(adviceStamp(), added, 'a rewrite of the same card');
});

test('advice: a card that vanishes between listing and reading is skipped, never thrown (the server polls this)', () => {
  fs.symlinkSync(path.join(P.advice(), 'nowhere.md'), path.join(P.advice(), 'outside-gone.md')); // listed, but cannot be read
  assert.doesNotThrow(() => adviceStamp());
  assert.equal(listAdvice(T0).some((c) => c.key === 'outside-gone'), false);
});

test('advice: a card is never lost: deleted, it still shows; overwritten, its old text is kept', () => {
  write('outside-keep-me.md', '# Keep Me\n\n## Trick\nfirst advice\n');
  assert.match(card('outside-keep-me', T0)!.text!, /first advice/);
  fs.rmSync(path.join(P.advice(), 'outside-keep-me.md'));
  assert.match(card('outside-keep-me', T0)?.text ?? '', /first advice/, 'a deleted card still shows its last version');
  write('outside-keep-me.md', '# Keep Me\n\n## Trick\nreplaced\n');
  const later = new Date(Date.now() + 60_000);
  fs.utimesSync(path.join(P.advice(), 'outside-keep-me.md'), later, later);
  assert.match(card('outside-keep-me', T0)!.text!, /replaced/);
  const dir = path.join(P.data('advice-kept'), 'outside-keep-me');
  const versions = fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
  assert.ok(versions.some((v) => v.includes('first advice')) && versions.some((v) => v.includes('replaced')), versions.join(' | '));
});
