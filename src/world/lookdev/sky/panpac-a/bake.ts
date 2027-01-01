// Bakes the cluster into one hero asset pack drawn by the shared hero runtime.
// npm run headless -- src/world/lookdev/sky/panpac-a/bake.ts [--fast]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { deflateSync } from 'node:zlib';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { writePack } from '../../../../../scripts/assets/pack.mjs';
import { loadBuildingIndex } from '../../../buildings/api';
import type { Vec3 } from '../../../buildings/core/types';
import { HeroMesh } from '../../../buildings/hero/api';
import { HERO_VERSION, LIGHT_MAX, LSTRIDE, VSTRIDE, packContainer } from '../../../buildings/hero/format';
import type { HeroChunk, HeroEntry, HeroLodHeader } from '../../../buildings/hero/format';
import { shadowMesh } from '../../../buildings/hero/tools/bake';
import { Lighter } from '../../../buildings/hero/tools/light';
import { Geo, Table, emit, lin, rooms, soup } from '../../../buildings/hero/tools/mesh';
import { bakeRelief } from '../../../buildings/hero/tools/relief';
import { HERO_ID, MOUNT, PACK, REPLACES } from './config';
import type { Kit, Surf, Win } from './kit';
import { build } from './model';

const u8 = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const q8 = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));

function bakeLod(k: Kit, L: Lighter, hi: number[] | null) {
  const m = k.m, table = new Table(), g = new Geo(), R = rooms(m, m.wins, 17.5);
  table.finishExtra = (s, v) => {
    const c = (s as Win).light;
    if (!c) return undefined;
    v.splice(8, 3, ...lin(c)); return { key: c, keep: () => {} };
  };
  const slots = m.surfs.map((s) => table.surf(s));
  emit(g, m, null, (fi) => { const f = m.faces[fi]; return f.win < 0 ? slots[f.surf] : table.win(R.get(fi)!.info); }, (fi) => R.get(fi)?.uv);
  const nv = g.slot.length, light = new Uint8Array(nv * LSTRIDE);
  const sample = (p: Vec3, nx: number, ny: number, nz: number) => {
    if (L.buried(p[0], p[1], p[2], nx, ny, nz)) p = [p[0] + nx * 0.8, p[1] + ny * 0.8, p[2] + nz * 0.8];
    return Array.from(L.sample(p[0], p[1], p[2], nx, ny, nz));
  };
  g.faces.forEach((F, fi) => {
    const f = m.faces[fi], s = f.win < 0 ? (m.surfs[f.surf] as Surf) : null;
    // pieces of one cropped grid share the shading of the whole grid, as if it were a single quad
    const cr = f.win >= 0 ? m.wins[f.win].crop : undefined;
    let whole: ((u: number, v: number) => number[]) | null = null;
    if (cr) {
      const P = (i: number) => [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]], a = P(F.v0), b = P(F.v0 + 1), d = P(F.v0 + 2);
      const du = [0, 1, 2].map((c) => (b[c] - a[c]) / (cr[2] - cr[0])), dv = [0, 1, 2].map((c) => (d[c] - a[c]) / (cr[3] - cr[1]));
      const at = (u: number, v: number) => [0, 1, 2].map((c) => a[c] + du[c] * (u - cr[0]) + dv[c] * (v - cr[1]));
      const mid = at(0.5, 0.5), n = [g.nrm[F.v0 * 3], g.nrm[F.v0 * 3 + 1], g.nrm[F.v0 * 3 + 2]];
      const [q0, q1, q2, q3] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => {
        const q = at(u, v), l = Math.hypot(...q.map((t, c) => mid[c] - t)), k = Math.min(0.12, l * 0.3) / l;
        return sample(q.map((t, c) => t + (mid[c] - t) * k) as Vec3, n[0], n[1], n[2]);
      });
      whole = (u, v) => [0, 1].map((c) => (u >= v ? q0[c] * (1 - u) + q1[c] * (u - v) + q2[c] * v : q0[c] * (1 - v) + q2[c] * u + q3[c] * (v - u)));
    }
    for (let i = F.v0; i < F.v1; i++) {
      const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], nx = g.nrm[i * 3], ny = g.nrm[i * 3 + 1], nz = g.nrm[i * 3 + 2];
      const r = whole ? whole(g.uv[i * 2], g.uv[i * 2 + 1]) : sample([x + g.bias[i * 3], y + g.bias[i * 3 + 1], z + g.bias[i * 3 + 2]], nx, ny, nz), o = i * LSTRIDE;
      light[o] = q8(r[0] * (s?.ao ?? 1)); light[o + 1] = q8(r[1]);
      if (!s) continue;
      const w = s.flood ? s.flood(x, y - k.g, z, nx, ny, nz) : [0, 0, 0], occ = 0.75 + 0.25 * r[0];
      for (let c = 0; c < 3; c++) light[o + 2 + c] = q8(Math.sqrt((r[2 + c] * 0.1 + w[c] * occ) / LIGHT_MAX));
    }
  });
  const parts: Uint8Array[] = []; let n = 0;
  const add = (b: Uint8Array): [number, number] => { const sp: [number, number] = [n, b.length]; parts.push(b.slice()); n += b.length; return sp; };
  const header: HeroLodHeader = { chunks: [], nslots: table.n, table: [0, 0], signs: m.signs };
  const rel = hi && k.lod > 0 ? bakeRelief(g, hi, k.lod === 1 ? 0.25 : 0.5, k.lod === 1 ? 1024 : 512) : null;
  if (rel) header.relief = add(rel.png);
  const lo: Vec3 = [Infinity, Infinity, Infinity], top: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], g.pos[i]); top[i % 3] = Math.max(top[i % 3], g.pos[i]); }
  const ext = lo.map((v, c) => Math.max(1e-3, top[c] - v)) as Vec3;
  const buf = new ArrayBuffer(nv * VSTRIDE), dv = new DataView(buf);
  for (let i = 0; i < nv; i++) {
    const o = i * VSTRIDE;
    for (let c = 0; c < 3; c++) { dv.setUint16(o + c * 2, Math.round(((g.pos[i * 3 + c] - lo[c]) / ext[c]) * 65535), true); dv.setInt8(o + 8 + c, Math.round(g.nrm[i * 3 + c] * 127)); }
    dv.setFloat32(o + 12, g.uv[i * 2], true); dv.setFloat32(o + 16, g.uv[i * 2 + 1], true);
    dv.setUint16(o + 20, g.slot[i], true);
    if (rel) { dv.setUint16(o + 22, rel.uv[i * 2], true); dv.setUint16(o + 24, rel.uv[i * 2 + 1], true); }
  }
  const idx = Uint32Array.from(g.idx);
  const chunk: HeroChunk = { nv, ni: idx.length, opaque: idx.length, lo, ext,
    v: add(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(buf), nv, VSTRIDE)),
    i: add(MeshoptEncoder.encodeIndexBuffer(u8(idx), idx.length, 4)),
    light: add(MeshoptEncoder.encodeVertexBuffer(light, nv, LSTRIDE)) };
  header.chunks.push(chunk); header.table = add(u8(Float32Array.from(table.data)));
  const body = new Uint8Array(n); let at = 0; for (const p of parts) { body.set(p, at); at += p.length; }
  return { data: deflateSync(packContainer(header, body), { level: 9 }), tris: idx.length / 3, slots: table.n };
}

export default async function main(args: string[]) {
  const fast = args.includes('--fast');
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const index = await loadBuildingIndex(), b = REPLACES.map((id) => index.resolved(id)!);
  const lods = ([0, 1, 2] as const).map((l) => build(l, b));
  const near = soup(lods[0].m), min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < near.length; i++) { min[i % 3] = Math.min(min[i % 3], near[i]); max[i % 3] = Math.max(max[i % 3], near[i]); }
  const occ = new HeroMesh();
  for (const o of index.buildingsNear(700, -1060, 260)) if (!REPLACES.includes(o.id)) for (const p of o.parts) if (p.footprint.length >= 3) occ.prism(p.footprint, p.minY, p.maxY, true, p.minY > o.groundY + 1);
  const far = soup(occ), ground = b[0].groundY, dir = MOUNT;
  const entry: HeroEntry = { id: HERO_ID, site: HERO_ID, replaces: REPLACES, min, max, ground, lods: [], lights: [], range: 3200 };
  const files: { name: string; data: Buffer }[] = [];
  const put = (name: string, data: Uint8Array) => { files.push({ name, data: Buffer.from(data) }); return `${dir}/${name}`; };
  for (const k of lods) {
    const L = new Lighter([], far, ground - 0.05, fast ? 10 : [24, 20, 16][k.lod], [0.2, 0.5, 1.5][k.lod]), own: number[] = [];
    soup(k.m, own, (q, nrm, w) => L.addWindow(q, nrm, w));
    L.setNear(own);
    const r = bakeLod(k, L, near);
    entry.lods.push({ file: put(`lod${k.lod}.bin`, r.data), tris: r.tris, bytes: r.data.length });
    console.log(`LOD${k.lod}: ${r.tris} tris, ${r.slots} slots, ${(r.data.length / 1024).toFixed(0)} KB`);
  }
  entry.shadow = put('shadow.bin', shadowMesh(soup(lods[2].m), 1500, 0.6));
  files.push({ name: 'site.json', data: Buffer.from(JSON.stringify({ version: HERO_VERSION, site: HERO_ID, buildings: [entry] })) });
  const out = `public/__cursor/assets/${PACK}`;
  mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, writePack(files, { mode: 'whole', compress: 'none' }));
  console.log(out);
}
