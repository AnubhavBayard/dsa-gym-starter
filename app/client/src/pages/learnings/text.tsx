import type React from 'react';

// The shapes this page reads. shared/ needs node types, so the client keeps its own copy (GET /api/learnings `parsed`, GET /api/stats `mistakes`).
export interface Parsed {
  updated: string | null; focus: string[];
  mistakes: { tag: string; what: string; fix: string }[];
  fixed: { tag: string; fixedOn: string; fix: string }[];
  concepts: { name: string; status: string | null; note: string }[];
  goingWell: string[]; teaching: string[]; other: { title: string; markdown: string }[];
}
export interface MistakeStat { tag: string; meaning: string; total: number; lastSeen: string | null; status: 'active' | 'fading' | 'fixed' }
/** Mistakes per week for the last 12 weeks (gym stats `mistakeWeeks`), oldest first. */
export interface Weeks { weekStarts: string[]; rows: { tag: string; counts: number[] }[] }

/** The same text without markdown marks, for tooltips and request text. */
export const plain = (s: string) => s.replace(/`|\*\*/g, '');

/** `code` and **bold** inside one line of text; everything else stays text (React escapes it, so `<` paints as typed). */
export function Inline({ text }: { text: string }) {
  return <>{text.split(/(`[^`]+`|\*\*[^*]+\*\*)/).map((p, i) =>
    /^`[^`]+`$/.test(p) ? <code key={i}>{p.slice(1, -1)}</code> : /^\*\*[^*]+\*\*$/.test(p) ? <b key={i}>{p.slice(2, -2)}</b> : p)}</>;
}

/** [first sentence, the rest]. A dot inside `code` does not end it. shortcut: "i.e. " would split early; the rest is still shown, upgrade if it shows up. */
export function firstSentence(s: string): [string, string] {
  let code = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '`') code = !code;
    else if (!code && '.!?'.includes(s[i]) && (i === s.length - 1 || s[i + 1] === ' ')) return [s.slice(0, i + 1), s.slice(i + 1).trim()];
  }
  return [s, ''];
}

/** "(1) ... (2) ..." as separate items; any other text as one item. */
export function instances(what: string): string[] {
  const parts = what.startsWith('(1)') ? what.split(/\(\d+\)\s*/).map((p) => p.trim()).filter(Boolean) : [];
  return parts.length > 1 ? parts : what ? [what] : [];
}

/** "2026-11-20" or a full ISO time as "20 Nov", in local time. */
export function shortDate(s: string): string {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T00:00` : s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** A focus item's headline: the text before its first colon (outside `code`), when that is more than one word; else the whole text. */
export function headline(s: string): string {
  let code = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '`') code = !code;
    else if (!code && s[i] === ':' && s[i + 1] === ' ') return /\s/.test(s.slice(0, i).trim()) ? s.slice(0, i) : s;
  }
  return s;
}
