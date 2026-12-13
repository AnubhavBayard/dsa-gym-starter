// DSA Gym on the phone: the contests coming up, and an alarm `lead` minutes before each one. The list is what rings:
// a platform switched off leaves the list, a bell turned off keeps its row and drops its alarm.
import { Bell, BellOff, Check, CircleAlert, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { type AlarmState, Alarms, keyOf, type PhoneContest } from './alarms';
import { UpdateCard } from './Update';

const NAMES: Record<string, string> = { codeforces: 'Codeforces', leetcode: 'LeetCode', codechef: 'CodeChef', hackerrank: 'HackerRank' };
const PLATFORMS = ['codechef', 'codeforces', 'hackerrank', 'leetcode'];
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

export function Phone() {
  const now = useNow(30000);
  const [s, setS] = useState<AlarmState | null>(null);
  const [reading, setReading] = useState(false);
  const [testing, setTesting] = useState(false);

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
  const set = (prefs: Parameters<typeof Alarms.set>[0]) => Alarms.set(prefs).then(setS);
  const started = (c: PhoneContest) => c.start <= now;
  const shown = s.list.filter((c) => !s.off.includes(c.platform) && endOf(c) > now);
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
  // the ring time, not the start (the rows show starts): today with its countdown, a later day by name
  const nextDay = s.next && dayName(s.next.at, now);
  const nextLine = !s.on ? 'Off: no contest rings'
    : !s.perms.notify ? 'Will not ring: notifications are off'
    : !s.next ? 'No contest to ring for'
    : nextDay === 'Today' ? `Rings ${hhmm(s.next.at)} · in ${span(s.next.at - now)} · ${s.next.name}`
    : `Rings ${nextDay === 'Tomorrow' ? 'tomorrow' : nextDay} ${hhmm(s.next.at)} · ${s.next.name}`;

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
          <small>{NAMES[c.platform] ?? c.platform}{live ? '' : ` · ${span(c.minutes * 60000)}`}</small>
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
        <h1>Contests</h1>
        <span className="ph-stamp">
          {failed.length > 0 && <span className="ph-err"><CircleAlert aria-hidden="true" />{failed.join(', ')} not read</span>}
          {s.at && <span className="num">synced {hhmm(s.at)}</span>}
        </span>
        <button type="button" className="ph-icon" aria-label="Read the lists again" disabled={reading} onClick={read}>
          <RefreshCw className={reading ? 'spin' : undefined} aria-hidden="true" />
        </button>
      </header>
      <UpdateCard />

      {!s.perms.notify && (
        <div className="ph-warn" role="alert">
          <p>Allow notifications so alarms can ring.</p>
          <button type="button" className="ph-btn ph-btn-primary" onClick={() => Alarms.allowNotify().then(setS)}>Allow</button>
        </div>
      )}
      {s.perms.notify && !s.perms.fullScreen && (
        <div className="ph-warn">
          <p>Alarms ring, but cannot fill the locked screen.</p>
          <button type="button" className="ph-btn" onClick={() => Alarms.allowFullScreen().then(setS)}>Allow</button>
        </div>
      )}

      <section className="ph-alarm" aria-label="Alarms">
        <label className="ph-alarm-row">
          <span className="grow">
            <b>Ring {s.lead} min before</b>
            <small className={s.on && !s.perms.notify ? 'is-bad' : undefined}>{s.on && !s.perms.notify && <CircleAlert aria-hidden="true" />}{nextLine}</small>
          </span>
          <input type="checkbox" role="switch" checked={s.on} onChange={(e) => set({ on: e.target.checked })} />
          <i className="ph-switch" aria-hidden="true" />
        </label>
        <div className="ph-picks" role="group" aria-label="Platforms that ring">
        {PLATFORMS.map((p) => {
          const on = !s.off.includes(p);
          return (
            <button key={p} type="button" className="ph-chip" aria-pressed={on} data-platform={p}
              onClick={() => set({ off: on ? [...s.off, p] : s.off.filter((x) => x !== p) })}>
              <i aria-hidden="true">{on && <Check />}</i>{NAMES[p]}
            </button>
          );
        })}
        </div>
        <button type="button" className="ph-btn ph-test" disabled={testing}
          onClick={() => { setTesting(true); Alarms.test().then(setS); setTimeout(() => setTesting(false), 12000); }}>
          {testing ? 'Rings in 10 s' : 'Ring a test alarm'}
        </button>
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
          <p>{reading ? 'Reading the contest lists…' : s.list.length ? 'No contest on these platforms.' : failed.length ? 'Could not read the lists.' : 'No contest listed.'}</p>
          {!reading && !s.list.length && failed.length > 0 && <button type="button" className="ph-btn" onClick={read}>Try again</button>}
        </div>
      )}
    </main>
  );
}
