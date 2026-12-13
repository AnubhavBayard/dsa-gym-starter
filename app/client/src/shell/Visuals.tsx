// The Visuals tab of the coach dock (owner, 2026-12-12): what the coach drew for him, one read-only card per subject,
// newest first. The coach writes gym/visuals/<key>.md (a title, a line or two, ```visual blocks); <Markdown> draws them.
// He talks about a drawing in the coach chat, or with the buttons the coach put into it.
import { useEffect, useRef, useState } from 'react';
import { api, onMessage } from '../api';
import { BlockError, Button, Chip, dayTime, EmptyState, Markdown } from '../ui';
import { BotMessageSquare, ChevronRight, Eye } from '../ui/icons';
import { useStored } from '../util';

export interface VisualCard { key: string; title: string; updated: string; text: string }

// What the empty tab shows: a real drawing he can step through, marked as an example.
const EXAMPLE = `\`\`\`visual
root = Visual("Binary search for 7", [steps])
a = [1, 3, 4, 5, 7, 8, 9]
steps = Steps([s0, s1, s2, s3])
s0 = Step("Start: the whole array is in play", [Arr(a, {lo: 0, hi: 6})])
s1 = Step("a[3] is 5, smaller than 7: lo = mid + 1", [Arr(a, {lo: 4, mid: 3, hi: 6}, {now: [3], off: [0, 1, 2, 3]})])
s2 = Step("a[5] is 8, bigger than 7: hi = mid - 1", [Arr(a, {lo: 4, mid: 5, hi: 4}, {now: [5], off: [0, 1, 2, 3, 5, 6]})])
s3 = Step("a[4] is 7: found, return 4", [Arr(a, {lo: 4, mid: 4, hi: 4}, {good: [4], off: [0, 1, 2, 3, 5, 6]})])
\`\`\``;

/** A card folds to its head. His own click is remembered; until then the newest card is open. */
function Card({ card, startOpen, draw }: { card: VisualCard; startOpen: boolean; draw: boolean }) {
  const [choice, setChoice] = useStored<boolean | null>(`visuals.open.${card.key}`, null, (v) => typeof v === 'boolean');
  const open = choice ?? startOpen;
  return (
    // the browser fires toggle for the open it was rendered with too: only his own clicks are remembered
    <details className="visuals-card" data-key={card.key} aria-label={card.title} open={open} onToggle={(e) => { if (e.currentTarget.open !== open) setChoice(e.currentTarget.open); }}>
      <summary className="visuals-head">
        <ChevronRight className="fold-arrow" aria-hidden="true" /><h3 className="visuals-title">{card.title}</h3>
        <time className="visuals-time num" dateTime={card.updated}>{dayTime(card.updated)}</time>
      </summary>
      {draw && open && <Markdown className="visuals-doc" text={card.text.replace(/^# .*\n?/m, '')} />}
    </details>
  );
}

/** Always mounted (it keeps the tab's "New" mark current); `onLatest` gets the newest card. Nothing is drawn until the
 *  tab has been shown once, so the drawing code is not loaded for a tab he never opens. */
export function Visuals({ shown, onLatest, onCoach }: { shown: boolean; onLatest(card: VisualCard | null): void; onCoach(): void }) {
  const [cards, setCards] = useState<VisualCard[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [draw, setDraw] = useState(shown);
  const box = useRef<HTMLDivElement>(null);
  const opened = useRef(new Set<string>()); // a card that started open stays open: nothing folds while he reads it
  const wasShown = useRef(shown);
  const latest = useRef(onLatest);
  latest.current = onLatest;

  const load = () => api<{ cards: VisualCard[] }>('GET', 'visuals').then((d) => {
    setCards(d.cards);
    setFailed(null);
    latest.current(d.cards[0] ?? null);
  }, (e) => setFailed(e.message));
  useEffect(() => {
    void load();
    return onMessage((msg) => { if (msg.t === 'ws-open' || (msg.t === 'changed' && msg.what?.includes('visuals'))) void load(); });
  }, []);

  useEffect(() => { // the keyboard follows a switch to this tab (not at launch)
    if (shown) setDraw(true);
    if (shown && !wasShown.current) box.current?.focus({ preventScroll: true });
    wasShown.current = shown;
  }, [shown]);

  if (cards?.[0]) opened.current.add(cards[0].key);
  return (
    <div ref={box} id="visuals-panel" role="tabpanel" className="visuals" hidden={!shown} tabIndex={-1} aria-label="Visuals">
      {failed ? <BlockError title="Could not load the drawings" detail={failed} onRetry={() => void load()} />
        : cards && !cards.length ? (
          <>
            <EmptyState title="No drawings yet" actions={<Button size="sm" icon={BotMessageSquare} onClick={onCoach}>Talk to the coach</Button>}>
              Ask the coach to show you something: a trace of your code, an idea step by step.
            </EmptyState>
            <article className="visuals-card is-ghost" aria-label="Example, not saved">
              <header className="visuals-head"><h3 className="visuals-title">What a drawing looks like</h3><Chip icon={Eye}>Example, not saved</Chip></header>
              {draw && <Markdown className="visuals-doc" text={EXAMPLE} />}
            </article>
          </>
        ) : cards?.map((c) => <Card key={c.key} card={c} startOpen={opened.current.has(c.key)} draw={draw} />)}
    </div>
  );
}
