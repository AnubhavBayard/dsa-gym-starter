// The parts of a drawing: one renderer per component of shared/visual.ts (which names them and says what each takes).
// A renderer gets `props` as the coach wrote them, already passed by checkVisual: a drawing with a mistake never gets here.
// No p, li, code or heading tag in here: a drawing sits inside .md, whose rules style those.
import { type ComponentRenderProps, useTriggerAction } from '@openuidev/react-lang';
import { createContext, Fragment, type ReactNode, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MARKS, type Props, bitWidth, bitsOf, cellsOf, rowsOf } from '../../../../shared/visual';
import { type Layout, NODE_H, graphLayout, listLayout, treeLayout } from '../../../../shared/visual-layout';
import { Button } from '../Button';
import { ProblemRefs } from '../Markdown';
import { Chip, Level } from '../Chip';
import { BotMessageSquare, Check, ChevronLeft, ChevronRight, Pause, Play, X } from '../icons';
import { loadMonaco } from '../monaco';

type R<K extends keyof Props> = ComponentRenderProps<Props[K]>;
type Mark = (typeof MARKS)[number];
interface El { type: 'element'; typeName: string; props: Record<string, any> }
const isEl = (v: unknown): v is El => !!v && typeof v === 'object' && (v as El).type === 'element';
const cls = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

const FIRST: Mark[] = ['bad', 'good', 'now', 'ref', 'off']; // a cell under two marks shows the first of these
const WORD: Record<Mark, string> = { now: 'current', ref: 'read', good: 'good', bad: 'wrong', off: 'out of play' };
/** The marks in words, for a screen reader: "current: index 3. out of play: index 0, 1". */
const said = (marks: Partial<Record<Mark, unknown[]>> | undefined, what: string) =>
  FIRST.flatMap((m) => (marks?.[m]?.length ? [`${WORD[m]}: ${what} ${marks[m]!.map((x) => (Array.isArray(x) ? `(${x.join(', ')})` : x)).join(', ')}`] : [])).join('. ');

/** One value in a box. Good and bad carry a tick or a cross too: colour is never the only sign. */
function Cell({ v, mark, className }: { v: string; mark?: Mark; className?: string }) {
  return (
    <span className={cls('vis-cell', mark && `is-${mark}`, className)}>
      {v}
      {mark === 'good' && <Check className="vis-cell-mark" aria-hidden="true" />}
      {mark === 'bad' && <X className="vis-cell-mark" aria-hidden="true" />}
    </span>
  );
}

/** Inside Steps: what the step before left, so a Vars shows what changed and an Arr where a pointer came from. */
const Before = createContext<Map<string, string> | null>(null);
// shortcut: parts are matched by their label, so two unlabelled Arr in one step that use the same pointer name share its trail; give them labels
const varKey = (label: string | undefined, name: string) => `${label ?? ''}\n${name}`;
const ptrKey = (label: string | undefined, name: string) => `@\n${label ?? ''}\n${name}`;
/** What a step leaves for the next one to compare with: its variables' values and its pointers' places. */
const left = (step: El) => new Map((step.props.show as unknown[]).flatMap((p): [string, string][] => (!isEl(p) ? []
  : p.typeName === 'Vars' ? Object.entries(p.props.values).map(([name, x]) => [varKey(p.props.label, name), String(x)])
  : p.typeName === 'Arr' ? Object.entries(p.props.pointers ?? {}).map(([name, i]) => [ptrKey(p.props.label, name), String(i)])
  : [])));

function Arr({ props }: R<'Arr'>) {
  const before = useContext(Before);
  const cells = cellsOf(props.values), n = cells.length;
  const ptr = Object.entries(props.pointers ?? {});
  // a pointer that moved since the step before leaves its name, in grey, where it stood
  const was = ptr.flatMap(([name, i]): [string, number][] => { const b = before?.get(ptrKey(props.label, name)); return b !== undefined && Number(b) !== i ? [[name, Number(b)]] : []; });
  // a pointer one step outside the array stands on a dashed slot: nothing is there
  const cols = [...(ptr.some(([, i]) => i === -1) ? [-1] : []), ...cells.keys(), ...(ptr.some(([, i]) => i === n) ? [n] : [])];
  const label = [`${props.label ?? 'Array'}: ${cells.join(', ')}`, ptr.map(([name, i]) => `${name} at ${i}`).join(', '), said(props.marks, 'index')].filter(Boolean).join('. ');
  return (
    <div className="vis-part">
      {props.label && <span className="vis-label">{props.label}</span>}
      <div className="vis-scroll">
        <div className="vis-arr" role="img" aria-label={label} style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(var(--vis-cell), max-content))` }}>
          {cols.map((i) => <Cell key={i} v={cells[i] ?? ''} mark={FIRST.find((m) => props.marks?.[m]?.includes(i))} className={i < 0 || i >= n ? 'is-ghost' : undefined} />)}
          {cols.map((i) => <span key={i} className="vis-idx">{i}</span>)}
          {ptr.length > 0 && cols.map((i) => (
            <span key={i} className="vis-ptrs">
              {ptr.filter(([, at]) => at === i).map(([name]) => <b key={name}>{name}</b>)}
              {was.filter(([, at]) => at === i).map(([name]) => <i key={name} aria-hidden="true">{name}</i>)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The widest Bits of the stack this one stands in: every row is drawn that wide, so bit 0 is under bit 0. */
const StackWidth = createContext(0);

function Bits({ props }: R<'Bits'>) {
  const w = Math.max(bitWidth(props.value, props.width), useContext(StackWidth));
  const bits = bitsOf(props.value, w);
  const label = [`${props.label ?? 'Value'}: ${props.value}, in binary ${bits.join('')}`, said(props.marks, 'bit')].filter(Boolean).join('. ');
  return (
    // one row of the stack <Parts> puts every Bits in: name, bits, value, each in its column
    <div className="vis-bits" role="img" aria-label={label}>
      <b className="vis-bits-name">{props.label}</b>
      <div className="vis-bits-rows">
        <div className="vis-row">{bits.map((b, k) => <Cell key={k} v={String(b)} mark={FIRST.find((m) => props.marks?.[m]?.includes(w - 1 - k))} className={b ? undefined : 'is-zero'} />)}</div>
        <div className="vis-row vis-idx-row">{bits.map((_, k) => <span key={k} className="vis-idx">{w - 1 - k}</span>)}</div>
      </div>
      <span className="vis-bits-value">= {props.value}</span>
    </div>
  );
}

function Grid({ props }: R<'Grid'>) {
  const rows = rowsOf(props.rows), w = rows[0]?.length ?? 0;
  const given = (props.rows as unknown[]).map((r) => cellsOf(r).length); // a row may end early: the cells added to square it are drawn as "nothing here"
  const label = [`${props.label ?? 'Grid'}, ${rows.length} rows of ${w}: ${rows.map((r) => r.join(' ')).join(' / ')}`, said(props.marks, 'cell')].filter(Boolean).join('. ');
  return (
    <div className="vis-part">
      {props.label && <span className="vis-label">{props.label}</span>}
      <div className="vis-scroll">
        <div className="vis-grid" role="img" aria-label={label} style={{ gridTemplateColumns: `max-content repeat(${w}, minmax(var(--vis-sq), max-content))` }}>
          <span />{rows[0]?.map((_, c) => <span key={c} className="vis-idx">{c}</span>)}
          {rows.map((row, r) => (
            <Fragment key={r}>
              <span className="vis-idx">{r}</span>
              {row.map((v, c) => <Cell key={c} v={v} mark={FIRST.find((m) => props.marks?.[m]?.some((rc) => rc[0] === r && rc[1] === c))} className={c >= given[r] ? 'is-ghost' : undefined} />)}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

function Vars({ props }: R<'Vars'>) {
  const before = useContext(Before);
  return (
    <div className="vis-part">
      {props.label && <span className="vis-label">{props.label}</span>}
      <div className="vis-vars">
        {Object.entries(props.values).map(([name, v]) => {
          const was = before?.get(varKey(props.label, name));
          const changed = !!before && was !== String(v);
          return (
            <span key={name} className={cls('vis-var', changed && 'is-now')}>
              <span>{name}</span>
              {changed && was !== undefined && <><span className="vis-was" aria-label={`was ${was}, now`}>{was}</span><i aria-hidden="true">→</i></>}
              <b>{String(v)}</b>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** The mark a node or an edge shows: the first of FIRST whose list has something `hit` matches. */
const markOf = (marks: Partial<Record<Mark, unknown[]>> | undefined, hit: (x: unknown) => boolean) => FIRST.find((m) => marks?.[m]?.some(hit));
const pair = (x: unknown, a: unknown, b: unknown) => Array.isArray(x) && String(x[0]) === String(a) && String(x[1]) === String(b);

/** A Tree, a Graph or a List where shared/visual-layout.ts puts it: the edges in one SVG, each node a value box over it.
 *  A good or bad edge carries a tick or a cross at its middle, like a cell. `ghost`: the node that is the null end. */
function Diagram({ at, marks, edgeMarks, aria, label, ghost, above }: { at: Layout; marks: (Mark | undefined)[]; edgeMarks: (Mark | undefined)[]; aria: string; label?: string; ghost?: number; /** Whose pointers stand over it, not under. */ above?(k: number): boolean }) {
  return (
    <div className="vis-part">
      {label && <span className="vis-label">{label}</span>}
      <div className="vis-scroll">
        <div className="vis-diagram" role="img" aria-label={aria} style={{ width: at.w, height: at.h }}>
          <svg width={at.w} height={at.h} aria-hidden="true">
            {at.edges.map((e, k) => <g key={k} className={cls('vis-edge', edgeMarks[k] && `is-${edgeMarks[k]}`)}><path d={e.d} />{e.head && <path className="vis-head" d={e.head} />}</g>)}
          </svg>
          {at.edges.map((e, k) => (e.text !== undefined || edgeMarks[k] === 'good' || edgeMarks[k] === 'bad') && (
            <span key={k} className={cls('vis-elabel', edgeMarks[k] && `is-${edgeMarks[k]}`)} style={{ left: e.mid.x, top: e.mid.y }}>
              {e.text}{edgeMarks[k] === 'good' && <Check aria-hidden="true" />}{edgeMarks[k] === 'bad' && <X aria-hidden="true" />}
            </span>
          ))}
          {at.nodes.map((n, k) => (
            <span key={k} className="vis-at" style={{ left: n.x - n.w / 2, top: n.y - NODE_H / 2, width: n.w }}>
              <Cell v={n.v} mark={k === ghost ? undefined : marks[k]} className={k === ghost ? 'is-ghost vis-null' : undefined} />
              {n.ptrs.length > 0 && <span className={cls('vis-ptrs', above?.(k) && 'is-above')}>{n.ptrs.map((name) => <b key={name}>{name}</b>)}</span>}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
const ptrsSaid = (pointers: Record<string, number> | undefined, name: (i: number) => string) => Object.entries(pointers ?? {}).map(([p, i]) => `${p} at ${name(i)}`).join(', ');

function Tree({ props }: R<'Tree'>) {
  const at = treeLayout(props);
  const v = props.values.map(String);
  const kids = (i: number) => (props.children[i] ?? []).filter((c): c is number => c != null);
  const aria = [`${props.label ?? 'Tree'}, root ${v[0]}: ${v.flatMap((x, i) => (kids(i).length ? [`${x} has ${kids(i).map((c) => v[c]).join(' and ')}`] : [])).join('; ')}`,
    ptrsSaid(props.pointers, (i) => v[i]), said(props.marks, 'node')].filter(Boolean).join('. ');
  return <Diagram at={at} aria={aria} label={props.label} marks={v.map((_, k) => markOf(props.marks, (x) => x === k))}
    edgeMarks={at.edges.map((e) => markOf(props.edgeMarks, (x) => pair(x, e.ends[0], e.ends[1])) ?? (props.marks?.off?.includes(e.ends[1] as number) ? 'off' : undefined))} above={(k) => k === 0} />;
}

function Graph({ props }: R<'Graph'>) {
  const at = graphLayout(props);
  const v = props.nodes.map(String), dash = props.directed ? ' → ' : ' - ';
  const aria = [`${props.label ?? 'Graph'}${props.directed ? ', directed' : ''}, nodes ${v.join(', ')}: ${props.edges.map((e) => `${e[0]}${dash}${e[1]}${e[2] == null ? '' : ` (${e[2]})`}`).join(', ') || 'no edges'}`,
    said(props.marks, 'node')].filter(Boolean).join('. ');
  return <Diagram at={at} aria={aria} label={props.label} marks={v.map((x) => markOf(props.marks, (m) => String(m) === x))}
    edgeMarks={at.edges.map((e) => markOf(props.edgeMarks, (x) => pair(x, e.ends[0], e.ends[1]) || (!props.directed && pair(x, e.ends[1], e.ends[0]))))} />;
}

function List({ props }: R<'List'>) {
  const at = listLayout(props);
  const v = props.values.map(String), n = v.length;
  const aria = [`${props.label ?? 'Linked list'}: ${v.join(' → ')} → ${props.cycle == null ? 'null' : `back to node ${props.cycle} (${v[props.cycle]})`}`,
    ptrsSaid(props.pointers, (i) => (i === n ? 'null' : `node ${i} (${v[i]})`)), said(props.marks, 'node')].filter(Boolean).join('. ');
  return <Diagram at={at} aria={aria} label={props.label} marks={v.map((_, k) => markOf(props.marks, (x) => x === k))} edgeMarks={[]}
    ghost={props.cycle == null ? n : undefined} above={() => true} />;
}

type Item = Props['Scene']['items'][number];
/** Inside Steps, for the frame on show: the step he came from, so the things of a Scene move from where they were. */
const CameFrom = createContext<El | null>(null);

function Scene({ props }: R<'Scene'>) {
  const { w, h, items, ground, label } = props;
  const from = useContext(CameFrom);
  const stage = useRef<HTMLDivElement>(null);
  const box = (it: Item) => ({ left: `${(it.x / w) * 100}%`, top: `${(it.y / h) * 100}%`, width: `${(it.w / w) * 100}%`, height: `${(it.h / h) * 100}%` });
  useLayoutEffect(() => {
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const was = (from.props.show as unknown[]).find((p): p is El => isEl(p) && p.typeName === 'Scene' && (p.props.label ?? '') === (label ?? ''));
    if (!was) return;
    const old = new Map((was.props.items as Item[]).map((it) => [it.id, it]));
    const runs = items.flatMap((it, k) => {
      const el = stage.current!.querySelector<HTMLElement>(`[data-item="${k}"]`)!;
      const o = old.get(it.id);
      if (!o) return [el.animate([{ opacity: 0 }, { opacity: 1 }], 300)];
      if (o.x === it.x && o.y === it.y && o.w === it.w && o.h === it.h) return [];
      const a = box(o), b = box(it);
      return [it.over || o.over // either way between the two steps: Back lifts it too
        ? el.animate([a, { ...a, top: '0%', offset: 0.3 }, { ...b, top: '0%', offset: 0.7 }, b], { duration: 800, easing: 'ease-in-out' })
        : el.animate([a, b], { duration: 450, easing: 'ease-in-out' })];
    });
    return () => runs.forEach((r) => r.cancel());
  }, [from]);
  const draw = (it: Item, k?: number) => (
    <span key={k === undefined ? undefined : it.id} data-item={k} className={cls('vis-item', `is-${it.look ?? 'box'}`, it.mark && `is-${it.mark}`)} style={box(it)}>
      {it.text != null && <b>{String(it.text)}</b>}
      {it.mark === 'good' && <Check className="vis-cell-mark" aria-hidden="true" />}
      {it.mark === 'bad' && <X className="vis-cell-mark" aria-hidden="true" />}
    </span>
  );
  const aria = `${label ?? 'Scene'}: ${items.map((it) => `${it.text ?? it.id} at ${it.x}, ${it.y}${it.mark ? ` (${WORD[it.mark]})` : ''}`).join('; ')}`;
  return (
    <div className="vis-part vis-scene">
      {label && <span className="vis-label">{label}</span>}
      <div ref={stage} className="vis-scene-stage" role="img" aria-label={aria} style={{ aspectRatio: `${w} / ${h}`, maxWidth: Math.min(520, (300 * w) / h) }}>
        {ground?.map((it, k) => <Fragment key={k}>{draw(it)}</Fragment>)}
        {items.map(draw)}
      </div>
    </div>
  );
}

function Calls({ props }: R<'Calls'>) {
  const n = props.calls.length;
  return (
    <div className="vis-part">
      <span className="vis-label">{props.label ?? 'call stack'}</span>
      <div className="vis-scroll"><div className="vis-calls" role="img" aria-label={`Call stack, ${n} deep: ${props.calls.join(', then ')} is running`}>
        {props.calls.map((c, k) => <span key={k} className={cls('vis-call', k === n - 1 && 'is-now')} style={{ marginLeft: k * 12 }}>{c}</span>)}
      </div></div>
    </div>
  );
}

/** Parts top to bottom. Bits that follow each other stand as one stack: lined up, with one row of bit positions under the last. */
function Parts({ nodes, renderNode }: { nodes: unknown[]; renderNode(v: unknown): ReactNode }) {
  const groups: unknown[][] = [];
  for (const n of nodes) {
    const last = groups[groups.length - 1];
    if (last && isEl(n) && n.typeName === 'Bits' && isEl(last[0]) && last[0].typeName === 'Bits') last.push(n);
    else groups.push([n]);
  }
  return groups.map((g, k) => (isEl(g[0]) && g[0].typeName === 'Bits'
    ? <div key={k} className="vis-scroll"><div className="vis-bitstack"><StackWidth.Provider value={Math.max(...g.map((b) => bitWidth((b as El).props.value, (b as El).props.width)))}>{renderNode(g)}</StackWidth.Provider></div></div>
    : <Fragment key={k}>{renderNode(g[0])}</Fragment>));
}

/** The code being traced, the current line lit. Coloured by Monaco once it has loaded; plain until then. */
function CodeLines({ source, line }: { source: string; line?: number }) {
  const lines = useMemo(() => source.replace(/\n+$/, '').split('\n'), [source]);
  const [html, setHtml] = useState<string[] | null>(null);
  useEffect(() => {
    let gone = false;
    // colorize ends every line with <br/>, so its output splits back into the lines it was given
    loadMonaco().then((m) => m.editor.colorize(lines.join('\n'), 'cpp', { tabSize: 4 })).then((out) => { if (!gone) setHtml(out.split('<br/>')); }, () => { /* plain text stays */ });
    return () => { gone = true; };
  }, [lines]);
  return (
    <div className="vis-code" role="group" aria-label={line ? `Code, line ${line} is running` : 'Code'}>
      <div className="vis-code-lines">
        {lines.map((l, k) => (
          <div key={k} className={cls('vis-code-line', k + 1 === line && 'is-on')}>
            <i aria-hidden="true">{k + 1}</i>
            {html?.[k] !== undefined ? <span dangerouslySetInnerHTML={{ __html: html[k] }} /> : <span>{l}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Steps({ props, renderNode }: R<'Steps'>) {
  const steps = props.steps as unknown as El[];
  const [{ i, from }, setAt] = useState<{ i: number; from: number | null }>({ i: 0, from: null });
  const [playing, setPlaying] = useState(false);
  const at = Math.min(i, steps.length - 1), last = steps.length - 1;
  const step = steps[at];
  const befores = useMemo(() => steps.map((_, k) => (k ? left(steps[k - 1]) : null)), [steps]);
  const isQuiz = (p: unknown) => isEl(p) && p.typeName === 'Quiz';
  const show = (k: number) => { const to = Math.max(0, Math.min(last, k)); if (to !== at) setAt({ i: to, from: at }); };
  const go = (k: number) => { setPlaying(false); show(k); }; // his own step takes over from Play
  const asks = (k: number) => (steps[k].props.show as unknown[]).some(isQuiz);
  useEffect(() => {
    if (!playing) return;
    if (at === last) { setPlaying(false); return; }
    // time to read the caption (60 ms a letter) and see the move; a step that asks him something waits for him
    const t = setTimeout(() => { if (asks(at + 1)) setPlaying(false); show(at + 1); }, 1600 + String(step.props.caption).length * 60);
    return () => clearTimeout(t);
  }, [playing, at]);
  return (
    // nothing plays until he presses Play: he steps, with the buttons or with the arrow keys while the walk-through has the keyboard
    <div className="vis-steps" tabIndex={0} role="group" aria-label={`Walk-through, ${steps.length} steps: the left and right arrow keys step`}
      onKeyDown={(e) => {
        const k = ({ ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last } as Record<string, number>)[e.key];
        if (k === undefined || e.ctrlKey || e.altKey || e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        go(k);
      }}>
      <div className="vis-steps-bar">
        <Button size="sm" icon={ChevronLeft} aria-label="Step back" tip="Step back" tipKbd="Left" disabled={at === 0} onClick={() => go(at - 1)}>Back</Button>
        <Button size="sm" aria-label="Next step" tip="Next step" tipKbd="Right" disabled={at === last} onClick={() => go(at + 1)}>Next<ChevronRight aria-hidden="true" /></Button>
        <Button size="sm" icon={playing ? Pause : Play} aria-label={playing ? 'Pause' : at === last ? 'Play again' : 'Play'} tip={playing ? 'Pause' : 'Play the steps'} onClick={() => { if (!playing && at === last) show(0); setPlaying(!playing); }} />
        <span className="vis-steps-count">Step {at + 1} <i>of {steps.length}</i></span>
        <span className="vis-steps-track" aria-hidden="true">
          {steps.map((_, k) => <button key={k} type="button" tabIndex={-1} className={cls(k < at && 'is-done', k === at && 'is-on')} onClick={() => go(k)} />)}
        </span>
      </div>
      {/* every step is drawn, one over the other, and only the current one shows: the walk-through is as tall as its
          tallest step, so nothing under his pointer moves while he steps */}
      <div className="vis-stack" aria-hidden="true">
        {steps.map((s, k) => <div key={k} className={cls('vis-caption', k === at && 'is-on')}>{s.props.caption}</div>)}
      </div>
      <div className="vis-steps-body">
        <div className="vis-stack vis-stage">
          {steps.map((s, k) => (
            <div key={k} className={cls('vis-frame', k === at && 'is-on')} inert={k !== at}>
              <Before.Provider value={befores[k]}><CameFrom.Provider value={k === at && from !== null ? steps[from] : null}><Parts nodes={(s.props.show as unknown[]).filter((p) => !isQuiz(p))} renderNode={renderNode} /></CameFrom.Provider></Before.Provider>
            </div>
          ))}
        </div>
        {props.code && <CodeLines source={props.code} line={step.props.line} />}
      </div>
      {/* a step's question stands under the picture, so the picture stays where it is; his answer is kept while he steps */}
      {steps.map((s, k) => asks(k) && (
        <div key={k} className="vis-steps-ask" hidden={k !== at}><Parts nodes={(s.props.show as unknown[]).filter(isQuiz)} renderNode={renderNode} /></div>
      ))}
      <div className="sr-only" aria-live="polite">{`Step ${at + 1} of ${steps.length}: ${step.props.caption}`}</div>
    </div>
  );
}

/** The drawing's title: a question sent to the coach names the drawing it is about. */
const Title = createContext('');
const about = (title: string, text: string) => `About your drawing "${title}": ${text}`;

/** Never drawn by itself: Steps draws the step it is on. */
const Step = () => null;

function Quiz({ props }: R<'Quiz'>) {
  const ask = useTriggerAction();
  const title = useContext(Title);
  const [picked, setPicked] = useState<number[]>([]);
  const right = picked.includes(props.answer);
  const wrong = picked.filter((k) => k !== props.answer).pop(); // the wrong answer he picked last
  return (
    <div className="vis-part vis-quiz">
      <div className="vis-quiz-q">{props.question}</div>
      <div className="vis-quiz-options" role="group" aria-label="Answers">
        {props.options.map((o, k) => {
          const state = !picked.includes(k) ? null : k === props.answer ? 'good' : 'bad';
          return (
            <button key={k} type="button" className={cls('vis-quiz-option', state && `is-${state}`)} disabled={right && state !== 'good'} onClick={() => { if (!state) setPicked([...picked, k]); }}>
              <span className="vis-quiz-key" aria-hidden="true">{'ABCDE'[k]}</span><span>{o}</span>
              {state === 'good' && <span className="vis-quiz-word"><Check aria-hidden="true" />Right</span>}
              {state === 'bad' && <span className="vis-quiz-word"><X aria-hidden="true" />Not this one</span>}
            </button>
          );
        })}
      </div>
      {right && props.why && <div className="vis-quiz-why">{props.why}</div>}
      {!right && wrong !== undefined && (
        <>
          {props.whyNot?.[wrong] && <div className="vis-quiz-why">{props.whyNot[wrong]}</div>}
          <Button className="vis-ask" size="sm" icon={BotMessageSquare}
            onClick={() => void ask(about(title, `you ask "${props.question}" I picked "${props.options[wrong]}". Why is that not right?`))}>
            Ask the coach why
          </Button>
        </>
      )}
    </div>
  );
}

function Compare({ props }: R<'Compare'>) {
  const max = props.of ?? (Math.max(...props.values) || 1);
  const fmt = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const unit = `${props.unit ? ` ${props.unit}` : ''}${props.of != null ? `${props.unit ? ',' : ''} out of ${fmt(props.of)}` : ''}`;
  return (
    <div className="vis-part vis-compare">
      <div className={cls('vis-compare-rows', props.of != null && 'has-scale')} role="img" aria-label={props.labels.map((l, k) => `${l}: ${fmt(props.values[k])}${unit}`).join('; ')}>
        {unit && <span className="vis-compare-unit">{unit.trim()}</span>}
        {props.labels.map((l, k) => (
          <Fragment key={k}>
            <span className="vis-compare-label">{l}</span>
            <span className="vis-compare-bar">{props.values[k] > 0 && <i style={{ width: `${(props.values[k] / max) * 100}%` }} />}</span>
            <span className="vis-compare-value">{fmt(props.values[k])}</span>
          </Fragment>
        ))}
      </div>
      {props.note && <div className="vis-note">{props.note}</div>}
    </div>
  );
}

/** Never drawn by itself: Roadmap draws its stages. */
const Stage = () => null;

/** A plan as a path. Each problem shows the state it has now, not the one it had when the coach wrote the plan, so a
 *  stage whose problems are all solved is done and the next one becomes the one he is at. */
function Roadmap({ props }: R<'Roadmap'>) {
  const { problems, open } = useContext(ProblemRefs);
  const stages = (props.stages as unknown as El[]).map((s) => {
    const p = s.props as Props['Stage'];
    const ids = p.problems ?? [];
    const refs = ids.map((id) => problems.find((x) => x.id === id));
    const solved = refs.filter((r) => r?.status === 'solved').length;
    return { ...p, ids, refs, solved, over: p.done === true || (ids.length > 0 && solved === ids.length) };
  });
  const at = stages.findIndex((s) => !s.over);
  const over = stages.filter((s) => s.over).length;
  const next = stages[at]?.refs.find((r) => r && r.status !== 'solved'); // the one to open now
  return (
    <div className="vis-part vis-road">
      <div className="vis-road-head">{props.label && <span className="vis-label">{props.label}</span>}<span className="vis-road-count"><b>{over}</b> of {stages.length} done</span></div>
      <div className="vis-road-path" role="list">
        {stages.map((s, k) => (
          <div key={k} role="listitem" className={cls('vis-stop', s.over ? 'is-over' : k === at && 'is-at')} aria-current={k === at ? 'step' : undefined}>
            <span className="vis-stop-node">{s.over ? <Check aria-label="Done" /> : k + 1}</span>
            <div className="vis-stop-body">
              <div className="vis-stop-title">{s.title}{k === at && <span className="vis-stop-here">You are here</span>}{!s.over && s.solved > 0 && <span className="vis-stop-solved">{s.solved} of {s.ids.length} solved</span>}</div>
              {s.note && <div className="vis-stop-note">{s.note}</div>}
              {s.ids.length > 0 && (
                <div className="vis-stop-problems">
                  {s.refs.map((r, j) => (r ? (
                    <button key={j} type="button" className={cls('chip chip-problem', r === next && 'is-next')} data-tip={`${r.status[0].toUpperCase()}${r.status.slice(1)} · level ${r.level} · open in Practice`} aria-label={`${r.title}, ${r.status}, level ${r.level}: open in Practice`} onClick={() => open(r.id)}>
                      <i className={`glyph glyph-${r.status}`} aria-hidden="true" /><span>{r.title}</span><Level n={r.level} show="bars" />
                    </button>
                  ) : <Chip key={j} kind="empty" data-tip="Not in the gym yet">{s.ids[j].replace(/^p\d+-/, '').replace(/-/g, ' ')}</Chip>))}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Ask({ props }: R<'Ask'>) {
  const ask = useTriggerAction();
  const title = useContext(Title);
  return <Button className="vis-ask" size="sm" icon={BotMessageSquare} data-tip="Sends this question to the coach" onClick={() => void ask(about(title, props.question))}>{props.question}</Button>;
}

/** True when a part of the drawing uses mark `m`: the key under the drawing names only the marks in it. */
const uses = (v: unknown, m: Mark): boolean =>
  Array.isArray(v) ? v.some((x) => uses(x, m)) : isEl(v) && ((v.typeName === 'Scene' && v.props.items.some((it: Item) => it.mark === m)) || v.props.marks?.[m]?.length > 0 || v.props.edgeMarks?.[m]?.length > 0 || Object.values(v.props).some((x) => uses(x, m)));

function Visual({ props, renderNode }: R<'Visual'>) {
  const used = MARKS.filter((m) => uses(props.children, m));
  const key = used.some((m) => m !== 'now'); // one kind of highlight explains itself: the key is for the other marks
  return (
    <div className="vis" role="figure" aria-label={props.title}>
      <div className="vis-title">{props.title}</div>
      <Title.Provider value={props.title}><Parts nodes={props.children} renderNode={renderNode} /></Title.Provider>
      {key && <div className="vis-key">{used.map((m) => <span key={m}><i className={`is-${m}`} aria-hidden="true" />{WORD[m]}</span>)}</div>}
    </div>
  );
}

export const VIEWS: { [K in keyof Props]: (p: R<K>) => ReactNode } = { Visual, Steps, Step, Arr, Bits, Grid, Vars, Tree, Graph, List, Scene, Calls, Quiz, Compare, Roadmap, Stage, Ask };
