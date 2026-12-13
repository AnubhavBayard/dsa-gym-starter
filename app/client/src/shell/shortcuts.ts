// App-wide shortcuts, caught in the capture phase so they work while the code editor or the terminal has focus.
import { useEffect, useRef } from 'react';

export const SHORTCUTS = {
  views: ['Ctrl+1', 'Ctrl+2', 'Ctrl+3', 'Ctrl+4', 'Ctrl+5', 'Ctrl+6'], dock: 'Ctrl+J', hint: 'Ctrl+H', newProblem: 'Ctrl+N', settings: 'Ctrl+,',
  tabs: 'Ctrl+Tab', tabsBack: 'Ctrl+Shift+Tab', // handled in CoachDock, which knows the tabs
  dockGrow: 'Alt+Left', dockShut: 'Alt+Right', dockNormal: 'Alt+Down', // as in HQ's Claude panel; grow and shut swap while the dock is on the left
  dockLeft: 'Alt+Shift+Left', dockRight: 'Alt+Shift+Right',
};

type DockMove = 'grow' | 'shut' | 'normal';

export function useShortcuts(on: { view(index: number): void; toggleDock(): void; dock(to: DockMove): void; side(to: 'left' | 'right'): void; hint(): void; newProblem(): void; settings(): void }) {
  const latest = useRef(on);
  latest.current = on;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return; // a modal dialog owns the keyboard
      if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        // Alt+Shift+Left / Right send the dock to that side of the main view (taken from the code editor: shrink / expand selection)
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) latest.current.side(e.key === 'ArrowLeft' ? 'left' : 'right');
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        // Alt+Left grows the dock (collapsed, open, whole window), Alt+Right collapses it, Alt+Down puts it back to normal.
        // Taken from the terminal (word left/right) and the window (Alt+Left is "back") too, as HQ does. Alt+Down acts only
        // while the coach has the whole window: otherwise it belongs to the code editor (move line) and Notes (move branch).
        // The arrow that points into the main view grows the dock: with the dock on the left the two arrows swap.
        const left = !!document.querySelector('.app.is-dock-left');
        const to = ({ [left ? 'ArrowRight' : 'ArrowLeft']: 'grow', [left ? 'ArrowLeft' : 'ArrowRight']: 'shut', ArrowDown: 'normal' } as Record<string, DockMove>)[e.key];
        if (!to || (to === 'normal' && !document.querySelector('.app.is-coach-full'))) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) latest.current.dock(to); // a held key moves one step; its repeats are still taken from the window
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.repeat) return;
      const n = ['1', '2', '3', '4', '5', '6'].indexOf(e.key);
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
