// Unpacks the meshopt streams of a creature file into raw arrays for coat.py.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer';

const [src, dir] = process.argv.slice(2);
await MeshoptDecoder.ready;
const b = readFileSync(src);
const n = b.readUInt32LE(4);
const h = JSON.parse(b.subarray(8, 8 + n).toString());
const data = b.subarray(8 + n);
const span = ([o, l]) => new Uint8Array(data.subarray(o, o + l));
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, 'head.json'), JSON.stringify(h));
const sizes = { pos: 8, nrm: 4, uv: 4, jnt: 4, wgt: 4, surf: 4 };
h.lods.forEach((l, i) => {
  for (const [k, s] of Object.entries(sizes)) {
    const out = new Uint8Array(l.count * s);
    MeshoptDecoder.decodeVertexBuffer(out, l.count, s, span(l[k]));
    writeFileSync(join(dir, `${i}_${k}`), out);
  }
  const idx = new Uint8Array(l.indices * 4);
  MeshoptDecoder.decodeIndexBuffer(idx, l.indices, 4, span(l.idx));
  writeFileSync(join(dir, `${i}_idx`), idx);
});
h.tex.forEach((t, i) => writeFileSync(join(dir, `tex${i}.webp`), span(t)));
