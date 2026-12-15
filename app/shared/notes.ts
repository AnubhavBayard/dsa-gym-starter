// His notes: one markdown file per topic in gym/notes/. Headings are the branches of the tree,
// the text under a heading is that branch's note. Plain markdown, so the coach can read and edit it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { P, writeFileAtomic } from './store';

export interface NoteNode {
  title: string;
  body: string;
  children: NoteNode[];
}
/** `body` of the document is the text above the first heading. */
export interface NoteDoc {
  body: string;
  children: NoteNode[];
}

export const NOTE_TOPIC = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FENCE = /^\s*(```|~~~)/;
const HEADING = /^(#{1,6})\s+(.*?)\s*$/;
const trimBlank = (lines: string[]) => lines.join('\n').replace(/^\s*\n/, '').trimEnd();

export function parseNotes(markdown: string): NoteDoc {
  const doc: NoteDoc = { body: '', children: [] };
  type Frame = { level: number; node: NoteDoc | NoteNode; lines: string[] };
  const frames: Frame[] = [{ level: 0, node: doc, lines: [] }];
  const stack = [frames[0]];
  let fenced = false;
  for (const line of markdown.split('\n')) {
    if (FENCE.test(line)) fenced = !fenced;
    const h = fenced ? null : HEADING.exec(line); // `#include` and `# comment` inside a code block are not headings
    if (!h) {
      stack[stack.length - 1].lines.push(line);
      continue;
    }
    while (stack[stack.length - 1].level >= h[1].length) stack.pop();
    const node: NoteNode = { title: h[2], body: '', children: [] };
    stack[stack.length - 1].node.children.push(node);
    const frame = { level: h[1].length, node, lines: [] };
    frames.push(frame);
    stack.push(frame);
  }
  for (const f of frames) f.node.body = trimBlank(f.lines);
  return doc;
}

export function serializeNotes(doc: NoteDoc): string {
  const out: string[] = [];
  if (doc.body.trim()) out.push(doc.body.trimEnd(), '');
  const walk = (nodes: NoteNode[], depth: number) => {
    for (const n of nodes) {
      out.push(`${'#'.repeat(depth)} ${n.title.replace(/\s+/g, ' ').trim() || 'Untitled'}`, '');
      if (n.body.trim()) out.push(n.body.trimEnd(), '');
      walk(n.children, depth + 1);
    }
  };
  walk(doc.children, 1);
  return out.join('\n');
}

/** Rejects anything that is not a note tree. Markdown has six heading levels, so the tree has six. */
export function checkDoc(value: any): NoteDoc {
  const node = (v: any, depth: number): NoteNode => {
    if (!v || typeof v.title !== 'string' || typeof v.body !== 'string' || !Array.isArray(v.children)) throw new Error('bad note');
    if (depth > 6) throw new Error('notes can be at most 6 levels deep');
    if (v.title.length > 200) throw new Error('a heading can be at most 200 characters');
    return { title: v.title, body: v.body, children: v.children.map((c: any) => node(c, depth + 1)) };
  };
  if (!value || typeof value.body !== 'string' || !Array.isArray(value.children)) throw new Error('bad note document');
  return { body: value.body, children: value.children.map((c: any) => node(c, 1)) };
}

export function notePath(topic: string): string {
  // the cap keeps a long name from reaching the file system's own limit, whose error would show the gym's path
  if (!NOTE_TOPIC.test(topic) || topic.length > 60) throw new Error(`bad topic name: ${topic.slice(0, 80)} (use lower-case letters, digits and dashes, at most 60 characters)`);
  return path.join(P.notes(), `${topic}.md`);
}

const version = (file: string): string | null => {
  try {
    const st = fs.statSync(file);
    return `${st.mtimeMs}:${st.size}`;
  } catch {
    return null;
  }
};

export function listNoteTopics(): string[] {
  try {
    return fs.readdirSync(P.notes()).filter((f) => f.endsWith('.md') && NOTE_TOPIC.test(f.slice(0, -3))).map((f) => f.slice(0, -3)).sort();
  } catch {
    return [];
  }
}

export function readNotes(topic: string): { doc: NoteDoc; version: string } | null {
  const file = notePath(topic);
  const v = version(file);
  return v === null ? null : { doc: parseNotes(fs.readFileSync(file, 'utf8')), version: v };
}

export class NoteConflict extends Error {}

/** `base` is the version the browser last read (null: it believes the file does not exist). */
export function writeNotes(topic: string, doc: NoteDoc, base: string | null): string {
  const file = notePath(topic);
  if (version(file) !== base) throw new NoteConflict('These notes changed on disk since you opened them (the coach, or another tab).');
  writeFileAtomic(file, serializeNotes(doc));
  return version(file)!;
}

export function readAllNotes(): { topic: string; doc: NoteDoc; version: string }[] {
  return listNoteTopics().flatMap((topic) => {
    const n = readNotes(topic);
    return n ? [{ topic, ...n }] : [];
  });
}

/** The branches a new topic starts with. */
export const STARTER_BRANCHES = ['Shortcuts', 'Approach', 'Questions', 'Snippets'];
export const starterDoc = (): NoteDoc => ({ body: '', children: STARTER_BRANCHES.map((title) => ({ title, body: '', children: [] })) });

/**
 * Saves a problem under the topic's Questions branch as `- Title (`id`)`. The id in inline code is how
 * notes point at a problem. Creates the topic or the branch when missing; saving twice adds nothing.
 */
export function addQuestion(topic: string, problemId: string, title: string): { added: boolean; version: string } {
  const current = readNotes(topic);
  const doc = current?.doc ?? starterDoc();
  if (serializeNotes(doc).includes('`' + problemId + '`')) return { added: false, version: current!.version };
  let branch = doc.children.find((c) => c.title.trim().toLowerCase() === 'questions');
  if (!branch) doc.children.push((branch = { title: 'Questions', body: '', children: [] }));
  branch.body = [branch.body.trimEnd(), `- ${title.replace(/\s+/g, ' ').trim()} (\`${problemId}\`)`].filter(Boolean).join('\n');
  return { added: true, version: writeNotes(topic, doc, current?.version ?? null) };
}

export function deleteNotes(topic: string): void {
  fs.rmSync(notePath(topic), { force: true });
}

// ---- images in notes: files in notes/img/, named by their content, linked from a note as ![alt|width|left](img/<name>) ----
const NOTE_IMAGE = /^[a-f0-9]{16}\.(png|jpg|gif|webp)$/;
export const NOTE_IMAGE_MAX = 8 * 1024 * 1024;
/** The file of an image of the notes, or null for a name that is not one (the name comes from a URL). */
export const noteImageFile = (name: string) => (NOTE_IMAGE.test(name) ? path.join(P.notes(), 'img', name) : null);
/** What kind of image these bytes are, read from the bytes themselves. */
export function imageExt(buf: Buffer): 'png' | 'jpg' | 'gif' | 'webp' | null {
  const head = buf.subarray(0, 12).toString('latin1');
  return head.startsWith('\x89PNG\r\n\x1a\n') ? 'png' : head.startsWith('\xff\xd8\xff') ? 'jpg' : /^GIF8[79]a/.test(head) ? 'gif'
    : head.startsWith('RIFF') && head.slice(8) === 'WEBP' ? 'webp' : null;
}
/** Stores an image and gives its name. The kind is read from the bytes, never from what the sender says it is. */
export function saveNoteImage(buf: Buffer): string {
  const ext = imageExt(buf);
  if (!ext) throw new Error('Only PNG, JPEG, GIF and WebP images can go in a note.');
  if (buf.length > NOTE_IMAGE_MAX) throw new Error('The image is over 8 MB.');
  const name = `${crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16)}.${ext}`;
  const file = noteImageFile(name)!;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) writeFileAtomic(file, buf);
  return name;
}
