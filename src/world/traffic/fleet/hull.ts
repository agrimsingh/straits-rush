/**
 * Vehicle hull as an implicit solid made of a lower tub and a cabin, each shaped by side,
 * plan and section profiles. Every LOD samples the same solid, so silhouettes and normals agree.
 */
import { clamp, curve, mix, smooth, norm, M, type Mesh, type V2, type V3 } from './kit';

export interface Wheel { x: number; y: number; z: number; r: number; w: number; steer: boolean }
type F1 = (x: number) => number;
type Field = (x: number, y: number, z: number) => number;

/** Rounded intersection of two distances. */
export function rint(a: number, b: number, r: number) {
  const u = Math.max(a + r, 0), v = Math.max(b + r, 0);
  return Math.min(-r, Math.max(a, b)) + Math.sqrt(u * u + v * v);
}

const STEP = 1 / 80;
function lut(f: F1, x0: number, x1: number): F1 {
  const n = Math.ceil((x1 - x0) / STEP), t = new Float64Array(n + 2);
  for (let i = 0; i <= n + 1; i++) t[i] = f(x0 + i * STEP);
  return (x) => {
    let u = (x - x0) / STEP;
    u = u < 0 ? 0 : u > n ? n : u;
    const i = u | 0, a = t[i];
    return a + (t[i + 1] - a) * (u - i);
  };
}
const slope = (f: F1, x0: number, x1: number) => lut((x) => { let d = 0; for (const o of [0.05, 0.1, 0.16]) d += (f(x + o) - f(x - o)) / (6 * o); return 1 / Math.sqrt(1 + d * d); }, x0, x1);

export interface HullSpec {
  L: number; W: number; H: number;
  /** Profiles keyed by s, metres behind the front bumper. Heights are on the centreline. */
  deck: V2[]; floor: V2[]; roof?: V2[];
  plan?: V2[];
  /** Inward inset of nose and tail keyed by height. */
  nose: V2[]; tail: V2[];
  /** Plan corner radii [across, along]. */
  noseR: [number, number]; tailR: [number, number];
  noseBow?: number; tailBow?: number;
  cabW?: number; cabY?: number; cabLean?: number; cabBow?: number; cabTaper?: V2[];
  screenBow?: number; backBow?: number; roofCrown?: number; roofEdge?: number;
  tuck?: number; waist?: number; shoulder?: number; crown?: number;
  edge?: number; noseEdge?: number; tailEdge?: number; footR?: number;
  scallop?: number; flare?: number; archGap?: number;
  sculpt?: (s: number, y: number) => number;
  lift?: (s: number, x: number) => number;
  density?: number; endSegs?: number; core?: [number, number]; rows?: number; cabRows?: number;
  rakeFix?: number; upRows?: number; pivotH?: number; ends?: [number, number]; longK?: number;
  /** s dividing the nose half from the tail half, for a body much shorter than L. */
  split?: number;
  wheels: Wheel[];
}

export class Hull {
  readonly o: HullSpec;
  readonly zf: number; readonly zr: number;
  readonly deck: F1; readonly floor: F1; readonly roof: F1;
  private plan: F1; private taper: F1; private nose: F1; private tail: F1;
  private dDeck: F1; private dRoof: F1; private dNose: F1; private dTail: F1;
  readonly archR: number[]; readonly axles: Wheel[];
  readonly c0: number; readonly c1: number; readonly cabW: number; readonly cabY: number; readonly hasCab: boolean;

  constructor(o: HullSpec) {
    this.o = o;
    this.zf = -o.L / 2; this.zr = o.L / 2;
    const a = -1, b = o.L + 1;
    const deck = curve(o.deck), roof = curve(o.roof ?? [[0, -5]]), nose = curve(o.nose), tail = curve(o.tail);
    this.hasCab = !!o.roof;
    this.deck = lut(deck, a, b); this.dDeck = slope(deck, a, b);
    this.floor = lut(curve(o.floor), a, b);
    this.roof = lut(roof, a, b); this.dRoof = slope(roof, a, b);
    this.plan = lut(curve(o.plan ?? [[0, o.W / 2]]), a, b);
    this.taper = lut(curve(o.cabTaper ?? [[0, 0]]), a, b);
    this.nose = lut(nose, -0.2, o.H + 0.5); this.dNose = slope(nose, -0.2, o.H + 0.5);
    this.tail = lut(tail, -0.2, o.H + 0.5); this.dTail = slope(tail, -0.2, o.H + 0.5);
    this.axles = o.wheels.filter((w, i, arr) => arr.findIndex((q) => q.z === w.z) === i);
    this.archR = this.axles.map((w) => w.r + (o.archGap ?? 0.045));
    this.cabW = o.cabW ?? o.W / 2 - 0.1; this.cabY = o.cabY ?? 1;
    this.c0 = o.roof ? o.roof[0][0] : 0; this.c1 = o.roof ? o.roof[o.roof.length - 1][0] : 0;
  }
  /** How far the end face has receded at this height; flattens markings over raked ends. */
  private rakeL: F1[] | null = null;
  rake(y: number, z: number) {
    if (this.o.split !== undefined && z - this.zf > this.o.split) return 0;
    const c = this.o.rakeFix ?? 0;
    if (!c) return 0;
    this.rakeL ??= [0, 1].map((e) => {
      const s = e ? this.o.L - 0.4 : 0.4, lo = this.floor(s) + 0.06, hi = this.deck(s + (e ? 0 : 1.2)) - 0.1;
      return lut((q) => { q = clamp(q, lo, hi); return c * Math.max(0, e ? this.zr - this.rearZ(0, q) : this.frontZ(0, q) - this.zf); }, 0, this.o.H);
    });
    return this.rakeL[z < 0 ? 0 : 1](y);
  }
  s(z: number) { return z - this.zf; }
  z(s: number) { return s + this.zf; }

  tub = (x: number, y: number, z: number): number => {
    const o = this.o, s = z - this.zf;
    x = Math.abs(x);
    const D = this.deck(s), F = this.floor(s), W = this.plan(s);
    const h = clamp((y - F) / Math.max(0.2, D - F), -0.3, 1.3);
    const waist = o.waist ?? 0.6;
    let w = W;
    if (h < waist) { const k = (waist - h) / waist; w -= (o.tuck ?? 0.06) * k * k; }
    else { const k = (h - waist) / (1 - waist); w -= (o.shoulder ?? 0.06) * k * k; }
    if (o.scallop && this.axles.length > 1) {
      const k = (h - 0.34) / 0.22;
      w -= o.scallop * Math.exp(-k * k) * smooth(0.25, 0.75, Math.min(z - this.axles[0].z, this.axles[1].z - z));
    }
    for (let i = 0; i < this.axles.length; i++) {
      const q = this.axles[i], dz = z - q.z;
      if (dz > -1.1 && dz < 1.1) {
        const dy = y - q.y, d = Math.sqrt(dz * dz + dy * dy) - this.archR[i];
        w += (o.flare ?? 0.012) * (1 - smooth(-0.05, 0.4, d)) * (1 - smooth(0.5, 1.1, h));
      }
    }
    if (o.sculpt) w += o.sculpt(s, y);
    const xn = x / W;
    const front = s < (o.split ?? o.L / 2);
    let dEnd: number, R: [number, number];
    if (front) { dEnd = (this.nose(y) + (o.noseBow ?? 0.08) * xn * xn - s) * this.dNose(y); R = o.noseR; }
    else { dEnd = (s - (o.L - this.tail(y) - (o.tailBow ?? 0.06) * xn * xn)) * this.dTail(y); R = o.tailR; }
    const dSide = x - w;
    const u = (dSide + R[0]) / R[0], v = (dEnd + R[1]) / R[1];
    const dPlan = u > 0 && v > 0 ? (Math.sqrt(u * u + v * v) - 1) * ((u * R[0] + v * R[1]) / (u + v)) : Math.max(dSide, dEnd);
    const c2 = xn * xn;
    let top = D - (o.crown ?? 0.07) * (0.75 * c2 + 0.25 * c2 * c2);
    if (o.lift) top += o.lift(s, x);
    const edge = o.edge ?? 0.08;
    const e = mix((front ? o.noseEdge : o.tailEdge) ?? edge, edge, smooth(0.3, 1.1, Math.min(s, o.split === undefined ? o.L - s : o.L - this.tail(y) - s)));
    return rint(rint(dPlan, (y - top) * this.dDeck(s), e), F - y, o.footR ?? 0.05);
  };

  cab = (x: number, y: number, z: number): number => {
    const o = this.o, s = z - this.zf;
    x = Math.abs(x);
    const mid = (this.c0 + this.c1) / 2, cx = Math.min(1.4, x / this.cabW), c2 = cx * cx;
    const fade = smooth(0, (this.c1 - this.c0) * 0.4, Math.abs(s - mid));
    const s2 = s < mid ? s - (o.screenBow ?? 0.14) * c2 * fade : s + (o.backBow ?? o.screenBow ?? 0.14) * c2 * fade;
    const R = this.roof(s2) - (o.roofCrown ?? 0.06) * (0.7 * c2 + 0.3 * c2 * c2);
    const up = y - this.cabY;
    const cw = this.cabW - this.taper(s) - (o.cabLean ?? 0.4) * up + (o.cabBow ?? 0.02) * Math.sin(clamp(up / Math.max(0.25, o.H - this.cabY)) * Math.PI);
    return rint(x - cw, Math.max((y - R) * this.dRoof(s2), (this.c0 - s2) * 0.7, (s2 - this.c1) * 0.7), o.roofEdge ?? 0.1);
  };

  field = (x: number, y: number, z: number) => {
    const d = this.tub(x, y, z), s = z - this.zf;
    return this.hasCab && y > this.cabY - 0.3 && s > this.c0 - 0.3 && s < this.c1 + 0.3 ? Math.min(d, this.cab(x, y, z)) : d;
  };

  grad(x: number, y: number, z: number, f: Field = this.field, e = 0.01): V3 {
    return norm([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]);
  }

  private cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, f: Field): V3 {
    let a = 0, fa = f(ox, oy, oz);
    if (fa > 0) return [ox, oy, oz];
    let b = 0, fb = fa;
    for (let i = 0; i < 400; i++) {
      b = a + clamp(-fa, 0.04, 0.6); fb = f(ox + dx * b, oy + dy * b, oz + dz * b);
      if (fb > 0) break;
      a = b; fa = fb;
    }
    for (let i = 0; i < 12; i++) {
      const m = a + ((b - a) * fa) / (fa - fb), fm = f(ox + dx * m, oy + dy * m, oz + dz * m);
      if (Math.abs(fm) < 5e-5) { a = b = m; break; }
      if (fm < 0) { a = m; fa = fm; fb *= 0.5; } else { b = m; fb = fm; fa *= 0.5; }
    }
    const t = (a + b) / 2;
    return [ox + dx * t, oy + dy * t, oz + dz * t];
  }

  private inward(x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number): number {
    let t = 0, prev = 0;
    for (let i = 0; i < 400 && t <= max; i++) {
      const f = this.field(x + dx * t, y + dy * t, z + dz * t);
      if (f < 0) {
        let a = prev, b = t;
        for (let k = 0; k < 14; k++) { const mid = (a + b) / 2; if (this.field(x + dx * mid, y + dy * mid, z + dz * mid) < 0) b = mid; else a = mid; }
        return (a + b) / 2;
      }
      prev = t; t += clamp(f * 0.6, 0.01, 0.2);
    }
    return NaN;
  }
  hit(p: V3, d: V3, max = 3): { p: V3; n: V3 } | null {
    const t = this.inward(p[0], p[1], p[2], d[0], d[1], d[2], max);
    if (isNaN(t)) return null;
    const q: V3 = [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
    return { p: q, n: this.grad(q[0], q[1], q[2]) };
  }
  sideX(z: number, y: number) { const x0 = this.o.W * 0.75, t = this.inward(x0, y, z, -1, 0, 0, x0); return isNaN(t) ? 0 : x0 - t; }
  frontZ(x: number, y: number) { const z0 = this.zf - 0.2, t = this.inward(x, y, z0, 0, 0, 1, 4); return isNaN(t) ? this.zf + 0.5 : z0 + t; }
  rearZ(x: number, y: number) { const z0 = this.zr + 0.2, t = this.inward(x, y, z0, 0, 0, -1, 4); return isNaN(t) ? this.zr - 0.5 : z0 - t; }
  topY(x: number, z: number) { const y0 = this.o.H + 0.2, t = this.inward(x, y0, z, 0, -1, 0, y0); return isNaN(t) ? 0 : y0 - t; }

  archY(z: number, base: number) {
    let y = base;
    for (let i = 0; i < this.axles.length; i++) {
      const w = this.axles[i], r = this.archR[i], d = z - w.z;
      if (d > -r && d < r) y = Math.max(y, w.y + Math.sqrt(r * r - d * d));
    }
    return y;
  }

  /** Emits the right half. */
  emit(m: Mesh, lod: number) {
    const o = this.o, hw = o.W / 2;
    const k = [o.L > 8 || !this.hasCab ? 1.1 : 0.95, 0.55, 0.27][lod] * (o.density ?? 1);
    const long = o.longK ?? (o.L > 8 ? 0.4 : 1);
    let z0 = this.zf + Math.max(0.55, o.noseR[1] + 0.3), z1 = this.zr - Math.max(0.45, o.tailR[1] + 0.25);
    const need0 = Math.min(...this.axles.map((w, i) => w.z - this.archR[i] - 0.03));
    const need1 = Math.max(...this.axles.map((w, i) => w.z + this.archR[i] + 0.03));
    z0 = Math.max(this.zf + 0.3, Math.min(z0, need0)); z1 = Math.min(this.zr - 0.25, Math.max(z1, need1));
    if (o.ends) { z0 = this.z(o.ends[0]); z1 = this.z(o.ends[1]); }
    const n = Math.max(3, Math.round(((z1 - z0) / 0.15) * k * long));
    let zs = Array.from({ length: n + 1 }, (_, i) => mix(z0, z1, i / n));
    const lowY = (z: number) => this.floor(this.s(z)) + (o.footR ?? 0.05) * 0.6;
    const cut = lod < 2;
    if (cut) {
      const seg = lod ? 6 : 12;
      this.axles.forEach((w, i) => {
        const r = this.archR[i], a0 = Math.asin(clamp((lowY(w.z) - w.y) / r, -0.9, 0.9)), ext = r * Math.cos(a0);
        const add = [w.z - ext - 0.008, w.z + ext + 0.008];
        for (let j = 0; j <= seg; j++) add.push(w.z - r * Math.cos(mix(a0 + 0.03, Math.PI - a0 - 0.03, j / seg)));
        zs = zs.filter((z, q) => q === 0 || q === zs.length - 1 || Math.abs(z - w.z) > ext + 0.06).concat(add.filter((z) => z > z0 + 0.005 && z < z1 - 0.005)).sort((p, q) => p - q);
      });
    }
    const archTop = Math.max(...this.axles.map((w, i) => w.y + this.archR[i]));
    m.use(M.skin);
    this.shell(m, this.tub, {
      z0, z1, zs, coreX: hw - 0.45,
      nEnd: !lod && o.endSegs ? o.endSegs : Math.max(2, Math.round((lod ? 10 : 11) * k)), low: Math.max(1, Math.round((o.rows ?? 8) * k)), up: Math.max(3, Math.round((o.upRows ?? 10) * k)),
      base: lowY,
      pivot: (z) => { const s = this.s(z), D = this.deck(s), F = this.floor(s); return Math.min(D - (o.crown ?? 0.07) - 0.1, Math.max(mix(F, D, o.pivotH ?? 0.6), archTop + 0.05)); },
      cut: cut ? (z, y) => this.archY(z, y) : null, cab: false,
    });
    if (this.hasCab) {
      const [a, b] = (o.core ?? [mix(this.c0, this.c1, 0.4), mix(this.c0, this.c1, 0.65)]).map((s) => this.z(s));
      const n2 = Math.max(1, Math.round(((b - a) / 0.2) * k * long));
      const base = (z: number) => this.deck(this.s(z)) - (o.crown ?? 0.07) - 0.06;
      this.shell(m, this.cab, {
        z0: a, z1: b, zs: Array.from({ length: n2 + 1 }, (_, i) => mix(a, b, i / n2)),
        coreX: this.cabW * 0.5,
        nEnd: Math.max(2, Math.round(10 * k)), low: 0, up: Math.max(3, Math.round((o.cabRows ?? 11) * k)),
        base, pivot: base, cut: null, cab: true,
      });
    }
  }

  private shell(m: Mesh, f: Field, g: Shell) {
    interface Col { ox: number; z: number; dx: number; dz: number; dir: number }
    const py0 = (z: number) => g.pivot(z);
    const endCols = (z: number, dir: number) => {
      // Distribute columns evenly along the actual equator outline.
      const at = (a: number): Col => {
        const th = smooth(0.1, 1, a) * Math.PI / 2;
        return { ox: g.coreX * Math.min(1, a * 1.3), z, dx: Math.sin(th), dz: dir * Math.cos(th), dir };
      };
      const N = 24, acc = [0];
      let prev = this.cast(0, py0(z), z, 0, 0, dir, f);
      const cand: Col[] = [at(0)];
      for (let i = 1; i <= N; i++) {
        const c = at(i / N), p = this.cast(c.ox, py0(z), z, c.dx, 0, c.dz, f);
        acc.push(acc[i - 1] + Math.hypot(p[0] - prev[0], p[2] - prev[2]));
        prev = p; cand.push(c);
      }
      const out: Col[] = [];
      let j = 0;
      for (let i = 0; i < g.nEnd; i++) {
        const target = (acc[N] * i) / g.nEnd;
        while (j < N - 1 && acc[j + 1] < target) j++;
        out.push(at((j + (target - acc[j]) / Math.max(1e-9, acc[j + 1] - acc[j])) / N));
      }
      return out;
    };
    const cols: Col[] = [...endCols(g.z0, -1), ...g.zs.map((z) => ({ ox: g.coreX, z, dx: 1, dz: 0, dir: 0 })), ...endCols(g.z1, 1).reverse()];
    const FINE = g.up > 12 ? 40 : 28;
    const base = m.count, R = g.low + g.up + 1;
    cols.forEach((c, i) => {
      const py = g.pivot(c.z), by = g.base(c.z);
      const col: V3[] = [];
      const cy = g.cut && !c.dir ? Math.min(g.cut(c.z, by), py - 0.03) : by;
      for (let j = 0; j < g.low; j++) col.push(this.cast(c.ox, mix(cy, py, j / g.low), c.z, c.dx, 0, c.dz, f));
      const ray = (t: number): V3 => {
        const phi = (Math.PI / 2) * t, cp = Math.cos(phi);
        return this.cast(c.ox * (1 - t * t), py, c.z, c.dx * cp, Math.sin(phi), c.dz * cp, f);
      };
      const fine: V3[] = [];
      for (let q = 0; q <= FINE; q++) fine.push(q === FINE ? this.cast(0, py, c.z, 0, 1, 0, f) : ray(q / FINE));
      const acc = [0];
      let ex0 = 0, ey0 = 0, ez0 = 0;
      for (let q = 1; q <= FINE; q++) {
        const A = fine[q - 1], B = fine[q];
        const l = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]) || 1e-9;
        const ex = (B[0] - A[0]) / l, ey = (B[1] - A[1]) / l, ez = (B[2] - A[2]) / l;
        const turn = q > 1 ? Math.acos(clamp(ex * ex0 + ey * ey0 + ez * ez0, -1, 1)) : 0;
        acc.push(acc[q - 1] + l + turn * 0.3);
        ex0 = ex; ey0 = ey; ez0 = ez;
      }
      col.push(fine[0]);
      let q = 0;
      for (let j = 1; j < g.up; j++) {
        const target = (acc[FINE] * j) / g.up;
        while (q < FINE - 1 && acc[q + 1] < target) q++;
        col.push(ray((q + (target - acc[q]) / (acc[q + 1] - acc[q])) / FINE));
      }
      col.push(fine[FINE]);
      col.forEach((p, j) => {
        const seam = i === 0 || i === cols.length - 1 || j === R - 1;
        if (seam) p[0] = 0;
        let n = this.grad(p[0], p[1], p[2], f, 0.025);
        if (seam) n = norm([0, n[1], n[2]]);
        m.v(p[0], p[1], p[2], n[0], n[1], n[2], g.cab ? 0 : this.rake(p[1], p[2]), g.cab ? 1 : 0, this.occlusion(p, n, g.cab));
      });
    });
    for (let i = 0; i < cols.length - 1; i++) for (let j = 0; j < R - 1; j++) { const a = base + i * R + j; m.q(a, a + R, a + R + 1, a + 1); }
  }

  private occlusion(p: V3, n: V3, cab: boolean) {
    if (cab) return mix(0.68, 1, smooth(-0.02, 0.12, this.tub(p[0], p[1], p[2])));
    let g = mix(0.62, 1, smooth(0.1, 0.7, p[1])) * mix(0.75, 1, smooth(-0.8, 0, n[1]));
    this.axles.forEach((w, i) => { g *= mix(0.8, 1, smooth(-0.03, 0.1, Math.hypot(p[2] - w.z, p[1] - w.y) - this.archR[i])); });
    if (this.hasCab && n[1] > 0.3) g *= mix(0.7, 1, smooth(0, 0.15, this.cab(p[0], p[1], p[2])));
    return g;
  }
}

interface Shell {
  z0: number; z1: number; zs: number[]; coreX: number;
  nEnd: number; low: number; up: number; base: F1; pivot: F1; cut: ((z: number, y: number) => number) | null; cab: boolean;
}
