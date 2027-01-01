// meshoptimizer bridge for build.py. Reads and writes raw arrays in a work folder.
//   node meshopt.mjs simplify <dir>   |   node meshopt.mjs pack <dir> <out.bin>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';

const [cmd, dir, outFile] = process.argv.slice(2);
const raw = (k) => { const b = readFileSync(join(dir, k)); return new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const job = JSON.parse(readFileSync(join(dir, `${cmd}.json`), 'utf8'));
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);

if (cmd === 'simplify') {
  const idx = new Uint32Array(raw('s_idx').buffer), pos = new Float32Array(raw('s_pos').buffer), attr = new Float32Array(raw('s_attr').buffer);
  job.targets.forEach((t, i) => {
    let [r] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, 5, [0.3, 0.3, 0.3, 2, 2], null, t * 3, 1, []);
    if (r.length > t * 3 * 1.15) [r] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, 5, [0.3, 0.3, 0.3, 1, 1], null, t * 3, 1, ['Permissive']);
    writeFileSync(join(dir, `s_out${i}`), new Uint8Array(r.buffer, r.byteOffset, r.byteLength));
  });
} else {
  const blobs = [];
  let off = 0;
  const add = (b) => { const s = { o: off, n: b.byteLength }; blobs.push(b); off += (b.byteLength + 3) & ~3; return s; };
  const lods = job.lods.map((l, i) => {
    const idx = new Uint32Array(raw(`l${i}_idx`).buffer);
    const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, false);
    const streams = {};
    for (const [k, size] of Object.entries(job.streams)) {
      const src = raw(`l${i}_${k}`), dst = new Uint8Array(unique * size);
      for (let v = 0; v < remap.length; v++) if (remap[v] !== 0xffffffff) dst.set(src.subarray(v * size, v * size + size), remap[v] * size);
      streams[k] = add(MeshoptEncoder.encodeVertexBufferLevel(dst, unique, size, 3, 1));
    }
    const wide = unique > 65535;
    const ib = wide ? idx : Uint16Array.from(idx);
    return { name: l, count: unique, indices: idx.length, wide, streams, idx: add(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(ib.buffer, ib.byteOffset, ib.byteLength), idx.length, wide ? 4 : 2)) };
  });
  const images = job.images.map((f) => add(new Uint8Array(readFileSync(join(dir, f)))));
  const js = Buffer.from(JSON.stringify({ ...job.header, streams: job.streams, lods, images }));
  const hl = (js.byteLength + 3) & ~3, out = Buffer.alloc(8 + hl + off);
  out.write('HDRV', 0, 'ascii'); out.writeUInt32LE(hl, 4); out.fill(32, 8, 8 + hl); js.copy(out, 8);
  let o = 8 + hl;
  for (const b of blobs) { out.set(b, o); o += (b.byteLength + 3) & ~3; }
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, out);
  console.log(`${outFile}: ${(out.length / 1e6).toFixed(2)} MB, tris ${lods.map((l) => l.indices / 3).join('/')}`);
}
