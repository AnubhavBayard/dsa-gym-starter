import './env';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { initGym } from '../launcher/init';
import { compile } from '../shared/judge';
import { APP_DIR, DEFAULT_CONFIG, GYM_DIR, P, localDay, writeJson } from '../shared/store';

const PORT = 5100 + Math.floor(Math.random() * 300);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const opened = path.join(GYM_DIR, 'browser-args.txt');
const browser = path.join(GYM_DIR, 'fake-browser.sh');
const buildFile = path.join(GYM_DIR, 'build-id.txt'); // stands in for the build on disk, so a test can "rebuild the app"
const env = { ...process.env, GYM_DIR, GYM_BROWSER: browser, GYM_NO_COACH: '1', GYM_IDLE_EXIT_MS: '5000', GYM_BUILD_FILE: buildFile, GYM_UPDATE_CHECK_MS: '150', GYM_UPDATE_QUIET_MS: '1' };
const launch = () => spawnSync(path.join(APP_DIR, 'launcher', 'gym-launch'), [], { env, encoding: 'utf8', timeout: 30000 });
const git = (...a: string[]) => execFileSync('git', a, { cwd: GYM_DIR, encoding: 'utf8' });

test('launcher: starts the server once, opens an app window, commits gym/, exits when idle', async () => {
  initGym();
  // shortcut: the server's first seed build precompiles bits/stdc++.h on its event loop (2.6 s on a laptop, more on a
  // busy CI machine), longer than this server's 5 idle seconds; warm it here. Upgrade: precompile off the event loop.
  compile('int main() {}\n');
  writeJson(P.config(), { ...DEFAULT_CONFIG, port: PORT });
  fs.writeFileSync(browser, `#!/bin/sh\necho "$@" >> "${opened}"\n`, { mode: 0o755 });
  fs.writeFileSync(buildFile, 'build-one');

  const first = launch();
  assert.equal(first.status, 0, first.stderr);
  await sleep(300);
  const url = /--app=(http:\/\/127\.0\.0\.1:\d+\/\?token=[a-f0-9]{48})/.exec(fs.readFileSync(opened, 'utf8'))![1];
  assert.ok(url.startsWith(`http://127.0.0.1:${PORT}/`));
  assert.match(fs.readFileSync(opened, 'utf8'), /--user-data-dir=\S+dsa-gym\/browser --class=dsa-gym /, 'its own profile and window class');
  const r = await fetch(url, { redirect: 'manual' });
  assert.equal(r.status, 302, 'the launch URL logs the window in');
  const cookie = r.headers.get('set-cookie')!.split(';')[0];
  assert.match(fs.readFileSync(P.data('server.log'), 'utf8'), /DSA Gym on http/);

  // the backup commit: made on start, without the token, the log or temp files
  assert.equal(git('log', '-1', '--format=%s').trim(), `progress: ${localDay(new Date())}`);
  const tracked = git('ls-files');
  assert.match(tracked, /learnings\.md/);
  assert.doesNotMatch(tracked, /\.token|server\.log|coach\.json/);
  assert.equal(git('remote').trim(), '', 'never pushed: no remote');

  // second click: the same server is reused
  const second = launch();
  assert.equal(second.status, 0, second.stderr);
  await sleep(300);
  const urls = fs.readFileSync(opened, 'utf8').trim().split('\n');
  assert.equal(urls.length, 2);
  assert.equal(urls[0], urls[1], 'same token, so the same server');
  assert.equal(fs.readFileSync(P.data('server.log'), 'utf8').split('DSA Gym on http').length - 1, 1);

  const starts = () => fs.readFileSync(P.data('server.log'), 'utf8').split('DSA Gym on http').length - 1;
  const bootNow = async () => (await fetch(`http://127.0.0.1:${PORT}/api/boot`, { headers: { cookie } })).json();
  assert.equal((await bootNow()).build, 'build-one');

  // the app is rebuilt while the server runs: it moves to the new build by itself and the window stays logged in
  fs.writeFileSync(buildFile, 'build-two');
  for (let i = 0; i < 60 && starts() < 2; i++) await sleep(100);
  assert.equal(starts(), 2, 'the server restarted itself after the update');
  await sleep(300);
  const two = await bootNow();
  assert.equal(two.build, 'build-two');
  assert.equal(two.stale, false);
  assert.match(fs.readFileSync(P.data('server.log'), 'utf8'), /DSA Gym was updated \(build build-one -> build-two\): restarting/);

  // a click when the running server is older than the build the launcher sees: the launcher has it restart
  const third = spawnSync(path.join(APP_DIR, 'launcher', 'gym-launch'), [], { env: { ...env, GYM_BUILD_ID: 'a-newer-build' }, encoding: 'utf8', timeout: 30000 });
  assert.equal(third.status, 0, third.stderr);
  await sleep(300);
  assert.equal(starts(), 3, 'the launcher replaced the older server');
  assert.equal(fs.readFileSync(opened, 'utf8').trim().split('\n')[2], urls[0], 'the token is kept through both restarts');

  // no window connected: it exits by itself and removes the token
  // (the idle window is 5 s here: every step above must finish inside it even when the machine is busy)
  assert.equal((await fetch(`http://127.0.0.1:${PORT}/api/boot`, { headers: { cookie } })).status, 200);
  await sleep(6500);
  await assert.rejects(fetch(`http://127.0.0.1:${PORT}/api/boot`, { headers: { cookie } }));
  assert.equal(fs.existsSync(P.data('.token')), false);
});
