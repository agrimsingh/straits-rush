/** What the roads ground layer actually draws: lawn, paving and sunken waterfront terraces. */
import type { Obstacles } from '../../roads/furniture/obstacles';
import { loadObstacles } from '../../roads/furniture/obstacles-load';
import { columnZ, isLamp, sizeOf, toWorld } from '../../roads/furniture/specs';
import type { City as RoadCity } from '../../roads/kit/city';
import { rasterCover } from '../../roads/ground/cover';
import { isInset, layoutOf, segKind, type St } from '../../roads/ground/layout';
import { walkStyle } from '../../roads/ground/paths';
import { zoneAt } from '../../roads/ground/zones';
import type { R2 } from './geom';

export const SOFT_N = 128;
export interface DrawnGround {
  /** SOFT_N² cells, 1 where the ground is lawn or planting. */
  soft: Uint8Array;
  pave: R2[];
  /** Sunken steps and lower walks below the quay edge. */
  ledges: R2[];
  paths: { pts: R2; half: number }[];
}

export function drawnGround(city: RoadCity): ((tx: number, tz: number) => DrawnGround) | null {
  try {
    if (!city?.data?.shores || typeof city.memo !== 'function') return null;
    const L = layoutOf(city);
    const along = new Map<number, boolean>();
    return (tx, tz) => {
      const R = { minX: tx * 256, minZ: tz * 256, maxX: tx * 256 + 256, maxZ: tz * 256 + 256 };
      const px = rasterCover(city, R, SOFT_N, L.paintIn(R), false), soft = new Uint8Array(SOFT_N * SOFT_N);
      for (let i = 0; i < soft.length; i++) soft[i] = px[i * 4] > 110 || px[i * 4 + 1] > 90 ? 1 : 0;
      const out: DrawnGround = { soft, pave: [], ledges: [], paths: [] };
      const at = (o: St, d: number): [number, number] => [o.x + o.nx * d, o.z + o.nz * d];
      for (const { r, i } of L.segsIn(R, 14)) {
        const a = r.st[i], b = r.st[i + 1], kind = segKind(a, b);
        if (kind === 'bank' || kind === 'revetment') continue;
        const inset = isInset(kind);
        const ia = inset ? a.d + 0.4 : 0.3, ib = inset ? b.d + 0.4 : 0.3;
        if (inset) out.ledges.push([at(a, -1), at(b, -1), at(b, ib + 0.2), at(a, ia + 0.2)]);
        const wa = Math.max(ia, a.pave), wb = Math.max(ib, b.pave);
        if (wa - ia + (wb - ib) > 0.5) out.pave.push([at(a, ia), at(b, ib), at(b, wb), at(a, wa)]);
      }
      for (const e of city.edgesIn(R, 8)) {
        if (e.grade !== 'ground' || !(e.walkL > 0 || e.walkR > 0)) continue;
        out.paths.push({ pts: line(e.pts), half: e.width / 2 + Math.max(e.walkL || 0, e.walkR || 0) });
      }
      for (const w of city.walksIn(R, 6)) {
        if (w.owner !== 'ground' || w.grade !== 'ground' || w.pts.length < 6) continue;
        const p = w.pts;
        let skip = along.get(w.id);
        if (skip === undefined) {
          let hit = 0, tot = 0;
          for (let i = 0; i + 5 < p.length; i += 3) {
            const ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], l = Math.hypot(ex, ez) || 1e-6;
            tot += l; if (L.pavedAlong(p[i] + ex / 2, p[i + 2] + ez / 2, ex / l, ez / l)) hit += l;
          }
          along.set(w.id, (skip = w.kind !== 'cycleway' && hit > tot * 0.6));
        }
        const half = walkStyle(w, zoneAt(p[0], p[2])).width / 2;
        if (!skip) { out.paths.push({ pts: line(p), half }); continue; }
        for (let i = 0; i + 5 < p.length; i += 3) {
          const ex = p[i + 3] - p[i], ez = p[i + 5] - p[i + 2], l = Math.hypot(ex, ez) || 1e-6;
          if (!L.pavedAlong(p[i] + ex / 2, p[i + 2] + ez / 2, ex / l, ez / l, 3)) out.paths.push({ pts: [[p[i], p[i + 2]], [p[i + 3], p[i + 5]]], half });
        }
      }
      return out;
    };
  } catch { return null; }
}
function line(p: ArrayLike<number>): R2 { const o: [number, number][] = []; for (let i = 0; i + 2 < p.length; i += 3) o.push([p[i], p[i + 2]]); return o; }

export interface Shelter { x: number; y: number; z: number; h: number; len: number; front: number; back: number; n: number }
export interface DrawnProps { shelters: Shelter[]; solid: { x: number; z: number; r: number }[] }

/** Bus shelters and bulkier street furniture as the roads furniture layer places them. */
export async function drawnProps(city: RoadCity): Promise<((tx: number, tz: number) => DrawnProps) | null> {
  try {
    if (!city?.data?.shores || typeof city.memo !== 'function') return null;
    const plan: Obstacles = await loadObstacles(city);
    return (tx, tz) => {
      const out: DrawnProps = { shelters: [], solid: [] };
      for (const it of plan.query({ minX: tx * 256, minZ: tz * 256, maxX: tx * 256 + 256, maxZ: tz * 256 + 256 })) {
        if (it.k === 'shelter') {
          const D = it.depth ?? 2.4, len = it.len ?? 9, cz = columnZ(it.style ?? 'modern', D);
          out.shelters.push({ x: it.x, y: it.y, z: it.z, h: it.h, len, front: -D / 2, back: cz - 0.9, n: Math.min(16, 5 + (it.services ?? 3)) });
          for (let u = -len / 2; u <= len / 2; u += 0.8) { const [x, z] = toWorld(it.x, it.z, it.h, u, cz - 0.3); out.solid.push({ x, z, r: 0.45 }); }
          continue;
        }
        const [r, half] = sizeOf(it.k);
        if (r < 0.3 && !isLamp(it.k)) continue;
        const n = Math.ceil(half / 0.6);
        for (let q = -n; q <= n; q++) { const [x, z] = toWorld(it.x, it.z, it.h, n ? (q / n) * half : 0, 0); out.solid.push({ x, z, r: r * 0.8 }); }
      }
      return out;
    };
  } catch { return null; }
}
