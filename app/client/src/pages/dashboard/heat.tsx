// Small helpers shared by the dashboard's panels: dates, heat bins, the ring and the legend.
// Dates are plain "YYYY-MM-DD" strings (local days, as the server writes them).
import type { Stats, TopicRow } from '../../../../shared/stats';

export type { Stats, TopicRow };

export const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** The local calendar day of a timestamp or of now. */
export const localDay = (d: string | Date = new Date()) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
/** "31 Jul" */
export const dm = (day: string) => `${+day.slice(8)} ${MON[+day.slice(5, 7) - 1]}`;
/** "today", "yesterday", "9 d ago" */
export const ago = (day: string, today: string) => { const n = daysBetween(day, today); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} d ago`; };
/** Time to Accepted: "12 min", "1.4 h"; a dash when there is none. */
export const dur = (sec: number | null) => (sec === null ? '–' : sec < 3600 ? `${Math.max(1, Math.round(sec / 60))} min` : `${(sec / 3600).toFixed(1)} h`);
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

// Bins (DESIGN.md section 7). Mastery: never / 0 / 1-19 / 20-39 / 40-59 / 60-79 / 80-100. Counts: 0 / 1 / 2 / 3 / 4+ on the top four steps. Mistakes a week: 1 / 2 / 3 / 4+.
export const mBin = (t: TopicRow) => (!t.practised ? 'is-never' : t.mastery === 0 ? 'h0' : 'h' + Math.min(5, Math.floor(t.mastery / 20) + 1));
export const cBin = (n: number) => (n === 0 ? 'h0' : 'h' + Math.min(5, n + 1));
export const missBin = (n: number) => (n === 0 ? 'h0' : 'm' + Math.min(4, n));

/** A month label sits on the first week that starts in that month; the first column only when its month has room (3 weeks). */
export const monthLabels = (starts: string[]) => starts.map((w, i) => {
  const m = w.slice(5, 7);
  if (i > 0) return starts[i - 1].slice(5, 7) !== m ? MON[+m - 1] : '';
  return starts[2] && starts[2].slice(5, 7) === m ? MON[+m - 1] : '';
});

/** A progress ring (no kit component): `frac` of the circle filled. */
export function Ring({ frac, size = 40, sw = 5 }: { frac: number; size?: number; sw?: number }) {
  const r = (size - sw) / 2, C = 2 * Math.PI * r, c = size / 2;
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle className="ring-track" cx={c} cy={c} r={r} strokeWidth={sw} />
      {frac > 0 && <circle className="ring-value" cx={c} cy={c} r={r} strokeWidth={sw} strokeDasharray={`${(frac * C).toFixed(1)} ${C.toFixed(1)}`} transform={`rotate(-90 ${c} ${c})`} />}
    </svg>
  );
}

/** A stepped legend with the numbers inside the steps. */
export function Legend({ pre, steps, post }: { pre?: string; steps: [cls: string, label: string][]; post?: string }) {
  return (
    <span className="legend">
      {pre && <span>{pre}</span>}
      <span className="legend-steps">{steps.map(([c, l]) => <i key={c} className={`cell ${c}`}>{l}</i>)}</span>
      {post && <span>{post}</span>}
    </span>
  );
}
export const COUNT_STEPS: [string, string][] = [['h2', '1'], ['h3', '2'], ['h4', '3'], ['h5', '4+']];

/** "Linked list" -> "linked list" for a button label; names that start with capitals (BST, DP 1D) stay. */
export const lowerFirst = (n: string) => (/^[A-Z][a-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n);
