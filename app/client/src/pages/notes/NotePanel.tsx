// The note panel beside the graph: the open node rendered (breadcrumb, title, actions, markdown, file path, Ask the coach),
// or its editor (title, toolbar, Write | Preview, markdown source with line numbers, Unsaved, Cancel / Save).
import type React from 'react';
import { useContext, useRef, useState } from 'react';
import { BlockError, Button, IconButton, Markdown, Menu, Popover, ProblemRefs } from '../../ui';
import {
  Bold, BookmarkPlus, BotMessageSquare, ChevronRight, Code, Eye, FileText, GitBranchPlus, Link, List, Move, Pencil, RefreshCw, SquareCode, TextAlignStart, Trash2,
} from '../../ui/icons';
import { savedGlyph } from './Graph';
import { hasCode, hasProse, type TNode } from './tree';

export interface Edit {
  topic: string;
  /** the node being edited; null for a new branch */
  id: string | null;
  /** a new branch goes into this parent at `index` */
  parentId: string | null; index: number;
  /** where the node sat in its file when the edit started: finds its place again if it is renamed on disk */
  path: number[];
  title: string; body: string; origTitle: string; origBody: string;
  /** the file version the text was started from: saving sends it, so a change on disk gives 409 instead of being overwritten */
  base: string | null;
  preview: boolean; conflict: boolean; saving: boolean;
  /** the file on disk changed this very branch while he wrote (or `gone`: renamed or removed, `id` = the node now at its place).
   *  Save waits until he picks a version. */
  theirs: { title: string; body: string; gone?: boolean; id?: string | null } | null;
}
export type Pick = 'mine' | 'theirs' | 'new' | 'replace';
const short = (s: string) => (s.length > 28 ? `${s.slice(0, 27)}…` : s);
export const isDirty = (e: Edit) => e.title !== e.origTitle || e.body !== e.origBody;

function Crumbs({ trail }: { trail: string[] }) {
  return (
    <nav className="crumbs" aria-label="Path">
      <FileText aria-hidden="true" />
      {(trail.length ? trail : ['notes/']).map((t, i) => <span key={i} className="crumb">{i > 0 && <ChevronRight aria-hidden="true" />}{t}</span>)}
    </nav>
  );
}

export function NoteView({ node, trail, onEdit, onAddChild, onAddBelow, onMove, onDelete, onSelect, onWrite, onAsk }: {
  node: TNode; trail: string[]; onEdit(): void; onAddChild(): void; onAddBelow(): void; onMove(d: -1 | 1): void; onDelete(): void;
  onSelect(id: string): void; onWrite(n: TNode): void; onAsk(): void;
}) {
  const siblings = node.parent ? node.parent.children.length : 0;
  const i = node.path[node.path.length - 1] ?? 0;
  const body = node.body.trim();
  return (
    <section className="note panel" aria-label="Note">
      <header className="note-head">
        <Crumbs trail={trail} />
        <div className="note-title-row">
          <h2 className="note-title" data-tip={node.title.length > 60 ? node.title : undefined}>{node.title}</h2>
          <Button size="sm" icon={Pencil} kbd="E" onClick={onEdit}>Edit</Button>
          {node.depth === 0
            ? <IconButton icon={GitBranchPlus} label="Add a branch" kbd="Tab" onClick={onAddChild} />
            : <Menu iconOnly icon={GitBranchPlus} label="Add a branch" align="end" items={[
                { label: 'Child of this', icon: GitBranchPlus, note: 'Tab', disabled: node.depth >= 6, onSelect: onAddChild },
                { label: 'Below this', icon: List, onSelect: onAddBelow },
              ]} />}
          {node.depth > 0 && <Menu iconOnly icon={Move} label="Move" align="end" items={[
            { label: 'Move up', note: 'Alt ↑', disabled: i === 0, onSelect: () => onMove(-1) },
            { label: 'Move down', note: 'Alt ↓', disabled: i >= siblings - 1, onSelect: () => onMove(1) },
          ]} />}
          <IconButton icon={Trash2} label={node.depth ? 'Delete' : 'Delete topic'} kbd="Del" onClick={onDelete} />
        </div>
      </header>
      <div className="note-body">
        {body ? <Markdown text={body} /> : (node.depth > 0 || !node.children.length) && (
          <button type="button" className="note-blank" onClick={onEdit}><Pencil aria-hidden="true" />Empty · write here<kbd className="kbd">E</kbd></button>
        )}
        {node.children.length > 0 && (
          // one row per branch: its facts as marks, or a place to start writing when it is empty
          <div className="note-kids" aria-label="Branches">
            {node.children.map((c) => {
              const b = c.body.trim();
              const solved = c.problems.filter((p) => p.status === 'solved').length;
              return (
                <div key={c.id} className="note-kid">
                  <button type="button" className="note-kid-title" onClick={() => onSelect(c.id)}><ChevronRight aria-hidden="true" />{c.title}</button>
                  {hasProse(b) && !c.problems.length && <TextAlignStart className="node-mark" aria-label="has prose" />}
                  {hasCode(b) && <Code className="node-mark" aria-label="has code" />}
                  {c.problems.length > 0 && <span className="node-fig num" aria-label={`${solved} of ${c.problems.length} saved problems solved`}><i className={`glyph glyph-${savedGlyph(solved, c.problems.length)}`} aria-hidden="true" />{solved}/{c.problems.length}</span>}
                  {c.children.length > 0 && <span className="ol-count num" aria-label={`${c.children.length} branches`}>{c.children.length}</span>}
                  <span className="space" />
                  {!b && !c.children.length && <button type="button" className="note-blank note-write" onClick={() => onWrite(c)}><Pencil aria-hidden="true" />Write</button>}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <footer className="note-foot">
        <code className="path" data-tip={`gym/notes/${node.topic}.md`}>notes/{node.topic}.md</code>
        <span className="space" />
        <Button size="sm" variant="ghost" icon={BotMessageSquare} tip="Send this note to the coach to teach from" onClick={onAsk}>Ask the coach</Button>
      </footer>
    </section>
  );
}

const TOOLS = [
  { icon: Bold, label: 'Bold', kbd: 'Ctrl+B', wrap: ['**', '**'] },
  { icon: Code, label: 'Inline code', wrap: ['`', '`'] },
  { icon: SquareCode, label: 'Code block', wrap: ['\n```cpp\n', '\n```\n'] },
  { icon: List, label: 'List item', wrap: ['- ', ''] },
  { icon: Link, label: 'Link', wrap: ['[', '](https://)'] },
] as const;

/** Types into the textarea through the browser's own edit command, so Ctrl+Z still undoes it. */
function insert(t: HTMLTextAreaElement, before: string, after = '') {
  const sel = t.value.slice(t.selectionStart, t.selectionEnd);
  t.focus();
  if (!document.execCommand('insertText', false, before + sel + after)) t.setRangeText(before + sel + after, t.selectionStart, t.selectionEnd, 'end');
  if (!sel && after) t.selectionStart = t.selectionEnd = t.selectionEnd - after.length; // caret between the marks
}

export function NoteEditor({ edit, trail, isTopic, onChange, onSave, onCancel, onReload, onResolve }: {
  edit: Edit; trail: string[]; isTopic: boolean; onChange(patch: Partial<Edit>): void; onSave(): void; onCancel(): void; onReload(): void;
  onResolve(pick: Pick): void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const { problems } = useContext(ProblemRefs);
  const [find, setFind] = useState('');
  const lines = edit.body.split('\n').length;
  const dirty = isDirty(edit);
  const matches = problems.filter((p) => `${p.title} ${p.id}`.toLowerCase().includes(find.trim().toLowerCase())).slice(0, 8);

  const keys = (e: React.KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === 'Enter') { e.preventDefault(); onSave(); }
    else if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); onCancel(); }
    else if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); onChange({ preview: !edit.preview }); }
    else if (mod && e.key.toLowerCase() === 'b' && area.current && e.target === area.current) { e.preventDefault(); insert(area.current, '**', '**'); }
    else return;
    e.stopPropagation();
  };

  return (
    <section className="note note-edit panel" aria-label="Note editor" onKeyDown={keys}>
      <header className="note-head">
        <div className="note-crumb-row">
          <Crumbs trail={trail} />
          <div className="seg seg-sm" data-tip="Write or preview" data-kbd="Ctrl+P">
            <button type="button" className={edit.preview ? '' : 'is-on'} aria-pressed={!edit.preview} onClick={() => onChange({ preview: false })}><Pencil aria-hidden="true" />Write</button>
            <button type="button" className={edit.preview ? 'is-on' : ''} aria-pressed={edit.preview} onClick={() => onChange({ preview: true })}><Eye aria-hidden="true" />Preview</button>
          </div>
        </div>
        <input className="field note-title-field" value={edit.title} aria-label={isTopic ? 'Topic (the file name)' : 'Branch title'} placeholder="Branch title" maxLength={200}
          readOnly={isTopic} data-tip={isTopic ? 'The topic is the file name' : undefined} autoFocus={!isTopic && !edit.title}
          onChange={(e) => onChange({ title: e.target.value })} />
      </header>
      {edit.conflict && !edit.theirs && (
        <BlockError title="Changed on disk, not saved" detail="Your text stays here."
          action={<Button size="sm" icon={RefreshCw} onClick={onReload}>Reload file</Button>} />
      )}
      {edit.theirs && (edit.theirs.gone ? (
        <BlockError title="Renamed or removed on disk" detail={edit.theirs.id ? <>In its place now: <b>{edit.theirs.title}</b></> : 'Your text stays here.'}
          action={<span className="pick">
            {edit.theirs.id && <Button size="sm" onClick={() => onResolve('replace')}>Replace "{short(edit.theirs.title)}"</Button>}
            <Button size="sm" onClick={() => onResolve('new')}>Save as new branch</Button>
          </span>} />
      ) : (
        <BlockError title="Changed on disk too" detail={<code className="theirs">{edit.theirs.body || '(empty)'}</code>}
          action={<span className="pick">
            <Button size="sm" onClick={() => onResolve('mine')} tip="Your text replaces the copy on disk">Keep mine</Button>
            <Button size="sm" onClick={() => onResolve('theirs')} tip="The copy on disk replaces your text">Take theirs</Button>
          </span>} />
      ))}
      <div className="md-tools">
        {TOOLS.map((t) => (
          <IconButton key={t.label} icon={t.icon} label={t.label} kbd={'kbd' in t ? t.kbd : undefined} disabled={edit.preview}
            onClick={() => area.current && insert(area.current, t.wrap[0], t.wrap[1])} />
        ))}
        <span className="md-tools-sep" />
        <Popover label="Link a problem" icon={BookmarkPlus} size="sm" tip="Insert a problem chip" panelLabel="Link a problem">
          {(close) => (
            <div className="link-problem">
              <input className="field" data-autofocus autoFocus placeholder="Find a problem" aria-label="Find a problem" value={find} onChange={(e) => setFind(e.target.value)} />
              <div className="menu">
                {matches.map((p) => (
                  <button key={p.id} type="button" className="menu-item" onClick={() => { close(); setFind(''); requestAnimationFrame(() => area.current && insert(area.current, `\`${p.id}\``)); }}>
                    <i className={`glyph glyph-${p.status}`} aria-hidden="true" /><span>{p.title}</span><span className="menu-note num">L{p.level}</span>
                  </button>
                ))}
                {!matches.length && <span className="chip chip-empty">No match</span>}
              </div>
            </div>
          )}
        </Popover>
        <span className="space" />
        {dirty && <span className="dirty"><i className="dot dot-dirty" aria-hidden="true" />Unsaved</span>}
      </div>
      {edit.preview ? (
        <div className="note-body note-preview">{edit.body.trim() ? <Markdown text={edit.body} /> : <span className="chip chip-empty">Nothing yet</span>}</div>
      ) : (
        <div className="md-source">
          <div className="md-gutter num" ref={gutter} aria-hidden="true">{Array.from({ length: lines }, (_, i) => <span key={i}>{i + 1}</span>)}</div>
          {/* shortcut: one unwrapped textarea, so long prose lines scroll sideways like code; a wrap-prose / no-wrap-code source needs a real editor (Monaco) here */}
          <textarea ref={area} className="md-area" value={edit.body} wrap="off" spellCheck={false} aria-label="Markdown" autoFocus={!!edit.title || isTopic}
            placeholder={'Write in markdown.\n```cpp\ncode here\n```'}
            onScroll={(e) => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }}
            onChange={(e) => onChange({ body: e.target.value })}
            onKeyDown={(e) => {
              if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return;
              e.preventDefault(); // Tab indents, so code can be typed here; Shift+Tab takes one level off the line
              const t = e.currentTarget;
              if (!e.shiftKey) return insert(t, '    ');
              const start = t.value.lastIndexOf('\n', t.selectionStart - 1) + 1;
              const n = /^ {1,4}|^\t/.exec(t.value.slice(start))?.[0].length ?? 0;
              if (!n) return;
              const caret = t.selectionStart;
              t.setSelectionRange(start, start + n);
              insert(t, '');
              t.setSelectionRange(Math.max(start, caret - n), Math.max(start, caret - n));
            }} />
        </div>
      )}
      <footer className="note-foot">
        <code className="path" data-tip={`gym/notes/${edit.topic}.md`}>notes/{edit.topic}.md</code>
        <span className="space" />
        <Button size="sm" variant="ghost" kbd="Esc" onClick={onCancel}>Cancel</Button>
        <Button size="sm" variant="primary" kbd="Ctrl+Enter" busy={edit.saving} disabled={!!edit.theirs} onClick={onSave}>Save</Button>
      </footer>
    </section>
  );
}
