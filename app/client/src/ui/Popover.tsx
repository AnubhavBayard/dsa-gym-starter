// A button that opens a floating panel, and a Menu built on it.
//   <Popover label="New problem" icon={Plus} align="end">{(close) => <form>…</form>}</Popover>
//   <Menu label="More" icon={Ellipsis} iconOnly items={[{ label: 'Move up', disabled: first, onSelect: up }, { label: 'Delete', danger: true, onSelect: remove }]} />
// `iconOnly` shows an IconButton (label = its name and tooltip). Near a bottom edge pass `up`.
// Closes on Esc, on a click outside, when focus leaves it, or when `close()` is called; Esc returns focus to the button.
// `open` + `onOpenChange` make it controlled (e.g. opened by a shortcut).
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Button, type ButtonVariant, IconButton } from './Button';
import { ChevronDown, type LucideIcon } from './icons';

export function Popover({ label, icon, iconOnly, variant, size, align = 'start', up, tip, tipKbd, panelLabel, className, open: shown, onOpenChange, children }: {
  label: React.ReactNode; icon?: LucideIcon; iconOnly?: boolean; variant?: ButtonVariant; size?: 'sm'; align?: 'start' | 'end'; up?: boolean;
  tip?: string; tipKbd?: string; panelLabel?: string; className?: string; open?: boolean; onOpenChange?(open: boolean): void;
  children: (close: () => void) => React.ReactNode;
}) {
  const [inner, setInner] = useState(false);
  const open = shown ?? inner;
  const setOpen = (v: boolean) => { if (shown === undefined) setInner(v); onOpenChange?.(v); };
  const wrap = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const latest = useRef(setOpen);
  latest.current = setOpen;
  const close = () => { setOpen(false); button.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) latest.current(false); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);
  const menu = panelLabel === 'menu';
  return (
    <span className={`pop-wrap ${className ?? ''}`} ref={wrap} onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); close(); } }}
      onBlur={(e) => { if (open && e.relatedTarget && !wrap.current?.contains(e.relatedTarget as Node)) setOpen(false); /* null: a click, handled by `outside` */ }}>
      {iconOnly && icon ? (
        <IconButton ref={button} icon={icon} label={String(label)} kbd={tipKbd} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)} />
      ) : (
        <Button ref={button} icon={icon} variant={variant} size={size} tip={tip} tipKbd={tipKbd} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)}>
          {label}<ChevronDown className="i-end" aria-hidden="true" />
        </Button>
      )}
      {open && (
        <div className={`popover ${align} ${up ? 'up' : ''} ${menu ? 'flush' : ''}`} role={menu ? undefined : 'dialog'} aria-label={menu ? undefined : panelLabel}>
          {children(close)}
        </div>
      )}
    </span>
  );
}

export interface MenuItem { label: string; icon?: LucideIcon; note?: React.ReactNode; danger?: boolean; disabled?: boolean; onSelect(): void }

export function Menu({ items, ...rest }: Omit<React.ComponentProps<typeof Popover>, 'children' | 'panelLabel'> & { items: MenuItem[] }) {
  return (
    <Popover {...rest} panelLabel="menu">
      {(close) => <MenuList items={items} close={close} />}
    </Popover>
  );
}

function MenuList({ items, close }: { items: MenuItem[]; close(): void }) {
  const list = useRef<HTMLDivElement>(null);
  const ITEM = '[role="menuitem"]:not(:disabled)';
  useEffect(() => list.current?.querySelector<HTMLElement>(ITEM)?.focus(), []);
  const move = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...list.current!.querySelectorAll<HTMLElement>(ITEM)];
    const i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
  };
  return (
    <div className="menu" role="menu" ref={list} onKeyDown={move}>
      {items.map(({ label, icon: Icon, note, danger, disabled, onSelect }) => (
        <button key={label} type="button" role="menuitem" disabled={disabled} className={`menu-item ${danger ? 'danger' : ''}`} onClick={() => { close(); onSelect(); }}>
          {Icon && <Icon aria-hidden="true" />}<span>{label}</span>{note && <span className="menu-note">{note}</span>}
        </button>
      ))}
    </div>
  );
}
