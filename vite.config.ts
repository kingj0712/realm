/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Library mode skips Vite's default production substitutions, so React's
  // `process.env.NODE_ENV` references reach the browser and crash. Replace them
  // here so React picks the production runtime.
  define: {
    'process.env.NODE_ENV': JSON.stringify('production'),
  },
  build: {
    lib: {
      entry: 'src/main.tsx',
      formats: ['es'],
      fileName: () => 'realm.js',
    },
    // HA loads one module_url, so everything (including lazy imports) must
    // land in a single file. Vite 8 / Rolldown spells this codeSplitting:false.
    rolldownOptions: {
      output: {
        codeSplitting: false,
      },
    },
    cssCodeSplit: false,
    target: 'es2022',
    // Vite 8 minifies with Oxc by default; esbuild is no longer bundled.
    minify: true,
    sourcemap: true,
  },
  test: {
    // Unit tests cover pure modules (layout math, migrations, registry) and a
    // few panes rendered in jsdom, where the bug was in the wiring between a
    // pane and its pure module. Real key events and computed styles stay in
    // Playwright under tests/.
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'jsdom',
    // Pins the time zone west of UTC so the date-only parsing tests can fail
    // on CI, which runs in UTC. See the file for why.
    globalSetup: './vitest.global-setup.ts',
  },
});
