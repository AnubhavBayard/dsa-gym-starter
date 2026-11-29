// One local commit of gym/ per server start, when something changed. Never pushes.
// This is the undo and backup if a learnings update goes wrong.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { GYM_DIR, localDay } from '../shared/store';

export function backupCommit(): string | null {
  if (!fs.existsSync(path.join(GYM_DIR, '.git'))) return null;
  const git = (...args: string[]) => execFileSync('git', args, { cwd: GYM_DIR, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    if (!git('status', '--porcelain').trim()) return null;
    git('add', '-A');
    const identity: string[] = [];
    try {
      git('config', 'user.email');
    } catch {
      identity.push('-c', 'user.name=DSA Gym', '-c', 'user.email=dsa-gym@localhost'); // no git identity configured
    }
    const message = `progress: ${localDay(new Date())}`;
    git(...identity, 'commit', '-q', '-m', message);
    return message;
  } catch (e: any) {
    console.error(`backup commit failed: ${e.stderr || e.message}`);
    return null;
  }
}
