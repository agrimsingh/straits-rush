// Bakes the cluster into one bundle for the hero runtime.
// npm run headless -- src/world/lookdev/sky/rafflescity-a/bake.ts [--out=dir] [--count]
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { MeshoptEncoder } from 'meshoptimizer';
import { loadWorld } from '../../../../sim/world';
import { getBuildingIndex, loadBuildingIndex } from '../../../buildings/api';
import { LIGHT_MAX, LSTRIDE, VSTRIDE, packContainer } from '../../../buildings/hero/format';
import type { HeroChunk, HeroEntry, HeroLodHeader } from '../../../buildings/hero/format';
import { Lighter } from '../../../buildings/hero/tools/light';
import type { Geo } from '../../../buildings/hero/tools/mesh';
import { BUNDLE, BUNDLE_DIR, MOUNT, packBundle } from './bundle';
import { Kit } from './kit';
import type { Vec3 } from './kit';
import { LOOK } from './look';
import { MODELS } from './models';

const u8 = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
const q8 = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));

function encode(g: Geo, light: Uint8Array, k: Kit): Uint8Array {
  const parts: Uint8Array[] = []; let n = 0;
  const add = (b: Uint8Array): [number, number] => { const s: [number, number] = [n, b.length]; parts.push(b.slice()); n += b.length; return s; };
  const nv = g.slot.length, lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv * 3; i++) { const a = i % 3; lo[a] = Math.min(lo[a], g.pos[i]); hi[a] = Math.max(hi[a], g.pos[i]); }
  const ext = lo.map((v, a) => Math.max(1e-3, hi[a] - v)) as Vec3;
  const buf = new ArrayBuffer(nv * VSTRIDE), dv = new DataView(buf);
  for (let i = 0; i < nv; i++) {
    const o = i * VSTRIDE;
    for (let a = 0; a < 3; a++) { dv.setUint16(o + a * 2, Math.round(((g.pos[i * 3 + a] - lo[a]) / ext[a]) * 65535), true); dv.setInt8(o + 8 + a, Math.round(g.nrm[i * 3 + a] * 127)); }
    // Slices of a tall grid need exact UVs to line up.
    const q = k.far ? 65536 : 256;
    dv.setFloat32(o + 12, Math.round(g.uv[i * 2] * q) / q, true); dv.setFloat32(o + 16, Math.round(g.uv[i * 2 + 1] * q) / q, true);
    dv.setUint16(o + 20, g.slot[i], true);
  }
  const idx = Uint32Array.from(g.idx);
  const c: HeroChunk = { nv, ni: idx.length, opaque: idx.length, lo, ext,
    v: add(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(buf), nv, VSTRIDE)),
    i: add(MeshoptEncoder.encodeIndexBuffer(u8(idx), idx.length, 4)),
    light: add(MeshoptEncoder.encodeVertexBuffer(light, nv, LSTRIDE)) };
  const header: HeroLodHeader = { chunks: [c], nslots: k.table.n, table: add(u8(Float32Array.from(k.table.data))), signs: [] };
  const body = new Uint8Array(n); let at = 0; for (const p of parts) { body.set(p, at); at += p.length; }
  return deflateSync(packContainer(header, body), { level: 9 });
}

function shade(k: Kit, L: Lighter) {
  const g = k.g, nv = g.slot.length, out = new Uint8Array(nv * LSTRIDE), cache = new Map<string, Float32Array>();
  for (let i = 0; i < nv; i++) {
    const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], nx = g.nrm[i * 3], ny = g.nrm[i * 3 + 1], nz = g.nrm[i * 3 + 2];
    const key = `${Math.round(x / 6)},${Math.round(y / 6)},${Math.round(z / 6)},${Math.round(nx * 2)},${Math.round(ny)},${Math.round(nz * 2)}`;
    let s = cache.get(key);
    if (!s) {
      // sample clear of the coarse occluder the face sits on
      const o = 3;
      s = L.sample(x + nx * o, y + (ny < -0.5 ? -1 : ny > 0.5 ? 1 : 0.5), z + nz * o, nx, ny < -0.5 ? 0.2 : ny, nz);
      cache.set(key, s);
    }
    const fixed = k.paint[i * 4 + 3], aoK = k.table.aoK[g.slot[i]] ?? 1;
    const ao = (fixed >= 0 ? fixed : ny < -0.5 ? 0.55 : Math.max(0.6, s[0])) * aoK;
    const sky = ny < -0.5 ? 0.35 : Math.max(0.25, s[1]);
    const o = i * LSTRIDE;
    out[o] = q8(ao); out[o + 1] = q8(sky);
    for (let a = 0; a < 3; a++) out[o + 2 + a] = q8(Math.sqrt(k.paint[i * 4 + a] / LIGHT_MAX));
  }
  return out;
}

export default async function main(args: string[]) {
  const out = resolve(args.find((a) => a.startsWith('--out='))?.slice(6) ?? join('public/__cursor/assets', BUNDLE_DIR));
  await loadWorld();
  const index = getBuildingIndex() ?? (await loadBuildingIndex());
  await MeshoptEncoder.ready;
  mkdirSync(out, { recursive: true });
  const entries: HeroEntry[] = [], blobs: [string, Uint8Array][] = [];
  for (const M of MODELS) {
    const b = M.replaces.map((id) => index.resolved(id)!), ground = Math.min(...b.map((q) => q.groundY));
    const kits = ([0, 1, 2] as const).map((l) => { const k = new Kit(l, ground); M.build(k, LOOK, b); return k; });
    console.log(`[sky] ${M.id}: ${kits.map((k) => k.tris).join('/')} tris, ${kits.map((k) => k.table.n).join('/')} slots`);
    if (args.includes('--count')) continue;
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity], P = kits[0].g.pos;
    for (let i = 0; i < P.length; i++) { const a = i % 3; min[a] = Math.min(min[a], P[i]); max[a] = Math.max(max[a], P[i]); }
    const far = new Kit(2, 0);
    for (const n of index.buildingsNear((min[0] + max[0]) / 2, (min[2] + max[2]) / 2, 220)) if (!M.replaces.includes(n.id)) for (const p of n.parts) if (p.footprint.length >= 3) far.block(p.footprint, p.minY, p.maxY);
    const e: HeroEntry = { id: M.id, site: 'sky-rafflescity-a', replaces: M.replaces, min, max, ground, lods: [], lights: [], range: M.range };
    kits.forEach((k, l) => {
      const L = new Lighter(k.occ, far.occ, ground - 0.05, 24, 2);
      const data = encode(k.g, shade(k, L), k), key = `${M.id}.${l}`;
      blobs.push([key, data]); e.lods.push({ file: MOUNT + key, tris: k.tris, bytes: data.length });
    });
    console.log(`[sky]   ${e.lods.map((l) => (l.bytes / 1024).toFixed(0) + 'k').join(' ')}`);
    entries.push(e);
  }
  if (entries.length) writeFileSync(join(out, BUNDLE), packBundle(entries, blobs));
}
