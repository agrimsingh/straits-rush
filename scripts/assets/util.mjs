import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { delimiter, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const ASSET_DIR = join(ROOT, 'public', '__cursor', 'assets');
export const MB = 1048576;

/** Assets are media and data only. */
const BLOCKED = new Set(['.js', '.mjs', '.cjs', '.ts', '.html', '.htm', '.xhtml', '.zip', '.exe', '.sh', '.bat', '.py', '.wasm', '.tar', '.tgz', '.gz', '.7z', '.rar', '.dll', '.so', '.dylib', '.jar']);
export const KNOWN = new Set(['.glb', '.gltf', '.ktx2', '.webp', '.jpg', '.jpeg', '.png', '.avif', '.bin', '.json', '.geojson', '.ogg', '.oga', '.mp3', '.wav', '.m4a', '.flac', '.hdr', '.exr', '.mp4', '.webm', '.woff2', '.txt']);
export const isBlocked = (f) => BLOCKED.has(extname(f).toLowerCase());

export function isMain(url) {
  try { return !!process.argv[1] && realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(url)); } catch { return false; }
}
export function safeExists(p) { try { return existsSync(p); } catch { return false; } }
export const fmt = (n) => (n >= MB ? `${(n / MB).toFixed(2)} MB` : n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`);

export function parseArgs(argv) {
  const pos = [], opt = {};
  for (const a of argv) {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
    if (m) opt[m[1]] = m[2] ?? true; else pos.push(a);
  }
  return { pos, opt };
}

/** Relative forward-slash paths, skipping dotfiles. */
export function walkFiles(dir, skip, pre = '', out = []) {
  let list;
  try { list = readdirSync(join(dir, pre), { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    if (e.name.startsWith('.')) continue;
    const rel = pre ? `${pre}/${e.name}` : e.name;
    if (skip?.(rel, e)) continue;
    if (e.isDirectory()) walkFiles(dir, skip, rel, out); else if (e.isFile()) out.push(rel);
  }
  return out;
}

export function which(bin) {
  for (const d of (process.env.PATH ?? '').split(delimiter)) {
    const f = join(d, bin);
    if (d && existsSync(f)) return f;
  }
  return null;
}
