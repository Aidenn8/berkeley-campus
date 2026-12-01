import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

// Relative base so the build works under any GitHub Pages sub-path.
export default defineConfig({
  base: './',
  // NO_HMR=1 stops live reload, so a test tab is not reloaded every time another file in the repo changes.
  server: { port: Number(process.env.PORT) || 5300, strictPort: true, host: '127.0.0.1', hmr: process.env.NO_HMR ? false : undefined },
  build: {
    outDir: 'docs',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rolldownOptions: {
      input: { main: resolve(import.meta.dirname, 'index.html') },
      // three.js in its own file: it changes far less often than the game, so returning visitors keep it cached.
      output: { codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] } },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Real-data tests decode the whole campus; under a busy CPU they need more than the 5 s default.
    testTimeout: 30_000,
  },
});
