// Trackside structures with modelled depth: folded fabric, recessed openings, ribbed cladding and jointed stone.
// Built in the same frame as props.ts, front toward -X. Fine parts go to the near-detail layer.
import * as THREE from 'three';
import { v, type Soup, type Surf, type V } from './mesh';
import { C, Frame, sandbag } from './props';

type Col = THREE.ColorRepresentation;
type L3 = [number, number, number];
const S = Math.sin, PI = Math.PI;

/** Frame that can send small parts to a layer shown only near the camera. */
export class Deep extends Frame {
  constructor(g: Soup, public near: Soup, o: V, yaw: number, rich: boolean, R: () => number) {
    super(g, o, yaw, rich, R);
    near.foot = o.y;
  }
  /** Run `f` on the near-detail layer. */
  fine(f: () => void) { const g = this.g; this.g = this.near; f(); this.g = g; }
  /** Run `f` with reduced sky visibility. */
  dim(k: number, f: () => void) { this.g.sky = k; f(); this.g.sky = 1; }
  /** Plain box without chamfers. */
  slab(s: Surf, c: Col, x: number, y: number, z: number, w: number, h: number, d: number, turn = 0) {
    this.g.use(s).box(this.p(x, y, z), w, h, d, this.yaw + turn, c, 1, 0);
  }
  q(s: Surf, c: Col, a: L3, b: L3, d: L3, e: L3, hint: L3, o0 = 1, o1 = o0) {
    this.g.use(s).face(this.p(...a), this.p(...b), this.p(...d), this.p(...e), c, v(...hint).transformDirection(this.m), o0, o1);
  }
  /** Fabric at the given resolution on every tier. */
  cloth(c: Col, nu: number, nw: number, f: (u: number, w: number) => L3, shade?: (u: number, w: number) => number, back = 0.7) {
    this.g.use('cloth').sheet(nu, nw, (u, w) => this.p(...f(u, w)), c, true, shade, back);
  }
}

/** A wall plane: `at(u, y, out)` maps along-wall, height and outward offset to the frame. */
interface Wall { at(u: number, y: number, o: number): L3; n: L3; t: L3 }
const wallX = (x: number, sg: number): Wall => ({ at: (u, y, o) => [x + sg * o, y, u], n: [sg, 0, 0], t: [0, 0, 1] });
const wallZ = (z: number, sg: number): Wall => ({ at: (u, y, o) => [u, y, z + sg * o], n: [0, 0, sg], t: [1, 0, 0] });
const neg = (a: L3): L3 => [-a[0], -a[1], -a[2]];

/** Flat panel on a wall. */
function panel(f: Deep, W: Wall, s: Surf, c: Col, u0: number, u1: number, y0: number, y1: number, o: number, k0 = 1, k1 = k0) {
  if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
  f.q(s, c, W.at(u0, y0, o), W.at(u1, y0, o), W.at(u1, y1, o), W.at(u0, y1, o), W.n, k0, k1);
}

/** Block standing out from a wall, without its hidden back. */
function ledge(f: Deep, W: Wall, s: Surf, c: Col, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, k = 1) {
  panel(f, W, s, c, u0, u1, y0, y1, o1, k);
  f.q(s, c, W.at(u0, y1, o0), W.at(u1, y1, o0), W.at(u1, y1, o1), W.at(u0, y1, o1), [0, 1, 0], k * 0.7, k);
  f.q(s, c, W.at(u0, y0, o0), W.at(u1, y0, o0), W.at(u1, y0, o1), W.at(u0, y0, o1), [0, -1, 0], k * 0.45, k * 0.7);
  f.q(s, c, W.at(u0, y0, o0), W.at(u0, y1, o0), W.at(u0, y1, o1), W.at(u0, y0, o1), neg(W.t), k * 0.7, k);
  f.q(s, c, W.at(u1, y0, o0), W.at(u1, y1, o0), W.at(u1, y1, o1), W.at(u1, y0, o1), W.t, k * 0.7, k);
}

/** The four reveals of an opening cut `depth` into a wall. */
function reveal(f: Deep, W: Wall, s: Surf, c: Col, u0: number, u1: number, y0: number, y1: number, depth: number) {
  const d = -depth;
  f.q(s, c, W.at(u0, y1, d), W.at(u1, y1, d), W.at(u1, y1, 0), W.at(u0, y1, 0), [0, -1, 0], 0.3, 0.6);
  f.q(s, c, W.at(u0, y0, d), W.at(u1, y0, d), W.at(u1, y0, 0), W.at(u0, y0, 0), [0, 1, 0], 0.6, 1);
  f.q(s, c, W.at(u0, y0, d), W.at(u0, y1, d), W.at(u0, y1, 0), W.at(u0, y0, 0), W.t, 0.4, 0.85);
  f.q(s, c, W.at(u1, y0, d), W.at(u1, y1, d), W.at(u1, y1, 0), W.at(u1, y0, 0), neg(W.t), 0.4, 0.85);
}

/** Trapezoidal cladding ribs over a panel. */
function ribs(f: Deep, W: Wall, s: Surf, c: Col, u0: number, u1: number, y0: number, y1: number, pitch: number, depth: number) {
  if (y1 - y0 < 0.05) return;
  const n = Math.max(1, Math.round((u1 - u0) / pitch)), p = (u1 - u0) / n;
  for (let i = 0; i < n; i++) {
    const a = u0 + i * p + p * 0.25, b = a + p * 0.5, e = p * 0.12;
    f.q(s, c, W.at(a, y0, 0), W.at(a, y1, 0), W.at(a + e, y1, depth), W.at(a + e, y0, depth), neg(W.t), 0.6, 1);
    panel(f, W, s, c, a + e, b - e, y0, y1, depth, 0.85, 1);
    f.q(s, c, W.at(b, y0, 0), W.at(b, y1, 0), W.at(b - e, y1, depth), W.at(b - e, y0, depth), W.t, 0.6, 1);
  }
}

/** Flight case with aluminium edging, corner caps and a recessed handle. */
export function flightCase(f: Deep, x: number, y: number, z: number, s = 0.6) {
  const c = f.tone(0x3d4044, 0.12), w = s / 2, h = s * 0.8, d = s * 0.65;
  f.box('rubber', c, x, y + h / 2, z, s, h, d * 2);
  const W = wallX(x - w, -1);
  ledge(f, W, 'alu', C.galv, z - d, z + d, y + h * 0.72, y + h * 0.72 + 0.035, 0, 0.012);
  f.fine(() => {
    for (const e of [z - d, z + d - 0.035]) ledge(f, W, 'alu', C.galv, e, e + 0.035, y, y + h, 0, 0.012);
    ledge(f, W, 'alu', C.galv, z - d, z + d, y, y + 0.035, 0, 0.012);
    ledge(f, W, 'alu', C.galv, z - 0.09, z + 0.09, y + h * 0.4, y + h * 0.4 + 0.1, 0, 0.01);
    panel(f, W, 'rubber', 0x151515, z - 0.07, z + 0.07, y + h * 0.4 + 0.02, y + h * 0.4 + 0.08, 0.012, 0.5);
    for (const e of [-0.6, 0.6]) ledge(f, W, 'alu', C.galv, z + e * d - 0.04, z + e * d + 0.04, y + h * 0.66, y + h * 0.86, 0, 0.025);
    const E = wallZ(z - d, -1);
    for (const e of [x - w, x + w - 0.035]) ledge(f, E, 'alu', C.galv, e, e + 0.035, y, y + h, 0, 0.012);
  });
}

/** Pagoda marquee with tension folds, a layered valance, pleated walls and a furnished, shaded interior. */
export function deepMarquee(f: Deep, tint: number, walls = 2) {
  const W = 2.5, E = 2.5, H = 5.2, ph = f.R() * 6, rich = f.rich;
  const cs = [[-W, -W], [W, -W], [W, W], [-W, W]];
  const roof = f.tone(0xc6c1b4, 0.05), trim = f.tone(tint, 0.06);
  // Raised timber floor with a dark skirt.
  f.slab('deck', 0x6e5a48, 0, 0.04, 0, 4.8, 0.12, 4.8);
  for (let i = 0; i < 4; i++) {
    const [ax, az] = cs[i], [bx, bz] = cs[(i + 1) % 4];
    const nx = (ax + bx) / 2 / W, nz = (az + bz) / 2 / W;
    f.slab('alu', C.galv, ax, E / 2, az, 0.08, E, 0.08);
    f.slab('concrete', C.concrete, ax, 0.15, az, 0.42, 0.3, 0.42);
    f.slab('iron', C.iron, ax, 0.32, az, 0.3, 0.04, 0.3);
    f.dim(0.7, () => f.slab('alu', C.galv, (ax + bx) / 2 - nx * 0.05, E - 0.08, (az + bz) / 2 - nz * 0.05, nx ? 0.05 : 5, 0.08, nz ? 0.05 : 5));
    if (rich) f.fine(() => {
      sandbag(f, ax * 1.08, 0.32, az, i);
      f.rod('alu', C.galv, [ax, E - 0.6, az], [ax + (bx - ax) * 0.12, E - 0.1, az + (bz - az) * 0.12], 0.02, 0.02, 4);
      f.rod('alu', C.galv, [bx, E - 0.6, bz], [bx + (ax - bx) * 0.12, E - 0.1, bz + (az - bz) * 0.12], 0.02, 0.02, 4);
    });
    const at = (u: number, w: number, lift = 0): L3 => {
      const t = w * 0.98, ex = ax + (bx - ax) * u, ez = az + (bz - az) * u;
      // Tension folds fan out from the peak.
      const fold = 0.05 * S(u * PI * 6 + ph * 0.3) * S(t * PI);
      const sag = S(u * PI) * (0.14 + 0.38 * S(t * PI)) + fold;
      return [ex * (1 - t), E + (H - E) * t ** 1.5 - sag + lift, ez * (1 - t)];
    };
    f.cloth(roof, rich ? 12 : 6, rich ? 8 : 4, at, (u, w) => 0.8 + 0.2 * w - 0.12 * S(u * PI) + 0.05 * S(u * PI * 6 + ph * 0.3), 0.5);
    f.g.use('cloth').tube([0, 0.25, 0.5, 0.75, 1].map((w) => f.p(...at(0, w, 0.015))), 0.035, 0.025, C.canvas2, rich ? 4 : 3);
    // Valance in two layers: a rippled outer flap over a tinted hem.
    const rip = (u: number) => 0.5 + 0.5 * S(u * PI * 8 + ph);
    f.cloth(C.canvas2, rich ? 16 : 8, 1, (u, w) => {
      const o = 0.04 + 0.04 * w * rip(u);
      return [ax + (bx - ax) * u + nx * o, E - 0.14 * S(u * PI) - w * (0.28 + 0.03 * rip(u)), az + (bz - az) * u + nz * o];
    }, (u, w) => 0.95 - 0.15 * w * (1 - rip(u)));
    f.cloth(trim, rich ? 8 : 4, 1, (u, w) => [ax + (bx - ax) * u, E - 0.14 * S(u * PI) - 0.24 - w * 0.18, az + (bz - az) * u], (_, w) => 0.6 + 0.4 * w);
    if ((i === 1 && walls > 0) || (i === 0 && walls > 1)) {
      const folds = rich ? 9 : 4, fold = (u: number) => S(u * PI * 2 * folds + ph);
      f.g.sky = 0.75;
      f.cloth(C.canvas2, folds * (rich ? 4 : 2), rich ? 4 : 1, (u, w) => {
        const k = 0.09 * fold(u) * (0.5 + 0.6 * w) + 0.08 * S(u * PI) * S(w * PI);
        return [ax + (bx - ax) * u + nx * k, E - 0.1 - w * (E - 0.15), az + (bz - az) * u + nz * k];
      }, (u, w) => 0.62 + 0.3 * w - 0.14 * fold(u));
      f.g.sky = 1;
    }
  }
  // Tied-back curtain at the front corner.
  if (walls > 0) f.cloth(C.canvas2, rich ? 8 : 4, rich ? 4 : 3, (u, w) => {
    const pinch = 1 - 0.75 * Math.exp(-(((w - 0.6) / 0.2) ** 2));
    return [-W + 0.05 + 0.05 * S(u * 12), E - 0.2 - w * (E - 0.3), W - u * 0.9 * pinch];
  }, (u) => 0.8 + 0.15 * S(u * 12));
  f.lathe('alu', C.galv, 0, H - 0.08, 0, [[0.12, 0], [0.05, 0.22], [0, 0.28]], 6);

  // Counter with a pleated skirt and an overhanging top.
  const x = -1.3, z = 0.2;
  f.slab('wood', 0x7a624c, x, 0.92, z, 0.8, 0.06, 2.3);
  f.cloth(trim, rich ? 16 : 8, 1, (u, w) => [x - 0.34 - 0.035 * S(u * PI * 8) * (0.5 + w), 0.89 - w * 0.78, z - 1.1 + u * 2.2], (u, w) => 0.7 + 0.15 * w + 0.12 * -S(u * PI * 8));
  for (const e of [-1, 1]) f.cloth(trim, 4, 1, (u, w) => [x - 0.34 + u * 0.68, 0.89 - w * 0.78, z + e * (1.1 + 0.03 * S(u * 9))], () => 0.75);
  f.dim(0.7, () => {
    // Shelving against the back wall.
    for (const e of [-1, 1]) f.slab('iron', C.iron, 1.9, 1, e * 1.1, 0.05, 1.9, 0.05);
    for (let k = 0; k < 3; k++) {
      f.slab('wood', 0x7a624c, 1.9, 0.5 + k * 0.6, 0, 0.45, 0.04, 2.3);
      if (rich || k === 1) for (let j = 0; j < 3; j++) {
        const h = 0.2 + f.R() * 0.2;
        f.slab('paint', f.tone([0x8a7a62, 0x5d6b74, 0x9a9488, tint][(j + k) % 4], 0.1), 1.9, 0.52 + k * 0.6 + h / 2, -0.7 + j * 0.7, 0.32, h, 0.4 + f.R() * 0.15);
      }
    }
  });
  f.fine(() => {
    f.slab('rubber', 0x333333, x, 1.02, z - 0.6, 0.3, 0.14, 0.4, 0.2);
    f.slab('paint', 0xb0a58e, x + 0.05, 1.0, z + 0.1, 0.25, 0.1, 0.35, -0.1);
    f.lathe('paint', 0x8a9aa0, x, 0.95, z + 0.7, [[0.05, 0], [0.05, 0.24], [0.02, 0.3], [0, 0.31]], 6);
    if (rich) f.cable([[1.8, 0.12, -1], [1.2, 0.11, 0.5], [2.4, 0.1, 2], [2.8, 0.02, 3.5]]);
  });
  if (rich) f.dim(0.7, () => flightCase(f, 0.6, 0.1, -1.7, 0.6));
}

/** Site cabin: ribbed cladding, deep-set windows with hoods and sills, a porch over the door and a parapet. */
export function deepCabin(f: Deep, tint: number) {
  const X = 1.25, Z = 3, y0 = 0.35, y1 = 2.95, D = 0.24, rich = f.rich;
  const wall = f.tone(0xbdbbb3, 0.05), trim = f.tone(tint, 0.05), pitch = rich ? 0.3 : 0.45;
  for (const z of [-2.4, 0, 2.4]) for (const x of [-0.9, 0.9]) f.slab('concrete', C.concrete, x, 0.12, z, 0.4, 0.24, 0.5);
  f.dim(0.6, () => f.slab('iron', C.iron, 0, y0 - 0.06, 0, 2.3, 0.14, 5.8));
  // Core, set back behind the openings.
  f.slab('metal', wall, D / 2, (y0 + y1) / 2, 0, 2 * X - D, y1 - y0, 2 * Z);

  const F = wallX(-X, -1);
  const holes: [number, number, number, number, boolean][] = [[-2.5, -1.2, 1.35, 2.35, false], [-0.7, 0.6, 1.35, 2.35, false], [1.3, 2.3, y0, 2.45, true]];
  const skin = (a: number, b: number, lo: number, hi: number) => {
    if (b - a < 0.01 || hi - lo < 0.01) return;
    const k = (y: number) => 0.7 + 0.25 * ((y - y0) / (y1 - y0));
    panel(f, F, 'metal', wall, a, b, lo, hi, 0, k(lo), k(hi));
    if (b - a > 0.2) f.fine(() => ribs(f, F, 'metal', wall, a, b, lo + 0.02, hi - 0.02, pitch, 0.04));
  };
  let z = -Z;
  for (const [a, b, lo, hi, door] of holes) {
    skin(z, a, y0, y1); skin(a, b, y0, lo); skin(a, b, hi, y1); z = b;
    reveal(f, F, 'metal', wall, a, b, lo, hi, D);
    const mid = (a + b) / 2, o = -D + 0.01;
    if (door) {
      panel(f, F, 'paint', trim, a, b, lo, hi, o, 0.55, 0.75);
      panel(f, F, 'pane', C.glass, mid - 0.25, mid + 0.25, 1.7, 2.2, o + 0.01, 0.7);
      f.fine(() => {
        ledge(f, F, 'alu', C.galv, a + 0.1, a + 0.26, 1.35, 1.39, o, o + 0.07);
        ledge(f, F, 'alu', C.galv, a + 0.05, b - 0.05, lo + 0.02, lo + 0.25, o, o + 0.01, 0.7);
        ledge(f, F, 'paint', trim, a + 0.15, b - 0.15, lo + 0.4, 1.25, o, o + 0.02, 0.7);
      });
      // Landing, steps and handrail.
      f.box('galv', C.galv, -X - 0.45, y0 - 0.03, mid, 0.9, 0.06, 1.4);
      f.slab('galv', C.galv, -X - 1.05, 0.15, mid, 0.3, 0.05, 1.2);
      for (const e of [-0.6, 0.6]) f.slab('iron', C.iron, -X - 0.8, 0.15, mid + e, 0.06, 0.3, 0.06);
      for (const e of [-0.68, 0.68]) {
        f.rod('alu', C.galv, [-X - 0.85, y0, mid + e], [-X - 0.85, y0 + 1, mid + e], 0.022, 0.022, 4);
        f.rod('alu', C.galv, [-X - 0.85, y0 + 1, mid + e], [-X, y0 + 1, mid + e], 0.022, 0.022, 4);
      }
      // Porch canopy on two posts.
      f.box('metal', trim, -X - 0.55, 2.72, mid, 1.1, 0.1, 1.7);
      for (const e of [-0.75, 0.75]) f.slab('alu', C.galv, -X - 1.0, 1.35, mid + e, 0.06, 2.7, 0.06);
      f.slab('paint', 0xd8d2c0, -X - 0.5, 2.65, mid, 0.2, 0.04, 0.5);
    } else {
      panel(f, F, 'pane', C.glass, a, b, lo, hi, o, 0.8, 0.5);
      const drop = 0.25 + f.R() * 0.35;
      panel(f, F, 'cloth', 0x9d998c, a + 0.04, b - 0.04, hi - drop, hi, o + 0.01, 0.75, 0.5);
      ledge(f, F, 'alu', C.galv, mid - 0.03, mid + 0.03, lo, hi, o, o + 0.05, 0.8);
      ledge(f, F, 'alu', C.galv, a - 0.08, b + 0.08, lo - 0.06, lo, 0, 0.12);
      // Sun hood.
      ledge(f, F, 'metal', trim, a - 0.15, b + 0.15, hi + 0.1, hi + 0.16, 0, 0.45);
      f.fine(() => {
        for (const e of [a - 0.12, b + 0.09]) ledge(f, F, 'metal', trim, e, e + 0.03, hi - 0.15, hi + 0.1, 0, 0.35);
        for (const e of [a - 0.06, b]) ledge(f, F, 'alu', C.galv, e, e + 0.06, lo, hi + 0.06, 0, 0.06);
      });
    }
  }
  skin(z, Z, y0, y1);
  // Close the ends of the front skin.
  for (const e of [-1, 1]) f.q('metal', wall, [-X, y0, e * Z], [-X + D, y0, e * Z], [-X + D, y1, e * Z], [-X, y1, e * Z], [0, 0, e], 0.8);

  // Back and end cladding.
  const B = wallX(X, 1);
  f.fine(() => ribs(f, B, 'metal', wall, -Z + 0.1, Z - 0.1, y0 + 0.1, y1 - 0.1, pitch, 0.04));
  for (const e of [-1, 1]) {
    const E = wallZ(e * Z, e);
    f.fine(() => ribs(f, E, 'metal', wall, -X + 0.1, X - 0.1, y0 + 0.1, y1 - 0.1, pitch, 0.04));
    ledge(f, E, 'metal', trim, -X, X, y0, y0 + 0.16, 0, 0.07, 0.85);
  }
  for (const Wl of [F, B]) ledge(f, Wl, 'metal', trim, -Z, Z, y0, y0 + 0.16, 0, 0.07, 0.85);
  for (const x of [-1, 1]) for (const e of [-1, 1]) f.slab('metal', trim, x * X, (y0 + y1) / 2, e * Z, 0.16, y1 - y0, 0.16);

  // Overhanging roof with a raised parapet and a gutter.
  f.box('metal', trim, 0, y1 + 0.08, 0, 2.8, 0.16, 6.3);
  for (const x of [-1, 1]) f.slab('metal', trim, x * 1.36, y1 + 0.24, 0, 0.08, 0.18, 6.3);
  for (const e of [-1, 1]) f.slab('metal', trim, 0, y1 + 0.24, e * 3.11, 2.8, 0.18, 0.08);
  f.q('rubber', 0x55575a, [-1.3, y1 + 0.17, -3.05], [1.3, y1 + 0.17, -3.05], [1.3, y1 + 0.17, 3.05], [-1.3, y1 + 0.17, 3.05], [0, 1, 0], 0.8);
  panel(f, F, 'metal', wall, -Z, Z, y1 - 0.3, y1, 0.045, 0.95, 0.5);
  f.rod('alu', C.galv, [-1.42, y1 + 0.05, -3.0], [-1.42, 0.05, -3.0], 0.045, 0.045, 6);

  // Air conditioner with modelled louvres on the end wall.
  const E = wallZ(Z, 1);
  ledge(f, E, 'paint', 0xb5b3ad, -0.3, 0.7, 1.6, 2.25, 0, 0.4);
  panel(f, E, 'rubber', 0x1c1c1c, -0.2, 0.6, 1.68, 2.17, 0.405, 0.5);
  f.fine(() => {
    for (let k = 0; k < 6; k++) {
      const y = 1.7 + k * 0.08;
      f.q('alu', C.galv, E.at(-0.2, y, 0.45), E.at(0.6, y, 0.45), E.at(0.6, y + 0.07, 0.41), E.at(-0.2, y + 0.07, 0.41), [0, 1, 1], 1, 0.5);
    }
    for (const e of [-0.2, 0.55]) ledge(f, E, 'iron', C.iron, e, e + 0.05, 1.4, 1.6, 0, 0.4);
    f.cable([[0.6, 1.7, Z + 0.08], [0.7, 0.8, Z + 0.08], [1.2, 0.03, Z + 0.6], [2.5, 0.03, Z + 1]]);
  });
  // Rooftop vent.
  f.slab('alu', C.galv, 0.3, y1 + 0.35, -1.5, 0.6, 0.4, 0.6);
  f.slab('alu', C.galv, 0.3, y1 + 0.6, -1.5, 0.8, 0.06, 0.8);
}

/** Granite planter: recessed plinth, jointed blocks with projecting piers and an overhanging coping. Soil at 0.86. */
export function deepPlanter(f: Deep, len: number) {
  const W = 0.9, L = len / 2, n = Math.max(3, Math.round(len / (f.rich ? 1.2 : 1.8)));
  f.dim(0.45, () => f.slab('concrete', 0x5d5a56, 0, 0.07, 0, W * 2 - 0.2, 0.14, len - 0.2));
  // Mortar core shows in the joints.
  f.dim(0.4, () => f.slab('concrete', 0x4a4845, 0, 0.5, 0, W * 2 - 0.16, 0.74, len - 0.16));
  const gap = 0.025;
  for (const sg of [-1, 1]) {
    const Wl = wallX(sg * (W - 0.08), sg);
    for (let i = 0; i < n; i++) {
      const a = -L + (i * len) / n + gap, b = -L + ((i + 1) * len) / n - gap, c = f.tone(C.granite, 0.1);
      ledge(f, Wl, 'stone', c, a, b, 0.14, 0.86, 0, 0.06, 0.95);
      // Shadow under the coping.
      panel(f, Wl, 'stone', c, a, b, 0.7, 0.86, 0.063, 0.95, 0.4);
      ledge(f, Wl, 'honed', f.tone(0xa09c94, 0.06), a - gap + 0.008, b + gap - 0.008, 0.86, 0.97, -0.2, 0.14);
    }
    for (let i = 0; i <= n; i += f.rich ? 2 : n) {
      const u = Math.max(-L + 0.12, Math.min(L - 0.12, -L + (i * len) / n));
      ledge(f, Wl, 'stone', 0x7c7974, u - 0.12, u + 0.12, 0.1, 0.86, 0, 0.11, 0.9);
    }
    const E = wallZ(sg * (L - 0.08), sg);
    ledge(f, E, 'stone', f.tone(C.granite, 0.1), -W + 0.1, W - 0.1, 0.14, 0.86, 0, 0.06, 0.9);
    ledge(f, E, 'honed', 0xa09c94, -W + 0.28, W - 0.28, 0.86, 0.97, -0.2, 0.14);
    f.q('stone', C.granite, [sg * (W - 0.28), 0.86, -L + 0.28], [sg * (W - 0.28), 0.86, L - 0.28], [sg * (W - 0.28), 0.97, L - 0.28], [sg * (W - 0.28), 0.97, -L + 0.28], [-sg, 0, 0], 0.4, 0.9);
    f.q('stone', C.granite, [-W + 0.28, 0.86, sg * (L - 0.28)], [W - 0.28, 0.86, sg * (L - 0.28)], [W - 0.28, 0.97, sg * (L - 0.28)], [-W + 0.28, 0.97, sg * (L - 0.28)], [0, 0, -sg], 0.4, 0.9);
  }
  f.q('soil', C.soil, [-W + 0.28, 0.88, -L + 0.28], [W - 0.28, 0.88, -L + 0.28], [W - 0.28, 0.88, L - 0.28], [-W + 0.28, 0.88, L - 0.28], [0, 1, 0], 0.7);
}

/** Waterfront bench of separate timber slats on cast stone feet. */
export function deepBench(f: Deep, len = 4) {
  for (const z of [-len / 2 + 0.5, 0, len / 2 - 0.5]) f.box('precast', C.concrete, 0, 0.18, z, 0.45, 0.36, 0.3);
  f.dim(0.4, () => f.slab('iron', C.iron, 0, 0.37, 0, 0.4, 0.04, len - 0.2));
  for (let i = 0; i < 5; i++) f.slab('wood', f.tone(0x6a5a4c, 0.12), -0.26 + i * 0.13, 0.43, 0, 0.105, 0.07, len);
}

/** Feather banner with deeper billow and a sleeve along the pole. */
export function deepBanner(f: Deep, tint: number) {
  f.rod('iron', C.iron, [-0.5, 0.03, 0], [0.5, 0.03, 0], 0.03, 0.03, 4); f.rod('iron', C.iron, [0, 0.03, -0.5], [0, 0.03, 0.5], 0.03, 0.03, 4);
  sandbag(f, 0.25, 0.03, 0.2, 0.6);
  const lead = (w: number): [number, number] => [1.2 + w * 3.8, 0.6 * w ** 4];
  f.g.use('iron').tube([0, 0.5, 0.7, 0.85, 1].map((w, i) => f.p(0, i ? lead(w)[0] : 0, lead(w)[1])), 0.025, 0.015, C.iron, 5);
  const ph = f.R() * 6, wave = (u: number, w: number) => S(w * 9 + ph + u * 2.5);
  const at = (u: number, w: number): L3 => { const [y, z] = lead(w); return [0.2 * wave(u, w) * u, y - u * 0.1, z + u * (0.85 * Math.sqrt(Math.max(0.03, 1 - w ** 5)))]; };
  const nw = f.rich ? 16 : 10;
  f.cloth(tint, 3, nw, at, (u, w) => 0.85 + 0.2 * wave(u, w) * u, 0.9);
  for (const e of [-1, 1]) f.g.use('cloth').sheet(3, 2, (u, w) => { const q = at(e < 0 ? u : 1 - u, 0.15 + w * 0.12); return f.p(q[0] + e * 0.015, q[1], q[2]); }, C.canvas, false);
}
