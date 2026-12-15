// The console's Debug tab: the debugger's toolbar (IntelliJ's buttons and keys), the call stack, the shown frame's
// variables, an expression box, and what the program printed so far. The session itself lives on the server (shared/debug.ts).
import { useState } from 'react';
import { Button, IconButton } from '../../ui';
import { ArrowDownToLine, ArrowUpFromLine, Bug, Loader, Pause, Play, Redo2, Square } from '../../ui/icons';
import type { DebugKey } from './Editor';

export interface DebugFrame { level: number; func: string; file: string; line: number; mine: boolean } // mine: in his main.cpp / Main.java
export interface DebugVar { name: string; value: string; arg: boolean }
export interface DebugState {
  status: 'paused' | 'exited';
  reason: 'breakpoint' | 'step' | 'finish' | 'pause' | 'signal' | 'exited';
  signal?: string; exitCode?: number | null; returned?: string;
  frames: DebugFrame[]; frame: number; vars: DebugVar[]; stdout: string; stderr: string;
}
export interface Debug {
  state: DebugState | null;
  running: boolean; // a start, continue or step is under way: only Pause and Stop work
  error: string;
  compileOutput: string; // the debug build did not compile
  input: string; // which input it runs on: "sample 1", "custom input"
}

const WHY: Record<DebugState['reason'], string> = { breakpoint: 'Paused at a breakpoint', step: 'Paused', finish: 'Stepped out', pause: 'Paused', signal: 'Crashed', exited: 'Ended' };

interface Props {
  debug: Debug;
  hasBreakpoints: boolean;
  onAction(a: DebugKey | 'pause'): void;
  onFrame(level: number): void;
  onEval(expr: string): Promise<string>;
}

export function DebugPane({ debug, hasBreakpoints, onAction, onFrame, onEval }: Props) {
  const [expr, setExpr] = useState('');
  const [watch, setWatch] = useState<{ expr: string; value: string; error?: boolean }[]>([]);
  const { state, running } = debug;
  const paused = state?.status === 'paused' && !running;
  const live = running || state?.status === 'paused';

  const evaluate = () => {
    const e = expr.trim();
    if (!e || !paused) return;
    onEval(e).then((value) => setWatch((w) => [{ expr: e, value }, ...w].slice(0, 20)), (err) => setWatch((w) => [{ expr: e, value: err.message, error: true }, ...w].slice(0, 20)));
    setExpr('');
  };

  let status: string;
  if (running) status = state ? 'Running' : `Starting on ${debug.input}`;
  else if (debug.error) status = debug.error;
  else if (debug.compileOutput) status = 'The debug build does not compile';
  else if (!state) status = hasBreakpoints ? 'Shift+F9 starts the debugger' : 'Click the gutter left of a line number to set a breakpoint, then Shift+F9';
  else if (state.status === 'exited') status = state.signal ? `Ended: ${state.signal}` : `Ended with exit code ${state.exitCode ?? '?'}`;
  else status = `${WHY[state.reason]}${state.signal ? `: ${state.signal}` : ''} · line ${state.frames[state.frame]?.line ?? '?'} · ${debug.input}`;

  return (
    <div className="debug">
      <div className="debug-bar">
        {live
          ? <IconButton icon={Play} label="Resume" kbd="F9" disabled={!paused} onClick={() => onAction('continue')} data-action="debug-continue" />
          : <Button size="sm" icon={Bug} tipKbd="Shift+F9" tip="Debug on the custom input if it has text, else on the first sample" onClick={() => onAction('debug')} data-action="debug-start">Debug</Button>}
        <IconButton icon={Pause} label="Pause" disabled={!running} onClick={() => onAction('pause')} data-action="debug-pause" />
        <IconButton icon={Redo2} label="Step over" kbd="F8" disabled={!paused} onClick={() => onAction('next')} data-action="debug-next" />
        <IconButton icon={ArrowDownToLine} label="Step into" kbd="F7" disabled={!paused} onClick={() => onAction('step')} data-action="debug-step" />
        <IconButton icon={ArrowUpFromLine} label="Step out" kbd="Shift+F8" disabled={!paused} onClick={() => onAction('finish')} data-action="debug-finish" />
        <IconButton icon={Square} label="Stop" kbd="Ctrl+F2" disabled={!live} onClick={() => onAction('stop')} data-action="debug-stop" />
        <span className={`debug-status ${state?.reason === 'signal' || debug.error ? 'is-bad' : ''}`} role="status">
          {running && <Loader className="spin" aria-hidden="true" />}{status}
        </span>
      </div>
      {debug.compileOutput ? (
        <div className="io io-1"><div><span className="io-label">Compiler</span><pre>{debug.compileOutput}</pre></div></div>
      ) : state && (
        <div className="debug-body">
          <div className="debug-col">
            <span className="io-label">Frames</span>
            <ul className="debug-frames">
              {state.frames.map((f) => (
                <li key={f.level}>
                  <button type="button" className={f.level === state.frame ? 'is-on' : ''} disabled={!paused} onClick={() => onFrame(f.level)}>
                    <span className="debug-func">{f.func}</span><span className="debug-loc">{f.file ? `${f.file}:${f.line}` : ''}</span>
                  </button>
                </li>
              ))}
              {!state.frames.length && <li className="dash">–</li>}
            </ul>
          </div>
          <div className="debug-col">
            <span className="io-label">Variables</span>
            <ul className="debug-vars">
              {state.returned !== undefined && <li><span className="debug-name">returned</span> = <span>{state.returned}</span></li>}
              {state.vars.map((v, i) => <li key={i}><span className="debug-name">{v.name}</span> = <span>{v.value}</span></li>)}
              {!state.vars.length && state.returned === undefined && <li className="dash">none</li>}
            </ul>
            <input className="debug-eval" placeholder={paused ? 'Evaluate an expression: v[i] + 1, Enter' : 'Evaluate: pause first'} value={expr} disabled={!paused} spellCheck={false}
              onChange={(e) => setExpr(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') evaluate(); }} aria-label="Evaluate an expression" />
            <ul className="debug-vars">
              {watch.map((w, i) => <li key={i} className={w.error ? 'is-bad' : ''}><span className="debug-name">{w.expr}</span> = <span>{w.value}</span></li>)}
            </ul>
          </div>
          <div className="debug-col">
            <span className="io-label">Output so far</span>
            <pre>{state.stdout || ' '}</pre>
            {state.stderr && <><span className="io-label">stderr</span><pre>{state.stderr}</pre></>}
          </div>
        </div>
      )}
    </div>
  );
}
