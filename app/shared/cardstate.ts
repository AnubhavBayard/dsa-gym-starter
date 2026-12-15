// What he did to the coach's cards in the dock (2026-12-15): pinned ones, and (Advice) hidden ones. The cards themselves
// are the coach's files and are never edited here. One small file per tab, data/<tab>-state.json, written atomically:
//   { "pinned": ["<key>", ...], "hidden": { "<key>": <ms it was hidden> } }
// It lives on the server so a reload and every window see the same. Reading never throws (a corrupt file reads as empty:
// the cards still show), because the server's change poll and the stamps call it.
import fs from 'node:fs';
import { NOTE_TOPIC } from './notes';
import { readJson, writeJson } from './store';

export interface CardState { pinned: string[]; hidden: Record<string, number> }

/** A route's refusal: `status` is the HTTP status the server answers with. */
export class CardError extends Error {
  constructor(public status: 400 | 404 | 409, message: string) { super(message); }
}

/** A key goes into a path only after this: the same pattern the card lists use, so nothing can leave the folder. */
export function cardKey(key: unknown): string {
  if (typeof key !== 'string' || !NOTE_TOPIC.test(key)) throw new CardError(400, 'bad card key');
  return key;
}

export function readCardState(file: string): CardState {
  try {
    const v = readJson<any>(file, {});
    const hidden: Record<string, number> = {};
    for (const [k, t] of Object.entries(v?.hidden ?? {})) if (NOTE_TOPIC.test(k) && typeof t === 'number') hidden[k] = t;
    return { pinned: Array.isArray(v?.pinned) ? v.pinned.filter((k: unknown) => typeof k === 'string' && NOTE_TOPIC.test(k)) : [], hidden };
  } catch {
    return { pinned: [], hidden: {} };
  }
}

/** Changes whenever the file does ('' while there is none). Only stats. Never throws. */
export const stateStamp = (file: string) => {
  try {
    const st = fs.statSync(file);
    return `state=${st.mtimeMs}:${st.size}`;
  } catch {
    return '';
  }
};

/** Pin or unpin `key`. Pins of keys that are no longer cards (`live`) are dropped on the way. */
export function setPinned(file: string, key: string, on: boolean, live: string[]): void {
  cardKey(key);
  if (on && !live.includes(key)) throw new CardError(404, 'no such card');
  const s = readCardState(file);
  const rest = s.pinned.filter((k) => k !== key && live.includes(k));
  s.pinned = on ? [...rest, key] : rest;
  writeJson(file, s);
}

/** Pinned first, then newest first. */
export const byPinThenNew = <T extends { pinned: boolean; updated: string }>(a: T, b: T) => Number(b.pinned) - Number(a.pinned) || b.updated.localeCompare(a.updated);
