import type React from 'react';

/** A tab bar (underlined, the panel's top edge). Arrow keys move between tabs. The panel itself is the caller's.
 *  A label can carry a count: { id: 'subs', label: <>Submissions<span className="count num">3</span></> }. */
export function Tabs<T extends string>({ value, onChange, items, label }: {
  value: T; onChange(id: T): void; items: { id: T; label: React.ReactNode; tip?: string }[]; label: string;
}) {
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = items.findIndex((t) => t.id === value);
    const n = (i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length;
    onChange(items[n].id);
    e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[n]?.focus();
  };
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={onKey}>
      {items.map((t) => (
        <button key={t.id} type="button" role="tab" className={`tab ${t.id === value ? 'is-on' : ''}`} aria-selected={t.id === value}
          tabIndex={t.id === value ? 0 : -1} data-tip={t.tip} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
