// meshoptimizer jobs for pipeline.py, exchanged as raw arrays in a temp folder.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';

const dir = process.argv[2];
const job = JSON.parse(readFileSync(join(dir, 'in.json'), 'utf8'));
const raw = (k) => { const b = readFileSync(join(dir, k)); return new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const put = (k, a) => writeFileSync(join(dir, 'o_' + k), new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);

if (job.cmd === 'simplify') {
  const idx = new Uint32Array(raw('idx').buffer), pos = new Float32Array(raw('pos').buffer), attr = new Float32Array(raw('attr').buffer);
  const out = [], counts = [];
  let io = 0, vo = 0;
  for (const [ni, nv, target] of job.parts) {
    const I = idx.subarray(io, io + ni), P = pos.subarray(vo * 3, (vo + nv) * 3), W = attr.subarray(vo * 5, (vo + nv) * 5);
    let r = I;
    if (target < ni) {
      [r] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, W, 5, job.weights, null, target, 1, job.flags);
      if (r.length > target * 1.3 && job.loose) [r] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, W, 5, job.weights, null, target, 1, ['Permissive']);
      if (r.length < 3) r = I.subarray(0, 0);
    }
    out.push(r); counts.push(r.length);
    io += ni; vo += nv;
  }
  const all = new Uint32Array(counts.reduce((a, b) => a + b, 0));
  let o = 0; for (const r of out) { all.set(r, o); o += r.length; }
  put('idx', all); put('counts', Uint32Array.from(counts));
} else {
  const idx = new Uint32Array(raw('idx').buffer);
  const [remap, unique] = MeshoptEncoder.reorderMesh(idx, true, false);
  put('idx', MeshoptEncoder.encodeIndexBuffer(new Uint8Array(idx.buffer), idx.length, 4));
  for (const [k, size] of Object.entries(job.streams)) {
    const src = raw(k), dst = new Uint8Array(unique * size);
    for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) dst.set(src.subarray(i * size, i * size + size), remap[i] * size);
    put(k, MeshoptEncoder.encodeVertexBufferLevel(dst, unique, size, 3, 1));
  }
  put('count', Uint32Array.of(unique));
}
