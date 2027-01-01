/**
 * Re-encode baked models in the compact meshopt format.
 *   node scripts/headless.mjs src/world/vegetation/runtime/tools/pack.ts <in.bin|dir> [outDir]
 * Without outDir the files are replaced in place.
 */
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { packHero } from '../heroEncode';
import { readModel } from '../heroPack';
import { inflate } from '../jobs';

export default async function ([src, outDir]: string[]) {
  const files = statSync(src).isDirectory() ? readdirSync(src).filter((f) => f.endsWith('.bin')).map((f) => join(src, f)) : [src];
  for (const f of files) {
    const b = readFileSync(f);
    const m = await readModel(await inflate(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer));
    const o = await packHero(m), dir = outDir ?? dirname(f);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, basename(f)), o);
    console.log(`${basename(f)}: ${(b.length / 1e6).toFixed(2)} -> ${(o.length / 1e6).toFixed(2)} MB`);
  }
}
