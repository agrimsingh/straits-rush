// Layout of release packs, which the index builder still understands. Assets normally ship as loose files.
// They live in their own top-level folder so listings of a team's folder look unchanged.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export const RELEASE_DIR = 'release-packs';
export const isReleasePack = (rel) => rel.startsWith(RELEASE_DIR + '/') && rel.endsWith('.pack.bin');
/**
 * Hosted paths of the first geo release, which named its files without a hash. The geo loader reads only the
 * files geo/manifest.json names, so once that manifest names hashed files these paths can hold release packs.
 */
export const isReusable = (rel) => /^geo\/(?:global|pack_\d+_\d+)\.bin$/.test(rel);
export const hasReleasePacks = (dir) => {
  if (existsSync(join(dir, RELEASE_DIR))) return true;
  try { return readdirSync(join(dir, 'geo')).some((f) => isReusable('geo/' + f)); } catch { return false; }
};
/** Release packs above this size are read by range. */
export const RANGED_BYTES = 8 * 1048576;

/** File count of a typical static host (Cloudflare Workers static assets, free plan). */
export const FILE_LIMIT = 20000;
export const FILE_WARN = 16000;

/** A loose copy replaces its packed entry unless it is clearly older. */
export const looseWins = (looseMs, packedMs) => looseMs >= (packedMs ?? 0) - 1;

export function fileCountWarning(n, warn = FILE_WARN) {
  if (n > FILE_LIMIT) return `${n} asset files exceed the hosting limit of ${FILE_LIMIT}`;
  if (n >= warn) return `${n} asset files is near the hosting limit of ${FILE_LIMIT} (warn at ${warn})`;
  return null;
}
