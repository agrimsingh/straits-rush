import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tools/eval/**/*.evaltest.ts', 'src/debug/replay/**/*.evaltest.ts'],
    testTimeout: 120000,
    hookTimeout: 120000,
  },
});
