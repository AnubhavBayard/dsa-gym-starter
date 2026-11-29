// The notes graph: `notes/` as the root, topics (files), their branches (headings) and saved problems, left to right.
// HTML pills over SVG links; the layout is ours (tree.ts rows, columns from the measured pill widths). No graph library.
import { useLayoutEffect, useRef, useState } from 'react';
import { Code, FileText, FolderOpen, Minus, Plus, TextAlignStart } from '../../ui/icons';
import { type Item, NODE_H, hasCode, hasProse } from './tree';

const COL0 = 28, COL_GAP = 26, SPINE_X = 16;
/** The status glyph for "solved of saved": none solved = new, some = attempted, all = solved. */
export const savedGlyph = (solved: number, saved: number) => (solved === 0 ? 'new' : solved < saved ? 'attempted' : 'solved');
export const fitZoom = (paneW: number, paneH: number, w: number, h: number) =>
  Math.max(0.9, Math.min(1.4, Math.min((paneW - 24) / w, (paneH - 24) / h))); // under 90% the pane scrolls (pans) instead; 140% is the design's cap

export function Graph({ items, bottom, selected, lit, editing, dirty, ghost, zoom, onFit, onZoom, onSelect, onToggle, onOpenProblem, onNewTopic }: {
  items: Item[]; bottom: number; selected?: string | null; lit?: Set<string>; editing?: boolean; dirty?: boolean; ghost?: boolean;
  zoom?: number; onFit?(fit: number): void; onZoom?(factor: number): void;
  onSelect?(id: string): void; onToggle?(id: string): void; onOpenProblem?(id: string): void; onNewTopic?(): void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLElement | null>(null);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const drag = useRef<{ x: number; y: number } | null>(null);
  // a faded edge where the graph runs on past the pane, so a cut pill reads as "scroll", not as broken
  const [edges, setEdges] = useState('');
  const fade = () => {
    const el = pane.current;
    if (el) setEdges(`${el.scrollLeft > 2 ? ' fade-l' : ''}${el.scrollLeft + el.clientWidth < el.scrollWidth - 2 ? ' fade-r' : ''}`);
  };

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
  const colX = [COL0];
  for (let d = 1; d <= Math.max(0, ...items.map((i) => i.depth)); d++) colX[d] = colX[d - 1] + Math.max(0, ...items.filter((i) => i.depth === d - 1).map(w)) + COL_GAP;
  const x = (it: Item) => colX[it.depth];
  const W = Math.max(200, ...items.map((it) => x(it) + w(it))) + 8;
  const H = ghost ? bottom - 10 : bottom + 26;

  // fit to view on open, fold and resize (the parent decides whether the user's own zoom wins)
  useLayoutEffect(() => {
    const el = pane.current;
    if (!el || !onFit) return;
    const report = () => { if (el.clientWidth) onFit(fitZoom(el.clientWidth, el.clientHeight, W, H)); fade(); };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H, onFit]);

  // when the graph is bigger than its pane, keep the open node in sight
  useLayoutEffect(() => {
    if (selected && !ghost) canvas.current?.querySelector(`[data-node="${CSS.escape(selected)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    fade();
  }, [selected, ghost, W, H, zoom]);

  const mid = (it: Item) => it.y + NODE_H / 2;
  const links = items.filter((it) => it.parent).map((it) => {
    const p = it.parent!, x1 = x(p) + w(p), x2 = x(it), m = (x1 + x2) / 2;
    return <path key={it.id} className={`link${lit?.has(it.id) ? ' is-lit' : ''}`} d={`M${x1} ${mid(p)}C${m} ${mid(p)} ${m} ${mid(it)} ${x2} ${mid(it)}`} />;
  });
  const spine = items.filter((it) => it.depth === 0).map((t) => (
    <path key={t.id} className={`link${lit?.has(t.id) ? ' is-lit' : ''}`} d={`M${SPINE_X} 32V${mid(t) - 8}q0 8 8 8H${x(t)}`} />
  ));

  const pill = (it: Item) => {
    const Tag = ghost ? 'span' : 'button';
    const style = { left: x(it), top: it.y };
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
      it.depth > 0 && !body && !it.kids && 'is-empty', ghost && 'is-ghost'].filter(Boolean).join(' ');
    const marks = [prose && 'prose', code && 'code', n.problems.length && `${solved} of ${n.problems.length} saved problems solved`].filter(Boolean).join(' · ');
    return (
      <div key={it.id} data-node={it.id} className={cls} style={style}>
        <Tag type="button" className="node-main" data-select={ghost ? undefined : it.id} aria-current={isSel || undefined}
          onClick={() => onSelect?.(it.id)} data-tip={ghost ? undefined : marks ? `${n.title} · ${marks}` : n.title.length > 22 ? n.title : undefined}>
          {it.kind === 'topic' && <FileText aria-hidden="true" />}
          <span className="node-label">{n.title}</span>
          {prose && <TextAlignStart className="node-mark" aria-label="has prose" />}
          {code && <Code className="node-mark" aria-label="has code" />}
          {n.problems.length > 0 && <span className="node-fig num"><i className={`glyph glyph-${savedGlyph(solved, n.problems.length)}`} aria-hidden="true" />{solved}/{n.problems.length}</span>}
          {isSel && editing && dirty && <i className="dot dot-dirty" aria-label="unsaved changes" />}
        </Tag>
        {it.kids > 0 && !ghost && (
          <button type="button" className={`knob${it.isOpen ? ' is-open' : ''}`} aria-expanded={it.isOpen} onClick={() => onToggle?.(it.id)}
            aria-label={`${it.isOpen ? 'Fold' : 'Unfold'} ${n.title}`} data-tip={it.isOpen ? 'Fold' : `Unfold ${it.kids}`} data-kbd="Space">
            {it.isOpen ? <Minus aria-hidden="true" /> : it.kids === n.problems.length ? <Plus aria-hidden="true" /> : <b className="num">{it.kids}</b>}
          </button>
        )}
      </div>
    );
  };

  const z = zoom ?? 1;
  const inner = (
    <div className="graph-canvas" ref={canvas} style={{ width: W, height: H, transform: z === 1 ? undefined : `scale(${z})` }}>
      <svg className="graph-links" width={W} height={H} aria-hidden="true">{spine}{links}</svg>
      <span className={`node node-root${ghost ? ' is-ghost' : ''}`} style={{ left: 4, top: 6 }}><FolderOpen aria-hidden="true" />notes/</span>
      {items.map(pill)}
      {!ghost && (
        <button type="button" className={`node node-add${editing ? ' is-dim' : ''}`} style={{ left: colX[0], top: bottom - 6 }} onClick={onNewTopic} data-tip="New topic" data-kbd="N">
          <Plus aria-hidden="true" />New topic
        </button>
      )}
    </div>
  );
  if (ghost) return inner;
  return (
    <section className={`graph panel${edges}`} aria-label="Notes graph" ref={pane} onScroll={fade}
      onWheel={(e) => { if (e.ctrlKey) { e.preventDefault(); onZoom?.(e.deltaY < 0 ? 1.1 : 1 / 1.1); } }}
      // drag the empty canvas to pan (the pane scrolls when the graph is bigger than it)
      onPointerDown={(e) => { if (!(e.target as Element).closest('button')) { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); } }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        e.currentTarget.scrollBy(drag.current.x - e.clientX, drag.current.y - e.clientY);
        drag.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => { drag.current = null; }}>
      <div className="graph-sizer" style={{ width: W * z, height: H * z }}>{inner}</div>
    </section>
  );
}
