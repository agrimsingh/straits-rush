// Bootstrapping helpers usable from plain Node.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { withReleasePacks } from '../../../scripts/assets/index.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Load TypeScript in Node with import.meta.glob and game asset IO (same contract as scripts/headless.mjs). */
export async function tsLoader(root = ROOT) {
  const server = await createServer({
    root, configFile: path.join(root, 'vite.config.ts'), logLevel: 'error', appType: 'custom',
    cacheDir: path.join(root, '.cache/eval-vite-node'),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const io = await server.ssrLoadModule('/src/core/assets-io.ts');
  const base = path.resolve(root, 'public/__cursor/assets');
  io.setAssetReader(withReleasePacks(base, async (p) => {
    const f = path.resolve(base, io.cleanAssetPath(p));
    if (!f.startsWith(base + path.sep)) throw new Error('bad asset path');
    const b = await fs.promises.readFile(f);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  }));
  return {
    load: (file) => server.ssrLoadModule('/' + path.relative(root, path.resolve(root, file)).split(path.sep).join('/')),
    close: () => server.close(),
  };
}

export function syncAssets(root = ROOT) {
  const s = path.join(root, 'scripts/sync-assets.mjs');
  if (!process.env.EVAL_NO_SYNC && fs.existsSync(s)) spawnSync(process.execPath, [s], { cwd: root, stdio: 'ignore' });
}

// Direct use for worker processes: node tools/eval/lib/node.mjs <file.ts> [args]
// The loader re-evaluates this module when a worker imports args.ts; the global guard stops recursion.
if (!globalThis.__evalNodeMain && process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  globalThis.__evalNodeMain = true;
  const [file, ...args] = process.argv.slice(2);
  process.chdir(ROOT);
  let code = 0;
  const l = await tsLoader();
  try { const r = await (await l.load(file)).default(args); if (typeof r === 'number') code = r; }
  catch (err) { console.error(err); code = 1; }
  await l.close();
  process.exit(code || process.exitCode || 0);
}
