/** Umbrellas, ponchos and rain jackets for fitted bodies. Node-safe. */
import { B, B_BAG, B_UMBRELLA, type V3 } from '../../../world/crowds/people/rig';
import type { Geometry, Person } from '../pedfit/format';

/** How a vertex is coloured and lit. */
export const MODE = { fixed: 1, left: 2, right: 3, canopy: 4, lining: 5, second: 6, coat: 7, inside: 9 } as const;
/** A bone that hangs from the hips and swings with the knees. */
export const HANG = 31;

export interface GearMesh { pos: number[]; nrm: number[]; ao: number[]; bone: number[]; bone2: number[]; w: number[]; col: number[]; mode: number[]; uv: number[]; index: number[] }

type Skin = [number, number, number];
class Kit {
  m: GearMesh = { pos: [], nrm: [], ao: [], bone: [], bone2: [], w: [], col: [], mode: [], uv: [], index: [] };
  col = 0xffffff; mode: number = MODE.fixed; ao = 1;
  skin: (p: V3) => Skin;
  constructor(public bone: number) { this.skin = () => [this.bone, this.bone, 0]; }
  use(col: number, mode: number = MODE.fixed, ao = 1) { this.col = col; this.mode = mode; this.ao = ao; return this; }
  v(p: V3, n: V3, ao = this.ao, u = 0, w = 0) {
    const l = Math.hypot(n[0], n[1], n[2]) || 1, m = this.m, [a, b, k] = this.skin(p);
    m.pos.push(p[0], p[1], p[2]); m.nrm.push(n[0] / l, n[1] / l, n[2] / l);
    m.ao.push(ao); m.bone.push(a); m.bone2.push(b); m.w.push(k); m.col.push(this.col); m.mode.push(this.mode); m.uv.push(u, w);
    return m.ao.length - 1;
  }
  tri(a: number, b: number, c: number) {
    const P = this.m.pos, N = this.m.nrm, g = (i: number, k: number) => P[i * 3 + k]!;
    const u = [0, 1, 2].map((k) => g(b, k) - g(a, k)), w = [0, 1, 2].map((k) => g(c, k) - g(a, k));
    const n = (k: number) => N[a * 3 + k]! + N[b * 3 + k]! + N[c * 3 + k]!;
    const s = (u[1]! * w[2]! - u[2]! * w[1]!) * n(0) + (u[2]! * w[0]! - u[0]! * w[2]!) * n(1) + (u[0]! * w[1]! - u[1]! * w[0]!) * n(2);
    if (s >= 0) this.m.index.push(a, b, c); else this.m.index.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  /** Grid of points. Normals follow the surface unless given; `flip` turns them inward. */
  grid(rows: number, cols: number, f: (u: number, w: number) => V3, o: { flip?: boolean; ao?: (u: number, w: number) => number; uv?: (u: number, w: number) => [number, number]; out?: (p: V3) => V3; wrap?: boolean } = {}) {
    const at = this.m.ao.length, e = 0.01;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const u = i / rows, w = j / cols, p = f(u, w);
      const a = f(Math.max(0, u - e), w), b = f(Math.min(1, u + e), w);
      const c = f(u, o.wrap ? w - e : Math.max(0, w - e)), d = f(u, o.wrap ? w + e : Math.min(1, w + e));
      const s = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], t = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      let n: V3 = [s[1]! * t[2]! - s[2]! * t[1]!, s[2]! * t[0]! - s[0]! * t[2]!, s[0]! * t[1]! - s[1]! * t[0]!];
      const r = o.out ? o.out(p) : ([p[0], 0, p[2]] as V3);
      if (n[0] * r[0] + n[1] * r[1] + n[2] * r[2] < 0 !== !!o.flip) n = [-n[0], -n[1], -n[2]];
      const [tu, tv] = o.uv ? o.uv(u, w) : [w, u];
      this.v(p, n, o.ao ? o.ao(u, w) : this.ao, tu, tv);
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = at + i * (cols + 1) + j, b = a + cols + 1; this.quad(a, a + 1, b + 1, b); }
  }
  rod(a: V3, b: V3, r: number, seg = 5, r2 = r) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, D = d.map((v) => v / l);
    const ref = Math.abs(D[1]!) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const cr = (p: number[], q: number[]) => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!];
    let U = cr(D, ref); const ul = Math.hypot(...U); U = U.map((v) => v / ul); const W = cr(D, U);
    const o = this.m.ao.length;
    for (let i = 0; i < 2; i++) for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2, n = [0, 1, 2].map((k) => U[k]! * Math.cos(th) + W[k]! * Math.sin(th)) as V3, c = i ? b : a, rr = i ? r2 : r;
      this.v([c[0] + n[0] * rr, c[1] + n[1] * rr, c[2] + n[2] * rr], n);
    }
    for (let j = 0; j < seg; j++) this.quad(o + j, o + j + 1, o + seg + 2 + j, o + seg + 1 + j);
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

export type Canopy = 'stick' | 'compact' | 'golf';
/** Radius, height of the crown over the grip and drop to the rim. */
export const CANOPY: Record<Canopy, { R: number; top: number; drop: number; ribs: number; curve: number }> = {
  stick: { R: 0.54, top: 0.92, drop: 0.28, ribs: 8, curve: 1.8 },
  compact: { R: 0.48, top: 0.88, drop: 0.23, ribs: 8, curve: 1.6 },
  golf: { R: 0.6, top: 0.95, drop: 0.28, ribs: 8, curve: 1.7 },
};

function canopy(kind: Canopy, lvl: number) {
  const k = new Kit(B_UMBRELLA), { R, top, drop, ribs, curve } = CANOPY[kind];
  const per = [3, 2, 1][lvl]!, rows = [4, 3, 2][lvl]!;
  const y = (u: number) => top - drop * u ** curve;
  const at = (th: number, u: number, sag: number, off = 0): V3 => {
    const r = Math.max(0.006, u * R * (1 - 0.08 * sag * u * u));
    return [Math.cos(th) * r, y(u) - 0.03 * sag * u - off, Math.sin(th) * r];
  };
  const up = (): V3 => [0, 1, 0];
  for (let i = 0; i < ribs; i++) {
    const mode = kind === 'golf' && i % 2 ? MODE.second : MODE.canopy;
    const f = (off: number) => (u: number, w: number) => at(((i + w) / ribs) * Math.PI * 2, u, Math.sin(Math.PI * w), off);
    const uv = (u: number, w: number): [number, number] => [w, u];
    k.use(0xffffff, mode).grid(rows, per, f(0), { out: up, uv });
    k.use(0xffffff, mode === MODE.second ? MODE.second : MODE.lining).grid(Math.min(rows, 2), per, f(0.005), { out: up, flip: true, uv });
  }
  if (kind === 'golf' && lvl < 2) {
    k.use(0xffffff, MODE.canopy).grid(1, ribs, (u, w) => { const r = 0.01 + u * 0.24, th = w * Math.PI * 2; return [Math.cos(th) * r, top + 0.035 - 0.07 * u, Math.sin(th) * r]; }, { out: up });
  }
  k.use(0x2c2e31).rod([0, -0.06, 0], [0, top + 0.07, 0], lvl ? 0.01 : 0.007, lvl ? 3 : 5);
  if (lvl < 2) {
    k.use(kind === 'stick' ? 0x5a3a24 : 0x1c1d20).rod([0, -0.1, 0], [0, 0.06, 0], 0.016, lvl ? 4 : 7);
    if (kind === 'stick') {
      // A crook handle.
      const c = (a: number): V3 => [0.035 - 0.035 * Math.cos(a), -0.1 - 0.035 * Math.sin(a), 0];
      for (let i = 0; i < 4; i++) k.rod(c((i / 4) * 3.4), c(((i + 1) / 4) * 3.4), 0.012, 4);
    }
  }
  if (lvl === 0) {
    k.use(0x3a3c40);
    for (let i = 0; i < ribs; i++) {
      const th = (i / ribs) * Math.PI * 2;
      k.rod([0, top - 0.26, 0], at(th, 0.55, 0, 0.012), 0.004, 3);
    }
  }
  return k.m;
}

/** A closed umbrella hanging from the left hand. */
function furled(long: boolean) {
  const k = new Kit(B_BAG), L = long ? 0.72 : 0.3, r = long ? 0.04 : 0.034;
  k.use(0x1e1f22).rod([0, 0.05, 0], [0, -0.08, 0], 0.015, 6);
  k.use(0x2c2e31).rod([0, -0.08, 0], [0, -L - 0.12, 0], 0.007, 4);
  const prof = (u: number) => r * (u < 0.15 ? 0.5 + (u / 0.15) * 0.5 : 1 - 0.8 * ((u - 0.15) / 0.85) ** 1.3);
  k.use(0xffffff, MODE.left).grid(5, 12, (u, w) => {
    const th = w * Math.PI * 2 + u * 1.2, rr = prof(u) * (1 + 0.12 * Math.cos(w * Math.PI * 12));
    return [Math.cos(th) * rr, -0.1 - u * (L - 0.04), Math.sin(th) * rr];
  }, { wrap: true });
  return k.m;
}

// ------------------------------------------------------------------ rainwear

/** Half width, front and back depth of the body the rainwear is cut for. */
export const CUT = { w: 0.18, front: 0.115, back: 0.13, head: 0.09, face: -0.12, nape: 0.11, crown: 1.735 };
export const PONCHO_HEM = 0.58;

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Smooth curve through [y, ...] rows, highest first. */
function along(rows: number[][], y: number) {
  let i = 0;
  while (i < rows.length - 2 && y < rows[i + 1]![0]!) i++;
  const a = rows[i]!, b = rows[i + 1]!, p = rows[Math.max(0, i - 1)]!, n = rows[Math.min(rows.length - 1, i + 2)]!;
  const t = Math.min(1, Math.max(0, (a[0]! - y) / (a[0]! - b[0]!))), t2 = t * t, t3 = t2 * t;
  return a.map((v, k) => 0.5 * (2 * v + (b[k]! - p[k]!) * t + (2 * p[k]! - 5 * v + 4 * b[k]! - n[k]!) * t2 + (3 * v - p[k]! - 3 * b[k]! + n[k]!) * t3));
}

function trunkSkin(p: V3): Skin {
  const y = p[1];
  if (y > 1.2) return [B.chest, B.chest, 0];
  if (y > 1.05) return [B.chest, B.spine, ss(1.2, 1.05, y)];
  if (y > 0.95) return [B.spine, HANG, ss(1.05, 0.95, y)];
  return [HANG, HANG, 0];
}

/** The loose skirt of a long plastic raincoat. Above it the body's own surface is the coat. */
function skirt(k: Kit, lvl: number) {
  const rows = [[1.4, 0.12, 0.07, 0.08], [1.3, 0.168, 0.125, 0.128], [1.18, 0.182, 0.14, 0.142], [1.04, 0.19, 0.148, 0.152], [0.9, 0.198, 0.154, 0.165], [0.75, 0.205, 0.162, 0.172], [PONCHO_HEM, 0.215, 0.175, 0.18]];
  const n = [8, 5, 3][lvl]!, seg = [32, 18, 10][lvl]!, y0 = rows[0]![0]!, y1 = PONCHO_HEM;
  const wave = (th: number, y: number) => Math.sin(th * 8 + 0.7 * Math.sin(th * 2) + y * 2) * 0.65 + Math.sin(th * 13 - y * 4 + 1) * 0.35;
  const f = (inset: number) => (u: number, w: number): V3 => {
    const y = mix(y0, y1, u), [, hw, fr, bk] = along(rows, y) as [number, number, number, number];
    const th = w * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    const q = (v: number) => Math.sign(v) * Math.abs(v) ** 0.85;
    const fold = 1 + (lvl < 2 ? 0.07 : 0.03) * ss(1.2, 0.6, y) * wave(th, y) - inset;
    return [q(c) * hw * fold, y + 0.02 * wave(th, 0) * u, q(s) * (s < 0 ? fr : bk) * fold + 0.01];
  };
  k.skin = trunkSkin;
  k.use(0xffffff, MODE.coat).grid(n, seg, f(0), { wrap: true, ao: (u, w) => 1 - 0.2 * u * (0.5 - 0.5 * wave(w * Math.PI * 2, mix(y0, y1, u))) });
  if (lvl < 2) k.use(0xffffff, MODE.inside, 0.6).grid(2, seg, (u, w) => f(0.03)(0.6 + 0.4 * u, w), { wrap: true, flip: true });
}

/** A hood open at the face, falling onto the shoulders. */
function hood(k: Kit, lvl: number, loose: number) {
  const n = [10, 6, 4][lvl]!, seg = [16, 10, 6][lvl]!;
  // y, half width, front, back, half opening
  const rows = [[1.765, 0.008, 0.005, 0.02, 0], [1.757, 0.045, 0.055, 0.062, 0], [1.735, 0.08, 0.1, 0.104, 0], [1.71, 0.098, 0.135, 0.126, 0.6], [1.65, 0.108, 0.15, 0.136, 0.95], [1.59, 0.108, 0.14, 0.136, 1.0], [1.53, 0.104, 0.12, 0.134, 0.85], [1.485, 0.11, 0.108, 0.134, 0.45], [1.44, 0.135, 0.11, 0.14, 0]];
  const f = (inset: number) => (u: number, w: number): V3 => {
    const y = mix(1.765, 1.44, u), [, hw, fr, bk, op] = along(rows, y) as [number, number, number, number, number];
    const open = Math.max(0, op), th = open + w * (Math.PI * 2 - 2 * open), sx = Math.sin(th), sz = -Math.cos(th);
    const g = (1 - inset) * (1 + 0.025 * Math.sin(th * 5 + u * 7));
    const ripple = loose * ss(0, 0.2, u);
    return [sx * (hw + ripple) * g, y + ripple * 0.5 * (1 - u), sz * ((sz < 0 ? fr : bk) + ripple) * g];
  };
  k.skin = (p) => (p[1] > 1.58 ? [B.head, B.head, 0] : [B.head, B.chest, ss(1.58, 1.45, p[1]) * 0.95]);
  const out = (p: V3): V3 => [p[0], (p[1] - 1.6) * 0.8, p[2]];
  k.use(0xffffff, MODE.coat).grid(n, seg, f(0), { out });
  if (lvl < 2) k.use(0xffffff, MODE.inside, 0.55).grid(n - 3, seg, (u, w) => f(0.07)(0.15 + 0.75 * u, w), { out, flip: true });
}

export type Wear = 'poncho' | 'jacket';

/** Rainwear is the body's own surface, shaded as waterproof cloth under a hood. A poncho adds a loose skirt. */
function wear(kind: Wear, lvl: number) {
  const k = new Kit(B.chest);
  if (kind === 'poncho') skirt(k, lvl);
  hood(k, lvl, kind === 'poncho' ? 0.006 : 0);
  return k.m;
}

export type GearName = `${Canopy}${0 | 1 | 2}` | `${Wear}${0 | 1 | 2}` | 'furled' | 'furledLong';
export function gear(): [GearName, GearMesh][] {
  const out: [GearName, GearMesh][] = [];
  for (const l of [0, 1, 2] as const) {
    for (const c of Object.keys(CANOPY) as Canopy[]) out.push([`${c}${l}`, canopy(c, l)]);
    for (const w of ['poncho', 'jacket'] as Wear[]) out.push([`${w}${l}`, wear(w, l)]);
  }
  out.push(['furled', furled(false)], ['furledLong', furled(true)]);
  return out;
}

/** How rainwear is stretched to fit one body: across, in front, behind, and the head's width, depth scale, shift and lift. */
export interface Fit { w: number; front: number; back: number; shoulder: number; hw: number; hd: number; hz: number; hy: number; ok: boolean }

export function fitOf(p: Person, g: Geometry): Fit {
  const [v0, n] = p.v, P = g.pos, K = g.skin;
  let w = 0, fr = 0, bk = 0, hw = 0, h0 = 9, h1 = -9, top = 0;
  for (let i = v0; i < v0 + n; i++) {
    const x = Math.abs(P[i * 3]!), y = P[i * 3 + 1]!, z = P[i * 3 + 2]!, b = K[i * 3]!;
    if (b === B.head) {
      top = Math.max(top, y);
      if (y > 1.58 && y < 1.68) { hw = Math.max(hw, x); h0 = Math.min(h0, z); h1 = Math.max(h1, z); }
    } else if ((b <= B.chest || (b >= B.thighL && b <= B.toeR) || b === 30) && y > 0.8 && y < 1.3) {
      w = Math.max(w, x); fr = Math.max(fr, -z); bk = Math.max(bk, z);
    }
  }
  const c = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const mid = (CUT.face + CUT.nape) / 2;
  return {
    w: c(w / CUT.w, 0.92, 1.15), front: c(fr / CUT.front, 0.92, 1.2), back: c(bk / CUT.back, 0.92, 1.25), shoulder: p.shoulder,
    hw: c(hw / CUT.head, 0.92, 1.1), hd: c((h1 - h0) / (CUT.nape - CUT.face), 0.92, 1.1), hz: c((h0 + h1) / 2 - mid, -0.04, 0.04), hy: c(top - CUT.crown, -0.04, 0.04),
    ok: !p.extras.includes('pack') && !p.extras.includes('scarf') && p.kind !== 'staff' && w < 0.24 && hw < 0.125,
  };
}

/** The triangles of a body that show outside rainwear. */
export function uncovered(g: Geometry, index: Uint32Array, kind: Wear, fit: Fit): Uint32Array {
  const P = g.pos, K = g.skin, face = CUT.face * 0.4 + fit.hz;
  const hid = (i: number) => {
    const x = Math.abs(P[i * 3]!), y = P[i * 3 + 1]!, z = P[i * 3 + 2]!, b = K[i * 3]!;
    if (b === B.head || (b === B.neck && y > 1.5)) return !(z < face && x < 0.09 && y < 1.71 + fit.hy);
    if (kind === 'jacket' || (b >= B.armL && b <= B.handR)) return false;
    return y > PONCHO_HEM + 0.1 && y < 1.22 && x < 0.17;
  };
  const out: number[] = [];
  for (let i = 0; i < index.length; i += 3) if (!(hid(index[i]!) && hid(index[i + 1]!) && hid(index[i + 2]!))) out.push(index[i]!, index[i + 1]!, index[i + 2]!);
  return Uint32Array.from(out);
}
