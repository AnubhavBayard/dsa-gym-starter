// First run: who the gym is for, which outside platforms to read, which agent runs in the dock. One screen, once per
// gym; the answers live in config.json (`setupDone`, `profile`, `platforms`, `agent`, `agentCommand`).
import { AGENTS, isAgentId, onPath, splitArgv } from './agent';
import { KEY_SHAPE, MODEL_SHAPE, keyHint, saveOpenRouterKey } from './openrouter';
import { PLATFORMS } from './outside';
import { phoneFiles, repoSlug } from './updates';
import { loadConfig, P, readJson, writeJson, type AgentId } from './store';

const HANDLE = /^[\w.\-@]{1,64}$/;

const patch = (change: object) => writeJson(P.config(), { ...readJson<object>(P.config(), {}), ...change });

/**
 * On every start: a gym an older version marked as set up without asking (no `profile` in config.json; the answers
 * always write one) gets the first-run screen after all, filled in with what it already has.
 * The owner, 2026-12-13: a friend updated and "the app didn't asked any of his username or ... claude or codex or gemini".
 */
export function reopenUnansweredSetup(): boolean {
  const raw = readJson<any>(P.config(), {});
  if (raw.setupDone !== true || 'profile' in raw) return false;
  patch({ setupDone: false });
  return true;
}

/** `openrouterKey`: a new key, null to delete the saved one, undefined to leave it as it is. */
export interface SetupAnswers {
  name: string; platforms: Record<string, string>; agent: AgentId; agentCommand: string;
  openrouterKey?: string | null; openrouterModel: string;
}

/** Checks what the screen sent; throws a message fit for the screen. A platform with no handle is left out (not linked). */
export function checkSetup(body: any, pathVar: string): SetupAnswers {
  const name = String(body?.name ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (name.length > 60) throw new Error('The name is longer than 60 characters');
  const platforms: Record<string, string> = {};
  for (const { id, name: label } of PLATFORMS) {
    const raw = body?.platforms?.[id];
    let handle = typeof raw === 'string' ? raw.trim() : '';
    if (!handle) continue;
    // A pasted profile link (codeforces.com/profile/<handle>/, leetcode.com/u/<handle>/...) gives the handle in it; any other link is refused below.
    handle = /^(?:https?:\/\/)?(?:[\w-]+\.)+[a-z]+\/(?:profile|u|users)\/([^/?#]+)/i.exec(handle)?.[1] ?? handle;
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
  // The key is never put in a message: a mistyped one must not land in a toast or a log.
  let openrouterKey: string | null | undefined;
  if (body?.openrouterRemove === true) openrouterKey = null;
  else {
    const key = typeof body?.openrouterKey === 'string' ? body.openrouterKey.trim() : '';
    if (key && !KEY_SHAPE.test(key)) throw new Error('OpenRouter key: that is not an OpenRouter key (they start with sk-or-)');
    if (key) openrouterKey = key;
  }
  const openrouterModel = String(body?.openrouterModel ?? '').trim();
  if (openrouterModel && !MODEL_SHAPE.test(openrouterModel)) throw new Error('OpenRouter model: a slug such as openai/gpt-5 or ~anthropic/claude-sonnet-latest');
  return { name, platforms, agent: body.agent, agentCommand, openrouterModel, ...(openrouterKey !== undefined && { openrouterKey }) };
}

/** Writes the answers and marks the gym set up. A handle left out is removed from config.json. */
export function saveSetup(a: SetupAnswers): void {
  if (a.openrouterKey !== undefined) saveOpenRouterKey(a.openrouterKey);
  patch({ setupDone: true, profile: { name: a.name }, platforms: a.platforms, agent: a.agent, agentCommand: a.agentCommand, openrouterModel: a.openrouterModel });
}

/** What the screen needs: the answers so far, the platforms the app reads, and which agents are installed. */
export function setupInfo(pathVar: string) {
  const c = loadConfig();
  return {
    done: c.setupDone,
    name: c.profile.name,
    agent: c.agent,
    agentCommand: c.agentCommand,
    openrouter: keyHint(), // never the key itself
    openrouterModel: c.openrouterModel,
    phoneUrl: repoSlug() ? `https://github.com/${repoSlug()}/releases/latest` : null, // the phone app's page, when its files are not known
    phoneFiles: phoneFiles(),
    platforms: PLATFORMS.map(({ id, name }) => ({ id, name, handle: typeof c.platforms[id] === 'string' ? c.platforms[id] : '' })),
    agents: AGENTS.map((a) => ({
      id: a.id,
      name: a.name,
      installed: a.command ? !!(a.id === 'claude' && c.paths.claude ? onPath(c.paths.claude, pathVar) : onPath(a.command, pathVar)) : null,
      install: a.install || null,
      note: a.note ?? null,
    })),
  };
}

/** The first message the new agent gets: the rest of the setup is a conversation, in the agent's own words. */
export function firstSessionText(name: string): string {
  return `I just installed DSA Gym and finished its setup screen.${name ? ` My name is ${name}.` : ''} Read CLAUDE.md, then ask me, one question at a time, my level and the language I like to be taught in. Write my answers into learnings.md (line 1 must read "# Learnings — <my name>"), then run gym check-learnings.`;
}
