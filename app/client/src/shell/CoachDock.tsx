// The coach dock: Claude Code in an xterm.js terminal, on the right of every view. The pty lives in the
// server, so a reload re-attaches. Collapsing leaves a 44px rail that never vanishes; the terminal stays mounted
// (its screen survives). State is a shape and a word: idle = grey dot, busy = turning loader + verb, unavailable = red ring.
// Tabs, as in a browser (owner, 2026-11-29, like HQ's Claude panel): the coach first, then up to three Claude tabs, each his
// own Claude Code working on the app (server/tabs.ts). Ctrl+Tab and Ctrl+Shift+Tab move through them.
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type React from 'react';
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { api, onMessage, send } from '../api';
import type { Boot } from '../App';
import { BlockError, Button, Chip, confirmDialog, IconButton, Keys, Popover, Switch, toast, topicName } from '../ui';
import {
  BotMessageSquare, History, Lightbulb, Loader, Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Plus, RotateCw, ScanSearch, Send, Shapes, Sparkles, Unplug, X,
} from '../ui/icons';
import { Divider, useStored } from '../util';
import { Advice } from './Advice';
import { type VisualCard, Visuals } from './Visuals';
import type { Side } from './layout';
import { SHORTCUTS } from './shortcuts';

interface Status { available: boolean; running?: boolean; ready?: boolean; busy: boolean; pending?: string[]; reason?: string }
interface TopicRow { topic: string; mastery: number; practised: boolean }
export interface DockHandle { hint(): void; newProblem(): void }
export interface TabInfo { id: string; title: string; live: boolean }
const MAX_TABS = 3; // = MAX_TABS in server/tabs.ts

const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
/** What the busy coach is doing, from the last thing asked of it. Typing into the terminal yourself shows "Working". */
const VERB: Record<string, string> = { review: 'Reviewing', new: 'Writing a problem', hint: 'Writing a hint', resume: 'Resuming', restart: 'Starting' };

/** [mark, word]: off = red ring, busy = loader glyph, idle = dot. */
function stateOf(s: Status, last: string): ['off' | 'busy' | 'idle', string] {
  if (!s.available || !s.running) return ['off', 'Unavailable'];
  if (!s.ready) return ['busy', 'Starting'];
  return s.busy ? ['busy', VERB[last] ?? 'Working'] : ['idle', 'Idle'];
}
const Mark = ({ state }: { state: string }) =>
  state === 'busy' ? <Loader className="spin" aria-hidden="true" /> : <i className={`dot${state === 'off' ? ' dot-off' : ''}`} aria-hidden="true" />;

/** Mastery bin of a topic, as in the dashboard: never practised = hatch, then 0 / 1-19 / ... / 80-100. */
const bin = (t: TopicRow) => (!t.practised ? 'is-never' : t.mastery === 0 ? 'h0' : `h${Math.min(5, Math.floor(t.mastery / 20) + 1)}`);

/** The one New problem flow: coach's choice, or a topic (weakest practised first) and a level. */
function NewProblem({ boot, off, close, ask }: { boot: Boot; off: boolean; close(): void; ask(body: object): void }) {
  const [pick, setPick] = useState(false);
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState(0);
  const [all, setAll] = useState(false);
  const [stats, setStats] = useState<TopicRow[] | null>(null);
  useEffect(() => { api<{ topics: TopicRow[] }>('GET', 'stats').then((s) => setStats(s.topics), () => setStats([])); }, []);
  const order = boot.taxonomy.topicGroups.flatMap((g) => g.topics);
  const row = (t: string) => stats?.find((s) => s.topic === t) ?? { topic: t, mastery: 0, practised: false };
  const weakest = (stats ?? []).filter((t) => t.practised).sort((a, b) => a.mastery - b.mastery).slice(0, 5).map((t) => t.topic);
  const withProblems = order.filter((t) => boot.problems.some((p) => p.topic === t));
  const shown = all ? order : weakest.length ? weakest : withProblems.length ? withProblems : order.slice(0, 5);
  const choose = (t: string) => { setPick(true); setTopic(t); };
  return (
    <form className="newp" onSubmit={(e) => { e.preventDefault(); ask({ topic: pick ? topic : undefined, level: level || undefined }); close(); }}>
      <div className="popover-head"><Plus aria-hidden="true" /><b>New problem</b></div>
      <div className="seg seg-wide" role="group" aria-label="Who picks the topic">
        <button type="button" className={pick ? '' : 'is-on'} aria-pressed={!pick} autoFocus={!pick} onClick={() => setPick(false)}>Coach's choice</button>
        <button type="button" className={pick ? 'is-on' : ''} aria-pressed={pick} onClick={() => { setPick(true); if (!topic) setTopic(shown[0] ?? ''); }}>I'll pick</button>
      </div>
      {pick && (
        <div className="field-row">
          <span className="field-label">Topic</span>
          <div className="pick" role="group" aria-label="Topic">
            {shown.map((t) => {
              const r = row(t);
              return (
                <button key={t} type="button" className={`chip chip-pick${t === topic ? ' is-on' : ''}`} aria-pressed={t === topic} onClick={() => choose(t)}
                  data-tip={r.practised ? `${topicName(t)} · mastery ${r.mastery} of 100` : `${topicName(t)} · never practised`}>
                  <i className={`cell cell-mini ${bin(r)}`} aria-hidden="true">{r.practised ? r.mastery : ''}</i>{topicName(t)}
                </button>
              );
            })}
            {!all && <button type="button" className="chip chip-pick" onClick={() => setAll(true)}>All {order.length}</button>}
          </div>
          <span className="field-hint">{all ? 'in taxonomy order' : weakest.length ? 'weakest first' : 'topics with problems'} · the number is mastery</span>
        </div>
      )}
      <div className="field-row">
        <span className="field-label">Level</span>
        <div className="seg" role="group" aria-label="Level">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" className={`num${n === level ? ' is-on' : ''}`} aria-pressed={n === level} onClick={() => setLevel(n)}>{n || 'Auto'}</button>
          ))}
        </div>
      </div>
      <div className="popover-foot">
        <Button variant="ghost" onClick={close}>Cancel<Keys combo="Esc" /></Button>
        <Button type="submit" variant="primary" icon={Send} disabled={off || (pick && !topic)}>Ask the coach<Keys combo="Enter" /></Button>
      </div>
    </form>
  );
}

/** One terminal: the coach's pty (no tab) or a Claude tab's. All of them share one cell and stay mounted, so a switch keeps
 *  each screen and scroll. The ones behind are invisible, not display:none: xterm measures nothing in a box with no size,
 *  and this way every tab keeps the pane's size. */
function Term({ tab, open, shown, onTerm }: { tab?: string; open: boolean; shown: boolean; onTerm(id: string, t: Terminal | null): void }) {
  const host = useRef<HTMLDivElement>(null);
  const fit = useRef<FitAddon | null>(null);
  const termRef = useRef<Terminal | null>(null);

  // Fit the terminal to its host and tell the pty, once the size has stopped changing. Claude Code repaints its screen
  // on every resize and never re-wraps what has scrolled off (measured 2026-11-22): a resize per pixel of a drag, or
  // one at a width the window only passes through at launch, leaves wrongly wrapped text and fragments in the chat.
  const sent = useRef('');
  const settle = useRef(0);
  const refit = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const el = host.current;
      if (!el || !fit.current || !termRef.current || el.clientWidth < 50 || el.clientHeight < 50) return; // collapsed
      fit.current.fit();
      const size = `${termRef.current.cols}x${termRef.current.rows}`;
      if (size === sent.current) return;
      sent.current = size;
      send({ t: 'resize', tab, cols: termRef.current.cols, rows: termRef.current.rows });
    }, sent.current ? 150 : 500); // the first size starts the coach (the server waits for it): let a window that is still being maximised settle
  };

  useEffect(() => {
    let term: Terminal | null = null;
    let cleanup = () => {};
    let gone = false;
    // measure the terminal's cells with the real font, not a fallback that is swapped later
    const mono = token('--mono');
    document.fonts.load(`${token('--term-fs')} ${mono}`).catch(() => {}).then(() => {
      if (gone) return;
      term = new Terminal({
        fontSize: parseFloat(token('--term-fs')) || 12.5,
        lineHeight: 1.15, // about 19px rows at 12.5px, as the design draws the terminal (xterm multiplies the cell height, not the font size)
        fontFamily: mono, // no ligature addon: <= and == paint as typed
        cursorBlink: true,
        scrollback: 5000,
        theme: { background: token('--term-bg'), foreground: token('--term-ink'), cursor: token('--term-ink'), selectionBackground: token('--line-strong') },
      });
      const f = new FitAddon();
      term.loadAddon(f);
      term.open(host.current!);
      termRef.current = term;
      fit.current = f;
      term.onData((d) => send({ t: 'input', tab, d }));
      const t = term;
      const off = onMessage((msg) => {
        if (msg.t === 'ws-open') {
          send({ t: 'attach', tab }); // reconnected: the server replays the screen
          sent.current = ''; // a new server does not know the size yet
          refit();
        } else if (msg.tab === tab) { // the coach's messages carry no tab
          if (msg.t === 'term') t.write(msg.d);
          else if (msg.t === 'term-reset') t.reset();
        }
      });
      send({ t: 'attach', tab });
      const ro = new ResizeObserver(() => refit());
      ro.observe(host.current!);
      refit();
      onTerm(tab ?? 'coach', t);
      cleanup = () => { off(); ro.disconnect(); window.clearTimeout(settle.current); sent.current = ''; onTerm(tab ?? 'coach', null); };
    });
    return () => {
      gone = true;
      cleanup();
      term?.dispose();
      termRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (open) requestAnimationFrame(refit);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return <div className={`term-host${shown ? '' : ' is-behind'}`} aria-hidden={!shown || undefined} ref={host} data-tab={tab ?? 'coach'} />;
}

export function CoachDock({ ref, boot, problem, side, open, full, width, reviews, onToggle, onFull, onResize, onResizeTo, onResizeEnd, onReviews }: {
  ref?: React.Ref<DockHandle>; boot: Boot; problem: string | null; side: Side; open: boolean; full: boolean; width: number | null; reviews: boolean;
  onToggle(): void; onFull(): void; onResize(delta: number): void; onResizeTo(x: number): void; onResizeEnd(): void; onReviews(on: boolean): void;
}) {
  const aside = useRef<HTMLElement>(null);
  const firstOpen = useRef(true);
  const terms = useRef(new Map<string, Terminal>()); // by tab id; the coach's is 'coach'
  const want = useRef(''); // the tab whose terminal takes the keyboard once it exists and shows
  const [status, setStatus] = useState<Status>(boot.coach);
  const [last, setLast] = useState('');
  const [newOpen, setNewOpen] = useState(false);
  const [tabs, setTabs] = useState<TabInfo[]>(boot.tabs);
  const [active, setActive] = useStored('dock.tab', 'coach', (v) => typeof v === 'string');
  const current = active === 'advice' || active === 'visuals' || tabs.some((t) => t.id === active) ? active : 'coach';
  // Advice (2026-12-08): "New" while a card has changed since he last had the tab open
  const [adviceLatest, setAdviceLatest] = useState<string | null>(null);
  const [adviceSeen, setAdviceSeen] = useStored('advice.seen', 0, (v) => typeof v === 'number');
  const adviceNew = !!adviceLatest && Date.parse(adviceLatest) > adviceSeen && !(open && current === 'advice');
  useEffect(() => {
    if (open && current === 'advice' && adviceLatest) setAdviceSeen(Date.parse(adviceLatest));
  }, [open, current, adviceLatest]); // eslint-disable-line react-hooks/exhaustive-deps
  const adviceTip = adviceNew ? 'Advice: something new for you' : 'Advice: better ways and tricks for your problems';
  // Visuals (2026-12-12): "New" while the coach has drawn since he last had the tab open, and a toast with the way there
  const [visualsLatest, setVisualsLatest] = useState<VisualCard | null>(null);
  const [visualsSeen, setVisualsSeen] = useStored('visuals.seen', 0, (v) => typeof v === 'number');
  const visualsAt = visualsLatest ? Date.parse(visualsLatest.updated) : 0;
  const visualsNew = visualsAt > visualsSeen && !(open && current === 'visuals');
  useEffect(() => {
    if (open && current === 'visuals' && visualsAt) setVisualsSeen(visualsAt);
  }, [open, current, visualsAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const visualsTip = visualsNew ? 'Visuals: the coach drew something' : 'Visuals: what the coach drew for you';
  const show = useRef((_id: string) => {}); // from a toast, clicked later: the tab is shown whatever the dock is doing by then
  show.current = (id) => (open ? pick(id) : openOn(id));
  const visualsTold = useRef<number | null>(null); // the newest drawing's time at the last load; null before the first: what is there at launch is not news
  const onVisual = (card: VisualCard | null) => {
    const at = card ? Date.parse(card.updated) : 0;
    if (card && visualsTold.current !== null && at > visualsTold.current && !(open && current === 'visuals')) {
      toast({ tone: 'info', message: <>The coach drew <b>{card.title}</b></>, action: { label: 'Show', run: () => show.current('visuals') } });
    }
    visualsTold.current = at;
    setVisualsLatest(card);
  };
  useEffect(() => { // a button inside a drawing sent the coach a question: show the coach, or say where the answer will be
    const asked = () => (open ? pick('coach') : toast({ tone: 'info', message: 'Asked the coach', action: { label: 'Show', run: () => show.current('coach') } }));
    addEventListener('gym-asked-coach', asked);
    return () => removeEventListener('gym-asked-coach', asked);
  });

  // status is wanted while the terminal is still being set up, and in the collapsed rail
  useEffect(() => onMessage((msg) => {
    if (msg.t === 'coach') setStatus(msg);
    else if (msg.t === 'tabs') setTabs(msg.list);
  }), []);
  useEffect(() => { if (!status.busy && status.ready) setLast(''); }, [status.busy, status.ready]);

  /** Show a tab and give its terminal the keyboard (at once, or when a new tab's terminal exists). */
  const pick = (id: string) => {
    if (id === current) return void terms.current.get(id)?.focus();
    want.current = id;
    setActive(id);
  };
  /** From the collapsed rail: open the dock on that tab. */
  const openOn = (id: string) => {
    pick(id);
    onToggle();
  };
  const onTerm = (id: string, t: Terminal | null) => {
    if (!t) return void terms.current.delete(id);
    terms.current.set(id, t);
    if (want.current === id) { want.current = ''; t.focus(); }
  };
  useEffect(() => {
    const t = terms.current.get(current);
    if (t && want.current === current) { want.current = ''; t.focus(); }
    // a narrow dock scrolls the tab strip: keep the open tab in sight
    aside.current?.querySelector('.dock-ctab.is-on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [current, tabs.length]);
  // Ctrl+Tab and Ctrl+Shift+Tab move through the tabs, as in a browser; a collapsed dock opens first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      e.stopPropagation();
      if (!open) onToggle();
      const order = ['coach', 'advice', 'visuals', ...tabs.map((t) => t.id)];
      pick(order[(order.indexOf(current) + (e.shiftKey ? -1 : 1) + order.length) % order.length]);
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  });

  useEffect(() => {
    if (firstOpen.current) { firstOpen.current = false; return; } // launch: leave focus alone
    // the control that had focus just went away: move focus to its counterpart (not when Ctrl+J came from the editor)
    const a = document.activeElement;
    if (a && a !== document.body && !aside.current?.contains(a)) return;
    if (!open) aside.current?.querySelector<HTMLElement>('.dock-tab')?.focus();
    else if (terms.current.get(current)) terms.current.get(current)!.focus();
    else aside.current?.querySelector<HTMLElement>(current === 'advice' ? '.advice' : current === 'visuals' ? '.visuals' : '[data-action="dock-collapse"]')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const failed = (e: Error) => { toast({ tone: 'error', message: `Coach: ${e.message}` }); };
  const newTab = () => {
    const t = terms.current.get('coach'); // a new tab starts at the size the pane already has
    api<TabInfo>('POST', 'tabs', t ? { cols: t.cols, rows: t.rows } : {}).then((tab) => pick(tab.id), failed);
  };
  const closeTab = (id: string) => {
    const order = ['coach', ...tabs.map((t) => t.id)];
    const i = order.indexOf(id);
    api('POST', `tabs/${id}/close`).then(() => { if (current === id) pick(order[i + 1] ?? order[i - 1]); }, failed);
  };
  // every coach action brings the coach's tab forward
  const ask = (kind: string, body: object = {}) => { setLast(kind); setActive('coach'); return api<Status>('POST', `coach/${kind}`, body).then(setStatus, failed); };
  const restart = async () => {
    if (await confirmDialog({ title: 'Restart the coach?', body: 'This starts a fresh coach session. Resume brings the last conversation back.', confirmLabel: 'Restart', icon: RotateCw })) void ask('restart');
  };
  useImperativeHandle(ref, () => ({ hint: () => void ask('hint'), newProblem: () => setNewOpen(true) }));

  const [state, word] = stateOf(status, last);
  const left = side === 'left';
  const queued = status.pending?.length ? ` · queued: ${status.pending.join(', ')}` : '';
  const newPanel = (close: () => void) => <NewProblem boot={boot} off={!status.available} close={close} ask={(body) => void ask('new', body)} />;
  const newProps = { label: 'New problem', icon: Plus, tipKbd: SHORTCUTS.newProblem, panelLabel: 'New problem', open: newOpen, onOpenChange: setNewOpen };

  return (
    <aside ref={aside} className={`dock ${open ? 'is-open' : 'is-collapsed'}`} aria-label="Coach" data-state={state}
      style={open && width && !full ? { width } : undefined}>
      {open && <Divider label="Resize the coach" onDrag={(d) => onResize(left ? d : -d)} onDragTo={onResizeTo} onDragEnd={onResizeEnd} />}
      <div className="dock-panel" hidden={!open}>
        <header className="dock-head">
          <div className="dock-tabs" role="tablist" aria-label="Coach and Claude tabs" onWheel={(e) => { e.currentTarget.scrollLeft += e.deltaY; }}>
            <span className={`dock-ctab${current === 'coach' ? ' is-on' : ''}`}>
              <button type="button" role="tab" aria-selected={current === 'coach'} data-action="tab-coach" data-tip="The coach" data-kbd={SHORTCUTS.tabs} onClick={() => pick('coach')}>
                <BotMessageSquare aria-hidden="true" />Coach
              </button>
              <span className={`pill pill-${state}`} role="status" aria-label={`${word}${queued}`}><Mark state={state} /><span className="pill-word">{word}{queued}</span></span>
            </span>
            <span className={`dock-ctab${current === 'advice' ? ' is-on' : ''}`}>
              <button type="button" role="tab" aria-selected={current === 'advice'} aria-controls="advice-panel" data-action="tab-advice" data-tip={adviceTip} data-kbd={SHORTCUTS.tabs} onClick={() => pick('advice')}>
                <Sparkles aria-hidden="true" />Advice{adviceNew && <Chip className="advice-new">New</Chip>/* a word: the coach's Idle dot sits beside it */}
              </button>
            </span>
            <span className={`dock-ctab${current === 'visuals' ? ' is-on' : ''}`}>
              <button type="button" role="tab" aria-selected={current === 'visuals'} aria-controls="visuals-panel" data-action="tab-visuals" data-tip={visualsTip} data-kbd={SHORTCUTS.tabs} onClick={() => pick('visuals')}>
                <Shapes aria-hidden="true" />Visuals{visualsNew && <Chip className="advice-new">New</Chip>}
              </button>
            </span>
            {tabs.map((t) => (
              <span key={t.id} className={`dock-ctab${current === t.id ? ' is-on' : ''}`}>
                <button type="button" role="tab" aria-selected={current === t.id} data-tab={t.id} data-kbd={SHORTCUTS.tabs} onClick={() => pick(t.id)}
                  data-tip={t.live ? 'Claude Code on the app' : 'Claude Code ended: press Enter in it to open the chat again'}>{t.title}</button>
                <button type="button" className="dock-ctab-x" data-action="tab-close" aria-label={`Close ${t.title}`} data-tip={`Close ${t.title}`} onClick={() => closeTab(t.id)}><X aria-hidden="true" /></button>
              </span>
            ))}
          </div>
          <IconButton icon={Plus} label={tabs.length >= MAX_TABS ? `At most ${MAX_TABS} Claude tabs` : 'New Claude tab: Claude Code on the app'} data-action="tab-new"
            disabled={!status.available || tabs.length >= MAX_TABS} onClick={newTab} />
          <span className="dock-head-actions">
            <IconButton icon={History} label="Resume the last conversation" data-action="coach-resume" disabled={!status.available} onClick={() => void ask('resume')} />
            <IconButton icon={RotateCw} label="Restart the coach" data-action="coach-restart" disabled={!status.available} onClick={() => void restart()} />
            <IconButton icon={full ? Minimize2 : Maximize2} label={full ? 'Back to the split view' : 'Give the coach the whole window'} data-action="dock-full" aria-pressed={full} onClick={onFull} />
            <IconButton icon={left ? PanelLeftClose : PanelRightClose} label="Collapse" kbd={SHORTCUTS.dock} data-action="dock-collapse" onClick={onToggle} />
          </span>
        </header>
        <div className="dock-actions">
          <Button icon={Lightbulb} tip="Next hint for what you are working on: the open problem, or what you are discussing with the coach" tipKbd={SHORTCUTS.hint} disabled={!status.available} onClick={() => void ask('hint')}>Hint</Button>
          <Button icon={ScanSearch} tip="Review my last submission" disabled={!status.available} onClick={() => void ask('review')}>Review</Button>
          {open && <Popover {...newProps} align="end" tip="New problem">{newPanel}</Popover>}
        </div>
        {current !== 'coach' ? null : !status.available ? (
          <div className="dock-off">
            <BlockError icon={Unplug} title="The embedded terminal is not available" detail={status.reason}
              action={<Button size="sm" onClick={() => void ask('external')}>Open in a terminal</Button>} />
          </div>
        ) : !status.running && (
          <div className="dock-off">
            <BlockError icon={Unplug} title="The coach is not running" detail="Claude Code did not start."
              action={<Button size="sm" icon={RotateCw} onClick={() => void ask('restart')}>Restart</Button>} />
          </div>
        )}
        <div className="term-stack">
          {status.available && (
            <>
              <Term open={open} shown={current === 'coach'} onTerm={onTerm} />
              {tabs.map((t) => <Term key={t.id} tab={t.id} open={open} shown={current === t.id} onTerm={onTerm} />)}
            </>
          )}
          <Advice shown={current === 'advice'} problem={problem} onLatest={setAdviceLatest} onCoach={() => pick('coach')} />
          <Visuals shown={current === 'visuals'} onLatest={onVisual} onCoach={() => pick('coach')} />
        </div>
        <footer className="dock-foot">
          <Switch checked={reviews} onChange={onReviews} tip="The coach reviews every submission">Auto-review</Switch>
        </footer>
      </div>
      {!open && (
        <>
          <IconButton icon={left ? PanelLeftOpen : PanelRightOpen} label="Open the coach" kbd={SHORTCUTS.dock} data-action="dock-open" onClick={onToggle} />
          <button type="button" className={`dock-tab${current === 'coach' ? ' is-on' : ''}`} data-tip={`Coach · ${word}${queued} · open`} data-kbd={SHORTCUTS.dock}
            aria-label={`Coach, ${word}: open`} onClick={() => openOn('coach')}>
            <Mark state={state} /><span>Coach</span>
          </button>
          <button type="button" className={`dock-tab${current === 'advice' ? ' is-on' : ''}`} data-action="rail-advice" data-tip={`${adviceTip} · open`} data-kbd={SHORTCUTS.tabs}
            aria-label={`Advice${adviceNew ? ', something new' : ''}: open`} onClick={() => openOn('advice')}>
            <Sparkles aria-hidden="true" /><span>Advice{adviceNew && <> · <b className="advice-rail-new">new</b></>}</span>
          </button>
          <button type="button" className={`dock-tab${current === 'visuals' ? ' is-on' : ''}`} data-action="rail-visuals" data-tip={`${visualsTip} · open`} data-kbd={SHORTCUTS.tabs}
            aria-label={`Visuals${visualsNew ? ', something new' : ''}: open`} onClick={() => openOn('visuals')}>
            <Shapes aria-hidden="true" /><span>Visuals{visualsNew && <> · <b className="advice-rail-new">new</b></>}</span>
          </button>
          {tabs.map((t) => (
            <button key={t.id} type="button" className={`dock-tab${current === t.id ? ' is-on' : ''}`} data-tab={t.id} data-tip={`${t.title} · open`} data-kbd={SHORTCUTS.tabs}
              aria-label={`${t.title}: open`} onClick={() => openOn(t.id)}>
              <span>{t.title}</span>
            </button>
          ))}
          <IconButton icon={Plus} label={tabs.length >= MAX_TABS ? `At most ${MAX_TABS} Claude tabs` : 'New Claude tab: Claude Code on the app'} data-action="rail-tab-new"
            disabled={!status.available || tabs.length >= MAX_TABS} onClick={() => { onToggle(); newTab(); }} />
          <span className="dock-rail-sep" />
          <IconButton icon={Lightbulb} label="Hint" kbd={SHORTCUTS.hint} disabled={!status.available} onClick={() => void ask('hint')} />
          <IconButton icon={ScanSearch} label="Review my last submission" disabled={!status.available} onClick={() => void ask('review')} />
          <Popover {...newProps} iconOnly>{newPanel}</Popover>
        </>
      )}
    </aside>
  );
}
