// The Advice tab of the coach dock (owner, 2026-12-08): what the coach found better than his way, one card per
// problem, pinned first, then newest first. He can pin a card and hide one (owner, 2026-12-15): hiding never touches the
// file, the hidden cards wait under "Hidden" with a Restore, and a card the coach writes again comes back by itself. The coach writes gym/advice/<key>.md; the server sends a scored problem's card without its text
// for its first 5 minutes (shared/advice.ts), and this tab counts down to it. He talks about a card in the coach chat only.
import { useEffect, useRef, useState } from 'react';
import { api, onMessage } from '../api';
import { BlockError, Button, Chip, clock, dayTime, EmptyState, IconButton, Markdown, toast } from '../ui';
import { BotMessageSquare, ChevronRight, Eye, EyeOff, Lock, Undo2 } from '../ui/icons';
import { useStored } from '../util';
import { newestOf, PinButton, setPinned } from './CardTools';

export interface AdviceCard {
  key: string; title: string; problem: string | null; updated: string; pinned: boolean; parts: string[]; locked: boolean; unlockAt: string | null; text: string | null;
}
interface HiddenCard { key: string; title: string; problem: string | null }

/** Time left as a ring that empties over the whole lock (`whole` seconds, ADVICE_LOCK_MS sent by the server). */
function Ring({ left, whole }: { left: number; whole: number }) {
  const r = 15, c = 2 * Math.PI * r;
  return (
    <svg className="advice-ring" viewBox="0 0 36 36" aria-hidden="true">
      <circle className="advice-ring-track" cx="18" cy="18" r={r} />
      <circle className="advice-ring-left" cx="18" cy="18" r={r} strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, left / whole))} />
    </svg>
  );
}

const Parts = ({ parts }: { parts: string[] }) => <span className="advice-parts">{parts.map((p) => <Chip key={p}>{p}</Chip>)}</span>;

/** Whose card it is: the app problem's chip, or the name of a problem from outside the app. */
const Head = ({ card }: { card: AdviceCard }) => card.problem
  ? <Markdown className="advice-ref" text={'`' + card.problem + '`'} />
  : <><h3 className="advice-title">{card.title}</h3><Chip data-tip="From outside the app: coached, never scored">Not scored</Chip></>;

/** A locked card shows the names of its parts and a countdown; an open one folds to its head. His own click on a card is
 *  remembered; until then it is open while it is the open problem's card or the newest one. */
function Card({ card, now, whole, startOpen, changed }: { card: AdviceCard; now: number; whole: number; startOpen: boolean; changed(): void }) {
  const [choice, setChoice] = useStored<boolean | null>(`advice.open.${card.key}`, null, (v) => typeof v === 'boolean');
  const open = choice ?? startOpen;
  const hide = () => api('POST', `advice/${card.key}/hide`, {}).then(() => {
    changed();
    toast({
      tone: 'info', icon: EyeOff, timeout: 10000, message: <>Hidden: <b>{card.title}</b></>,
      action: { label: 'Undo', icon: Undo2, run: () => void restore(card.key, changed) },
    });
  }, (e) => toast({ tone: 'error', message: e.message }));
  const tools = (
    <span className="advice-tools">
      <PinButton pinned={card.pinned} onPin={() => void setPinned('advice', card.key, !card.pinned).then(changed)} />
      <IconButton size="sm" icon={EyeOff} label="Hide this card" onClick={(e) => { e.preventDefault(); void hide(); }} />
    </span>
  );
  if (card.locked) {
    const left = card.unlockAt ? Math.max(0, (Date.parse(card.unlockAt) - now) / 1000) : 0;
    return (
      <article className={`advice-card is-locked ${card.pinned ? 'is-pinned' : ''}`} data-key={card.key} aria-label={card.title}>
        <header className="advice-head"><Head card={card} />{tools}</header>
        <div className="advice-locked" role="timer" aria-label={`${card.parts.join(', ')}: opens in ${clock(left)}`}>
          <Ring left={left} whole={whole} />
          <Lock className="advice-lock" aria-hidden="true" />
          <div>
            <Parts parts={card.parts} />
            <span>Opens in <span className="num">{clock(left)}</span>, or when you solve it</span>
          </div>
        </div>
      </article>
    );
  }
  return (
    // the browser fires toggle for the open it was rendered with too: only his own clicks are remembered
    <details className={`advice-card ${card.pinned ? 'is-pinned' : ''}`} data-key={card.key} aria-label={card.title} open={open} onToggle={(e) => { if (e.currentTarget.open !== open) setChoice(e.currentTarget.open); }}>
      <summary className="advice-head">
        <ChevronRight className="fold-arrow" aria-hidden="true" /><Head card={card} />
        <time className="advice-time num" dateTime={card.updated}>{dayTime(card.updated)}</time>
        {tools}
      </summary>
      <Markdown className="advice-doc" text={(card.text ?? '').replace(/^# .*\n?/m, '')} />
    </details>
  );
}

const restore = (key: string, changed: () => void) => api('POST', `advice/${key}/restore`, {}).then(changed, (e) => toast({ tone: 'error', message: e.message }));

/** The cards he hid, by title, each with its way back. Not shown while there are none. */
const Hidden = ({ cards, changed }: { cards: HiddenCard[]; changed(): void }) => !cards.length ? null : (
  <details className="advice-hidden">
    <summary className="advice-hidden-head"><ChevronRight className="fold-arrow" aria-hidden="true" />Hidden <span className="count num">{cards.length}</span></summary>
    <ul>
      {cards.map((c) => (
        <li key={c.key} data-key={c.key}>
          <span className="advice-hidden-title">{c.title}</span>
          <Button size="sm" icon={Undo2} onClick={() => void restore(c.key, changed)}>Restore</Button>
        </li>
      ))}
    </ul>
  </details>
);

/** No card yet: the way to get one, then one dashed example of what a card holds (the house empty state). */
const Empty = ({ onCoach }: { onCoach(): void }) => (
  <>
    <EmptyState title="No advice yet" actions={<Button size="sm" icon={BotMessageSquare} onClick={onCoach}>Talk to the coach</Button>}>
      Share an approach with the coach: better ways and tricks show up here.
    </EmptyState>
    <article className="advice-card is-ghost" aria-label="Example, not saved">
      <header className="advice-head"><h3 className="advice-title">Two Sum</h3><Chip icon={Eye}>Example, not saved</Chip></header>
      <Parts parts={['Better way', 'Trick', 'Small upgrades']} />
    </article>
  </>
);

/** Always mounted (it keeps the tab's "New" mark current); `onLatest` gets the newest card's time. */
export function Advice({ shown, beside, problem, onLatest, onCoach }: { shown: boolean; /** Beside the chat, which keeps the keyboard. */ beside: boolean; problem: string | null; onLatest(updated: string | null): void; onCoach(): void }) {
  const [got, setGot] = useState<{ cards: AdviceCard[]; hidden: HiddenCard[]; lockMs: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const box = useRef<HTMLDivElement>(null);
  const shownOpen = useRef(new Set<string>()); // cards that started open stay open: nothing folds while he reads it
  const wasShown = useRef(shown);
  const latest = useRef(onLatest);
  latest.current = onLatest;

  const load = () => api<{ cards: AdviceCard[]; hidden: HiddenCard[]; lockMs: number }>('GET', 'advice').then((d) => {
    setNow(Date.now()); // the countdown starts from now, not from when this panel mounted
    setGot(d);
    setFailed(null);
    latest.current(newestOf(d.cards)?.updated ?? null);
  }, (e) => setFailed(e.message));
  useEffect(() => {
    void load();
    // 'data': a solve or a give-up opens a locked card at once
    return onMessage((msg) => { if (msg.t === 'ws-open' || (msg.t === 'changed' && msg.what?.some((w: string) => w === 'advice' || w === 'data'))) void load(); });
  }, []);

  // a locked card counts down each second and opens when its time comes
  const cards = got?.cards;
  const next = cards?.filter((c) => c.locked && c.unlockAt).map((c) => Date.parse(c.unlockAt!)).sort((a, b) => a - b)[0];
  useEffect(() => {
    if (next === undefined) return;
    const t = window.setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= next) void load();
    }, 1000);
    return () => window.clearInterval(t);
  }, [next]);

  useEffect(() => { // the keyboard follows a switch to this tab (not at launch)
    if (shown && !beside && !wasShown.current) box.current?.focus({ preventScroll: true });
    wasShown.current = shown;
  }, [shown]);

  // pinned first, then the open problem's card, then newest first as sent; it and the newest card he can read start open, the rest folded
  const list = cards && [...cards.filter((c) => c.pinned), ...cards.filter((c) => !c.pinned && c.key === problem), ...cards.filter((c) => !c.pinned && c.key !== problem)];
  const newest = cards && newestOf(cards.filter((c) => !c.locked))?.key;
  for (const k of [problem, newest]) if (k && cards?.some((c) => c.key === k && !c.locked)) shownOpen.current.add(k);
  return (
    <div ref={box} id="advice-panel" role="tabpanel" className="advice" hidden={!shown} tabIndex={-1} aria-label="Advice">
      {failed ? <BlockError title="Could not load the advice" detail={failed} onRetry={() => void load()} />
        : list && !list.length && !got?.hidden.length ? <Empty onCoach={onCoach} />
        : (
          <>
            {list?.map((c) => <Card key={c.key} card={c} now={now} whole={got!.lockMs / 1000} startOpen={c.key === problem || shownOpen.current.has(c.key)} changed={() => void load()} />)}
            <Hidden cards={got?.hidden ?? []} changed={() => void load()} />
          </>
        )}
    </div>
  );
}
