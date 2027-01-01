// Pack the finished bake into runtime assets: node export.mjs BAKE_DIR OUT_DIR
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compressGlb, writeGlb } from '../../../../../scripts/assets/compress.mjs';

const [dir, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const { meshes, extras } = JSON.parse(readFileSync(join(dir, 'mesh/index.json'), 'utf8'));
const CT = { float32: [5126, 4], uint16: [5123, 2], uint8: [5121, 1] }, TY = ['', 'SCALAR', 'VEC2', 'VEC3', 'VEC4'];
const j = { asset: { version: '2.0', generator: 'blender-cabin' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], accessors: [], bufferViews: [], buffers: [], extras };
const parts = []; let at = 0;
const view = (b) => { j.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }); const pad = (4 - (b.length % 4)) % 4; parts.push(b, Buffer.alloc(pad)); at += b.length + pad; return j.bufferViews.length - 1; };
for (const m of meshes) {
  const attributes = {};
  for (const [sem, a] of Object.entries(m.attrs)) {
    const b = readFileSync(join(dir, 'mesh', a.file)), [componentType, sz] = CT[a.dtype];
    attributes[sem] = j.accessors.push({ bufferView: view(b), componentType, count: b.length / sz / a.n, type: TY[a.n], ...(a.norm ? { normalized: true } : {}) }) - 1;
  }
  const ib = readFileSync(join(dir, 'mesh', m.idx));
  const indices = j.accessors.push({ bufferView: view(ib), componentType: 5125, count: ib.length / 4, type: 'SCALAR' }) - 1;
  j.scenes[0].nodes.push(j.nodes.push({ name: m.name, mesh: j.meshes.push({ name: m.name, primitives: [{ attributes, indices }] }) - 1 }) - 1);
}
j.buffers.push({ byteLength: at });
const { glb, trianglesAfter } = await compressGlb(writeGlb(j, Buffer.concat(parts)), { posBits: 18 });
writeFileSync(join(out, 'cabin.glb'), glb);
console.log(`cabin.glb ${(glb.length / 1e6).toFixed(2)} MB, ${trianglesAfter} triangles`);
for (const [n, rdo] of [['light', '1.0'], ['probes', '0.5']]) {
  const f = join(out, `${n}.ktx2`);
  execFileSync('basisu', ['-ktx2', '-uastc', '-uastc_rdo_l', rdo, '-linear', '-quiet', '-file', join(dir, `${n}.png`), '-output_file', f], { stdio: 'ignore' });
  console.log(`${n}.ktx2 ${(statSync(f).size / 1e6).toFixed(2)} MB`);
}
