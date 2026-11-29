// A fingerprint of the built app on disk. A server keeps the code it started with in memory while it
// serves the newest client files, so after a rebuild the two can disagree (seen twice: a page asked
// the old server for a route it did not have). The server and the launcher compare fingerprints and
// restart the server when the build changed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { APP_DIR } from './store';

export function buildId(): string {
  if (process.env.GYM_BUILD_ID) return process.env.GYM_BUILD_ID; // tests
  if (process.env.GYM_BUILD_FILE) return fs.readFileSync(process.env.GYM_BUILD_FILE, 'utf8').trim(); // tests: a build that changes while the server runs
  const hash = crypto.createHash('sha1');
  const dist = path.join(APP_DIR, 'dist');
  // content, not modification time: `npm test` recompiles the same code and must not look like an update
  for (const dir of ['server', 'shared', 'launcher']) {
    let files: string[] = [];
    try {
      files = fs.readdirSync(path.join(dist, dir)).filter((f) => f.endsWith('.js')).sort();
    } catch {
      /* not built */
    }
    for (const f of files) hash.update(f).update(fs.readFileSync(path.join(dist, dir, f)));
  }
  try {
    hash.update(fs.readFileSync(path.join(dist, 'client', 'index.html'))); // names the hashed client bundle
  } catch {
    /* client not built */
  }
  return hash.digest('hex').slice(0, 16);
}
