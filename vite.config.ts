import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base keeps the production build compatible with GitHub Pages subpaths.
  base: './',
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
