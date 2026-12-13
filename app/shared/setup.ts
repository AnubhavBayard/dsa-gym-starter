// First run: who the gym is for, which outside platforms to read, which agent runs in the dock. One screen, once per
// gym; the answers live in config.json (`setupDone`, `profile`, `platforms`, `agent`, `agentCommand`).
import fs from 'node:fs';
import path from 'node:path';
import { AGENTS, isAgentId, onPath, splitArgv } from './agent';
import { PLATFORMS } from './outside';
import { APP_DIR, loadConfig, loadSubmissions, listProblems, P, readJson, writeJson, type AgentId } from './store';

const HANDLE = /^[\w.\-@]{1,64}$/;

/** Has this gym been used already? A handle, a submission, or a problem that is not one of the template's seeds. */
export function gymInUse(): boolean {
  if (Object.values(loadConfig().platforms).some((h) => typeof h === 'string' && h.trim())) return true;
  if (loadSubmissions().length) return true;
  const seeds = new Set(fs.readdirSync(path.join(APP_DIR, 'templates', 'gym', 'problems')));
  return listProblems().some((m) => !seeds.has(m.id));
}

const patch = (change: object) => writeJson(P.config(), { ...readJson<object>(P.config(), {}), ...change });

/** On every start: a gym that was in use before the first-run screen existed is set up, so it never sees the screen. */
export function markSetupIfUsed(): boolean {
  if (loadConfig().setupDone || !gymInUse()) return false;
  patch({ setupDone: true });
  return true;
}

export interface SetupAnswers { name: string; platforms: Record<string, string>; agent: AgentId; agentCommand: string }

/** Checks what the screen sent; throws a message fit for the screen. A platform with no handle is left out (not linked). */
export function checkSetup(body: any, pathVar: string): SetupAnswers {
  const name = String(body?.name ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (name.length > 60) throw new Error('The name is longer than 60 characters');
  const platforms: Record<string, string> = {};
  for (const { id, name: label } of PLATFORMS) {
    const raw = body?.platforms?.[id];
    const handle = typeof raw === 'string' ? raw.trim() : '';
    if (!handle) continue;
    if (!HANDLE.test(handle)) throw new Error(`${label}: a handle is letters, digits and . _ - @, up to 64`);
    platforms[id] = handle;
  }
  if (!isAgentId(body?.agent)) throw new Error('Pick an agent');
  let agentCommand = '';
  if (body.agent === 'other') {
    agentCommand = String(body.agentCommand ?? '').trim();
    let argv: string[];
    try {
      argv = splitArgv(agentCommand);
    } catch (e: any) {
      throw new Error(`Command: ${e.message}`);
    }
    if (!onPath(argv[0], pathVar)) throw new Error(`Command: "${argv[0]}" was not found on this computer`);
  }
  return { name, platforms, agent: body.agent, agentCommand };
}

/** Writes the answers and marks the gym set up. A handle left out is removed from config.json. */
export function saveSetup(a: SetupAnswers): void {
  patch({ setupDone: true, profile: { name: a.name }, platforms: a.platforms, agent: a.agent, agentCommand: a.agentCommand });
}

/** What the screen needs: the answers so far, the platforms the app reads, and which agents are installed. */
export function setupInfo(pathVar: string) {
  const c = loadConfig();
  return {
    done: c.setupDone,
    name: c.profile.name,
    agent: c.agent,
    agentCommand: c.agentCommand,
    platforms: PLATFORMS.map(({ id, name }) => ({ id, name, handle: typeof c.platforms[id] === 'string' ? c.platforms[id] : '' })),
    agents: AGENTS.map((a) => ({
      id: a.id,
      name: a.name,
      installed: a.command ? !!(a.id === 'claude' && c.paths.claude ? onPath(c.paths.claude, pathVar) : onPath(a.command, pathVar)) : null,
      install: a.pkg ? `npm install -g ${a.pkg}` : null,
    })),
  };
}

/** The first message the new agent gets: the rest of the setup is a conversation, in the agent's own words. */
export function firstSessionText(name: string): string {
  return `I just installed DSA Gym and finished its setup screen.${name ? ` My name is ${name}.` : ''} Read CLAUDE.md, then ask me, one question at a time, my level and the language I like to be taught in. Write my answers into learnings.md (line 1 must read "# Learnings — <my name>"), then run gym check-learnings.`;
}
