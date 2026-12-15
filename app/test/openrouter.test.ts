import { TEST_CONFIG_HOME } from './env';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { initGym } from '../launcher/init';
import { coachEnv } from '../server/coach';
import { agentLaunch } from '../shared/agent';
import { keyFile, keyHint, readOpenRouterKey, saveOpenRouterKey } from '../shared/openrouter';
import { checkSetup, saveSetup, setupInfo } from '../shared/setup';
import { DEFAULT_CONFIG, GYM_DIR, P, loadConfig, writeJson } from '../shared/store';

const KEY = 'sk-or-v1-' + 'ab12'.repeat(16); // made up, the shape of a real one

/** Every file under `dir` that holds `text`. */
function holding(dir: string, text: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) {
    const f = path.join(e.parentPath, e.name);
    if (e.isFile() && fs.readFileSync(f, 'utf8').includes(text)) out.push(f);
  }
  return out;
}

test('openrouter: the key is saved once, mode 600 in a 700 folder outside the gym, and only its last four go to the window', () => {
  initGym();
  writeJson(P.config(), { ...DEFAULT_CONFIG, setupDone: true, profile: { name: '' } });
  assert.equal(readOpenRouterKey(), null);
  assert.deepEqual(keyHint(), { set: false, hint: '' });

  const a = checkSetup({ agent: 'claude', openrouterKey: `  ${KEY}\n`, openrouterModel: '~anthropic/claude-sonnet-latest' }, '');
  saveSetup(a);
  assert.equal(readOpenRouterKey(), KEY);
  assert.ok(keyFile().startsWith(TEST_CONFIG_HOME), 'under XDG_CONFIG_HOME, never in the gym or the app');
  assert.equal(fs.statSync(keyFile()).mode & 0o777, 0o600);
  assert.equal(fs.statSync(path.dirname(keyFile())).mode & 0o777, 0o700);
  assert.deepEqual(holding(GYM_DIR, KEY), [], 'no file of the gym holds the key');
  assert.deepEqual(holding(path.join(__dirname, '..', '..', 'shared'), KEY), []);

  const info = setupInfo('');
  assert.deepEqual(info.openrouter, { set: true, hint: `…${KEY.slice(-4)}` });
  assert.ok(!JSON.stringify(info).includes(KEY.slice(0, -4)), 'the window never gets the key');
  assert.equal(loadConfig().openrouterModel, '~anthropic/claude-sonnet-latest');

  // a save without a key keeps it; Remove deletes it
  saveSetup(checkSetup({ agent: 'claude', openrouterKey: '', openrouterModel: '' }, ''));
  assert.equal(readOpenRouterKey(), KEY);
  saveSetup(checkSetup({ agent: 'claude', openrouterRemove: true }, ''));
  assert.equal(readOpenRouterKey(), null);
  assert.equal(fs.existsSync(keyFile()), false);
});

test('openrouter: a wrong key or model is refused, and the message never repeats the key', () => {
  for (const bad of ['sk-ant-api03-' + 'x'.repeat(40), 'sk-or-short', `${KEY}"; rm -rf ~`, 'hello']) {
    assert.throws(() => checkSetup({ agent: 'claude', openrouterKey: bad }, ''), (e: Error) => /not an OpenRouter key/.test(e.message) && !e.message.includes(bad));
  }
  assert.throws(() => saveOpenRouterKey('not-a-key'), /not an OpenRouter key/);
  for (const bad of ['gpt-5', 'openai/gpt"5', 'a/b c', 'x/' + 'y'.repeat(120)]) {
    assert.throws(() => checkSetup({ agent: 'codex', openrouterModel: bad }, ''), /OpenRouter model/, bad);
  }
  for (const ok of ['openai/gpt-5', '~anthropic/claude-sonnet-latest', 'deepseek/deepseek-chat-v3.1:free', '~anthropic/claude-opus-latest[1m]']) {
    assert.equal(checkSetup({ agent: 'codex', openrouterModel: ok }, '').openrouterModel, ok);
  }
});

test('openrouter: with a key, Claude Code and Codex get OpenRouter; without one, nothing changes', () => {
  writeJson(P.config(), { ...DEFAULT_CONFIG, setupDone: true, profile: { name: '' }, agent: 'codex' });
  const plain = coachEnv();
  assert.equal(plain.ANTHROPIC_BASE_URL, process.env.ANTHROPIC_BASE_URL);
  assert.equal(plain.OPENROUTER_API_KEY, process.env.OPENROUTER_API_KEY);
  assert.deepEqual(agentLaunch(loadConfig(), false).args, ['-c', 'check_for_update_on_startup=false']);

  saveOpenRouterKey(KEY);
  const env = coachEnv();
  assert.equal(env.ANTHROPIC_BASE_URL, 'https://openrouter.ai/api');
  assert.equal(env.ANTHROPIC_AUTH_TOKEN, KEY);
  assert.equal(env.ANTHROPIC_API_KEY, '', 'empty, as OpenRouter says, so no other key wins');
  assert.equal(env.OPENROUTER_API_KEY, KEY);
  assert.equal(env.ANTHROPIC_MODEL, undefined, 'no model: the agent default');

  const codex = agentLaunch({ ...loadConfig(), openrouterModel: 'openai/gpt-5' }, true).args;
  assert.ok(codex.includes('model_provider="openrouter"') && codex.includes('model="openai/gpt-5"'));
  assert.ok(codex.includes('model_providers.openrouter.env_key="OPENROUTER_API_KEY"'));
  assert.ok(!codex.join(' ').includes(KEY), 'the key goes in the environment, never on the command line');
  assert.deepEqual(agentLaunch({ ...loadConfig(), agent: 'gemini' }, true).args, [], 'Gemini CLI has no OpenRouter setting');

  writeJson(P.config(), { ...loadConfig(), openrouterModel: '~anthropic/claude-sonnet-latest' });
  assert.equal(coachEnv().ANTHROPIC_MODEL, '~anthropic/claude-sonnet-latest');
  saveOpenRouterKey(null);
});
