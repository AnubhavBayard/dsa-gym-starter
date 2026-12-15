// The launch splash (his pick of five sketches, 2026-12-11: "4 Chalk draw"): the mark is drawn in chalk and fills in, the
// name comes up, a thin line fills as the app's four parts come in, and the ground fades to the app. The markup is static
// in index.html, so it is on screen before this script is; shell.css draws it and times it from `.is-go`.
// It starts when this module is first imported. Once per window: a reload or an update restart goes straight to the app
// (the page is as it was before there was a splash), and with reduced motion or the Settings switch there is none.
const SHOWN = 'gym.splash'; // sessionStorage: this window has shown it
const SETTLE = 250; // ms from the app's first full frame to the drawing: the editor and the terminal mount in that time

const el = document.querySelector<HTMLElement>('.splash');
export const SPLASH_OFF = 'gym.splashOff'; // localStorage, the Settings switch "Skip the launch animation" (useStored: JSON true)
const on = !!el && !sessionStorage.getItem(SHOWN) && localStorage.getItem(SPLASH_OFF) !== 'true' && !matchMedia('(prefers-reduced-motion: reduce)').matches;

let loaded = 2; // the parts that are in: 1 the page, 2 this script, 3 his data, 4 the app drawn
let due = 0; // the steps the drawing has come to
let step = 0; // the line as painted: the smaller of the two, so it never shows a part that is not in
let began = false;
let ended = false; // the drawing is done: the splash leaves as soon as the app is drawn
let left = false;
const timers: number[] = [];
const later = (ms: number, fn: () => void) => void timers.push(window.setTimeout(fn, ms));

function paint() {
  const n = Math.min(loaded, due);
  if (n !== step) el!.style.setProperty('--splash-p', String((step = n) / 4));
}

function leave() {
  if (left) return;
  left = true;
  timers.forEach(clearTimeout);
  removeEventListener('keydown', onKey, true);
  el!.classList.add('is-leaving'); // the art goes in 200 ms and the ground in 450 ms: the app is under it already
  setTimeout(() => el!.remove(), 600);
}

/** The drawing waits for the app's first full frame: a load keeps the main thread for 0.14 s and then 0.07 s at a time
 *  (measured 2026-12-11), and the outline is drawn on that thread, so drawn earlier it would stand still twice. */
function begin() {
  if (began || left) return;
  began = true;
  el!.classList.add('is-go');
  [450, 800, 1150, 1500].forEach((ms, i) => later(ms, () => { due = i + 1; paint(); }));
  later(2250, () => { ended = true; if (loaded === 4) leave(); });
}

/** Any key ends the splash, and the app under it never gets that key: the coach's terminal has the focus at launch, and
 *  an Enter typed blind would answer whatever it is asking. The browser keeps its own keys (F5, Ctrl+R, Ctrl+W). */
function onKey(e: KeyboardEvent) {
  e.stopImmediatePropagation();
  if (!e.ctrlKey && !e.altKey && !e.metaKey && !/^F\d+$/.test(e.key)) e.preventDefault();
  leave();
}

/** The app says a part of itself is in: 3 his data, 4 its first full frame (or the message that the server cannot be reached). */
export function splashLoaded(part: 3 | 4) {
  if (!on || left) return;
  loaded = Math.max(loaded, part);
  paint();
  if (part < 4) return;
  if (ended) leave();
  else later(SETTLE, begin);
}

if (el && !on) el.remove();
if (on) {
  sessionStorage.setItem(SHOWN, '1');
  addEventListener('keydown', onKey, true); // before every other key listener of the app: those are added after the first render
  el!.addEventListener('pointerdown', leave);
  later(700, begin); // slow data: the window is not left blank, and the line waits at the part that is in
  later(8000, leave); // whatever went wrong under it must be seen
}
