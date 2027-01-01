import { Rng, add, cross, madd, mix, mul, norm, rotate, type V3 } from '../../core/build';
import type { AtlasLookup, PlantLod } from '../../core/model';
import { Spine, emitFrond, layerWeight, type FrondForm, type FrondInst, type Layer } from './frond';
import { GOLD, Kit, UP, elev, horiz, lerp, sstep, tintVar } from './mesh';

interface Stem { pts: V3[]; r: (f: number) => number; h: number; top: V3; fronds: FrondInst[]; sheath: number; extras: Extra[] }
interface Extra { kind: 'nuts' | 'spike' | 'berry' | 'dead'; az: number; s: number; seed: number; dy: number; tint: V3 }

export interface PalmForm {
  H: number; trunkH: number; R: number; taper: number; flare: number; flareH: number; bulge?: [number, number, number];
  bark: string; barkTint: V3; barkTop?: V3; lean: number; curve: number; wobble?: number;
  sheath?: { len: number; r: number; bulb: number; strip: string; tint: V3 };
  stems?: [number, number]; stemH?: [number, number]; clumpR?: number; splay?: number; suckers?: number;
  n: number; L: number; e0: [number, number]; e1: [number, number]; curveK?: number; core: number;
  twist: number; spear: number; old: number; frond: FrondForm; tint: V3; young?: V3;
  extras?: Partial<Record<Extra['kind'], number>>; ao?: number; cheap?: number; keep?: [number, number, number];
  loose?: number; stagger?: number; golden?: V3;
  variant?: (v: number, f: PalmForm) => Partial<PalmForm>;
}

const lys = (a: [number, string[], number, number?][]): Layer[] => a.map(([dih, cells, lod, len]) => ({ dih, cells, lod, len }));
const base: Omit<FrondForm, 'layers'> = { petiole: 0.1, span: 0.3, sweep0: 0.4, sweep1: 0.8, droop: 0.5, grav: 0.25, jit: 0.1, rachis: 'skin', rachisTint: [0.3, 0.36, 0.1], rachisR: 0.03, groups: 1 };

function grow(F: PalmForm, seed: string): Stem[] {
  const r = new Rng(seed);
  const nS = F.stems ? F.stems[0] + r.int(F.stems[1] - F.stems[0] + 1) : 1;
  const stems: Stem[] = [];
  const leanAz = r.range(0, 6.283);
  const total = nS + (F.suckers ?? 0);
  for (let s = 0; s < total; s++) {
    const sucker = s >= nS, clump = nS > 1;
    const az = clump ? leanAz + s * GOLD + r.gauss() * 0.3 : leanAz;
    let h = F.trunkH;
    if (clump) h = sucker ? 0.2 + r.range(0, 0.25) : F.trunkH * (s === 0 ? 1 : lerp(F.stemH![1], F.stemH![0], (s - 1) / Math.max(1, nS - 2)) * r.range(0.93, 1.05));
    const rad0 = clump ? (s === 0 ? 0.03 : (F.clumpR ?? 0.25) * (sucker ? r.range(1.0, 1.5) : r.range(0.6, 1.2))) : 0;
    const R = F.R * (clump ? r.range(0.85, 1.1) * (0.75 + 0.25 * h / F.trunkH) : 1);
    const lean = clump ? (s === 0 ? 0.1 : (F.splay ?? 0.6) * r.range(0.6, 1.3) * (sucker ? 0.3 : 0.7 + 0.4 * h / F.trunkH)) : F.lean * r.range(0.85, 1.15);
    const sh = F.sheath && !sucker ? F.sheath.len * (clump ? r.range(0.85, 1.05) * (0.6 + 0.4 * h / F.trunkH) : 1) : 0;
    const side = r.gauss() * (F.wobble ?? 0.05), ph = r.range(0, 6);
    const dir = horiz(az), perp = horiz(az + 1.5708);
    const pts: V3[] = [];
    const H = h + sh, N = 12;
    for (let i = 0; i <= N; i++) {
      const f = i / N;
      // curve: >0 bends out low and straightens up (coconut), 0 = straight
      const g = lerp(f, 1 - (1 - f) ** 2.2, F.curve);
      let p = madd(mul(dir, rad0 + lean * g), perp, side * Math.sin(f * 3.1 + ph) * f + side * 0.5 * Math.sin(f * 5 + ph * 2));
      p = [p[0], f * H, p[2]]; pts.push(p);
    }
    const at = (f: number): V3 => { const x = Math.min(0.9999, Math.max(0, f)) * N, i = Math.floor(x); return mix(pts[i], pts[i + 1], x - i); };
    const hb = H - sh;
    const rAt = (f: number) => {
      const y = f * H, u = Math.min(1, y / hb);
      let q = R * lerp(1, F.taper, u);
      if (F.bulge) q *= 1 + F.bulge[1] * Math.exp(-(((u - F.bulge[0]) / F.bulge[2]) ** 2));
      q *= 1 + F.flare * Math.exp(-Math.max(0, y) / F.flareH);
      return q;
    };
    const top = pts[N];
    const fronds: FrondInst[] = [];
    const n = sucker ? 4 : Math.round(F.n * (clump && h < F.trunkH * 0.7 ? 0.8 : 1));
    const L = F.L * (sucker ? r.range(0.45, 0.65) : clump ? 0.7 + 0.3 * (h / F.trunkH) : 1);
    const a0 = r.range(0, 6.28);
    const nOld = !sucker && r.chance(F.old % 1 || 0) ? Math.floor(F.old) + 1 : Math.floor(F.old);
    for (let i = 0; i < n; i++) {
      const age = i / (n - 1), spearI = i < F.spear;
      const sg = F.stagger ?? 1, loose = !sucker && i >= n - (F.loose ?? 0);
      let faz = a0 + (loose ? ((i - (n - F.loose!)) / F.loose!) * 6.28 + 1 + r.gauss() * 0.3 : i * GOLD + r.gauss() * 0.2 * sg);
      if (clump && s > 0 && !spearI) { const d = Math.atan2(Math.sin(az - faz), Math.cos(az - faz)); if (Math.abs(d) > 1.9) faz = az + (d > 0 ? -1 : 1) * r.range(1.2, 1.9) + r.gauss() * 0.3; }
      const jit = r.gauss();
      const e0 = spearI ? 1.45 - i * 0.08 : lerp(F.e0[0], F.e0[1], age) + jit * 0.08 * sg + (loose ? r.range(0.0, 0.25) : 0);
      const e1 = spearI ? 1.2 : loose ? -1.6 + r.range(0, 0.12) : Math.max(-1.6, lerp(F.e1[0], F.e1[1], age) + r.gauss() * 0.15 * sg);
      const len = L * (spearI ? r.range(0.6, 0.72) : r.range(0.92, 1.08) * lerp(0.88, 1, sstep(0, 0.3, age)));
      const fb = (H - (spearI ? 0 : age * F.core)) / H;
      const o = madd(at(fb), horiz(faz), (spearI ? 0.2 : 0.6) * (F.sheath ? R * F.sheath.r : R * F.taper));
      const tw = (r.chance(0.5) ? 1 : -1) * F.twist * r.range(0.3, 1.2);
      const sp = new Spine(o, faz, e0, e1, len, { curveK: loose ? 1.0 : (F.curveK ?? 1.5) * (sg > 1 ? r.range(0.8, 1.25) : 1), yaw: r.gauss() * 0.15 * (loose ? 2 : sg), roll: r.gauss() * 0.12, twist: tw, wave: 0.05, ph: r.range(0, 6) });
      const old = !sucker && i >= n - nOld;
      const yng = mix(F.young ?? [1.1, 1.1, 0.92], [1, 1, 1], sstep(0.05, 0.4, age));
      const ag = mix(yng, F.golden ?? [1.35, 1.08, 0.8], sstep(0.5, 1, age));
      fronds.push({ sp, phase: r.next(), age, seed: r.int(1e6), old, fold: spearI ? 0.7 : (1 - sstep(0.05, 0.25, age)) * 0.35, scale: r.range(0.95, 1.05) * (spearI ? 0.8 : 1), droopK: lerp(0.7, 1.25, age) * r.range(0.85, 1.15) * (loose ? 1.3 : 1), ao: lerp(1, 0.75, sstep(0.4, 1, age)),
        tint: old ? tintVar(r, [0.72, 0.85, 0.85]) : tintVar(r, mul([F.tint[0] * ag[0], F.tint[1] * ag[1], F.tint[2] * ag[2]], lerp(1.06, 0.9, sstep(0.3, 0.9, age))), 0.08) });
    }
    const extras: Extra[] = [];
    if (!sucker) for (const [kind, cnt] of Object.entries(F.extras ?? {}) as [Extra['kind'], number][]) {
      const m = Math.floor(cnt) + (r.chance(cnt % 1) ? 1 : 0);
      for (let i = 0; i < m; i++) extras.push({ kind, az: a0 + 1 + i * 2.4 + r.range(0, 1), s: r.range(0.85, 1.15), seed: r.int(1e6), dy: r.range(0, 0.2), tint: tintVar(r, [1, 1, 1], 0.1) });
    }
    stems.push({ pts, r: rAt, h: H, top, fronds, sheath: sh, extras });
  }
  return stems;
}

const stemAt = (s: Stem, f: number): V3 => { const N = s.pts.length - 1, x = Math.min(0.99999, Math.max(0, f)) * N, i = Math.floor(x); return mix(s.pts[i], s.pts[i + 1], x - i); };

function orb(k: Kit, c: V3, d: V3, rad: number, tint: V3, sides: number) {
  const prof = [[-1, 0.3], [-0.45, 0.95], [0.35, 0.9], [1, 0.1]];
  k.tube('skin', prof.map(([y]) => madd(c, d, y * rad * 1.15)), prof.map(([, q]) => q * rad), { sides, tint, stretchV: 2, shape: (a) => 1 + 0.06 * Math.cos(a * 3), ao: () => 1 });
}

export function palmLod(F: PalmForm, stems: Stem[], lod: number, atlas: AtlasLookup): PlantLod {
  const k = new Kit(lod, atlas);
  k.H = F.H;
  const clump = stems.length > 1;
  const t = stems[0].top;
  if (clump) { k.C = [0, F.H * 0.55, 0]; k.cScale = [1, 0.6, 1]; } else k.C = [t[0], t[1] - F.L * 0.1, t[2]];
  k.upBias = 0.12;
  const cheap = F.cheap ?? 0;
  const keep = (F.keep ?? [1, 1, 0.92])[lod];
  const kept = (i: number, si: number) => { const o = (si * 0.37) % 1; return keep >= 1 || Math.floor((i + 1) * keep + o) !== Math.floor(i * keep + o); };
  // Lengthen leaflets on the survivors so total leaf area holds across LODs.
  let all = 0, have = 0;
  stems.forEach((s, si) => s.fronds.forEach((fr, i) => { const w = fr.sp.L * fr.sp.L * fr.scale; all += w; if (kept(i, si)) have += w; }));
  const gain = lod ? Math.min(1.8, (all * layerWeight(F.frond, 0)) / (have * layerWeight(F.frond, lod)) * (F.frond.brush ? (lod === 2 ? 1.3 : 1.3) : F.frond.layers.length > 1 ? (lod === 2 ? 1.02 : 1.06) : lod === 2 ? 1.04 : 1.01)) : 1;
  const dense = cheap > 1;
  stems.forEach((s, si) => {
    const r = new Rng(s.fronds[0].seed);
    const sucker = s.h < 0.5;
    const sides = clump ? k.pick(dense ? 5 : 6, 3, 3) : k.pick(12, 7, 5);
    const segs = clump ? k.pick(dense ? 3 : 4, dense ? 1 : 2, 1) : k.pick(12, 6, 3);
    // Far LODs keep every other cane of a dense clump.
    const hideCane = dense && lod === 2 && si % 2 === 1;
    const fb = (s.h - s.sheath) / s.h;
    if (!sucker && !hideCane) {
      // Denser rings near the flare.
      const fs = [0];
      if (!clump && lod < 2) fs.push(0.25 / s.h, ...(lod === 0 ? [0.6 / s.h, 1.1 / s.h] : [0.8 / s.h]));
      const st = fs[fs.length - 1];
      for (let i = 1; i <= segs; i++) fs.push(lerp(st, fb, i / segs));
      const pts = fs.map((f) => stemAt(s, f)), rad = fs.map((f) => s.r(f) * (lod === 2 && clump ? 1.5 : 1));
      if (clump && lod === 2) pts[0] = [pts[0][0], -0.3, pts[0][2]]; else { pts.unshift([pts[0][0], -0.3, pts[0][2]]); rad.unshift(rad[0]); }
      const topT = F.barkTop ?? F.barkTint;
      k.tube(F.bark, pts, rad, { sides, vOff: r.next(), wob: lod === 0 && !clump && F.bark !== 'royal' ? 0.03 : 0, stretchV: clump && lod ? 4 : 1,
        tint: (f, p) => { const c = mix(F.barkTint, topT, sstep(0, 1, f)); const g = lerp(0.72, 1, sstep(0, 0.8, p[1])); return [c[0] * g, c[1] * g, c[2] * g * 0.95]; },
        ao: (f) => (clump ? lerp(0.6, 1, f) : lerp(1, 0.7, sstep(0.85, 1, f))), cap: !s.sheath || lod === 2 });
      if (!s.sheath && lod < 2) k.tube('fibre', [stemAt(s, 1 - (F.core + 0.35) / s.h), stemAt(s, 1 - F.core * 0.6 / s.h), stemAt(s, 1 - F.core * 0.2 / s.h), add(s.top, [0, 0.15, 0])], [s.r(1) * 1.02, 0.25, 0.25, 0.1], { sides: sides >> 1, stretchV: 4, ao: () => 0.7 });
      if (s.sheath && F.sheath) {
        const S = F.sheath, m = k.pick(dense ? 2 : clump ? 3 : 6, clump ? 1 : 2, 1), R0 = s.r(fb) * S.r * (clump ? k.pick(1, 1.25, 1.7) : 1), R1 = s.r(fb);
        const sp: V3[] = clump ? [] : [stemAt(s, fb - 0.01)], sr = clump ? [] : [R1 * 0.97];
        for (let i = 0; i <= m; i++) { const u = i / m; sp.push(stemAt(s, lerp(fb, 1, u) + (i ? 0 : 0.02 / s.h))); sr.push(R0 * (1 + S.bulb * Math.sin(Math.PI * Math.min(1, u * 1.3 + 0.1))) * lerp(1, 0.8, sstep(0.6, 1, u))); }
        k.tube(S.strip, sp, sr, { sides: Math.max(3, sides - (lod ? 0 : 2)), stretchV: 1.5, cap: !dense || lod === 0, capEnd: R0 * 0.6, tint: (f) => (clump ? mul(S.tint, lerp(1.0, 0.72, f * f) * lerp(0.8, 1, Math.min(1, Math.hypot(s.top[0], s.top[2]) / 0.7))) : mul(S.tint, lerp(0.85, 1.0, Math.sin(f * 2.4)))), ao: (f) => lerp(0.9, 0.5, f) });
      }
    }
    s.fronds.forEach((fr, i) => {
      if (!kept(i, si)) return;
      if (clump) k.C = mix([0, s.top[1] - 0.8, 0], s.top, 0.4);
      emitFrond(k, F.frond, fr, cheap, gain);
    });
    for (const e of s.extras) extra(k, s, e, F);
  });
  return k.finish((F.ao ?? 0.6), 0.3, lod === 2 ? 10 : 14);
}

function extra(k: Kit, s: Stem, e: Extra, F: PalmForm) {
  const r = new Rng(e.seed), lod = k.lod, d = horiz(e.az), right = horiz(e.az + 1.5708), ph = r.next();
  if (e.kind === 'nuts') {
    const c = madd(stemAt(s, (s.h - F.core - 0.6 - e.dy) / s.h), d, 0.5);
    const tn: V3 = [0.95 * e.tint[0], 0.78 * e.tint[1], 0.16 * e.tint[2]];
    if (lod === 0) {
      const m = 6;
      for (let i = 0; i < m; i++) {
        const a = i * GOLD, ring = i === 0 ? 0 : i < 5 ? 0.19 : 0.1;
        const off: V3 = [Math.cos(a) * ring, i === 0 ? 0.02 : i < 5 ? -0.05 - r.range(0, 0.08) : 0.14, Math.sin(a) * ring];
        orb(k, add(c, off), norm([off[0], -0.5, off[2] + 0.01]), r.range(0.145, 0.165), tintVar(r, tn, 0.12), 6);
      }
      k.tube('fibre', [madd(madd(s.top, UP, -F.core + 0.25), d, 0.15), add(c, [0, 0.18, 0])], [0.05, 0.04], { sides: 4, stretchV: 4 });
    } else {
      for (let i = 0; i < (lod === 1 ? 2 : 1); i++) {
        const rt = rotate(right, UP, i ? 1.3 : 0.3);
        k.card('nuts', add(c, [0, 0.3, 0]), rt, UP, 0.85, (x) => -x * x * 1.2, (p) => k.surf(p, e.tint, 0.8, ph, 0, 0), 0.5, lod === 2);
      }
    }
  } else if (e.kind === 'spike' || e.kind === 'berry') {
    if (lod === 2 && (F.stems || e.kind === 'berry')) return;
    const c = add(madd(stemAt(s, (s.h - s.sheath - (F.sheath ? 0.05 : F.core + 0.2)) / s.h), d, s.r(0.9) * 1.3), [0, 0, 0]);
    const sc = (F.R > 0.2 ? 1.25 : F.stems ? 0.38 : 0.6) * e.s * (lod === 2 ? 0.8 : 1);
    const tn: V3 = e.kind === 'berry' ? (e.tint[0] > 1 ? [1.3, 0.25, 0.3] : [0.6, 0.7, 0.35]) : e.tint;
    for (let i = 0; i < (lod === 0 ? 2 : 1); i++) {
      const rt = rotate(right, UP, (i - 0.5) * 1.1), up = norm(madd(UP, d, -0.45));
      k.card('spike', c, rt, up, sc, (x, y) => -x * x * 0.8 / sc + y * 0.1, (p, q) => k.surf(p, tn, 0.8, ph, q * 0.3, q * 0.25), 0.5, lod === 2);
    }
  } else if (e.kind === 'dead' && lod < 2) {
    const up = norm(madd(right, UP, 0.4)), rt = elev(e.az, -1.35);
    k.card('dead', madd(s.top, d, 0.25), rt, norm(cross(cross(rt, up), rt)), 1.1 * e.s, (x) => Math.sin(x * 2) * 0.1, (p, q) => k.surf(p, [1, 1, 1], 0.8, ph, q * 0.3, q * 0.4));
  }
}

export const growPalm = (F: PalmForm, seed: string, v: number) => { const f = { ...F, ...(F.variant?.(v, F) ?? {}) }; return { F: f, stems: grow(f, seed) }; };

const ROY = ['royal0', 'royal1'], FOX = ['fox0', 'fox1'], COC = ['coco0', 'coco1'], CAN = ['cane'];
export const PALMS: Record<string, PalmForm & { sway: number; branchSway: number; clear: number }> = {
  'royal-palm': {
    H: 16, trunkH: 10.0, R: 0.29, taper: 0.78, flare: 0.45, flareH: 0.45, bulge: [0.6, 0.28, 0.15],
    bark: 'royal', barkTint: [0.9, 0.9, 0.9], barkTop: [0.93, 0.93, 0.92], loose: 3, stagger: 1.4, lean: 0.12, curve: 0.3, wobble: 0.05,
    sheath: { len: 2.7, r: 0.97, bulb: 0.16, strip: 'sheath', tint: [1, 1.15, 0.9] },
    n: 15, L: 4.9, e0: [1.35, 0.0], e1: [0.05, -1.3], curveK: 1.2, core: 0.55, twist: 0.5, spear: 1, old: 0.6,
    frond: { ...base, petiole: 0.05, span: 0.25, sweep0: 0.35, sweep1: 0.8, droop: 0.45, grav: 0.3, jit: 0.25, rachisR: 0.06, groups: 4, layers: lys([[0.8, ROY, 2, 0.9], [0.25, ROY, 1, 1.05], [-0.3, ROY, 2, 1]]) },
    tint: [1.05, 1.08, 1.1], extras: { spike: 2 }, ao: 0.6, keep: [1, 1, 1], sway: 0.3, branchSway: 0.22, clear: 9.5,
    variant: (v) => (v ? { trunkH: 11.0, loose: 4, bulge: [0.45, 0.12, 0.2], n: 14, L: 4.7, old: 1, extras: { spike: 1 }, e1: [0.05, -1.25] } : {}),
  },
  'alexandra-palm': {
    H: 11, trunkH: 7.5, R: 0.125, taper: 0.8, flare: 0.7, flareH: 0.4,
    bark: 'ringed', barkTint: [1, 1, 1], lean: 0.15, curve: 0.4, wobble: 0.06,
    sheath: { len: 1.05, r: 1.15, bulb: 0.12, strip: 'sheath', tint: [1.15, 1.15, 1.3] },
    n: 12, L: 3.4, e0: [1.35, -0.05], e1: [-0.1, -1.4], curveK: 1.3, core: 0.3, twist: 1.3, spear: 1, old: 0.5,
    frond: { ...base, petiole: 0.08, span: 0.3, sweep0: 0.4, sweep1: 0.85, droop: 0.45, grav: 0.35, jit: 0.18, rachisR: 0.035, groups: 4, silver: 0.3, density: 1.3, layers: lys([[0.4, ['alex'], 2]]) },
    tint: [0.95, 1, 1], stagger: 1.4, extras: { spike: 1.5 }, sway: 0.3, branchSway: 0.2, clear: 6.8,
    variant: (v) => (v ? { trunkH: 8.1, n: 11, L: 3.25, twist: 1.4, extras: { berry: 2 } } : {}),
  },
  'coconut-palm': {
    H: 12, trunkH: 8.8, R: 0.165, taper: 0.85, flare: 0.6, flareH: 0.4,
    bark: 'coco', barkTint: [1.05, 1.05, 1.05], barkTop: [1.1, 1.1, 1.15], lean: 2.6, curve: 0.75, wobble: 0.12,
    n: 26, L: 4.9, e0: [1.35, 0.4], e1: [-0.4, -1.1], curveK: 1.2, core: 0.8, twist: 0.5, spear: 1, old: 1,
    frond: { ...base, petiole: 0.17, span: 0.28, sweep0: 0.4, sweep1: 0.85, droop: 0.6, grav: 0.7, jit: 0.24, rachisR: 0.05, aged: 'coco1', rachisTint: [0.45, 0.4, 0.11], density: 1.35, groups: 3, rachisTo: 0.65, lod1Cheap: true, layers: lys([[0.3, COC, 2]]) },
    tint: [0.92, 0.98, 1.05], golden: [1.18, 1.04, 0.85], extras: { nuts: 3, spike: 1 }, keep: [1, 0.8, 0.75], sway: 0.45, branchSway: 0.25, clear: 6,
    variant: (v) => (v === 1 ? { trunkH: 9.6, lean: 1.3, curve: 0.5, n: 24, extras: { nuts: 2, spike: 2, dead: 1 } } : v === 2 ? { trunkH: 8.2, lean: 3.4, curve: 1, n: 24, L: 4.8, old: 2, extras: { nuts: 1 }, tint: [0.94, 0.97, 1.0] } : {}),
  },
  'foxtail-palm': {
    H: 9, trunkH: 5.3, R: 0.145, taper: 0.85, flare: 0.35, flareH: 0.3, bulge: [0.5, 0.18, 0.25],
    bark: 'ringed', barkTint: [1.2, 1.2, 1.2], lean: 0.12, curve: 0.3,
    sheath: { len: 1.0, r: 1.1, bulb: 0.14, strip: 'sheath', tint: [1.25, 1.1, 1.8] },
    n: 11, L: 3.5, e0: [1.42, 0.3], e1: [0.0, -1.35], curveK: 1.5, core: 0.25, twist: 0.5, spear: 1, old: 0.5,
    frond: { ...base, brush: true, petiole: 0.12, span: 0.21, sweep0: 0.6, sweep1: 0.85, droop: 0, grav: 0.15, jit: 0.25, rachisR: 0.035, baseK: 0.55, tipK: 0.45, peak: 0.4, groups: 9, density: 1.3,
      layers: lys([[0, FOX, 2], [1.05, FOX, 2], [2.1, FOX, 2], [0.52, FOX, 0]]) },
    tint: [1.05, 1.08, 1.08], golden: [1.25, 1.06, 0.9], stagger: 1.3, ao: 0.4, extras: { spike: 1 }, sway: 0.25, branchSway: 0.18, clear: 4.6,
    variant: (v) => (v ? { trunkH: 5.9, n: 10, L: 3.35, extras: {} } : {}),
  },
  'red-sealing-wax-palm': {
    H: 6, trunkH: 3.6, R: 0.042, taper: 0.9, flare: 0.3, flareH: 0.15,
    bark: 'culm', barkTint: [1.15, 1.0, 1.0], barkTop: [1.0, 1.1, 1.0], lean: 0, curve: 0.5, stems: [11, 11], stemH: [0.4, 0.92], clumpR: 0.3, splay: 0.75, suckers: 4,
    sheath: { len: 0.95, r: 1.35, bulb: 0.08, strip: 'red', tint: [1.3, 1.1, 1.1] },
    n: 6, L: 2.0, e0: [1.42, 0.95], e1: [0.8, 0.1], curveK: 1.6, core: 0.15, twist: 0.8, spear: 1, old: 0.15,
    frond: { ...base, petiole: 0.12, span: 0.32, sweep0: 0.6, sweep1: 0.95, droop: 0.3, grav: 0.12, jit: 0.1, rachis: 'red', rachisTint: [1, 1.2, 1.2], rachisR: 0.02, rachisTo: 0.45, groups: 1, density: 1.6, layers: lys([[0.5, CAN, 2]]) },
    tint: [0.95, 1, 1], golden: [1.25, 1.06, 0.9], cheap: 2, keep: [1, 0.9, 0.6], stagger: 1.5, ao: 0.7, sway: 0.15, branchSway: 0.1, clear: 0.8,
    variant: (v) => (v ? { trunkH: 3.9, stems: [13, 13], stemH: [0.42, 0.92], n: 6, splay: 0.65, L: 1.9, keep: [1, 0.9, 0.5] } : {}),
  },
};

export const OPTIONAL: typeof PALMS = {
  'macarthur-palm': {
    ...PALMS['red-sealing-wax-palm'], H: 7, trunkH: 4.9, R: 0.035, bark: 'culm', barkTint: [1.15, 1.0, 1.3], barkTop: [0.95, 0.95, 1.0], cheap: 1, keep: [1, 0.9, 0.66],
    stems: [7, 7], stemH: [0.5, 0.92], clumpR: 0.28, splay: 0.65, suckers: 1,
    sheath: { len: 0.6, r: 1.2, bulb: 0.06, strip: 'sheath', tint: [1.3, 1.1, 1.8] },
    n: 8, L: 2.0, e0: [1.3, 0.5], e1: [0.3, -0.8], curveK: 1.5,
    frond: { ...base, petiole: 0.16, span: 0.3, sweep0: 0.45, sweep1: 0.8, droop: 0.3, grav: 0.2, rachisR: 0.015, groups: 1, tipK: 0.6, layers: lys([[0.3, ['mac'], 2]]) },
    tint: [0.95, 1, 1], extras: { berry: 0.5 }, clear: 2.8, variant: (v) => (v ? { trunkH: 4.5, stems: [8, 8], n: 7 } : {}),
  },
  'golden-cane-palm': {
    ...PALMS['red-sealing-wax-palm'], H: 4.5, trunkH: 2.5, R: 0.03, bark: 'skin', barkTint: [0.5, 0.42, 0.12], barkTop: [0.55, 0.45, 0.12],
    stems: [9, 9], stemH: [0.4, 0.92], clumpR: 0.32, splay: 0.55, suckers: 2,
    sheath: { len: 0.5, r: 1.2, bulb: 0.05, strip: 'skin', tint: [0.45, 0.42, 0.12] },
    n: 6, L: 2.0, e0: [1.35, 0.8], e1: [0.1, -1.15], curveK: 1.2, twist: 0.9,
    frond: { ...base, petiole: 0.18, span: 0.34, sweep0: 0.5, sweep1: 0.9, droop: 0.45, grav: 0.4, jit: 0.12, rachisTint: [0.6, 0.46, 0.1], rachisR: 0.013, density: 1.6, layers: lys([[0.5, CAN, 2]]) },
    tint: [1.6, 1.4, 0.9], clear: 1.0, cheap: 2, keep: [1, 0.9, 0.66], variant: (v) => (v ? { trunkH: 2.8, stems: [8, 8], L: 1.9 } : {}),
  },
  'nikau-palm': {
    ...PALMS['alexandra-palm'], H: 8, trunkH: 4.6, barkTint: [0.9, 1, 0.85],
    sheath: { len: 0.85, r: 1.4, bulb: 0.3, strip: 'sheath', tint: [0.8, 0.9, 1.1] },
    n: 14, L: 2.8, e0: [1.45, 0.95], e1: [1.2, 0.5], curveK: 1.8, core: 0.2, twist: 0.4, spear: 1,
    frond: { ...base, petiole: 0.05, span: 0.33, sweep0: 0.85, sweep1: 1.1, droop: 0.2, grav: 0.05, rachisR: 0.035, groups: 3, silver: 0.1, layers: lys([[0.8, ['alex'], 2]]) },
    extras: { spike: 1 }, clear: 5, variant: undefined,
  },
};
