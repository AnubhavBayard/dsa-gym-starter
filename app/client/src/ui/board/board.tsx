// The kit board: every kit component in its states, on the served app (/src/ui/board/kit.html).
// For page builders to look at, and for test/ui/check-shell.js (Markdown problem chips and code highlighting).
// Not linked from the app.
import '@fontsource-variable/archivo';
import '@fontsource-variable/jetbrains-mono';
import '../../styles/tokens.css';
import '../../styles/base.css';
import '../../styles/ui.css';
import '../../styles/shell.css';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from '../../api';
import { installDesktop } from '../../shell/desktop';
import {
  BlockError, Button, Chip, confirmDialog, DialogHost, EmptyState, HoverCard, IconButton, Icons, Keys, Level, loadMonaco, Markdown, Meter,
  ProblemRefs, type ProblemRef, promptDialog, Score, Section, Skeleton, Status, Switch, Tabs, toast, ToastHost, ToggleChip, TooltipHost, Verdict,
} from '..';

const NOTE = (ids: string[]) => `## Approach

Halve the range while it can still hold the answer: \`lo <= hi\`, never \`lo < hi\`.

Saved: ${ids.map((id) => `\`${id}\``).join(' ')} and an unknown \`p9999-not-here\`.

\`\`\`cpp
int lo = 0, hi = n - 1; // both ends included
while (lo <= hi) { int mid = lo + (hi - lo) / 2; if (a[mid] == x) return mid; }
\`\`\`
`;

function Board() {
  const [problems, setProblems] = useState<ProblemRef[]>([]);
  const [on, setOn] = useState(true);
  const [tab, setTab] = useState('a');
  useEffect(() => { api<{ problems: ProblemRef[] }>('GET', 'boot').then((b) => setProblems(b.problems)); }, []);
  const row = (label: string, body: React.ReactNode) => <div className="board-row"><span className="field-label">{label}</span><div className="pick">{body}</div></div>;
  return (
    <ProblemRefs.Provider value={{ problems, open: (id) => toast({ message: <>open <code>{id}</code></> }) }}>
      <main className="board">
        <section className="panel board-panel">
          {row('Buttons', <><Button variant="primary" icon={Icons.Play}>Practise</Button><Button icon={Icons.Play}>Default</Button><Button variant="ghost" icon={Icons.Play}>Ghost</Button>
            <Button variant="danger" icon={Icons.Trash2}>Delete<Keys combo="Enter" /></Button><Button disabled icon={Icons.Play}>Disabled</Button><Button busy>Working</Button>
            <Button size="sm">Small</Button><IconButton icon={Icons.Pencil} label="Edit" kbd="E" /><Switch checked={on} onChange={setOn}>Auto-review</Switch></>)}
          {row('Verdict', <>{['AC', 'WA', 'TLE', 'RE', 'CE', 'active', 'fading', 'fixed'].map((v) => <Verdict key={v} v={v} />)}</>)}
          {row('Problem', <>{['new', 'attempted', 'solved', 'studied'].map((s) => <Status key={s} status={s} />)}<Level n={3} /><Level n={2} show="word" /><span className="seen">×2</span></>)}
          {row('Chips', <><Chip>Binary search</Chip><Chip icon={Icons.Clock}>1 s</Chip><Chip kind="empty">none yet</Chip><ToggleChip pressed onChange={() => {}}>Selected</ToggleChip><ToggleChip pressed={false} onChange={() => {}}>Default</ToggleChip></>)}
          {row('Coach', <><span className="pill pill-idle"><i className="dot" />Idle</span><span className="pill pill-busy"><Icons.Loader className="spin" />Reviewing</span><span className="pill pill-off"><i className="dot dot-off" />Unavailable</span></>)}
          {row('Meters', <><span style={{ width: 120 }}><Meter value={3} max={5} label="3 of 5" /></span><Score value={87} /><Score value={null} /></>)}
          {row('Heat', <HoverCard render={(k) => <>mastery <b>{k}</b></>}><span className="pick">{[0, 1, 20, 40, 60, 80].map((n, i) => <i key={n} className={`cell cell-mini h${i}`} data-card={n} tabIndex={0}>{n}</i>)}<i className="cell cell-mini is-never" data-card="never" tabIndex={0} /></span></HoverCard>)}
          {row('Overlays', <><Button onClick={() => void confirmDialog({ title: 'Delete "Last occurrence"?', body: 'Removes the branch.', confirmLabel: 'Delete', danger: true })}>Confirm</Button>
            <Button onClick={() => void promptDialog({ title: 'New topic', label: 'Name', icon: Icons.Plus, validate: (v) => (v ? null : 'A name is needed.') })}>Prompt</Button>
            <Button onClick={() => toast({ tone: 'info', message: <>New from the coach <b>Count Pairs</b></>, action: { label: 'Open now', run() {} } })}>Toast</Button>
            <Button onClick={() => toast({ tone: 'error', message: 'Could not save notes/binary-search.md', action: { label: 'Retry', run() {} } })}>Error toast</Button>
            <Button data-tip="Judge on all 12 tests" data-kbd="Ctrl+Shift+Enter" icon={Icons.Send}>Tooltip</Button></>)}
          <Tabs label="Demo" value={tab} onChange={setTab} items={[{ id: 'a', label: 'Statement' }, { id: 'b', label: <>Submissions<span className="count num">1</span></> }]} />
        </section>
        <Section id="board-md" title="Markdown" count={1}><Markdown text={NOTE(problems.slice(0, 2).map((p) => p.id))} /></Section>
        <section className="panel board-panel"><EmptyState icon={Icons.ListChecks} title="No problem matches" actions={<Button icon={Icons.Plus}>New problem</Button>}>Clear the filter or ask for a new one.</EmptyState>
          <Skeleton /><BlockError title="Could not read gym stats" last="20 Nov 19:52" onRetry={() => {}} /></section>
      </main>
      <DialogHost /><ToastHost /><TooltipHost />
    </ProblemRefs.Provider>
  );
}

installDesktop();
void loadMonaco();
createRoot(document.getElementById('root')!).render(<Board />);
