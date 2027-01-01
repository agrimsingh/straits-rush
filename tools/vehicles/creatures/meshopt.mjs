// Bridge used by ck/mesh.py: runs meshoptimizer jobs on raw arrays in a temp folder.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';

const dir = process.argv[2];
const { cmd, args } = JSON.parse(readFileSync(join(dir, 'in.json'), 'utf8'));
const raw = (k) => { const b = readFileSync(join(dir, k)); return new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const f32 = (k) => new Float32Array(raw(k).buffer);
const u32 = (k) => new Uint32Array(raw(k).buffer);
const out = {};
const put = (k, a, t) => { writeFileSync(join(dir, 'o_' + k), new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); out[k] = t; };

await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
if (cmd === 'simplify') {
  let idx = u32('idx');
  const pos = f32('pos');
  let r;
  if (args.attrWeights) r = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, f32('attr'), args.attrWeights.length, args.attrWeights, null, args.target, 1e9, args.flags ?? []);
  else r = MeshoptSimplifier.simplify(idx, pos, 3, args.target, 1e9, args.flags ?? []);
  put('idx', r[0], 'uint32');
} else if (cmd === 'encode') {
  // Each vertex stream is interleaved by the caller.
  const idx = u32('idx');
  const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, false);
  put('remap', remap, 'uint32');
  put('idx', MeshoptEncoder.encodeIndexBuffer(new Uint8Array(idx.buffer), idx.length, 4), 'uint8');
  for (const [k, size] of Object.entries(args.streams)) {
    const src = raw(k), dst = new Uint8Array(unique * size);
    for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) dst.set(src.subarray(i * size, i * size + size), remap[i] * size);
    put(k, MeshoptEncoder.encodeVertexBufferLevel(dst, unique, size, 3, 1), 'uint8');
  }
  put('count', new Uint32Array([unique]), 'uint32');
}
writeFileSync(join(dir, 'out.json'), JSON.stringify(out));
