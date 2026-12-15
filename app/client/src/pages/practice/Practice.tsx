// Practice (the home screen): problem panel | editor over console. The top bar carries the title, the problem's facts
// (topic, level, limits) and Save to notes; the shell adds the timer. Pane sizes go through usePane, so Reset restores them.
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api';
import type { Boot } from '../../App';
import { usePane } from '../../shell/layout';
import { ViewHeader } from '../../shell/ViewHeader';
import { BlockError, Button, Chip, EmptyState, IconButton, Keys, LcMark, Level, Skeleton, toast, topicName } from '../../ui';
import { ArrowRight, Clock, Dumbbell, ExternalLink, Eye, FileCode, ListChecks, PanelLeftOpen, Play, Send } from '../../ui/icons';
import { Divider } from '../../util';
import { Console, type ConsoleTab, type Result, type Reveal } from './Console';
import { Editor, type EditorHandle } from './Editor';
import { type PanelTab, type Problem, ProblemPanel } from './ProblemPanel';
import { SaveToNotes } from './SaveToNotes';
import './practice.css';

interface Props {
  boot: Boot;
  problemId: string | null;
  visible: boolean;
  dataVersion: number;
  onOpened(openedAt: string | null): void;
  onChanged(): void;
  onOpen(id: string): void;
  onBrowse(): void;
}

type SaveState = 'saved' | 'dirty' | 'error';
const putCode = (id: string, code: string, keepalive = false) =>
  fetch(`/api/code/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }), keepalive })
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); });
const seconds = (ms: number) => `${Number((ms / 1000).toFixed(2))} s`;

export function Practice({ boot, problemId, visible, dataVersion, onOpened, onChanged, onOpen, onBrowse }: Props) {
  const [p, setP] = useState<Problem | null>(null);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState<PanelTab>('statement');
  const [result, setResult] = useState<Result | null>(null);
  const [reveal, setReveal] = useState<Reveal | null>(null);
  // topics and difficulty give the approach away, so they stay behind a click; the id makes a new problem start hidden
  const [tagsFor, setTagsFor] = useState<string | null>(null);
  const [busy, setBusy] = useState<'' | 'run' | 'submit'>('');
  const [error, setError] = useState('');
  const [consoleTab, setConsoleTab] = useState<ConsoleTab>('tests');
  const [custom, setCustom] = useState('');
  const [saved, setSaved] = useState<SaveState>('saved');
  // null = the design's default size (CSS); a number once he drags
  const [problemW, setProblemW] = usePane<number | null>('practice.problemW', null);
  const [problemOpen, setProblemOpen] = usePane('practice.problemOpen', true); // false: the panel is a rail with one button
  const [consoleH, setConsoleH] = usePane<number | null>('practice.consoleH', null);
  const [consoleOpen, setConsoleOpen] = usePane('practice.consoleOpen', true);
  const [consoleW, setConsoleW] = usePane<number | null>('practice.consoleW', null); // beside the editor, in a wide work area
  // under the editor or beside it, his pick (2026-12-13: "I like it down there, sometimes I like it right side"); it used to
  // go beside on its own from 1200px of work width, so closing the dock moved it
  const [consoleRight, setConsoleRight] = usePane('practice.consoleRight', false);
  // beside needs room: under 900px of work width the editor would be squeezed past its Run and Submit, so the console
  // stays under it (his pick is kept and applies again once the window or the dock gives the room back)
  const [roomy, setRoomy] = useState(true);
  const observer = useRef<ResizeObserver | null>(null);
  const workRef = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    observer.current = new ResizeObserver(([e]) => setRoomy(e.contentRect.width >= 900));
    observer.current.observe(el);
  }, []);
  const problemRef = useRef<HTMLDivElement>(null);
  const consoleRef = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorHandle>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const pending = useRef<{ id: string; code: string } | null>(null); // typed but not yet saved
  const idRef = useRef<string | null>(null);

  const flush = useCallback((keepalive = false) => {
    window.clearTimeout(saveTimer.current);
    const job = pending.current;
    if (!job) return;
    pending.current = null;
    putCode(job.id, job.code, keepalive).then(
      () => { if (idRef.current === job.id && !pending.current) setSaved('saved'); },
      (e) => {
        // kept for the next save: typed while the server restarts for an update, it goes out with the reload's pagehide flush
        if (!pending.current) pending.current = job;
        if (idRef.current === job.id) setSaved('error');
        toast({ tone: 'error', message: `Code not saved: ${e.message}` });
      },
    );
  }, []);

  // closing the window or reloading must not lose the last half second of typing
  useEffect(() => {
    const onHide = () => flush(true);
    addEventListener('pagehide', onHide);
    return () => removeEventListener('pagehide', onHide);
  }, [flush]);

  const load = useCallback(() => {
    if (!problemId) return;
    let stale = false;
    flush(); // the previous problem's unsaved typing is saved, not dropped
    setLoadError('');
    api<Problem>('POST', `open/${problemId}`).then((d) => {
      if (stale) return;
      idRef.current = problemId;
      setP(d);
      setResult(null);
      setReveal(null);
      setError('');
      setTab('statement');
      setSaved('saved');
      onOpened(d.openedAt);
    }, (e) => { if (!stale) setLoadError(e.message); });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [problemId]);
  useEffect(load, [load]); // open the problem (also records it in state.json for the coach)

  // coach notes and other data changes: refresh everything except the code
  useEffect(() => {
    if (!idRef.current || !dataVersion) return;
    api<Problem>('GET', `problem/${idRef.current}`).then((d) => setP((old) => (old && old.meta.id === d.meta.id ? { ...d, code: old.code } : old)), () => {});
  }, [dataVersion]);

  const onChange = useCallback((code: string) => {
    const id = idRef.current;
    if (!id) return;
    pending.current = { id, code };
    setSaved('dirty');
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => flush(), 500);
  }, [flush]);

  const judge = useCallback((kind: 'run' | 'submit') => {
    const id = idRef.current;
    if (!id || !editor.current || busy) return;
    window.clearTimeout(saveTimer.current);
    pending.current = null; // Run and Submit save the code themselves
    const code = editor.current.getValue();
    setBusy(kind);
    setConsoleOpen(true); // a result nobody can see is no use
    setError('');
    setReveal(null);
    const body = kind === 'run' ? { code, customInput: consoleTab === 'custom' ? custom : '' } : { code };
    api<Result>('POST', `${kind}/${id}`, body).then(
      (r) => {
        if (idRef.current !== id) return;
        setResult({ ...r, kind });
        setSaved('saved');
        if (kind === 'submit') {
          api<Problem>('GET', `problem/${id}`).then((d) => setP((old) => (old && old.meta.id === id ? { ...d, code: old.code } : old)), () => {});
          onChanged();
        }
      },
      (e) => setError(e.message),
    ).finally(() => setBusy(''));
  }, [busy, consoleTab, custom, onChanged, setConsoleOpen]);

  const run = useCallback(() => judge('run'), [judge]);
  const submit = useCallback(() => judge('submit'), [judge]);

  // Ctrl+Enter / Ctrl+Shift+Enter also work when the editor does not have focus
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter') return;
      const el = e.target as HTMLElement;
      if (el.closest('.editor-host, .xterm, dialog, .popover')) return; // the editor has its own binding; the terminal, dialogs and popovers keep their keys
      if (el.matches('input, textarea, select, [contenteditable]') && el.id !== 'custom-input') return; // a text field keeps them too, except the custom input (it runs with Run)
      e.preventDefault();
      (e.shiftKey ? submit : run)();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [visible, run, submit]);

  const doReveal = () => {
    if (!result?.n) return;
    api<Reveal>('POST', `reveal/${result.n}`).then((r) => { setReveal(r); onChanged(); }, (e) => toast({ tone: 'error', message: `Could not show the test: ${e.message}` }));
  };

  if (!problemId) {
    return (
      <div className="practice practice-empty">
        <div className="panel">
          <EmptyState icon={Dumbbell} title="No problem open"
            actions={<Button variant="primary" icon={ListChecks} onClick={onBrowse}>Browse problems</Button>}>
            Ask the coach for one: New problem <Keys combo="Ctrl+N" />
          </EmptyState>
        </div>
      </div>
    );
  }
  if (!p) {
    return (
      <div className="practice">
        <section className="problem panel">{loadError ? <BlockError title="Could not open the problem" detail={loadError} onRetry={load} /> : <Skeleton widths={[40, 92, 86, 70, 0, 60, 88]} />}</section>
        <span />
        <div className="work"><section className="editor panel"><Skeleton widths={[30, 50, 45]} /></section></div>
      </div>
    );
  }

  const { meta } = p;
  const total = p.submissions[0]?.total;
  // Next, once this problem is solved or given up: the first problem after it that he has still to solve, else the nearest one before it
  const toSolve = (r: Boot['problems'][number]) => r.status === 'new' || r.status === 'attempted';
  const at = boot.problems.findIndex((r) => r.id === meta.id);
  const next = at < 0 || toSolve(boot.problems[at]) ? undefined
    : boot.problems.slice(at + 1).find(toSolve) ?? boot.problems.slice(0, at).reverse().find(toSolve);
  const dragProblem = (d: number) => { setProblemOpen(true); setProblemW((w) => Math.round((w ?? problemRef.current?.getBoundingClientRect().width ?? 400) + d)); };
  // the pointer: the panel's edge follows it; dragged to under half of the panel's floor (220px) the panel hides, and comes back the same way
  const dragProblemTo = (x: number) => {
    const w = Math.round(x - 5 - (problemRef.current?.getBoundingClientRect().left ?? 0)); // the divider is 10px wide: its centre line is 5px past the panel
    setProblemOpen(w >= 110);
    if (w >= 110) setProblemW(w);
  };
  const side = consoleRight && consoleOpen && roomy;
  const dragSide = (d: number) => setConsoleW((w) => Math.round((w ?? consoleRef.current?.getBoundingClientRect().width ?? 420) - d));
  const dragConsole = (d: number) => {
    if (!consoleOpen) setConsoleOpen(true);
    setConsoleH((h) => Math.round((h ?? consoleRef.current?.getBoundingClientRect().height ?? 260) - d));
  };
  // the pointer, console under the editor: dragged down to the height of its bar the console shuts; dragged up from there it opens
  const dragConsoleTo = (y: number) => {
    const h = Math.round((consoleRef.current?.getBoundingClientRect().bottom ?? 0) - y - 5);
    setConsoleOpen(h >= 56);
    if (h >= 56) setConsoleH(h);
  };

  return (
    <div className={`practice ${!problemOpen ? 'is-problem-shut' : problemW !== null ? 'has-w' : ''}`} style={problemW !== null ? { '--problem-w': `${problemW}px` } as React.CSSProperties : undefined}>
      <ViewHeader view="practice" title={meta.title}
        meta={<>
          {meta.source && <LcMark num={meta.source.num} difficulty={tagsFor === meta.id ? meta.source.difficulty : undefined} />}
          {meta.origin ? <a className="chip chip-problem" href={meta.origin.url} data-action="open-origin" data-tip={`Opens the statement on ${meta.origin.site}`}><ExternalLink aria-hidden="true" />Open on {meta.origin.site}</a>
            : tagsFor === meta.id ? meta.topics.map((t) => <Chip key={t}>{topicName(t)}</Chip>)
            : <button type="button" className="chip chip-act pr-tags" data-action="show-tags" data-tip="Topic and difficulty are hidden so they don't give the approach away" onClick={() => setTagsFor(meta.id)}><Eye aria-hidden="true" />Tags &amp; level</button>}
          {meta.source ? <a className="chip chip-problem" href={meta.source.url} data-tip="Opens the problem on leetcode.com"><ExternalLink aria-hidden="true" />Open on LeetCode</a> : <>
            {tagsFor === meta.id && <Chip className="pr-fact"><Level n={meta.level} show="word" /></Chip>}
            <Chip icon={Clock} data-tip="Time limit"><span className="num">{seconds(meta.timeLimitMs)}</span></Chip>
            <Chip data-tip="Memory limit"><span className="num">{meta.memoryLimitMb} MB</span></Chip>
          </>}
        </>}>
        <SaveToNotes id={meta.id} title={meta.title} topics={meta.topics} />
      </ViewHeader>
      <div className="problem-col" ref={problemRef}>
        {!problemOpen && (
          <div className="pane-rail panel">
            <IconButton icon={PanelLeftOpen} label="Show the problem" data-action="problem-show" onClick={() => setProblemOpen(true)} />
            <button type="button" className="dock-tab" data-tip="Show the problem" aria-label="Problem: show" onClick={() => setProblemOpen(true)}><span>Problem</span></button>
          </div>
        )}
        {/* hidden, not unmounted: an opened nudge, an open submission and the scroll position are still there when it comes back */}
        <ProblemPanel p={p} tab={tab} onTab={setTab} cost={boot.settings.scoring?.hintPenalty?.[1] ?? 0} hidden={!problemOpen} onHide={() => setProblemOpen(false)}
          onRestore={(code) => editor.current?.setValue(code)}
          onHint={() => { setP({ ...p, hintLevel: Math.max(1, p.hintLevel) }); onChanged(); }}
          onUnlocked={() => { setP({ ...p, solutionViewed: true }); onChanged(); }} />
      </div>
      <Divider label="Resize the problem panel" onDrag={dragProblem} onDragTo={dragProblemTo} />
      <div ref={workRef} className={`work ${side ? `is-side ${consoleW !== null ? 'has-w' : ''}` : !consoleOpen ? 'is-shut' : consoleH !== null ? 'has-h' : ''}`}
        style={side ? (consoleW !== null ? { '--console-w': `${consoleW}px` } as React.CSSProperties : undefined)
          : consoleOpen && consoleH !== null ? { '--console-h': `${consoleH}px` } as React.CSSProperties : undefined}>
        <section className="editor panel" aria-label="Editor">
          <div className="editor-bar">
            <FileCode aria-hidden="true" /><b>main.cpp</b>
            <span className={`saved is-${saved}`} role="status" data-tip={saved === 'error' ? 'Saving failed: it retries on the next change' : 'Saved as you type'}>
              <i className={`dot ${saved === 'saved' ? 'dot-ok' : saved === 'dirty' ? 'dot-dirty' : 'dot-off'}`} />
              {saved === 'saved' ? 'Saved' : saved === 'dirty' ? 'Unsaved' : 'Not saved'}
            </span>
            <span className="space" />
            <Button icon={Play} kbd="Ctrl+Enter" tipKbd="Ctrl+Enter" tip={meta.source ? 'Run the examples on this laptop' : 'Run on the samples'} busy={busy === 'run'} disabled={!!busy} onClick={run} data-action="run">Run</Button>
            <Button variant={next ? undefined : 'primary'} icon={Send} kbd="Ctrl+Shift+Enter" tipKbd="Ctrl+Shift+Enter" tip={meta.source ? 'Send to LeetCode. Your cout and printf lines are switched off in what is sent: keep them' : meta.origin ? `Check against the page's samples: the verdict is ${meta.origin.site}'s` : total ? `Judge on all ${total} tests` : 'Judge on every test'} busy={busy === 'submit'} disabled={!!busy} onClick={submit} data-action="submit">Submit</Button>
          </div>
          <div className="editor-wrap">
            <Editor ref={editor} code={p.code} docKey={meta.id} diagnostics={result?.diagnostics ?? []} onChange={onChange} onRun={run} onSubmit={submit} />
          </div>
        </section>
        <Divider vertical={!side} label="Resize the console" onDrag={side ? dragSide : dragConsole} onDragTo={side ? undefined : dragConsoleTo} />
        <div className="console-slot" ref={consoleRef}>
          <Console result={result} busy={busy} error={error} reveal={reveal} revealCost={boot.settings.scoring?.revealPenalty ?? 5} samples={p.samples}
            open={consoleOpen} onOpen={setConsoleOpen} right={side} roomy={roomy} onRight={(r) => { setConsoleRight(r); if (r) setConsoleOpen(true); }} tab={consoleTab} onTab={setConsoleTab} custom={custom} onCustom={setCustom} onReveal={doReveal}
            params={meta.source ? meta.source.fn?.params.map((x) => x.name) ?? [] : undefined} samplesOf={meta.origin?.site} />
          {/* Next sits at the console's bottom right, away from Run and Submit (he clicked Next for Run when it stood before
              Run, 2026-12-13). One chalk button on a screen: with a next problem to open, Submit hands the chalk over */}
          {next && (
            <Button variant="primary" icon={ArrowRight} tip={next.title} aria-label={`Next: ${next.title}`} onClick={() => onOpen(next.id)} data-action="next" className="pr-next">
              <span className="pr-next-label">Next<span className="pr-next-title">: {next.title}</span></span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
