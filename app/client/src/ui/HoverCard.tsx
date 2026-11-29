// A hover card for heat-map cells (and any grid of small marks): one floating card per grid, not one per cell.
//   <HoverCard render={(key) => <><b>{day}</b> · {count} submissions</>}>
//     <div className="cal">{days.map((d) => <i key={d} className="cell h2" data-card={d} tabIndex={0} aria-label={`${d}: 3 submissions`} />)}</div>
//   </HoverCard>
// Shows on hover and on keyboard focus of any descendant with `data-card`; hides on leave, blur, scroll or Esc.
// The card repeats what the cell's number, legend or aria-label already says: never the only carrier of a value.
import type React from 'react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { placeFloating } from './Tooltip';

export function HoverCard({ render, children }: { render(key: string): React.ReactNode | null; children: React.ReactNode }) {
  const [at, setAt] = useState<{ key: string; rect: DOMRect } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const show = (t: EventTarget, focus = false) => {
    const el = (t as Element).closest?.('[data-card]') as HTMLElement | null;
    if (!el || (focus && !el.matches(':focus-visible'))) return setAt(null);
    setAt({ key: el.dataset.card!, rect: el.getBoundingClientRect() });
  };
  useLayoutEffect(() => { if (box.current && at) placeFloating(box.current, at.rect); }, [at]);
  useEffect(() => {
    if (!at) return;
    const hide = () => setAt(null);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    addEventListener('scroll', hide, true);
    addEventListener('keydown', esc, true);
    return () => { removeEventListener('scroll', hide, true); removeEventListener('keydown', esc, true); };
  }, [at]);
  const content = at && render(at.key);
  return (
    <div className="hovercard-host" onPointerOver={(e) => show(e.target)} onPointerLeave={() => setAt(null)}
      onFocus={(e) => show(e.target, true)} onBlur={() => setAt(null)}>
      {children}
      {content && createPortal(<div className="tooltip hovercard" role="tooltip" ref={box}>{content}</div>, document.body)}
    </div>
  );
}
