import { defineConfig } from 'vitest/config';
import { phoneBuildPlugin } from './tools/phone/load/build.mjs';
import { assetIndexPlugin } from './scripts/assets/vite-plugin.mjs';
import { buildIdPlugin } from './scripts/build-id.mjs';
import { softCanvasPlugin } from './scripts/softcanvas.mjs';

export default defineConfig({
  // Root-relative asset URLs (/__cursor/assets/...) are part of the contract.
  base: '/',
  plugins: [phoneBuildPlugin(), assetIndexPlugin(), buildIdPlugin(), softCanvasPlugin()],
  server: { port: 5173, host: '127.0.0.1', fs: { strict: true } },
  preview: { port: 4173, host: '127.0.0.1' },
  worker: { format: 'es', plugins: () => [softCanvasPlugin()] },
  optimizeDeps: { include: ['three', 'meshoptimizer'] },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500, sourcemap: false },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts', 'tools/**/*.test.ts'],
    testTimeout: 60000,
  },
});
