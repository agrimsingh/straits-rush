import { existsSync, lstatSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { INDEX_NAME, buildIndex, saveIndex } from './index.mjs';

/**
 * Serves /__cursor/assets/asset-index.json. The dev and preview servers build it live;
 * a production build writes it into the output folder beside the copied assets.
 */
export function assetIndexPlugin() {
  const serve = (dir) => (req, res, next) => {
    if (req.url?.split('?')[0] !== '/__cursor/assets/' + INDEX_NAME) return next();
    const idx = process.env.ASSET_INDEX === 'off' ? { format: 'none' } : buildIndex(dir);
    res.setHeader('content-type', 'application/json');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(idx));
  };
  let config;
  return {
    name: 'asset-index',
    configResolved(c) { config = c; },
    configureServer(s) { s.middlewares.use(serve(join(s.config.publicDir, '__cursor', 'assets'))); },
    configurePreviewServer(s) { s.middlewares.use(serve(join(s.config.root, s.config.build.outDir, '__cursor', 'assets'))); },
    writeBundle(options) {
      if (config.command !== 'build' || !config.build.copyPublicDir || !config.publicDir || config.build.ssr) return;
      const src = join(config.publicDir, '__cursor', 'assets');
      const out = join(resolve(config.root, options.dir ?? config.build.outDir), '__cursor', 'assets');
      if (!existsSync(src) || (existsSync(out) && lstatSync(out).isSymbolicLink())) return;
      mkdirSync(out, { recursive: true });
      saveIndex(buildIndex(src), out);
    },
  };
}
