// Advice: better ways, tricks and small upgrades the coach writes for one problem, as soon as he shares an approach
// (owner, 2026-12-08). One markdown file per problem in gym/advice/, written by the coach like notes/: the key is the app
// problem's id, or `outside-<name>` for a problem from another site. Read-only in the app.
// A scored problem's card stays locked for 5 minutes after the server first sees it, unless the problem is solved or
// given up; opening it after that is free (his choice over a hint penalty). A locked card is sent without its text.
// He can pin a card (a locked one too) and hide one (owner, 2026-12-15; shared/cardstate.ts). Hiding never touches the
// file: advice is never destroyed. A hidden card comes back by itself when the coach writes it again.
import fs from 'node:fs';
import path from 'node:path';
import { isSolved, solutionViewed } from './actions';
import { byPinThenNew, CardError, cardKey, readCardState, setPinned, stateStamp } from './cardstate';
import { NOTE_TOPIC } from './notes';
import { P, PROBLEM_ID, readJson, writeJson } from './store';

export const ADVICE_LOCK_MS = 5 * 60_000;

export interface AdviceCard {
  key: string;
  title: string;
  problem: string | null; // the app problem it belongs to; null for a problem from outside the app
  updated: string; // ISO time the coach last wrote it
  pinned: boolean;
  parts: string[]; // the "## " headings (Better way, Trick, ...): shown on a locked card in place of its text
  locked: boolean;
  unlockAt: string | null; // ISO; null once nothing can lock it (outside, solved, given up)
  text: string | null; // null while locked
}

const list = (dir: string, ok: (f: string) => boolean): string[] => {
  try {
    return fs.readdirSync(dir).filter(ok);
  } catch {
    return []; // no advice yet
  }
};
const STATE = () => P.data('advice-state.json');
const isKey = (k: string) => NOTE_TOPIC.test(k);
const fileKeys = () => list(P.advice(), (f) => f.endsWith('.md') && isKey(f.slice(0, -3))).map((f) => f.slice(0, -3));
// Every version of every card the server has seen, data/advice-kept/<key>/<mtime ms>.md (owner, 2026-12-08: advice must
// never be lost). A card whose file is gone still shows its last version; an overwritten one can be got back from here.
const kept = (key = '') => path.join(P.data('advice-kept'), key);
const keys = () => [...new Set([...fileKeys(), ...list(kept(), isKey)])];

/** A card's text and time: its file, else its last kept version; null when neither can be read. */
function read(key: string): { text: string; mtime: Date } | null {
  const file = path.join(P.advice(), `${key}.md`);
  try {
    return { text: fs.readFileSync(file, 'utf8'), mtime: fs.statSync(file).mtime };
  } catch {
    const last = list(kept(key), (f) => /^\d+\.md$/.test(f)).sort((a, b) => parseInt(b) - parseInt(a))[0];
    if (!last) return null;
    try {
      return { text: fs.readFileSync(path.join(kept(key), last), 'utf8'), mtime: new Date(parseInt(last)) };
    } catch {
      return null;
    }
  }
}

/** Saves a version of each card file not saved yet. Never throws: the poll calls it. */
function keep(): void {
  for (const key of fileKeys()) {
    try {
      const file = path.join(P.advice(), `${key}.md`);
      const copy = path.join(kept(key), `${Math.floor(fs.statSync(file).mtimeMs)}.md`);
      if (fs.existsSync(copy)) continue;
      fs.mkdirSync(kept(key), { recursive: true });
      fs.copyFileSync(file, copy);
    } catch {
      /* vanished mid-poll: its last version is already kept */
    }
  }
}

/** Changes whenever a card is written, added, removed, pinned, hidden or restored: the server's change poll compares it 4 times a second, so it
 *  stats the files and never reads them. Never throws. */
export const adviceStamp = () =>
  fileKeys().map((k) => {
    try {
      const st = fs.statSync(path.join(P.advice(), `${k}.md`));
      return `${k}=${st.mtimeMs}:${st.size}`;
    } catch {
      return `${k}=-`; // vanished after the listing
    }
  }).concat(stateStamp(STATE())).filter(Boolean).join('|');

/** A card he hid: enough to list it and bring it back. */
export interface HiddenAdvice { key: string; title: string; problem: string | null }

/** Every card, pinned first, then newest first, and the hidden ones apart. Records when each key was first seen (the lock's clock: a rewrite must not restart it). */
export function adviceView(now = Date.now()): { cards: AdviceCard[]; hidden: HiddenAdvice[] } {
  const seenFile = P.data('advice.json');
  let seen: Record<string, number> = {};
  try {
    const v = readJson<unknown>(seenFile, {});
    if (v && typeof v === 'object' && !Array.isArray(v)) seen = v as Record<string, number>;
  } catch {
    /* corrupt: the clocks start again from now, the cards still show */
  }
  keep();
  const ks = keys();
  const fresh = ks.filter((k) => !(k in seen));
  for (const k of fresh) seen[k] = now;
  if (fresh.length) writeJson(seenFile, seen);
  const state = readCardState(STATE());
  const hidden: HiddenAdvice[] = [];
  const cards = ks.flatMap((key): AdviceCard[] => {
    const card = read(key);
    if (!card) return [];
    const { text } = card;
    const problem = PROBLEM_ID.test(key) && fs.existsSync(P.problem(key)) ? key : null;
    const open = !problem || isSolved(problem) || solutionViewed(problem);
    const title = /^# +(.+?)\s*$/m.exec(text)?.[1] ?? key;
    if (card.mtime.getTime() <= (state.hidden[key] ?? -1)) { // written again after he hid it: it shows again
      hidden.push({ key, title, problem });
      return [];
    }
    const unlock = seen[key] + ADVICE_LOCK_MS;
    const locked = !open && now < unlock;
    return [{
      key,
      title,
      problem,
      updated: card.mtime.toISOString(),
      pinned: state.pinned.includes(key),
      parts: text.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim()),
      locked,
      unlockAt: open ? null : new Date(unlock).toISOString(),
      text: locked ? null : text,
    }];
  }).sort(byPinThenNew);
  return { cards, hidden: hidden.sort((a, b) => a.title.localeCompare(b.title)) };
}

export const listAdvice = (now = Date.now()): AdviceCard[] => adviceView(now).cards;

export const setAdvicePinned = (key: string, on: boolean) => setPinned(STATE(), cardKey(key), on, keys());

/** Hides a card (its file stays). `now` is when: a card written after it shows again. */
export function hideAdvice(key: string, now = Date.now()): void {
  if (!keys().includes(cardKey(key))) throw new CardError(404, 'no such advice card');
  const s = readCardState(STATE());
  s.hidden[key] = now;
  writeJson(STATE(), s);
}

export function restoreAdvice(key: string): void {
  const s = readCardState(STATE());
  delete s.hidden[cardKey(key)];
  writeJson(STATE(), s);
}
