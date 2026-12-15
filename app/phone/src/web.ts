// A stand-in for the Android plugin in a browser (vite dev, test/ui/check-phone.js): made-up contests around now.
// localStorage 'phone.fixture' (JSON) replaces any of its fields; his choices (set) are kept in 'phone.prefs', as the
// phone keeps them, so they outlive a reload. It never rings and never notifies.
import { type AlarmState, type ContestAlarms, keeps, keyOf, type Prefs, type PhoneContest } from './alarms';

const M = 60000;
const PREFS = 'phone.prefs';

function made(): AlarmState {
  const now = Date.now();
  const c = (platform: string, id: string, name: string, inMin: number, minutes: number, rated: boolean | null): PhoneContest =>
    ({ platform, id, name, start: now + inMin * M, minutes, url: `https://example.com/${id}`, rated });
  const base: AlarmState = {
    at: now - 5 * M, errors: {}, on: true, off: [], muted: [], next: null, perms: { notify: false, fullScreen: true },
    ratedOnly: false, lead: 15, snooze: 5, ringFor: 10, style: 'alarm', morning: 8, heads: 0,
    list: [
      c('hackerrank', 'rl-gym', 'RL Gym Hackathon', -3000, 19200, null),
      c('leetcode', 'weekly-contest-532', 'Weekly Contest 532', 10, 90, true),
      c('codechef', 'START269', 'Starters 269 (Rated till 5 stars)', 50, 120, true),
      c('codeforces', '2100', 'Codeforces Round 990 (Div. 2)', 1440 + 120, 120, true),
      c('codeforces', '2101', 'Northern Eurasia Finals (Unrated, Online Mirror)', 2 * 1440 + 300, 300, false),
      c('codechef', 'DSAMONDAY033', 'Monday Munch - DSA Challenge 033', 3 * 1440, 180, null),
      c('leetcode', 'biweekly-contest-198', 'Biweekly Contest 198', 6 * 1440, 90, true),
    ],
  };
  const read = (k: string) => {
    try {
      return JSON.parse(localStorage.getItem(k) ?? '{}');
    } catch {
      return {};
    }
  };
  return { ...base, ...read('phone.fixture'), ...read(PREFS) };
}

let s: AlarmState | null = null;

/** The same rule as Contests.wanted() on Android: on, kept by the chips, bell on, alarm time still ahead. */
function withNext(st: AlarmState): AlarmState {
  const now = Date.now();
  const next = st.on ? st.list.filter((c) => keeps(st, c) && !st.muted.includes(keyOf(c)) && c.start - st.lead * M > now)
    .sort((a, b) => a.start - b.start)[0] : undefined;
  return { ...st, next: next ? { name: next.name, at: next.start - st.lead * M } : null };
}

const now = () => withNext(s ??= made());

function set(prefs: Prefs) {
  s = { ...now(), ...prefs };
  const kept: Prefs = {};
  for (const k of ['on', 'off', 'muted', 'ratedOnly', 'lead', 'snooze', 'ringFor', 'style', 'morning', 'heads'] as const) (kept as any)[k] = s[k];
  localStorage.setItem(PREFS, JSON.stringify(kept));
  return now();
}

export const web: ContestAlarms = {
  state: async () => now(),
  refresh: async () => (s = { ...now(), at: Date.now() }, now()),
  set: async (prefs) => set(prefs),
  test: async () => now(),
  allowNotify: async () => (s = { ...now(), perms: { ...now().perms, notify: true }, ...(now().ios && { ios: { ...now().ios!, notes: true } }) }, now()),
  allowFullScreen: async () => (s = { ...now(), perms: { ...now().perms, fullScreen: true } }, now()),
};
