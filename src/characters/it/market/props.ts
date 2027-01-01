/** Shopping bags, goods being looked over and the tools of a satay grill. Node-safe. */
import { add, B_BAG, B_PHONE, cross, mul, norm, sub, type V3 } from '../../../world/crowds/people/rig';
import type { PropMesh } from '../pedfit/props';

class Kit {
  m: PropMesh = { pos: [], nrm: [], ao: [], bone: [], col: [], mode: [], index: [] };
  col = 0xffffff; mode = 1; ao = 1;
  constructor(public bone: number, public o: V3 = [0, 0, 0]) {}
  use(col: number, mode = 1, ao = 1) { this.col = col; this.mode = mode; this.ao = ao; return this; }
  v(p: V3, n: V3, ao = this.ao) {
    const m = this.m, q = norm(n);
    m.pos.push(p[0] + this.o[0], p[1] + this.o[1], p[2] + this.o[2]); m.nrm.push(q[0], q[1], q[2]);
    m.ao.push(ao); m.bone.push(this.bone); m.col.push(this.col); m.mode.push(this.mode);
    return m.ao.length - 1;
  }
  tri(a: number, b: number, c: number) {
    const P = this.m.pos, N = this.m.nrm, g = (i: number): V3 => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!];
    const f = cross(sub(g(b), g(a)), sub(g(c), g(a)));
    if (f[0] * N[a * 3]! + f[1] * N[a * 3 + 1]! + f[2] * N[a * 3 + 2]! >= 0) this.m.index.push(a, b, c); else this.m.index.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  grid(rows: number, cols: number, f: (u: number, w: number) => [V3, V3, number?]) {
    const o = this.m.ao.length;
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { const [p, n, a] = f(i / rows, j / cols); this.v(p, n, a ?? this.ao); }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = o + i * (cols + 1) + j, b = a + cols + 1; this.quad(a, a + 1, b + 1, b); }
  }
  /** Surface of revolution about Y through (radius, y) rows. `sq` below 1 squares it off. */
  lathe(c: V3, rows: [number, number][], seg = 12, sx = 1, sz = 1, sq = 1, wob = 0) {
    const n = rows.length - 1, q = (v: number) => Math.sign(v) * Math.abs(v) ** sq;
    this.grid(n, seg, (u, w) => {
      const i = Math.round(u * n), [r, y] = rows[i]!, a = rows[Math.max(0, i - 1)]!, b = rows[Math.min(n, i + 1)]!;
      const th = w * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th), k = 1 + wob * Math.sin(th * 5 + y * 40) * Math.sin(th * 3 - y * 23);
      const dr = b[1] - a[1], dy = a[0] - b[0];
      return [[c[0] + q(cs) * r * sx * k, c[1] + y, c[2] + q(sn) * r * sz * k], [cs * dr, dy, sn * dr], this.ao * (0.78 + 0.22 * Math.min(1, u * 2))];
    });
  }
  rod(a: V3, b: V3, r: number, seg = 4) {
    const D = norm(sub(b, a)), U = norm(cross(D, Math.abs(D[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), W = cross(D, U);
    this.grid(1, seg, (u, w) => {
      const th = w * Math.PI * 2, n = add(mul(U, Math.cos(th)), mul(W, Math.sin(th)));
      return [add(u ? b : a, mul(n, r)), n];
    });
  }
  /** Box with its lower half a little darker. */
  box(c: V3, h: V3, taper = 1, turn = 0) {
    const cs = Math.cos(turn), sn = Math.sin(turn), R = (x: number, y: number, z: number): V3 => [x * cs + z * sn, y, -x * sn + z * cs];
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3, n: V3 = [0, 0, 0]; n[ax] = s;
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => {
        const p: V3 = [0, 0, 0]; p[ax] = s * h[ax]!; p[u] = i! * h[u]!; p[w] = k! * h[w]!;
        const low = p[1] < 0;
        if (low) { p[0] *= taper; p[2] *= taper; }
        return this.v(add(c, R(p[0], p[1], p[2])), R(n[0], n[1], n[2]), this.ao * (low ? 0.8 : 1));
      });
      this.quad(q[0]!, q[1]!, q[2]!, q[3]!);
    }
  }
  /** A loop of handle from one side of a bag's mouth to the other, meeting at the grip. */
  handle(sx: number, y: number, half: number, r = 0.005) {
    const p = (j: number): V3 => { const t = (j / 6) * Math.PI, s = Math.sin(t); return [sx * (1 - s) ** 1.2, y * (1 - s) + 0.005 * s, -half * Math.cos(t) * (1 - 0.25 * s)]; };
    for (let i = 0; i < 6; i++) this.rod(p(i), p(i + 1), r, 3);
  }
}

/** A paper shopping bag with gussets, a printed band and cord handles. */
function shopper(bone: number, tint: number, w = 0.17, h = 0.32, d = 0.07) {
  const k = new Kit(bone), top = -0.1, bot = top - h;
  k.use(0xffffff, tint).box([0, (top + bot) / 2, 0], [d, h / 2, w], 1.04);
  // Folded gussets and a darker mouth.
  k.use(0xffffff, tint, 0.62);
  for (const s of [-1, 1]) k.box([0, (top + bot) / 2 + 0.01, s * (w + 0.002)], [0.008, h / 2 - 0.02, 0.002]);
  k.use(0x2e2a26, 1, 0.5).box([0, top + 0.001, 0], [d - 0.008, 0.002, w - 0.008]);
  k.use(0xd8d2c4).box([0, top - h * 0.42, 0], [d + 0.003, h * 0.07, w * 0.55]);
  k.use(0x3a3430);
  for (const s of [-1, 1]) k.handle(s * d * 0.9, top, w * 0.4);
  return k.m;
}

/** A filled plastic carrier, creased and gathered into the fist. */
function carrier(bone: number, tint: number) {
  const k = new Kit(bone);
  k.use(0xffffff, tint);
  k.lathe([0, 0, 0], [[0.001, -0.37], [0.08, -0.368], [0.112, -0.35], [0.122, -0.3], [0.12, -0.24], [0.108, -0.18], [0.085, -0.13], [0.05, -0.085], [0.022, -0.045], [0.012, -0.01], [0.001, 0.01]], 16, 0.75, 1.3, 0.65, 0.1);
  k.use(0xffffff, tint, 0.8).lathe([0, 0, 0], [[0.012, 0.0], [0.022, 0.03], [0.001, 0.055]], 6);
  return k.m;
}

/** A cloth tote, sagging under its load. */
function cloth(bone: number, tint: number) {
  const k = new Kit(bone);
  k.use(0xffffff, tint).lathe([0, 0, 0], [[0.001, -0.44], [0.1, -0.44], [0.125, -0.41], [0.13, -0.33], [0.125, -0.24], [0.13, -0.16], [0.12, -0.155]], 16, 0.55, 1.35, 0.5, 0.04);
  k.use(0x3a3630, 1, 0.5).lathe([0, 0, 0], [[0.12, -0.16], [0.001, -0.19]], 12, 0.55, 1.35, 0.5);
  k.use(0xffffff, tint, 0.85);
  for (const s of [-1, 1]) k.handle(s * 0.06, -0.16, 0.08, 0.009);
  return k.m;
}

/** Two carriers in one hand, the smaller hanging ahead of the other. */
function pair(bone: number, tint: number) {
  const k = new Kit(bone);
  k.use(0xffffff, tint).lathe([0, 0, 0.05], [[0.001, -0.36], [0.08, -0.358], [0.11, -0.33], [0.115, -0.26], [0.105, -0.19], [0.07, -0.12], [0.02, -0.05], [0.001, 0.0]], 12, 0.75, 1.15, 0.65, 0.1);
  k.use(0x9a5a50).lathe([0.03, -0.02, -0.1], [[0.001, -0.29], [0.07, -0.288], [0.095, -0.26], [0.098, -0.2], [0.085, -0.14], [0.04, -0.07], [0.001, 0.0]], 12, 0.8, 1.1, 0.65, 0.1);
  return k.m;
}

/** Something picked up to look at: a small boxed souvenir, or a piece of folded cloth. */
function trinket(kind: number) {
  const k = new Kit(B_PHONE);
  if (kind === 0) {
    k.use(0xffffff, 3).box([0, 0.03, 0], [0.045, 0.06, 0.03]);
    k.use(0xc8a860).box([0, 0.04, 0], [0.047, 0.015, 0.032]);
  } else if (kind === 1) {
    k.use(0xffffff, 3).lathe([0, -0.05, 0], [[0.001, 0], [0.035, 0], [0.05, 0.05], [0.04, 0.1], [0.025, 0.12], [0.03, 0.135], [0.001, 0.13]], 10);
  } else {
    k.use(0xffffff, 3).box([0, 0.02, 0], [0.11, 0.025, 0.09]);
    k.use(0xd0c8b8).box([0, 0.02, 0], [0.112, 0.006, 0.092]);
  }
  return k.m;
}

/** Tools are held at the origin with their working end toward -Z and their flat side facing up. */

/** A woven satay fan. */
function fan() {
  const k = new Kit(B_PHONE);
  k.use(0x8a6a44).rod([0, 0, 0.06], [0, 0, -0.12], 0.009, 5);
  for (const s of [1, -1]) {
    k.use(0xb89a68);
    k.grid(3, 4, (u, w) => {
      const half = 0.04 + 0.08 * Math.sin(Math.min(1, u * 1.3) * 1.6);
      return [[(w - 0.5) * 2 * half, s * 0.003, -0.1 - u * 0.2], [0, s, 0], 0.85 + 0.15 * ((Math.round(u * 3) + Math.round(w * 4)) % 2)];
    });
  }
  k.use(0x7a4a2a).rod([-0.1, 0, -0.3], [0.1, 0, -0.3], 0.008);
  return k.m;
}

/** A handful of skewers being turned. */
function skewers() {
  const k = new Kit(B_PHONE);
  for (let i = 0; i < 5; i++) {
    const o = (i - 2) * 0.024;
    k.use(0xc8b088).rod([o * 0.4, 0, 0.03], [o, 0, -0.14], 0.004, 3);
    k.use(i % 2 ? 0x8a4a22 : 0x9a5a28).rod([o, 0, -0.13], [o * 1.2, 0, -0.25], 0.013, 5);
  }
  return k.m;
}

/** A plate of satay with rice cakes and sauce, carried in both hands. */
function plate() {
  const k = new Kit(B_BAG);
  k.use(0x8a3a2e).box([0, 0.0, 0], [0.17, 0.012, 0.12], 0.92);
  for (let i = 0; i < 8; i++) {
    const x = -0.12 + i * 0.024;
    k.use(i % 3 ? 0x8a4a22 : 0x7a3e1e).rod([x, 0.028, -0.08], [x + 0.01, 0.03, 0.03], 0.012, 5);
    k.use(0xc8b088).rod([x + 0.01, 0.03, 0.03], [x + 0.015, 0.03, 0.13], 0.004, 3);
  }
  k.use(0xd8d4c4).box([0.1, 0.035, -0.05], [0.03, 0.022, 0.03], 1, 0.4);
  k.use(0x5a7a3a).box([0.11, 0.03, 0.0], [0.025, 0.015, 0.02], 1, 1);
  k.use(0xd8d8d0).lathe([0.1, 0.012, 0.06], [[0.02, 0], [0.04, 0.035]], 8);
  k.use(0x7a4a24).lathe([0.1, 0.012, 0.06], [[0.036, 0.032], [0.001, 0.034]], 8);
  return k.m;
}

/** One skewer being eaten. */
function bite() {
  const k = new Kit(B_PHONE);
  k.use(0xc8b088).rod([0, 0, 0.04], [0, 0, -0.1], 0.005, 3);
  k.use(0x8a4a22).rod([0, 0, -0.1], [0, 0, -0.21], 0.016, 5);
  return k.m;
}

export type Bag = 'shopper' | 'carrier' | 'cloth' | 'pair' | 'small';
export const BAGS: Bag[] = ['shopper', 'carrier', 'cloth', 'pair', 'small'];

/** Every mesh, named `mk:<what>`. Bags come for the left hand and, with an R, for the right. */
export function marketProps(): [string, PropMesh][] {
  const out: [string, PropMesh][] = [];
  for (const [bone, tint, sfx] of [[B_BAG, 2, ''], [B_PHONE, 3, 'R']] as const) {
    out.push(['mk:shopper' + sfx, shopper(bone, tint)], ['mk:small' + sfx, shopper(bone, tint, 0.12, 0.24, 0.055)], ['mk:carrier' + sfx, carrier(bone, tint)],
      ['mk:cloth' + sfx, cloth(bone, tint)], ['mk:pair' + sfx, pair(bone, tint)]);
  }
  out.push(['mk:trinket0', trinket(0)], ['mk:trinket1', trinket(1)], ['mk:trinket2', trinket(2)], ['mk:fan', fan()], ['mk:skewers', skewers()], ['mk:bite', bite()],
    ['mk:plate', plate()]);
  return out;
}
