import { defineConfig } from 'vitest/config';

// The page entry lives in site/ so the built site can be copied into the repo root (see
// scripts/sync-pages.mjs) without clashing with the source index.html. Vite still builds into
// dist/. Relative base so the built files load from a subdirectory or any static host.
export default defineConfig({
  root: 'site',
  publicDir: '../public',
  base: './',
  build: {
    target: 'es2020',
    outDir: '../dist',
    emptyOutDir: true,
    sourcemap: false,
    assetsInlineLimit: 0,
    // Keep the built JS and CSS readable: real names, one statement per line, no mangling.
    minify: false,
    cssMinify: false,
  },
  // Classic (iife) workers are widely supported across browsers.
  worker: { format: 'iife' },
  server: { host: '127.0.0.1', port: 5173, fs: { allow: ['..'] } },
  preview: { host: '127.0.0.1', port: 4173 },
  test: {
    root: '.',
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
