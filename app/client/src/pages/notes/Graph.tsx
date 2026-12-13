// The notes graph: `notes/` as the root, topics (files), their branches (headings) and saved problems, left to right
// or top down (`dir`). Top down, the topics stand in a row under `notes/` and each one's branches hang under it in a
// column, a level deeper one step to the right: a row of branches per level was a strip wider than the pane with 14.
// HTML pills over SVG links; the layout is ours (tree.ts rows, columns from the measured pill widths). No graph library.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronRight, Code, FileText, FolderOpen, Minus, Plus, TextAlignStart } from '../../ui/icons';
import { type Item, NODE_H, ROW, TOP, hasCode, hasProse } from './tree';

const COL0 = 28, COL_GAP = 26, SPINE_X = 16;
const EDGE = 12; // the room kept between the tree and the pane's edge (fitZoom leaves the same)
const HANG = 26, TRUNK = 12, TOPIC_GAP_X = 44; // top down: a level's step to the right, where a node's line leaves it, the gap between topics (a hover + fits in it)
/** The status glyph for "solved of saved": none solved = new, some = attempted, all = solved. */
export const savedGlyph = (solved: number, saved: number) => (solved === 0 ? 'new' : solved < saved ? 'attempted' : 'solved');
export const fitZoom = (paneW: number, paneH: number, w: number, h: number) =>
  Math.max(0.9, Math.min(1.4, Math.min((paneW - 24) / w, (paneH - 24) / h))); // under 90% the pane scrolls (pans) instead; 140% is the design's cap

export function Graph({ items, bottom, selected, lit, editing, dirty, ghost, zoom, fitted, dir, onFit, onZoom, onSelect, onToggle, onOpenProblem, onNewTopic, onAdd, onMove }: {
  items: Item[]; bottom: number; selected?: string | null; lit?: Set<string>; editing?: boolean; dirty?: boolean; ghost?: boolean;
  zoom?: number; fitted?: boolean; dir?: 'lr' | 'tb'; onFit?(fit: number): void; onZoom?(factor: number): void;
  /** A new branch under a node (its hover "+"), and a node dropped on another: `to` null is `notes/` itself. */
  onAdd?(id: string): void; onMove?(id: string, to: string | null): void;
  onSelect?(id: string): void; onToggle?(id: string): void; onOpenProblem?(id: string): void; onNewTopic?(): void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLElement | null>(null);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const drag = useRef<{ x: number; y: number } | null>(null);
  // The map is a free canvas, after Excalidraw's model (owner, 2026-12-11: "left click or middle mouse button pressed and
  // drag should move the map", then "the map is not very wide ... take the use of source code of excalidraw"): one offset
  // (`at`: where the tree's corner sits in the pane) and one zoom place the tree, and nothing scrolls. Fitted, the offset
  // is worked out (`home`); once he drags or zooms it is his, with no edge to stop at, until Fit to view.
  const z = zoom ?? 1;
  const [at, setAt] = useState({ x: 0, y: 0 });
  const [box, setBox] = useState({ w: 0, h: 0 }); // the pane's inner size
  const anchor = useRef<{ x: number; y: number } | null>(null); // the pane point the next zoom holds still: the pointer's, else the middle
  const moveBy = (dx: number, dy: number) => {
    if (fitted) zoomBy.current?.(1); // his own view now: a refit would snap the tree back mid-drag
    setAt((p) => ({ x: p.x + dx, y: p.y + dy }));
  };
  // a node being dragged to a new parent: `press` until the pointer has moved 6 px (a click selects), then `moving`.
  // over: the node it would hang under, null for `notes/` (it becomes a topic of its own), undefined for nowhere
  const press = useRef<{ id: string; x: number; y: number } | null>(null);
  const [moving, setMoving] = useState<{ id: string; x: number; y: number; over: string | null | undefined } | null>(null);

  // pills size to their text; measure them (offsetWidth ignores the zoom transform) and place the columns from the widths
  useLayoutEffect(() => {
    const measure = () => {
      const next: Record<string, number> = {};
      canvas.current?.querySelectorAll<HTMLElement>('[data-node]').forEach((el) => { next[el.dataset.node!] = el.offsetWidth; });
      setWidths((w) => (Object.keys(next).length === Object.keys(w).length && Object.entries(next).every(([k, v]) => w[k] === v) ? w : next));
    };
    measure();
    void document.fonts?.ready.then(measure); // widths change once Archivo has loaded
  });
  const w = (it: Item) => widths[it.id] ?? 60 + (it.node?.title ?? it.problem?.title ?? '').length * 7;
  const tb = dir === 'tb' && !ghost;
  const depthMax = Math.max(0, ...items.map((i) => i.depth));
  const colX = [COL0];
  for (let d = 1; d <= depthMax; d++) colX[d] = colX[d - 1] + Math.max(0, ...items.filter((i) => i.depth === d - 1).map(w)) + COL_GAP;
  // top down: a topic starts a column; what is under it takes one row each, in the order of the file (items come parent first)
  const tbX: Record<string, number> = {}, tbY: Record<string, number> = {};
  let tbEnd = COL0, tbBottom = TOP + NODE_H; // where the next topic would start, and the lowest pill's bottom
  if (tb) {
    let left = COL0, row = TOP, right = COL0;
    for (const it of items) {
      if (it.depth === 0) { left = tbEnd; row = TOP; right = left; }
      tbX[it.id] = left + it.depth * HANG;
      tbY[it.id] = row;
      row += ROW;
      right = Math.max(right, tbX[it.id] + w(it));
      tbEnd = right + TOPIC_GAP_X;
      tbBottom = Math.max(tbBottom, tbY[it.id] + NODE_H);
    }
  }
  const x = (it: Item) => (tb ? tbX[it.id] : colX[it.depth]);
  const y = (it: Item) => (tb ? tbY[it.id] : it.y);
  const W = tb ? tbEnd + 124 : Math.max(200, ...items.map((it) => x(it) + w(it))) + 8; // 124: room for the New topic pill
  const H = ghost ? bottom - 10 : tb ? tbBottom + 26 : bottom + 26;
  const byId = new Map(items.map((it) => [it.id, it]));
  /** May `src` hang under `dst` (null: `notes/`)? Not under itself or its own branches, and not where it already is. */
  const canDrop = (src: Item, dst: Item | null) => {
    if (!dst) return src.depth > 0;
    if (dst.kind === 'problem' || dst === src.parent) return false;
    for (let p: Item | null = dst; p; p = p.parent) if (p === src) return false;
    return true;
  };

  // fit to view on open, fold and resize (the parent decides whether the user's own zoom wins)
  useLayoutEffect(() => {
    const el = pane.current;
    if (!el || !onFit) return;
    const report = () => {
      if (!el.clientWidth) return;
      onFit(fitZoom(el.clientWidth, el.clientHeight, W, H));
      setBox((b) => (b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H, onFit]);

  const open = selected ? byId.get(selected) : undefined;
  /** The offset `o` moved just far enough that the stretch lo..hi of the canvas lies inside the pane; its start wins when it is too long. */
  const inView = (o: number, lo: number, hi: number, size: number) => Math.max(Math.min(o, size - EDGE - hi * z), EDGE - lo * z);
  // Fitted, the tree sits in the middle of the pane (top down: under its top edge). Bigger than the pane it starts at the
  // corner, moved just far enough to show the open node.
  useLayoutEffect(() => {
    if (!fitted || !box.w) return;
    const along = (size: number, len: number, lo: number, hi: number, top?: boolean) =>
      Math.round(len * z <= size - 2 * EDGE ? (top ? EDGE : (size - len * z) / 2) : open ? inView(EDGE, lo, hi, size) : EDGE);
    const home = { x: along(box.w, W, open ? x(open) : 0, open ? x(open) + w(open) : 0), y: along(box.h, H, open ? y(open) : 0, open ? y(open) + NODE_H : 0, tb) };
    setAt((p) => (p.x === home.x && p.y === home.y ? p : home));
  });
  // a zoom holds one point of the pane still: the pointer's when the wheel did it, else the middle (the footer's buttons)
  const zWas = useRef(z);
  useLayoutEffect(() => {
    const z0 = zWas.current, a = anchor.current ?? { x: box.w / 2, y: box.h / 2 };
    zWas.current = z;
    if (!fitted && z0 !== z) setAt((p) => ({ x: Math.round(a.x - ((a.x - p.x) * z) / z0), y: Math.round(a.y - ((a.y - p.y) * z) / z0) }));
  }, [z, fitted]);
  // his own view follows the selection: a node picked with the keys, in the outline or by the search comes into the pane
  useLayoutEffect(() => {
    if (fitted || !open || !box.w) return;
    setAt((p) => {
      const n = { x: Math.round(inView(p.x, x(open), x(open) + w(open), box.w)), y: Math.round(inView(p.y, y(open), y(open) + NODE_H, box.h)) };
      return n.x === p.x && n.y === p.y ? p : n;
    });
  }, [selected]);

  // The wheel zooms the map about the point under the pointer; dragging the canvas pans it (owner, 2026-12-10: "that
  // map should zoom in or out using mouse's scroll wheel"). A native listener, because React's onWheel is passive:
  // it could not stop the pane scrolling as well, nor the browser's own Ctrl+wheel zoom of the whole window.
  // Esc lets go of a node being dragged: a drop on empty space is no longer "nowhere"
  const zoomBy = useRef(onZoom);
  zoomBy.current = onZoom;
  const dragging = !!moving;
  useEffect(() => {
    if (!dragging) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation(); // the page's own Esc (search, the editor) is not meant
      press.current = null;
      setMoving(null);
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [dragging]);

  useEffect(() => {
    const el = pane.current;
    if (!el) return; // the ghost example
    const wheel = (e: WheelEvent) => {
      if (!zoomBy.current) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      anchor.current = { x: e.clientX - r.left - el.clientLeft, y: e.clientY - r.top - el.clientTop };
      flushSync(() => zoomBy.current!(Math.exp(-Math.max(-200, Math.min(200, e.deltaY)) / 1000))); // a mouse wheel's notch (100 px) is about 10%
      anchor.current = null; // at its limit the zoom changed nothing, and nothing took the anchor
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const mid = (it: Item) => y(it) + NODE_H / 2;
  const cx = (it: Item) => x(it) + w(it) / 2;
  // lines that share a trunk are drawn one over the other: the lit one last, or a later grey one would lie on it
  const litLast = (list: Item[]) => [...list.filter((it) => !lit?.has(it.id)), ...list.filter((it) => lit?.has(it.id))];
  const links = litLast(items.filter((it) => it.parent)).map((it) => {
    const p = it.parent!;
    let d: string;
    if (tb) d = `M${x(p) + TRUNK} ${y(p) + NODE_H}V${mid(it) - 8}q0 8 8 8H${x(it)}`; // down the parent's trunk, round the corner, into the node's left end
    else {
      const x1 = x(p) + w(p), x2 = x(it), m = (x1 + x2) / 2;
      d = `M${x1} ${mid(p)}C${m} ${mid(p)} ${m} ${mid(it)} ${x2} ${mid(it)}`;
    }
    return <path key={it.id} className={`link${lit?.has(it.id) ? ' is-lit' : ''}`} d={d} />;
  });
  const rootX = (COL0 + Math.max(COL0 + 80, tbEnd - TOPIC_GAP_X)) / 2; // top down: `notes/` sits centred over its topics
  const spine = litLast(items.filter((it) => it.depth === 0)).map((t) => (
    <path key={t.id} className={`link${lit?.has(t.id) ? ' is-lit' : ''}`} d={tb ? `M${rootX} 30V${TOP - 10}H${cx(t)}V${TOP}` : `M${SPINE_X} 32V${mid(t) - 8}q0 8 8 8H${x(t)}`} />
  ));

  const tip = (text: string) => (ghost ? undefined : text); // each mark explains itself; the example graph has no tooltips
  const pill = (it: Item) => {
    const Tag = ghost ? 'span' : 'button';
    const style = { left: x(it), top: y(it) };
    if (it.problem) {
      const p = it.problem;
      return (
        <div key={it.id} data-node={it.id} className={`node node-problem${editing ? ' is-dim' : ''}`} style={style}>
          <Tag type="button" className="node-main" onClick={() => onOpenProblem?.(p.id)} data-tip={`${p.title} · ${p.status} · level ${p.level}\nopen in Practice`}
            aria-label={`${p.title}, ${p.status}, level ${p.level}: open in Practice`}>
            <i className={`glyph glyph-${p.status}`} aria-hidden="true" />
            <span className="node-label">{p.title.length > 26 ? `${p.title.slice(0, 25)}…` : p.title}</span>
            <span className="node-lvl num">L{p.level}</span>
          </Tag>
        </div>
      );
    }
    const n = it.node!;
    const body = n.body.trim();
    const prose = it.depth > 0 && n.problems.length === 0 && hasProse(body);
    const code = it.depth > 0 && hasCode(body);
    const solved = n.problems.filter((p) => p.status === 'solved').length;
    const isSel = it.id === selected;
    const cls = ['node', `node-${it.kind}`, isSel && 'is-selected', lit?.has(it.id) && 'is-lit', editing && !lit?.has(it.id) && 'is-dim',
      it.depth > 0 && !body && !it.kids && 'is-empty', ghost && 'is-ghost', moving?.id === it.id && 'is-moved', moving?.over === it.id && 'is-drop'].filter(Boolean).join(' ');
    return (
      <div key={it.id} data-node={it.id} className={cls} style={style}>
        <Tag type="button" className="node-main" data-select={ghost ? undefined : it.id} aria-current={isSel || undefined}
          onClick={() => onSelect?.(it.id)} data-tip={ghost || n.title.length <= 22 ? undefined : n.title /* only a title that may be cut: a tip that repeats the pill covers the node under it */}>
          {it.kind === 'topic' && <FileText aria-hidden="true" />}
          <span className="node-label">{n.title}</span>
          {prose && <TextAlignStart className="node-mark" aria-label="has prose" data-tip={tip('Has prose')} />}
          {code && <Code className="node-mark" aria-label="has code" data-tip={tip('Has code')} />}
          {n.problems.length > 0 && <span className="node-fig num" data-tip={tip(`${solved} of ${n.problems.length} saved problems solved`)}><i className={`glyph glyph-${savedGlyph(solved, n.problems.length)}`} aria-hidden="true" />{solved}/{n.problems.length}</span>}
          {isSel && editing && dirty && <i className="dot dot-dirty" aria-label="unsaved changes" />}
        </Tag>
        {it.kids > 0 && !ghost && (
          <button type="button" className={`knob${it.isOpen ? ' is-open' : ''}`} aria-expanded={it.isOpen} onClick={() => onToggle?.(it.id)}
            aria-label={`${it.isOpen ? 'Fold' : 'Unfold'} ${n.title}`} data-tip={it.isOpen ? 'Fold' : `Unfold ${it.kids}`} data-kbd="Space">
            {/* folded: the hidden count, or a chevron when the pill already counts them (its saved problems). Never a +: that is the hover + for a new branch */}
            {it.isOpen ? <Minus aria-hidden="true" /> : it.kids === n.problems.length ? <ChevronRight aria-hidden="true" /> : <b className="num">{it.kids}</b>}
          </button>
        )}
        {onAdd && !ghost && !editing && !moving && it.depth < 6 && (
          // the pointer's way to Tab: a ghost "+" where the node's next branch would hang (not a tab stop, Tab itself adds one)
          <button type="button" tabIndex={-1} className="node-kid-add" aria-label={`New branch under ${n.title}`} data-tip="New branch" data-kbd="Tab" onClick={() => onAdd(it.id)}>
            <Plus aria-hidden="true" />
          </button>
        )}
      </div>
    );
  };

  // a faded edge where the tree runs on past the pane, so a cut pill reads as "more this way", not as broken
  const edges = box.w ? `${at.x < -2 ? ' fade-l' : ''}${at.x + W * z > box.w + 2 ? ' fade-r' : ''}` : '';
  const inner = (
    <div className="graph-canvas" ref={canvas} style={{ width: W, height: H, transform: z === 1 ? undefined : `scale(${z})` }}>
      <svg className="graph-links" width={W} height={H} aria-hidden="true">{spine}{links}</svg>
      <span data-root="" className={`node node-root${ghost ? ' is-ghost' : ''}${moving?.over === null ? ' is-drop' : ''}`} style={tb ? { left: rootX, top: 6, translate: '-50% 0' } : { left: 4, top: 6 }}><FolderOpen aria-hidden="true" />notes/</span>
      {items.map(pill)}
      {!ghost && (
        <button type="button" className={`node node-add${editing ? ' is-dim' : ''}`} style={tb ? { left: tbEnd, top: TOP } : { left: colX[0], top: bottom - 6 }} onClick={onNewTopic} data-tip="New topic" data-kbd="N">
          <Plus aria-hidden="true" />New topic
        </button>
      )}
    </div>
  );
  if (ghost) return inner;
  return (
    <section className={`graph panel${edges}${tb ? ' is-tb' : ''}${moving ? ' is-moving' : ''}`} aria-label="Notes graph" ref={pane}
      // drag the empty canvas to move the map; drag a node onto another to hang it there
      onPointerDown={(e) => {
        const main = (e.target as Element).closest<HTMLElement>('[data-select]');
        if (main && onMove && !editing && e.button === 0) press.current = { id: main.dataset.select!, x: e.clientX, y: e.clientY };
        // the middle button moves the map from anywhere, nodes too
        else if (e.button === 1 || !(e.target as Element).closest('button')) { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }
      }}
      onPointerMove={(e) => {
        const p = press.current, src = p && byId.get(p.id);
        if (p && src) {
          if (!moving && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
          if (!moving) e.currentTarget.setPointerCapture(e.pointerId); // from here the drop decides, and no click follows on the node
          const el = document.elementFromPoint(e.clientX, e.clientY);
          const onNode = el?.closest<HTMLElement>('[data-node]');
          const dst = byId.get(onNode?.dataset.node ?? '');
          // on a node: under it. On `notes/` or on empty space of the map: out, as the head of its own tree (owner,
          // 2026-12-11: "I drag a connected branch into a neg space then ... the main part I dragged becomes the head")
          const over = dst ? (canDrop(src, dst) ? dst.id : undefined) : !onNode && e.currentTarget.contains(el) && canDrop(src, null) ? null : undefined;
          setMoving({ id: p.id, x: e.clientX, y: e.clientY, over });
          return;
        }
        if (!drag.current) return;
        moveBy(e.clientX - drag.current.x, e.clientY - drag.current.y);
        drag.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => {
        if (moving && moving.over !== undefined) onMove?.(moving.id, moving.over);
        press.current = drag.current = null;
        setMoving(null);
      }}
      onPointerCancel={() => { press.current = drag.current = null; setMoving(null); }}
      onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); /* no browser autoscroll */ }}
      onDragStart={(e) => e.preventDefault() /* the browser's own drag (of a selection made elsewhere) would cancel the pan */}>
      <div className="graph-sizer" style={{ width: W * z, height: H * z, translate: `${at.x}px ${at.y}px` }}>{inner}</div>
      {moving && (
        // over empty space the copy takes a topic's look: dropped there, the branch is the head of its own tree
        <div className={`node drag-ghost${moving.over === null ? ' node-topic' : ''}`} style={{ left: moving.x + 12, top: moving.y + 10, scale: String(z), transformOrigin: '0 0' /* the size of the nodes around it */ }}>
          {moving.over === null && <FileText aria-hidden="true" />}{byId.get(moving.id)?.node?.title}
        </div>
      )}
    </section>
  );
}
