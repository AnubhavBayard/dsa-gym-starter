import './env';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { initGym } from '../launcher/init';
import { agentLaunch, onPath, plainText, splitArgv } from '../shared/agent';
import { checkSetup, firstSessionText, gymInUse, markSetupIfUsed, saveSetup, setupInfo } from '../shared/setup';
import { APP_DIR, DEFAULT_CONFIG, GYM_DIR, P, appendJsonl, loadConfig, readJson, writeJson } from '../shared/store';

test('config defaults: not set up, Claude Code, nothing linked; an old config.json gets them', () => {
  assert.equal(DEFAULT_CONFIG.setupDone, false);
  assert.equal(DEFAULT_CONFIG.agent, 'claude');
  assert.deepEqual(DEFAULT_CONFIG.platforms, {});
  writeJson(P.config(), { port: 4517, coachCommand: 'claude' }); // the shape of a gym from before the setup screen
  const c = loadConfig();
  assert.equal(c.setupDone, false);
  assert.equal(c.agent, 'claude');
  assert.deepEqual(c.profile, { name: '' });
  assert.equal(c.agentCommand, '');
});

test('a new gym is not in use and stays unmarked; each sign of use marks it set up', () => {
  initGym();
  assert.equal(fs.existsSync(path.join(GYM_DIR, 'AGENTS.md')), true, 'initGym copies the Codex file');
  assert.equal(fs.existsSync(path.join(GYM_DIR, 'GEMINI.md')), true, 'and the Gemini file');
  assert.equal(gymInUse(), false, 'the template seeds alone are not use');
  assert.equal(markSetupIfUsed(), false);
  assert.equal(loadConfig().setupDone, false);

  // handles
  writeJson(P.config(), { ...DEFAULT_CONFIG, platforms: { leetcode: 'someone' } });
  assert.equal(markSetupIfUsed(), true);
  assert.equal(loadConfig().setupDone, true);
  assert.equal(loadConfig().platforms.leetcode, 'someone', 'the flag is added, nothing else changes');
  assert.equal(markSetupIfUsed(), false, 'once');

  // blank handles are not use
  writeJson(P.config(), { ...DEFAULT_CONFIG, platforms: { leetcode: '  ' } });
  assert.equal(gymInUse(), false);

  // a submission
  appendJsonl(P.data('submissions.jsonl'), { n: 1, problem: 'p0001-find-in-sorted', verdict: 'WA' });
  assert.equal(gymInUse(), true);
  fs.rmSync(P.data('submissions.jsonl'));
  assert.equal(gymInUse(), false);

  // a problem that is not a seed
  const dir = P.problem('p0100-extra');
  fs.mkdirSync(dir, { recursive: true });
  const seed = readJson<any>(path.join(P.problem('p0001-find-in-sorted'), 'meta.json'), null);
  writeJson(path.join(dir, 'meta.json'), { ...seed, id: 'p0100-extra' });
  assert.equal(gymInUse(), true);
  assert.equal(markSetupIfUsed(), true);
  assert.ok(fs.readdirSync(path.join(APP_DIR, 'templates', 'gym', 'problems')).includes('p0001-find-in-sorted'));
});

test('agent command: Claude Code is exactly what the app always ran; the others come from the agent setting', () => {
  const base = { ...DEFAULT_CONFIG, coachCommand: 'claude', paths: { node: null, gpp: null, claude: '/opt/claude' } };
  const a = agentLaunch(base);
  assert.deepEqual(a, { command: '/opt/claude', args: DEFAULT_CONFIG.coachArgs, claude: true });
  assert.notEqual(a.args, base.coachArgs, 'a copy: the caller pushes --model onto it');
  assert.deepEqual(agentLaunch({ ...base, paths: { ...base.paths, claude: null } }).command, 'claude');
  assert.deepEqual(agentLaunch({ ...base, agent: 'codex' }), { command: 'codex', args: [], claude: false });
  assert.deepEqual(agentLaunch({ ...base, agent: 'gemini' }), { command: 'gemini', args: [], claude: false });
  assert.deepEqual(agentLaunch({ ...base, agent: 'other', agentCommand: 'aider --model "gpt 4"' }), { command: 'aider', args: ['--model', 'gpt 4'], claude: false });
  assert.throws(() => agentLaunch({ ...base, agent: 'other', agentCommand: '' }), /empty|missing/);
});

test('argv splitting: quotes and escapes like a shell, and nothing is expanded', () => {
  assert.deepEqual(splitArgv('a b  c'), ['a', 'b', 'c']);
  assert.deepEqual(splitArgv(`  tool --x="a b" 'c d' e\\ f `), ['tool', '--x=a b', 'c d', 'e f']);
  assert.deepEqual(splitArgv(`x "" y`), ['x', '', 'y'], 'an empty quoted argument stays');
  assert.deepEqual(splitArgv('x $HOME `id` ; rm | y'), ['x', '$HOME', '`id`', ';', 'rm', '|', 'y'], 'metacharacters are plain text: no shell runs this');
  assert.deepEqual(splitArgv(`it's`.replace("'", `\\'`)), [`it's`]);
  for (const bad of ['', '   ', '"open', "'open", 'x\\', 'a\nb', 'a\x00b', '""', 'x'.repeat(501)]) assert.throws(() => splitArgv(bad), Error, JSON.stringify(bad.slice(0, 20)));
});

test('slash commands become plain text for an agent without them', () => {
  assert.equal(plainText('/gym-hint'), 'Follow .claude/skills/gym-hint/SKILL.md.');
  assert.equal(plainText('/gym-review 12'), 'Follow .claude/skills/gym-review/SKILL.md. Arguments: 12');
  assert.equal(plainText('/gym-new arrays 2'), 'Follow .claude/skills/gym-new/SKILL.md. Arguments: arrays 2');
  assert.equal(plainText('/gym-teach binary search, typed'), 'Follow .claude/skills/gym-teach/SKILL.md. Arguments: binary search, typed');
  assert.equal(plainText('Give me one practice problem'), 'Give me one practice problem');
  assert.equal(plainText('why is /gym-hint here'), 'why is /gym-hint here');
  for (const s of ['gym-hint', 'gym-review', 'gym-new', 'gym-teach']) assert.ok(fs.existsSync(path.join(APP_DIR, 'templates', 'gym', '.claude', 'skills', s, 'SKILL.md')), `${s} exists in the template`);
});

test('onPath finds an executable file, not a directory or a plain file', () => {
  const bin = path.join(GYM_DIR, 'fakebin');
  fs.mkdirSync(path.join(bin, 'adir'), { recursive: true });
  fs.writeFileSync(path.join(bin, 'tool'), '#!/bin/sh\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'plain'), 'x', { mode: 0o644 });
  assert.equal(onPath('tool', `/nonexistent:${bin}`), path.join(bin, 'tool'));
  assert.equal(onPath('plain', bin), null);
  assert.equal(onPath('adir', bin), null);
  assert.equal(onPath(path.join(bin, 'tool'), ''), path.join(bin, 'tool'));
  assert.equal(onPath('missing', bin), null);
});

test('setup answers: empty handles are left out, bad ones and bad commands are refused', () => {
  const bin = path.join(GYM_DIR, 'fakebin');
  const ok = checkSetup({ name: '  Asha\n Rao ', platforms: { leetcode: ' asha_r ', codeforces: '', codechef: '   ', nope: 'x' }, agent: 'codex' }, bin);
  assert.deepEqual(ok, { name: 'Asha Rao', platforms: { leetcode: 'asha_r' }, agent: 'codex', agentCommand: '' });
  assert.deepEqual(checkSetup({ name: '', platforms: {}, agent: 'claude', agentCommand: 'ignored' }, bin).platforms, {}, 'every handle skipped is fine');
  assert.equal(checkSetup({ agent: 'claude' }, bin).agentCommand, '');
  assert.throws(() => checkSetup({ agent: 'vim' }, bin), /agent/);
  assert.throws(() => checkSetup({ agent: 'claude', name: 'x'.repeat(61) }, bin), /60/);
  assert.throws(() => checkSetup({ agent: 'claude', platforms: { leetcode: 'a b' } }, bin), /LeetCode/);
  assert.throws(() => checkSetup({ agent: 'claude', platforms: { leetcode: 'a/../b' } }, bin), /LeetCode/);
  assert.throws(() => checkSetup({ agent: 'other', agentCommand: '' }, bin), /Command/);
  assert.throws(() => checkSetup({ agent: 'other', agentCommand: 'nothing-here --x' }, bin), /not found/);
  assert.deepEqual(checkSetup({ agent: 'other', agentCommand: 'tool --flag "a b"' }, bin).agentCommand, 'tool --flag "a b"');
});

test('saving the answers marks the gym set up, drops unlinked handles, and the info lists installed agents', () => {
  writeJson(P.config(), { ...DEFAULT_CONFIG, platforms: { leetcode: 'old', codechef: 'gone' }, port: 4999 });
  saveSetup({ name: 'Asha', platforms: { leetcode: 'new' }, agent: 'gemini', agentCommand: '' });
  const c = loadConfig();
  assert.deepEqual([c.setupDone, c.profile.name, c.platforms, c.agent, c.port], [true, 'Asha', { leetcode: 'new' }, 'gemini', 4999]);
  const info = setupInfo(path.join(GYM_DIR, 'fakebin'));
  assert.deepEqual(info.agents.map((a) => [a.id, a.installed, a.install]), [
    ['claude', false, 'npm install -g @anthropic-ai/claude-code'],
    ['codex', false, 'npm install -g @openai/codex'],
    ['gemini', false, 'npm install -g @google/gemini-cli'],
    ['other', null, null],
  ]);
  assert.deepEqual(info.platforms.map((p) => p.id), ['codeforces', 'leetcode', 'codechef', 'hackerrank', 'smartinterviews']);
  assert.equal(info.platforms.find((p) => p.id === 'leetcode')!.handle, 'new');
  fs.writeFileSync(path.join(GYM_DIR, 'fakebin', 'codex'), '#!/bin/sh\n', { mode: 0o755 });
  assert.equal(setupInfo(path.join(GYM_DIR, 'fakebin')).agents[1].installed, true);
  assert.match(firstSessionText('Asha'), /My name is Asha\./);
  assert.doesNotMatch(firstSessionText(''), /My name/);
});
