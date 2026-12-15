// The debugger: one gdb session (machine interface, MI2) on a -O0 -g build of his C++, in the same sandbox as the judge.
// Breakpoints, continue, step over / into / out, pause, the call stack, each frame's variables, and an expression box.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { haveBwrap } from './judge';

// ---- the MI output syntax --------------------------------------------------

type MiValue = string | MiValue[] | { [key: string]: MiValue };
export interface MiRecord { token?: number; kind: string; cls: string; data: { [key: string]: MiValue } }

/** One line of gdb's MI output, e.g. `12^done,bkpt={number="1",line="5"}` or `*stopped,reason="exited-normally"`. Null: not a record. */
export function parseMi(line: string): MiRecord | null {
  const m = /^(\d*)([\^*=~&@])/.exec(line);
  if (!m) return null;
  let i = m[0].length;
  const cstring = (): string => {
    let out = '';
    i++; // the opening quote
    while (i < line.length && line[i] !== '"') {
      if (line[i] === '\\') {
        const c = line[++i];
        out += c === 'n' ? '\n' : c === 't' ? '\t' : c === 'r' ? '\r' : c;
      } else out += line[i];
      i++;
    }
    i++; // the closing quote
    return out;
  };
  const value = (): MiValue => {
    if (line[i] === '"') return cstring();
    const close = line[i] === '{' ? '}' : ']';
    const isTuple = close === '}';
    i++;
    const obj: { [key: string]: MiValue } = {};
    const arr: MiValue[] = [];
    while (i < line.length && line[i] !== close) {
      if (line[i] === ',') { i++; continue; }
      if (/[\w-]/.test(line[i])) { // a result: name=value (in a list, the names repeat and are dropped)
        const eq = line.indexOf('=', i);
        const key = line.slice(i, eq);
        i = eq + 1;
        const v = value();
        if (isTuple) obj[key] = v;
        else arr.push(v);
      } else arr.push(value());
    }
    i++;
    return isTuple ? obj : arr;
  };
  if (m[2] === '~' || m[2] === '&' || m[2] === '@') return { kind: m[2], cls: line[i] === '"' ? cstring() : '', data: {} };
  const cls = /^[\w-]+/.exec(line.slice(i))?.[0] ?? '';
  i += cls.length;
  const data: { [key: string]: MiValue } = {};
  while (line[i] === ',') {
    i++;
    const eq = line.indexOf('=', i);
    const key = line.slice(i, eq);
    i = eq + 1;
    data[key] = value();
  }
  return { token: m[1] ? Number(m[1]) : undefined, kind: m[2], cls, data };
}

const quote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + ' …' : s);

// ---- the session -------------------------------------------------------------

export interface DebugFrame { level: number; func: string; file: string; line: number }
export interface DebugVar { name: string; value: string; arg: boolean }
export interface DebugState {
  status: 'paused' | 'exited';
  // why it stopped: breakpoint, step, finish, pause, signal (a crash, paused on its line), exited
  reason: 'breakpoint' | 'step' | 'finish' | 'pause' | 'signal' | 'exited';
  signal?: string; // "SIGSEGV, Segmentation fault"
  exitCode?: number | null;
  returned?: string; // Step out: what the function returned
  frames: DebugFrame[]; // [0] is where it stopped
  frame: number; // the frame shown: the innermost one in his main.cpp
  vars: DebugVar[]; // the shown frame's arguments and locals
  stdout: string;
  stderr: string;
}

export type DebugAction = 'continue' | 'next' | 'step' | 'finish';
const EXEC: Record<DebugAction, string> = { continue: '-exec-continue', next: '-exec-next', step: '-exec-step', finish: '-exec-finish' };
const OUTPUT_LIMIT = 8 * 1024 * 1024; // bytes his program may write (RLIMIT_FSIZE: past it, SIGXFSZ)
const IDLE_MS = 30 * 60 * 1000; // a forgotten session goes after half an hour

class Session {
  private proc: ChildProcess;
  private buf = '';
  private next = 1;
  private replies = new Map<number, { resolve(r: MiRecord): void; reject(e: Error): void }>();
  private onStop: ((r: MiRecord) => void) | null = null;
  private bps = new Map<number, string>(); // his line -> gdb's breakpoint number
  private idle: NodeJS.Timeout | null = null;
  busy = false; // a run or a step is under way
  dead = false;
  last: DebugState | null = null;

  constructor(bin: string, readonly work: string) {
    const gdb = ['gdb', '--interpreter=mi2', '--nx', '-q', bin];
    // his program inherits the file-size cap: gdb writes no files itself
    const cmd = ['prlimit', `--fsize=${OUTPUT_LIMIT}`, '--', ...gdb];
    // the judge's sandbox, plus its own /proc: gdb writes breakpoints through /proc/<pid>/mem, which --ro-bind / leaves read-only
    if (haveBwrap()) cmd.unshift('bwrap', '--ro-bind', '/', '/', '--unshare-pid', '--proc', '/proc', '--dev', '/dev', '--bind', work, work, '--chdir', work, '--unshare-net', '--die-with-parent', '--');
    this.proc = spawn(cmd[0], cmd.slice(1), { cwd: work, detached: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc.stdout!.setEncoding('utf8');
    this.proc.stdout!.on('data', (d: string) => {
      this.buf += d;
      let at;
      while ((at = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, at).replace(/\r$/, '');
        this.buf = this.buf.slice(at + 1);
        this.onLine(line);
      }
    });
    this.proc.stderr!.on('data', () => {});
    this.proc.on('close', () => this.gone());
    this.proc.on('error', () => this.gone());
    this.touch();
  }

  private onLine(line: string) {
    const r = parseMi(line);
    if (!r) return;
    if (r.kind === '^' && r.token !== undefined) {
      const w = this.replies.get(r.token);
      this.replies.delete(r.token);
      if (r.cls === 'error') w?.reject(new Error(String(r.data.msg ?? 'gdb error')));
      else w?.resolve(r);
    } else if (r.kind === '*' && r.cls === 'stopped') {
      const w = this.onStop;
      this.onStop = null;
      w?.(r);
    }
  }

  private gone() {
    if (this.dead) return;
    this.dead = true;
    if (this.idle) clearTimeout(this.idle);
    for (const w of this.replies.values()) w.reject(new Error('the debugger stopped'));
    this.replies.clear();
    this.onStop?.({ kind: '*', cls: 'stopped', data: { reason: 'exited' } });
    this.onStop = null;
  }

  touch() {
    if (this.idle) clearTimeout(this.idle);
    this.idle = setTimeout(() => this.kill(), IDLE_MS);
    this.idle.unref();
  }

  cmd(text: string): Promise<MiRecord> {
    if (this.dead) return Promise.reject(new Error('the debugger stopped'));
    const token = this.next++;
    return new Promise((resolve, reject) => {
      this.replies.set(token, { resolve, reject });
      this.proc.stdin!.write(`${token}${text}\n`);
    });
  }

  /** An exec command (run, continue, a step): resolves at the next *stopped. */
  async exec(text: string): Promise<MiRecord> {
    const stopped = new Promise<MiRecord>((resolve) => { this.onStop = resolve; });
    try {
      await this.cmd(text);
    } catch (e) {
      this.onStop = null;
      throw e;
    }
    return stopped;
  }

  /** Make gdb's breakpoints the lines he has marked. A line with no code moves to the next line that has some (gdb's rule). */
  async setBreakpoints(lines: number[]) {
    const want = new Set(lines);
    for (const [line, n] of this.bps) {
      if (!want.has(line)) {
        this.bps.delete(line);
        await this.cmd(`-break-delete ${n}`).catch(() => {});
      }
    }
    for (const line of want) {
      if (this.bps.has(line)) continue;
      const r = await this.cmd(`-break-insert main.cpp:${line}`).catch(() => null); // past the last line of code: no breakpoint
      const bkpt = r?.data.bkpt as { number?: string } | undefined;
      if (bkpt?.number) this.bps.set(line, bkpt.number);
    }
  }

  async vars(frame: number): Promise<DebugVar[]> {
    const r = await this.cmd(`-stack-list-variables --thread 1 --frame ${frame} --all-values`);
    return ((r.data.variables ?? []) as { name: string; value?: string; arg?: string }[])
      .map((v) => ({ name: v.name, value: clip(v.value ?? '', 4000), arg: v.arg === '1' }));
  }

  async evaluate(expr: string, frame: number): Promise<string> {
    const r = await this.cmd(`-data-evaluate-expression --thread 1 --frame ${frame} ${quote(expr)}`);
    return clip(String(r.data.value ?? ''), 4000);
  }

  private output(file: string) {
    try {
      const s = fs.readFileSync(path.join(this.work, file), 'utf8');
      return s.length > 20000 ? '…' + s.slice(-20000) : s;
    } catch {
      return '';
    }
  }

  /** The state after a *stopped record: where, why, the stack, and the shown frame's variables. */
  async state(stop: MiRecord): Promise<DebugState> {
    const d = stop.data as { [key: string]: string };
    const base = { frames: [], frame: 0, vars: [], stdout: this.output('out.txt'), stderr: this.output('err.txt') };
    if (d.reason?.startsWith('exited') || this.dead) {
      const signal = d.reason === 'exited-signalled' ? `${d['signal-name']}, ${d['signal-meaning']}` : undefined;
      const exitCode = d.reason === 'exited-normally' ? 0 : d['exit-code'] ? parseInt(d['exit-code'], 8) : null; // MI gives the code in octal
      this.kill();
      return (this.last = { ...base, status: 'exited', reason: 'exited', signal, exitCode });
    }
    const r = await this.cmd('-stack-list-frames');
    // the debug build maps its folder to ".", so gdb names his file ./main.cpp
    const frames = ((r.data.stack ?? []) as { level: string; func?: string; file?: string; line?: string }[])
      .map((f) => ({ level: Number(f.level), func: f.func ?? '??', file: (f.file ?? '').replace(/^\.\//, ''), line: Number(f.line ?? 0) }));
    const frame = Math.max(0, frames.findIndex((f) => f.file === 'main.cpp'));
    const reason = d.reason === 'breakpoint-hit' ? 'breakpoint'
      : d.reason === 'function-finished' ? 'finish'
      : d.reason === 'signal-received' ? (d['signal-name'] === 'SIGINT' ? 'pause' : 'signal')
      : 'step';
    return (this.last = {
      ...base, status: 'paused', reason, frames, frame, vars: frames.length ? await this.vars(frame) : [],
      ...(reason === 'signal' ? { signal: `${d['signal-name']}, ${d['signal-meaning']}` } : {}),
      ...(d['return-value'] !== undefined ? { returned: clip(d['return-value'], 4000) } : {}),
    });
  }

  interrupt() {
    if (!this.dead) this.proc.stdin!.write('-exec-interrupt\n');
  }

  kill() {
    if (!this.dead) {
      try {
        process.kill(-this.proc.pid!, 'SIGKILL'); // gdb, the sandbox and his program
      } catch {
        /* already gone */
      }
      this.gone();
    }
    fs.rmSync(this.work, { recursive: true, force: true });
  }
}

// ---- one session at a time -------------------------------------------------

let session: Session | null = null;

function current(): Session {
  if (!session || session.dead) throw new Error('No debug session: start one with Debug.');
  session.touch();
  return session;
}

/** Start his program (a binary built with compile(code, 'debug')) under gdb, with `input` on stdin, stopping at `lines`. */
export async function debugStart(bin: string, input: string, lines: number[]): Promise<DebugState> {
  debugStop();
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-debug-'));
  fs.writeFileSync(path.join(work, 'in.txt'), input);
  const s = (session = new Session(bin, work));
  s.busy = true;
  try {
    await s.cmd('-gdb-set mi-async on'); // Pause needs gdb to take commands while his program runs
    await s.cmd('-gdb-set print elements 200');
    // Step into goes into his functions, never into the standard library or the LeetCode driver's helpers
    await s.cmd(`-interpreter-exec console ${quote('skip -rfu ^(std|__gnu_cxx|__cxx|gym_lc)::')}`);
    await s.setBreakpoints(lines);
    await s.cmd('-exec-arguments < in.txt > out.txt 2> err.txt');
    return await s.state(await s.exec('-exec-run'));
  } catch (e) {
    s.kill();
    throw e;
  } finally {
    s.busy = false;
  }
}

/** Continue or step. The breakpoints go along, so the ones he set or cleared while paused count. */
export async function debugStep(action: DebugAction, lines: number[]): Promise<DebugState> {
  const s = current();
  if (s.busy) throw new Error('The program is running: pause it first.');
  s.busy = true;
  try {
    await s.setBreakpoints(lines);
    // an error (Step out of main(), say) leaves the session paused where it was
    return await s.state(await s.exec(EXEC[action]));
  } finally {
    s.busy = false;
  }
}

/** Another frame of the stack: its variables. */
export async function debugFrame(frame: number): Promise<DebugVar[]> {
  const s = current();
  if (s.busy) throw new Error('The program is running.');
  return s.vars(frame);
}

export async function debugEval(expr: string, frame: number): Promise<string> {
  const s = current();
  if (s.busy) throw new Error('The program is running.');
  if (/[\n\r]/.test(expr)) throw new Error('One line, please.');
  return s.evaluate(expr, frame);
}

/** Pause a running program: the waiting Continue answers with where it stopped. */
export function debugPause() {
  current().interrupt();
}

export function debugStop() {
  session?.kill();
  session = null;
}
