import './env';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { adviceStamp, adviceView, hideAdvice, listAdvice, restoreAdvice, setAdvicePinned } from '../shared/advice';
import { CardError } from '../shared/cardstate';
import { deleteVisual, listVisuals, setVisualPinned, undoVisual, visualsStamp } from '../shared/visuals';
import { P } from '../shared/store';

const put = (dir: string, key: string, text: string, iso: string) => {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${key}.md`);
  fs.writeFileSync(file, text);
  fs.utimesSync(file, new Date(iso), new Date(iso));
};
const vis = (key: string, iso: string, text = `# ${key}\n`) => put(P.visuals(), key, text, iso);
const adv = (key: string, iso: string, text = `# ${key}\n\n## Trick\nx\n`) => put(P.advice(), key, text, iso);
const keys = () => listVisuals().map((c) => c.key).join(' ');
const status = (fn: () => unknown) => { try { fn(); } catch (e) { return e instanceof CardError ? e.status : e; } return 0; };

test('visuals: pinned cards come first, then newest first; a pin of a vanished file is ignored and dropped', () => {
  vis('a', '2026-12-01T10:00:00Z'); vis('b', '2026-12-02T10:00:00Z'); vis('c', '2026-12-03T10:00:00Z');
  assert.equal(keys(), 'c b a');
  setVisualPinned('a', true);
  assert.equal(keys(), 'a c b');
  assert.deepEqual(listVisuals().map((c) => c.pinned), [true, false, false]);
  setVisualPinned('b', true);
  assert.equal(keys(), 'b a c', 'two pinned: newest first among them');
  setVisualPinned('b', false);
  assert.equal(keys(), 'a c b');
  fs.rmSync(path.join(P.visuals(), 'a.md'));
  assert.equal(keys(), 'c b');
  setVisualPinned('c', true);
  assert.deepEqual(JSON.parse(fs.readFileSync(P.data('visuals-state.json'), 'utf8')).pinned, ['c'], 'the pin of the vanished a is dropped');
  assert.throws(() => setVisualPinned('a', true), /no such card/);
  setVisualPinned('c', false);
});

test('visuals: delete moves the file to .trash, the list and the stamp ignore the folder, undo brings it back', () => {
  const text = '# Keep me\n\nmine\n';
  vis('keep-me', '2026-12-05T10:00:00Z', text);
  const mtime = deleteVisual('keep-me');
  assert.equal(mtime, Date.parse('2026-12-05T10:00:00Z'));
  assert.equal(fs.readFileSync(path.join(P.visuals(), '.trash', `keep-me.${mtime}.md`), 'utf8'), text, 'the coach\'s file is not destroyed');
  assert.equal(keys(), 'c b');
  assert.ok(!visualsStamp().includes('trash') && !visualsStamp().includes('keep-me'));
  undoVisual('keep-me', mtime);
  assert.equal(keys(), 'keep-me c b');
  assert.equal(fs.readFileSync(path.join(P.visuals(), 'keep-me.md'), 'utf8'), text);
  assert.equal(listVisuals().find((c) => c.key === 'keep-me')!.updated, '2026-12-05T10:00:00.000Z', 'the time survives the round trip');
  assert.equal(fs.existsSync(path.join(P.visuals(), '.trash', `keep-me.${mtime}.md`)), false);
});

test('visuals: undo after the coach wrote the key again keeps the new one and refuses (409)', () => {
  const mtime = deleteVisual('keep-me');
  vis('keep-me', '2026-12-06T10:00:00Z', '# Keep me, again\n');
  assert.equal(status(() => undoVisual('keep-me', mtime)), 409);
  assert.match(fs.readFileSync(path.join(P.visuals(), 'keep-me.md'), 'utf8'), /again/);
  assert.ok(fs.existsSync(path.join(P.visuals(), '.trash', `keep-me.${mtime}.md`)), 'the old one stays in the trash');
});

test('visuals: the stamp moves on a pin, and a bad key or time never reaches a path', () => {
  const s = visualsStamp();
  setVisualPinned('c', true);
  assert.notEqual(visualsStamp(), s);
  for (const bad of ['../x', 'a/b', '.trash', 'A', '', 'a.md', '..']) {
    assert.equal(status(() => setVisualPinned(bad, true)), 400, bad);
    assert.equal(status(() => deleteVisual(bad)), 400, bad);
    assert.equal(status(() => undoVisual(bad, 1)), 400, bad);
  }
  assert.equal(status(() => deleteVisual('nope')), 404);
  assert.equal(status(() => undoVisual('c', '1')), 400);
  assert.equal(status(() => undoVisual('c', 1.5)), 400);
  assert.equal(status(() => undoVisual('nope', 1)), 404);
});

test('visuals: a corrupt state file reads as nothing pinned and the stamp does not throw', () => {
  fs.writeFileSync(P.data('visuals-state.json'), '{nope');
  assert.equal(listVisuals().some((c) => c.pinned), false);
  assert.equal(typeof visualsStamp(), 'string');
});

test('advice: pinned first (a locked card too), then newest first', () => {
  const p1 = 'p0001-find-in-sorted';
  fs.mkdirSync(P.problem(p1), { recursive: true });
  adv('outside-old', '2026-12-01T10:00:00Z'); adv('outside-new', '2026-12-03T10:00:00Z'); adv(p1, '2026-12-02T10:00:00Z');
  const at = Date.now();
  assert.equal(listAdvice(at).map((c) => c.key).join(' '), 'outside-new ' + p1 + ' outside-old');
  assert.equal(listAdvice(at).find((c) => c.key === p1)!.locked, true);
  setAdvicePinned(p1, true);
  const [first] = listAdvice(at);
  assert.deepEqual([first.key, first.pinned, first.locked, first.text], [p1, true, true, null], 'a locked card can be pinned and stays locked, its text unsent');
  setAdvicePinned('outside-old', true);
  assert.equal(listAdvice(at).map((c) => c.key).join(' '), p1 + ' outside-old outside-new');
  setAdvicePinned('outside-old', false);
  assert.equal(status(() => setAdvicePinned('../x', true)), 400);
  assert.equal(status(() => setAdvicePinned('nope', true)), 404);
});

test('advice: hide takes the card out and lists it apart, its file untouched; restore brings it back', () => {
  const file = path.join(P.advice(), 'outside-old.md');
  const before = fs.readFileSync(file, 'utf8');
  const stamp = adviceStamp();
  hideAdvice('outside-old', Date.now());
  assert.notEqual(adviceStamp(), stamp, 'the stamp moves, so every window updates');
  const v = adviceView();
  assert.ok(!v.cards.some((c) => c.key === 'outside-old'));
  assert.deepEqual(v.hidden, [{ key: 'outside-old', title: 'outside-old', problem: null }]);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  restoreAdvice('outside-old');
  assert.ok(listAdvice().some((c) => c.key === 'outside-old'));
  assert.deepEqual(adviceView().hidden, []);
});

test('advice: a hidden card comes back by itself when the coach writes it again; an older file does not', () => {
  hideAdvice('outside-new', Date.parse('2026-12-04T00:00:00Z')); // after its file's time (2026-12-03)
  assert.equal(adviceView().hidden.length, 1);
  adv('outside-new', '2026-12-05T10:00:00Z', '# New again\n\n## Trick\ny\n');
  const v = adviceView();
  assert.deepEqual([v.hidden.length, v.cards.find((c) => c.key === 'outside-new')?.title], [0, 'New again']);
  restoreAdvice('outside-new');
});

test('advice: a hidden locked card stays locked after Restore, and bad keys are refused', () => {
  const p1 = 'p0001-find-in-sorted';
  hideAdvice(p1);
  assert.deepEqual(adviceView().hidden.map((h) => h.key), [p1]);
  restoreAdvice(p1);
  assert.equal(listAdvice().find((c) => c.key === p1)!.locked, true, 'hiding is no way round the 5 minutes');
  for (const bad of ['../x', 'a/b', 'A', '']) {
    assert.equal(status(() => hideAdvice(bad)), 400, bad);
    assert.equal(status(() => restoreAdvice(bad)), 400, bad);
  }
  assert.equal(status(() => hideAdvice('nope')), 404);
});

test('advice: a corrupt state file shows every card and the stamp does not throw', () => {
  fs.writeFileSync(P.data('advice-state.json'), '[1,');
  assert.equal(listAdvice().length, 3);
  assert.equal(typeof adviceStamp(), 'string');
});
