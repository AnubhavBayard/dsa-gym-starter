// An OpenRouter API key lets Claude Code and Codex in the dock run on OpenRouter (the owner, 2026-12-13: "the open router
// api key pasting so that they can even use open router for their bots ... handle the api key's very carefully").
// The key lives in a file of its own, readable by this user only, outside gym/ (a git repo the backups commit) and outside
// the app folder (a git clone the updates move). It is never sent to the window, never logged, and never written
// anywhere else; only the dock's agents get it, in their environment (server/coach.ts).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'dsa-gym');
export const keyFile = () => path.join(dir(), 'openrouter.key');

/** An OpenRouter key: "sk-or-" then letters, digits, - and _ (theirs read "sk-or-v1-<64 hex>"). */
export const KEY_SHAPE = /^sk-or-[A-Za-z0-9_-]{16,200}$/;
/** A model slug as OpenRouter names them: "openai/gpt-...", "~anthropic/claude-sonnet-latest", "x/y:free". */
export const MODEL_SHAPE = /^~?[a-z0-9][\w.-]*\/[\w.:~[\]-]{1,100}$/;

export function readOpenRouterKey(): string | null {
  try {
    const key = fs.readFileSync(keyFile(), 'utf8').trim();
    return KEY_SHAPE.test(key) ? key : null;
  } catch {
    return null;
  }
}

/** Saves the key (mode 600 in a mode 700 folder), or deletes it when `key` is null. */
export function saveOpenRouterKey(key: string | null): void {
  if (key === null) return fs.rmSync(keyFile(), { force: true });
  if (!KEY_SHAPE.test(key)) throw new Error('not an OpenRouter key');
  fs.mkdirSync(dir(), { recursive: true, mode: 0o700 });
  fs.chmodSync(dir(), 0o700);
  const tmp = `${keyFile()}.${process.pid}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, key + '\n', { mode: 0o600, flag: 'wx' });
  fs.renameSync(tmp, keyFile());
}

/** What the window may know of the key: that it is there, and its last four characters. */
export function keyHint(): { set: boolean; hint: string } {
  const key = readOpenRouterKey();
  return key ? { set: true, hint: `…${key.slice(-4)}` } : { set: false, hint: '' };
}

/** The variables that send the dock's agents to OpenRouter (their docs, read 2026-12-13): Claude Code reads
 *  ANTHROPIC_BASE_URL and ANTHROPIC_AUTH_TOKEN with ANTHROPIC_API_KEY empty; Codex reads OPENROUTER_API_KEY. */
export function openRouterEnv(key: string, model: string): Record<string, string> {
  const env: Record<string, string> = {
    ANTHROPIC_BASE_URL: 'https://openrouter.ai/api',
    ANTHROPIC_AUTH_TOKEN: key,
    ANTHROPIC_API_KEY: '',
    OPENROUTER_API_KEY: key,
  };
  if (model) env.ANTHROPIC_MODEL = model;
  return env;
}

/** Codex's settings for OpenRouter, as -c overrides (its config.toml keys; the key itself comes from the environment). */
export function codexOpenRouterArgs(model: string): string[] {
  return [
    '-c', 'model_provider="openrouter"',
    '-c', 'model_providers.openrouter.name="openrouter"',
    '-c', 'model_providers.openrouter.base_url="https://openrouter.ai/api/v1"',
    '-c', 'model_providers.openrouter.env_key="OPENROUTER_API_KEY"',
    '-c', `model="${model || '~openai/gpt-sol-latest'}"`,
  ];
}
