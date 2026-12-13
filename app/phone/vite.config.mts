import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import { defineConfig } from 'vite';

// the update card (src/Update.tsx) compares versionName with the laptop app's GitHub releases
const gradle = fs.readFileSync(new URL('./android/app/build.gradle', import.meta.url), 'utf8');
const versionName = /versionName "([^"]+)"/.exec(gradle)?.[1] ?? '0.0.0';
const repository = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).repository ?? '';
const repo = /^github:([\w.-]+\/[\w.-]+)$/.exec(repository)?.[1] ?? '';

// The phone's web part. `npm run sync` builds it and Capacitor copies dist/ into the Android app.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  define: { __APP_VERSION__: JSON.stringify(versionName), __REPO__: JSON.stringify(repo) },
});
