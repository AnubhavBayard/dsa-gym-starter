// Imported first by every test: points the app at a throwaway gym folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const TEST_GYM = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-test-'));
process.env.GYM_DIR = TEST_GYM;
process.on('exit', () => fs.rmSync(TEST_GYM, { recursive: true, force: true }));
