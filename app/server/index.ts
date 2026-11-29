// DSA Gym server: HTTP API + static client + WebSocket, bound to 127.0.0.1 only.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { backupCommit } from '../launcher/backup';
import { buildSeedProblems, initGym } from '../launcher/init';
import {
  findSubmission, firstOpened, giveUp, hasApproach, hintLevel, isSolved, loadDetail, openProblem, readApproach, readSolution, revealFailingTest,
  runSamples, saveCode, solutionViewed, submit,
} from '../shared/actions';
import { buildId } from '../shared/build';
import { JudgeResult } from '../shared/judge';
import { parseLearnings } from '../shared/learnings';
import { NoteConflict, checkDoc, parseNotes, deleteNotes, listNoteTopics, readNotes, writeNotes, addQuestion, readAllNotes } from '../shared/notes';
import { loadStats } from '../shared/stats';
import {
  APP_DIR, GYM_DIR, P, listProblems, listTests, loadConfig, loadEvents, loadMeta, loadState,
  loadSubmissions, loadTaxonomy, readCode, readJson, writeJson,
} from '../shared/store';

const config = loadConfig();
const PORT = Number(process.env.GYM_PORT) || config.port;
const CLIENT_DIR = path.join(APP_DIR, 'dist', 'client');
// A server that restarts itself after an update hands its token to the next one, so the open window stays
// logged in. Taken out of the environment at once: the coach's terminal must never inherit it.
const handedToken = /^[a-f0-9]{48}$/.test(process.env.GYM_TOKEN || '') ? process.env.GYM_TOKEN! : null;
delete process.env.GYM_TOKEN;
const TOKEN = handedToken ?? crypto.randomBytes(24).toString('hex');
const BUILD = buildId(); // the build this process runs
let staleCheck = { at: 0, stale: false };
/** True once the app on disk is a different build from the one this process loaded. */
function isStale(): boolean {
  if (Date.now() - staleCheck.at > 5000) staleCheck = { at: Date.now(), stale: buildId() !== BUILD };
  return staleCheck.stale;
}
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const ORIGINS = HOSTS.map((h) => `http://${h}`);

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---- security (SPEC §9) ----------------------------------------------------

const safeEqual = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

function cookieToken(req: http.IncomingMessage): string {
  const m = /(?:^|;\s*)gym_token=([a-f0-9]+)/.exec(req.headers.cookie || '');
  return m ? m[1] : '';
}

/** Host, Origin and token checks shared by HTTP requests and the WebSocket upgrade. */
function checkRequest(req: http.IncomingMessage, needOrigin: boolean): string | null {
  if (!HOSTS.includes(req.headers.host || '')) return 'bad host';
  const origin = req.headers.origin;
  if (origin ? !ORIGINS.includes(origin) : needOrigin) return 'bad origin';
  if (!safeEqual(cookieToken(req), TOKEN)) return 'no token';
  return null;
}

// ---- helpers ---------------------------------------------------------------

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.map': 'application/json',
};

function readBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (d: Buffer) => {
      size += d.length;
      if (size > 2 * 1024 * 1024) {
        reject(new HttpError(413, 'body too large'));
        req.destroy();
      } else chunks.push(d);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, 'body is not JSON'));
      }
    });
    req.on('error', reject);
  });
}

function requireCode(body: any): string {
  if (typeof body.code !== 'string') throw new HttpError(400, 'code must be a string');
  if (body.code.length > 512 * 1024) throw new HttpError(413, 'code too large');
  return body.code;
}

function readyMeta(id: string) {
  let meta;
  try {
    meta = loadMeta(id);
  } catch (e: any) {
    throw new HttpError(404, e.message);
  }
  if (meta.status === 'draft') throw new HttpError(404, `${id} is a draft`);
  return meta;
}

/** What the browser may see of a judge result: hidden tests keep their names and data hidden. */
function publicResult(r: JudgeResult) {
  let hidden = 0;
  return {
    verdict: r.verdict,
    compiled: r.compiled,
    diagnostics: r.diagnostics,
    compileOutput: r.compileOutput,
    passed: r.passed,
    total: r.total,
    maxTimeMs: r.maxTimeMs,
    sanitizer: r.sanitizer,
    tests: r.tests.map((t) =>
      t.sample
        ? { name: t.name, sample: true, status: t.status, timeMs: t.timeMs, detail: t.detail, got: t.got, stderr: t.stderr }
        : { name: `hidden ${++hidden}`, sample: false, status: t.status, timeMs: t.timeMs, detail: t.detail },
    ),
  };
}

function reviewNotes(): Map<number, string> {
  const notes = new Map<number, string>();
  for (const e of loadEvents()) if (e.type === 'review') notes.set(e.submission, e.note);
  return notes;
}

function problemPayload(id: string) {
  const meta = readyMeta(id);
  const notes = reviewNotes();
  const revealed = new Set(loadEvents().filter((e) => e.type === 'reveal').map((e) => (e as any).submission));
  const solved = isSolved(id);
  const { targets, ...publicMeta } = meta;
  return {
    meta: solved ? meta : publicMeta, // targets stay hidden until he solves it
    statement: fs.readFileSync(path.join(P.problem(id), 'problem.md'), 'utf8'),
    samples: listTests(id)
      .filter((t) => t.sample)
      .map((t) => ({ name: t.name, input: fs.readFileSync(t.inFile, 'utf8'), output: fs.readFileSync(t.outFile, 'utf8') })),
    code: readCode(id),
    openedAt: firstOpened(id),
    solved,
    solutionViewed: solutionViewed(id),
    hasApproach: hasApproach(id),
    hintLevel: hintLevel(id),
    submissions: loadSubmissions()
      .filter((s) => s.problem === id)
      .map((s) => ({ ...s, firstFail: revealed.has(s.n) ? s.firstFail : null, hasFail: !!s.firstFail, note: notes.get(s.n) ?? null }))
      .reverse(),
  };
}

function boot() {
  const stats = loadStats();
  const why = new Map(listProblems().map((m) => [m.id, m.why]));
  return {
    problems: stats.problems.map((p) => ({ ...p, why: why.get(p.id) ?? '' })),
    state: loadState(),
    taxonomy: loadTaxonomy(),
    settings: { coachReviews: loadConfig().coachReviews, scoring: loadConfig().scoring },
    coach: coach.status(),
    build: BUILD,
    stale: isStale(), // the window offers a restart
  };
}

// ---- coach (Phase 3 plugs in here) -----------------------------------------

export interface CoachApi {
  status(): { available: boolean; busy: boolean; running?: boolean; ready?: boolean; pending?: string[]; reason?: string };
  attach(ws: WebSocket): void;
  onClientMessage(ws: WebSocket, msg: any): void;
  request(kind: string, text: string): void;
  restart(resume: boolean): void;
  onCoachStateFile(): void;
  stop(): void;
}
let coach: CoachApi = {
  status: () => ({ available: false, busy: false, reason: 'coach is disabled' }),
  attach() {},
  onClientMessage() {},
  request() {},
  restart() {},
  onCoachStateFile() {},
  stop() {},
};

// ---- API -------------------------------------------------------------------

type Handler = (m: RegExpExecArray, body: any) => unknown | Promise<unknown>;
let inFlight = 0; // API requests being answered (a Run or Submit can take seconds)
let lastActivity = Date.now(); // his last keystroke in the coach pane or change in the app
const routes: [string, RegExp, Handler][] = [
  ['GET', /^\/api\/boot$/, () => boot()],
  ['GET', /^\/api\/problem\/([^/]+)$/, (m) => problemPayload(m[1])],
  ['POST', /^\/api\/open\/([^/]+)$/, (m) => {
    readyMeta(m[1]);
    openProblem(m[1]);
    return problemPayload(m[1]);
  }],
  ['PUT', /^\/api\/code\/([^/]+)$/, (m, body) => {
    readyMeta(m[1]);
    saveCode(m[1], requireCode(body));
    return { ok: true };
  }],
  ['POST', /^\/api\/run\/([^/]+)$/, async (m, body) => {
    readyMeta(m[1]);
    const custom = typeof body.customInput === 'string' ? body.customInput.slice(0, 1024 * 1024) : undefined;
    const r = await runSamples(m[1], requireCode(body), custom);
    return { ...publicResult(r), inputs: r.inputs, custom: r.custom };
  }],
  ['POST', /^\/api\/submit\/([^/]+)$/, async (m, body) => {
    readyMeta(m[1]);
    const { submission, result } = await submit(m[1], requireCode(body));
    if (loadConfig().coachReviews) coach.request('review', `/gym-review ${submission.n}`);
    return { ...publicResult(result), n: submission.n };
  }],
  ['GET', /^\/api\/submission\/(\d+)$/, (m) => {
    const s = findSubmission(Number(m[1]));
    return { submission: { ...s, firstFail: null }, code: fs.readFileSync(path.join(GYM_DIR, s.code), 'utf8'), diagnostics: loadDetail(s.problem, s.n)?.diagnostics ?? [] };
  }],
  ['POST', /^\/api\/reveal\/(\d+)$/, (m) => revealFailingTest(Number(m[1]))],
  ['POST', /^\/api\/giveup\/([^/]+)$/, (m) => {
    readyMeta(m[1]);
    giveUp(m[1]);
    return readSolution(m[1]);
  }],
  ['GET', /^\/api\/solution\/([^/]+)$/, (m) => {
    readyMeta(m[1]);
    try {
      return readSolution(m[1]);
    } catch {
      throw new HttpError(403, 'The solution is locked until you solve the problem or give up.');
    }
  }],
  ['POST', /^\/api\/approach\/([^/]+)$/, (m) => {
    readyMeta(m[1]);
    return readApproach(m[1]);
  }],
  ['GET', /^\/api\/stats$/, () => loadStats()],
  ['GET', /^\/api\/learnings$/, () => {
    const markdown = fs.existsSync(P.learnings()) ? fs.readFileSync(P.learnings(), 'utf8') : '';
    return { markdown, doc: parseNotes(markdown), parsed: parseLearnings(markdown) };
  }],
  ['GET', /^\/api\/notes$/, () => ({ topics: listNoteTopics(), notes: readAllNotes() })],
  ['POST', /^\/api\/notes\/([^/]+)\/question$/, (m, body) => {
    const meta = readyMeta(String(body.problem)); // 404 for a problem that does not exist
    try {
      return addQuestion(m[1], meta.id, meta.title);
    } catch (e: any) {
      throw e instanceof NoteConflict ? new HttpError(409, e.message) : e;
    }
  }],
  ['GET', /^\/api\/notes\/([^/]+)$/, (m) => {
    const n = readNotes(m[1]);
    if (!n) throw new HttpError(404, `no notes for ${m[1]}`);
    return n;
  }],
  ['PUT', /^\/api\/notes\/([^/]+)$/, (m, body) => {
    try {
      return { version: writeNotes(m[1], checkDoc(body.doc), typeof body.base === 'string' ? body.base : null) };
    } catch (e: any) {
      throw e instanceof NoteConflict ? new HttpError(409, e.message) : e;
    }
  }],
  ['DELETE', /^\/api\/notes\/([^/]+)$/, (m) => {
    deleteNotes(m[1]);
    return { ok: true };
  }],
  ['POST', /^\/api\/settings$/, (_m, body) => {
    if (typeof body.coachReviews !== 'boolean') throw new HttpError(400, 'coachReviews must be true or false');
    writeJson(P.config(), { ...readJson<object>(P.config(), {}), coachReviews: body.coachReviews });
    return { coachReviews: body.coachReviews };
  }],
  // After an update: start the new build in this one's place. Same port, same token, so the window reloads.
  ['POST', /^\/api\/restart$/, () => {
    setTimeout(restart, 150); // after this answer has gone out
    return { ok: true };
  }],
  // A link in a statement or a note must open in his browser, never replace the app window.
  ['POST', /^\/api\/open-external$/, (_m, body) => {
    let url: URL;
    try {
      url = new URL(String(body.url));
    } catch {
      throw new HttpError(400, 'bad url');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new HttpError(400, 'only http and https links can be opened');
    spawn('xdg-open', [url.href], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
    return { ok: true };
  }],
  ['POST', /^\/api\/coach\/(hint|review|new|teach|focus|restart|resume|external)$/, (m, body) => {
    const kind = m[1];
    if (kind === 'external') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('./coach').openExternalTerminal();
    } else if (kind === 'restart' || kind === 'resume') coach.restart(kind === 'resume');
    else if (kind === 'hint') coach.request('hint', '/gym-hint');
    else if (kind === 'review') coach.request('review', Number.isInteger(body.n) ? `/gym-review ${body.n}` : '/gym-review');
    else if (kind === 'teach' || kind === 'focus') {
      // typed into a terminal: one line, no control characters
      const text = String(body.text ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
      if (!text) throw new HttpError(400, 'text is required');
      if (kind === 'teach') coach.request('teach', `/gym-teach ${text}`);
      else coach.request('new', `Give me one practice problem for this item of my next focus: ${text}`);
    }
    else {
      const topics = loadTaxonomy().topicGroups.flatMap((g) => g.topics);
      const topic = topics.includes(body.topic) ? body.topic : '';
      const level = [1, 2, 3, 4, 5].includes(body.level) ? body.level : '';
      coach.request('new', `/gym-new ${topic} ${level}`.trim());
    }
    return coach.status();
  }],
];

async function handleApi(req: http.IncomingMessage, res: http.ServerResponse, pathname: string) {
  const send = (status: number, value: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(value));
  };
  try {
    for (const [method, re, handler] of routes) {
      const m = re.exec(pathname);
      if (!m || method !== req.method) continue;
      const body = method === 'GET' ? {} : await readBody(req);
      inFlight++;
      if (method !== 'GET') lastActivity = Date.now();
      try {
        return send(200, await handler(m, body));
      } finally {
        inFlight--;
      }
    }
    send(404, { error: 'not found' });
  } catch (e: any) {
    send(e instanceof HttpError ? e.status : 400, { error: e.message || String(e) });
  }
}

function serveStatic(res: http.ServerResponse, pathname: string) {
  let file = path.normalize(path.join(CLIENT_DIR, pathname));
  if (!file.startsWith(CLIENT_DIR + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    file = path.join(CLIENT_DIR, 'index.html'); // single-page app
  }
  if (!fs.existsSync(file)) {
    res.writeHead(500, { 'content-type': 'text/plain' });
    return res.end('Client is not built. Run: npm run build');
  }
  res.writeHead(200, {
    'content-type': MIME[path.extname(file)] || 'application/octet-stream',
    'cache-control': file.includes(`${path.sep}assets${path.sep}`) ? 'max-age=31536000, immutable' : 'no-store',
    'content-security-policy':
      `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; ` +
      `worker-src 'self' blob:; connect-src 'self' ws://127.0.0.1:${PORT} ws://localhost:${PORT}; frame-ancestors 'none'`,
    'x-content-type-options': 'nosniff',
  });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${HOSTS[0]}`);
  // The launch URL carries the token once; swap it for a cookie and redirect to a clean URL.
  const t = url.searchParams.get('token');
  if (t !== null && req.method === 'GET' && HOSTS.includes(req.headers.host || '')) {
    if (!safeEqual(t, TOKEN)) {
      res.writeHead(403, { 'content-type': 'text/plain' });
      return res.end('Wrong or expired token. Open DSA Gym from its launcher.');
    }
    res.writeHead(302, { 'set-cookie': `gym_token=${TOKEN}; HttpOnly; SameSite=Strict; Path=/`, location: url.pathname });
    return res.end();
  }
  const problem = checkRequest(req, req.method !== 'GET');
  if (problem) {
    res.writeHead(403, { 'content-type': 'text/plain' });
    return res.end(`Forbidden (${problem}). Open DSA Gym from its launcher.`);
  }
  if (url.pathname.startsWith('/api/')) return void handleApi(req, res, url.pathname);
  if (req.method !== 'GET') {
    res.writeHead(405);
    return res.end();
  }
  serveStatic(res, url.pathname);
});

// ---- WebSocket: live events + the coach terminal ---------------------------

const wss = new WebSocketServer({ noServer: true });
const clients = new Set<WebSocket>();
export function broadcast(msg: object) {
  const text = JSON.stringify(msg);
  for (const ws of clients) if (ws.readyState === WebSocket.OPEN) ws.send(text);
}

server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url || '/', `http://${HOSTS[0]}`);
  if (url.pathname !== '/ws' || checkRequest(req, true)) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    clients.add(ws);
    cancelIdleExit();
    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg?.t === 'input') lastActivity = Date.now();
        coach.onClientMessage(ws, msg);
      } catch {
        /* ignore malformed messages */
      }
    });
    ws.on('close', () => {
      clients.delete(ws);
      scheduleIdleExit();
    });
  });
});

// When started from the launcher, the server goes when the last window closes (decided 2026-11-21:
// closing the app must stop it, so the next open always starts the current build). The few seconds
// are for a page reload, which closes the socket and opens it again.
let idleTimer: NodeJS.Timeout | null = null;
const FROM_LAUNCHER = process.argv.includes('--launcher');
function scheduleIdleExit() {
  if (!FROM_LAUNCHER || clients.size) return;
  idleTimer = setTimeout(() => shutdown(), Number(process.env.GYM_IDLE_EXIT_MS) || 8000);
}
function cancelIdleExit() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
}

// ---- watch gym/ ------------------------------------------------------------

function watchGym() {
  // Polls modification times. Node's recursive fs.watch stops reporting a file once it has been
  // replaced by rename twice (measured on Node 20), and every write here is an atomic rename.
  const stamp = (file: string) => {
    try {
      const st = fs.statSync(file);
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return '-';
    }
  };
  const signatures = (): Record<string, string> => {
    let ids: string[] = [];
    try {
      ids = fs.readdirSync(P.problems());
    } catch {
      /* no problems folder yet */
    }
    return {
      learnings: stamp(P.learnings()),
      notes: listNoteTopics().map((t) => `${t}=${stamp(path.join(P.notes(), `${t}.md`))}`).join('|'),
      coach: stamp(P.data('coach.json')),
      data: ['events.jsonl', 'submissions.jsonl', 'mistakes.jsonl', 'taxonomy.json'].map((f) => stamp(P.data(f))).join('|'),
      problems: ids.map((id) => `${id}=${stamp(path.join(P.problems(), id, 'meta.json'))}`).join('|'),
    };
  };
  let last = signatures();
  let ready = new Set(listProblems().filter((m) => m.status === 'ready').map((m) => m.id));
  setInterval(() => {
    const now = signatures();
    const what = Object.keys(now).filter((k) => now[k] !== last[k]);
    last = now;
    if (!what.length) return;
    if (what.includes('coach')) coach.onCoachStateFile();
    if (what.includes('problems')) {
      const list = listProblems().filter((m) => m.status === 'ready');
      for (const m of list) if (!ready.has(m.id)) broadcast({ t: 'new-problem', id: m.id, title: m.title, topic: m.topics[0], level: m.level });
      ready = new Set(list.map((m) => m.id));
    }
    const changed = what.filter((w) => w !== 'coach');
    if (changed.length) broadcast({ t: 'changed', what: changed });
  }, 250);
}

// ---- start -----------------------------------------------------------------

function shutdown() {
  coach.stop();
  try {
    fs.rmSync(P.data('.token'), { force: true });
  } catch {
    /* ignore */
  }
  process.exit(0);
}

/** Replaces this process with a fresh one from the build on disk. The coach comes back with --continue. */
function restart() {
  coach.stop();
  spawn(process.execPath, process.argv.slice(1), { cwd: process.cwd(), detached: true, stdio: 'inherit', env: { ...process.env, GYM_TOKEN: TOKEN } }).unref();
  process.exit(0); // frees the port; the new process retries until it can listen
}

/**
 * The app was rebuilt while this server runs: move to the new build without being asked (decided
 * 2026-11-21). Waits until the build has been the same for three checks (a build writes many files),
 * the coach is idle, no Run or Submit is being answered, and he has not typed or changed anything for
 * 45 seconds. The window reloads itself when it
 * reconnects to a different build (client/src/api.ts).
 */
function watchForUpdate() {
  let seen = '';
  let times = 0;
  setInterval(() => {
    const now = buildId();
    if (now === BUILD) return void (times = 0);
    times = now === seen ? times + 1 : 1;
    seen = now;
    const c = coach.status();
    const quiet = Date.now() - lastActivity > (Number(process.env.GYM_UPDATE_QUIET_MS) || 45000); // not while he is typing
    if (times >= 3 && !c.busy && !c.pending?.length && inFlight === 0 && quiet) {
      console.log(`DSA Gym was updated (build ${BUILD} -> ${now}): restarting`);
      restart();
    }
  }, Number(process.env.GYM_UPDATE_CHECK_MS) || 5000).unref();
}

async function main() {
  initGym();
  const backup = backupCommit(); // one local commit of gym/ per start; never pushed
  if (backup) console.log(`gym/ backup commit: ${backup}`);
  let tries = 0;
  server.on('error', (e: any) => {
    // taking over from a server that is restarting: its port is free a moment after it exits
    if (e.code === 'EADDRINUSE' && handedToken && ++tries < 40) return void setTimeout(() => server.listen(PORT, '127.0.0.1'), 150);
    console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Is DSA Gym already running?` : e);
    process.exit(1);
  });
  server.once('listening', () => {
    fs.writeFileSync(P.data('.token'), TOKEN, { mode: 0o600 });
    console.log(`DSA Gym on http://127.0.0.1:${PORT}/?token=${TOKEN}`);
    if (process.env.GYM_NO_COACH !== '1') {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        coach = require('./coach').startCoach({ port: PORT, broadcast });
      } catch (e: any) {
        console.error(`coach pane unavailable: ${e.message}`);
        coach.status = () => ({ available: false, busy: false, reason: e.message });
      }
    }
    watchGym();
    watchForUpdate();
    scheduleIdleExit();
    // first start: seed problems ship as drafts and are built here (the watcher announces them)
    buildSeedProblems().catch((e) => console.error(`building seed problems failed: ${e.message}`));
  });
  server.listen(PORT, '127.0.0.1');
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
