import react from '@vitejs/plugin-react';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';

export default defineConfig({
  main: {
    // Bundle the workspace core package instead of treating it as an external dep.
    plugins: [externalizeDepsPlugin({ exclude: ['@skillissue2/core'] })],
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        // Sandboxed renderers (sandbox: true) can only load CommonJS preloads;
        // without this the ESM package type makes electron-vite emit .mjs and
        // the bridge silently never loads (blank window).
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    plugins: [react()],
  },
});
