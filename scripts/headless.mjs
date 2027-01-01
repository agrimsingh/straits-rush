// Run a TypeScript module in Node with Vite transforms (so import.meta.glob works).
// npm run headless -- tools/eval/foo.ts args...   The module's default export is called with (args).
import { createServer } from 'vite';
import { readFile, open } from 'node:fs/promises';
import { buildIndex } from './assets/index.mjs';
import { resolve, sep } from 'node:path';
const [file, ...args] = process.argv.slice(2);
if (!file) { console.error('usage: npm run headless -- <file.ts> [args]'); process.exit(2); }
const server = await createServer({ configFile: 'vite.config.ts', logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
let code = 0;
try {
  const io = await server.ssrLoadModule('/src/core/assets-io.ts');
  const base = resolve('public/__cursor/assets');
  const file_ = (p) => {
    const f = resolve(base, io.cleanAssetPath(p));
    if (!f.startsWith(base + sep)) throw new Error('bad asset path');
    return f;
  };
  io.setAssetReader(async (p) => {
    const b = await readFile(file_(p));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }, {
    index: process.env.ASSET_INDEX === 'off' ? null : () => buildIndex(base),
    readRange: async (p, start, len) => {
      const h = await open(file_(p), 'r');
      try { const out = new Uint8Array(len); const { bytesRead } = await h.read(out, 0, len, start); return bytesRead === len ? out.buffer : out.buffer.slice(0, bytesRead); } finally { await h.close(); }
    },
  });
  const mod = await server.ssrLoadModule('/' + file.replace(/^\.?\//, ''));
  if (typeof mod.default === 'function') await mod.default(args);
} catch (err) { console.error(err); code = 1; }
await server.close();
process.exit(code);
