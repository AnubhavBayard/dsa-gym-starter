// Notes: his own knowledge base. gym/notes/<topic>.md files (headings are branches) drawn as a tree graph he manages,
// or as an outline (the same tree as a foldable document). The note panel shows and edits the selected branch.
// The coach edits the same files; a change on disk reloads the graph and never touches text being edited.
import type React from 'react';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api';
import { ViewHeader } from '../../shell/ViewHeader';
import { usePane } from '../../shell/layout';
import { BlockError, Button, Chip, confirmDialog, EmptyState, IconButton, Keys, openDialog, ProblemRefs, Skeleton, toast } from '../../ui';
import { Eye, FileText, Layers, List, Maximize, Minus, Network, Plus, Search, X } from '../../ui/icons';
import { Divider, isStringOrNull, useStored } from '../../util';
import { Graph } from './Graph';
import { type Edit, isDirty, NoteEditor, NoteView, type Pick } from './NotePanel';
import { Outline } from './Outline';
import { ancestors, at, buildTree, countBranches, editDoc, findNode, layout, type NoteDoc, type NoteFile, slug, STARTER, type TNode, TOPIC, walk } from './tree';
import './notes.css';

const DEPTHS = [1, 2, 3, 99] as const; // 99 = All
const KEYS: [string, string][] = [['Space', 'fold'], ['Enter', 'open'], ['E', 'edit'], ['Tab', 'add branch'], ['Del', 'delete']];
const EDIT_KEYS: [string, string][] = [['Ctrl+Enter', 'save'], ['Esc', 'cancel'], ['Tab', 'indent'], ['Ctrl+P', 'preview']];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const starter = (): NoteDoc => ({ body: '', children: STARTER.map((title) => ({ title, body: '', children: [] })) });

function KeyHints({ keys }: { keys: [string, string][] }) {
  return <span className="keyhints">{keys.map(([k, l]) => <span key={k}><Keys combo={k} />{l}</span>)}</span>;
}

function NewTopicForm({ existing, close }: { existing: string[]; close(v: string | null): void }) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const s = slug(name);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!s || !TOPIC.test(s)) return setError('Use letters or digits.');
    if (existing.includes(s)) return setError(`notes/${s}.md already exists.`);
    close(s);
  };
  return (
    <form className="new-topic" onSubmit={submit} noValidate>
      <label className="field-stack">
        <span className="field-label">Name</span>
        <input data-autofocus className={`field${error ? ' is-error' : ''}`} value={name} placeholder="sliding-window" spellCheck={false} maxLength={80}
          aria-invalid={!!error} onChange={(e) => { setName(e.target.value); setError(''); }} />
        {error && <span className="field-error" role="alert">{error}</span>}
      </label>
      <div className="hint-line"><FileText aria-hidden="true" /><code>notes/{s || '…'}.md</code>{STARTER.map((b) => <Chip key={b}>{b}</Chip>)}</div>
      <div className="dialog-foot">
        <Button variant="ghost" kbd="Esc" onClick={() => close(null)}>Cancel</Button>
        <Button type="submit" variant="primary" kbd="Enter">Create</Button>
      </div>
    </form>
  );
}

/** A stored edit has the fields this page reads (guard for useStored). */
const isEdit = (v: unknown) => v === null || (typeof v === 'object' && Array.isArray((v as Edit).path)
  && (['topic', 'title', 'body', 'origTitle', 'origBody'] as const).every((k) => typeof (v as Edit)[k] === 'string'));

export function Notes({ dataVersion }: { dataVersion: number }) {
  const { problems, open: openProblem } = useContext(ProblemRefs);
  const [files, setFiles] = useState<NoteFile[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [openIds, setOpenIds] = useStored<string[] | null>('notes.open', null, (v) => v === null || (Array.isArray(v) && v.every((x) => typeof x === 'string'))); // null: every topic open, nothing deeper
  const [sel, setSel] = useStored<string | null>('notes.sel', null, isStringOrNull);
  const [mode, setMode] = useStored<'graph' | 'outline'>('notes.mode', 'graph', (v) => v === 'graph' || v === 'outline');
  const [q, setQ] = useState('');
  // the edit is stored, so typed text survives a page reload (F5 in the app window); it is rebased on the file when it loads
  const [edit, setEdit] = useStored<Edit | null>('notes.edit', null, isEdit);
  const editRef = useRef(edit);
  editRef.current = edit;
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState<number | null>(null); // null: fitted to the pane
  const [panelW, setPanelW] = usePane('notes.panel', 0.42);
  const root = useRef<HTMLDivElement>(null);
  const split = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const focusSel = useRef(false);

  const hasFiles = useRef(false);
  hasFiles.current = !!files;
  const load = useCallback(() => api<{ notes: NoteFile[] }>('GET', 'notes').then(
    (d) => { setFiles(d.notes); setLoadError(''); return d.notes; },
    (e) => {
      setLoadError(e.message);
      if (hasFiles.current) toast({ tone: 'error', message: <>Could not read the notes: {e.message}</> }); // the page keeps the last good copy
      return null;
    },
  ), []);
  // a change on disk (the coach, or this page's own save) reloads the files; the editor keeps its own copy of the text
  useEffect(() => { void load(); }, [dataVersion, load]);

  const patch = useCallback((p: Partial<Edit>) => setEdit((e) => (e ? { ...e, ...p } : e)), [setEdit]);
  useEffect(() => patch({ saving: false }), [patch]); // a stored draft never comes back mid-save

  /** Moves the editor onto the newest copy of its file. If this very branch changed or went away on disk, Save waits for his pick. */
  useEffect(() => {
    if (files) setEdit((e) => {
      const f = files.find((x) => x.topic === e?.topic);
      if (!e || e.saving || (f?.version ?? null) === e.base) return e;
      const next: Edit = { ...e, base: f?.version ?? null, conflict: false, theirs: null };
      if (f && e.id) {
        const nodes = walk(buildTree([f], []));
        const now = nodes.find((n) => n.id === e.id);
        if (!now) {
          const c = nodes.find((n) => n.depth > 0 && n.path.join() === e.path.join());
          next.theirs = { gone: true, id: c?.id ?? null, title: c?.title ?? '', body: c?.body ?? '' };
        } else if (now.title !== e.origTitle || now.body !== e.origBody) next.theirs = { title: now.title, body: now.body };
      }
      return next;
    });
  }, [files, setEdit]);

  // ---- the tree, with a new branch being written drawn in place ----
  const base = useMemo(() => buildTree(files ?? [], problems), [files, problems]);
  const { topics, draftId } = useMemo(() => {
    if (!files || !edit || edit.id !== null) return { topics: base, draftId: null };
    const parent = findNode(base, edit.parentId);
    if (!parent) return { topics: base, draftId: null };
    const path = [...parent.path, edit.index];
    const withDraft = files.map((f) => (f.topic !== parent.topic ? f
      : { ...f, doc: editDoc(f.doc, path, (l, i) => l.splice(i, 0, { title: edit.title.trim() || 'New branch', body: '', children: [] })) }));
    const t = buildTree(withDraft, problems);
    return { topics: t, draftId: walk(t).find((n) => n.topic === parent.topic && n.path.join() === path.join())?.id ?? null };
  }, [base, files, edit, problems]);

  const query = q.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!query) return null;
    const hit = new Set<string>();
    for (const n of walk(topics)) {
      if (`${n.title}\n${n.body}`.toLowerCase().includes(query)) for (let p: TNode | null = n; p; p = p.parent) hit.add(p.id);
    }
    return hit;
  }, [topics, query]);
  const openSet = useMemo(() => new Set(openIds ?? topics.map((t) => t.id)), [openIds, topics]);
  const show = useCallback((n: TNode) => !matches || matches.has(n.id), [matches]);
  const isOpen = useCallback((id: string) => (matches ? matches.has(id) : openSet.has(id)) || id === findNode(topics, draftId)?.parent?.id, [matches, openSet, topics, draftId]);
  const { items, bottom } = useMemo(() => layout(topics, isOpen, show), [topics, isOpen, show]);

  const editing = !!edit;
  // the panel always shows a note: the selection, else the first topic
  const node = edit ? findNode(topics, edit.id ?? draftId) : findNode(topics, sel) ?? topics[0] ?? null;
  const lit = useMemo(() => new Set([...ancestors(node), ...(node ? [node] : [])].map((n) => n.id)), [node]);
  const trail = node ? ancestors(node).map((n) => n.title) : [];
  const fileOf = (topic: string) => files?.find((f) => f.topic === topic) ?? null;

  const setOpen = (change: (s: Set<string>) => void) => setOpenIds((prev) => {
    const s = new Set(prev ?? topics.map((t) => t.id));
    change(s);
    return [...s];
  });
  const toggle = (id: string) => { setZoom(null); setOpen((s) => (s.has(id) ? s.delete(id) : s.add(id))); };
  const select = (id: string | null) => {
    if (editRef.current) return; // the editor owns the panel until Save or Cancel
    setSel(id);
    const n = findNode(topics, id);
    if (n && n.parent && ancestors(n).some((a) => !openSet.has(a.id))) setOpen((s) => ancestors(n).forEach((a) => s.add(a.id)));
  };
  const setDepth = (d: number) => {
    setZoom(null);
    setOpenIds(walk(base).filter((n) => n.depth <= d - 2).map((n) => n.id));
  };
  const foldable = walk(base).filter((n) => n.children.length || n.problems.length);
  const depthOn = DEPTHS.find((d) => foldable.every((n) => openSet.has(n.id) === (n.depth <= d - 2))) ?? null;

  // ---- writes ----
  const put = (topic: string, doc: NoteDoc, version: string | null) => api<{ version: string }>('PUT', `notes/${topic}`, { doc, base: version });
  /** A structural change (move, delete) made on the latest copy; a change on disk in between gives 409 and a reload. */
  const mutate = async (topic: string, change: (doc: NoteDoc) => NoteDoc) => {
    const f = fileOf(topic);
    if (!f) return;
    try {
      await put(topic, change(f.doc), f.version);
    } catch (e: any) {
      toast({ tone: 'error', message: <>Could not save <code>notes/{topic}.md</code>: {e.message}</> });
    }
    await load();
  };

  const startEdit = (n: TNode) => {
    const f = fileOf(n.topic);
    if (!f) return;
    setEdit({ topic: n.topic, id: n.id, parentId: null, index: 0, path: n.path, title: n.title, body: n.body, origTitle: n.title, origBody: n.body, base: f.version, preview: false, conflict: false, saving: false, theirs: null });
  };
  const startNew = (parent: TNode, index: number) => {
    const f = fileOf(parent.topic);
    if (!f || editRef.current || parent.depth >= 6) return;
    setSel(parent.id);
    setEdit({ topic: parent.topic, id: null, parentId: parent.id, index, path: [], title: '', body: '', origTitle: '', origBody: '', base: f.version, preview: false, conflict: false, saving: false, theirs: null });
  };
  const addChild = (n: TNode) => startNew(n, n.children.length);
  const addBelow = (n: TNode) => (n.parent ? startNew(n.parent, n.path[n.path.length - 1] + 1) : addChild(n));

  const save = async () => {
    const e = editRef.current;
    if (!e || e.saving) return;
    if (e.theirs) return toast({ tone: 'error', message: 'Pick a version first.' });
    const title = e.title.replace(/\s+/g, ' ').trim();
    if (!title) return toast({ tone: 'error', message: 'Give the branch a title.' });
    const f = files?.find((x) => x.topic === e.topic) ?? null;
    const doc0: NoteDoc = f?.doc ?? { body: '', children: [] }; // the file was deleted on disk: saving makes it again
    const tree = buildTree([{ topic: e.topic, doc: doc0, version: '' }], problems)[0];
    let doc: NoteDoc;
    let path: number[];
    const target = e.id === null ? null : findNode([tree], e.id);
    if (target && target.depth === 0) { doc = { ...doc0, body: e.body }; path = []; }
    else if (target) { doc = editDoc(doc0, target.path, (l, i) => { l[i] = { ...l[i], title, body: e.body }; }); path = target.path; }
    else {
      // a new branch, or one that was renamed or removed on disk since: it goes back in at its place, or at the end
      const parent = findNode([tree], e.parentId ?? findNode(base, e.id)?.parent?.id ?? e.topic) ?? tree;
      const list = at(doc0, parent.path).children;
      path = [...parent.path, Math.min(e.id === null ? e.index : list.length, list.length)];
      doc = editDoc(doc0, path, (l, i) => l.splice(i, 0, { title, body: e.body, children: [] }));
    }
    patch({ saving: true });
    try {
      await put(e.topic, doc, e.base);
    } catch (err: any) {
      const conflict = /changed on disk/i.test(err.message);
      patch({ saving: false, conflict });
      if (!conflict) toast({ tone: 'error', message: <>Could not save: {err.message}</> }); // a conflict is shown in the editor, with Reload file
      return;
    }
    const saved = walk(buildTree([{ topic: e.topic, doc, version: '' }], problems)).find((n) => n.path.join() === path.join());
    if (saved && e.id && saved.id !== e.id) setOpenIds((prev) => prev && prev.map((id) => (id === e.id || id.startsWith(`${e.id}/`) ? saved.id + id.slice(e.id!.length) : id)));
    if (saved) setOpen((s) => ancestors(saved).forEach((a) => s.add(a.id))); // the saved branch stays in sight
    setSel(saved?.id ?? e.topic);
    setEdit(null);
    await load();
  };
  const cancel = async () => {
    const e = editRef.current;
    if (!e) return;
    if (isDirty(e) && !await confirmDialog({ title: 'Discard your changes?', body: <>The text you typed is not saved to <code>notes/{e.topic}.md</code>.</>, confirmLabel: 'Discard', danger: true })) return;
    setEdit(null);
  };
  /** After a 409: read the file again (the effect above rebases the editor on it) and keep the typed text. */
  const reload = async () => {
    if (await load()) patch({ conflict: false });
  };
  /** His answer to a change on disk of the branch he is editing. */
  const resolve = (pick: Pick) => setEdit((e) => {
    const t = e?.theirs;
    if (!e || !t) return e;
    if (pick === 'mine') return { ...e, origTitle: t.title, origBody: t.body, theirs: null };
    if (pick === 'theirs') return { ...e, title: t.title, body: t.body, origTitle: t.title, origBody: t.body, theirs: null };
    if (pick === 'replace' && t.id) return { ...e, id: t.id, origTitle: t.title, origBody: t.body, theirs: null };
    // a new branch at its old place, under the same parent when that is still there
    const up = e.path.slice(0, -1).join();
    const parent = walk(base).find((n) => n.topic === e.topic && n.path.join() === up);
    return { ...e, id: null, parentId: parent?.id ?? e.topic, index: e.path[e.path.length - 1] ?? 0, origTitle: '', origBody: '', theirs: null };
  });

  const remove = async (n: TNode) => {
    const count = walk([n]).length - 1;
    const what = count ? ` and ${count} branch${count === 1 ? '' : 'es'} under it` : '';
    if (n.depth === 0) {
      if (!await confirmDialog({ title: `Delete topic "${n.title}"?`, body: <>Deletes <code>notes/{n.topic}.md</code>{what}.</>, confirmLabel: 'Delete topic', danger: true })) return;
      try { await api('DELETE', `notes/${n.topic}`); } catch (e: any) { toast({ tone: 'error', message: e.message }); }
      setSel(null);
      await load();
      return;
    }
    if (!await confirmDialog({ title: `Delete "${n.title}"?`, body: <>Removes the branch{what} from <code>notes/{n.topic}.md</code>.</>, confirmLabel: 'Delete', danger: true })) return;
    setSel(n.parent!.id);
    await mutate(n.topic, (doc) => editDoc(doc, n.path, (l, i) => l.splice(i, 1)));
  };
  const move = (n: TNode, d: -1 | 1) => mutate(n.topic, (doc) => editDoc(doc, n.path, (l, i) => {
    if (i + d >= 0 && i + d < l.length) l.splice(i + d, 0, l.splice(i, 1)[0]);
  }));

  const newTopic = async () => {
    if (editRef.current) return;
    const name = await openDialog<string>({ title: 'New topic', icon: Plus, render: (close) => <NewTopicForm existing={(files ?? []).map((f) => f.topic)} close={close} /> });
    if (!name) return;
    try {
      await put(name, starter(), null);
    } catch (e: any) {
      return toast({ tone: 'error', message: <>Could not create <code>notes/{name}.md</code>: {e.message}</> });
    }
    await load();
    setOpen((s) => s.add(name));
    setSel(name);
    setZoom(null);
  };
  const ask = (n: TNode) => api('POST', 'coach/teach', { text: `my note "${n.title}" in notes/${n.topic}.md` }).then(
    () => toast({ tone: 'ok', message: <>Sent <b>{n.title}</b> to the coach</> }),
    (e) => toast({ tone: 'error', message: `The coach did not get it: ${e.message}` }),
  );

  // ---- keys (only while this view is on screen and nothing is being typed) ----
  const latest = useRef({ items, node, topics, q });
  latest.current = { items, node, topics, q };
  const actions = useRef({ toggle, select, startEdit, remove, addChild, move, newTopic, setDepth, setMode, setZoom, save, cancel, patch });
  actions.current = { toggle, select, startEdit, remove, addChild, move, newTopic, setDepth, setMode, setZoom, save, cancel, patch };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = root.current;
      const t = e.target as HTMLElement;
      if (!el?.checkVisibility() || document.querySelector('dialog[open]')) return;
      // the dock and the rail keep their keys; this view's own controls (search, Graph | Outline, New topic) sit in the top bar
      if ((t !== document.body && !el.contains(t) && !t.closest('.topbar')) || t.closest('.popover')) return;
      const a = actions.current;
      const ed = editRef.current;
      const { items: its, topics: tps } = latest.current;
      const onNode = t.dataset.select !== undefined;
      // keys act on the node with the focus ring (it becomes the selection), else on the selection
      const target = onNode ? findNode(tps, t.dataset.select!) : null;
      const n = target ?? latest.current.node;
      if (target && !ed && target.id !== latest.current.node?.id) a.select(target.id);
      const mod = e.ctrlKey || e.metaKey;
      let done = true;
      if (e.key === 'Escape' && t === search.current) { setQ(''); t.blur(); }
      // the editor's keys work wherever focus is on the page (inside the editor, its own handler takes them first)
      else if (ed && mod && e.key === 'Enter') void a.save();
      else if (ed && mod && (e.key === 'p' || e.key === 'P')) a.patch({ preview: !ed.preview });
      else if (ed && e.key === 'Escape') void a.cancel();
      else if (mod) done = false;
      else if (t.closest('input, textarea, select, [contenteditable="true"]')) done = false;
      else if (e.key === '/') search.current?.focus();
      else if (ed) done = false;
      else if (e.key === 'Escape' && latest.current.q) setQ('');
      else if (e.key === 'n' || e.key === 'N') void a.newTopic();
      else if (e.key === 'f' || e.key === 'F') a.setZoom(null);
      else if (e.key === 'g' || e.key === 'o') a.setMode(e.key === 'g' ? 'graph' : 'outline');
      else if (['1', '2', '3', '4'].includes(e.key)) a.setDepth(DEPTHS[Number(e.key) - 1]);
      else if (!n) done = false;
      else if (e.key === ' ' && (onNode || t === document.body)) a.toggle(n.id);
      else if (e.key === 'Enter' && !onNode && t === document.body) { if (!openSet.has(n.id)) a.toggle(n.id); }
      else if (e.key === 'e' || e.key === 'E') a.startEdit(n);
      else if (e.key === 'Delete') void a.remove(n);
      else if (e.key === 'Tab' && !e.shiftKey && onNode) a.addChild(n);
      else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && n.depth > 0) void a.move(n, e.key === 'ArrowUp' ? -1 : 1);
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && (onNode || t === document.body)) {
        const nodes = its.filter((i) => i.node);
        const i = nodes.findIndex((x) => x.id === n.id) + (e.key === 'ArrowUp' ? -1 : 1);
        if (nodes[i]) { focusSel.current = true; a.select(nodes[i].id); }
      } else done = false;
      if (done) { e.preventDefault(); e.stopPropagation(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [openSet]);
  useEffect(() => {
    if (!focusSel.current) return;
    focusSel.current = false;
    root.current?.querySelector<HTMLElement>(`[data-select="${CSS.escape(sel ?? '')}"]`)?.focus();
  }, [sel]);

  // ---- render ----
  const z = zoom ?? fit;
  const header = (
    <ViewHeader view="notes">
      {!!files?.length && <div className="seg" role="group" aria-label="Notes view">
        <button type="button" className={mode === 'graph' ? 'is-on' : ''} aria-pressed={mode === 'graph'} data-tip="Graph" data-kbd="G" onClick={() => setMode('graph')}><Network aria-hidden="true" />Graph</button>
        <button type="button" className={mode === 'outline' ? 'is-on' : ''} aria-pressed={mode === 'outline'} data-tip="Outline" data-kbd="O" onClick={() => setMode('outline')}><List aria-hidden="true" />Outline</button>
      </div>}
      <label className="search">
        <Search aria-hidden="true" />
        <input ref={search} value={q} placeholder="Search notes" aria-label="Search notes" onChange={(e) => setQ(e.target.value)} />
        {q ? <IconButton size="sm" icon={X} label="Clear the search" kbd="Esc" className="search-clear" onClick={() => { setQ(''); search.current?.focus(); }} /> : <kbd className="kbd">/</kbd>}
      </label>
      <Button icon={Plus} tip="New topic" tipKbd="N" onClick={() => void newTopic()} disabled={editing}><span className="btn-label">New topic</span></Button>
    </ViewHeader>
  );

  if (!files) {
    return (
      <div className="view-notes" ref={root}>
        {header}
        <section className="graph panel" aria-label="Notes graph">
          {loadError ? <BlockError title="Could not read the notes" detail={loadError} onRetry={() => void load()} /> : <div className="notes-loading"><Skeleton /></div>}
        </section>
        <footer className="notes-foot" />
      </div>
    );
  }

  if (!files.length) {
    const ghostTopic = (problems[0] as { topic?: string } | undefined)?.topic || 'binary-search'; // his first topic is most likely his first problem's
    const ghost = buildTree([{ topic: ghostTopic, doc: starter(), version: '' }], []);
    const g = layout(ghost, () => true, () => true);
    return (
      <div className="view-notes" ref={root}>
        {header}
        <section className="graph panel" aria-label="Notes graph">
          <div className="notes-empty">
            <div className="ghost" aria-label="Example, not saved"><Chip icon={Eye}>Example, not saved</Chip><Graph ghost items={g.items} bottom={g.bottom} /></div>
            <EmptyState title="Your notes, as a graph" actions={<Button variant="primary" icon={Plus} kbd="N" onClick={() => void newTopic()}>New topic</Button>}>
              One file per topic. Headings become branches.
            </EmptyState>
          </div>
        </section>
        <footer className="notes-foot">
          <span className="notes-count num">0 topics · 0 branches</span>
          <span className="space" />
          <KeyHints keys={[['N', 'new topic'], ['/', 'search']]} />
        </footer>
      </div>
    );
  }

  const panel = edit ? (
    <NoteEditor edit={edit} trail={trail} isTopic={node?.depth === 0}
      onChange={patch} onSave={() => void save()} onCancel={() => void cancel()} onReload={() => void reload()} onResolve={resolve} />
  ) : node ? (
    <NoteView node={node} trail={trail} onEdit={() => startEdit(node)} onAddChild={() => addChild(node)} onAddBelow={() => addBelow(node)}
      onMove={(d) => void move(node, d)} onDelete={() => void remove(node)} onSelect={select} onWrite={startEdit} onAsk={() => void ask(node)} />
  ) : null;
  const found = matches ? walk(topics).filter((n) => `${n.title}\n${n.body}`.toLowerCase().includes(query)).length : 0;

  return (
    <div className="view-notes" ref={root}>
      {header}
      <div className={`notes-split${panel ? '' : ' is-solo'}${editing ? ' is-editing' : ''}`} ref={split} style={{ '--note-w': `${Math.round(panelW * 100)}%` } as React.CSSProperties}>
        {matches && !found ? (
          <section className="graph panel" aria-label="Notes graph">
            <EmptyState icon={Search} title="No match" actions={<Button icon={X} kbd="Esc" onClick={() => setQ('')}>Clear the search</Button>} />
          </section>
        ) : mode === 'graph' ? (
          <Graph items={items} bottom={bottom} selected={node?.id ?? null} lit={lit} editing={editing} dirty={!!edit && isDirty(edit)} zoom={z}
            onFit={setFit} onZoom={(f) => setZoom((v) => Math.max(0.4, Math.min(2, (v ?? fit) * f)))}
            onSelect={select} onToggle={toggle} onOpenProblem={openProblem} onNewTopic={() => void newTopic()} />
        ) : (
          <Outline topics={topics} isOpen={isOpen} show={show} selected={node?.id ?? null} onToggle={toggle} onSelect={select} />
        )}
        {panel && <Divider label="Resize the note panel" onDrag={(d) => setPanelW((w) => Math.max(0.25, Math.min(0.7, w - d / (split.current?.clientWidth || 1000))))} />}
        {panel}
      </div>
      <footer className="notes-foot">
        <span className="notes-count num">{plural(topics.length, 'topic')} · {plural(countBranches(base), 'branch', 'branches')}{matches && <> · <b>{found}</b> found</>}</span>
        {mode === 'graph' && (
          <span className="zoom">
            <IconButton size="sm" icon={Minus} label="Zoom out" onClick={() => setZoom(Math.max(0.4, z / 1.15))} />
            <span className="num zoom-pct" aria-label="Zoom">{Math.round(z * 100)}%</span>
            <IconButton size="sm" icon={Plus} label="Zoom in" onClick={() => setZoom(Math.min(2, z * 1.15))} />
            <IconButton size="sm" icon={Maximize} label="Fit to view" kbd="F" onClick={() => setZoom(null)} />
          </span>
        )}
        <span className="depth" data-tip="How deep the tree opens" data-kbd="1-4">
          <Layers aria-hidden="true" />Depth
          <span className="seg seg-sm" role="group" aria-label="Depth">
            {DEPTHS.map((d) => <button key={d} type="button" className={depthOn === d ? 'is-on' : ''} aria-pressed={depthOn === d} onClick={() => setDepth(d)}>{d === 99 ? 'All' : d}</button>)}
          </span>
        </span>
        <span className="space" />
        <KeyHints keys={editing ? EDIT_KEYS : KEYS} />
      </footer>
    </div>
  );
}
