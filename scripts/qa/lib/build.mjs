#!/usr/bin/env node
// Production build for local checks: `vite build` into dist/, with the game assets linked instead of copied.
//   node scripts/qa/lib/build.mjs [root]
// Plain `npm run build` still copies them.
import { cpSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, unlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inspect } from 'node:util';

const ASSETS = join('__cursor', 'assets');
const lstat = (p) => { try { return lstatSync(p); } catch { return null; } };

/** Remove every symlink under `dir` without following any. */
export function dropLinks(dir) {
  if (!lstat(dir)?.isDirectory()) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isSymbolicLink()) unlinkSync(join(dir, e.name));
    else if (e.isDirectory()) dropLinks(join(dir, e.name));
  }
}

/** Delete a build folder. Links go first, so nothing they point at can be reached. */
export function clearBuild(dir) {
  if (lstat(dir)?.isSymbolicLink()) { unlinkSync(dir); return; }
  dropLinks(dir);
  rmSync(dir, { recursive: true, force: true });
}

/** Put `pub` into `out`: the asset folder as one link, anything else copied as Vite would. */
export function linkPublic(pub, out, rel = '') {
  let names;
  try { names = readdirSync(join(pub, rel)); } catch { return; }
  for (const n of names) {
    const r = join(rel, n), src = join(pub, r), dst = join(out, r);
    if (r === ASSETS) {
      clearBuild(dst);
      mkdirSync(dirname(dst), { recursive: true });
      symlinkSync(realpathSync(src), dst, 'junction');
    } else if (ASSETS.startsWith(r + sep)) {
      const st = lstat(dst);
      if (st && !st.isDirectory()) clearBuild(dst);
      mkdirSync(dst, { recursive: true });
      linkPublic(pub, out, r);
    } else cpSync(src, dst, { recursive: true, dereference: true });
  }
}

async function loadVite(root) {
  const req = createRequire(join(root, 'package.json'));
  return import(pathToFileURL(join(dirname(req.resolve('vite/package.json')), 'dist/node/index.js')).href);
}

export async function buildLinked(root) {
  root = resolve(root);
  const out = join(root, 'dist');
  // Vite's own cleanup skips links too; dropping them here keeps that independent of Vite.
  dropLinks(out);
  const { build } = await loadVite(root);
  await build({ root, build: { outDir: 'dist', emptyOutDir: true, copyPublicDir: false } });
  if (!statSync(join(out, 'index.html'), { throwIfNoEntry: false })) throw new Error(`no index.html in ${out}`);
  linkPublic(join(root, 'public'), out);
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] && lstat(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(self)) {
  try { await buildLinked(process.argv[2] ?? '.'); process.exit(0); } catch (e) {
    // Same heading as `vite build`, which the gate looks for.
    const at = [e?.plugin && `  Plugin: ${e.plugin}`, e?.id && `  File: ${e.id}${e.loc ? `:${e.loc.line}:${e.loc.column}` : ''}`, e?.frame].filter(Boolean);
    console.error(['error during build:', ...at, inspect(e)].join('\n'));
    process.exit(1);
  }
}
