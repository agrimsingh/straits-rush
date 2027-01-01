// Modelled event and promenade props. Each is built in a local frame with its front toward -X.
import * as THREE from 'three';
import { v, type Soup, type Surf, type V } from './mesh';

export const C = {
  canvas: 0xcfcabd, canvas2: 0xbdb8ac, navy: 0x46566e, sage: 0x66756a, brick: 0x8e5a4c, ochre: 0xa88a55,
  galv: 0x9a9c9c, iron: 0x3a3b3c, concrete: 0x9b978f, granite: 0x8a8782, wood: 0x8b6f55, rubber: 0x2a2a2b,
  glass: 0x2b3238, soil: 0x4a3d31, red: 0x8f3b30, bag: 0x9c917a,
};

type R = () => number;

/** Local frame helper. */
export class Frame {
  m: THREE.Matrix4;
  constructor(public g: Soup, public o: V, public yaw: number, public rich: boolean, public R: R) {
    this.m = new THREE.Matrix4().makeRotationY(yaw).setPosition(o);
    g.foot = o.y;
  }
  p(x: number, y: number, z: number) { return v(x, y, z).applyMatrix4(this.m); }
  /** Slight per-part tone variation. */
  tone(c: number, a = 0.08) { return new THREE.Color(c).multiplyScalar(1 + (this.R() - 0.5) * 2 * a); }
  box(s: Surf, c: THREE.ColorRepresentation, x: number, y: number, z: number, w: number, h: number, d: number, turn = 0, ao = 0.8) {
    this.g.use(s).box(this.p(x, y, z), w, h, d, this.yaw + turn, c, ao, this.rich || Math.min(w, h, d) > 0.25 ? undefined : 0);
  }
  rod(s: Surf, c: THREE.ColorRepresentation, a: number[], b: number[], r: number, r1 = r, seg = this.rich ? 8 : 5, caps = false) {
    this.g.use(s).rod(this.p(a[0], a[1], a[2]), this.p(b[0], b[1], b[2]), r, r1, c, seg, caps);
  }
  lathe(s: Surf, c: THREE.ColorRepresentation, x: number, y: number, z: number, prof: [number, number][], seg = this.rich ? 14 : 8) {
    this.g.use(s).lathe(this.p(x, y, z), prof, c, seg, 0.7);
  }
  sheet(s: Surf, c: THREE.ColorRepresentation, nu: number, nw: number, f: (u: number, w: number) => [number, number, number], shade?: (u: number, w: number) => number) {
    const k = this.rich ? 1 : 0.5;
    this.g.use(s).sheet(Math.max(1, Math.round(nu * k)), Math.max(1, Math.round(nw * k)), (u, w) => this.p(...f(u, w)), c, true, shade);
  }
  cable(pts: number[][], r = 0.018) {
    this.g.use('rubber').tube(new THREE.CatmullRomCurve3(pts.map((q) => this.p(q[0], q[1], q[2]))).getPoints(this.rich ? 16 : 8), r, r, C.rubber, 4);
  }
}

const S = Math.sin, PI = Math.PI;

export function sandbag(f: Frame, x: number, y: number, z: number, turn = 0) {
  const g = new THREE.SphereGeometry(1, f.rich ? 8 : 6, f.rich ? 5 : 3).scale(0.17, 0.08, 0.27).rotateY(f.yaw + turn);
  const p = f.p(x, y + 0.07, z);
  f.g.use('cloth').add(g.translate(p.x, p.y, p.z), f.tone(C.bag, 0.1), undefined, 0.6);
}

export function bin(f: Frame, x: number, z: number, c = C.sage) {
  f.lathe('metal', c, x, 0, z, [[0.26, 0], [0.3, 0.05], [0.3, 0.85], [0.32, 0.87], [0.3, 0.92], [0.2, 1.0], [0.12, 1.0]]);
  f.lathe('rubber', 0x111111, x, 0.99, z, [[0.13, 0], [0, 0.01]]);
  if (f.rich) f.lathe('galv', C.galv, x, 0.6, z, [[0.305, 0], [0.305, 0.06]]);
}

export function extinguisher(f: Frame, x: number, z: number) {
  f.box('iron', C.iron, x, 0.02, z, 0.4, 0.04, 0.4);
  f.rod('iron', C.iron, [x + 0.15, 0, z], [x + 0.15, 1.3, z], 0.02);
  f.box('paint', C.red, x + 0.15, 1.3, z, 0.02, 0.3, 0.3);
  f.box('paint', C.canvas, x + 0.138, 1.3, z, 0.005, 0.06, 0.18);
  f.lathe('paint', C.red, x, 0.35, z, [[0, 0], [0.08, 0], [0.09, 0.03], [0.09, 0.42], [0.06, 0.5], [0.02, 0.52], [0, 0.52]], 10);
  f.box('iron', C.iron, x, 0.9, z, 0.04, 0.06, 0.14);
  if (f.rich) f.cable([[x, 0.88, z + 0.05], [x - 0.02, 0.8, z + 0.14], [x, 0.5, z + 0.12]], 0.012);
}

export function crate(f: Frame, x: number, y: number, z: number, s = 0.6, turn = 0) {
  const c = f.tone(0x3d4044, 0.1);
  f.box('rubber', c, x, y + s * 0.4, z, s, s * 0.8, s * 1.3, turn);
  if (!f.rich) return;
  for (const h of [0.02, 0.62, 0.78]) f.box('galv', C.galv, x, y + s * h, z, s + 0.015, 0.03, s * 1.3 + 0.015, turn);
}

export function sign(f: Frame, x: number, z: number, c: number) {
  for (const k of [-0.45, 0.45]) { f.rod('galv', C.galv, [x, 0, z + k], [x, 2.1, z + k], 0.03); f.box('concrete', C.concrete, x, 0.08, z + k, 0.5, 0.16, 0.3); }
  f.box('galv', C.galv, x - 0.04, 1.6, z, 0.03, 0.8, 1.3);
  f.box('paint', c, x - 0.058, 1.6, z, 0.008, 0.7, 1.2);
  for (let i = 0; i < 3; i++) f.box('paint', C.canvas, x - 0.064, 1.78 - i * 0.16, z - 0.1 + i * 0.05, 0.005, i ? 0.05 : 0.1, 0.8 - i * 0.15);
}

export function cableRamp(f: Frame, x: number, z: number, len: number) {
  for (let i = 0; i < len; i++) {
    const zz = z + i - len / 2;
    f.box('rubber', C.rubber, x, 0.03, zz, 0.5, 0.06, 0.98);
    f.box('rubber', C.ochre, x, 0.065, zz, 0.22, 0.02, 0.96);
  }
}

function table(f: Frame, x: number, z: number, skirt: number) {
  f.box('paint', C.canvas2, x, 0.74, z, 0.75, 0.04, 1.8);
  f.sheet('cloth', skirt, 6, 2, (u, w) => [x - 0.38 - 0.01 * S(u * 20), 0.74 - w * 0.6, z - 0.9 + u * 1.8], (_, w) => 1 - w * 0.3);
  for (const a of [-0.3, 0.3]) for (const b of [-0.8, 0.8]) f.rod('galv', C.galv, [x + a, 0, z + b], [x + a, 0.72, z + b], 0.015, 0.015, 4);
  if (f.rich) { f.box('rubber', 0x333333, x, 0.82, z - 0.4, 0.3, 0.12, 0.4, 0.2); f.lathe('paint', 0x8a9aa0, x + 0.1, 0.76, z + 0.5, [[0.04, 0], [0.04, 0.2], [0.015, 0.25], [0, 0.26]], 6); }
}

/** Pagoda marquee: sagging roof panels, valance, folded side walls, weighted feet. */
export function marquee(f: Frame, tint: number, walls = 2) {
  const W = 2.5, E = 2.5, H = 5.2, ph = f.R() * 6;
  const cs = [[-W, -W], [W, -W], [W, W], [-W, W]];
  const roof = f.tone(C.canvas, 0.04);
  for (let i = 0; i < 4; i++) {
    const [ax, az] = cs[i], [bx, bz] = cs[(i + 1) % 4];
    f.box('galv', C.galv, ax, E / 2, az, 0.065, E, 0.065);
    f.box('iron', C.iron, ax, 0.12, az, 0.4, 0.24, 0.4);
    if (f.rich) { sandbag(f, ax * 1.08, 0.24, az, i); f.rod('galv', C.galv, [ax, E - 0.05, az], [bx, E - 0.05, bz], 0.025, 0.025, 4); }
    const at = (u: number, w: number, lift = 0): [number, number, number] => {
      const t = w * 0.98, ex = ax + (bx - ax) * u, ez = az + (bz - az) * u;
      const sag = S(u * PI) * (0.12 + 0.3 * S(t * PI));
      return [ex * (1 - t), E + (H - E) * t ** 1.5 - sag + lift, ez * (1 - t)];
    };
    f.sheet('cloth', roof, 8, 6, at, (u, w) => 0.82 + 0.18 * w - 0.08 * S(u * PI));
    if (f.rich) f.g.use('cloth').tube([0, 0.25, 0.5, 0.75, 1].map((w) => f.p(...at(0, w, 0.01))), 0.02, 0.02, C.canvas2, 4);
    f.sheet('cloth', C.canvas2, 8, 1, (u, w) => [ax + (bx - ax) * u, E - 0.12 * S(u * PI) - w * 0.32, az + (bz - az) * u]);
    // Back wall (+X) and one end.
    if ((i === 1 && walls > 0) || (i === 0 && walls > 1)) {
      const nx = (ax + bx) / 2 / W, nz = (az + bz) / 2 / W;
      f.sheet('cloth', C.canvas2, 16, 4, (u, w) => { const k = 0.05 * S(u * 40 + ph) * (0.4 + w); return [ax + (bx - ax) * u + nx * k, E - 0.1 - w * (E - 0.15), az + (bz - az) * u + nz * k]; }, (u, w) => 0.9 - 0.35 * w + 0.06 * S(u * 40 + ph));
    }
  }
  f.lathe('galv', C.galv, 0, H - 0.08, 0, [[0.1, 0], [0.04, 0.2], [0, 0.25]], 6);
  table(f, -1.2, 0.3, tint);
  if (f.rich) { crate(f, 1.6, 0, -1.4, 0.6, 0.1); crate(f, 1.6, 0.48, -1.4, 0.5, -0.15); crate(f, 1.7, 0, 1.2, 0.7); f.cable([[1.6, 0.05, -1], [1, 0.02, 0.5], [2.4, 0.02, 2], [2.8, 0.02, 3.5]]); }
}

/** Site cabin with ribbed cladding, recessed glazing, a door with steps and an air conditioner. */
export function cabin(f: Frame, tint: number) {
  const X = 1.25, Z = 3, y0 = 0.3, y1 = 2.9, wall = f.tone(0xc4c2bb, 0.04), trim = f.tone(tint, 0.05);
  for (const z of [-2.4, 0, 2.4]) for (const x of [-0.9, 0.9]) f.box('concrete', C.concrete, x, 0.1, z, 0.4, 0.2, 0.5);
  f.box('iron', C.iron, 0, y0 - 0.05, 0, 2.5, 0.12, 6);
  f.box('paint', wall, 0.08, (y0 + y1) / 2, 0, 2.34, y1 - y0, 6);
  f.box('metal', trim, 0, y1 + 0.06, 0, 2.7, 0.16, 6.2);
  f.box('metal', trim, -1.2, y0 + 0.08, 0, 0.12, 0.16, 6);
  for (const x of [-1.2, 1.2]) for (const z of [-2.95, 2.95]) f.box('metal', trim, x, (y0 + y1) / 2, z, 0.14, y1 - y0, 0.14);
  // Front skin built around the openings so glazing and door sit recessed.
  const holes: [number, number, number, number, boolean][] = [[-2.4, -1.2, 1.3, 2.3, false], [-0.6, 0.6, 1.3, 2.3, false], [1.3, 2.3, y0, 2.4, true]];
  let z = -Z;
  const skin = (a: number, b: number, lo: number, hi: number) => { if (b - a > 0.01 && hi - lo > 0.01) f.box('paint', wall, -X + 0.08, (lo + hi) / 2, (a + b) / 2, 0.16, hi - lo, b - a, 0, 0.9); };
  for (const [a, b, lo, hi, door] of holes) {
    skin(z, a, y0, y1); skin(a, b, y0, lo); skin(a, b, hi, y1); z = b;
    const mid = (a + b) / 2, cy = (lo + hi) / 2;
    f.box(door ? 'paint' : 'glass', door ? trim : C.glass, -X + 0.15, cy, mid, 0.02, hi - lo, b - a);
    if (door) {
      f.box('glass', C.glass, -X + 0.135, 1.9, mid, 0.01, 0.5, 0.5);
      f.box('galv', C.galv, -X + 0.1, 1.3, a + 0.15, 0.06, 0.03, 0.14);
      for (let i = 0; i < 2; i++) f.box('galv', C.galv, -X - 0.2 - i * 0.3, y0 - 0.1 - i * 0.12 + 0.05, mid, 0.3, 0.05, 1.2);
      f.box('metal', trim, -X - 0.4, 2.6, mid, 0.8, 0.05, 1.5);
      f.box('paint', 0xd8d2c0, -X - 0.05, 2.52, mid, 0.08, 0.08, 0.3);
    } else {
      f.box('galv', C.galv, -X + 0.12, cy, mid, 0.04, hi - lo, 0.04);
      f.box('galv', C.galv, -X + 0.02, lo - 0.02, mid, 0.24, 0.04, b - a + 0.1);
      f.box('cloth', 0xa9a596, -X + 0.135, hi - 0.18, mid, 0.01, 0.3 + f.R() * 0.2, b - a - 0.05);
    }
  }
  skin(z, Z, y0, y1);
  if (f.rich) for (let q = -2.7; q < 2.8; q += 0.3) f.box('paint', wall, X + 0.01, (y0 + y1) / 2, q, 0.03, y1 - y0 - 0.1, 0.08);
  f.box('paint', 0xb5b3ad, 0.2, 1.9, Z + 0.2, 0.9, 0.6, 0.35);
  f.box('louvre', 0x6d6f70, 0.2, 1.9, Z + 0.38, 0.7, 0.45, 0.02);
  if (f.rich) { f.rod('galv', C.galv, [-1.3, y1, -2.9], [-1.3, 0.1, -3.05], 0.04); f.cable([[0.6, 1.7, Z + 0.05], [0.7, 0.8, Z + 0.05], [1.2, 0.03, Z + 0.6], [2.5, 0.03, Z + 1]]); }
}

/** Feather banner on a weighted cross foot. */
export function banner(f: Frame, tint: number) {
  f.rod('iron', C.iron, [-0.5, 0.03, 0], [0.5, 0.03, 0], 0.03, 0.03, 4); f.rod('iron', C.iron, [0, 0.03, -0.5], [0, 0.03, 0.5], 0.03, 0.03, 4);
  sandbag(f, 0.25, 0.03, 0.2, 0.6);
  const lead = (w: number): [number, number] => [1.2 + w * 3.8, 0.6 * w ** 4];
  f.g.use('iron').tube([0, 0.5, 0.7, 0.85, 1].map((w, i) => f.p(0, i ? lead(w)[0] : 0, lead(w)[1])), 0.025, 0.015, C.iron, 5);
  const ph = f.R() * 6;
  const at = (u: number, w: number): [number, number, number] => { const [y, z] = lead(w); return [0.1 * S(w * 6 + ph + u * 2) * u, y - u * 0.1, z + u * (0.85 * Math.sqrt(Math.max(0.03, 1 - w ** 5)))]; };
  f.sheet('cloth', tint, 3, 10, at, (u, w) => 0.85 + 0.15 * S(w * 6 + ph + u * 2));
  f.sheet('cloth', C.canvas, 3, 2, (u, w) => { const q = at(u, 0.15 + w * 0.12); return [q[0] - 0.012, q[1], q[2]]; });
}

/** Yellow special mark after commons-104618765: a domed float, a slim mast and a crossed X topmark. `k` scales a 2 m buoy. */
export function beacon(f: Frame, k: number) {
  const seg = f.rich ? 20 : 12, Y = 0xc9a23a, L = (pts: [number, number][]) => pts.map(([r, y]) => [r * k, y * k] as [number, number]);
  f.lathe('rubber', 0x3a3833, 0, 0, 0, L([[0.98, -0.4], [1.02, 0.12]]), seg);
  f.lathe('paint', Y, 0, 0, 0, L([[1, 0.12], [1, 0.3], [0.95, 0.52], [0.82, 0.74], [0.62, 0.92], [0.38, 1.04], [0.14, 1.1], [0.12, 1.2], [0, 1.22]]), seg);
  // Moulded flange, hatch and lifting eyes.
  f.lathe('paint', 0xb8922f, 0, 0, 0, L([[1, 0.26], [1.05, 0.28], [1.05, 0.34], [0.99, 0.37]]), seg);
  f.lathe('paint', 0xb08a2c, 0, 0, 0, L([[0.4, 1.02], [0.4, 1.08], [0.3, 1.12], [0.14, 1.13]]), seg);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * PI * 2 + 0.4, x = Math.cos(a) * 0.62 * k, z = S(a) * 0.62 * k; f.box('paint', 0xb08a2c, x, 0.95 * k, z, 0.16 * k, 0.14 * k, 0.05 * k, -a); }
  f.rod('paint', Y, [0, 1.15 * k, 0], [0, 2.75 * k, 0], 0.06 * k, 0.05 * k);
  // Two crossed plates, each an X of flat bars.
  for (const turn of [PI / 4, -PI / 4]) for (const q of [-1, 1]) {
    const g = new THREE.BoxGeometry(0.2 * k, 1.15 * k, 0.04 * k).rotateZ(q * 0.7).rotateY(f.yaw + turn);
    const c = f.p(0, 2.05 * k, 0);
    f.g.use('paint').add(g.translate(c.x, c.y, c.z), Y);
  }
  return f.p(0, 2.85 * k, 0);
}
