import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../../api';
import { BlockError, Button, EmptyState, Markdown, Skeleton, toast } from '../../ui';
import { ChevronRight, FileText, GraduationCap, type LucideIcon, NotebookPen, Play, RefreshCw, ThumbsUp } from '../../ui/icons';
import { ViewHeader } from '../../shell/ViewHeader';
import { dayTime } from '../../ui/format';
import { Concepts } from './Concepts';
import { Mistakes } from './Mistakes';
import { headline, Inline, type MistakeStat, type Parsed, plain, shortDate, type Weeks } from './text';
import './learnings.css';

/** View width (px) from which the page has its three columns and shows more of what is folded at narrower widths. Same number as the CSS container query. */
const ROOMY = 1300;

interface Data { markdown: string; parsed: Parsed; mistakes: MistakeStat[]; weeks: Weeks }

/** One numbered card per item of "Next focus". Practise asks the coach for a problem on the full item. */
function Focus({ items }: { items: string[] }) {
  const [busy, setBusy] = useState<number | null>(null);
  const practise = async (i: number) => {
    setBusy(i);
    try {
      await api('POST', 'coach/focus', { text: plain(items[i]) });
      toast({ tone: 'info', message: <>Asked the coach for a problem on <b>{plain(headline(items[i]))}</b></> });
    } catch (e: any) {
      toast({ tone: 'error', message: e.message });
    } finally {
      setBusy(null);
    }
  };
  return (
    <section className="focus-row" aria-label="Next focus">
      {items.map((t, i) => (
        <article key={i} className={`focus-card panel${i === 0 ? ' is-first' : ''}`} aria-label={`Focus ${i + 1}`}>
          <b className="focus-n num" aria-hidden="true" />
          <p className="focus-text" data-tip={plain(t)}><Inline text={headline(t)} /></p>
          <Button size="sm" variant={i === 0 ? 'primary' : undefined} icon={Play} busy={busy === i} disabled={busy !== null} onClick={() => practise(i)} aria-label="Practise this" tip="Practise this: asks the coach for a problem">{null}</Button>
        </article>
      ))}
    </section>
  );
}

/** A folded list, closed at every width (its items are sentences); the head shows how many. */
function List({ id, icon: Icon, title, items }: { id: string; icon: LucideIcon; title: string; items: string[] }) {
  return items.length ? (
    <details className="fold panel" data-fold={id}>
      <summary><ChevronRight className="fold-arrow" aria-hidden="true" /><Icon aria-hidden="true" /><h2 className="panel-title">{title}</h2><b className="count num">{items.length}</b></summary>
      <ul className="fold-list">{items.map((t, i) => <li key={i}><Inline text={t} /></li>)}</ul>
    </details>
  ) : null;
}

/** gym/learnings.md, read-only and live: the coach's notebook as designed components. Words come from `parsed`, numbers from gym stats. */
export function Learnings({ dataVersion }: { dataVersion: number }) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState<string | null>(null); // why the last load failed
  const latest = useRef(0);
  const [lastOk, setLastOk] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const hasContent = !!data?.markdown.trim(); // the page's root div exists only then
  const [roomy, setRoomy] = useState(false); // the view is wide enough for three columns: show more without a click
  useLayoutEffect(() => {
    const view = root.current?.parentElement;
    if (!view) return;
    const watch = new ResizeObserver(([e]) => setRoomy(e.contentRect.width >= ROOMY));
    watch.observe(view);
    return () => watch.disconnect();
  }, [hasContent]);
  const load = useCallback(() => {
    const n = ++latest.current; // a slower, older answer must not overwrite a newer one
    return Promise.all([api('GET', 'learnings'), api('GET', 'stats')]).then(
      ([l, s]) => { if (n === latest.current) { setData({ markdown: l.markdown ?? '', parsed: l.parsed, mistakes: s.mistakes, weeks: s.mistakeWeeks }); setFailed(null); setLastOk(Date.now()); } },
      (e) => n === latest.current && setFailed(e instanceof TypeError ? 'Is the server running?' : e.message), // fetch throws a TypeError when it cannot reach the server
    );
  }, []);
  useEffect(() => { load(); }, [load, dataVersion]); // the server bumps dataVersion when a gym file changes

  const err = failed && <BlockError title="Could not read the learnings" last={lastOk ? dayTime(lastOk) : undefined} detail={failed} onRetry={load} />;
  if (!data) return <div className="view-learnings">{err || <Skeleton widths={[30, 90, 70, 50]} />}</div>;
  const p = data.parsed;
  if (!data.markdown.trim()) {
    return (
      <div className="view-learnings">
        <ViewHeader view="learnings" title="Learnings" />
        {err}
        <div className="panel learn-empty"><EmptyState icon={NotebookPen} title="Nothing here yet">The coach writes this as you practise.</EmptyState></div>
      </div>
    );
  }
  return (
    <div className="view-learnings" ref={root}>
      <ViewHeader view="learnings" title="Learnings" meta={p.updated && <span className="stamp" role="img" aria-label={`Updated ${shortDate(p.updated)}`} data-tip={`The coach updated this on ${shortDate(p.updated)}`}><RefreshCw aria-hidden="true" /></span>} />
      {err}
      {p.focus.length > 0 && <Focus items={p.focus} />}
      <div className="learn-grid">
        <Mistakes rows={data.mistakes} weeks={data.weeks} p={p} />
        <Concepts items={p.concepts} roomy={roomy} />
        <div className="learn-folds">
          <List id="going-well" icon={ThumbsUp} title="Going well" items={p.goingWell} />
          <List id="teaching" icon={GraduationCap} title="Teaching style" items={p.teaching} />
          {p.other.map((o) => (
            <details key={o.title} className="fold panel">
              <summary><ChevronRight className="fold-arrow" aria-hidden="true" /><FileText aria-hidden="true" /><h2 className="panel-title">{o.title}</h2></summary>
              <div className="fold-body"><Markdown text={o.markdown} /></div>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
