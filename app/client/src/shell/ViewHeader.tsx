// Lets a page put its title, facts and actions into the shell's top bar, shown only while its view is active.
//   <ViewHeader view="practice" title="Find in Sorted" meta={<><Chip>Binary search</Chip><Chip><Level n={1} show="word" /></Chip></>}>
//     <Button icon={BookmarkPlus}>Save</Button>
//   </ViewHeader>
// Order in the bar: title, meta (chips), actions (children, pushed right), then the shell's timer, always last.
// Without a title the bar shows the view's name.
import type React from 'react';
import { createContext, useContext } from 'react';
import { createPortal } from 'react-dom';

export const HeaderSlots = createContext<Partial<Record<string, HTMLElement>>>({});

export function ViewHeader({ view, title, meta, children }: { view: string; title?: React.ReactNode; meta?: React.ReactNode; children?: React.ReactNode }) {
  const el = useContext(HeaderSlots)[view];
  if (!el) return null;
  return createPortal(
    <>
      {title !== undefined && <h1 className="topbar-title">{title}</h1>}
      {meta && <div className="topbar-meta">{meta}</div>}
      {children && <div className="topbar-actions">{children}</div>}
    </>,
    el,
  );
}
