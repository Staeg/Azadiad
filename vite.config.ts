import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

// base './' makes the build work under any GitHub Pages sub-path (/<repo>/).
export default defineConfig({
  base: './',
  plugins: [preact({ prerender: { enabled: false } })],
  worker: { format: 'es' },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 60000 },
} as any);
