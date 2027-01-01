// Pedestrianised streets that keep an asphalt carriageway between the frontages.
import type { City } from '../kit/city';
import { bbox, clamp, cumulative, frameAt, offX, offZ, rectsOverlap, type Frame } from '../kit/geom';
import type { TileCtx } from '../kit/layer';
import { isTarmacWalk } from '../kit/streets';
import { SURFACE_ID } from '../kit/surfaces';
import type { Rect } from '../kit/types';
import { model } from './footway';
import { Sculpt, UP, type V } from './sculpt';

/** A straight strip of asphalt. `lines` holds the stretches of each side that carry double yellow lines. */
export interface TarmacWalk { f: Frame; len: number; half: number; box: Rect; lines: { side: 1 | -1; s0: number; s1: number }[] }

/** Height above the terrain, clear of ground paving laid over the same spot. */
export const TARMAC_TOP = 0.06;
const WALKWAY = 1.6;

export const tarmacAt = (w: TarmacWalk, s: number, l: number): [number, number] => [w.f.x + w.f.dx * s + w.f.dz * l, w.f.z + w.f.dz * s - w.f.dx * l];

export function tarmacWalks(city: City): TarmacWalk[] {
  return city.memo('surface:tarmac', () => {
    const mod = model(city), out: TarmacWalk[] = [];
    // one strip per street, so joined pieces share a centreline
    const runs = new Map<string, number[]>();
    for (const w of city.data.walks) {
      if (!isTarmacWalk(w) || w.pts.length < 6) continue;
      const key = w.name ?? '', r = runs.get(key), p = Array.from(w.pts), near = (a: number[], i: number, b: number[], j: number) => Math.hypot(a[i] - b[j], a[i + 2] - b[j + 2]) < 0.5;
      if (!r) runs.set(key, p);
      else if (near(r, r.length - 3, p, 0)) r.push(...p.slice(3));
      else if (near(r, 0, p, p.length - 3)) r.unshift(...p.slice(0, -3));
      else runs.set(key + w.id, p);
    }
    for (const pts of [...runs.values()].sort((a, b) => b.length - a.length)) {
      const cum = cumulative(pts), L = cum[cum.length - 1], k = pts.length - 3;
      const len0 = Math.hypot(pts[k] - pts[0], pts[k + 2] - pts[2]), dx = (pts[k] - pts[0]) / len0, dz = (pts[k + 2] - pts[2]) / len0;
      const f: Frame = { x: pts[0], y: pts[1], z: pts[2], dx, dz, s: 0 };
      const reach = (q: Frame, sg: number) => { for (let o = 1; o < 10; o += 0.25) if (city.buildingAt(offX(q, o * sg), offZ(q, o * sg))) return o; return NaN; };
      const A: number[] = [], B: number[] = [];
      for (let s = 4; s < L - 4; s += 4) {
        const q = frameAt(pts, cum, s), a = reach(q, 1), b = reach(q, -1);
        if (a > 0) A.push(a); if (b > 0) B.push(b);
      }
      const low = (v: number[]) => (v.length ? v.sort((p, q) => p - q)[v.length >> 2] : 5);
      const a = low(A), b = low(B), shift = (a - b) / 2, half = clamp((a + b) / 2 - WALKWAY, 2.6, 4.2);
      f.x += dz * shift; f.z -= dx * shift;
      const w: TarmacWalk = { f, len: len0, half, box: bbox(pts, 3), lines: [] };
      const road = (s: number) => { const [x, z] = tarmacAt(w, s, 0); return !!mod.asphalt(x, z, city.ground(x, z)); };
      let s0 = 0, s1 = len0;
      while (s0 < s1 && road(s0)) s0 += 0.5;
      while (s1 > s0 && road(s1)) s1 -= 0.5;
      [f.x, f.z] = tarmacAt(w, s0, 0);
      w.len = s1 - s0;
      // a side street stops at the edge of the street it leaves
      const host = out.find((o) => inside(o, f.x, f.z, 6));
      if (host) {
        let t = 0; while (t < w.len && inside(host, ...tarmacAt(w, t, 0), -0.05)) t += 0.1;
        [f.x, f.z] = tarmacAt(w, t, 0); w.len -= t;
      }
      w.box = bbox([...tarmacAt(w, 0, half), ...tarmacAt(w, w.len, -half), ...tarmacAt(w, 0, -half), ...tarmacAt(w, w.len, half)]);
      for (const side of [1, -1] as const) w.lines.push({ side, s0: host ? 1.5 : 1, s1: w.len - 1 });
      if (host) for (const side of [1, -1] as const) {
        // open the host's kerb line across the mouth
        const [x, z] = tarmacAt(w, 1, 0), ox = x - host.f.x, oz = z - host.f.z;
        if ((ox * host.f.dz - oz * host.f.dx) * side <= 0) continue;
        const at = ox * host.f.dx + oz * host.f.dz, g = half + 1;
        host.lines = host.lines.flatMap((q) => (q.side !== side || at < q.s0 || at > q.s1 ? [q] : [{ side, s0: q.s0, s1: at - g }, { side, s0: at + g, s1: q.s1 }]));
      }
      out.push(w);
    }
    return out;
  });
}

function inside(w: TarmacWalk, x: number, z: number, pad: number) {
  const ox = x - w.f.x, oz = z - w.f.z, s = ox * w.f.dx + oz * w.f.dz, l = ox * w.f.dz - oz * w.f.dx;
  return s > -pad && s < w.len + pad && Math.abs(l) < w.half + pad;
}

export function buildTarmac(ctx: TileCtx) {
  for (const w of tarmacWalks(ctx.city)) {
    if (!rectsOverlap(w.box, ctx.rect)) continue;
    const S = new Sculpt(ctx.mesh('solid:flat')), n = Math.ceil(w.len / 4), step = w.len / n;
    const P = (s: number, l: number, h = TARMAC_TOP): V => { const [x, z] = tarmacAt(w, s, l); return [x, ctx.city.ground(x, z) + h, z]; };
    S.use(SURFACE_ID.asphalt, 1.05);
    for (let i = 0; i < n; i++) {
      const a = i * step, b = a + step, c = P(a + step / 2, 0);
      if (!ctx.owns(c[0], c[2]) || (!ctx.clear.empty && ctx.clear.blocked('cut', c[0], c[2], w.half, c[1], c[1] + 0.5))) continue;
      const H = w.half;
      S.q(P(a, -H), P(b, -H), P(b, H), P(a, H), UP, [-H, a, -H, b, H, b, H, a]);
      for (const sg of [1, -1]) S.q(P(a, sg * H, -0.1), P(b, sg * H, -0.1), P(b, sg * H), P(a, sg * H), [w.f.dz * sg, 0, -w.f.dx * sg]);
    }
    S.m.use(0);
  }
}
