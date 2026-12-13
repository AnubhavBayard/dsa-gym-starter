// The Advice tab of the coach dock (owner, 2026-12-08): what the coach found better than his way, one read-only card per
// problem, newest first. The coach writes gym/advice/<key>.md; the server sends a scored problem's card without its text
// for its first 5 minutes (shared/advice.ts), and this tab counts down to it. He talks about a card in the coach chat only.
import { useEffect, useRef, useState } from 'react';
import { api, onMessage } from '../api';
import { BlockError, Button, Chip, clock, dayTime, EmptyState, Markdown } from '../ui';
import { BotMessageSquare, ChevronRight, Eye, Lock } from '../ui/icons';
import { useStored } from '../util';

export interface AdviceCard {
  key: string; title: string; problem: string | null; updated: string; parts: string[]; locked: boolean; unlockAt: string | null; text: string | null;
}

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
function Card({ card, now, whole, startOpen }: { card: AdviceCard; now: number; whole: number; startOpen: boolean }) {
  const [choice, setChoice] = useStored<boolean | null>(`advice.open.${card.key}`, null, (v) => typeof v === 'boolean');
  const open = choice ?? startOpen;
  if (card.locked) {
    const left = card.unlockAt ? Math.max(0, (Date.parse(card.unlockAt) - now) / 1000) : 0;
    return (
      <article className="advice-card is-locked" data-key={card.key} aria-label={card.title}>
        <header className="advice-head"><Head card={card} /></header>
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
    <details className="advice-card" data-key={card.key} aria-label={card.title} open={open} onToggle={(e) => { if (e.currentTarget.open !== open) setChoice(e.currentTarget.open); }}>
      <summary className="advice-head">
        <ChevronRight className="fold-arrow" aria-hidden="true" /><Head card={card} />
        <time className="advice-time num" dateTime={card.updated}>{dayTime(card.updated)}</time>
      </summary>
      <Markdown className="advice-doc" text={(card.text ?? '').replace(/^# .*\n?/m, '')} />
    </details>
  );
}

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
export function Advice({ shown, problem, onLatest, onCoach }: { shown: boolean; problem: string | null; onLatest(updated: string | null): void; onCoach(): void }) {
  const [got, setGot] = useState<{ cards: AdviceCard[]; lockMs: number } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const box = useRef<HTMLDivElement>(null);
  const shownOpen = useRef(new Set<string>()); // cards that started open stay open: nothing folds while he reads it
  const wasShown = useRef(shown);
  const latest = useRef(onLatest);
  latest.current = onLatest;

  const load = () => api<{ cards: AdviceCard[]; lockMs: number }>('GET', 'advice').then((d) => {
    setNow(Date.now()); // the countdown starts from now, not from when this panel mounted
    setGot(d);
    setFailed(null);
    latest.current(d.cards[0]?.updated ?? null);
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
    if (shown && !wasShown.current) box.current?.focus({ preventScroll: true });
    wasShown.current = shown;
  }, [shown]);

  // the open problem's card first, then newest first as sent; it and the newest card he can read start open, the rest folded
  const list = cards && [...cards.filter((c) => c.key === problem), ...cards.filter((c) => c.key !== problem)];
  const newest = cards?.find((c) => !c.locked)?.key;
  for (const k of [problem, newest]) if (k && cards?.some((c) => c.key === k && !c.locked)) shownOpen.current.add(k);
  return (
    <div ref={box} id="advice-panel" role="tabpanel" className="advice" hidden={!shown} tabIndex={-1} aria-label="Advice">
      {failed ? <BlockError title="Could not load the advice" detail={failed} onRetry={() => void load()} />
        : list && !list.length ? <Empty onCoach={onCoach} />
        : list?.map((c) => <Card key={c.key} card={c} now={now} whole={got!.lockMs / 1000} startOpen={c.key === problem || shownOpen.current.has(c.key)} />)}
    </div>
  );
}
