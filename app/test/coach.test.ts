import './env';
import assert from 'node:assert/strict';
import { ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import WebSocket from 'ws';
import { initGym } from '../launcher/init';
import { buildProblem, newProblem } from '../shared/problems';
import { APP_DIR, DEFAULT_CONFIG, GYM_DIR, P, writeJson } from '../shared/store';

const PORT = 4900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
let server: ChildProcess;
let cookie = '';
let ws: WebSocket;
let screen = '';
let status: any = {};
let problem = '';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(what: string, cond: () => boolean, ms = 10000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error(`timed out waiting for ${what}\n--- screen ---\n${screen.slice(-1500)}\n--- status --- ${JSON.stringify(status)}`);
    await sleep(50);
  }
}
const post = async (p: string, body: unknown = {}) => {
  const r = await fetch(BASE + p, { method: 'POST', headers: { cookie, origin: BASE, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal(r.status, 200, `${p}: ${await r.clone().text()}`);
  return r.json() as Promise<any>;
};
function connect(): Promise<WebSocket> {
  return new Promise((resolve) => {
    const s = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { cookie, origin: BASE } });
    s.on('message', (m) => {
      const msg = JSON.parse(m.toString());
      if (msg.t === 'term') screen += msg.d;
      if (msg.t === 'term-reset') screen = '';
      if (msg.t === 'coach') status = msg;
    });
    s.on('open', () => {
      s.send(JSON.stringify({ t: 'attach' }));
      resolve(s);
    });
  });
}
const count = (needle: string) => screen.split(needle).length - 1;

before(async () => {
  initGym();
  const dir = newProblem('double-it', 'math-basics', 1);
  problem = path.basename(dir);
  const w = (f: string, s: string) => fs.writeFileSync(path.join(dir, f), s);
  w('problem.md', 'Print twice the number.\n');
  fs.rmSync(path.join(dir, 'approach.md'));
  writeJson(path.join(dir, 'meta.json'), { ...JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')), why: 'Warm-up.' });
  w('ref/solution.cpp', '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    long long x;\n    cin >> x;\n    cout << 2 * x << "\\n";\n    return 0;\n}\n');
  ['sample-1', 'sample-2', '01-min', '02-a', '03-b', '04-c', '05-d', '06-e', '07-f', '08-max'].forEach((n, i) => w(`tests/${n}.in`, `${i * 7}\n`));
  await buildProblem(problem);
  writeJson(P.config(), { ...DEFAULT_CONFIG, coachCommand: process.execPath, coachArgs: [path.join(APP_DIR, 'test', 'fixtures', 'stub-coach.js')] });

  server = spawn(process.execPath, [path.join(APP_DIR, 'dist', 'server', 'index.js')], {
    env: {
      ...process.env, GYM_DIR, GYM_PORT: String(PORT), STUB_START_DELAY: '1200', GYM_COACH_WAIT_MS: '20000',
      ANTHROPIC_API_KEY: 'sk-ant-should-not-leak', ANTHROPIC_AUTH_TOKEN: 'tok-should-not-leak', CLAUDECODE: '1',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const token = await new Promise<string>((resolve, reject) => {
    server.stdout!.on('data', (d: Buffer) => {
      const m = /token=([a-f0-9]+)/.exec(d.toString());
      if (m) resolve(m[1]);
    });
    server.on('exit', (c) => reject(new Error(`server exited ${c}`)));
  });
  const r = await fetch(`${BASE}/?token=${token}`, { redirect: 'manual' });
  cookie = r.headers.get('set-cookie')!.split(';')[0];
  ws = await connect();
});

after(() => {
  ws?.close();
  server?.kill();
});

test('the coach starts once the pane has reported its size, and at that size', async () => {
  await until('the first status message', () => status.available !== undefined);
  assert.ok(!screen.includes('STUB READY'), 'not started before a size is known');
  assert.equal(status.running, true, 'waiting for the size shows as starting, not as "not running"');
  assert.equal(status.ready, false);
  ws.send(JSON.stringify({ t: 'resize', cols: 77, rows: 21 }));
  await until('stub start', () => /SIZE=\d+x\d+/.test(screen));
  assert.match(screen, /SIZE=77x21/);
  assert.doesNotMatch(screen, /SIZE=100x30/, 'never ran at the default size');
});

test('a request made before the coach is ready waits (never typed into a startup dialog)', async () => {
  await until('stub start', () => screen.includes('STUB READY'));
  assert.equal(status.ready, false);
  await post('/api/coach/hint');
  assert.deepEqual(status.pending ?? (await post('/api/coach/hint')).pending, ['hint']);
  await until('hint delivered', () => screen.includes('DONE: /gym-hint'));
  assert.ok(screen.indexOf('IDLE-MARKED') < screen.indexOf('GOT: /gym-hint'), 'delivered only after the ready signal');
  assert.equal(count('GOT: /gym-hint'), 1, 'one pending request per kind');
});

test('coach process: cwd, environment, greeting on the first launch of the day', async () => {
  assert.match(screen, new RegExp(`CWD=${fs.realpathSync(GYM_DIR).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.match(screen, /APIKEY=absent AUTHTOKEN=absent CLAUDECODE=absent/);
  assert.match(screen, /TERM=xterm-256color COLORTERM=truecolor/);
  assert.ok(screen.includes(`PATH0=${path.join(GYM_DIR, 'bin')}`));
  assert.match(screen, /STUB READY args=\["Greet me in at most three lines/);
});

test('typing in the pane reaches the coach; resize reaches the pty', async () => {
  await until('idle', () => status.ready && !status.busy);
  ws.send(JSON.stringify({ t: 'resize', cols: 91, rows: 27 }));
  await until('resize', () => screen.includes('SIZE=91x27'));
  ws.send(JSON.stringify({ t: 'input', d: 'what problem am I on?' }));
  ws.send(JSON.stringify({ t: 'input', d: '\r' }));
  await until('typed line', () => screen.includes('DONE: what problem am I on?'));
  await until('idle', () => !status.busy);
});

test('Submit asks for a review, and the hook context carries the new submission', async () => {
  await post(`/api/open/${problem}`);
  const r = await post(`/api/submit/${problem}`, { code: '#include <bits/stdc++.h>\nusing namespace std;\nint main() {\n    cout << 1 << endl;\n    return 0;\n}\n' });
  assert.equal(r.verdict, 'WA');
  await until('review request', () => screen.includes(`DONE: /gym-review ${r.n}`));
  assert.match(screen, new RegExp(`CTX: \\[gym\\] On screen: ${problem}`));
  assert.match(screen, new RegExp(`CTX: \\[gym\\] New submission #${r.n} on ${problem}: WA, passed \\d+/10`));
  await until('idle', () => !status.busy);
});

test('requests while the coach is working are queued and sent when it goes idle', async () => {
  await post('/api/coach/new', { topic: 'binary-search', level: 2 });
  await sleep(100);
  await post('/api/coach/review', { n: 1 });
  await post('/api/coach/review'); // replaces the pending review: one per kind
  const s = await post('/api/coach/hint');
  assert.equal(s.busy, true);
  assert.deepEqual(s.pending.sort(), ['hint', 'review']);
  await until('all delivered', () => screen.includes('DONE: /gym-hint\r\n') && count('DONE: /gym-hint') === 2 && screen.includes('DONE: /gym-review\r\n'), 15000);
  assert.ok(screen.includes('GOT: /gym-new binary-search 2'));
  assert.equal(count('GOT: /gym-review 1\r\n'), 1, 'the replaced review request was not sent'); // only the one from Submit
  // each message arrived whole, after the previous one finished
  const order = [...screen.matchAll(/(GOT|DONE): (\/gym-[^\r]*)/g)].map((m) => `${m[1]} ${m[2]}`).slice(-6);
  assert.deepEqual(order, ['GOT /gym-new binary-search 2', 'DONE /gym-new binary-search 2', 'GOT /gym-review', 'DONE /gym-review', 'GOT /gym-hint', 'DONE /gym-hint']);
  await until('idle', () => !status.busy && !status.pending.length);
});

test('a reload re-attaches and replays the screen', async () => {
  const before2 = screen;
  ws.close();
  screen = '';
  ws = await connect();
  await until('replay', () => screen.length > 0);
  assert.equal(screen, before2.slice(-screen.length));
  assert.ok(screen.includes('DONE: what problem am I on?'));
});

test('Restart starts a fresh session without a second greeting; Resume passes --continue', async () => {
  await post('/api/coach/restart');
  await until('fresh start', () => count('STUB READY') === 1 && !screen.includes('DONE:'));
  assert.match(screen, /STUB READY args=\[\]/, 'no greeting twice in a day, no --continue');
  await until('ready', () => status.ready);
  await post('/api/coach/resume');
  await until('resumed', () => /STUB READY args=\["--continue"\]/.test(screen));
});

test('Review toggle off: Submit does not ask the coach', async () => {
  await until('ready', () => status.ready && !status.busy);
  await post('/api/settings', { coachReviews: false });
  const r = await post(`/api/submit/${problem}`, { code: 'int main() { return 0; }\n' });
  await sleep(1500);
  assert.ok(!screen.includes(`/gym-review ${r.n}`));
  assert.equal(JSON.parse(fs.readFileSync(P.config(), 'utf8')).coachReviews, false);
});
