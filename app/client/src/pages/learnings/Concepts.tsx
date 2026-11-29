import { useState } from 'react';
import { Button, Chip, toast, ToggleChip } from '../../ui';
import { GraduationCap, Sprout } from '../../ui/icons';
import { api } from '../../api';
import { Inline, type Parsed, plain } from './text';

const STAGES = [['introduced', 1], ['explained', 2], ['practised', 3], ['solid', 4], ['unsorted', 0]] as const;
/** Chips shown per stage before a "+n" chip folds the rest (a stage can hold many concepts). */
const SHOWN = 3;
const WORD = (s: string) => s[0].toUpperCase() + s.slice(1);

/** The coach's concepts as a status board. One chip opens its note and a button that asks the coach to teach it. */
export function Concepts({ items, roomy }: { items: Parsed['concepts']; roomy: boolean }) {
  const cap = roomy ? SHOWN * 2 : SHOWN;
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wide, setWide] = useState<string[]>([]); // stages opened to show every chip
  const c = items.find((x) => x.name === picked);
  const teach = async () => {
    setBusy(true);
    try {
      await api('POST', 'coach/teach', { text: plain(c!.name) });
      toast({ tone: 'info', message: <>Asked the coach to teach <b>{plain(c!.name)}</b></> });
    } catch (e: any) {
      toast({ tone: 'error', message: e.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="concepts panel" aria-label="Concepts">
      <header className="panel-head"><Sprout aria-hidden="true" /><h2 className="panel-title">Concepts</h2></header>
      {STAGES.map(([id, dots]) => {
        const here = items.filter((x) => (x.status ?? 'unsorted') === id);
        if (id === 'unsorted' && !here.length) return null;
        const list = here.filter((x, i) => i < cap || wide.includes(id) || x.name === picked); // the picked chip stays, even when "Less" folds its stage
        return (
          <div className="stage-row" key={id}>
            <span className="stage-dots" aria-hidden="true">{[1, 2, 3, 4].map((n) => <i key={n} className={n <= dots ? 'on' : undefined} />)}</span>
            <span className="stage-label" data-tip={`${here.length} concept${here.length === 1 ? '' : 's'}`}>{WORD(id)}</span>
            <div className="stage-chips">
              {here.length ? list.map((x) => (
                <ToggleChip key={x.name} data-tip={plain(x.name)} pressed={picked === x.name} onChange={(on) => setPicked(on ? x.name : null)}><Inline text={x.name} /></ToggleChip>
              )) : <Chip kind="empty" aria-label="none">–</Chip>}
              {(list.length < here.length || wide.includes(id)) && (
                <button type="button" className="chip chip-act stage-more num" aria-expanded={wide.includes(id)} onClick={() => setWide((w) => (w.includes(id) ? w.filter((x) => x !== id) : [...w, id]))}>
                  {wide.includes(id) ? 'Less' : `+${here.length - list.length}`}
                </button>
              )}
            </div>
          </div>
        );
      })}
      {c && (
        <div className="concept-open">
          <p><b><Inline text={c.name} /></b>{c.note && <> <Inline text={c.note} /></>}</p>
          <Button size="sm" icon={GraduationCap} busy={busy} disabled={busy} onClick={teach} tip="Asks the coach to teach this">Teach me this</Button>
        </div>
      )}
    </section>
  );
}
