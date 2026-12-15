// Creates gym/ from app/templates/gym. Never overwrites a file that already exists, so it is safe
// to run again after an app update: it only adds what is missing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildProblem } from '../shared/problems';
import { APP_DIR, DEFAULT_CONFIG, GYM_DIR, NEW_GYM_AGENT, P, listProblems, writeJson } from '../shared/store';

export function initGym(): string[] {
  const src = path.join(APP_DIR, 'templates', 'gym');
  const added: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(path.join(src, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (!fs.existsSync(path.join(GYM_DIR, rel))) {
        fs.mkdirSync(path.dirname(path.join(GYM_DIR, rel)), { recursive: true });
        fs.copyFileSync(path.join(src, rel), path.join(GYM_DIR, rel)); // keeps the executable bit
        added.push(rel);
      }
    }
  };
  walk('.');
  if (!fs.existsSync(P.config())) {
    writeJson(P.config(), { ...DEFAULT_CONFIG, agent: NEW_GYM_AGENT });
    added.push('config.json');
  }
  for (const d of ['problems', 'workspace', 'notes', 'data/submissions']) fs.mkdirSync(path.join(GYM_DIR, d), { recursive: true });
  // The coach skips the user's global skills, except graphify when it is installed. Link it in.
  const graphify = path.join(os.homedir(), '.claude', 'skills', 'graphify');
  const link = path.join(GYM_DIR, '.claude', 'skills', 'graphify');
  if (fs.existsSync(path.join(graphify, 'SKILL.md')) && !fs.lstatSync(link, { throwIfNoEntry: false })) {
    fs.symlinkSync(graphify, link);
    added.push('.claude/skills/graphify');
  }
  if (!fs.existsSync(path.join(GYM_DIR, '.git'))) {
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: GYM_DIR });
    added.push('.git');
  }
  return added;
}

/** Seed problems ship as drafts without generated tests; build them through the normal pipeline. */
export async function buildSeedProblems(): Promise<string[]> {
  const seeds = fs.readdirSync(path.join(APP_DIR, 'templates', 'gym', 'problems'));
  const built: string[] = [];
  for (const m of listProblems().filter((x) => x.status === 'draft' && seeds.includes(x.id))) {
    await buildProblem(m.id);
    built.push(m.id);
  }
  return built;
}

if (require.main === module) {
  const added = initGym();
  console.log(added.length ? `gym/ at ${GYM_DIR}: added ${added.length} files` : `gym/ at ${GYM_DIR}: nothing to add`);
  buildSeedProblems().then(
    (built) => built.length && console.log(`built seed problems: ${built.join(', ')}`),
    (e) => {
      console.error(`building seed problems failed: ${e.message}`);
      process.exit(1);
    },
  );
}
