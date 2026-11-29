// npm run install-launcher: adds DSA Gym to the app grid and stores absolute tool paths.
// A .desktop launch does not get the interactive shell's PATH, so an nvm-managed node or claude
// would not be found; the paths are resolved now and kept in gym/config.json.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { APP_DIR, P, readJson, writeJson } from '../shared/store';
import { initGym } from './init';

function which(cmd: string): string | null {
  const r = spawnSync('sh', ['-c', `command -v ${cmd}`], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

initGym();
const paths = { node: process.execPath, gpp: which('g++'), claude: which('claude') };
const missing = Object.entries(paths).filter(([, v]) => !v).map(([k]) => k);
if (missing.includes('gpp')) {
  console.error('g++ was not found. Install it with: sudo apt install g++');
  process.exit(1);
}
writeJson(P.config(), { ...readJson<object>(P.config(), {}), paths });

const launcher = path.join(APP_DIR, 'launcher', 'gym-launch');
fs.chmodSync(launcher, 0o755);
const dir = path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'applications');
fs.mkdirSync(dir, { recursive: true });
const desktop = path.join(dir, 'dsa-gym.desktop');
fs.writeFileSync(
  desktop,
  `[Desktop Entry]
Type=Application
Name=DSA Gym
Comment=Practise DSA in C++ with a local judge and a coach
Exec="${launcher}"
Icon=${path.join(APP_DIR, 'launcher', 'icon.svg')}
Terminal=false
Categories=Education;
StartupNotify=true
StartupWMClass=dsa-gym
`,
);
console.log(`wrote ${desktop}`);
console.log(`node: ${paths.node}\ng++: ${paths.gpp}\nclaude: ${paths.claude ?? 'NOT FOUND (the coach pane will show an error until Claude Code is installed)'}`);
