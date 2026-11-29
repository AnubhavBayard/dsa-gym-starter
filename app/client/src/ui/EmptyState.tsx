import type React from 'react';
import { Button } from './Button';
import { CircleAlert, type LucideIcon } from './icons';

/** What a block shows when there is nothing yet: an icon, a short title, one line, and the way forward (one button). */
export function EmptyState({ icon: Icon, title, children, actions }: {
  icon?: LucideIcon; title: string; children?: React.ReactNode; actions?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      {Icon && <Icon className="empty-icon" aria-hidden="true" />}
      <h3 className="empty-title">{title}</h3>
      {children && <p className="empty-sub">{children}</p>}
      {actions}
    </div>
  );
}

/** Loading: flat grey bars at the final size. `widths` are the bar widths in % (default three lines). */
export function Skeleton({ widths = [38, 82, 64] }: { widths?: number[] }) {
  return (
    <div className="skeleton-block" role="status" aria-label="Loading">
      {widths.map((w, i) => <i key={i} className="skeleton" style={{ width: `${w}%` }} />)}
    </div>
  );
}

/** An error inside the block that failed: what failed, the last good time (or a `detail` line), and Retry (or any `action`). */
export function BlockError({ title, icon: Icon = CircleAlert, last, detail, onRetry, action }: {
  title: string; icon?: LucideIcon; last?: React.ReactNode; detail?: React.ReactNode; onRetry?: () => void; action?: React.ReactNode;
}) {
  return (
    <div className="block-error" role="alert">
      <Icon aria-hidden="true" />
      <div><b>{title}</b>{last ? <span>Last good: {last}</span> : detail && <span>{detail}</span>}</div>
      {onRetry && <Button size="sm" onClick={onRetry}>Retry</Button>}
      {action}
    </div>
  );
}
