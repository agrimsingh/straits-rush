// Royal and foxtail palms. Near fronds are built from curved groups of fine leaflets on deep,
// arching crowns; the lowest royal fronds hang below the crownshaft.
import { Rng, clamp01, cross, dot, madd, mix, mul, norm, rotate, sub, type V3 } from '../../../../core/build';
import type { PlantLod } from '../../../../core/model';
import { GOLD, Kit, UP, along, horiz, lerp, sstep, vary, type Man } from '../frangipani/kit';

export interface PalmForm {
  kind: 'r' | 'f';
  H: number; trunk: number; R: number; taper: number; flare: number; bulge: [number, number, number]; lean: number;
  bark: string; barkTint: V3; sheath: number; sheathR: number; sheathTint: V3;
  /** Frond count, length, launch and tip elevation from youngest to oldest, and how late the arch bends. */
  n: number; L: number; e0: [number, number]; e1: [number, number]; bend: number; core: number; twist: number;
  /** Number of lowest fronds that hang steeply. */
  hang: number;
  /** How much longer the rising and hanging fronds are than the level ones, which deepens the crown. */
  depth: number;
  /** Leaflet layout: bare petiole share, leaflet length / frond length, sweep, planes, droop and gravity. */
  petiole: number; span: number; tip: number; sweep: [number, number]; planes: number[]; far: number[]; droop: number; grav: number; jit: number;
  /** Leaflet groups per frond and the width of one group in metres. */
  groups: number; width: number;
  rachis: V3; rachisR: number; tint: V3; aged: V3; shade: number;
  /** Fitted height and crown width in metres. */
  size: [number, number];
  gain: number[]; cover: number[]; tone?: V3; sway: number; branchSway: number; clear: number;
}

interface Frond { P: V3[]; T: V3[]; S: V3[]; N: V3[]; L: number; age: number; seed: number; phase: number; tint: V3; fold: number; sag: number }

function spine(o: V3, az: number, e0: number, e1: number, L: number, k: number, yaw: number, roll: number, twist: number) {
  const P: V3[] = [], T: V3[] = [], S: V3[] = [], N: V3[] = [];
  let p = o;
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, a = az + yaw * t, e = lerp(e0, e1, Math.pow(t, k)), h = horiz(a);
    const d: V3 = [h[0] * Math.cos(e), Math.sin(e), h[2] * Math.cos(e)], s = rotate([-h[2], 0, h[0]], d, roll + twist * sstep(0, 1, t));
    P.push(p); T.push(d); S.push(s); N.push(cross(s, d)); p = madd(p, d, L / 16);
  }
  return { P, T, S, N, L };
}
const frame = (f: Frond, t: number) => ({ p: along(f.P, t), T: norm(along(f.T, t)), S: norm(along(f.S, t)), N: norm(along(f.N, t)) });

export function growPalm(F: PalmForm, seed: string) {
  const r = new Rng(seed), H = F.trunk + F.sheath, dir = horiz(r.range(0, 6.28)), side = horiz(r.range(0, 6.28)), ph = r.range(0, 6);
  const at = (y: number): V3 => { const f = clamp01(y / H), p = madd(mul(dir, F.lean * f), side, Math.sin(f * 4 + ph) * 0.04 * f); return [p[0], y, p[2]]; };
  const rad = (y: number) => { const u = clamp01(y / F.trunk); return F.R * lerp(1, F.taper, u) * (1 + F.bulge[1] * Math.exp(-(((u - F.bulge[0]) / F.bulge[2]) ** 2))) * (1 + F.flare * Math.exp(-Math.max(0, y) / 0.4)); };
  const top = at(H), a0 = r.range(0, 6.28), fronds: Frond[] = [];
  const tn = F.tone ?? [1, 1, 1], plant: V3 = [F.tint[0] * tn[0], F.tint[1] * tn[1], F.tint[2] * tn[2]];
  for (let i = 0; i < F.n; i++) {
    const age = i / (F.n - 1), spear = i === 0, hang = i >= F.n - F.hang;
    // Hanging fronds, and every foxtail frond, take evenly spaced bearings so the crown stays balanced.
    const m = F.n - F.hang - 1;
    const az = hang ? a0 + 1 + ((i - (F.n - F.hang)) / F.hang) * 6.28 + r.gauss() * 0.3
      : F.kind === 'f' && !spear ? a0 + ((((i - 1) * (m % 5 ? 5 : 3)) % m) / m) * 6.28 + r.gauss() * 0.14 : a0 + i * GOLD + r.gauss() * 0.2;
    const e0 = spear ? (F.kind === 'r' ? 1.3 : 1.4) : lerp(F.e0[0], F.e0[1], age) + r.gauss() * 0.08 + (hang ? 0.15 : 0);
    const e1 = spear ? (F.kind === 'r' ? 0.6 : 0.9) : hang ? r.range(-1.75, -1.5) : Math.max(-1.9, lerp(F.e1[0], F.e1[1], age) + r.gauss() * 0.15);
    const L = F.L * (spear ? 0.7 : r.range(0.93, 1.07) * lerp(0.92, 1, sstep(0, 0.3, age)) * (1 + F.depth * (e0 + e1 > 0 ? 0.5 : 1) * Math.abs(Math.sin((e0 + e1) / 2)) ** 1.5));
    const o = madd(at(H - age * F.core), horiz(az), rad(H) * (spear ? 0.2 : 0.6));
    const tone = mix(mix([1.08, 1.1, 0.94], [1, 1, 1], sstep(0.05, 0.4, age)), F.aged, sstep(0.5, 1, age));
    fronds.push({ ...spine(o, az, e0, e1, L, hang ? 1.15 : F.bend * r.range(0.85, 1.2), r.gauss() * 0.18, r.gauss() * 0.12, (r.chance(0.5) ? 1 : -1) * F.twist * r.range(0.3, 1.2)),
      age, seed: r.int(1e6), phase: r.next(), fold: spear ? 0.7 : (1 - sstep(0.05, 0.25, age)) * 0.35, sag: lerp(0.75, 1.25, age) * r.range(0.85, 1.15),
      tint: vary(r, [plant[0] * tone[0], plant[1] * tone[1], plant[2] * tone[2]], 0.07) });
  }
  return { F, H, at, rad, top, fronds, seed: r.int(1e6) };
}
type Grown = ReturnType<typeof growPalm>;

/** Points along one leaflet from its root on the rachis. */
function leaflet(F: PalmForm, f: Frond, fr: ReturnType<typeof frame>, u: number, side: number, dih: number, L: number, sweep: number, droop: number, n: number): V3[] {
  const out = [fr.p], brush = F.kind === 'f', cs = Math.cos(sweep), ss = Math.sin(sweep);
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n, d = brush ? dih : dih - droop * (0.25 * a + 1.5 * a * a);
    const v = norm(madd(madd(mul(fr.S, side * Math.cos(d) * cs), fr.N, Math.sin(d) * cs), fr.T, ss));
    // Tips give way to gravity more than roots, which softens the outline.
    const g = Math.min(1, F.grav * f.sag * (0.2 + a * 1.3) * (0.8 + 0.3 * u)) * (1 - f.fold);
    out.push(madd(out[i], norm([v[0] * (1 - g * 0.4), v[1] * (1 - g * 0.6) - g, v[2] * (1 - g * 0.4)]), L / n));
  }
  return out;
}

function frond(k: Kit, F: PalmForm, f: Frond, scale: number) {
  const r = new Rng(f.seed), lod = k.lod, brush = F.kind === 'f', t0 = F.petiole;
  const wind = (t: number, a: number) => ({ phase: f.phase, osc: Math.min(1, t * t * 0.9 + t * 0.1 + a * 0.08), flutter: a * 0.9 });
  const surf = (p: V3, t: number, a: number, c: V3, top = 0.5) => {
    // Shaded core, open and slightly warmer outer leaflets; older, lower fronds sit in shade.
    // Each frond is lit on its upper side and shaded beneath, so neighbouring fronds stay distinct.
    const o = sstep(t0, 0.55, t);
    const far = lod > 1 && !brush;
    if (far) {
      // Beyond shadow range and in impostors the hero shading treats low visibility as a deep tree
      // interior and darkens and cools distant leaves. Open palm crowns keep high visibility and a warmer tint.
      const g = lerp(0.86, 1.1, o) * lerp(0.96, 1.06, a) * lerp(1.1, 1 - F.shade * 0.5, f.age) * lerp(0.9, 1.12, top);
      return k.surf(p, [c[0] * g * 1.08, c[1] * g, c[2] * g * 0.88], clamp01(lerp(lod === 2 ? 0.76 : 0.84, 1, o * 0.65 + a * 0.35) - f.age * 0.05 + (top - 0.5) * 0.12), wind(t, a));
    }
    const g = lerp(0.76, 1.1, o) * lerp(0.94, 1.08, a) * lerp(1.1, 1 - F.shade, f.age) * lerp(0.8, 1.2, top);
    return k.surf(p, [c[0] * g * lerp(0.96, 1.04, o), c[1] * g, c[2] * g * lerp(1.04, 0.97, o)], clamp01(lerp(0.5, 1, o * 0.65 + a * 0.35) - f.age * F.shade * 0.6 + (top - 0.5) * 0.3), wind(t, a));
  };
  // Distant normals lean skyward, so hanging fronds are not shaded like the underside of a dense crown.
  const farN = (p: V3): V3 => { const r = k.radial(p); return norm([r[0] * 0.9, (lod === 2 ? 0.55 : 0.7) + r[1] * 0.4, r[2] * 0.9]); };
  const env = (u: number) => (u < 0.38 ? lerp(brush ? 0.55 : 0.6, 1, Math.sin((u / 0.38) * 1.5708)) : lerp(1, F.tip, ((u - 0.38) / 0.62) ** 1.6));
  const dihOf = (d: number) => (brush ? d : lerp(d, 1.2 + (d - 0.3) * 0.3, f.fold));
  const lenOf = (u: number) => f.L * F.span * env(u) * (brush ? 1 - f.fold * 0.6 : 1 - f.fold * 0.3) * scale;

  if (lod < 2 || (lod === 2 && t0 > 0.1)) {
    const segs = k.pick(6, 3, 1, 0), end = k.pick(0.85, 0.5, 0.3, 0), P: V3[] = [], R: number[] = [];
    for (let i = 0; i <= segs; i++) { const t = (i / segs) * end; P.push(along(f.P, t)); R.push(F.rachisR * (1 - t * 0.95) * (i ? 1 : 1.4)); }
    k.tube('skin', P, R, { sides: 3, tint: F.rachis, ao: (q) => lerp(0.6, 0.95, q), wind: (q) => wind(q * end, 0), stretch: 3 });
  }

  if (lod === 0) {
    const segs = 2, w0 = r.range(0, 6), w1 = r.range(0, 6);
    for (let i = 0; i < F.groups; i++) {
      const u = (i + r.next() * 0.8) / F.groups, t = lerp(t0, 0.99, u), fr = frame(f, t), side = i % 2 ? 1 : -1;
      // Leave the crowded centre of the royal crown a little more open.
      if (!brush && u < 0.25 && r.chance(0.2)) continue;
      const wave = Math.sin(u * 9 + w0 + side) * 0.6 + Math.sin(u * 21 + w1) * 0.4;
      const dih = brush ? i * GOLD + r.gauss() * 0.25 : dihOf(F.planes[Math.floor(i / 2) % F.planes.length] + 0.2 * (1 - u) + (wave * 0.7 + r.gauss() * 0.5) * F.jit);
      const L = lenOf(u) * r.range(0.9, 1.08);
      const P = leaflet(F, f, fr, u, brush ? 1 : side, dih, L, lerp(F.sweep[0], F.sweep[1], u * u) + r.gauss() * 0.05 + f.fold * 0.5, F.droop * f.sag * r.range(0.75, 1.25) * (1 - f.fold), segs);
      const W = F.width * r.range(0.9, 1.15) * lerp(1, 0.6, sstep(0.6, 1, u)), roll = r.gauss() * (brush ? 0.9 : 0.25), tw = r.gauss() * 0.25;
      let c = vary(r, f.tint, 0.08);
      if (r.chance(0.01 + f.age * 0.03)) c = [c[0] * 1.25, c[1] * 1.08, c[2] * 0.85];
      const top = clamp01(0.5 + 0.9 * norm(sub(P[1], P[0]))[1]);
      const D = P.map((_, j) => norm(sub(P[Math.min(segs, j + 1)], P[Math.max(0, j - 1)])));
      const X = D.map((d, j) => rotate(norm(madd(fr.T, d, -dot(fr.T, d))), d, roll + tw * j));
      k.grid(`${F.kind}${r.int(3)}`, segs, 1, (j, s) => {
        const a = j / segs, p = madd(P[j], X[j], (s - 0.5) * W * lerp(0.85, 1.2, a));
        return [p, a, s, k.shade(p, brush ? norm(madd(D[j], UP, 0.4)) : cross(D[j], X[j]), 0.5), surf(p, t, a, c, top)];
      });
    }
    return;
  }

  // Distant levels: the same leaflet curves carried by shared strips of many leaflets.
  const planes = lod === 3 ? F.far.slice(0, brush ? 3 : 2) : lod === 2 && !brush ? F.far.slice(0, 2) : F.far;
  const rows = k.pick(0, 6, 4, brush ? 3 : 4), cols = lod === 1 ? 2 : 1;
  const R = lod === 1 ? 2 : 1, seg = Math.max(2, Math.round(rows / R));
  for (const plane of planes) for (const side of [-1, 1]) for (let q = 0; q < R; q++) {
    const flip = r.chance(0.5), c = vary(r, f.tint, 0.06), dj = r.gauss() * F.jit * 0.4;
    const S = Array.from({ length: seg + 1 }, (_, j) => {
      const u = (q + j / seg) / R, t = lerp(t0, 1, u), fr = frame(f, t);
      const d = brush ? plane + dj + (side < 0 ? 0.4 : 0) + u * 0.8 + r.gauss() * 0.12 : dihOf(plane + dj + 0.2 * (1 - u));
      return { t, top: 0, P: leaflet(F, f, fr, u, side, d, lenOf(u) * (brush ? r.range(0.9, 1.1) : 1), lerp(F.sweep[0], F.sweep[1], u * u) * (brush ? 0.6 : 1) + f.fold * 0.5, F.droop * f.sag * (1 - f.fold), cols) };
    });
    for (const q of S) q.top = clamp01(0.5 + 0.9 * norm(sub(q.P[1], q.P[0]))[1]);
    k.grid(lod === 1 ? `${F.kind}c${r.int(2)}` : `${F.kind}d0`, cols, seg, (i, j) => {
      const { t, P, top } = S[j], d = norm(sub(P[cols], P[0])), a = i / cols, v = j / seg;
      return [P[i], a, flip ? 1 - v : v, lod > 1 && !brush ? farN(P[i]) : k.shade(P[i], brush ? norm(madd(d, UP, 0.4)) : cross(d, along(f.T, t)), 0.5), surf(P[i], t, a, c, top)];
    });
  }
}

export function palmLod(G: Grown, lod: number, leaves: Man, bark: Man, area0: number): { lod: PlantLod; area: number } {
  const F = G.F, k = new Kit(lod, leaves, bark), r = new Rng(G.seed);
  k.H = F.H; k.C = madd(G.top, UP, -F.L * 0.1); k.up = 0.3; k.gain = F.gain[lod];
  const sides = k.pick(12, 8, 6, 5), segs = k.pick(10, 5, 3, 2);
  const ys = [-0.3, 0, ...(lod < 2 ? [0.12, 0.35, 0.8] : [])], y0 = ys[ys.length - 1];
  for (let i = 1; i <= segs; i++) ys.push(lerp(y0, F.trunk, i / segs));
  const moss = r.range(0, 6);
  // Damp, darker foot with a trace of moss; the top sits in the crown's shade.
  k.tube(F.bark, ys.map(G.at), ys.map(G.rad), { sides, off: r.next(),
    tint: (q) => { const y = ys[Math.round(q * (ys.length - 1))], g = sstep(0, 1.2, y), v = 1 + 0.05 * Math.sin(y * 1.7 + moss); return [F.barkTint[0] * lerp(0.62, 1, g) * v, F.barkTint[1] * lerp(0.68, 1, g) * v, F.barkTint[2] * lerp(0.55, 1, g) * v]; },
    ao: (q) => { const y = ys[Math.round(q * (ys.length - 1))]; return lerp(0.35, 1, sstep(0, 0.8, y)) * lerp(1, 0.65, sstep(0.8, 1, y / F.trunk)); } });
  const R1 = G.rad(F.trunk) * F.sheathR, m = k.pick(6, 3, 2, 1), P: V3[] = [], R: number[] = [];
  for (let i = 0; i <= m; i++) { const u = i / m; P.push(G.at(F.trunk - 0.02 + u * F.sheath)); R.push(R1 * (1 + 0.14 * Math.sin(Math.PI * Math.min(1, u * 1.3))) * lerp(1, 0.75, sstep(0.6, 1, u))); }
  // The neutral strip lets the tint set a muted crownshaft green.
  k.tube('skin', P, R, { sides, cap: true, stretch: 3, tint: (q) => mul(F.sheathTint, lerp(0.85, 1.05, Math.sin(q * 2.6))), ao: (q) => lerp(1, 0.75, q) });

  const emit = (scale: number) => { for (const f of G.fronds) frond(k, F, f, scale); };
  emit(1);
  if (lod && area0) {
    const s = Math.max(0.7, Math.min(1.5, (area0 * F.cover[lod]) / k.area));
    k.clearLeaf(); emit(s);
  }
  return { lod: k.finish(), area: k.area };
}

const ROYAL: PalmForm = {
  kind: 'r', H: 16, trunk: 9.0, R: 0.3, taper: 0.8, flare: 0.45, bulge: [0.5, 0.2, 0.2], lean: 0.12,
  bark: 'royal', barkTint: [0.7, 0.71, 0.77], sheath: 2.2, sheathR: 0.98, sheathTint: [0.3, 0.48, 0.24],
  n: 14, L: 5.6, e0: [1.4, 0.3], e1: [0.15, -1.55], bend: 1.7, core: 0.5, twist: 0.5, hang: 5, depth: 0.3,
  petiole: 0.07, span: 0.2, tip: 0.4, sweep: [0.35, 0.8], planes: [0.8, 0.25, -0.3], far: [0.7, -0.2, 0.25], droop: 0.55, grav: 0.38, jit: 0.28,
  groups: 96, width: 0.42, rachis: [0.27, 0.36, 0.14], rachisR: 0.06, tint: [0.78, 0.8, 1.12], aged: [1.1, 1.02, 0.94], shade: 0.22, size: [16, 8.7],
  gain: [1, 0.97, 0.95, 1.05], cover: [1, 0.85, 0.78, 0.8], sway: 0.3, branchSway: 0.22, clear: 8.5,
};
const FOX: PalmForm = {
  kind: 'f', H: 9, trunk: 5.1, R: 0.15, taper: 0.85, flare: 0.35, bulge: [0.4, 0.14, 0.25], lean: 0.12,
  bark: 'ringed', barkTint: [1.5, 1.48, 1.55], sheath: 1.0, sheathR: 0.95, sheathTint: [0.32, 0.46, 0.27],
  n: 10, L: 3.8, e0: [1.42, 0.35], e1: [-0.1, -1.5], bend: 1.6, core: 0.25, twist: 0.5, hang: 0, depth: 0.1,
  petiole: 0.13, span: 0.2, tip: 0.4, sweep: [0.55, 0.85], planes: [0], far: [0, 1.05, 2.1], droop: 0, grav: 0.24, jit: 0.25,
  groups: 110, width: 0.38, rachis: [0.3, 0.36, 0.15], rachisR: 0.035, tint: [1.1, 0.95, 0.8], aged: [1.12, 1.03, 0.94], shade: 0.08, size: [8.7, 6.0],
  gain: [1, 0.52, 0.56, 0.57], cover: [1, 0.84, 0.9, 0.93], sway: 0.25, branchSway: 0.18, clear: 4.0,
};

/** Variants keep the meaning of the models they replace. */
export const PALMS: Record<string, PalmForm[]> = {
  'royal-palm': [ROYAL, { ...ROYAL, trunk: 9.7, size: [16.8, 8.4], bulge: [0.45, 0.12, 0.2], n: 13, hang: 4, L: 5.4, tone: [1.06, 1.02, 0.94] }],
  'foxtail-palm': [FOX, { ...FOX, trunk: 5.6, size: [9.3, 5.9], L: 3.7, n: 9, tone: [0.94, 0.95, 1.04] }],
};
