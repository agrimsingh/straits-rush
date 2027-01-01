// node encode.mjs <workDir> <outDir>: packs the prepared PNGs into BC1 KTX2 texture arrays.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import * as ktx from 'three/examples/jsm/libs/ktx-parse.module.js';
import { decodePng, encodeKtx2 } from '../../../../../scripts/assets/image.mjs';

const [work, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const png = (f) => decodePng(readFileSync(join(work, f)));
for (const [suffix, name, kind] of [['_a.png', 'albedo', 'color'], ['_n.png', 'surface', 'linear']]) {
  const parts = readdirSync(work).filter((f) => f.endsWith(suffix)).sort().map((f) => ktx.read(new Uint8Array(encodeKtx2(png(f), { kind }))));
  const c = parts[0];
  c.layerCount = parts.length;
  c.levels = c.levels.map((_, i) => { const d = Buffer.concat(parts.map((p) => p.levels[i].levelData)); return { levelData: d, uncompressedByteLength: d.length }; });
  writeFileSync(join(out, name + '.ktx2'), ktx.write(c));
}
writeFileSync(join(out, 'atlas.ktx2'), encodeKtx2(png('atlas.png'), { kind: 'color' }));
