// The console under the editor: a verdict band, per-test chips, and input / expected / his output for the selected test
// (a line diff), or the custom input box. It shrinks to its bar: the verdict and one mark per test.
import type React from 'react';
import { useEffect, useState } from 'react';
import { Button, IconButton, Verdict } from '../../ui';
import { AlarmClock, Check, ChevronDown, ChevronUp, CircleAlert, Eye, Loader, Lock, Minus, Play, SquareCode, TriangleAlert, X } from '../../ui/icons';
import type { Diagnostic } from './Editor';
import type { Sample } from './ProblemPanel';

export interface TestRow { name: string; sample: boolean; status: string; timeMs: number; detail?: string; got?: string; stderr?: string; input?: string }
export interface Result {
  kind: 'run' | 'submit';
  verdict: string; compiled: boolean; diagnostics: Diagnostic[]; compileOutput: string; passed: number; total: number;
  maxTimeMs: number; sanitizer?: string; tests: TestRow[]; n?: number;
  inputs?: Record<string, { input: string; expected: string }>; custom?: TestRow;
}
export interface Reveal { name: string; status: string; detail?: string; input: string; expected: string; got: string; sanitizer?: string }
export type ConsoleTab = 'tests' | 'custom';

const STATUS: Record<string, string> = { pass: 'passed', wa: 'wrong answer', tle: 'time limit', re: 'runtime error', skipped: 'not run' };
const MARK = { pass: Check, wa: X, tle: AlarmClock, re: TriangleAlert, skipped: Minus } as Record<string, typeof Check>;
/** "hidden 3" (the server's name for a hidden test) is drawn as "03"; samples keep their names. */
const chipName = (t: TestRow) => t.name.replace(/^hidden (\d+)$/, (_m, n: string) => n.padStart(2, '0'));
const describe = (t: TestRow) => `${t.sample ? t.name : `hidden test ${chipName(t)}`}: ${STATUS[t.status] ?? t.status}${t.detail ? ` (${t.detail})` : ''}${t.status !== 'skipped' ? `, ${t.timeMs} ms` : ''}`;
const lines = (s: string) => (s === '' ? [] : s.replace(/\n$/, '').split('\n'));
const norm = (s: string) => s.trim().split(/\s+/).join(' ');
const tone = (v: string) => ({ AC: 'ac', WA: 'wa', TLE: 'tle', RE: 're', CE: 'ce' })[v] ?? 'neutral';

/** Expected and his output side by side as a line diff: a differing expected line is tinted green, his line red with a cross. */
function Diff({ expected, got, failed }: { expected: string; got: string; failed: boolean }) {
  const e = lines(expected), g = lines(got);
  const same = (i: number) => i < e.length && i < g.length && norm(e[i]) === norm(g[i]);
  return (
    <>
      <div><span className="io-label">Expected</span>
        <div className="diff">{e.map((l, i) => <div key={i} className={`diff-line ${failed && !same(i) ? 'is-exp' : ''}`}><span className="diff-n">{i + 1}</span><span>{l}</span></div>)}</div>
      </div>
      <div><span className="io-label">Your output</span>
        <div className="diff">
          {g.length === 0 && <div className="diff-line"><span className="diff-n" /><span className="dash">no output</span></div>}
          {g.map((l, i) => {
            const bad = failed && !same(i);
            return (
              <div key={i} className={`diff-line ${bad ? 'is-got' : ''}`}><span className="diff-n">{i + 1}</span><span>{l}</span>
                {bad ? <X className="diff-bad" aria-label="differs" /> : <Check className="diff-ok" aria-label="matches" />}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function Extra({ label, text }: { label: string; text?: string }) {
  if (!text) return null;
  return <div className="io-extra"><span className="io-label">{label}</span><pre>{text}</pre></div>;
}

interface Props {
  result: Result | null; busy: '' | 'run' | 'submit'; error: string; reveal: Reveal | null; revealCost: number; samples: Sample[];
  open: boolean; onOpen(open: boolean): void; tab: ConsoleTab; onTab(t: ConsoleTab): void;
  custom: string; onCustom(text: string): void; onReveal(): void;
}

export function Console({ result, busy, error, reveal, revealCost, samples, open, onOpen, tab, onTab, custom, onCustom, onReveal }: Props) {
  const tests = result?.compiled ? result.tests : [];
  const failing = tests.find((t) => t.status !== 'pass');
  const [sel, setSel] = useState<string | null>(null);
  // a new result selects the first failing sample (its data is visible), else the first failing test, else the first
  useEffect(() => {
    setSel((tests.find((t) => t.sample && t.status !== 'pass') ?? failing ?? tests[0])?.name ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);
  useEffect(() => { if (reveal && failing) setSel(failing.name); }, [reveal]); // eslint-disable-line react-hooks/exhaustive-deps
  // a reveal only helps when the first failing test is hidden: a failing sample already shows its input and output
  const canReveal = result?.kind === 'submit' && !!result.n && !!failing && !failing.sample && !reveal;
  const warnings = result?.diagnostics.filter((d) => d.severity === 'warning') ?? [];
  const t = tests.find((x) => x.name === sel) ?? null;

  let band: React.ReactNode;
  let bandTone = 'neutral';
  if (busy) {
    band = <span className="vband-busy"><Loader className="spin" aria-hidden="true" />{busy === 'run' ? 'Running the samples' : 'Judging every test'}</span>;
  } else if (error) {
    bandTone = 'wa';
    band = <span className="verdict verdict-wa"><CircleAlert aria-hidden="true" />Could not judge</span>;
  } else if (!result) {
    // nothing to show yet: the console is its band, saying so, with the way to the custom input box (Run and Submit sit above)
    band = <span className="vband-idle"><Play aria-hidden="true" />No run yet</span>;
  } else {
    bandTone = tone(result.verdict);
    const errors = result.diagnostics.filter((d) => d.severity === 'error').length;
    band = (
      <>
        <Verdict v={result.verdict}>{result.kind === 'run' && result.verdict === 'AC' ? 'Samples pass' : undefined}</Verdict>
        {result.compiled
          ? <span className="vband-count num">{result.passed} of {result.total} {result.kind === 'run' ? 'samples ' : ''}passed</span>
          : <span className="vband-count num">{errors} error{errors === 1 ? '' : 's'}</span>}
        {!open && tests.length > 0 && (
          <span className="tmarks">{tests.map((x) => {
            const Icon = MARK[x.status] ?? X;
            return <i key={x.name} className={`tmark tmark-${x.status === 'pass' ? 'pass' : x.status}`} data-tip={describe(x)} role="img" aria-label={describe(x)}><Icon aria-hidden="true" /></i>;
          })}</span>
        )}
      </>
    );
  }

  const body = open && !!(result || busy || error || tab === 'custom'); // before the first run the console is its band
  return (
    <section className={`console panel ${body ? '' : 'console-bar'}`} aria-label="Console">
      <div className={`vband vband-${bandTone}`} role="status">
        {band}
        <span className="space" />
        {open && warnings.length > 0 && (
          <span className="chip chip-warn" tabIndex={0} data-tip={warnings.map((w) => w.text).join('\n')}>
            <TriangleAlert aria-hidden="true" />{warnings.length} warning{warnings.length > 1 ? 's' : ''}
          </span>
        )}
        {open && !result && !busy && !error && tab === 'tests' && (
          <Button size="sm" variant="ghost" icon={SquareCode} onClick={() => onTab('custom')}>Custom input</Button>
        )}
        {open && canReveal && (
          <Button size="sm" icon={Eye} tip={`Shows the first failing hidden test. Logged as a reveal: −${revealCost} points.`} onClick={onReveal}>
            Show failing test<span className="cost">−{revealCost}</span>
          </Button>
        )}
        <IconButton icon={open ? ChevronDown : ChevronUp} label={open ? 'Shrink the console to its bar' : 'Open the console'} data-action="console-toggle" onClick={() => onOpen(!open)} />
      </div>
      {body && (
        <>
          <div className="console-tools">
            <div className="seg" role="tablist" aria-label="Console">
              <button type="button" role="tab" aria-selected={tab === 'tests'} className={tab === 'tests' ? 'is-on' : ''} onClick={() => onTab('tests')}>Tests</button>
              <button type="button" role="tab" aria-selected={tab === 'custom'} className={tab === 'custom' ? 'is-on' : ''} onClick={() => onTab('custom')}>Custom input</button>
            </div>
            {tab === 'tests' && tests.length > 0 && (
              <div className="tchips" aria-label="Test results">
                {tests.map((x) => {
                  const Icon = MARK[x.status] ?? X;
                  return (
                    <button key={x.name} type="button" className={`tchip tchip-${x.status === 'pass' ? 'pass' : x.status === 'skipped' ? 'skip' : x.status === 'wa' ? 'fail' : x.status} ${x.name === sel ? 'is-selected' : ''}`}
                      aria-pressed={x.name === sel} data-test={x.name} data-tip={describe(x)} aria-label={describe(x)} onClick={() => setSel(x.name)}>
                      <Icon aria-hidden="true" />{chipName(x)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          {tab === 'custom' ? (
            <div className="io io-2">
              <div>
                <label className="io-label" htmlFor="custom-input">Input · runs with Run</label>
                <textarea id="custom-input" className="custom-input" value={custom} onChange={(e) => onCustom(e.target.value)} spellCheck={false} placeholder="Type an input" />
              </div>
              <div>
                <span className="io-label">Your output{result?.custom ? ` · ${result.custom.status === 'pass' ? 'ran' : STATUS[result.custom.status]}, ${result.custom.timeMs} ms` : ''}</span>
                {/* the server runs the custom input only when it has text: say so after a Run with an empty box */}
                {result?.custom ? <pre>{result.custom.got || ' '}</pre> : <pre className="dash">{result?.kind === 'run' && !custom.trim() ? 'Empty input: samples only' : '–'}</pre>}
                <Extra label="stderr" text={result?.custom?.stderr} />
              </div>
            </div>
          ) : error ? (
            <div className="io io-1"><div><span className="io-label">Error</span><pre>{error}</pre></div></div>
          ) : result && !result.compiled ? (
            <div className="io io-1"><div><span className="io-label">Compiler</span><pre>{result.compileOutput}</pre></div></div>
          ) : t ? (
            <TestIo t={t} result={result!} reveal={reveal} samples={samples} canReveal={canReveal && t === failing} revealCost={revealCost} onReveal={onReveal} />
          ) : null}
        </>
      )}
    </section>
  );
}

function TestIo({ t, result, reveal, samples, canReveal, revealCost, onReveal }: {
  t: TestRow; result: Result; reveal: Reveal | null; samples: Sample[]; canReveal: boolean; revealCost: number; onReveal(): void;
}) {
  const sample = samples.find((s) => s.name === t.name);
  const shown = t.sample
    ? { input: result.inputs?.[t.name]?.input ?? sample?.input ?? '', expected: result.inputs?.[t.name]?.expected ?? sample?.output ?? '', got: t.got ?? '' }
    : reveal && t.status !== 'pass' && !result.tests.slice(0, result.tests.indexOf(t)).some((x) => x.status !== 'pass')
      ? { input: reveal.input, expected: reveal.expected, got: reveal.got } // the reveal is the first failing test
      : null;
  if (!shown) {
    return (
      <div className="io io-1">
        <div className="io-hidden">
          <Lock aria-hidden="true" />
          <span>Hidden test {chipName(t)} · {STATUS[t.status] ?? t.status}</span>
          {canReveal && <Button size="sm" icon={Eye} onClick={onReveal}>Show failing test<span className="cost">−{revealCost}</span></Button>}
        </div>
      </div>
    );
  }
  const failed = t.status !== 'pass';
  return (
    <div className="io io-3">
      <div><span className="io-label">Input</span><pre>{shown.input || ' '}</pre></div>
      {t.status === 'skipped'
        ? <div><span className="io-label">Expected</span><pre>{shown.expected}</pre></div>
        : <Diff expected={shown.expected} got={shown.got} failed={failed} />}
      <Extra label={`stderr · ${t.name}`} text={t.stderr} />
      <Extra label="Why it crashed (sanitizer)" text={t.status === 're' ? (reveal?.sanitizer ?? result.sanitizer) : undefined} />
    </div>
  );
}
