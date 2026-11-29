import type React from 'react';
import { useStored } from '../util';
import { ChevronRight } from './icons';

/** A titled panel that folds to its heading (a chevron and a count). The open state is remembered per block. */
export function Section({ id, title, count, aside, defaultOpen = true, className, children }: {
  id: string; title: string; count?: number | string; aside?: React.ReactNode; defaultOpen?: boolean; className?: string; children: React.ReactNode;
}) {
  const [open, setOpen] = useStored(`sec.${id}`, defaultOpen);
  return (
    <section className={`sec panel ${className ?? ''}`}>
      <div className="sec-head">
        <h2>
          <button type="button" className="sec-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            <ChevronRight className="fold-arrow" aria-hidden="true" />{title}
            {count !== undefined && <span className="count num">{count}</span>}
          </button>
        </h2>
        <span className="space" />
        {open && aside}
      </div>
      {open && <div className="sec-body">{children}</div>}
    </section>
  );
}
