import './env';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { appVersion, checkForUpdate, compareVersions, installUpdate, phoneFiles, repoSlug, updateState } from '../shared/updates';

test('versions compare part by part, as numbers', () => {
  assert.equal(compareVersions('0.1.0', '0.1.0'), 0);
  assert.equal(compareVersions('v0.1.1', '0.1.0'), 1);
  assert.equal(compareVersions('0.9.0', '0.10.0'), -1);
  assert.equal(compareVersions('1.0', '1.0.0'), 0);
  assert.equal(compareVersions('2.0.0', '10.0.0'), -1);
});

test('the repo comes from package.json repository in its usual shapes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-upd-pkg-'));
  const slug = (repository: unknown) => {
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '1.2.3', repository }));
    return repoSlug(dir);
  };
  assert.equal(slug('github:someone/some-app'), 'someone/some-app');
  assert.equal(slug({ url: 'git+https://github.com/someone/some-app.git' }), 'someone/some-app');
  assert.equal(slug('https://gitlab.com/someone/x'), null);
  assert.equal(slug(undefined), null);
  assert.equal(appVersion(dir), '1.2.3');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a newer release shows; an equal or older one does not', async () => {
  const at = (tag: string) => {
    process.env.GYM_UPDATE_URL = `data:application/json,${encodeURIComponent(JSON.stringify({ tag_name: tag, body: 'notes', html_url: 'https://example.com/r' }))}`;
    return checkForUpdate();
  };
  const [major, minor, patch] = appVersion().split('.').map(Number);
  await at(`v${major}.${minor}.${patch + 1}`);
  assert.equal(updateState().latest?.version, `${major}.${minor}.${patch + 1}`);
  await at(`v${appVersion()}`);
  assert.equal(updateState().latest, null, 'equal version: no card');
  await at('v0.0.1');
  assert.equal(updateState().latest, null, 'older version: no card');
  await at('v1.2.3; rm -rf x'); // not a tag: ignored, the last good answer stays
  assert.equal(updateState().latest, null);
  delete process.env.GYM_UPDATE_URL;
});

test('the phone app\'s files come from the latest release, whatever this app\'s version; only https ones', async () => {
  const asset = (name: string, url = `https://example.com/${name}`) => ({ name, browser_download_url: url });
  const read = async (assets?: unknown) => {
    process.env.GYM_UPDATE_URL = `data:application/json,${encodeURIComponent(JSON.stringify({ tag_name: 'v0.0.2', assets }))}`;
    await checkForUpdate();
    return phoneFiles();
  };
  assert.deepEqual(await read([asset('notes.txt'), asset('a.apk'), asset('a.ipa')]), { version: '0.0.2', apk: 'https://example.com/a.apk', ipa: 'https://example.com/a.ipa' });
  assert.deepEqual(await read([asset('a.apk', 'http://example.com/a.apk'), asset('a.ipa', 'javascript:alert(1)')]), { version: '0.0.2', apk: '', ipa: '' });
  assert.deepEqual(await read(), { version: '0.0.2', apk: '', ipa: '' }, 'a release with no files');
  delete process.env.GYM_UPDATE_URL;
});

// A remote with three tags and a clone at the first: v0.2.0 builds, v0.3.0's build fails.
function repos() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-upd-git-'));
  const origin = path.join(root, 'origin');
  const clone = path.join(root, 'clone');
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...a], { cwd, encoding: 'utf8' }).trim();
  const release = (version: string, build: string) => {
    fs.writeFileSync(path.join(origin, 'package.json'), JSON.stringify({ name: 'x', version, scripts: { build } }));
    git(origin, 'add', '-A');
    git(origin, 'commit', '-qm', version);
    git(origin, 'tag', `v${version}`);
  };
  fs.mkdirSync(origin);
  git(origin, 'init', '-q');
  fs.writeFileSync(path.join(origin, '.gitignore'), 'built.txt\n');
  release('0.1.0', 'node -e "1"');
  git(root, 'clone', '-q', origin, clone);
  release('0.2.0', `node -e "require('fs').writeFileSync('built.txt', '0.2.0')"`);
  release('0.3.0', `node -e "console.log('broken build line'); process.exit(3)"`);
  return { root, clone, head: () => git(clone, 'rev-parse', 'HEAD'), tagAt: (t: string) => git(clone, 'rev-list', '-n1', t) };
}

test('install: refuses a folder that is not a git clone', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-upd-plain-'));
  const s = await installUpdate(dir, 'v0.2.0');
  assert.equal(s.done, 'refused');
  assert.match(s.message!, /not installed with git clone/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('install: fast-forwards to the tag and builds; refuses changed files; a failing build rolls back', async () => {
  const r = repos();
  const steps: string[] = [];
  const ok = await installUpdate(r.clone, 'v0.2.0', (s) => { if (steps.at(-1) !== s.step) steps.push(s.step); });
  assert.equal(ok.done, 'ok', JSON.stringify(ok));
  assert.equal(r.head(), r.tagAt('v0.2.0'));
  assert.equal(fs.readFileSync(path.join(r.clone, 'built.txt'), 'utf8'), '0.2.0');
  assert.deepEqual(steps, ['Checking the app folder', 'Downloading', 'Updating the files', 'Building', 'Installed'], 'no npm ci: the lock did not change');

  fs.writeFileSync(path.join(r.clone, 'package.json'), '{"changed": true}');
  const dirty = await installUpdate(r.clone, 'v0.3.0');
  assert.equal(dirty.done, 'refused');
  assert.match(dirty.message!, /changed files/);
  assert.equal(r.head(), r.tagAt('v0.2.0'), 'nothing moved');
  execFileSync('git', ['checkout', '--', 'package.json'], { cwd: r.clone });

  fs.writeFileSync(path.join(r.clone, 'untracked.txt'), 'node_modules and dist are untracked too');
  const bad = await installUpdate(r.clone, 'v0.3.0');
  assert.equal(bad.done, 'failed');
  assert.equal(bad.step, 'Building');
  assert.ok(bad.lines.some((l) => l.includes('broken build line')), bad.lines.join('\n'));
  assert.match(bad.message!, /old version is back/);
  assert.equal(r.head(), r.tagAt('v0.2.0'), 'rolled back to the old commit');
  assert.equal(JSON.parse(fs.readFileSync(path.join(r.clone, 'package.json'), 'utf8')).version, '0.2.0');
  assert.ok(fs.existsSync(path.join(r.clone, 'untracked.txt')), 'untracked files survive the rollback');
  await assert.rejects(installUpdate(r.clone, '--upload-pack=x'), /not a release tag/);
  fs.rmSync(r.root, { recursive: true, force: true });
});
