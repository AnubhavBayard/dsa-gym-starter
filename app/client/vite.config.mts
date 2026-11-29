import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Everything is bundled locally: no CDN at runtime.
export default defineConfig({
  root: import.meta.dirname,
  base: '/',
  plugins: [react()],
  build: {
    outDir: '../dist/client', emptyOutDir: true, chunkSizeWarningLimit: 6000,
    // the kit board (served at /src/ui/board/kit.html) is a dev page for page builders and test/ui/check-shell.js
    rollupOptions: { input: { app: `${import.meta.dirname}/index.html`, kit: `${import.meta.dirname}/src/ui/board/kit.html` } },
  },
});
