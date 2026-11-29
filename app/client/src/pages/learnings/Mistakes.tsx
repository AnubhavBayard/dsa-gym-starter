import { Bug, ChevronRight, Clock, Trophy, Wrench } from '../../ui/icons';
import { Chip } from '../../ui';
import { missBin } from '../dashboard/heat'; // the same rose steps as the dashboard's mistakes-by-week grid
import { firstSentence, Inline, instances, type MistakeStat, type Parsed, shortDate, type Weeks } from './text';

/** How many repeated mistakes show their fix without a click, at every width (the page's word budget). */
const SHOWN = 3;

/** Numbers and status come from gym stats; the words come from learnings.md by tag, else the tag's meaning. */
function words(m: MistakeStat, p: Parsed) {
  const row = p.mistakes.find((x) => x.tag === m.tag), done = p.fixed.find((x) => x.tag === m.tag);
  return { fix: row?.fix || done?.fix || m.meaning, what: row?.what ?? '', fixedOn: done?.fixedOn ?? '' };
}

function Seen({ m }: { m: MistakeStat }) {
  const when = m.lastSeen ? `, last ${shortDate(m.lastSeen)}` : '';
  return <span className="mistake-seen"><Clock aria-hidden="true" />{m.total === 1 ? 'seen once' : `seen ${m.total} times`}{when}</span>;
}

/** The last 12 weeks as small rose cells, oldest first: when it happened, not only how often. */
function Strip({ counts, from }: { counts: number[]; from: string }) {
  const n = counts.reduce((a, b) => a + b, 0);
  return (
    <span className="mstrip" role="img" aria-label={`${n} in the last 12 weeks`} data-tip={`${n} in the 12 weeks from ${shortDate(from)}, one cell a week, this week last`}>
      {counts.map((c, i) => <i key={i} className={`cell ${missBin(c)}`} />)}
    </span>
  );
}

function Mistake({ m, p, showFix, counts, from }: { m: MistakeStat; p: Parsed; showFix: boolean; counts?: number[]; from: string }) {
  const w = words(m, p);
  const [head, rest] = showFix ? firstSentence(w.fix) : ['', w.fix];
  const what = instances(w.what);
  return (
    <details data-tag={m.tag} className={`mistake${showFix ? ' has-fix' : ''}`}>
      <summary>
        <div className="mistake-row">
          <code className="mistake-tag" data-tip={m.tag.length > 20 ? m.tag : undefined}>{m.tag}</code>
          {counts && <Strip counts={counts} from={from} />}
          <span className="seen num" data-tip={m.total > 1 ? `seen ${m.total} times${m.lastSeen ? ` · last ${shortDate(m.lastSeen)}` : ''}` : undefined}>{m.total > 1 && `×${m.total}`}</span>
          <ChevronRight className="fold-arrow" aria-hidden="true" />
        </div>
        {showFix && <p className="fix"><Wrench aria-hidden="true" /><span><Inline text={head} /></span></p>}
      </summary>
      <div className="mistake-more">
        {rest && <p className={`fix${showFix ? ' fix-rest' : ''}`}>{!showFix && <Wrench aria-hidden="true" />}<span><Inline text={rest} /></span></p>}
        {what.length > 1
          ? <ol className="what what-list">{what.map((t, i) => <li key={i}><Inline text={t} /></li>)}</ol>
          : what.length === 1 && <p className="what"><Inline text={what[0]} /></p>}
        <Seen m={m} />
      </div>
    </details>
  );
}

export function Mistakes({ rows, weeks, p }: { rows: MistakeStat[]; weeks: Weeks; p: Parsed }) {
  const byCount = [...rows].sort((a, b) => b.total - a.total); // the order of the ×n it prints (stable: gym stats order breaks ties)
  const active = byCount.filter((m) => m.status === 'active'), fading = byCount.filter((m) => m.status === 'fading'), fixed = rows.filter((m) => m.status === 'fixed');
  const counts = new Map(weeks.rows.map((r) => [r.tag, r.counts]));
  let shown = 0;
  const row = (m: MistakeStat) => <Mistake key={m.tag} m={m} p={p} showFix={m.total > 1 && shown++ < SHOWN} counts={counts.get(m.tag)} from={weeks.weekStarts[0]} />;
  return (
    <section className="mistakes panel" aria-label="Mistakes">
      <header className="panel-head"><Bug aria-hidden="true" /><h2 className="panel-title">Mistakes</h2><b className="count num" data-tip="active, the same count as the Dashboard">{active.length}</b></header>
      {active.map(row)}
      {fading.length > 0 && <div className="fixed-row"><Clock aria-hidden="true" /><span>Fading</span><b className="count num">{fading.length}</b></div>}
      {fading.map(row)}
      {fixed.length ? (
        <details className="fixed-fold">
          <summary className="fixed-row"><ChevronRight className="fold-arrow" aria-hidden="true" /><Trophy aria-hidden="true" /><span>Fixed</span><b className="count num">{fixed.length}</b></summary>
          <ul className="fixed-list">
            {fixed.map((m) => {
              const w = words(m, p);
              return <li key={m.tag}><code>{m.tag}</code><span className="fix-text"><Inline text={w.fix} /></span>{w.fixedOn && <span className="when">{w.fixedOn}</span>}</li>;
            })}
          </ul>
        </details>
      ) : (
        <div className="fixed-row"><Trophy aria-hidden="true" /><span>Fixed</span><Chip kind="empty" aria-label="none">–</Chip></div>
      )}
    </section>
  );
}
