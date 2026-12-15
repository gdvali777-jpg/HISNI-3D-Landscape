import { mkdirSync, renameSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Extra page only. Writes dist/real360/index.html and does not empty dist/.
// base stays `/` so the panoramas load from /panos/, the same files the 360 tour uses.
export default defineConfig({
  base: '/',
  // Do not copy public/ again. That copy was putting the unstripped sitemap back into dist.
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'es2020',
    assetsInlineLimit: 0,
    sourcemap: false,
    rollupOptions: {
      input: { real360: resolve('real360.html') },
    },
  },
  plugins: [
    {
      name: 'real360-index',
      closeBundle() {
        mkdirSync(resolve('dist/real360'), { recursive: true });
        renameSync(resolve('dist/real360.html'), resolve('dist/real360/index.html'));
      },
    },
  ],
});
