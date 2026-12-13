// The parts of a drawing: one renderer per component of shared/visual.ts (which names them and says what each takes).
// A renderer gets `props` as the coach wrote them, already passed by checkVisual: a drawing with a mistake never gets here.
// No p, li, code or heading tag in here: a drawing sits inside .md, whose rules style those.
import { type ComponentRenderProps, useTriggerAction } from '@openuidev/react-lang';
import { createContext, Fragment, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { MARKS, type Props, bitWidth, bitsOf, cellsOf, rowsOf } from '../../../../shared/visual';
import { Button, Keys } from '../Button';
import { BotMessageSquare, Check, ChevronLeft, ChevronRight, X } from '../icons';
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
  const [i, setI] = useState(0);
  const at = Math.min(i, steps.length - 1), last = steps.length - 1;
  const step = steps[at];
  const befores = useMemo(() => steps.map((_, k) => (k ? left(steps[k - 1]) : null)), [steps]);
  const isQuiz = (p: unknown) => isEl(p) && p.typeName === 'Quiz';
  const go = (k: number) => setI(Math.max(0, Math.min(last, k)));
  return (
    // nothing plays by itself: he steps, with the buttons or with the arrow keys while the walk-through has the keyboard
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
        <span className="vis-steps-count">Step {at + 1} <i>of {steps.length}</i></span>
        <span className="vis-steps-keys" aria-hidden="true"><Keys combo="Left" /><Keys combo="Right" /></span>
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
              <Before.Provider value={befores[k]}><Parts nodes={(s.props.show as unknown[]).filter((p) => !isQuiz(p))} renderNode={renderNode} /></Before.Provider>
            </div>
          ))}
        </div>
        {props.code && <CodeLines source={props.code} line={step.props.line} />}
      </div>
      {/* a step's question stands under the picture, so the picture stays where it is; his answer is kept while he steps */}
      {steps.map((s, k) => (s.props.show as unknown[]).some(isQuiz) && (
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
  const max = Math.max(...props.values) || 1;
  const fmt = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
  const unit = props.unit ? ` ${props.unit}` : '';
  return (
    <div className="vis-part vis-compare">
      <div className="vis-compare-rows" role="img" aria-label={props.labels.map((l, k) => `${l}: ${fmt(props.values[k])}${unit}`).join('; ')}>
        {props.labels.map((l, k) => (
          <Fragment key={k}>
            <span className="vis-compare-label">{l}</span>
            <span className="vis-compare-bar">{props.values[k] > 0 && <i style={{ width: `${(props.values[k] / max) * 100}%` }} />}</span>
            <span className="vis-compare-value">{fmt(props.values[k])}{unit && <small>{unit}</small>}</span>
          </Fragment>
        ))}
      </div>
      {props.note && <div className="vis-note">{props.note}</div>}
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
  Array.isArray(v) ? v.some((x) => uses(x, m)) : isEl(v) && (v.props.marks?.[m]?.length > 0 || Object.values(v.props).some((x) => uses(x, m)));

function Visual({ props, renderNode }: R<'Visual'>) {
  const used = MARKS.filter((m) => uses(props.children, m));
  const key = used.some((m) => m !== 'now'); // one kind of highlight explains itself: the key is for the other marks
  return (
    <div className="vis" role="figure" aria-label={props.title}>
      <div className="vis-title">{props.title}</div>
      <Title.Provider value={props.title}><Parts nodes={props.children} renderNode={renderNode} /></Title.Provider>
      {key && <div className="vis-key">{used.map((m) => <span key={m}><Cell v="" mark={m} />{WORD[m]}</span>)}</div>}
    </div>
  );
}

export const VIEWS: { [K in keyof Props]: (p: R<K>) => ReactNode } = { Visual, Steps, Step, Arr, Bits, Grid, Vars, Quiz, Compare, Ask };
