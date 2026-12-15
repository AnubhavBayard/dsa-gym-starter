// npm run install-launcher: adds DSA Gym to the app grid (macOS: ~/Applications, for Launchpad and Spotlight) and
// stores absolute tool paths. A launch from there does not get the interactive shell's PATH, so an nvm-managed node or
// claude would not be found; the paths are resolved now and kept in gym/config.json.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { homebrewGcc } from '../shared/judge';
import { APP_DIR, P, readJson, writeJson } from '../shared/store';
import { initGym } from './init';

const MAC = process.platform === 'darwin';

function which(cmd: string): string | null {
  const r = spawnSync('sh', ['-c', `command -v ${cmd}`], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
}

/** macOS: ~/Applications/DSA Gym.app, a bundle whose program is a script that runs gym-launch. */
function writeMacApp(launcher: string): string {
  const app = path.join(os.homedir(), 'Applications', 'DSA Gym.app');
  const bin = path.join(app, 'Contents', 'MacOS', 'dsa-gym');
  const resources = path.join(app, 'Contents', 'Resources');
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  fs.mkdirSync(resources, { recursive: true });
  fs.writeFileSync(bin, `#!/bin/sh\nexec '${launcher.replace(/'/g, `'\\''`)}'\n`);
  fs.chmodSync(bin, 0o755);
  fs.copyFileSync(path.join(APP_DIR, 'launcher', 'icon.icns'), path.join(resources, 'icon.icns'));
  fs.writeFileSync(
    path.join(app, 'Contents', 'Info.plist'),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>DSA Gym</string>
  <key>CFBundleIdentifier</key><string>local.dsa-gym</string>
  <key>CFBundleExecutable</key><string>dsa-gym</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
</dict>
</plist>
`,
  );
  return app;
}

// macOS: /usr/bin/g++ (Apple's clang) and git exist even before the command line tools do; they only offer the install
if (MAC && spawnSync('xcode-select', ['-p']).status !== 0) {
  console.error("Apple's command line tools (clang, git, python3) are not installed. Install them with: xcode-select --install");
  process.exit(1);
}
initGym();
// macOS: the judge runs Homebrew's GCC (shared/judge.ts homebrewGcc says why)
const gpp = MAC ? homebrewGcc() : which('g++');
if (!gpp) {
  console.error(MAC ? 'GCC was not found. Install Homebrew (https://brew.sh), then run: brew install gcc' : 'g++ was not found. Install it with: sudo apt install g++');
  process.exit(1);
}
// macOS: not stored, the judge looks it up at each start: `brew upgrade gcc` turns g++-15 into g++-16
const paths = { node: process.execPath, gpp: MAC ? null : gpp, claude: which('claude') };
writeJson(P.config(), { ...readJson<object>(P.config(), {}), paths });

const launcher = path.join(APP_DIR, 'launcher', 'gym-launch');
fs.chmodSync(launcher, 0o755);
if (MAC) {
  console.log(`wrote ${writeMacApp(launcher)}`);
} else {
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
}
console.log(`node: ${paths.node}\ng++: ${gpp}\nclaude: ${paths.claude ?? 'NOT FOUND (the coach pane will show an error until Claude Code is installed)'}`);
