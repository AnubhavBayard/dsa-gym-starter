// The coach: the real Claude Code CLI in a pty owned by the server (SPEC §6.1, §6.4).
import { execFile, spawn as spawnProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { WebSocket } from 'ws';
import type { IPty } from 'node-pty';
import { APP_DIR, GYM_DIR, P, isoLocal, loadCoachState, loadConfig, localDay, readJson, writeJson } from '../shared/store';
import type { CoachApi } from './index';

const REPLAY_MAX = 200 * 1024;
const GREETING = 'Greet me in at most three lines: what I did last time, one thing to work on today, then ask what I want to do.';

// Variables that belong to a parent Claude Code session (when the server is started from one).
const PARENT_SESSION_VARS = [
  'CLAUDECODE', 'CLAUDE_PID', 'CLAUDE_EFFORT', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION',
  'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_BRIDGE_SESSION_ID', 'CLAUDE_CODE_CHILD_NOTES_DIR',
  'CLAUDE_CODE_SESSION_ATTENDED', 'CLAUDE_CODE_EXECPATH',
];

export function coachEnv(): Record<string, string> {
  const config = loadConfig();
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v;
  // An API key in the environment would replace the subscription login and bill it.
  if (!config.useApiKeyFromEnv) {
    delete env.ANTHROPIC_API_KEY;
    delete env.ANTHROPIC_AUTH_TOKEN;
  }
  for (const k of PARENT_SESSION_VARS) delete env[k];
  // ~/.local/bin: where graphify lives; the app grid's PATH may not have it.
  env.PATH = [path.join(GYM_DIR, 'bin'), path.dirname(process.execPath), env.PATH || '/usr/local/bin:/usr/bin:/bin', path.join(os.homedir(), '.local', 'bin')].join(':');
  env.TERM = 'xterm-256color';
  env.COLORTERM = 'truecolor';
  env.GYM_DIR = GYM_DIR;
  env.GYM_APP_DIR = APP_DIR;
  env.GYM_NODE = process.execPath;
  return env;
}

/** Claude Code keeps each folder's conversations in <config dir>/projects/<folder path with dashes>/. */
function hasPastChat(): boolean {
  const base = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  try {
    return fs.readdirSync(path.join(base, 'projects', fs.realpathSync(GYM_DIR).replace(/[^a-zA-Z0-9]/g, '-'))).some((f) => f.endsWith('.jsonl'));
  } catch {
    return false;
  }
}

export function startCoach(opts: { broadcast(msg: object): void }): CoachApi {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pty: typeof import('node-pty') = require('node-pty'); // throws if the native module is missing
  let term: IPty | null = null;
  let replay = '';
  let size = { cols: 100, rows: 30 };
  let spawnedAt = '';
  let ready = false; // a hook has fired since this pty started: Claude Code is past its startup dialogs
  let busy = false;
  let sending = false;
  let busySince = 0;
  let command = '';
  let started = false; // the first start has happened (it waits for the pane's size)
  const pending = new Map<string, string>(); // at most one request per kind
  const setBusy = (b: boolean) => {
    if (b && !busy) busySince = Date.now();
    busy = b;
  };

  const status = () => ({ available: true, running: !!term || !started, ready, busy: busy || sending, pending: [...pending.keys()] }); // waiting for the pane's size counts as starting
  const announce = () => opts.broadcast({ t: 'coach', ...status() });
  const output = (d: string) => {
    replay = (replay + d).slice(-REPLAY_MAX);
    opts.broadcast({ t: 'term', d });
  };

  function start(resume: boolean, greet = !resume) {
    const config = loadConfig();
    command = config.paths.claude || config.coachCommand;
    const args = [...config.coachArgs];
    if (config.model) args.push('--model', config.model);
    if (resume) args.push('--continue');
    if (greet && config.greetOnLaunch) {
      // greet on the first launch of the day only
      const app = readJson<{ lastGreetDay?: string }>(P.data('app.json'), {});
      const today = localDay(new Date());
      if (app.lastGreetDay !== today) {
        writeJson(P.data('app.json'), { ...app, lastGreetDay: today });
        args.push(GREETING);
      }
    }
    replay = '';
    ready = false;
    busy = false;
    sending = false;
    spawnedAt = isoLocal();
    opts.broadcast({ t: 'term-reset' });
    try {
      term = pty.spawn(command, args, { name: 'xterm-256color', cols: size.cols, rows: size.rows, cwd: GYM_DIR, env: coachEnv() });
    } catch (e: any) {
      term = null;
      output(`\r\nCould not start the coach command "${command}": ${e.message}\r\n`);
      announce();
      return;
    }
    const mine = term;
    mine.onData(output);
    mine.onExit(({ exitCode }) => {
      if (term !== mine) return; // an old pty finishing after a restart
      term = null;
      ready = false;
      busy = false;
      output(`\r\n[coach exited with code ${exitCode}. Press Restart to start it again.]\r\n`);
      announce();
    });
    announce();
  }

  /** Type a message into Claude Code: text first, a pause, then a lone carriage return. */
  function flush() {
    if (!term || !ready || busy || sending || !pending.size) return;
    const [kind, text] = pending.entries().next().value as [string, string];
    pending.delete(kind);
    sending = true;
    const target = term;
    target.write(text);
    setTimeout(() => {
      if (term === target) target.write('\r');
      // The UserPromptSubmit hook marks the coach busy. If it never fires, do not stay stuck.
      setTimeout(() => {
        sending = false;
        announce();
        flush();
      }, 3000);
    }, 150);
    announce();
  }

  // The Stop hook does not fire when he interrupts with Esc (measured on Claude Code 2.1.329), which
  // would leave the coach looking busy. `claude agents --json` is the documented way to read session
  // state from outside, so ask it whenever the coach has looked busy for a while.
  let asking = false;
  const gymReal = fs.realpathSync(GYM_DIR);
  const poll = setInterval(() => {
    if (!term || !ready || !busy || asking || Date.now() - busySince < 8000) return;
    asking = true;
    const pid = term.pid;
    execFile(command, ['agents', '--json'], { env: coachEnv(), cwd: GYM_DIR, timeout: 5000 }, (err, stdout) => {
      asking = false;
      if (err || !term || term.pid !== pid || !busy) return;
      try {
        const mine = (JSON.parse(stdout) as any[]).filter((a) => a.kind === 'interactive' && (a.pid === pid || a.cwd === gymReal));
        if (mine.length && mine.every((a) => a.status === 'idle')) {
          setBusy(false);
          announce();
          flush();
        }
      } catch {
        /* not Claude Code, or a version without this command: keep the hook-based state */
      }
    });
  }, 4000);
  poll.unref();

  // The coach should remember earlier chats. Restart still gives a fresh one.
  // The first start waits for the pane to report its size: Claude Code prints a resumed chat once, wrapped at the
  // width it starts with, and a later resize repaints only the visible screen (measured 2026-11-22), so a start at
  // the default 100 columns left the whole restored chat wrapped for a terminal of another width. With no pane
  // within the wait (no window opened), it starts at the default size.
  const first = () => {
    if (started) return;
    started = true;
    clearTimeout(waiting);
    start(loadConfig().rememberChats && hasPastChat(), true);
  };
  const waiting = setTimeout(first, Number(process.env.GYM_COACH_WAIT_MS ?? 20000)); // a cold launch can take seconds to load the window

  return {
    status,
    attach(ws: WebSocket) {
      ws.send(JSON.stringify({ t: 'term-reset' }));
      if (replay) ws.send(JSON.stringify({ t: 'term', d: replay }));
      ws.send(JSON.stringify({ t: 'coach', ...status() }));
    },
    onClientMessage(ws, msg) {
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'attach') this.attach(ws); // the pane asks once it is listening, so no replay is lost
      if (msg.t === 'input' && typeof msg.d === 'string' && term) term.write(msg.d);
      if (msg.t === 'resize' && Number.isInteger(msg.cols) && Number.isInteger(msg.rows) && msg.cols > 1 && msg.rows > 1) {
        size = { cols: Math.min(msg.cols, 500), rows: Math.min(msg.rows, 300) };
        if (!started) return first(); // the pane's size is known: start the coach at it
        try {
          term?.resize(size.cols, size.rows);
        } catch {
          /* the pty just exited */
        }
      }
    },
    request(kind, text) {
      pending.set(kind, text);
      announce();
      flush();
    },
    restart(resume) {
      started = true;
      clearTimeout(waiting);
      const old = term;
      term = null;
      pending.clear();
      try {
        old?.kill();
      } catch {
        /* already gone */
      }
      start(resume);
    },
    onCoachStateFile() {
      // The hooks (gym context / gym coach-idle) write data/coach.json.
      let s;
      try {
        s = loadCoachState();
      } catch {
        return;
      }
      if (!s.ts || s.ts < spawnedAt) return; // from before this pty started
      ready = true;
      setBusy(s.busy);
      announce();
      if (!busy) flush();
    },
    stop() {
      started = true;
      clearTimeout(waiting);
      try {
        term?.kill();
      } catch {
        /* already gone */
      }
    },
  };
}

/** Fallback when the embedded pane cannot work: an external terminal in gym/. */
export function openExternalTerminal(): void {
  const config = loadConfig();
  const command = config.paths.claude || config.coachCommand;
  spawnProcess('gnome-terminal', [`--working-directory=${GYM_DIR}`, '--', command, ...config.coachArgs], {
    env: coachEnv(),
    detached: true,
    stdio: 'ignore',
  }).unref();
}
