// One tooltip for the whole app. Any element with `data-tip="Practice"` (and optionally `data-kbd="Ctrl+1"`)
// gets it on hover (after 400 ms) and on keyboard focus. Button and IconButton set these for you.
// Tooltips repeat or explain; they never carry the only copy of essential information. No native `title` tooltips.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Keys } from './Button';

interface Tip { text: string; kbd?: string; rect: DOMRect }

/** Places a floating box below `rect`, or above it near the bottom edge, kept inside the window. */
export function placeFloating(el: HTMLElement, rect: DOMRect, gap = 8) {
  const w = el.offsetWidth, h = el.offsetHeight;
  const left = Math.max(gap, Math.min(innerWidth - w - gap, rect.left + rect.width / 2 - w / 2));
  const top = rect.bottom + gap + h > innerHeight ? Math.max(gap, rect.top - gap - h) : rect.bottom + gap;
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

export function TooltipHost() {
  const [tip, setTip] = useState<Tip | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer = 0;
    let shortcut = false; // the last key was a Ctrl/Alt/Meta shortcut: focus it moves (Ctrl+J to the coach tab) gets no tooltip
    const hide = () => { clearTimeout(timer); setTip(null); };
    const key = (e: KeyboardEvent) => { shortcut = e.ctrlKey || e.altKey || e.metaKey; hide(); };
    const over = (e: Event) => {
      clearTimeout(timer);
      const el = (e.target as Element).closest?.('[data-tip]') as HTMLElement | null;
      if (!el?.dataset.tip || (e.type === 'focusin' && (shortcut || !el.matches(':focus-visible')))) return setTip(null);
      const show = () => el.isConnected && setTip({ text: el.dataset.tip!, kbd: el.dataset.kbd, rect: el.getBoundingClientRect() });
      timer = window.setTimeout(show, e.type === 'focusin' ? 0 : 400);
    };
    document.addEventListener('pointerover', over);
    document.addEventListener('focusin', over);
    document.addEventListener('pointerdown', hide, true);
    window.addEventListener('keydown', key, true); // on window: the app shortcuts stop the event there (capture), and listeners on the same target still run
    document.addEventListener('scroll', hide, true);
    return () => {
      hide();
      document.removeEventListener('pointerover', over);
      document.removeEventListener('focusin', over);
      document.removeEventListener('pointerdown', hide, true);
      window.removeEventListener('keydown', key, true);
      document.removeEventListener('scroll', hide, true);
    };
  }, []);
  useLayoutEffect(() => { if (box.current && tip) placeFloating(box.current, tip.rect); }, [tip]);
  if (!tip) return null;
  return (
    <div className="tooltip" role="tooltip" ref={box}>
      <span>{tip.text}</span>{tip.kbd && <span className="tip-keys"><Keys combo={tip.kbd} /></span>}
    </div>
  );
}
