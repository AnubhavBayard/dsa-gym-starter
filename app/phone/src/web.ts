// A stand-in for the Android plugin in a browser (vite dev, test/ui/check-phone.js): made-up contests around now,
// kept in memory. localStorage 'phone.fixture' (JSON) replaces any of its fields; it never rings.
import { type AlarmState, type ContestAlarms, keyOf, type PhoneContest } from './alarms';

const M = 60000;

function made(): AlarmState {
  const now = Date.now();
  const c = (platform: string, id: string, name: string, inMin: number, minutes: number): PhoneContest =>
    ({ platform, id, name, start: now + inMin * M, minutes, url: `https://example.com/${id}` });
  const base: AlarmState = {
    at: now - 5 * M, errors: {}, on: true, off: [], muted: [], lead: 15, next: null, perms: { notify: false, fullScreen: true },
    list: [
      c('hackerrank', 'rl-gym', 'RL Gym Hackathon', -3000, 19200),
      c('leetcode', 'weekly-contest-532', 'Weekly Contest 532', 10, 90),
      c('codechef', 'START269', 'Starters 269 (Rated till 5 stars)', 50, 120),
      c('codeforces', '2100', 'Codeforces Round 990 (Div. 2)', 1440 + 120, 120),
      c('codeforces', '2101', 'Northern Eurasia Finals (Unrated, Online Mirror)', 2 * 1440 + 300, 300),
      c('codechef', 'DSAMONDAY033', 'Monday Munch - DSA Challenge 033', 3 * 1440, 180),
      c('leetcode', 'biweekly-contest-198', 'Biweekly Contest 198', 6 * 1440, 90),
    ],
  };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem('phone.fixture') ?? '{}') };
  } catch {
    return base;
  }
}

let s: AlarmState | null = null;

/** The same rule as Contests.wanted() on Android: on, platform on, bell on, alarm time still ahead. */
function withNext(st: AlarmState): AlarmState {
  const now = Date.now();
  const next = st.on ? st.list.filter((c) => !st.off.includes(c.platform) && !st.muted.includes(keyOf(c)) && c.start - st.lead * M > now)
    .sort((a, b) => a.start - b.start)[0] : undefined;
  return { ...st, next: next ? { name: next.name, at: next.start - st.lead * M } : null };
}

const now = () => withNext(s ??= made());

export const web: ContestAlarms = {
  state: async () => now(),
  refresh: async () => (s = { ...now(), at: Date.now() }, now()),
  set: async (prefs) => (s = { ...now(), ...prefs }, now()),
  test: async () => now(),
  allowNotify: async () => (s = { ...now(), perms: { ...now().perms, notify: true } }, now()),
  allowFullScreen: async () => (s = { ...now(), perms: { ...now().perms, fullScreen: true } }, now()),
};
