// Which command-line agent runs in the coach dock: Claude Code (the default), Codex, Gemini CLI, or any command.
import fs from 'node:fs';
import path from 'node:path';
import type { AgentId, Config } from './store';
import { codexOpenRouterArgs } from './openrouter';

/** `pkg`: the npm package (each name checked with `npm view <pkg> version`, 2026-12-13). */
export const AGENTS: readonly { id: AgentId; name: string; command: string; pkg: string }[] = [
  { id: 'claude', name: 'Claude Code', command: 'claude', pkg: '@anthropic-ai/claude-code' },
  { id: 'codex', name: 'Codex', command: 'codex', pkg: '@openai/codex' },
  { id: 'gemini', name: 'Gemini CLI', command: 'gemini', pkg: '@google/gemini-cli' },
  { id: 'other', name: 'Other', command: '', pkg: '' },
];
export const isAgentId = (x: unknown): x is AgentId => AGENTS.some((a) => a.id === x);

/** A command line as an argument list, the way a shell reads quotes (no expansion, no pipes: it is never run by one).
 *  Throws on an empty line, an unclosed quote, a trailing backslash or a control character. */
export function splitArgv(line: string): string[] {
  if (typeof line !== 'string' || line.length > 500) throw new Error('the command is missing or too long');
  if (/[\x00-\x08\x0a-\x1f\x7f]/.test(line)) throw new Error('the command has a control character');
  const argv: string[] = [];
  let cur = '';
  let has = false; // an empty quoted argument ("") still counts
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote === "'") {
      if (ch === "'") quote = '';
      else cur += ch;
    } else if (ch === '\\' && quote !== "'") {
      if (i + 1 >= line.length) throw new Error('the command ends with a backslash');
      cur += line[++i];
      has = true;
    } else if (quote === '"') {
      if (ch === '"') quote = '';
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      has = true;
    } else if (ch === ' ' || ch === '\t') {
      if (has || cur) argv.push(cur);
      cur = '';
      has = false;
    } else {
      cur += ch;
      has = true;
    }
  }
  if (quote) throw new Error(`the command has an unclosed ${quote}`);
  if (has || cur) argv.push(cur);
  if (!argv.length || !argv[0]) throw new Error('the command is empty');
  return argv;
}

/** What to spawn for the dock. Claude Code: exactly what the app always ran (the command and `coachArgs` of config.json;
 *  the caller adds --model, --continue and the greeting). The others run in the gym folder with their own defaults. */
export function agentLaunch(config: Pick<Config, 'agent' | 'agentCommand' | 'coachCommand' | 'coachArgs' | 'paths' | 'openrouterModel'>, openrouter = false): { command: string; args: string[]; claude: boolean } {
  if (config.agent === 'codex') return { command: 'codex', args: openrouter ? codexOpenRouterArgs(config.openrouterModel) : [], claude: false };
  if (config.agent === 'gemini') return { command: 'gemini', args: [], claude: false }; // Gemini CLI has no OpenRouter setting
  if (config.agent === 'other') {
    const [command, ...args] = splitArgv(config.agentCommand);
    return { command, args, claude: false };
  }
  return { command: config.paths.claude || config.coachCommand, args: [...config.coachArgs], claude: true };
}

/** Claude Code runs "/gym-hint" as a skill. Another agent has no slash commands: say the same in words, pointing at the
 *  skill file the gym already holds. Anything else is already plain text. */
export function plainText(text: string): string {
  const m = /^\/(gym-[a-z]+)(?:\s+([\s\S]*))?$/.exec(text);
  if (!m) return text;
  return `Follow .claude/skills/${m[1]}/SKILL.md.${m[2]?.trim() ? ` Arguments: ${m[2].trim()}` : ''}`;
}

/** The first executable called `cmd` on `pathVar` (or `cmd` itself when it has a slash), else null. */
export function onPath(cmd: string, pathVar: string): string | null {
  const ok = (f: string) => {
    try {
      return fs.statSync(f).isFile() && (fs.accessSync(f, fs.constants.X_OK), true);
    } catch {
      return false;
    }
  };
  if (cmd.includes('/')) return ok(cmd) ? cmd : null;
  for (const dir of pathVar.split(':')) if (dir && ok(path.join(dir, cmd))) return path.join(dir, cmd);
  return null;
}
