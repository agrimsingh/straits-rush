// Offline bake of the generated footway layout, planting strips, stop lines and layer colliders.
// npm run headless -- src/world/roads/network/foot-bake.ts [dir with roads.bin] [outDir]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { City } from '../kit/city';
import { plantingStrips, stopLineS } from '../kit/footway';
import { KERB_HEIGHT, type Collider, type RoadData } from '../kit/types';
import { COLLIDERS } from '../runtime/colliders';
import { decodeRoadDataAsync, ROAD_BIN_FILE } from '../sim/data';
import { CELL, encodeFootData, FLOOR_STEP, floorWidth, FOOT_FILE, FOOT_TILE as T, type FootBuild } from '../sim/footdata';
import { model } from '../surface/footway';
import { raised } from '../surface/layout';
import { F_ISLAND, F_MEDIAN, F_PATH, type Piece } from '../surface/pieces';
import { M } from '../surface/verge';

/** Collect every layer's colliders, skipping layers that fail. */
export function layerColliders(city: City): Collider[] {
  const out: Collider[] = [];
  for (const [id, make] of Object.entries(COLLIDERS)) {
    try { for (const c of (make as (c: City) => Collider[])(city) ?? []) out.push({ layer: id, ...c }); }
    catch (err) { console.warn(`[roads] colliders from ${id} skipped:`, String(err)); }
  }
  return out;
}

function classOf(p: Piece, med: boolean, lift: number): number {
  if (p.road) return 1;
  const soft = p.mat === M.grass || p.mat === M.grassDry ? 1 : p.mat === M.foliageSoil || p.mat === M.soil ? 2 : 0;
  if (med) return 5 + soft;
  if (soft) return 2 + soft;
  if (lift < 0.4) return 9;
  return p.f & F_PATH || p.edge < 0 ? 8 : 2;
}

/** Simplify a flat [x, y, z] polyline. */
function simplify(p: number[], tol: number): number[] {
  const n = p.length / 3, keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const rec = (a: number, b: number) => {
    const ax = p[a * 3], az = p[a * 3 + 2], ex = p[b * 3] - ax, ez = p[b * 3 + 2] - az, l = Math.hypot(ex, ez) || 1;
    let m = -1, md = tol;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((p[i * 3] - ax) * ez - (p[i * 3 + 2] - az) * ex) / l;
      if (d > md) { md = d; m = i; }
    }
    if (m > 0) { keep[m] = 1; rec(a, m); rec(m, b); }
  };
  rec(0, n - 1);
  return p.filter((_, i) => keep[Math.floor(i / 3)]);
}

export function buildFoot(city: City, colliders: Collider[]): FootBuild {
  const d = city.data, c = d.coverage, mod = model(city);
  const i0 = Math.floor(c.minX / CELL / T) * T, j0 = Math.floor(c.minZ / CELL / T) * T;
  const nx = Math.ceil((c.maxX / CELL - i0) / T), nz = Math.ceil((c.maxZ / CELL - j0) / T);
  const fw = floorWidth(nx), fh = Math.ceil((nz * T) / FLOOR_STEP) + 1;
  const sum = new Float32Array(fw * fh), cnt = new Uint16Array(fw * fh);
  const tiles = new Map<number, Uint8Array>();
  // Walk in 4x4 tile blocks so the layout's own cache stays warm.
  for (let bj = 0; bj < nz; bj += 5) for (let bi = 0; bi < nx; bi += 5) for (let tj = bj; tj < Math.min(nz, bj + 5); tj++) for (let ti = bi; ti < Math.min(nx, bi + 5); ti++) {
    const t = new Uint8Array(T * T);
    let any = false;
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const ci = ti * T + i, cj = tj * T + j, x = (i0 + ci) * CELL, z = (j0 + cj) * CELL, p = mod.at(x, z);
      if (!p) continue;
      const y = mod.pieceY(p, x, z), l = p.road ? 0 : mod.lift(x, z, y - KERB_HEIGHT);
      any = true;
      t[j * T + i] = classOf(p, !!(p.f & (F_MEDIAN | F_ISLAND)), l);
      const k = Math.round(cj / FLOOR_STEP) * fw + Math.round(ci / FLOOR_STEP);
      sum[k] += y - (p.road ? 0 : raised(l)) - city.ground(x, z); cnt[k]++;
    }
    if (any) tiles.set(tj * nx + ti, t);
  }
  // Fill the floor outward with a taper so that heights stay continuous at the pavement edge.
  let F = new Float32Array(fw * fh), known = new Uint8Array(fw * fh);
  for (let k = 0; k < F.length; k++) if (cnt[k]) { F[k] = sum[k] / cnt[k]; known[k] = 1; }
  for (let it = 0; it < 2; it++) {
    const G = F.slice(), K = known.slice();
    for (let j = 1; j < fh - 1; j++) for (let i = 1; i < fw - 1; i++) {
      const k = j * fw + i;
      if (known[k]) continue;
      let s = 0, n = 0;
      for (const o of [-1, 1, -fw, fw]) if (known[k + o]) { s += F[k + o]; n++; }
      if (n) { G[k] = (s / n) * (it ? 0.5 : 1); K[k] = 1; }
    }
    F = G; known = K;
  }
  const floor = new Map<number, number>();
  for (let k = 0; k < F.length; k++) if (Math.abs(F[k]) >= 0.04) floor.set(k, F[k]);
  const stops = new Float64Array(d.edges.length * 2).fill(-1);
  for (const j of d.junctions) for (const a of j.arms) {
    const e = d.edges[a.edge];
    if ((a.atA ? e.bwd : e.fwd).length) stops[e.id * 2 + (a.atA ? 0 : 1)] = stopLineS(city, e, !a.atA);
  }
  const strips: FootBuild['strips'] = [];
  for (let x = c.minX; x < c.maxX; x += 256) for (let z = c.minZ; z < c.maxZ; z += 256) {
    for (const s of plantingStrips(city, { minX: x, minZ: z, maxX: x + 256, maxZ: z + 256 })) strips.push({ ...s, pts: simplify(s.pts, 0.25) });
  }
  return { i0, j0, nx, nz, tiles, floor, strips, colliders, stops };
}

export function writeFoot(d: RoadData, file: string) {
  const city = new City(d), b = buildFoot(city, layerColliders(city));
  const gz = zlib.gzipSync(encodeFootData(d, b), { level: 9 });
  fs.writeFileSync(file, gz);
  console.log(`${file}: ${(gz.length / 1e6).toFixed(2)} MB, ${b.tiles.size} tiles, ${b.strips.length} strips, ${b.colliders.length} colliders`);
}

export default async function main([dir = 'public/__cursor/assets/roads', out = dir]: string[]) {
  const buf = fs.readFileSync(path.join(dir, ROAD_BIN_FILE));
  fs.mkdirSync(out, { recursive: true });
  writeFoot(await decodeRoadDataAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer), path.join(out, FOOT_FILE));
}
