// Optional: copies extra game assets from the folder named by ASSET_SRC into public/__cursor/assets.
// Without ASSET_SRC it only checks that the assets committed to the repository are present.
//   ASSET_SRC=/path/to/assets npm run sync-assets
import { copyFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { INDEX_NAME, buildIndex, summarize } from './assets/index.mjs';
import { ASSET_DIR, isBlocked, safeExists, walkFiles } from './assets/util.mjs';

const src = process.env.ASSET_SRC;
if (src) {
  const from = resolve(src);
  if (!safeExists(from) || !statSync(from).isDirectory()) {
    console.error(`[assets] ASSET_SRC folder not found: ${src}`);
    process.exit(1);
  }
  let copied = 0;
  if (from !== ASSET_DIR) {
    for (const rel of walkFiles(from)) {
      if (rel === INDEX_NAME || isBlocked(rel)) continue;
      const a = join(from, rel), b = join(ASSET_DIR, rel);
      if (safeExists(b) && statSync(a).size === statSync(b).size && readFileSync(a).equals(readFileSync(b))) continue;
      mkdirSync(dirname(b), { recursive: true });
      copyFileSync(a, b);
      copied++;
    }
  }
  console.log(`[assets] copied ${copied} file(s) into public/__cursor/assets`);
}

const idx = buildIndex(ASSET_DIR);
if (!idx.total.files) console.warn('[assets] no game assets found in public/__cursor/assets, so much of the city will be missing. See docs/RUNNING.md.');
else if (src || process.argv.includes('--report') || process.env.npm_lifecycle_event === 'sync-assets') console.log(`[assets] ${summarize(idx, { hosting: false })}`);
