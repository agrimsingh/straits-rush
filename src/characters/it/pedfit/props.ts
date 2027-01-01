/** Things people carry by day: parasols, takeaway, drinks. Node-safe. */
import { B, B_BAG, B_PHONE, B_UMBRELLA, BIND, type V3 } from '../../../world/crowds/people/rig';

export type Held = 'phone' | 'phoneWide' | 'cup' | 'iced' | 'parasol' | 'takeaway' | 'kraft' | 'bag' | 'box' | 'spoon' | 'fan' | 'ground' | 'flag' | 'map' | 'snack';

/** Per vertex: position, normal, occlusion, bone, colour and how it is tinted (1 fixed, 2 left tint, 3 right tint, 4 parasol cloth). */
export interface PropMesh { pos: number[]; nrm: number[]; ao: number[]; bone: number[]; col: number[]; mode: number[]; index: number[] }

export class Kit {
  m: PropMesh = { pos: [], nrm: [], ao: [], bone: [], col: [], mode: [], index: [] };
  col = 0xffffff; mode = 1; ao = 1;
  constructor(public bone: number, public o: V3 = [0, 0, 0]) {}
  use(col: number, mode = 1, ao = 1) { this.col = col; this.mode = mode; this.ao = ao; return this; }
  v(p: V3, n: V3, ao = this.ao) {
    const l = Math.hypot(n[0], n[1], n[2]) || 1, m = this.m;
    m.pos.push(p[0] + this.o[0], p[1] + this.o[1], p[2] + this.o[2]); m.nrm.push(n[0] / l, n[1] / l, n[2] / l);
    m.ao.push(ao); m.bone.push(this.bone); m.col.push(this.col); m.mode.push(this.mode);
    return m.ao.length - 1;
  }
  tri(a: number, b: number, c: number) {
    const P = this.m.pos, N = this.m.nrm, g = (i: number, k: number) => P[i * 3 + k]!;
    const u = [0, 1, 2].map((k) => g(b, k) - g(a, k)), w = [0, 1, 2].map((k) => g(c, k) - g(a, k));
    const s = (u[1]! * w[2]! - u[2]! * w[1]!) * N[a * 3]! + (u[2]! * w[0]! - u[0]! * w[2]!) * N[a * 3 + 1]! + (u[0]! * w[1]! - u[1]! * w[0]!) * N[a * 3 + 2]!;
    if (s >= 0) this.m.index.push(a, b, c); else this.m.index.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  /** Grid of (rows x cols) points; `f` gives position and normal. */
  grid(rows: number, cols: number, f: (i: number, j: number) => [V3, V3, number?]) {
    const o = this.m.ao.length;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const [p, n, a] = f(i / rows, j / cols); this.v(p, n, a ?? this.ao); }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = o + i * (cols + 1) + j, b = a + cols + 1; this.quad(a, a + 1, b + 1, b); }
  }
  /** Surface of revolution about Y through (radius, y) rows. */
  lathe(c: V3, rows: [number, number][], seg = 12, sx = 1, sz = 1, sq = 1, wob = 0) {
    const n = rows.length - 1, q = (v: number) => Math.sign(v) * Math.abs(v) ** sq;
    this.grid(n, seg, (u, w) => {
      const i = Math.round(u * n), [r, y] = rows[i]!, a = rows[Math.max(0, i - 1)]!, b = rows[Math.min(n, i + 1)]!;
      const th = w * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th), k = 1 + wob * Math.sin(th * 5 + y * 40) * Math.sin(th * 3 - y * 23);
      const dr = b[1] - a[1], dy = a[0] - b[0];
      return [[c[0] + q(cs) * r * sx * k, c[1] + y, c[2] + q(sn) * r * sz * k], [cs * dr, dy, sn * dr]];
    });
  }
  /** Rod between two points. */
  rod(a: V3, b: V3, r: number, seg = 5) {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, D = d.map((v) => v / l) as V3;
    const ref: V3 = Math.abs(D[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const cr = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    let U = cr(D, ref); const ul = Math.hypot(...U); U = U.map((v) => v / ul) as V3; const W = cr(D, U);
    this.grid(1, seg, (u, w) => {
      const th = w * Math.PI * 2, n = [0, 1, 2].map((k) => U[k]! * Math.cos(th) + W[k]! * Math.sin(th)) as V3, c = u ? b : a;
      return [[c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r], n];
    });
  }
  box(c: V3, h: V3, taper = 1) {
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3, n: V3 = [0, 0, 0]; n[ax] = s;
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => {
        const p: V3 = [0, 0, 0]; p[ax] = s * h[ax]!; p[u] = i! * h[u]!; p[w] = k! * h[w]!;
        if (p[1] < 0) { p[0] *= taper; p[2] *= taper; }
        return this.v([c[0] + p[0], c[1] + p[1], c[2] + p[2]], n);
      });
      this.quad(q[0]!, q[1]!, q[2]!, q[3]!);
    }
  }
}

function parasol(fine: boolean) {
  const k = new Kit(B_UMBRELLA), R = 0.52, ribs = 8, per = fine ? 3 : 1, rows = fine ? 4 : 2;
  const y = (r: number) => 0.98 - 0.27 * (r / R) ** 1.7;
  for (const side of [1, -1]) {
    k.use(0xffffff, 4);
    k.grid(rows, ribs * per, (u, w) => {
      const th = w * Math.PI * 2, ph = (w * ribs) % 1, sag = Math.sin(Math.PI * ph), r = Math.max(0.004, u * R * (1 - 0.07 * sag * u));
      const yy = y(u * R) - 0.025 * sag * u - (side < 0 ? 0.004 : 0), sl = (0.27 * 1.7 * (Math.max(u, 0.05)) ** 0.7) / R;
      return [[Math.cos(th) * r, yy, Math.sin(th) * r], [Math.cos(th) * sl * side, side, Math.sin(th) * sl * side], side < 0 ? 0.75 : 1];
    });
  }
  k.use(0x3a3c40).rod([0, -0.08, 0], [0, 1.03, 0], 0.007);
  if (fine) {
    k.use(0x1e1f22).rod([0, -0.1, 0], [0, 0.06, 0], 0.015, 8);
    k.use(0x55585c);
    for (let i = 0; i < ribs; i++) { const th = (i / ribs) * Math.PI * 2; k.rod([0, 0.7, 0], [Math.cos(th) * 0.3, y(0.3) - 0.01, Math.sin(th) * 0.3], 0.004, 3); }
  }
  return k.m;
}

/** A carrier bag of takeaway boxes, knotted at the top. */
function takeaway() {
  const k = new Kit(B_BAG);
  k.use(0xffffff, 2);
  k.lathe([0, 0, 0], [[0.001, -0.36], [0.06, -0.36], [0.085, -0.345], [0.09, -0.3], [0.088, -0.25], [0.075, -0.19], [0.045, -0.13], [0.016, -0.07], [0.011, -0.03], [0.001, 0.0]], 14, 0.8, 1.2, 0.6, 0.08);
  k.lathe([0, 0, 0], [[0.012, 0.0], [0.02, 0.03], [0.001, 0.05]], 6);
  return k.m;
}
/** A paper carrier with twisted handles. */
function kraft() {
  const k = new Kit(B_BAG);
  k.use(0xffffff, 2).box([0, -0.25, 0], [0.055, 0.13, 0.11], 1.05);
  k.use(0x4a3a2a, 1, 0.5).box([0, -0.119, 0], [0.045, 0.002, 0.1]);
  k.use(0x8a6a48);
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) {
    const p = (j: number): V3 => { const t = (j / 6) * Math.PI; return [sx * 0.05 * (1 - Math.sin(t)) ** 1.3, -0.12 + 0.125 * Math.sin(t), -0.05 * Math.cos(t)]; };
    k.rod(p(i), p(i + 1), 0.005, 4);
  }
  return k.m;
}

/** Cups sit in the right hand with their rim toward -Z of the bind pose. */
function cupMesh(iced: boolean) {
  const w = BIND[B.handR]!, k = new Kit(B.handR);
  const L = (rows: [number, number][]) => k.lathe([0, 0, 0], rows, 12);
  if (iced) {
    k.use(0x6b4a33).lathe([0, 0, 0], [[0.001, -0.075], [0.031, -0.075], [0.04, 0.03]], 12);
    k.use(0xc9c2b4).lathe([0, 0, 0], [[0.04, 0.03], [0.044, 0.07]], 12);
    k.use(0xd8d8d4).lathe([0, 0, 0], [[0.046, 0.07], [0.046, 0.076], [0.03, 0.095], [0.001, 0.1]], 12);
    k.use(0x2f6b45).rod([0.005, 0.08, 0], [0.02, 0.17, 0], 0.005);
  } else {
    k.use(0xd9d4ca); L([[0.001, -0.06], [0.03, -0.06], [0.034, -0.015]]);
    k.use(0x7a5a40); L([[0.035, -0.015], [0.039, 0.03]]);
    k.use(0xd9d4ca); L([[0.038, 0.03], [0.041, 0.058]]);
    k.use(0x2a2a2c); L([[0.043, 0.058], [0.043, 0.066], [0.036, 0.074], [0.001, 0.074]]);
  }
  // Turn +Y onto -Z.
  const P = k.m.pos, N = k.m.nrm;
  for (let i = 0; i < P.length; i += 3) {
    const y = P[i + 1]!, z = P[i + 2]!, ny = N[i + 1]!, nz = N[i + 2]!;
    P[i] += w[0] - 0.048; P[i + 1] = w[1] - 0.08 + z; P[i + 2] = w[2] - y;
    N[i + 1] = nz; N[i + 2] = -ny;
  }
  return k.m;
}

function box(bone: number) {
  const k = new Kit(bone);
  k.use(0xb08a5e).box([0, 0.03, 0], [0.09, 0.03, 0.065], 0.85);
  k.use(0xd8c9a0).box([-0.035, 0.062, 0], [0.045, 0.006, 0.055]);
  k.use(0x8a4a22).box([0.04, 0.064, -0.02], [0.035, 0.008, 0.032]);
  k.use(0x4f7a35).box([0.04, 0.063, 0.035], [0.035, 0.007, 0.02]);
  return k.m;
}
function spoon() {
  const k = new Kit(B.handR, BIND[B.handR]!);
  k.use(0xe6e2d8).rod([-0.02, -0.06, 0.0], [-0.02, -0.18, -0.035], 0.005);
  k.box([-0.02, -0.195, -0.04], [0.005, 0.02, 0.014]);
  return k.m;
}
function fan() {
  const k = new Kit(B.handR, BIND[B.handR]!);
  k.use(0x8a6a48).rod([-0.025, -0.05, 0], [-0.025, -0.14, 0], 0.007);
  for (const s of [1, -1]) {
    k.use(0xffffff, 3);
    k.grid(2, 10, (u, w) => { const a = (w - 0.5) * 2.4, r = 0.03 + u * 0.17; return [[-0.025 + 0.006 * Math.sin(w * 31), -0.12 - Math.cos(a) * r, Math.sin(a) * r], [s, 0, 0]]; });
  }
  return k.m;
}
/** A bag set down beside someone resting. */
function ground() {
  const k = new Kit(B_BAG);
  k.use(0xffffff, 2).lathe([0, 0, 0], [[0.001, 0], [0.12, 0], [0.14, 0.04], [0.14, 0.2], [0.12, 0.3], [0.07, 0.36], [0.001, 0.37]], 12, 1.1, 0.7, 0.6);
  k.use(0x2a2a2c).box([0, 0.12, -0.1], [0.09, 0.07, 0.02]);
  return k.m;
}

/** A phone a little larger than life, so that taking a photograph reads from across a plaza. */
function handset() {
  const k = new Kit(B_PHONE);
  k.use(0x1c1d20).box([0, 0.04, 0], [0.046, 0.094, 0.007]);
  k.use(0x8fa6bc).box([0, 0.04, 0.0075], [0.04, 0.086, 0.001]);
  k.use(0x9a9ea4).box([0.02, 0.1, -0.008], [0.016, 0.018, 0.002]);
  return k.m;
}

/** A tour guide's pennant on a short pole. */
function flag() {
  const k = new Kit(B_PHONE);
  k.use(0x8c8e90).rod([0, -0.1, 0], [0, 0.95, 0], 0.008);
  for (const s of [1, -1]) {
    k.use(0xffffff, 3);
    k.grid(2, 5, (u, w) => [[w * 0.3, 0.93 - u * 0.26 * (1 - 0.6 * w) - 0.04 * w, w * 0.3 + 0.03 * Math.sin(w * 7)], [-0.7 * s, 0, 0.7 * s]]);
  }
  return k.m;
}
/** A folded city map held open in both hands. */
function map() {
  const k = new Kit(B_PHONE);
  for (const s of [1, -1]) {
    k.use(s > 0 ? 0xd8d2bc : 0xc8c2ae);
    k.grid(1, 4, (u, w) => [[(w - 0.5) * 0.4, (u - 0.5) * 0.28, (Math.round(w * 4) % 2) * 0.015], [0, 0, s]]);
  }
  k.use(0x7fa0b8).box([0.06, 0.03, 0.017], [0.07, 0.03, 0.001]);
  k.use(0x8aa878).box([-0.09, -0.05, 0.017], [0.05, 0.05, 0.001]);
  return k.m;
}
/** Street food in a paper cup. */
function snack() {
  const k = new Kit(B_PHONE);
  k.use(0xc8b088).lathe([0, 0, 0], [[0.001, -0.03], [0.04, -0.03], [0.058, 0.07]], 10);
  k.use(0xa8642c).lathe([0, 0, 0], [[0.055, 0.065], [0.04, 0.09], [0.001, 0.1]], 10);
  k.use(0xd8c8a0).rod([0.01, 0.07, 0], [0.03, 0.16, 0.01], 0.004, 4);
  return k.m;
}

export type PropName = Exclude<Held, 'phone' | 'phoneWide' | 'bag'> | 'parasolFar' | 'boxR' | 'handset';
export function props(): [PropName, PropMesh][] {
  return [['handset', handset()], ['parasol', parasol(true)], ['parasolFar', parasol(false)], ['takeaway', takeaway()], ['kraft', kraft()], ['cup', cupMesh(false)], ['iced', cupMesh(true)],
    ['box', box(B_BAG)], ['boxR', box(B_PHONE)], ['spoon', spoon()], ['fan', fan()], ['ground', ground()], ['flag', flag()], ['map', map()], ['snack', snack()]];
}
