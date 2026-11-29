// What the app does on Open, Run, Submit, reveal and give-up: judge, then record to gym/data.
import fs from 'node:fs';
import path from 'node:path';
import { parseNotes } from './notes';
import { JudgeResult, TestResult, compile, enqueue, judge, runOneTest } from './judge';
import {
  GYM_DIR, P, Submission, State, isoLocal, listTests, loadEvents, loadMeta, loadState, loadSubmissions,
  logEvent, appendJsonl, saveState, writeFileAtomic, writeJson, readJson,
} from './store';

export function saveCode(id: string, code: string): void {
  loadMeta(id); // validates the id
  writeFileAtomic(P.workspace(id), code);
}

/** When he first opened this problem (the timer starts here). */
export function firstOpened(id: string): string | null {
  const e = loadEvents().find((x) => x.type === 'opened' && x.problem === id);
  return e ? e.ts : null;
}

export function openProblem(id: string): State {
  const meta = loadMeta(id);
  if (meta.status === 'draft') throw new Error(`${id} is still a draft`);
  let openedAt = firstOpened(id);
  if (!openedAt) {
    openedAt = isoLocal();
    logEvent({ ts: openedAt, type: 'opened', problem: id });
  }
  const prev = loadState();
  const same = prev.currentProblem === id;
  const state: State = {
    currentProblem: id,
    codePath: path.relative(GYM_DIR, P.workspace(id)),
    openedAt,
    lastRun: same ? prev.lastRun : null,
    lastSubmission: same ? prev.lastSubmission : null,
  };
  saveState(state);
  return state;
}

export interface RunOutput extends JudgeResult {
  custom?: TestResult & { input: string };
  inputs: Record<string, { input: string; expected: string }>; // samples only
}

export function runSamples(id: string, code: string, customInput?: string): Promise<RunOutput> {
  return enqueue(async () => {
    saveCode(id, code);
    const meta = loadMeta(id);
    const res: RunOutput = { ...(await judge(id, code, 'samples')), inputs: {} };
    for (const t of listTests(id).filter((x) => x.sample)) {
      res.inputs[t.name] = { input: fs.readFileSync(t.inFile, 'utf8'), expected: fs.readFileSync(t.outFile, 'utf8') };
    }
    if (res.compiled && customInput && customInput.trim()) {
      const r = await runOneTest(compile(code).bin, customInput, null, meta, 'custom', false);
      res.custom = { ...r, input: customInput };
    }
    const state = loadState();
    if (state.currentProblem === id) {
      state.lastRun = {
        ts: isoLocal(),
        compiled: res.compiled,
        warnings: res.diagnostics.filter((d) => d.severity === 'warning').map((d) => d.text),
        ...(res.compiled ? {} : { errors: res.diagnostics.filter((d) => d.severity === 'error').map((d) => d.text) }),
        samples: res.tests.map((t) => ({ name: t.name, pass: t.status === 'pass', status: t.status, got: (t.got ?? '').slice(0, 500) })),
      };
      saveState(state);
    }
    return res;
  });
}

export interface SubmissionDetail {
  n: number;
  verdict: string;
  diagnostics: JudgeResult['diagnostics'];
  compileOutput: string;
  tests: TestResult[];
  sanitizer?: string;
}

export const detailPath = (problem: string, n: number) => P.data('submissions', problem, `${n}.json`);
export const loadDetail = (problem: string, n: number) => readJson<SubmissionDetail | null>(detailPath(problem, n), null);

export function submit(id: string, code: string): Promise<{ submission: Submission; result: JudgeResult }> {
  return enqueue(async () => {
    saveCode(id, code);
    const result = await judge(id, code, 'all');
    const n = Math.max(0, ...loadSubmissions().map((s) => s.n)) + 1;
    const codeFile = P.data('submissions', id, `${n}.cpp`);
    writeFileAtomic(codeFile, code);
    const opened = firstOpened(id);
    const ts = isoLocal();
    const submission: Submission = {
      n,
      ts,
      problem: id,
      verdict: result.verdict,
      passed: result.passed,
      total: result.total,
      firstFail: result.firstFail,
      warnings: result.diagnostics.filter((d) => d.severity === 'warning').length,
      maxTimeMs: result.maxTimeMs,
      code: path.relative(GYM_DIR, codeFile),
      secondsSinceOpen: opened ? Math.round((Date.now() - new Date(opened).getTime()) / 1000) : 0,
    };
    // Per-test detail keeps the output of the first failing test only (for "Show failing test").
    const detail: SubmissionDetail = {
      n,
      verdict: result.verdict,
      diagnostics: result.diagnostics,
      compileOutput: result.compileOutput,
      tests: result.tests.map((t) => (t.name === result.firstFail ? t : { name: t.name, sample: t.sample, status: t.status, timeMs: t.timeMs, detail: t.detail })),
      sanitizer: result.sanitizer,
    };
    writeJson(detailPath(id, n), detail);
    appendJsonl(P.data('submissions.jsonl'), submission);
    const state = loadState();
    if (state.currentProblem === id) {
      state.lastSubmission = n;
      saveState(state);
    }
    return { submission, result };
  });
}

export function findSubmission(n: number): Submission {
  const s = loadSubmissions().find((x) => x.n === n);
  if (!s) throw new Error(`no submission #${n}`);
  return s;
}

/** Reveal the first failing test of a submission. Logged, and it costs score. */
export function revealFailingTest(n: number) {
  const s = findSubmission(n);
  if (!s.firstFail) throw new Error(`submission #${n} has no failing test`);
  const detail = loadDetail(s.problem, n);
  const t = detail?.tests.find((x) => x.name === s.firstFail);
  const test = listTests(s.problem).find((x) => x.name === s.firstFail);
  if (!t || !test) throw new Error('the failing test is no longer on disk');
  const already = loadEvents().some((e) => e.type === 'reveal' && e.submission === n);
  if (!already) logEvent({ ts: isoLocal(), type: 'reveal', problem: s.problem, submission: n });
  return {
    name: t.name,
    status: t.status,
    detail: t.detail,
    input: fs.readFileSync(test.inFile, 'utf8').slice(0, 20000),
    expected: fs.readFileSync(test.outFile, 'utf8').slice(0, 20000),
    got: t.got ?? '',
    sanitizer: detail?.sanitizer,
  };
}

export function isSolved(id: string): boolean {
  return loadSubmissions().some((s) => s.problem === id && s.verdict === 'AC');
}
export function solutionViewed(id: string): boolean {
  return loadEvents().some((e) => e.type === 'solution-viewed' && e.problem === id);
}

/** "Give up and view": logged; the problem then counts as studied, not solved. */
export function giveUp(id: string): void {
  loadMeta(id);
  if (!isSolved(id) && !solutionViewed(id)) logEvent({ ts: isoLocal(), type: 'solution-viewed', problem: id });
}

export function readSolution(id: string) {
  if (!isSolved(id) && !solutionViewed(id)) throw new Error('locked');
  const dir = P.problem(id);
  const read = (f: string) => {
    try {
      return fs.readFileSync(path.join(dir, f), 'utf8');
    } catch {
      return '';
    }
  };
  // SPEC: targets stay hidden until he solves it. A give-up shows the solution, not what the tests aimed at.
  return { solution: read('ref/solution.cpp'), editorial: read('editorial.md'), targets: isSolved(id) ? loadMeta(id).targets : [] };
}

const approachFile = (id: string) => path.join(P.problem(id), 'approach.md');
export const hasApproach = (id: string) => fs.existsSync(approachFile(id)) && parseNotes(fs.readFileSync(approachFile(id), 'utf8')).children.length > 0;
export const hintLevel = (id: string) =>
  loadEvents().reduce((max, e) => (e.type === 'hint' && e.problem === id ? Math.max(max, e.level) : max), 0);

/**
 * "How to think about it": nudges, never the solution. Opening them before the problem is solved
 * counts as a level-1 hint, once (the score uses the highest hint level, so it cannot stack).
 */
export function readApproach(id: string): { nudges: { title: string; body: string }[] } {
  loadMeta(id);
  if (!hasApproach(id)) throw new Error('this problem has no approach notes');
  if (!isSolved(id) && !solutionViewed(id) && hintLevel(id) < 1) logEvent({ ts: isoLocal(), type: 'hint', problem: id, level: 1 });
  return { nudges: parseNotes(fs.readFileSync(approachFile(id), 'utf8')).children.map((n) => ({ title: n.title, body: n.body })) };
}
