// The editor's look, chosen in Settings: font size and cursor shape. Kept in localStorage (`useStored` in Settings);
// the editor reads them when it is made and again on EDITOR_PREFS, which Settings sends after each change (two
// `useStored` of one key do not hear each other).
export const FONT_SIZES = [11, 12, 12.5, 13, 14, 15, 16, 18, 20];
export const FONT_DEFAULT = 12.5; // = --fs-code, the size before this setting existed
export const CURSORS = ['line', 'block', 'underline'] as const;
export type Cursor = (typeof CURSORS)[number];
export const EDITOR_PREFS = 'gym:editor-prefs';
export const KEYS = { font: 'editor.fontSize', cursor: 'editor.cursor' };

export const isFontSize = (v: unknown) => FONT_SIZES.includes(v as number);
export const isCursor = (v: unknown): v is Cursor => CURSORS.includes(v as Cursor);

function read<T>(key: string, ok: (v: unknown) => boolean, initial: T): T {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return ok(v) ? (v as T) : initial;
  } catch {
    return initial;
  }
}

/** Monaco options for the stored choices; the line height grows with the font (20px at the default 12.5). */
export function editorPrefs() {
  const fontSize = read(KEYS.font, isFontSize, FONT_DEFAULT);
  return { fontSize, lineHeight: Math.round(fontSize * 1.6), cursorStyle: read<Cursor>(KEYS.cursor, isCursor, 'line') };
}
