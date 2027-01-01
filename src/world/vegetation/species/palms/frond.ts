import { Rng, cross, madd, mix, norm, rotate, type V3 } from '../../core/build';
import { FROND, reach } from './cells';
import { Kit, lerp, sstep, tintVar } from './mesh';

/** Spine of a frond, integrated from a launch direction under gravity. */
export class Spine {
  P: V3[] = []; T: V3[] = []; S: V3[] = []; N: V3[] = [];
  constructor(o: V3, az: number, e0: number, e1: number, public L: number, o2: { curveK?: number; yaw?: number; roll?: number; twist?: number; wave?: number; ph?: number } = {}) {
    const n = 16, k = o2.curveK ?? 1.5, roll = o2.roll ?? 0, tw = o2.twist ?? 0;
    let p = o;
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = az + (o2.yaw ?? 0) * t, e = lerp(e0, e1, Math.pow(t, k)) + (o2.wave ?? 0) * Math.sin(t * 5 + (o2.ph ?? 0));
      const h: V3 = [Math.cos(a), 0, Math.sin(a)];
      const T: V3 = [h[0] * Math.cos(e), Math.sin(e), h[2] * Math.cos(e)];
      const r = roll + tw * sstep(0, 1, t);
      const S = rotate([-h[2], 0, h[0]], T, r);
      this.P.push(p); this.T.push(T); this.S.push(S); this.N.push(cross(S, T));
      p = madd(p, T, L / n);
    }
  }
  at(t: number) {
    const x = Math.max(0, Math.min(1, t)) * 16, i = Math.min(15, Math.floor(x)), f = x - i;
    const mixn = (A: V3[]): V3 => mix(A[i], A[i + 1], f);
    return { p: mixn(this.P), T: norm(mixn(this.T)), S: norm(mixn(this.S)), N: norm(mixn(this.N)) };
  }
}

export interface Layer { dih: number; cells: string[]; len?: number; droop?: number; lod: number }
export interface FrondForm {
  petiole: number; span: number; sweep0: number; sweep1: number;
  droop: number; grav: number; layers: Layer[];
  /** irregularity */
  jit: number; baseK?: number; tipK?: number; peak?: number;
  rachis: string; rachisTint: V3; rachisR: number; rachisTo?: number;
  /** number of independently angled groups per side at LOD0 */
  groups: number;
  /** Leaflets radiate around the whole rachis (foxtail). */
  brush?: boolean;
  /** Cell mostly used by older fronds. */
  aged?: string;
  silver?: number; density?: number; lod1Cheap?: boolean;
}
export interface FrondInst { sp: Spine; phase: number; tint: V3; age: number; scale: number; fold: number; seed: number; old?: boolean; droopK: number; ao: number }

/** Relative leaf area of the layers kept at a LOD. */
export const layerWeight = (F: FrondForm, lod: number) => F.layers.reduce((a, l) => a + (lod > l.lod ? 0 : l.len ?? 1), 0);

export function emitFrond(k: Kit, F: FrondForm, I: FrondInst, cheap: number, lodLen = 1) {
  const sp = I.sp, r = new Rng(I.seed), lod = k.lod;
  const t0 = F.petiole;
  const peak = F.peak ?? 0.35, baseK = F.baseK ?? 0.7, tipK = F.tipK ?? 0.4;
  const env = (u: number) => (u < peak ? lerp(baseK, 1, Math.sin((u / peak) * 1.5708)) : lerp(1, tipK, ((u - peak) / (1 - peak)) ** 1.6));
  const toT = (u: number) => lerp(t0, 1, u);
  const osc = (t: number) => t * t * 0.9 + t * 0.1;
  const blade = sp.L * (1 - t0);

    const wind = (t: number, fl: number, p: V3, tint: V3, extra = 0) => {
    const o = sstep(t0, 0.5, t), d = lerp(0.74, 1.08, o);
    return k.surf(p, [tint[0] * d, tint[1] * d, tint[2] * d], lerp(0.45, 1, o) * I.ao, I.phase, fl, Math.min(1, osc(t) + extra), osc(t));
  };

  // Rachis.
  const rr = F.rachisR;
  const multi = F.layers.length > 1;
  if (lod === 0 || (lod === 1 && cheap < 2 && (!multi || F.petiole > 0.1)) || (lod === 2 && !cheap && F.petiole > 0.1)) {
    const full = F.rachisTo ?? 0.8;
    const segs = lod === 0 ? (cheap > 1 ? 2 : cheap || multi ? 4 : 6) : lod === 1 ? (cheap ? 1 : 3) : 1;
    const end = lod === 0 ? (multi || cheap > 1 ? Math.min(full, cheap > 1 ? 0.35 : 0.5) : full) : lod === 1 ? (cheap ? Math.max(0.22, t0 + 0.08) : 0.55) : 0.35;
    const pts: V3[] = [], rad: number[] = [];
    for (let i = 0; i <= segs; i++) { const t = (i / segs) * end; pts.push(sp.at(t).p); rad.push(rr * (1 - (t / end) * (lod ? 0.4 : 0.8)) * (i === 0 ? 1.3 : 1) + (lod ? rr * 0.25 : 0)); }
    k.tube(F.rachis, pts, rad, { sides: 3, tint: I.old ? [0.55, 0.4, 0.12] : F.rachisTint, stretchV: 20, ao: (f) => lerp(0.6, 1, f), wind: (f) => ({ phase: I.phase, osc: osc(f * end), bend: k.bend(sp.P[0]) + osc(f * end) * (1 - k.bendTop) }) });
  }

  // Leaflet offset along its curve for fraction a (0..1), in the frame of the attach point.
  const curveFor = (fr: ReturnType<Spine['at']>, u: number, side: number, L: number, dih: number, droop: number, sweep: number, cols: number) => {
    const out: V3[] = [[0, 0, 0]];
    let q: V3 = [0, 0, 0];
    const steps = Math.max(cols, 1), ds = L / steps;
    const cs = Math.cos(sweep), ss = Math.sin(sweep);
    const sideV: V3 = [fr.S[0] * side, fr.S[1] * side, fr.S[2] * side];
    for (let i = 0; i < steps; i++) {
      const a = (i + 0.5) / steps, d = F.brush ? dih : dih - droop * a * a * 1.6 - droop * 0.2 * a;
      let v: V3 = norm(madd(madd([sideV[0] * Math.cos(d) * cs, sideV[1] * Math.cos(d) * cs, sideV[2] * Math.cos(d) * cs], fr.N, Math.sin(d) * cs), fr.T, ss));
      const g = Math.min(1, F.grav * I.droopK * (0.35 + a) * (0.8 + 0.3 * u)) * (F.brush && i === 0 ? 0.5 : 1);
      v = norm([v[0] * (1 - g * 0.4), v[1] * (1 - g * 0.6) - g, v[2] * (1 - g * 0.4)]);
      q = madd(q, v, ds); out.push(q);
    }
    return out;
  };

  const brush0 = r.range(0, 1.2), aging = !!F.aged && r.chance(sstep(0.5, 1, I.age) * 0.6);
  for (let li = 0; li < F.layers.length; li++) {
    const ly = F.layers[li];
    if (lod > ly.lod) continue;
    for (const side of [-1, 1]) {
      const rg = r.fork(`${li}:${side}`);
      const pickC = () => (F.aged ? (aging !== rg.chance(0.15) ? F.aged : ly.cells[0]) : ly.cells[rg.int(ly.cells.length)]);
      const main = pickC();
      const silverSide = !!F.silver && lod < 2 && rg.chance(F.silver);
      const c0 = FROND[main];
      const sideJ = rg.gauss() * F.jit * 0.4, ph = rg.range(0, 6.28), ph2 = rg.range(0, 6.28);
      const wave = (u: number) => Math.sin(u * 7 + ph) * 0.7 + Math.sin(u * 13 + ph2) * 0.3;
      // Runs of texture: enough to keep leaflets near true size.
      const runs = lod === 2 || cheap > 1 || (lod === 1 && (cheap || F.lod1Cheap)) ? 1 : Math.max(1, Math.round((blade / c0.lenM) * (F.density ?? 1.0)));
      const per = lod === 0 ? Math.max(1, Math.round(F.groups / runs)) : 1;
      for (let ri = 0; ri < runs; ri++) {
        let name = silverSide ? 'silver' : ri === 0 ? main : pickC();
        if (I.old) name = runs > 1 && ri === 0 ? main : 'old';
        const c = FROND[name], cell = k.cell(name), flip = rg.chance(0.4);
        for (let gi = 0; gi < per; gi++) {
          const f0 = gi / per, f1 = (gi + 1) / per;
          const ov = F.brush ? 0.5 : 0.08;
          const ua = (ri + f0) / runs, ub = Math.min(1, (ri + f1 + (gi < per - 1 ? ov / per : 0)) / runs);
          const rows = lod === 0 ? Math.max(F.groups > 1 && !F.lod1Cheap && !F.brush ? 2 : 1, Math.round((cheap > 1 ? 3 : cheap ? 4 : 8) / (runs * per))) : lod === 1 ? Math.max(cheap > 1 ? 3 : 2, Math.round((cheap ? 3 : F.brush ? 6 : 5) / runs)) : cheap > 1 ? 2 : cheap ? 2 : 3;
          const cols = lod === 0 ? (multi || cheap ? 2 : 3) : lod === 1 && !cheap && !multi ? 2 : 1;
          const gJ = per * runs > 1 ? F.jit : 0;
          // Brush layers spiral around the rachis group by group, covering the full circle.
          const dihG = F.brush ? (ly.dih + brush0 + (per * runs > 1 ? ((gi + ri * per) % 2) * 0.6 + rg.gauss() * 0.1 : 0) + (side < 0 ? 0.4 : 0)) : ly.dih + sideJ + rg.gauss() * gJ * 0.5;
          const lenG = (ly.len ?? 1) * lodLen * (I.old ? 0.9 : 1) * (1 + rg.gauss() * gJ * 0.2) * (silverSide ? 0.97 : 1);
          const sweepG = rg.gauss() * gJ * 0.2;
          const droopG = (ly.droop ?? F.droop) * I.droopK * (1 + rg.gauss() * gJ * 0.4);
          const tint = tintVar(rg, I.tint, 0.03);
          const col: V3 = I.old && name !== 'old' ? [1.5, 1.15, 0.7] : I.old && runs === 1 ? [0.95, 1.15, 1.05] : lod === 2 && F.silver && !I.old ? [tint[0] * (1 + F.silver * 0.8), tint[1] * (1 + F.silver * 0.35), tint[2] * (1 + F.silver)] : tint;
          const frames: { fr: ReturnType<Spine['at']>; t: number; ct: number; cv: V3[] }[] = [];
          for (let q = 0; q <= rows; q++) {
            const b = q / rows, u = lerp(ua, ub, b), ff = lerp(f0, f1, b), ct = (flip ? 1 - ff : ff);
            const t = toT(u), fr = sp.at(t);
            const L = sp.L * F.span * env(u) * I.scale * lenG * reach(c, ct) * (1 + wave(u + 0.3) * F.jit * 0.4);
            const d0 = F.brush ? dihG + wave(u) * 0.25 + u * 0.8 : dihG + 0.2 * (1 - u) + wave(u) * F.jit;
            const dih = F.brush ? d0 : lerp(d0, 1.2 + (d0 - 0.3) * 0.3, I.fold);
            frames.push({ fr, t, ct, cv: curveFor(fr, u, side, F.brush ? L * (1 - I.fold * 0.6) : L, dih, droopG * (1 - I.fold * 0.8), lerp(F.sweep0, F.sweep1, u * u) + sweepG * (aging ? 1.6 : 1) + I.fold * 0.5, cols) });
          }
          const at = (b: number) => frames[Math.round(b * rows)];
          k.patch(cell, cols, rows,
            (a, b) => { const f = at(b), o = f.cv[Math.round(a * cols)]; return [f.fr.p[0] + o[0], f.fr.p[1] + o[1], f.fr.p[2] + o[2]]; },
            (a, b) => { const f = at(b); return [a * Math.min(1, reach(c, f.ct) + 0.02), f.ct]; },
            (p, fn, _a, b) => k.shadeN(p, F.brush ? norm(at(b).cv[cols]) : fn, F.brush ? 0.6 : 0.7),
            (p, a, b) => wind(at(b).t, a * a * 0.8 + a * 0.2, p, col, a * 0.08));
        }
      }
    }
  }
}
