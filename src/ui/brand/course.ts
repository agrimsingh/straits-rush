/** Smoothed course outlines with water stretches marked. */
import type { TrackInfo } from '../core/catalog';

type XZ = { x: number; z: number };
export interface Course { pts: XZ[]; wet: boolean[] }
const cache = new WeakMap<object, Course>();

function wetTest(t: Partial<TrackInfo>): ((p: XZ, i: number, n: number) => boolean) | null {
  const def = t.def;
  if (!def) return null;
  try {
    const samples: { pos: XZ; mode: string }[] | undefined = def.params?.track?.paths?.[0]?.samples;
    if (samples?.length) {
      if (!samples.some((s) => s.mode === 'water')) return null;
      const step = Math.max(1, Math.floor(samples.length / 600)), thin = samples.filter((_, i) => i % step === 0);
      return (p) => {
        let best = Infinity, wet = false;
        for (const s of thin) { const d = (s.pos.x - p.x) ** 2 + (s.pos.z - p.z) ** 2; if (d < best) { best = d; wet = s.mode === 'water'; } }
        return wet;
      };
    }
    const L = t.length ?? 0;
    const zones = (def.water ?? []).filter((w) => w.drivable !== false && w.shape.sStart !== undefined && w.shape.sEnd !== undefined && (!w.shape.route || w.shape.route === def.main.id));
    if (L > 0 && zones.length) return (_, i, n) => { const s = (i / n) * L; return zones.some((w) => s >= w.shape.sStart! && s <= w.shape.sEnd!); };
  } catch { /* plain outline */ }
  return null;
}

export function courseOf(t: Partial<TrackInfo>, closed: boolean): Course {
  const src = t.outline ?? [];
  const hit = cache.get(src);
  if (hit) return hit;
  let pts: XZ[] = src.map((p) => ({ x: p.x, z: p.z }));
  const test = wetTest(t);
  let wet = pts.map((p, i) => (test ? test(p, i, Math.max(1, pts.length - 1)) : false));
  if (closed && pts.length > 2 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].z - pts[pts.length - 1].z) < 1) { pts.pop(); wet.pop(); }
  // Corner cutting rounds off faceted control points.
  for (let pass = 0; pass < (pts.length < 80 ? 3 : 2) && pts.length > 2; pass++) {
    const n = pts.length, np: XZ[] = [], nw: boolean[] = [];
    const mix = (a: XZ, b: XZ, k: number) => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });
    if (!closed) { np.push(pts[0]); nw.push(wet[0]); }
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      np.push(mix(pts[i], pts[j], 0.25), mix(pts[i], pts[j], 0.75)); nw.push(wet[i], wet[j]);
    }
    if (!closed) { np.push(pts[n - 1]); nw.push(wet[n - 1]); }
    pts = np; wet = nw;
  }
  const out = { pts, wet };
  if (t.outline) cache.set(src, out);
  return out;
}
