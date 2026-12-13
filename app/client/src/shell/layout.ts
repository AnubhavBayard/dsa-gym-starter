// Pane sizes (this is the app's useLayout): usePane(key, default) works like useState and is remembered in localStorage; "Reset layout" puts every one back to its default.
// The coach dock's open/collapsed state is NOT here: it is session-only (open on every launch).
import { useEffect } from 'react';
import { useStored } from '../util';

const RESET = 'gym:layout-reset';
const PREFIX = 'pane.'; // every usePane key is stored under this prefix, so a reset can find them all

/** Like useStored (with its guard for what is read back), and the value returns to `initial` when resetLayout() runs. */
export function usePane<T>(key: string, initial: T, ok?: (v: unknown) => boolean): ReturnType<typeof useStored<T>> {
  const [value, set] = useStored(PREFIX + key, initial, ok);
  useEffect(() => {
    const reset = () => set(initial);
    addEventListener(RESET, reset);
    return () => removeEventListener(RESET, reset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, set]);
  return [value, set];
}

/** Every pane back to its default: mounted panes through the event, panes of views not mounted by dropping their stored size. */
export const resetLayout = () => {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {
    /* storage blocked: only the mounted panes reset */
  }
  dispatchEvent(new Event(RESET));
};

/** Which side of the main view the dock is on (owner, 2026-12-10: "notes section to the right ... the claude window readjusts"). */
export type Side = 'left' | 'right';
export const isSide = (v: unknown) => v === 'left' || v === 'right';
export const DOCK = { key: 'gym.dockW', min: 360 }; // min = --dock-min in tokens.css; no stored width = the design's --dock-w
const px = (name: string) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0;
/** The widest the dock may be in a window this wide: the main view keeps --main-min beside the rail.
 *  shell.css applies the same limit live (.dock.is-open max-width) when the window shrinks without a re-render. */
export const dockMax = () => Math.max(DOCK.min, innerWidth - px('--rail-w') - px('--main-min'));
export const isSize = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));
/** Where the dock's divider is (client x) decides the layout: past half of the main view's floor the main view closes
 *  and the coach has the window; past half of the dock's own floor the dock collapses to its rail; else a width. */
export function dockAt(x: number, side: Side = 'right'): 'full' | 'collapsed' | number {
  const w = side === 'right' ? innerWidth - x : x - px('--rail-w'); // the dock's width with its divider at x
  if (innerWidth - px('--rail-w') - w < px('--main-min') / 2) return 'full';
  if (w < DOCK.min / 2) return 'collapsed';
  return clamp(Math.round(w), DOCK.min, dockMax());
}
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
