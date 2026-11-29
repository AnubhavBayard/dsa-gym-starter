// Behaviours that make the Chrome --app window act like a desktop app. Installed once, from main.tsx.
import { api } from '../api';
import { toast } from '../ui';

/** Where the browser's own context menu still makes sense: code, terminal, text fields, selected text. */
const MENU_OK = '.monaco-editor, .xterm, input, textarea, [contenteditable="true"]';

export function installDesktop() {
  // Links never navigate the app window: http(s) links to other sites open in the default browser,
  // in-app "#/..." links work as usual, anything else is ignored.
  const onLink = (e: MouseEvent) => {
    if (e.button > 1) return; // right button: the context menu handler decides
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || a.hasAttribute('download') || a.getAttribute('href')!.startsWith('#')) return;
    e.preventDefault();
    if ((a.protocol === 'http:' || a.protocol === 'https:') && a.origin !== location.origin) {
      api('POST', 'open-external', { url: a.href }).catch((err) => toast({ tone: 'error', message: `Could not open the link: ${err.message}` }));
    }
  };
  document.addEventListener('click', onLink, true);
  document.addEventListener('auxclick', onLink, true);

  document.addEventListener('contextmenu', (e) => {
    const el = e.target as Element | null;
    if (el?.closest?.(MENU_OK) || String(getSelection() ?? '').trim()) return;
    e.preventDefault();
  }, true);

  // A file dropped on the window would replace the app with that file.
  const noDrop = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
  document.addEventListener('dragover', noDrop);
  document.addEventListener('drop', noDrop);
}
