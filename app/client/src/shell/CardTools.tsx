// What the Visuals and Advice cards share (2026-12-15): the pin button, the request that pins, and the newest card.
// The lists come pinned first, so the newest card (the "New" mark, which card starts open) is no longer the first one.
import { api } from '../api';
import { IconButton, toast } from '../ui';
import { Pin } from '../ui/icons';

/** Asks the server to pin or unpin; says so in a toast when it cannot. Resolves when the list should be fetched again. */
export const setPinned = (tab: 'visuals' | 'advice', key: string, pinned: boolean) =>
  api('POST', `${tab}/${key}/pin`, { pinned }).catch((e) => void toast({ tone: 'error', message: e.message }));

/** For a card's head, which is a <summary>: a click here is not a click on the fold. A pinned card's pin is filled. */
export const PinButton = ({ pinned, onPin }: { pinned: boolean; onPin(): void }) => (
  <IconButton size="sm" className={pinned ? 'card-pin is-on' : 'card-pin'} icon={Pin} label={pinned ? 'Unpin' : 'Pin to the top'} onClick={(e) => { e.preventDefault(); onPin(); }} />
);

export const newestOf = <T extends { updated: string }>(cards: T[]): T | null => cards.reduce<T | null>((a, c) => (!a || c.updated > a.updated ? c : a), null);
