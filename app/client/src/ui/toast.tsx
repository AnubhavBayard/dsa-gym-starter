// Toasts: short notices at the bottom centre of the view, optionally with one action ("Open now", "Undo", "Retry").
//   const dismiss = toast({ message: 'Saved', tone: 'ok' });
//   toast({ tone: 'info', message: <>New from the coach <b>{title}</b></>, action: { label: 'Open now', run: () => open(id) } });
// A toast closes after `timeout` ms (default 8000) and waits while the pointer is over the toasts.
// An error toast stays until it is dismissed or its action is used (unless a timeout is given).
import type React from 'react';
import { useEffect, useState } from 'react';
import { Button, IconButton } from './Button';
import { CircleAlert, CircleCheck, type LucideIcon, Sparkles, X } from './icons';

export interface ToastOptions {
  message: React.ReactNode; tone?: 'ok' | 'error' | 'info'; action?: { label: string; icon?: LucideIcon; run(): void }; timeout?: number;
  /** In place of the tone's own mark: info's sparkle is the coach's, so a notice that is not from the coach brings its own. */
  icon?: LucideIcon;
}
type Item = ToastOptions & { id: number; until: number }; // until: the time it closes, 0 = stays

let items: Item[] = [];
let wake: (() => void) | null = null;
let nextId = 1;
let pausedAt = 0; // while the pointer is over the toasts, nothing closes
const remove = (id: number) => { items = items.filter((t) => t.id !== id); wake?.(); };

export function toast(opts: ToastOptions): () => void {
  const id = nextId++;
  const ms = opts.timeout ?? (opts.tone === 'error' ? 0 : 8000);
  items = [...items, { ...opts, id, until: ms > 0 ? Date.now() + ms : 0 }].slice(-4); // never a wall of toasts
  wake?.();
  return () => remove(id);
}

const ICON = { ok: CircleCheck, error: CircleAlert, info: Sparkles };

/** Mount once inside .app (it sits at the bottom centre of the view area). */
export function ToastHost() {
  const [, setTick] = useState(0);
  useEffect(() => {
    wake = () => setTick((t) => t + 1);
    const timer = setInterval(() => {
      const now = Date.now();
      if (pausedAt || !items.some((t) => t.until && t.until <= now)) return;
      items = items.filter((t) => !t.until || t.until > now);
      wake?.();
    }, 250);
    return () => { wake = null; clearInterval(timer); };
  }, []);
  const pause = () => { if (!pausedAt) pausedAt = Date.now(); };
  const resume = () => {
    const held = pausedAt ? Date.now() - pausedAt : 0;
    pausedAt = 0;
    items = items.map((t) => (t.until ? { ...t, until: t.until + held } : t));
  };
  return (
    <div className="toasts" aria-live="polite" onPointerEnter={pause} onPointerLeave={resume} onFocus={pause} onBlur={resume}>
      {items.map((t) => {
        const tone = t.tone ?? 'ok';
        const Icon = t.icon ?? ICON[tone];
        return (
          <div key={t.id} className={`toast ${tone === 'error' ? 'toast-error' : ''}`} role={tone === 'error' ? 'alert' : 'status'}>
            <Icon className={tone === 'ok' ? 'toast-ok' : undefined} aria-hidden="true" />
            <span className="toast-msg">{t.message}</span>
            {t.action && (
              <Button size="sm" variant={tone === 'info' ? 'primary' : undefined} icon={t.action.icon} onClick={() => { remove(t.id); t.action!.run(); }}>
                {t.action.label}
              </Button>
            )}
            <IconButton icon={X} size="sm" label="Dismiss" onClick={() => remove(t.id)} />
          </div>
        );
      })}
    </div>
  );
}
