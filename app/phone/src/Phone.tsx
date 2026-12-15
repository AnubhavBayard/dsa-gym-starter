// DSA Gym on the phone: the contests coming up, and an alarm `lead` minutes before each one. The list is what rings:
// a platform switched off (or an unrated contest under "Rated only") leaves the list, a bell turned off keeps its row
// and drops its alarm. The settings sheet holds the ring and notification choices; the About block the links out.
import { AlarmClock, Bell, BellOff, CalendarX2, Check, CircleAlert, ExternalLink, Laptop, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { PLATFORM_PATHS } from '../../client/src/ui/platform-paths';
import { type AlarmState, Alarms, HEADS, keeps, keyOf, LEADS, MORNINGS, type PhoneContest, type Prefs, RINGS, SNOOZES } from './alarms';
import { UpdateCard } from './Update';

declare const __APP_VERSION__: string; // versionName in android/app/build.gradle (vite.config.mts)

const NAMES: Record<string, string> = { codeforces: 'Codeforces', leetcode: 'LeetCode', codechef: 'CodeChef', hackerrank: 'HackerRank' };
const PLATFORMS = ['codechef', 'codeforces', 'hackerrank', 'leetcode'];
// the platforms' own contest pages (About)
const PAGES: Record<string, string> = {
  codechef: 'https://www.codechef.com/contests', codeforces: 'https://codeforces.com/contests',
  hackerrank: 'https://www.hackerrank.com/contests', leetcode: 'https://leetcode.com/contest/',
};
const LAPTOP_APP = 'https://github.com/justutsav/dsa-gym-starter';
const DAY = 86400000;
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
const hhmm = (ms: number) => new Date(ms).toTimeString().slice(0, 5);
const endOf = (c: PhoneContest) => c.start + c.minutes * 60000;

/** "3 h 12 m", "12 m", "2 d 4 h": the two largest units (the laptop's Contests page says it the same way) */
function span(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m} m`;
  if (m < 1440) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} m` : ''}`;
  return `${Math.floor(m / 1440)} d${Math.floor((m % 1440) / 60) ? ` ${Math.floor((m % 1440) / 60)} h` : ''}`;
}

function dayName(ms: number, now: number) {
  const d = Math.round((midnight(ms) - midnight(now)) / DAY);
  const at = new Date(ms);
  return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `${WD[at.getDay()]} ${at.getDate()} ${MON[at.getMonth()]}`;
}

function useNow(ms: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** A platform's logo (Simple Icons, the laptop's PLATFORM_PATHS) in its own colour */
function Logo({ id }: { id: string }) {
  const d = PLATFORM_PATHS[id];
  return d ? <svg className={`ph-logo ph-pf-${id}`} viewBox="0 0 24 24" aria-hidden="true"><path d={d} fill="currentColor" /></svg> : null;
}

/** The app mark (client/src/App.tsx MARK): chalk plates, blue grips */
const MARK = (
  <svg className="ph-mark" viewBox="0 0 32 32" aria-hidden="true">
    <rect className="ph-mark-out" x="4" y="14.5" width="24" height="3" rx="1.5" /><rect className="ph-mark-out" x="5" y="10" width="4" height="12" rx="1.5" />
    <rect className="ph-mark-in" x="10.5" y="6" width="4.5" height="20" rx="1.5" /><rect className="ph-mark-in" x="17" y="6" width="4.5" height="20" rx="1.5" />
    <rect className="ph-mark-out" x="23" y="10" width="4" height="12" rx="1.5" />
  </svg>
);

/** One row of the settings sheet: its name over a segmented control (one choice, chalk = chosen) */
function Seg<T extends string | number>({ name, k, value, options, label, set }:
  { name: string; k: keyof Prefs; value: T; options: T[]; label: (v: T) => ReactNode; set: (p: Prefs) => void }) {
  return (
    <div className="ph-set">
      <span className="ph-set-name">{name}</span>
      <div className="ph-seg" role="radiogroup" aria-label={name} data-set={k}>
        {options.map((v) => (
          <button key={v} type="button" role="radio" aria-checked={v === value} data-value={v} onClick={() => v !== value && set({ [k]: v })}>{label(v)}</button>
        ))}
      </div>
    </div>
  );
}

export function Phone() {
  const now = useNow(30000);
  const [s, setS] = useState<AlarmState | null>(null);
  const [reading, setReading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [sheet, setSheet] = useState(false);

  const read = () => {
    setReading(true);
    Alarms.refresh().then(setS).finally(() => setReading(false));
  };
  useEffect(() => {
    // on open and on coming back (from Settings, or after a while): read what the phone holds; read the lists again
    // when they are over an hour old
    const look = () => Alarms.state().then((st) => {
      setS(st);
      if (!st.at || Date.now() - st.at > 3600000) read();
    });
    look();
    const back = () => { if (document.visibilityState === 'visible') look(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);

  if (!s) return <main className="ph" aria-busy="true"><p className="ph-empty">Reading…</p></main>;
  const set = (prefs: Prefs) => Alarms.set(prefs).then(setS);
  const started = (c: PhoneContest) => c.start <= now;
  const shown = s.list.filter((c) => keeps(s, c) && endOf(c) > now);
  // the next start first; a contest that runs for days is not what he came for, so those go last (as on the laptop)
  const groups: [string, PhoneContest[]][] = [];
  const running = shown.filter((c) => started(c) && c.minutes <= 1440);
  if (running.length) groups.push(['Running now', running]);
  for (const c of shown.filter((c) => !started(c))) {
    const name = dayName(c.start, now);
    const g = groups.find(([n]) => n === name);
    if (g) g[1].push(c);
    else groups.push([name, [c]]);
  }
  const longRun = shown.filter((c) => started(c) && c.minutes > 1440);
  if (longRun.length) groups.push(['Running for days', longRun]);
  const failed = Object.keys(s.errors).map((p) => NAMES[p] ?? p);
  // an iPhone asks for alarms and for notifications apart; one before iOS 26 has no alarms for apps
  const askAlarm = s.ios?.alarms && s.style === 'alarm';
  const noAlarm = s.ios && !s.ios.alarms;
  // the ring time, not the start (the rows show starts): today with its countdown, a later day by name
  const nextDay = s.next && dayName(s.next.at, now);
  const nextLine = !s.on ? 'Off: no contest rings'
    : !s.perms.notify ? (askAlarm ? 'Needs permission' : 'Needs notifications') // the card above says it, with the button
    : !s.next ? 'No contest to ring for'
    : nextDay === 'Today' ? `Rings ${hhmm(s.next.at)} · in ${span(s.next.at - now)} · ${s.next.name}`
    : `Rings ${nextDay === 'Tomorrow' ? 'tomorrow' : nextDay} ${hhmm(s.next.at)} · ${s.next.name}`;
  const rings = (c: PhoneContest) => s.on && s.perms.notify && !s.muted.includes(keyOf(c)) && c.start - s.lead * 60000 > now;
  const hero = shown.find((c) => !started(c));

  const row = (c: PhoneContest) => {
    const key = keyOf(c);
    const live = started(c);
    const muted = s.muted.includes(key);
    return (
      <li key={key} className="ph-row" data-contest={key}>
        <span className="ph-when num">
          <b>{live ? 'now' : hhmm(c.start)}</b>
          {/* a running contest: when it ends (a clock time when it runs a day or less, a date when it runs for days) */}
          <small>{!live ? `in ${span(c.start - now)}` : c.minutes <= 1440 ? `ends ${hhmm(endOf(c))}` : `ends ${new Date(endOf(c)).getDate()} ${MON[new Date(endOf(c)).getMonth()]}`}</small>
        </span>
        <a className="ph-main" href={c.url}>
          <b>{c.name}</b>
          {/* two pieces, so a narrow phone never ends a line on the dot between them */}
          <small><span className="ph-pf"><Logo id={c.platform} />{NAMES[c.platform] ?? c.platform}</span>{' '}
            <span>{live ? '' : span(c.minutes * 60000)}{!live && c.rated != null && ' · '}{c.rated === true ? <em>Rated</em> : c.rated === false ? 'Unrated' : ''}</span></small>
        </a>
        {c.start - s.lead * 60000 > now ? (
          <button type="button" className="ph-bell" aria-pressed={!muted} aria-label={`Alarm for ${c.name}`} disabled={!s.on}
            onClick={() => set({ muted: muted ? s.muted.filter((k) => k !== key) : [...s.muted, key] })}>
            {muted || !s.on || !s.perms.notify ? <BellOff aria-hidden="true" /> : <Bell fill="currentColor" aria-hidden="true" />}
          </button>
        ) : live ? <span /> : <span className="ph-bell is-late" role="img" aria-label="Too late to ring"><BellOff aria-hidden="true" /></span>}
      </li>
    );
  };

  return (
    <main className="ph">
      <header className="ph-head">
        {MARK}
        <span className="ph-title">
          <h1>Contests</h1>
          <span className="ph-stamp">
            {failed.length > 0 && <span className="ph-err"><CircleAlert aria-hidden="true" />{failed.join(', ')} not read</span>}
            {s.at && <span className="num">synced {hhmm(s.at)}</span>}
          </span>
        </span>
        <button type="button" className="ph-icon" aria-label="Read the lists again" disabled={reading} onClick={read}>
          <RefreshCw className={reading ? 'spin' : undefined} aria-hidden="true" />
        </button>
        <button type="button" className="ph-icon ph-open-settings" aria-label="Settings" onClick={() => setSheet(true)}>
          <SlidersHorizontal aria-hidden="true" />
        </button>
      </header>
      <UpdateCard />

      {!s.perms.notify && (
        <div className="ph-warn" role="alert">
          <p>No alarm can ring: {askAlarm ? 'alarms are not allowed' : 'notifications are off'}.</p>
          <button type="button" className="ph-btn ph-btn-primary" onClick={() => Alarms.allowNotify().then(setS)}>Allow</button>
        </div>
      )}
      {s.perms.notify && s.ios && !s.ios.notes && (s.morning > 0 || s.heads > 0) && (
        <div className="ph-warn">
          <p>Alarms ring, but the morning list cannot come: notifications are off.</p>
          <button type="button" className="ph-btn" onClick={() => Alarms.allowNotify().then(setS)}>Allow</button>
        </div>
      )}
      {s.perms.notify && !s.perms.fullScreen && s.style === 'alarm' && (
        <div className="ph-warn">
          <p>Alarms ring, but cannot fill the locked screen.</p>
          <button type="button" className="ph-btn" onClick={() => Alarms.allowFullScreen().then(setS)}>Allow</button>
        </div>
      )}

      {hero && (
        <section className="ph-hero" aria-label="Next contest" data-hero={keyOf(hero)}>
          <span className="ph-hero-top num"><Logo id={hero.platform} />{NAMES[hero.platform] ?? hero.platform} · {dayName(hero.start, now)} {hhmm(hero.start)}</span>
          <a className="ph-hero-name" href={hero.url}>{hero.name}</a>
          <span className="ph-hero-foot">
            <b className="ph-count num">in {span(hero.start - now)}</b>
            {rings(hero)
              ? <span className="ph-ring is-on num"><Bell fill="currentColor" aria-hidden="true" />{hhmm(hero.start - s.lead * 60000)}</span>
              : <span className="ph-ring num"><BellOff aria-hidden="true" />Silent</span>}
          </span>
        </section>
      )}

      <section className="ph-alarm" aria-label="Alarms">
        <label className="ph-alarm-row">
          <span className="grow">
            <b>Ring {s.lead} min before</b>
            <small>{nextLine}</small>
          </span>
          <input type="checkbox" role="switch" checked={s.on} onChange={(e) => set({ on: e.target.checked })} />
          <i className="ph-switch" aria-hidden="true" />
        </label>
        <div className="ph-picks" role="group" aria-label="Contests that show and ring">
          {PLATFORMS.map((p) => {
            const on = !s.off.includes(p);
            return (
              <button key={p} type="button" className="ph-chip" aria-pressed={on} aria-label={NAMES[p]} data-platform={p}
                onClick={() => set({ off: on ? [...s.off, p] : s.off.filter((x) => x !== p) })}>
                <Logo id={p} />{on && <Check aria-hidden="true" />}
              </button>
            );
          })}
          <button type="button" className="ph-chip ph-chip-rated" aria-pressed={s.ratedOnly} data-filter="rated" onClick={() => set({ ratedOnly: !s.ratedOnly })}>
            Rated only{s.ratedOnly && <Check aria-hidden="true" />}
          </button>
        </div>
      </section>

      {groups.length > 0 ? (
        <div className="ph-list">
          {groups.map(([name, items]) => (
            <section key={name} data-day={name}>
              <h2>{name}</h2>
              <ul>{items.map(row)}</ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="ph-empty">
          <span className="ph-empty-mark" aria-hidden="true"><CalendarX2 /></span>
          <p>{reading ? 'Reading the contest lists…' : s.list.length ? 'No contest on these platforms.' : failed.length ? 'Could not read the lists.' : 'No contest listed.'}</p>
          {!reading && !s.list.length && failed.length > 0 && <button type="button" className="ph-btn" onClick={read}>Try again</button>}
        </div>
      )}

      <footer className="ph-about" aria-label="About">
        <div className="ph-about-head">
          {MARK}
          <span className="grow"><b>DSA Gym</b><small className="num">Phone {__APP_VERSION__}</small></span>
          <a className="ph-btn" href={LAPTOP_APP}><Laptop aria-hidden="true" />Laptop app</a>
        </div>
        <nav className="ph-links" aria-label="Contest pages">
          {PLATFORMS.map((p) => <a key={p} className="ph-link" href={PAGES[p]} data-platform={p}><Logo id={p} />{NAMES[p]}<ExternalLink aria-hidden="true" /></a>)}
        </nav>
      </footer>

      {sheet && (
        <>
          <div className="ph-scrim" onClick={() => setSheet(false)} />
          <section className="ph-sheet" role="dialog" aria-modal="true" aria-label="Settings">
            <header className="ph-sheet-head">
              <h2>Settings</h2>
              <button type="button" className="ph-icon" aria-label="Close" onClick={() => setSheet(false)}><X aria-hidden="true" /></button>
            </header>
            <h3><AlarmClock aria-hidden="true" />Reminder</h3>
            {noAlarm ? <p className="ph-set-note">This iPhone shows a notification, which Silent mode mutes. Real alarms need iOS 26.</p>
              : <Seg name="Style" k="style" value={s.style} options={['alarm', 'notify'] as AlarmState['style'][]} set={set}
                  label={(v) => (v === 'alarm' ? 'Alarm' : 'Notification')} />}
            <Seg name="Before the start" k="lead" value={s.lead} options={LEADS} set={set} label={(v) => span(v * 60000)} />
            {s.style === 'alarm' && !noAlarm && <>
              <Seg name="Snooze" k="snooze" value={s.snooze} options={SNOOZES} set={set} label={(v) => span(v * 60000)} />
              {/* an iPhone rings until it is answered */}
              {!s.ios && <Seg name="Keep ringing" k="ringFor" value={s.ringFor} options={RINGS} set={set} label={(v) => span(v * 60000)} />}
            </>}
            <button type="button" className="ph-btn ph-test" disabled={testing}
              onClick={() => { setTesting(true); Alarms.test().then(setS); setTimeout(() => setTesting(false), 12000); }}>
              {testing ? 'Rings in 10 s' : s.style === 'alarm' && !noAlarm ? 'Ring a test alarm' : 'Send a test'}
            </button>
            <h3><Bell aria-hidden="true" />Notifications</h3>
            <Seg name="Morning list" k="morning" value={s.morning} options={MORNINGS} set={set} label={(v) => (v ? `${v}:00` : 'Off')} />
            <Seg name="Heads-up" k="heads" value={s.heads} options={HEADS} set={set} label={(v) => (v ? span(v * 60000) : 'Off')} />
          </section>
        </>
      )}
    </main>
  );
}
