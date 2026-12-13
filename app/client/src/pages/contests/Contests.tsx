// Contests: what runs now and what is coming on the outside platforms (shared/contests.ts reads their public lists).
// A week strip, then the list by day. Also here: the bar every page shows on a day with a contest, and the desktop notices.
import { useEffect, useState } from 'react';
import { api } from '../../api';
import type { Contest, Contests as Data } from '../../../../shared/contests';
import { ViewHeader } from '../../shell/ViewHeader';
import { Button, EmptyState, IconButton, PlatformIcon, ToggleChip, Verdict, toast } from '../../ui';
import { Check, RefreshCw, Trophy, X } from '../../ui/icons';
import { isStringList, useNow, useStored } from '../../util';
import './contests.css';

export type { Data as ContestData };
const NAMES: Record<string, string> = { codeforces: 'Codeforces', leetcode: 'LeetCode', codechef: 'CodeChef', hackerrank: 'HackerRank', smartinterviews: 'SmartInterviews' };
export const platformName = (id: string) => NAMES[id] ?? id;
const DAY = 86400000;
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const midnight = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
const hhmm = (ms: number) => new Date(ms).toTimeString().slice(0, 5);
const endOf = (c: Contest) => Date.parse(c.start) + c.minutes * 60000;
/** "3 h 12 m", "12 m", "2 d 4 h": the two largest units */
export function span(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 60) return `${m} m`;
  if (m < 1440) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} m` : ''}`;
  return `${Math.floor(m / 1440)} d${Math.floor((m % 1440) / 60) ? ` ${Math.floor((m % 1440) / 60)} h` : ''}`;
}
const dayName = (ms: number, now: number) => {
  const d = Math.round((midnight(ms) - midnight(now)) / DAY);
  const at = new Date(ms);
  return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `${WD[at.getDay()]} ${at.getDate()} ${MON[at.getMonth()]}`;
};

/** His filters, shared by the page, the bar and the notices: platforms switched off, and rated only. */
export function useContestFilter() {
  const [off, setOff] = useStored<string[]>('contests.off', [], isStringList);
  const [ratedOnly, setRatedOnly] = useStored('contests.rated', false, (v) => typeof v === 'boolean');
  const keep = (c: Contest) => !off.includes(c.platform) && (!ratedOnly || c.rated === true);
  return { off, setOff, ratedOnly, setRatedOnly, keep };
}

/** Contests that start today (local day) and are not over. */
export const todays = (list: Contest[], now: number) => list.filter((c) => midnight(Date.parse(c.start)) === midnight(now) && endOf(c) > now);

/** The bar on top of every page on a day with a contest; × takes it away for the day (today's contests, for good). */
export function ContestBar({ data, quiet, onOpen }: { data: Data | null; quiet: boolean; onOpen(): void }) {
  const now = useNow(30000);
  const { keep } = useContestFilter();
  const [hidden, setHidden] = useStored<string[]>('contests.hidden', [], isStringList);
  const key = (c: Contest) => `${c.platform}:${c.id}`;
  const list = todays(data?.list ?? [], now).filter((c) => keep(c) && !hidden.includes(key(c)));
  useNotices(list, now);
  if (quiet || !list.length) return null;
  const c = list[0];
  const start = Date.parse(c.start);
  return (
    <div className="ct-bar" data-contest={key(c)}>
      <Trophy aria-hidden="true" />
      <b>Today</b>
      <a href={c.url}>{c.name}</a>
      <span className="ct-bar-meta num"><span className="pf-name"><PlatformIcon id={c.platform} />{platformName(c.platform)}</span> · {start > now ? `${hhmm(start)} · in ${span(start - now)}` : `running · ends in ${span(endOf(c) - now)}`}</span>
      {list.length > 1 && <button type="button" className="ct-bar-more" onClick={onOpen}>+{list.length - 1} more</button>}
      <span className="space" />
      <IconButton icon={X} size="sm" label="Hide for today" data-action="contest-hide" onClick={() => setHidden((h) => [...h.slice(-50), ...list.map(key)])} />
    </div>
  );
}

/** Desktop notices, once each: in the morning for a contest of today, and 30 minutes before it starts. Only after he
 *  switched them on (the browser asks once, on that click). */
function useNotices(list: Contest[], now: number) {
  const [sent, setSent] = useStored<string[]>('contests.noticed', [], isStringList);
  const [on] = useStored('contests.notify', false, (v) => typeof v === 'boolean');
  useEffect(() => {
    if (!on || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const fresh: string[] = [];
    for (const c of list) {
      const start = Date.parse(c.start);
      const say = (kind: string, body: string) => {
        const k = `${kind}:${c.platform}:${c.id}`;
        if (sent.includes(k) || fresh.includes(k)) return;
        fresh.push(k);
        new Notification(c.name, { body, tag: k });
      };
      if (start - now <= 30 * 60000 && start > now) say('soon', `${platformName(c.platform)} · starts at ${hhmm(start)}, in ${span(start - now)}`);
      else if (start > now) say('day', `${platformName(c.platform)} · today at ${hhmm(start)}`);
    }
    if (fresh.length) setSent((s) => [...s.slice(-100), ...fresh]);
  }, [list.map((c) => c.id).join('|'), Math.floor(now / 60000), on]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function Contests({ data, onSynced }: { data: Data | null; onSynced(d: Data): void }) {
  const now = useNow(30000);
  const { off, setOff, ratedOnly, setRatedOnly, keep } = useContestFilter();
  const [notify, setNotify] = useStored('contests.notify', false, (v) => typeof v === 'boolean');
  const [syncing, setSyncing] = useState(false);
  const sync = () => {
    setSyncing(true);
    api<Data>('POST', 'contests/sync').then(onSynced, (e) => toast({ tone: 'error', message: `Contests not read: ${e.message}` })).finally(() => setSyncing(false));
  };
  const askNotify = (want: boolean) => {
    if (!want) return setNotify(false);
    if (typeof Notification === 'undefined') return toast({ tone: 'error', message: 'This window cannot show desktop notices' });
    void Notification.requestPermission().then((p) => {
      setNotify(p === 'granted');
      if (p !== 'granted') toast({ tone: 'error', message: 'Desktop notices are blocked for this window' });
    });
  };

  const all = (data?.list ?? []).filter((c) => endOf(c) > now);
  const platforms = [...new Set(all.map((c) => c.platform))].sort();
  const list = all.filter(keep);
  // a contest that runs for days is not what he came for: those go last, so the next start is the first row
  const running = list.filter((c) => Date.parse(c.start) <= now && c.minutes <= 1440);
  const longRun = list.filter((c) => Date.parse(c.start) <= now && c.minutes > 1440);
  const coming = list.filter((c) => Date.parse(c.start) > now);
  const groups: [string, Contest[]][] = []; // [day name, its contests]
  for (const c of coming) {
    const name = dayName(Date.parse(c.start), now);
    if (groups[groups.length - 1]?.[0] === name) groups[groups.length - 1][1].push(c);
    else groups.push([name, [c]]);
  }
  const bad = Object.entries(data?.errors ?? {});
  const week = Array.from({ length: 7 }, (_, i) => midnight(now) + i * DAY + DAY / 2).map((noon) => ({ noon, list: coming.filter((c) => midnight(Date.parse(c.start)) === midnight(noon)) }));

  const row = (c: Contest, live: boolean) => {
    const start = Date.parse(c.start);
    return (
      <li key={`${c.platform}:${c.id}`} className="ct-row" data-contest={`${c.platform}:${c.id}`}>
        <span className={`ct-when num${!live && start - now < 3600000 ? ' is-soon' : ''}`}><b>{live ? 'now' : hhmm(start)}</b><small>{live ? `ends in ${span(endOf(c) - now)}` : `in ${span(start - now)}`}</small></span>
        <span className="ct-main"><a href={c.url} data-tip={c.name}>{c.name}</a>
          <small><span className="pf-name"><PlatformIcon id={c.platform} />{platformName(c.platform)}</span> · {span(c.minutes * 60000)}{c.rated === true ? <> · <b>Rated</b></> : c.rated === false ? ' · Unrated' : ''}</small></span>
      </li>
    );
  };

  return (
    <div className="view-contests">
      <ViewHeader view="contests">
        <span className="stamp num" data-tip="The contest lists are read when the app starts and every 30 minutes">
          {bad.length > 0 && <Verdict v="active" data-tip={`${bad.map(([id, why]) => `${platformName(id)}: ${why}`).join('\n')}\nThe contests read before stay.`}>{bad.length === 1 ? platformName(bad[0][0]) : bad.length} not read</Verdict>}
          {data?.at ? `synced ${hhmm(Date.parse(data.at))}` : 'not synced yet'}</span>
        <IconButton icon={RefreshCw} size="sm" label="Read the contest lists now" data-action="contests-sync" disabled={syncing} onClick={sync} />
      </ViewHeader>
      {!all.length ? (
        <div className="panel"><EmptyState icon={Trophy} title={data?.at ? 'No contest listed' : 'No contests read yet'} actions={<Button icon={RefreshCw} busy={syncing} onClick={sync}>Read now</Button>} /></div>
      ) : (
        <>
          <div className="ct-tools" role="group" aria-label="Which contests show">
            {/* ct-picks: the dashboard's tick-box look for chips that take things out of a view */}
            <div className="ct-picks">
            {platforms.map((id) => (
              <ToggleChip key={id} pressed={!off.includes(id)} icon={Check} data-platform={id} onChange={(on) => setOff((o) => (on ? o.filter((x) => x !== id) : [...o, id]))}><PlatformIcon id={id} />{platformName(id)}</ToggleChip>
            ))}
            <span className="ct-sep" />
            <ToggleChip pressed={ratedOnly} icon={Check} data-filter="rated" onChange={setRatedOnly}>Rated only</ToggleChip>
            </div>
            <span className="space" />
            <div className="ct-picks"><ToggleChip pressed={notify} icon={Check} data-filter="notify" data-tip={'Desktop notice in the morning of a contest day\nand 30 minutes before the start'} onChange={askNotify}>Notify me</ToggleChip></div>
          </div>
          <ol className="ct-week panel" aria-label="The next 7 days">
            {week.map(({ noon, list: day }, i) => (
              <li key={noon} className={`ct-day${i === 0 ? ' is-today' : ''}`}>
                {(() => {
                  const body = (<>
                    <span className="ct-day-name">{i === 0 ? 'Today' : WD[new Date(noon).getDay()]}<b className="num">{new Date(noon).getDate()}</b></span>
                    {day.slice(0, 3).map((c) => <span key={`${c.platform}:${c.id}`} className="ct-day-item" data-tip={`${c.name} · ${platformName(c.platform)}`}><i className="num">{hhmm(Date.parse(c.start))}</i><span className="pf-name"><PlatformIcon id={c.platform} />{platformName(c.platform)}</span></span>)}
                    {day.length > 3 && <span className="ct-day-item">+{day.length - 3} more</span>}
                  </>);
                  // a day with contests is a button: it brings that day's rows into view
                  return day.length ? <button type="button" className="ct-day-go" aria-label={`${dayName(noon, now)}: ${day.length} contest${day.length === 1 ? '' : 's'}, show in the list`}
                    onClick={() => document.querySelector(`.ct-list [data-day="${dayName(noon, now)}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>{body}</button> : <div className="ct-day-go">{body}</div>;
                })()}
              </li>
            ))}
          </ol>
          <div className="ct-list panel">
            {!list.length && <EmptyState icon={Trophy} title="Nothing matches these filters" />}
            {running.length > 0 && <section><h2>Running now</h2><ul>{running.map((c) => row(c, true))}</ul></section>}
            {groups.map(([name, items]) => <section key={name} data-day={name}><h2>{name}</h2><ul>{items.map((c) => row(c, false))}</ul></section>)}
            {longRun.length > 0 && <section><h2>Running for days</h2><ul>{longRun.map((c) => row(c, true))}</ul></section>}
          </div>
        </>
      )}
    </div>
  );
}
