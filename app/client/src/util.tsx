import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { useCallback, useEffect, useRef, useState } from 'react';

/** Markdown from gym/ files, sanitised before it touches the page. */
export function Markdown({ text, className }: { text: string; className?: string }) {
  const html = DOMPurify.sanitize(marked.parse(text, { async: false }) as string);
  return <div className={`md ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

/** A value kept in localStorage. The setter also takes `(previous) => next`, so fast pointer moves compose.
 *  `ok` checks what is read back: storage outlives builds, and a value an older build saved in another shape
 *  (its `notes.open` was an object, this one's is a list) must not reach the code that renders. It falls back to `initial`. */
export function useStored<T>(key: string, initial: T, ok?: (v: unknown) => boolean): [T, (v: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return initial;
      const v: unknown = JSON.parse(raw);
      return !ok || ok(v) ? (v as T) : initial;
    } catch {
      return initial;
    }
  });
  const latest = useRef(value);
  latest.current = value;
  const set = useCallback((v: T | ((prev: T) => T)) => {
    const next = typeof v === 'function' ? (v as (prev: T) => T)(latest.current) : v;
    latest.current = next; // a second call before the re-render sees this one
    setValue(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* private mode: the choice just is not remembered */
    }
  }, [key]);
  return [value, set];
}

/** A draggable divider. `onDrag` gets the pointer movement in pixels since the last event (and the arrow keys' 16 px
 *  steps). With `onDragTo` the pointer instead reports where the divider's centre line should be (a client
 *  coordinate): the pane then follows the pointer, and a limit never leaves the divider detached from it.
 *  `onDragEnd` runs when the pointer lets go. */
export function Divider({ vertical, onDrag, onDragTo, onDragEnd, label }: {
  vertical?: boolean; onDrag: (delta: number) => void; onDragTo?: (pos: number) => void; onDragEnd?: () => void; label?: string;
}) {
  const last = useRef(0);
  const grab = useRef(0); // the pointer's offset from the divider's centre line when the drag began
  return (
    <div
      className={`divider ${vertical ? 'divider-v' : 'divider-h'}`}
      role="separator"
      aria-orientation={vertical ? 'horizontal' : 'vertical'}
      onPointerDown={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        last.current = vertical ? e.clientY : e.clientX;
        grab.current = last.current - (vertical ? r.top + r.height / 2 : r.left + r.width / 2);
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const pos = vertical ? e.clientY : e.clientX;
        if (onDragTo) onDragTo(pos - grab.current);
        else onDrag(pos - last.current);
        last.current = pos;
      }}
      onLostPointerCapture={onDragEnd}
      tabIndex={0}
      aria-label={label}
      onKeyDown={(e) => {
        // arrow keys move it 16 px, so it can be resized without a mouse
        const step = { ArrowLeft: -16, ArrowRight: 16, ArrowUp: -16, ArrowDown: 16 }[e.key];
        if (step === undefined || (vertical ? !/Up|Down/.test(e.key) : !/Left|Right/.test(e.key))) return;
        e.preventDefault();
        onDrag(step);
      }}
    />
  );
}

export function useNow(ms: number): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function fmtDuration(sec: number | null): string {
  if (sec === null || sec < 0) return '-';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export const fmtDate = (ts: string | null) => (ts ? ts.slice(0, 10) : '-');
export const fmtTime = (ts: string) => `${ts.slice(0, 10)} ${ts.slice(11, 16)}`;

export const VERDICT_TEXT: Record<string, string> = {
  AC: 'Accepted', WA: 'Wrong answer', TLE: 'Time limit exceeded', RE: 'Runtime error', CE: 'Compile error',
};

/** Guard for a stored `string | null` (see useStored). */
export const isStringOrNull = (v: unknown) => v === null || typeof v === 'string';
/** Guard for a stored list of strings. */
export const isStringList = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
