// App-wide shortcuts, caught in the capture phase so they work while the code editor or the terminal has focus.
import { useEffect, useRef } from 'react';

export const SHORTCUTS = {
  views: ['Ctrl+1', 'Ctrl+2', 'Ctrl+3', 'Ctrl+4', 'Ctrl+5'], dock: 'Ctrl+J', hint: 'Ctrl+H', newProblem: 'Ctrl+N', settings: 'Ctrl+,',
};

export function useShortcuts(on: { view(index: number): void; toggleDock(): void; hint(): void; newProblem(): void; settings(): void }) {
  const latest = useRef(on);
  latest.current = on;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.repeat) return;
      if (document.querySelector('dialog[open]')) return; // a modal dialog owns the keyboard
      const n = ['1', '2', '3', '4', '5'].indexOf(e.key);
      const k = e.key.toLowerCase();
      if (n >= 0) latest.current.view(n);
      else if (k === 'j') latest.current.toggleDock(); // shortcut: the coach terminal loses Ctrl+J (a newline in Claude Code; "\" then Enter still gives one), pick another key if he misses it
      else if (k === 'h') latest.current.hint(); // also takes Ctrl+H (backspace) from the terminal
      // shortcut: Chrome may keep Ctrl+N (new window) for itself in a real window; the dock button and the rail icon always work
      else if (k === 'n') latest.current.newProblem();
      else if (k === ',') latest.current.settings();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, []);
}
