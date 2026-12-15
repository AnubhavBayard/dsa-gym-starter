// Updates: a newer GitHub release of this app shows a card in the window, and Install updates the app folder in place.
// The version is package.json `version`; the releases are those of the repo in package.json `repository`, tags vX.Y.Z.
// The server asks GitHub's public API (no login) at start and every 6 hours; nothing is asked under GYM_NO_SYNC unless
// GYM_UPDATE_URL points somewhere else (tests: a data: URL). Network errors, a missing release and rate limits are quiet.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { APP_DIR } from './store';

/** apk, ipa: the phone app's files in that release, '' when it has none */
export interface Release { version: string; tag: string; notes: string; url: string; apk: string; ipa: string }
export interface InstallState {
  running: boolean;
  step: string; // what is being done now, or the step that failed
  lines: string[]; // the last lines of output
  done?: 'ok' | 'failed' | 'refused';
  message?: string; // plain words for a refusal or a failure
}

const SIX_HOURS = 6 * 3600 * 1000;
const TAG = /^v\d+\.\d+\.\d+$/;

function pkg(dir = APP_DIR): { version?: string; repository?: string | { url?: string } } {
  return JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
}
export const appVersion = (dir = APP_DIR) => String(pkg(dir).version ?? '0.0.0');

/** "owner/name" from package.json `repository` ("github:owner/name", a GitHub URL, or { url }), else null. */
export function repoSlug(dir = APP_DIR): string | null {
  const r = pkg(dir).repository;
  const s = typeof r === 'string' ? r : r?.url ?? '';
  return /^(?:github:|(?:git\+)?https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(s)?.[1] ?? null;
}

/** Compares "1.2.3" with "v1.10.0": -1, 0 or 1. A missing or non-numeric part counts as 0. */
export function compareVersions(a: string, b: string): number {
  const p = (v: string) => v.replace(/^v/, '').split('.').slice(0, 3).map((n) => parseInt(n, 10) || 0);
  const [x, y] = [p(a), p(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0) ? -1 : 1;
  return 0;
}

let latest: Release | null = null;
let install: InstallState = { running: false, step: '', lines: [] };

/** Reads the latest release. Keeps the last good answer on any failure. */
export async function checkForUpdate(): Promise<Release | null> {
  const slug = repoSlug();
  const url = process.env.GYM_UPDATE_URL || (slug ? `https://api.github.com/repos/${slug}/releases/latest` : '');
  if (!url) return latest;
  try {
    const r = await fetch(url, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'dsa-gym' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return latest; // 404: no release yet; 403/429: rate limited
    const j: any = await r.json();
    const tag = String(j?.tag_name ?? '');
    if (!TAG.test(tag)) return latest; // only vX.Y.Z goes near git
    const file = (ext: string) => {
      const u = String((Array.isArray(j.assets) ? j.assets : []).find((a: any) => String(a?.name).endsWith(ext))?.browser_download_url);
      return /^(https:\/\/|data:)/.test(u) ? u : ''; // data: in tests
    };
    latest = { version: tag.slice(1), tag, notes: String(j.body ?? '').slice(0, 2000), url: /^https:\/\//.test(j.html_url) ? j.html_url : '', apk: file('.apk'), ipa: file('.ipa') };
  } catch {
    /* offline or a bad answer: try again at the next check */
  }
  return latest;
}

export function startUpdateChecks(): void {
  if (process.env.GYM_NO_SYNC === '1' && !process.env.GYM_UPDATE_URL) return;
  void checkForUpdate();
  setInterval(() => void checkForUpdate(), SIX_HOURS).unref();
}

/** What the window gets: the release only when it is newer than this app (on an equal or older one nothing shows). */
export function updateState() {
  const current = appVersion();
  // after a good install package.json already names the new version: keep the card until the restart, to say so
  const show = latest && (compareVersions(latest.version, current) > 0 || install.done === 'ok');
  return { current, latest: show ? latest : null, install };
}

/** The phone app's files in the latest release, newer than this app or not; '' until the release was read. */
export const phoneFiles = () => ({ version: latest?.version ?? '', apk: latest?.apk ?? '', ipa: latest?.ipa ?? '' });

/** True while an install runs: the server must not restart on the half-built app (server/index.ts watchForUpdate). */
export const updateBusy = () => install.running;

// ---- install ----------------------------------------------------------------

class Refused extends Error {}

/** Runs one command in `dir`; resolves with its output, rejects with the output's tail on a non-zero exit. */
function run(dir: string, cmd: string, args: string[], out: (line: string) => void): Promise<string> {
  // npm sits beside this node (nvm); a server started from the desktop launcher may not have it on PATH
  const bin = path.dirname(process.execPath);
  const file = cmd === 'npm' && fs.existsSync(path.join(bin, 'npm')) ? path.join(bin, 'npm') : cmd;
  return new Promise((resolve, reject) => {
    const p = spawn(file, args, { cwd: dir, env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` } });
    let all = '';
    const take = (b: Buffer) => {
      all += b;
      for (const l of b.toString().split(/\r?\n/)) if (l.trim()) out(l.slice(0, 300));
    };
    p.stdout.on('data', take);
    p.stderr.on('data', take);
    p.on('error', (e) => reject(new Error(`${cmd}: ${e.message}`)));
    p.on('close', (code) => (code === 0 ? resolve(all) : reject(new Error(`${cmd} ${args.join(' ')} exited with ${code}`))));
  });
}

/**
 * Brings the git clone in `dir` to `tag`: refuses when it is not a clone or has changed files, fetches, fast-forwards,
 * runs `npm ci` only when package-lock.json changed, then `npm run build`. Any failure puts the old commit back (and
 * installs and builds it again where that step had run). The running server then restarts on the new build by itself.
 */
export async function installUpdate(dir: string, tag: string, onChange: (s: InstallState) => void = () => {}): Promise<InstallState> {
  if (!TAG.test(tag)) throw new Error(`not a release tag: ${tag}`);
  const s: InstallState = { running: true, step: 'Checking the app folder', lines: [] };
  const show = () => onChange({ ...s, lines: [...s.lines] });
  const out = (l: string) => { s.lines = [...s.lines, l].slice(-12); show(); };
  const step = (name: string) => { s.step = name; show(); };
  const git = (...a: string[]) => run(dir, 'git', a, out);
  let old = '';
  let ranCi = false;
  let ranBuild = false;
  show();
  try {
    try {
      if ((await run(dir, 'git', ['rev-parse', '--is-inside-work-tree'], () => {})).trim() !== 'true') throw new Error();
    } catch {
      throw new Refused('This copy of DSA Gym was not installed with git clone, so it cannot update itself. Download the new version from the release page.');
    }
    // tracked files only: node_modules, dist and gym/ are untracked and never block a fast-forward
    const changed = (await run(dir, 'git', ['status', '--porcelain', '--untracked-files=no'], () => {})).trim();
    if (changed) throw new Refused(`You have changed files in the app folder (${changed.split('\n').length}). Commit or undo them, then press Install again.`);
    old = (await run(dir, 'git', ['rev-parse', 'HEAD'], () => {})).trim();
    step('Downloading');
    await git('fetch', '--tags');
    step('Updating the files');
    await git('merge', '--ff-only', tag);
    const lockChanged = await run(dir, 'git', ['diff', '--quiet', old, 'HEAD', '--', 'package-lock.json'], () => {}).then(() => false, () => true);
    if (lockChanged) {
      step('Installing packages');
      ranCi = true;
      await run(dir, 'npm', ['ci'], out);
    }
    step('Building');
    ranBuild = true;
    await run(dir, 'npm', ['run', 'build'], out);
    Object.assign(s, { running: false, done: 'ok', step: 'Installed', message: 'DSA Gym restarts on the new version when the coach is idle.' });
  } catch (e: any) {
    if (e instanceof Refused) {
      Object.assign(s, { running: false, done: 'refused', message: e.message });
    } else {
      const failed = s.step;
      out(e.message);
      let back = '';
      if (old) {
        try {
          step('Putting the old version back');
          await git('reset', '--hard', old); // safe: the tree was clean before, so only this install's changes go
          if (ranCi) await run(dir, 'npm', ['ci'], out);
          if (ranBuild) await run(dir, 'npm', ['run', 'build'], out);
          back = ' The old version is back.';
        } catch (e2: any) {
          out(e2.message);
          back = ` Putting the old version back failed too: run git reset --hard ${old.slice(0, 12)} and npm run build in the app folder.`;
        }
      }
      Object.assign(s, { running: false, done: 'failed', step: failed, message: `"${failed}" failed.${back}` });
    }
  }
  show();
  return s;
}

/** Starts an install of the newer release in the background; the window polls GET /api/update for its progress. */
function startInstall() {
  const { latest: rel } = updateState();
  if (!rel) throw new Error('there is no newer version');
  if (install.running) return updateState();
  install = { running: true, step: 'Starting', lines: [] };
  // GYM_UPDATE_DIR: tests update a scratch clone, never the app they run from
  void installUpdate(process.env.GYM_UPDATE_DIR || APP_DIR, rel.tag, (s) => { install = s; });
  return updateState();
}

export const updateRoutes: [string, RegExp, (m: RegExpExecArray, body: any) => unknown][] = [
  ['GET', /^\/api\/update$/, () => updateState()],
  ['POST', /^\/api\/update\/install$/, () => startInstall()],
  // Settings' "Check for updates": read the latest release now. A server under test (GYM_NO_SYNC) asks nothing, as at start
  ['POST', /^\/api\/update\/check$/, async () => {
    if (process.env.GYM_NO_SYNC !== '1' || process.env.GYM_UPDATE_URL) await checkForUpdate();
    return updateState();
  }],
];
