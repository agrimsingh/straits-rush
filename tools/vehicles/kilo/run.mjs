// Run the baker without disturbing a running dev server's dependency cache.
//   node tools/vehicles/kilo/run.mjs [--fast]
import { createServer } from 'vite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const server = await createServer({ configFile: false, cacheDir: join(tmpdir(), 'kilo-vite'), logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
try { await (await server.ssrLoadModule('/tools/vehicles/kilo/bake.ts')).default(process.argv.slice(2)); } finally { await server.close(); }
process.exit(0);
