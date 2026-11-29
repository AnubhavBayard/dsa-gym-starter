// The activity calendar and "work on next".
import { useState } from 'react';
import { Chip, HoverCard, topicName } from '../../ui';
import { Bug, Sprout, Target } from '../../ui/icons';
import { addDays, COUNT_STEPS, cBin, dm, Legend, mBin, monthLabels, plural, type Stats, WD } from './heat';

const WEEKS = 52; // drawn in full: 26 shown, 40 when the panel has the whole row (view 1000px or less), 52 from a 1400px view (dashboard.css)

export function Activity({ stats, today, monday }: { stats: Stats; today: string; monday: string }) {
  const [mode, setMode] = useState<'days' | 'accepted'>('days');
  const { days, accepted } = stats.calendar;
  const series = stats.calendar[mode];
  const start = addDays(monday, -(WEEKS - 1) * 7);
  const weeks = Array.from({ length: WEEKS }, (_, w) => Array.from({ length: 7 }, (_, d) => addDays(start, w * 7 + d)));
  const m52 = monthLabels(weeks.map((w) => w[0])), m26 = monthLabels(weeks.slice(26).map((w) => w[0]));
  const win = (n: number) => {
    const from = weeks[WEEKS - n][0], inside = Object.entries(series).filter(([d]) => d >= from);
    return `${inside.reduce((a, [, c]) => a + c, 0)} ${mode === 'days' ? 'submissions' : 'accepted'} · ${plural(inside.length, 'day')} · ${n} weeks`;
  };
  // one tab stop with arrow keys (chronological), instead of a stop on every day in weekday-major DOM order
  const latest = Object.keys(days).filter((d) => d <= today).sort().pop();
  const [stop, setStop] = useState<string | null>(null);
  const tabDay = stop ?? (latest && latest >= weeks[WEEKS - 26][0] ? latest : today);
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = ({ ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 } as Record<string, number>)[e.key], day = (e.target as HTMLElement).dataset.day;
    if (!step || !day) return;
    e.preventDefault();
    e.currentTarget.querySelector<HTMLElement>(`[data-day="${addDays(day, step)}"]`)?.focus();
  };
  const card = (day: string) => {
    const n = days[day] ?? 0, ac = accepted[day] ?? 0, d = (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7;
    return <>{WD[d]} {dm(day)} · {plural(n, 'submission')} · {ac} accepted</>;
  };
  return (
    <section className="activity panel" aria-label="Activity calendar" data-mode={mode}>
      <header className="panel-head">
        <h2 className="panel-title">Activity</h2>
        <span className="panel-sub num"><span className="only-26">{win(26)}</span><span className="only-40">{win(40)}</span><span className="only-52">{win(52)}</span></span>
        <span className="space" />
        <div className="seg seg-sm" role="group" aria-label="Colour the grid by" data-tip="Colour the grid by all submissions or by accepted ones">
          <button type="button" className={mode === 'days' ? 'is-on' : ''} aria-pressed={mode === 'days'} onClick={() => setMode('days')}>Submissions</button>
          <button type="button" className={mode === 'accepted' ? 'is-on' : ''} aria-pressed={mode === 'accepted'} onClick={() => setMode('accepted')}>Accepted</button>
        </div>
      </header>
      <HoverCard render={(k) => (k > today ? null : card(k))}>
        <div className="cal" onKeyDown={move}>
          <div className="cal-months"><span />{weeks.map((_, i) => (i < 26
            ? <span key={i} className={i < 12 ? 'wk-old' : 'wk-old wk-mid'}>{m52[i]}</span>
            : <span key={i}>{m26[i - 26] === m52[i] ? m26[i - 26] : <><i className="only-26">{m26[i - 26]}</i><i className="only-52 only-40">{m52[i]}</i></>}</span>))}
          </div>
          {WD.map((d, di) => (
            <div key={d} className="cal-row">
              <span className="cal-wd">{di % 2 === 0 ? d : ''}</span>
              {weeks.map((w, wi) => {
                const day = w[di], old = wi < 12 ? ' wk-old' : wi < 26 ? ' wk-old wk-mid' : '';
                if (day > today) return <i key={wi} className={`cell is-future${old}`} />;
                const n = series[day] ?? 0;
                return <i key={wi} className={`cell ${cBin(n)}${day === today ? ' is-today' : ''}${old}`} data-card={day} data-day={day} data-n={n}
                  role="img" aria-label={`${d} ${dm(day)}: ${plural(n, mode === 'days' ? 'submission' : 'accepted submission')}`}
                  tabIndex={day === tabDay ? 0 : -1} onFocus={() => setStop(day)} />;
              })}
            </div>
          ))}
        </div>
      </HoverCard>
      <div className="cal-foot"><Legend pre="0" steps={COUNT_STEPS} post="a day" /></div>
    </section>
  );
}

/** The three `lacking` lines of `gym stats`, as chips that act. Only the text of the lines is read here. */
export function parseLacking(line: string): { none: boolean; items: { name: string; n: number | null }[]; more: number } {
  const body = line.slice(line.indexOf(':') + 1).trim();
  if (/^(none|nothing)/.test(body)) return { none: true, items: [], more: 0 };
  let more = 0;
  const items = body.replace(/\.$/, '').split(/,\s*(?:and\s+)?/).filter((x) => {
    const m = /^(\d+) more$/.exec(x);
    if (m) more = +m[1];
    return !m;
  }).map((x) => {
    const m = /^(.*?)(?: \((\d+)\))?$/.exec(x)!;
    return { name: m[1], n: m[2] === undefined ? null : +m[2] };
  });
  return { none: false, items, more };
}

const NO_COACH = 'The coach is unavailable';

export function WorkNext({ stats, off, onTopic, onMistake }: { stats: Stats; off: boolean; onTopic(topic: string): void; onMistake(tag: string): void }) {
  const [weak, never, miss] = stats.lacking.map(parseLacking);
  const topic = new Map(stats.topics.map((t) => [t.topic, t]));
  const tag = new Map(stats.mistakes.map((m) => [m.tag, m]));
  const moreMiss = stats.mistakes.filter((m) => m.status === 'active').length - miss.items.length; // gym stats lists the top three
  return (
    <section className="next panel" aria-label="Work on next">
      <header className="panel-head"><h2 className="panel-title">Work on next</h2></header>
      <div className="next-rows">
      <div className="next-row" data-group="weak">
        <span className="next-label"><Target aria-hidden="true" />Weakest<small>by mastery</small></span>
        <div className="next-chips">
          {weak.none ? <Chip kind="empty">nothing practised yet</Chip> : weak.items.map((x) => {
            const t = topic.get(x.name);
            return t && (
              <button key={x.name} type="button" className="chip chip-act" disabled={off} data-topic={x.name} data-tip={off ? NO_COACH : `Ask for a ${topicName(x.name)} problem · mastery ${t.mastery} of 100`} onClick={() => onTopic(x.name)}>
                <i className={`cell cell-mini ${mBin(t)}`}>{t.mastery}</i>{topicName(x.name)}
              </button>
            );
          })}
        </div>
      </div>
      <div className="next-row" data-group="never">
        <span className="next-label"><Sprout aria-hidden="true" />Never tried</span>
        <div className="next-chips">
          {never.none ? <Chip kind="empty">every topic tried</Chip> : never.items.map((x) => (
            <button key={x.name} type="button" className="chip chip-act" disabled={off} data-topic={x.name} data-tip={off ? NO_COACH : `Ask for a ${topicName(x.name)} problem`} onClick={() => onTopic(x.name)}>
              <i className="cell cell-mini is-never" />{topicName(x.name)}
            </button>
          ))}
          {never.more > 0 && <Chip className="num" data-tip="Pick any topic on the progress map">+{never.more} more</Chip>}
        </div>
      </div>
      <div className="next-row" data-group="mistakes">
        <span className="next-label"><Bug aria-hidden="true" />Mistakes<small>active, last 14 d</small></span>
        <div className="next-chips">
          {miss.none ? <Chip kind="empty">none in the last 14 days</Chip> : [...miss.items].sort((a, b) => (tag.get(b.name)?.total ?? 0) - (tag.get(a.name)?.total ?? 0)).map((x) => { // in the order of the ×n they print
            const m = tag.get(x.name);
            return (
              <button key={x.name} type="button" className="chip chip-act" disabled={off} data-tag={x.name} onClick={() => onMistake(x.name)}
                data-tip={off ? NO_COACH : `${m ? `${m.meaning}\nseen ${m.total} times, ${m.last14} in the last 14 days\n` : ''}Ask for a problem that avoids it`}>
                <code>{x.name}</code><b className="seen num">×{m ? m.total : x.n}</b>
              </button>
            );
          })}
          {moreMiss > 0 && <a className="chip chip-problem num" href="#/learnings" data-tip="Every mistake is on Learnings">+{moreMiss} more</a>}
        </div>
      </div>
      </div>
    </section>
  );
}
