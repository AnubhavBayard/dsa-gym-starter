import type React from 'react';
import { Loader, type LucideIcon } from './icons';

type Native = React.ComponentProps<'button'>; // includes `ref` (React 19)
export type ButtonVariant = 'primary' | 'ghost' | 'danger';

/** Keycaps for a shortcut: "Ctrl+Shift+Enter" paints Ctrl ⇧ ↵. Used inside buttons and tooltips. */
export function Keys({ combo }: { combo: string }) {
  const cap = (k: string) => ({ Shift: '⇧', Enter: '↵', Up: '↑', Down: '↓', Left: '←', Right: '→' })[k] ?? k;
  // "Ctrl++" would split badly; no shortcut in the app uses "+" as its key
  return <>{combo.split('+').map((k, i) => <kbd key={i} className="kbd">{cap(k)}</kbd>)}</>;
}

/** A text button. Default = raised with a strong line; `primary` (chalk, one per screen), `ghost`, `danger`.
 *  `kbd` shows keycaps inside it; `tip`/`tipKbd` feed the tooltip; `busy` swaps the icon for a turning loader. */
export function Button({ variant, size, icon: Icon, kbd, tip, tipKbd, busy, className, children, type = 'button', ...rest }: Native & {
  variant?: ButtonVariant; size?: 'sm' | 'lg'; icon?: LucideIcon; kbd?: string; tip?: string; tipKbd?: string; busy?: boolean;
}) {
  const cls = ['btn', variant && `btn-${variant}`, size && `btn-${size}`, busy && 'is-loading', className].filter(Boolean).join(' ');
  return (
    <button type={type} className={cls} data-tip={tip} data-kbd={tipKbd} aria-busy={busy || undefined} {...rest}>
      {busy ? <Loader className="spin" aria-hidden="true" /> : Icon && <Icon aria-hidden="true" />}
      {children}
      {kbd && <Keys combo={kbd} />}
    </button>
  );
}

/** An icon-only button. `label` is its accessible name and its tooltip; `kbd` adds a shortcut to the tooltip. */
export function IconButton({ icon: Icon, label, kbd, size, className, type = 'button', ...rest }: Native & {
  icon: LucideIcon; label: string; kbd?: string; size?: 'sm';
}) {
  return (
    <button type={type} className={['icon-btn', size && 'icon-btn-sm', className].filter(Boolean).join(' ')} aria-label={label} data-tip={label} data-kbd={kbd} {...rest}>
      <Icon aria-hidden="true" />
    </button>
  );
}
