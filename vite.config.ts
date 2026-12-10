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
    // Unit tests cover pure modules (layout math, migrations, registry).
    // Browser-level behavior stays in Playwright under tests/.
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'jsdom',
  },
});
