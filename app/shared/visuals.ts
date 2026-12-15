// The Visuals tab of the coach dock (owner, 2026-12-12): what the coach drew for him. One markdown file per subject in
// gym/visuals/, written by the coach like advice/: a "# " title, a line or two, and ```visual blocks (shared/visual.ts).
// Nothing is locked: what a drawing may give away is the coach's rule (hints are logged as hints). He can pin a card
// (shared/cardstate.ts) and remove one: removing moves the file to visuals/.trash/<key>.<mtime ms>.md, never deletes it,
// and Undo moves it back unless the coach has written that key again meanwhile.
// Anything else in the folder (visuals/src/*.cpp, the programs the coach runs with `gym trace`, .trash/) is not a card.
import fs from 'node:fs';
import path from 'node:path';
import { byPinThenNew, CardError, cardKey, readCardState, setPinned, stateStamp } from './cardstate';
import { NOTE_TOPIC } from './notes';
import { P } from './store';

export interface VisualCard {
  key: string;
  title: string;
  updated: string; // ISO time the coach last wrote it
  pinned: boolean;
  text: string;
}

const STATE = () => P.data('visuals-state.json');
const keys = (): string[] => {
  try {
    return fs.readdirSync(P.visuals()).filter((f) => f.endsWith('.md') && NOTE_TOPIC.test(f.slice(0, -3))).map((f) => f.slice(0, -3));
  } catch {
    return []; // nothing drawn yet
  }
};

/** Changes whenever a card is written, added, removed, pinned or unpinned. The server's change poll compares it 4 times a second, so it
 *  stats the files and never reads them. Never throws. */
export const visualsStamp = () =>
  keys().map((k) => {
    try {
      const st = fs.statSync(path.join(P.visuals(), `${k}.md`));
      return `${k}=${st.mtimeMs}:${st.size}`;
    } catch {
      return `${k}=-`; // vanished after the listing
    }
  }).concat(stateStamp(STATE())).filter(Boolean).join('|');

/** Every card, pinned first, then newest first. A file that vanishes mid-read is left out. */
export function listVisuals(): VisualCard[] {
  const pinned = new Set(readCardState(STATE()).pinned);
  return keys().flatMap((key): VisualCard[] => {
    try {
      const file = path.join(P.visuals(), `${key}.md`);
      const text = fs.readFileSync(file, 'utf8');
      return [{ key, title: /^# +(.+?)\s*$/m.exec(text)?.[1] ?? key, updated: fs.statSync(file).mtime.toISOString(), pinned: pinned.has(key), text }];
    } catch {
      return [];
    }
  }).sort(byPinThenNew);
}

export const setVisualPinned = (key: string, on: boolean) => setPinned(STATE(), cardKey(key), on, keys());

const trashFile = (key: string, mtime: number) => path.join(P.visuals(), '.trash', `${key}.${mtime}.md`);

/** Moves the card's file to the trash; returns the file's time (ms), which Undo needs. Its pin stays: Undo brings it back
 *  pinned (a pin for a key with no file is ignored, and dropped by the next pin change). */
export function deleteVisual(key: string): number {
  const file = path.join(P.visuals(), `${cardKey(key)}.md`);
  let mtime: number;
  try {
    mtime = Math.floor(fs.statSync(file).mtimeMs);
  } catch {
    throw new CardError(404, 'no such drawing');
  }
  fs.mkdirSync(path.join(P.visuals(), '.trash'), { recursive: true });
  fs.renameSync(file, trashFile(key, mtime));
  return mtime;
}

/** Moves a trashed card back, unless the coach has written the key again since (then the new one stays). */
export function undoVisual(key: string, mtime: unknown): void {
  if (typeof mtime !== 'number' || !Number.isInteger(mtime) || mtime < 0) throw new CardError(400, 'bad time');
  const from = trashFile(cardKey(key), mtime);
  try {
    fs.linkSync(from, path.join(P.visuals(), `${key}.md`)); // fails if the key exists again: nothing is overwritten
  } catch (e: any) {
    if (e.code === 'EEXIST') throw new CardError(409, 'The coach has written this drawing again, so the old one was not put back.');
    throw e.code === 'ENOENT' ? new CardError(404, 'that drawing is no longer in the trash') : e;
  }
  fs.unlinkSync(from);
}
