// The notes model on the client: gym/notes/<topic>.md files (shape of shared/notes.ts) as one tree,
// the edits the page makes to a file's tree, and the left-to-right layout of the graph.
import type { ProblemRef } from '../../ui';

export interface NoteNode { title: string; body: string; children: NoteNode[] }
export interface NoteDoc { body: string; children: NoteNode[] }
export interface NoteFile { topic: string; doc: NoteDoc; version: string }

/** One node of the graph. depth 0 = a topic (the file), `path` = child indexes from the file's root. */
export interface TNode {
  id: string; topic: string; path: number[]; depth: number;
  title: string; body: string; children: TNode[]; parent: TNode | null;
  /** Problems saved in a Questions branch (known ids in inline code), drawn as leaves after the sub-branches. */
  problems: ProblemRef[];
}

export const STARTER = ['Shortcuts', 'Approach', 'Questions', 'Snippets']; // = STARTER_BRANCHES in shared/notes.ts
export const TOPIC = /^[a-z0-9]+(-[a-z0-9]+)*$/; // = NOTE_TOPIC in shared/notes.ts
export const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const PROBLEM_ID = /`(p\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*)`/g;

/** Ids are the title path ("binary-search/Approach/First occurrence"), so fold state survives reorders and reloads.
 *  A repeated sibling title gets "#2", "#3". */
export function buildTree(files: NoteFile[], problems: ProblemRef[]): TNode[] {
  const byId = new Map(problems.map((p) => [p.id, p]));
  const make = (topic: string, src: NoteNode | NoteDoc, title: string, id: string, path: number[], parent: TNode | null): TNode => {
    const n: TNode = { id, topic, path, depth: path.length, title, body: src.body, children: [], parent, problems: [] };
    const seen = new Map<string, number>();
    n.children = src.children.map((c, i) => {
      const k = (seen.get(c.title) ?? 0) + 1;
      seen.set(c.title, k);
      return make(topic, c, c.title, `${id}/${c.title}${k > 1 ? `#${k}` : ''}`, [...path, i], n);
    });
    if (path.length && title.trim().toLowerCase() === 'questions') {
      const ids = [...new Set([...src.body.matchAll(PROBLEM_ID)].map((m) => m[1]))];
      n.problems = ids.flatMap((pid) => (byId.has(pid) ? [byId.get(pid)!] : []));
    }
    return n;
  };
  return files.map((f) => make(f.topic, f.doc, f.topic, f.topic, [], null));
}

export const walk = (nodes: TNode[], out: TNode[] = []): TNode[] => {
  for (const n of nodes) { out.push(n); walk(n.children, out); }
  return out;
};
export const countBranches = (nodes: TNode[]) => walk(nodes).filter((n) => n.depth > 0).length;
export const findNode = (topics: TNode[], id: string | null) => (id ? walk(topics).find((n) => n.id === id) ?? null : null);
export const ancestors = (n: TNode | null) => { const out: TNode[] = []; for (let p = n?.parent; p; p = p.parent) out.unshift(p); return out; };
export const hasProse = (body: string) => /[A-Za-z]/.test(body.replace(/```[\s\S]*?(```|$)/g, ''));
export const hasCode = (body: string) => /^\s*(```|~~~)/m.test(body);

/** A copy of `doc` with `change` applied to the list that holds the node at `path` (a path of [] is the root itself). */
export function editDoc(doc: NoteDoc, path: number[], change: (list: NoteNode[], index: number, root: NoteDoc) => void): NoteDoc {
  const copy: NoteDoc = structuredClone(doc);
  let list = copy.children;
  for (const i of path.slice(0, -1)) list = list[i].children;
  change(list, path[path.length - 1], copy);
  return copy;
}
/** The node (or the doc for []) at `path` in `doc`. */
export function at(doc: NoteDoc, path: number[]): NoteDoc | NoteNode {
  let n: NoteDoc | NoteNode = doc;
  for (const i of path) n = n.children[i];
  return n;
}

// ---- layout: rows and columns of the graph (px). x comes from the measured pill widths (Graph.tsx). ----
export const ROW = 36, NODE_H = 28, TOP = 50, TOPIC_GAP = 10;

export interface Item {
  id: string; depth: number; y: number; kind: 'topic' | 'branch' | 'problem';
  node: TNode | null; problem: ProblemRef | null; parent: Item | null;
  kids: number; isOpen: boolean;
}

/** Leaves take one row each, top to bottom; a parent sits at the middle of its first and last child. */
export function layout(topics: TNode[], isOpen: (id: string) => boolean, show: (n: TNode) => boolean): { items: Item[]; bottom: number } {
  const items: Item[] = [];
  let y = TOP;
  const visit = (n: TNode, parent: Item | null): Item => {
    const kids = n.children.filter(show);
    const item: Item = { id: n.id, depth: n.depth, y: 0, kind: n.depth ? 'branch' : 'topic', node: n, problem: null, parent, kids: kids.length + n.problems.length, isOpen: false };
    item.isOpen = item.kids > 0 && isOpen(n.id);
    items.push(item);
    if (item.isOpen) {
      const ys = kids.map((c) => visit(c, item).y);
      for (const p of n.problems) {
        items.push({ id: `${n.id}/@${p.id}`, depth: n.depth + 1, y, kind: 'problem', node: null, problem: p, parent: item, kids: 0, isOpen: false });
        ys.push(y);
        y += ROW;
      }
      item.y = (ys[0] + ys[ys.length - 1]) / 2;
    } else {
      item.y = y;
      y += ROW;
    }
    return item;
  };
  for (const t of topics) if (show(t)) { visit(t, null); y += TOPIC_GAP; }
  return { items, bottom: y };
}
