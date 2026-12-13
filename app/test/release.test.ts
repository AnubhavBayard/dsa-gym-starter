import './env';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { APP_DIR } from '../shared/store';

const release = () => import(pathToFileURL(path.join(APP_DIR, 'scripts', 'release.mjs')).href);

test('release: versions bump by part, and versionCode grows with them', async () => {
  const { nextVersion, versionCode } = await release();
  assert.equal(nextVersion('0.1.9', 'patch'), '0.1.10');
  assert.equal(nextVersion('0.1.9', 'minor'), '0.2.0');
  assert.equal(nextVersion('0.1.9', 'major'), '1.0.0');
  assert.throws(() => nextVersion('1.0', 'patch'), /not X\.Y\.Z/);
  assert.ok(versionCode('0.1.1') > versionCode('0.1.0') && versionCode('0.2.0') > versionCode('0.1.99') && versionCode('1.0.0') > versionCode('0.99.99'));
  assert.throws(() => versionCode('0.100.0'), /under 100/);
});

// Every planted string is made here at run time, so this file itself holds none of them.
test('release: the leak check catches planted personal strings and tokens, and allows the repo slug', async () => {
  const { leaksIn, leakCheck, secrets } = await release();
  const found = [
    { label: 'git email', value: ['someone', 'example.org'].join('@') },
    { label: 'handle (leetcode)', value: 'plant' + 'edhandle' },
    { label: 'name (gym learnings.md)', value: 'Plant' + 'edname' },
  ];
  const slug = `${found[1].value}/some-app`;
  const lines = [
    `mail me at ${found[0].value}`,
    `profile https://leetcode.com/u/${found[1].value.toUpperCase()}/`,
    `// ${found[2].value.toLowerCase()} asked for this`,
    ['/ho', 'me/someone/projects/x'].join(''),
    ['Personal', 'Work'].join('_'),
    `token ${['eyJ' + 'a'.repeat(12), 'eyJ' + 'b'.repeat(12), 'c'.repeat(12)].join('.')}`,
    `git clone https://github.com/${slug}.git`, // the public repo's own address: allowed
    'nothing here',
  ];
  const hits = leaksIn(lines.join('\n'), found, [slug]);
  assert.deepEqual(hits.map((h: any) => `${h.line} ${h.label}`), [
    '1 git email', '2 handle (leetcode)', '3 name (gym learnings.md)', '4 home path', '5 private folder name', '6 JWT / session token',
  ]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-leak-'));
  fs.mkdirSync(path.join(dir, 'app', 'x'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'app', 'x', 'a.ts'), `ok\n// by ${found[2].value}\n`);
  fs.writeFileSync(path.join(dir, 'clean.md'), `see github:${slug}\n`);
  assert.deepEqual(leakCheck(dir, found, [slug]), [{ file: path.join('app', 'x', 'a.ts'), label: 'name (gym learnings.md)', line: 2 }]);

  // what to look for is read from the gym: handles in config.json, the name in line 1 of learnings.md
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ platforms: { codeforces: 'cf' + 'handle1', leetcode: '' } }));
  fs.writeFileSync(path.join(dir, 'learnings.md'), `# Learnings — ${found[2].value}\n`);
  const s = secrets(dir).map((x: any) => `${x.label}=${x.value}`);
  assert.ok(s.includes(`handle (codeforces)=${'cf' + 'handle1'}`) && s.includes(`name (gym learnings.md)=${found[2].value}`), s.join(' | '));
  assert.ok(!s.some((x: string) => x.startsWith('handle (leetcode)')), 'an empty handle is not looked for');
  fs.rmSync(dir, { recursive: true, force: true });
});
