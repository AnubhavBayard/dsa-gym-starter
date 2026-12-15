// Opens DSA Gym: reuses a running server or starts one in the background, then opens the window.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildId } from '../shared/build';
import { APP_DIR, GYM_DIR, P, loadConfig } from '../shared/store';
import { initGym } from './init';

const BROWSERS = ['google-chrome', 'brave-browser', 'microsoft-edge', 'chromium'];
const MAC = process.platform === 'darwin';
/** macOS: the same browsers are apps there, not commands on PATH. */
const MAC_BROWSERS = ['Google Chrome', 'Brave Browser', 'Microsoft Edge', 'Chromium'];

function readToken(): string {
  try {
    return fs.readFileSync(P.data('.token'), 'utf8').trim();
  } catch {
    return '';
  }
}

/** The build of the DSA Gym server that answers on the port with the token on disk: null when none does, '' for a server too old to say. */
async function runningBuild(port: number): Promise<string | null> {
  const token = readToken();
  if (!token) return null;
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/boot`, { headers: { cookie: `gym_token=${token}` }, signal: AbortSignal.timeout(1500) });
    return r.status === 200 ? String((await r.json()).build ?? '') : null;
  } catch {
    return null;
  }
}
const serverAnswers = async (port: number) => (await runningBuild(port)) !== null;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A server from before the last build would run old code under the new window. Ask it to restart
 * itself; one too old to know how is stopped, and the normal start below brings up the new build.
 */
async function replaceStaleServer(port: number): Promise<void> {
  const base = `http://127.0.0.1:${port}`;
  const r = await fetch(`${base}/api/restart`, { method: 'POST', headers: { cookie: `gym_token=${readToken()}`, origin: base, 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(3000) }).catch(() => null);
  if (r?.status === 200) {
    await sleep(600); // let the old process go
    for (let i = 0; i < 100 && !(await serverAnswers(port)); i++) await sleep(200);
    return;
  }
  // it answered /api/boot with our token, so the process listening on this port is our own server
  const pid = MAC
    ? (spawnSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8' }).stdout || '').split('\n')[0]
    : /pid=(\d+)/.exec(spawnSync('ss', ['-ltnpH', `sport = :${port}`], { encoding: 'utf8' }).stdout || '')?.[1];
  if (!pid) return;
  try {
    process.kill(Number(pid));
  } catch {
    /* already gone */
  }
  for (let i = 0; i < 50 && (await serverAnswers(port)); i++) await sleep(200);
}

function which(cmd: string): string | null {
  const r = spawnSync('sh', ['-c', `command -v ${cmd}`], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

async function main() {
  initGym();
  const port = Number(process.env.GYM_PORT) || loadConfig().port;
  const running = await runningBuild(port);
  if (running !== null && running !== buildId()) await replaceStaleServer(port);
  if (!(await serverAnswers(port))) {
    fs.rmSync(P.data('.token'), { force: true }); // a stale token from a server that died
    const log = fs.openSync(P.data('server.log'), 'a');
    spawn(process.execPath, [path.join(APP_DIR, 'dist', 'server', 'index.js'), '--launcher'], {
      cwd: APP_DIR,
      detached: true,
      stdio: ['ignore', log, log],
      env: { ...process.env, GYM_DIR },
    }).unref();
    const deadline = Date.now() + 20000;
    while (!(await serverAnswers(port))) {
      if (Date.now() > deadline) {
        console.error(`DSA Gym server did not start. See ${P.data('server.log')}`);
        process.exit(1);
      }
      await sleep(200);
    }
  }
  const url = `http://127.0.0.1:${port}/?token=${readToken()}`;
  const override = process.env.GYM_BROWSER; // tests
  const macApp = MAC && !override
    ? MAC_BROWSERS.flatMap((n) => ['/Applications', path.join(os.homedir(), 'Applications')].map((d) => path.join(d, `${n}.app`))).find((a) => fs.existsSync(a))
    : undefined;
  const browser = override || macApp || BROWSERS.map(which).find(Boolean);
  // Its own profile and window class make DSA Gym an app of its own in the dock: no tabs, no extensions,
  // no prompts from his everyday browser. The size applies to the first launch; Chrome remembers it after.
  const profile = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'dsa-gym', 'browser');
  const first = !fs.existsSync(profile);
  const args = browser
    ? [`--app=${url}`, `--user-data-dir=${profile}`, '--class=dsa-gym', '--no-first-run', '--no-default-browser-check', ...(first ? ['--window-size=1440,900'] : [])]
    : [url];
  // macOS: `open -n` starts the browser app with these arguments even while it already runs (plain `open` would drop them)
  if (macApp) spawn('open', ['-n', '-a', macApp, '--args', ...args], { detached: true, stdio: 'ignore' }).unref();
  else spawn(browser || (MAC ? 'open' : 'xdg-open'), args, { detached: true, stdio: 'ignore' }).unref();
}

main();
