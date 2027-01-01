// Layer cost of the LOD policy at medium quality along a set of game views. Counts submitted triangles.
// npm run headless -- src/world/buildings/tools/skyline-stats.ts game-views.json [--old]
import { readFileSync } from 'node:fs';
import { loadBuildingIndex } from '../api';
import { buildBlock, buildErrors, buildTile } from '../core/build';
import { buildHorizon } from '../core/farfield';
import { LOD_MID, LOD_NEAR, MEDIUM_SCALE, SKYLINE_TIER, TIER_COUNT, lodAt, tierOf, tileDist } from '../core/lod';
import type { Lod } from '../core/types';
import { REGISTRY } from '../registry';

interface GView { name: string; pos: number[]; b: number; fov: number }

export default async function main([file, flag]: string[]) {
  const idx = await loadBuildingIndex(), old = flag === '--old';
  const views: GView[] = JSON.parse(readFileSync(file, 'utf8'));
  const item = (id: string) => ({ b: idx.resolved(id)!, layout: idx.layout(id)! });
  const tiles = [...idx.tiles.keys()].map((key) => {
    const [tx, tz] = key.split('_').map(Number);
    const tiers: string[][] = Array.from({ length: TIER_COUNT }, () => []);
    for (const id of idx.tileIds(key)) tiers[tierOf(idx, id)].push(id);
    return { key, x: tx * 256, z: tz * 256, tiers, cost: new Map<string, number>() };
  });
  const cost = (t: (typeof tiles)[number], lod: Lod, k: number[]) => {
    const ck = `${lod}:${k}`; let c = t.cost.get(ck);
    if (c === undefined) { c = buildTile(k.flatMap((i) => t.tiers[i]).map(item), lod, t.x, t.z, REGISTRY, 0.8).tris; t.cost.set(ck, c); }
    return c;
  };
  // far blocks as the runtime batches them
  const blocks = new Map<string, { tiles: typeof tiles; x: number; z: number; tris: number }>();
  for (const t of tiles) {
    const bx = Math.floor(t.x / 1024), bz = Math.floor(t.z / 1024), k = `${bx}_${bz}`;
    let b = blocks.get(k); if (!b) blocks.set(k, (b = { tiles: [], x: bx * 1024, z: bz * 1024, tris: 0 })); b.tiles.push(t);
  }
  const t0 = performance.now(); let far = 0, slots = 0;
  for (const b of blocks.values()) {
    const d = buildBlock(b.tiles.flatMap((t) => t.tiers.map((ids, i) => ({ key: `${t.key}:${i}`, items: ids.map(item) }))), 2, b.x, b.z, REGISTRY, 0.8);
    b.tris = d.tris; far += d.tris; slots += d.facades.length / 48;
  }
  console.log(`LOD2 city: ${far} tris, ${slots} facades, ${Math.round(performance.now() - t0)} ms`);
  let hz = 0; const hzq: { x: number; z: number; tris: number }[] = [];
  for (let q = 0; q < 4; q++) {
    const rows = (idx.file.far ?? []).filter((r) => (r[0] > 0 ? 1 : 0) + (r[1] > 0 ? 2 : 0) === q); if (!rows.length) continue;
    const d = buildHorizon(rows, rows[0][0], rows[0][1]); hz += d.tris; hzq.push({ x: q & 1 ? 5000 : -5000, z: q & 2 ? 5000 : -5000, tris: d.tris });
  }
  console.log(`horizon: ${hz} tris`);

  let wTris = 0, wCalls = 0; const done = new Set<string>();
  for (const v of views) {
    const [x, y, z] = v.pos, sig = `${v.pos}${v.b}`; if (done.has(sig)) continue; done.add(sig);
    const br = (v.b * Math.PI) / 180, fx = Math.sin(br), fz = -Math.cos(br), half = (v.fov * Math.PI) / 360;
    const vis = (cx: number, cz: number, r: number) => {
      const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz); if (d < r) return true;
      return Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) - Math.asin(r / d) < half;
    };
    const per = [0, 0, 0, 0]; let calls = 0, cells = 0;
    const near = LOD_NEAR * MEDIUM_SCALE, mid = LOD_MID * MEDIUM_SCALE;
    const regions = new Map<string, { x: number; z: number; c: number; on: boolean }>();
    for (const t of tiles) {
      const d = tileDist(x, y, z, t.x, t.z);
      const L = (i: number): Lod => (old ? (d < near ? 0 : d < mid ? 1 : 2) : lodAt(d, i, near, mid));
      const all = t.tiers.map((ids, i) => (ids.length ? i : -1)).filter((i) => i >= 0);
      const k = all.filter((i) => L(i) < 2);
      const sky = !old && d >= mid;
      if (!old) {
        const tall = all.filter((i) => i >= SKYLINE_TIER);
        if (tall.length) {
          const rx = Math.floor(t.x / 512) * 512, rz = Math.floor(t.z / 512) * 512, rk = `${rx}_${rz}`;
          let rg = regions.get(rk); if (!rg) regions.set(rk, (rg = { x: rx, z: rz, c: 0, on: false }));
          if (vis(rx + 256, rz + 256, 420)) rg.c += cost(t, 1, tall);
          if (sky && k.length) rg.on = true;
        }
      }
      if (!k.length || sky) continue;
      cells++;
      if (!vis(t.x + 128, t.z + 128, 230)) continue;
      const lod = L(k[0]); const c = cost(t, lod, all); per[lod] += c; if (c) calls++;
    }
    for (const rg of regions.values()) if (rg.on) { cells++; if (rg.c) { per[1] += rg.c; calls++; } }
    for (const b of blocks.values()) {
      if (!vis(b.x + 512, b.z + 512, 760)) continue;
      per[2] += b.tris; calls++; // hidden ranges are still submitted
    }
    for (const h of hzq) if (vis(h.x, h.z, 7000)) { per[3] += h.tris; calls++; }
    const tot = per.reduce((a, b) => a + b, 0); wTris = Math.max(wTris, tot); wCalls = Math.max(wCalls, calls);
    console.log(`${v.name.padEnd(24)} in view ${String(tot).padStart(7)}  lod0 ${per[0]}  lod1 ${per[1]}  lod2 ${per[2]}  horizon ${per[3]}  meshes ${calls}  resident ${cells}`);
  }
  console.log(`worst: ${wTris} tris, ${wCalls} meshes`);
  for (const e of buildErrors.slice(0, 5)) console.log('ERROR', e.id, e.kit, e.error);
}
