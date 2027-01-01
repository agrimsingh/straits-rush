// Shape of the remodelled conservatories. The walk-in venue keeps using FD, whose shape is unchanged.
import { pointInRing } from '../_kit/meta';
import { VERGES } from './layout';
import { CANOPY_RING, CF, Dome, FD, PASSAGE, Polyline, RIBBONS, RIBBON_LINES, TRACK, TRACK_KEEP, WALK, mix, sat, sstep, type Arch, type Chord, type P2 } from './shape';

/** Dome drawn by the remodel. `src` is the dome the interior layout uses. */
export class GeoDome extends Dome {
  src!: Dome;
}

function visual(src: Dome, spec = src.spec): GeoDome {
  const D = new GeoDome(spec);
  D.src = src;
  VERGES.set(D, VERGES.get(src)!);
  return D;
}

/** Glazing height where it crosses an arch plane at station s. */
function under(D: Dome, a: { c: Chord; lean: number }, s: number, guess: number) {
  let y = guess;
  for (let i = 0; i < 8; i++) { const p = D.onArch(a, s, y); y = mix(y, D.heightAt(p[0], p[2]), 0.7); }
  return y;
}

/** Glazing profile in an arch plane, sampled densely on the steep north face. */
export function shellIn(D: Dome, a: { c: Chord; lean: number }, n = 160): P2[] {
  const out: P2[] = [], A = D.spec.a;
  for (let j = 1; j < n; j++) {
    const f = j / n;
    // Half the samples go to the north face, crowded toward the foot.
    const t = f < 0.5 ? A * (f * 2) : 1 - (1 - A) * Math.pow(1 - (f - 0.5) * 2, 2.2);
    const s = t * a.c.L, y = Math.abs(a.lean) > 0.01 ? under(D, a, s, D.yOn(a.c, t)) : D.yOn(a.c, t);
    if (y > 0.6) out.push([s, y]);
  }
  return out;
}

function retarget(D: Dome, a: Arch): Arch {
  const shell = shellIn(D, a);
  return {
    ...a, pts: a.pts.map((p) => {
      let g = shell[0], best = Infinity;
      for (const q of shell) { const d = (q[0] - p.s) ** 2 + (q[1] - p.y) ** 2; if (d < best) { best = d; g = q; } }
      return { ...p, t: sat(g[0] / a.c.L), gapS: g[0], gapY: g[1] };
    }),
  };
}

const ROOFS = RIBBONS.map((r, i) => ({ r, L: RIBBON_LINES[i] })).filter((o) => !o.r.over);

/** Arch that follows the glazing at a steady clearance and lands close to it. */
function hugArch(D: Dome, i: number, lean: number, stand: number, clear: number): Arch {
  const sp = D.spec, c = D.makeChord(i), k = c.h / (sp.H - sp.base), plane = { c, lean };
  const slim = mix(0.8, 1, sstep(0.4, 0.95, k));
  const hdAt = (t: number) => sp.depth * 0.5 * slim * mix(0.45, 1, sstep(0, sp.a + 0.12, t));
  const back = pointInRing(c.s[0] - c.d[0] * 2, c.s[1] - c.d[1] * 2, CANOPY_RING) ? 0.6 : sp.back;
  const footS: P2 = [-back, -1.2], footN: P2 = [c.L + stand, -1.2];
  const gap = clear * (0.75 + 0.25 * k);
  const shell = shellIn(D, plane);
  const cloud: P2[] = [footS, footN];
  for (const [s, y] of shell) {
    const t = s / c.L, r = gap + hdAt(t);
    // A little more room around the nose.
    const nose = r * (1 + 0.2 * sstep(sp.a - 0.05, sp.a + 0.12, t) * (1 - sstep(0.9, 0.99, t)));
    for (let q = -2; q <= 10; q++) {
      const an = (Math.PI * q) / 8;
      cloud.push([Math.min(footN[0] - 0.2, Math.max(footS[0] + 0.2, s + Math.cos(an) * nose)), Math.max(-1, y + Math.sin(an) * r)]);
    }
  }
  cloud.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  let hull: P2[] = [];
  for (const p of cloud) {
    while (hull.length > 1) {
      const A = hull[hull.length - 2], B = hull[hull.length - 1];
      if ((B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]) >= 0) hull.pop(); else break;
    }
    hull.push(p);
  }
  const N = 160, line = new Polyline(hull);
  hull = Array.from({ length: N + 1 }, (_, j) => line.at((line.length * j) / N));
  hull = hull.map(([s, y], j) => {
    const f = j / N, p = hull[Math.max(0, j - 1)], q = hull[Math.min(N, j + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    // The southern leg bows outward.
    const bow = (0.4 + 0.9 * (1 - sstep(0.2, 0.6, f))) * Math.sin(Math.PI * f) * k;
    return [s - ((q[1] - p[1]) / l) * bow, y + ((q[0] - p[0]) / l) * bow];
  });
  for (let it = 0; it < 30; it++) {
    const cp = hull;
    hull = cp.map((p, j) => (j === 0 || j === N ? p : [(cp[j - 1][0] + 2 * p[0] + cp[j + 1][0]) / 4, (cp[j - 1][1] + 2 * p[1] + cp[j + 1][1]) / 4]));
  }
  return retarget(D, { i, c, lean, k: slim, pts: hull.map(([s, y]) => ({ s, y, t: 0, hd: hdAt(sat(s / c.L)), gapS: 0, gapY: 0 })) });
}

function refitCloud(): GeoDome {
  const sp = CF.spec;
  const n0 = CF.north.locate(...sp.north[0]).s, n1 = CF.north.locate(...sp.north[2]).s, nm = CF.north.locate(...sp.north[1]).s;
  // Bays in the photographs are close to even across the fan.
  const mid = CF.north.at(mix(nm, (n0 + n1) / 2, 0.7));
  const D = visual(CF, { ...sp, north: [sp.north[0], mid, sp.north[2]], a: 0.7, pN: 2.6, eN: 0.52, standoff: 4.6, gap: 1.5 });
  const stand = D.arches.map((a) => {
    const c = a.c;
    const free = (s: number) => {
      const x = c.s[0] + c.d[0] * s, z = c.s[1] + c.d[1] * s;
      return TRACK.locate(x, z).d > TRACK_KEEP + 0.7 && WALK.locate(x, z).d > 4.5 && ROOFS.every((r) => r.L.locate(x, z).d > r.r.w * 0.35 + 2);
    };
    let v = D.spec.standoff;
    while (v > 3.4 && !free(c.L + v)) v -= 0.2;
    return v;
  });
  D.arches = D.arches.map((a, i) => hugArch(D, i, a.lean, stand[i], D.spec.gap));
  // By day the arches still stop clear of the passage.
  D.keep = PASSAGE;
  return D;
}

function keep(src: Dome): GeoDome {
  const D = visual(src);
  D.arches = src.arches.map((a) => retarget(D, a));
  return D;
}

let domes: { fd: GeoDome; cf: GeoDome } | undefined;
export function geoDomes() {
  return (domes ??= { fd: keep(FD), cf: refitCloud() });
}
