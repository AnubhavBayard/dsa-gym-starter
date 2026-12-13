// The Visuals tab of the coach dock (owner, 2026-12-12): what the coach drew for him. One markdown file per subject in
// gym/visuals/, written by the coach like advice/: a "# " title, a line or two, and ```visual blocks (shared/visual.ts).
// Read-only in the app. Nothing is locked: what a drawing may give away is the coach's rule (hints are logged as hints).
// Anything else in the folder (visuals/src/*.cpp, the programs the coach runs with `gym trace`) is not a card.
import fs from 'node:fs';
import path from 'node:path';
import { NOTE_TOPIC } from './notes';
import { P } from './store';

export interface VisualCard {
  key: string;
  title: string;
  updated: string; // ISO time the coach last wrote it
  text: string;
}

const keys = (): string[] => {
  try {
    return fs.readdirSync(P.visuals()).filter((f) => f.endsWith('.md') && NOTE_TOPIC.test(f.slice(0, -3))).map((f) => f.slice(0, -3));
  } catch {
    return []; // nothing drawn yet
  }
};

/** Changes whenever a card is written, added or removed. The server's change poll compares it 4 times a second, so it
 *  stats the files and never reads them. Never throws. */
export const visualsStamp = () =>
  keys().map((k) => {
    try {
      const st = fs.statSync(path.join(P.visuals(), `${k}.md`));
      return `${k}=${st.mtimeMs}:${st.size}`;
    } catch {
      return `${k}=-`; // vanished after the listing
    }
  }).join('|');

/** Every card, newest first. A file that vanishes mid-read is left out. */
export function listVisuals(): VisualCard[] {
  return keys().flatMap((key): VisualCard[] => {
    try {
      const file = path.join(P.visuals(), `${key}.md`);
      const text = fs.readFileSync(file, 'utf8');
      return [{ key, title: /^# +(.+?)\s*$/m.exec(text)?.[1] ?? key, updated: fs.statSync(file).mtime.toISOString(), text }];
    } catch {
      return [];
    }
  }).sort((a, b) => b.updated.localeCompare(a.updated));
}
