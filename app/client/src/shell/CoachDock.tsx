// The coach dock: Claude Code in an xterm.js terminal, on the right of every view. The pty lives in the
// server, so a reload re-attaches. Collapsing leaves a 44px rail that never vanishes; the terminal stays mounted
// (its screen survives). State is a shape and a word: idle = grey dot, busy = turning loader + verb, unavailable = red ring.
import { FitAddon } from '@xterm/addon-fit';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import type React from 'react';
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { api, onMessage, send } from '../api';
import type { Boot } from '../App';
import { BlockError, Button, confirmDialog, IconButton, Keys, Popover, Switch, toast, topicName } from '../ui';
import {
  BotMessageSquare, History, Lightbulb, Loader, Maximize2, Minimize2, PanelRightClose, PanelRightOpen, Plus, RotateCw, ScanSearch, Send, Unplug,
} from '../ui/icons';
import { Divider } from '../util';
import { SHORTCUTS } from './shortcuts';

interface Status { available: boolean; running?: boolean; ready?: boolean; busy: boolean; pending?: string[]; reason?: string }
interface TopicRow { topic: string; mastery: number; practised: boolean }
export interface DockHandle { hint(): void; newProblem(): void }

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

export function CoachDock({ ref, boot, open, full, width, reviews, onToggle, onFull, onResize, onResizeTo, onResizeEnd, onReviews }: {
  ref?: React.Ref<DockHandle>; boot: Boot; open: boolean; full: boolean; width: number | null; reviews: boolean;
  onToggle(): void; onFull(): void; onResize(delta: number): void; onResizeTo(x: number): void; onResizeEnd(): void; onReviews(on: boolean): void;
}) {
  const aside = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const firstOpen = useRef(true);
  const fit = useRef<FitAddon | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const [status, setStatus] = useState<Status>(boot.coach);
  const [last, setLast] = useState('');
  const [newOpen, setNewOpen] = useState(false);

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
      send({ t: 'resize', cols: termRef.current.cols, rows: termRef.current.rows });
    }, sent.current ? 150 : 500); // the first size starts the coach (the server waits for it): let a window that is still being maximised settle
  };

  useEffect(() => {
    if (!status.available) return;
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
      term.onData((d) => send({ t: 'input', d }));
      const t = term;
      const off = onMessage((msg) => {
        if (msg.t === 'term') t.write(msg.d);
        else if (msg.t === 'term-reset') t.reset();
        else if (msg.t === 'ws-open') {
          send({ t: 'attach' }); // reconnected: the server replays the screen
          sent.current = ''; // a new server does not know the size yet
          refit();
        }
      });
      send({ t: 'attach' });
      const ro = new ResizeObserver(() => refit());
      ro.observe(host.current!);
      refit();
      cleanup = () => { off(); ro.disconnect(); window.clearTimeout(settle.current); sent.current = ''; };
    });
    return () => {
      gone = true;
      cleanup();
      term?.dispose();
      termRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.available]);

  // status is wanted while the terminal is still being set up, and in the collapsed rail
  useEffect(() => onMessage((msg) => { if (msg.t === 'coach') setStatus(msg); }), []);
  useEffect(() => { if (!status.busy && status.ready) setLast(''); }, [status.busy, status.ready]);

  useEffect(() => {
    if (open) requestAnimationFrame(refit);
    if (firstOpen.current) { firstOpen.current = false; return; } // launch: leave focus alone
    // the control that had focus just went away: move focus to its counterpart (not when Ctrl+J came from the editor)
    const a = document.activeElement;
    if (a && a !== document.body && !aside.current?.contains(a)) return;
    if (!open) aside.current?.querySelector<HTMLElement>('.dock-tab')?.focus();
    else if (termRef.current) termRef.current.focus();
    else aside.current?.querySelector<HTMLElement>('[data-action="dock-collapse"]')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const failed = (e: Error) => { toast({ tone: 'error', message: `Coach: ${e.message}` }); };
  const ask = (kind: string, body: object = {}) => { setLast(kind); return api<Status>('POST', `coach/${kind}`, body).then(setStatus, failed); };
  const restart = async () => {
    if (await confirmDialog({ title: 'Restart the coach?', body: 'This starts a fresh coach session. Resume brings the last conversation back.', confirmLabel: 'Restart', icon: RotateCw })) void ask('restart');
  };
  useImperativeHandle(ref, () => ({ hint: () => void ask('hint'), newProblem: () => setNewOpen(true) }));

  const [state, word] = stateOf(status, last);
  const queued = status.pending?.length ? ` · queued: ${status.pending.join(', ')}` : '';
  const newPanel = (close: () => void) => <NewProblem boot={boot} off={!status.available} close={close} ask={(body) => void ask('new', body)} />;
  const newProps = { label: 'New problem', icon: Plus, tipKbd: SHORTCUTS.newProblem, panelLabel: 'New problem', open: newOpen, onOpenChange: setNewOpen };

  return (
    <aside ref={aside} className={`dock ${open ? 'is-open' : 'is-collapsed'}`} aria-label="Coach" data-state={state}
      style={open && width && !full ? { width } : undefined}>
      {open && <Divider label="Resize the coach" onDrag={(d) => onResize(-d)} onDragTo={onResizeTo} onDragEnd={onResizeEnd} />}
      <div className="dock-panel" hidden={!open}>
        <header className="dock-head">
          <BotMessageSquare aria-hidden="true" />
          <b className="dock-name">Coach</b>
          <span className={`pill pill-${state}`} role="status"><Mark state={state} />{word}{queued}</span>
          <span className="dock-head-actions">
            <IconButton icon={History} label="Resume the last conversation" data-action="coach-resume" disabled={!status.available} onClick={() => void ask('resume')} />
            <IconButton icon={RotateCw} label="Restart the coach" data-action="coach-restart" disabled={!status.available} onClick={() => void restart()} />
            <IconButton icon={full ? Minimize2 : Maximize2} label={full ? 'Back to the split view' : 'Give the coach the whole window'} data-action="dock-full" aria-pressed={full} onClick={onFull} />
            <IconButton icon={PanelRightClose} label="Collapse" kbd={SHORTCUTS.dock} data-action="dock-collapse" onClick={onToggle} />
          </span>
        </header>
        <div className="dock-actions">
          <Button icon={Lightbulb} tip="Next hint for what you are working on: the open problem, or what you are discussing with the coach" tipKbd={SHORTCUTS.hint} disabled={!status.available} onClick={() => void ask('hint')}>Hint</Button>
          <Button icon={ScanSearch} tip="Review my last submission" disabled={!status.available} onClick={() => void ask('review')}>Review</Button>
          {open && <Popover {...newProps} align="end" tip="New problem">{newPanel}</Popover>}
        </div>
        {!status.available ? (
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
        {status.available && <div className="term-host" ref={host} />}
        <footer className="dock-foot">
          <Switch checked={reviews} onChange={onReviews} tip="The coach reviews every submission">Auto-review</Switch>
        </footer>
      </div>
      {!open && (
        <>
          <IconButton icon={PanelRightOpen} label="Open the coach" kbd={SHORTCUTS.dock} data-action="dock-open" onClick={onToggle} />
          <button type="button" className="dock-tab" data-tip={`Coach · ${word}${queued} · open`} data-kbd={SHORTCUTS.dock}
            aria-label={`Coach, ${word}: open`} onClick={onToggle}>
            <Mark state={state} /><span>Coach</span>
          </button>
          <span className="dock-rail-sep" />
          <IconButton icon={Lightbulb} label="Hint" kbd={SHORTCUTS.hint} disabled={!status.available} onClick={() => void ask('hint')} />
          <IconButton icon={ScanSearch} label="Review my last submission" disabled={!status.available} onClick={() => void ask('review')} />
          <Popover {...newProps} iconOnly>{newPanel}</Popover>
        </>
      )}
    </aside>
  );
}
