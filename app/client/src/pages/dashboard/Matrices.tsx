// Two matrix heat maps: solved by topic x level, and mistakes by tag x week. Cells print their number; the hover card has the exact value.
import { HoverCard, topicName, Verdict } from '../../ui';
import { COUNT_STEPS, cBin, dm, Legend, missBin, monthLabels, plural, type Stats } from './heat';
import { groupsOf } from './ProgressMap';

export function LevelMatrix({ stats }: { stats: Stats }) {
  const groups = groupsOf(stats.topics);
  const byTopic = new Map(stats.topics.map((t) => [t.topic, t]));
  const head = <div className="lm-row lm-head"><span />{[1, 2, 3, 4, 5].map((n) => <span key={n} className="num">L{n}</span>)}</div>;
  const block = (gs: typeof groups) => (
    <div className="lm-block">
      {head}
      {gs.map((gr) => (
        <div key={gr.name} className="lm-group-wrap">
          <div className="lm-group">{gr.name}</div>
          {gr.topics.map((t) => t.practised ? (
            <div key={t.topic} className="lm-row" data-topic={t.topic}>
              <span className="lm-name">{topicName(t.topic)}</span>
              {t.byLevel.map((n, i) => <i key={i} className={`cell ${t.byLevelTotal[i] ? cBin(n) : 'is-none'}`} data-card={`l:${t.topic}:${i}`} data-n={n} role="img" aria-label={`${topicName(t.topic)}, level ${i + 1}: ${n} solved`}>{n || ''}</i>)}
            </div>
          ) : (
            <div key={t.topic} className="lm-row is-untried" data-topic={t.topic}>
              <span className="lm-name">{topicName(t.topic)}</span>
              <i className="lm-never is-never" data-card={`l:${t.topic}:-`} role="img" aria-label={`${topicName(t.topic)}: never tried`} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
  const card = (key: string) => {
    const [, topic, lv] = key.split(':'), t = byTopic.get(topic);
    if (!t) return null;
    if (lv === '-') return <><b>{topicName(topic)}</b> · never tried</>;
    const i = +lv;
    return <><b>{topicName(topic)}</b> · level {i + 1} · {t.byLevelTotal[i] ? <>{t.byLevel[i]} of {plural(t.byLevelTotal[i], 'problem')} solved</> : 'no problems yet'}</>;
  };
  // two blocks so 26 rows stay short: the first two groups, then the rest
  return (
    <section className="levels panel" aria-label="Solved by topic and level">
      <header className="panel-head">
        <h2 className="panel-title">Solved by topic and level</h2><span className="space" />
        <Legend pre="0" steps={COUNT_STEPS} post="solved" /><span className="legend"><i className="cell is-never" />never tried</span><span className="legend"><i className="cell is-none" />no problems</span>
      </header>
      <HoverCard render={card}><div className="lm">{block(groups.slice(0, 2))}{block(groups.slice(2))}</div></HoverCard>
    </section>
  );
}

export function MistakesMatrix({ stats }: { stats: Stats }) {
  const { weekStarts, rows } = stats.mistakeWeeks;
  const week = new Map(rows.map((r) => [r.tag, r]));
  const months = monthLabels(weekStarts);
  const card = (key: string) => {
    const [, tag, i] = key.split(':'), r = week.get(tag);
    if (!r) return null;
    return <><b>{tag}</b> · week of {dm(weekStarts[+i])} · {plural(r.counts[+i], 'mistake')}</>;
  };
  return (
    <section className="mweeks panel" aria-label="Mistakes by week">
      <header className="panel-head">
        <h2 className="panel-title">Mistakes by week</h2><span className="panel-sub">12 weeks</span><span className="space" />
        <Legend steps={[['m1', '1'], ['m2', '2'], ['m3', '3'], ['m4', '4+']]} post="a week" />
      </header>
      {stats.mistakes.length === 0 ? <span className="chip chip-empty">no mistakes logged yet</span> : (
        <HoverCard render={card}>
          <div className="mm">
            <div className="mm-row mm-head"><span /><span />{months.map((m, i) => <span key={i}>{m}</span>)}<span /><span /></div>
            <div className="mm-row mm-head">
              <span /><span>older</span>
              {weekStarts.map((w, i) => <span key={w} className={`num${i === 11 ? ' is-now' : ''}`} data-tip={`week of ${dm(w)}`}>{i === 11 ? 'now' : +w.slice(8)}</span>)}
              <span>all</span><span />
            </div>
            {stats.mistakes.map((m) => {
              const r = week.get(m.tag);
              if (!r) return null;
              return (
                <div key={m.tag} className="mm-row" data-tag={m.tag}>
                  <code className="mm-tag" data-tip={m.meaning}>{m.tag}</code>
                  <span className="mm-older num">{r.older || ''}</span>
                  {r.counts.map((n, i) => <i key={i} className={`cell ${missBin(n)}`} data-card={`m:${m.tag}:${i}`} data-n={n} role="img" aria-label={`${m.tag}, week of ${dm(weekStarts[i])}: ${n}`}>{n || ''}</i>)}
                  <b className="mm-all num">{m.total}</b>
                  <Verdict v={m.status} data-status={m.status} />
                </div>
              );
            })}
          </div>
        </HoverCard>
      )}
    </section>
  );
}
