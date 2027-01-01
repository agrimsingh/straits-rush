// Low kerbs, open railings and small corner signs, built in the street-race kit's module format so they share its draws.
import type { Lod, Module } from '../street-b/kit';

type V = [number, number, number];
type P2 = [number, number];

const METAL = 1, RUBBER = 2, PRINT = 3, CONCRETE = 4, PAINT = 8;
const LOOK: Record<number, [number, number]> = { [METAL]: [0.42, 0.7], [RUBBER]: [0.86, 0], [PRINT]: [0.58, 0], [CONCRETE]: [0.9, 0], [PAINT]: [0.62, 0] };
const A = 1, SIGN = 4;

const BLACK = 0x353638, WHITE = 0xc4c2ba, CONC = 0xa29f97, GALV = 0xa6aaad, DARK = 0x3a3d41;

interface Look { kind: number; col?: number; slot?: number; rough?: number; metal?: number; ao?: number }

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

class Model {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; col: number[] = []; mat: number[] = []; idx: number[] = [];
  look: Look = { kind: CONCRETE };
  constructor(readonly hi: boolean) {}
  n(hi: number, lo: number) { return this.hi ? hi : lo; }
  use(kind: number, col = 0xffffff, o: Partial<Look> = {}) { this.look = { kind, col, ...o }; return this; }

  vert(p: V, n: V, uv?: P2) {
    const L = this.look, c = L.col ?? 0xffffff, [r, m] = LOOK[L.kind]!;
    // Soft occlusion toward the ground and on faces that look down.
    const ground = 0.62 + 0.38 * Math.min(1, Math.max(0, p[1]) / 0.7);
    const ao = Math.max(0, Math.min(1, (L.kind === METAL ? 0.7 + 0.3 * ground : ground) * (n[1] < -0.5 ? 0.75 : 1) * (L.ao ?? 1)));
    this.pos.push(...p);
    this.nrm.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127), 0);
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (uv) this.uv.push(...uv); else if (ax >= ay && ax >= az) this.uv.push(p[2], p[1]); else if (ay >= az) this.uv.push(p[0], p[2]); else this.uv.push(p[0], p[1]);
    this.col.push((c >> 16) & 255, (c >> 8) & 255, c & 255, Math.round(ao * 255));
    this.mat.push(L.kind, Math.round((L.rough ?? r) * 255), Math.round((L.metal ?? m) * 255), L.slot ?? 0);
    return this.pos.length / 3 - 1;
  }

  /** Flat quad facing `out`. */
  quad(a: V, b: V, c: V, d: V, out?: V, uv?: P2[]) {
    let n = norm(cross(sub(b, a), sub(d, a)));
    let q = [a, b, c, d], t = uv;
    if (out && dot(n, out) < 0) { n = [-n[0], -n[1], -n[2]]; q = [d, c, b, a]; t = uv && [uv[3]!, uv[2]!, uv[1]!, uv[0]!]; }
    const i = q.map((p, k) => this.vert(p, n, t?.[k]));
    this.idx.push(i[0]!, i[1]!, i[2]!, i[0]!, i[2]!, i[3]!);
  }
  tri(a: V, b: V, c: V, out: V) {
    let n = norm(cross(sub(b, a), sub(c, a)));
    if (dot(n, out) < 0) { n = [-n[0], -n[1], -n[2]]; [b, c] = [c, b]; }
    this.idx.push(this.vert(a, n), this.vert(b, n), this.vert(c, n));
  }

  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, bottom = false) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1]);
    this.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0]);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    this.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], [0, 1, 0]);
    if (bottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]);
  }
  cbox(x: number, y: number, z: number, w: number, h: number, d: number, bottom = false) { this.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, bottom); }

  /** Sweep an open profile of [z, y], from the front foot over the top to the back foot, along x. */
  extrude(prof: P2[], x0: number, x1: number, caps = true) {
    const cz = prof.reduce((s, p) => s + p[0], 0) / prof.length, cy = prof.reduce((s, p) => s + p[1], 0) / prof.length;
    for (let i = 0; i + 1 < prof.length; i++) {
      const [z0, y0] = prof[i]!, [z1, y1] = prof[i + 1]!;
      // Outward lies to the right of travel in (z, y).
      this.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1], [0, -(z1 - z0), y1 - y0]);
    }
    if (caps) for (const [x, s] of [[x0, -1], [x1, 1]] as const) for (let i = 0; i + 1 < prof.length; i++) {
      const [z0, y0] = prof[i]!, [z1, y1] = prof[i + 1]!;
      this.tri([x, cy, cz], [x, y0, z0], [x, y1, z1], [s, 0, 0]);
    }
  }

  /** Smooth tube through points. */
  tube(pts: V[], r: number, seg = 6, cap = false) {
    let t = norm(sub(pts[1]!, pts[0]!));
    let nrm = norm(cross(t, Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const base = this.pos.length / 3;
    pts.forEach((p, i) => {
      t = norm(sub(pts[Math.min(i + 1, pts.length - 1)]!, pts[Math.max(i - 1, 0)]!));
      nrm = norm(add(nrm, t, -dot(nrm, t)));
      const bn = cross(t, nrm);
      for (let s = 0; s < seg; s++) {
        const a = (Math.PI * 2 * (s + 0.5)) / seg, d = add(add([0, 0, 0], nrm, Math.cos(a)), bn, Math.sin(a));
        this.vert(add(p, d, r), d, [p[0] + p[2], p[1] + s * 0.02]);
      }
      if (i) for (let s = 0; s < seg; s++) {
        const a0 = base + (i - 1) * seg + s, a1 = base + (i - 1) * seg + ((s + 1) % seg), b0 = a0 + seg, b1 = a1 + seg;
        this.idx.push(a0, a1, b1, a0, b1, b0);
      }
    });
    if (cap) {
      const e = base + (pts.length - 1) * seg, c = this.vert(pts[pts.length - 1]!, t);
      for (let s = 0; s < seg; s++) this.idx.push(e + s, e + ((s + 1) % seg), c);
    }
  }
  rod(a: V, b: V, r: number, seg = 6) { this.tube([a, b], r, seg); }

  /** Thin member as two crossed double-sided strips. */
  bar(a: V, b: V, w: number) {
    const t = norm(sub(b, a)), u = norm(cross(t, Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(t, u);
    for (const [o, n] of [[u, v], [v, u]] as const) {
      const p = [add(a, o, -w / 2), add(a, o, w / 2), add(b, o, w / 2), add(b, o, -w / 2)] as const;
      this.quad(...p, n); this.quad(...p, [-n[0], -n[1], -n[2]]);
    }
  }

  panel(x0: number, y0: number, x1: number, y1: number, z: number) {
    this.use(PRINT, 0xffffff, { slot: SIGN, ao: 1.2, rough: 0.85 });
    this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }

  lod(): Lod {
    return { v: this.pos.length / 3, pos: new Float32Array(this.pos), nrm: new Int8Array(this.nrm), uv: new Float32Array(this.uv), col: new Uint8Array(this.col), mat: new Uint8Array(this.mat), idx: new Uint16Array(this.idx) };
  }
}

function module(len: number, depth: number, f: (m: Model) => void): Module {
  const a = new Model(true), b = new Model(false);
  f(a); f(b);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.pos.length; i++) { const k = i % 3; min[k] = Math.min(min[k]!, a.pos[i]!); max[k] = Math.max(max[k]!, a.pos[i]!); }
  return { len, depth, min, max, lods: [a.lod(), b.lod()] };
}

const L = 2.4, KH = 0.2, KD = 0.15, W = 3;

/** Precast kerb painted in alternating dark and light lengths, as along the real streets. */
function kerb(m: Model) {
  const h = KH, d = KD, len = L;
  const prof: P2[] = m.hi ? [[d, -0.2], [d, h - 0.07], [d - 0.03, h - 0.015], [d - 0.06, h], [-d + 0.03, h], [-d, h - 0.03], [-d, -0.2]] : [[d, -0.2], [d - 0.03, h], [-d, h], [-d, -0.2]];
  const w = len / 2;
  for (let i = 0; i < 2; i++) {
    if (i) m.use(PRINT, WHITE, { rough: 0.8 }); else m.use(PRINT, BLACK, { rough: 0.85 });
    const x0 = -len / 2 + i * w;
    m.extrude(prof, x0 - 0.01, x0 + w + 0.01);
  }
}

/** Painted steel in slot A. */
const steel = (m: Model) => m.use(PRINT, 0xffffff, { slot: A, rough: 0.5, metal: 0.15 });

/** Pedestrian guardrail panel: a bent tube frame with spaced uprights, standing on the kerb. */
function rail(m: Model) {
  kerb(m);
  const h = L / 2 - 0.07, top = 0.98, lo = KH + 0.13, r = 0.12, z = -0.03;
  steel(m);
  if (m.hi) {
    const pts: V[] = [[-h, KH - 0.02, z]];
    for (let i = 0; i <= 3; i++) { const a = Math.PI - (i / 3) * Math.PI / 2; pts.push([-h + r + r * Math.cos(a), top - r + r * Math.sin(a), z]); }
    for (let i = 0; i <= 3; i++) { const a = Math.PI / 2 - (i / 3) * Math.PI / 2; pts.push([h - r + r * Math.cos(a), top - r + r * Math.sin(a), z]); }
    pts.push([h, KH - 0.02, z]);
    m.tube(pts, 0.04, 6);
    m.rod([-h, lo, z], [h, lo, z], 0.022, 5);
    for (const x of [-h, h]) m.cbox(x, KH - 0.01, z, 0.13, 0.03, 0.13);
  } else {
    m.rod([-h, top, z], [h, top, z], 0.065, 3);
    m.rod([-h, lo, z], [h, lo, z], 0.04, 3);
    for (const x of [-h, h]) m.rod([x, KH, z], [x, top, z], 0.06, 3);
  }
  const n = m.n(10, 7);
  steel(m);
  for (let i = 1; i < n; i++) {
    const x = -h + (2 * h * i) / n;
    if (m.hi) m.rod([x, lo, z], [x, top, z], 0.018, 3); else m.bar([x, lo, z], [x, top, z], 0.06);
  }
}

/** Three slim steel tubes on posts over a plain precast plinth, open enough to read the hedges behind. */
function guard(m: Model) {
  const h = L / 2, P = 0.22, top = 0.92, d = 0.2;
  m.use(CONCRETE, 0x9c9a94);
  m.extrude(m.hi ? [[d, -0.25], [d, P - 0.04], [d - 0.04, P], [-d + 0.04, P], [-d, P - 0.04], [-d, -0.25]] : [[d, -0.15], [d, P], [-d, P], [-d, -0.15]], -h - 0.005, h + 0.005);
  if (m.hi) { m.use(CONCRETE, 0x5e5c58); m.box(h - 0.012, -0.2, d - 0.01, h + 0.012, P - 0.02, d + 0.006); }
  m.use(METAL, 0xffffff, { slot: A, rough: 0.42, metal: 0.35 });
  const S = m.n(6, 3), x = -h + 0.05;
  m.rod([x, P, 0], [x, top, 0], m.n(0.04, 0.05), S);
  if (m.hi) m.cbox(x, P - 0.005, 0, 0.16, 0.03, 0.16);
  m.rod([-h - 0.02, top, 0], [h + 0.02, top, 0], m.n(0.045, 0.05), S);
  for (const y of [P + (top - P) * 0.36, P + (top - P) * 0.68]) m.rod([-h - 0.02, y, 0.05], [h + 0.02, y, 0.05], m.n(0.022, 0.032), m.n(4, 3));
}

/** Full-height precast corner wall faced with belting in slot A or with a framed board. */
function faced(m: Model, board: boolean) {
  const h = W / 2 - 0.02, H = 0.98, d = 0.3;
  m.use(CONCRETE, 0x8e8c86);
  m.extrude([[d, -0.25], [d, 0.12], [0.2, 0.3], [0.15, H], [-0.1, H], [-d, -0.25]], -h, h);
  if (board) {
    m.use(PRINT, DARK); m.box(-h, 0.12, 0.2, h, H + 0.02, 0.3);
    m.panel(-h + 0.02, 0.15, h - 0.02, H - 0.01, 0.308);
    m.use(METAL, 0x8a8e94); m.box(-h, H - 0.01, 0.19, h, H + 0.04, 0.33);
    return;
  }
  m.use(RUBBER, 0xffffff, { slot: A });
  m.extrude([[d + 0.02, 0.06], [d + 0.02, 0.16], [0.23, 0.34], [0.18, H - 0.04], [0.15, H + 0.01], [-0.1, H + 0.01]], -h, h);
  if (m.hi) {
    m.use(RUBBER, 0x8a8a8a, { slot: A });
    for (let x = -h + 0.3; x < h; x += 0.4) m.extrude([[d + 0.035, 0.08], [d + 0.035, 0.16], [0.245, 0.34], [0.195, H - 0.06]], x - 0.05, x + 0.05, false);
  }
}

/** Low precast concrete barrier for the outside of a corner, its upper band painted in slot A. */
function wall(m: Model) {
  const h = L / 2 - 0.015, H = 0.66, band = 0.46, d = 0.27, t = 0.1;
  const zAt = (y: number) => 0.17 + (t - 0.17) * ((y - 0.28) / (H - 0.28));
  m.use(CONCRETE, CONC);
  m.extrude([[d, -0.2], [d, 0.1], [0.17, 0.28], [zAt(band), band], [-zAt(band), band], [-0.17, 0.28], [-d, 0.1], [-d, -0.2]], -h, h);
  m.use(PAINT, 0xffffff, { slot: A, rough: 0.68 });
  m.extrude([[zAt(band) + 0.004, band], [t, H - 0.03], [t - 0.03, H], [-t + 0.03, H], [-t, H - 0.03], [-zAt(band) - 0.004, band]], -h - 0.004, h + 0.004);
  if (m.hi) {
    m.use(RUBBER, 0x2a2a2a, { ao: 0.6 });
    for (const x of [-0.6, 0.6]) m.box(x - 0.14, 0, d - 0.01, x + 0.14, 0.07, d + 0.004);
    m.use(METAL, DARK); m.cbox(h + 0.015, H - 0.2, 0, 0.08, 0.1, 0.08);
  }
}

/** Chevron sign on two posts, smaller than the kit's own. */
function chevron(m: Model, y0: number, w = 1.25, rim = 0.025) {
  const y1 = y0 + w * 0.8, b = m.hi ? rim : rim * 1.6;
  m.use(RUBBER, 0x1e1f21, { rough: 0.7 });
  m.box(-w - b, y0 - b, -0.03, w + b, y1 + b, 0.01, true);
  m.panel(-w, y0, w, y1, 0.016);
  for (const x of [-w * 0.62, w * 0.62]) {
    m.use(METAL, GALV);
    m.rod([x, 0, -0.07], [x, y1 - 0.05, -0.07], m.n(0.034, 0.045), m.n(8, 4));
    if (m.hi) { m.use(METAL, DARK); for (const y of [y0 + 0.15, y1 - 0.15]) m.cbox(x, y - 0.025, -0.06, 0.12, 0.05, 0.08); }
    m.use(CONCRETE, CONC);
    m.cbox(x, -0.1, -0.07, 0.3, 0.24, 0.34);
  }
}

export function fixModules(): Record<string, Module> {
  return {
    sfrail: module(L, KD * 2, rail),
    sfguard: module(L, 0.4, guard),
    sfwall: module(L, 0.54, wall),
    sffaced: module(W, 0.62, (m) => faced(m, false)),
    sfwallad: module(W, 0.62, (m) => faced(m, true)),
    sfchev: module(0, 0.4, (m) => chevron(m, 1.15)),
    sfchevhi: module(0, 0.4, (m) => chevron(m, 1.5, 1.45, 0.08)),
  };
}
