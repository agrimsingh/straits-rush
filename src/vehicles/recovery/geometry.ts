/** Skip's construction. Bow faces -Z; the body is centred near the origin. */
import * as THREE from 'three';
import { FIT } from '../core/fit';
import { Builder, ball, box, cyl, lathe, loft, rrect, slab, surf, tube, type Mat, type P2, type Sect, type V } from './kit';

export const MODE = { enamel: 0, hull: 1, eye: 2, beacon: 3, window: 4, metal: 5, rubber: 6, hazard: 7, deck: 8 } as const;

const ORANGE: Mat = { c: 0xe8651c, r: 0.38, m: 0 };
const CREAM: Mat = { c: 0xd4cbb6, r: 0.42, m: 0 };
const TRIM: Mat = { c: 0x28292c, r: 0.5, m: 0.3 };
const GREY: Mat = { c: 0x4a4c50, r: 0.5, m: 0.3 };
const RUBBER: Mat = { c: 0x212223, r: 0.8, m: 0, mode: MODE.rubber };
const STEEL: Mat = { c: 0x9c9fa3, r: 0.35, m: 1, mode: MODE.metal };
const GUN: Mat = { c: 0x585b60, r: 0.42, m: 1, mode: MODE.metal };
const BRASS: Mat = { c: 0xb8914f, r: 0.32, m: 1, mode: MODE.metal };
const GLASS: Mat = { c: 0x141a1f, r: 0.06, m: 0, mode: MODE.window };
const LENS: Mat = { c: 0x3a3328, r: 0.08, m: 0, mode: MODE.eye };

const SZ = 0.05;
export const HULL = { len: 0.74, beam: 0.47, z: SZ };
export const ROTOR_R = 0.235;
const QUADS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
export const ROTORS: V[] = QUADS.map(([x, z]) => [x * 0.74, 0.2, z * 0.46 + SZ] as V);
export const BEACON: V = [0, 0.55, 0.08 + SZ];

/** Bones: body, four spreader corners, four clamp heads, four hoist points on the hull. */
export const CORNER = 1, CLAMP = 5, HOIST = 9, NBONES = 13;
export const REST_CORNERS: V[] = FIT.liftPoints.map((p) => [p[0], -0.8, p[2]] as V);
export const REST_CLAMPS: V[] = FIT.liftPoints.map((p) => [p[0], -1.8, p[2]] as V);
export const SWIVEL_Y = -0.385;
export const HOISTS: V[] = QUADS.map(([x, z]) => [x * 0.09, SWIVEL_Y, z * 0.13 + SZ] as V);
export const CLAMP_TOP = 0.07;

const H = Math.PI / 2;

/** Plan outline. Angle 0 is starboard, -PI/2 the bow. */
function plan(a: number, k = 1): P2 {
  const c = Math.cos(a), s = Math.sin(a), fore = Math.max(0, -s);
  const ex = 0.62 + 0.2 * fore;
  const x = Math.sign(c) * Math.abs(c) ** ex, z = Math.sign(s) * Math.abs(s) ** (0.72 + 0.16 * fore);
  return [x * HULL.beam * k * (1 - 0.1 * fore), z * HULL.len * k + SZ];
}
const sheer = (z: number) => { const t = (z - SZ) / HULL.len; return (t < 0 ? 0.16 : 0.04) * t * t; };
const lift = (y: number, z: number) => sheer(z) * THREE.MathUtils.smoothstep(y, -0.36, 0.0);
const hp = (o: THREE.Vector3, a: number, k: number, y: number) => { const [x, z] = plan(a, k); return o.set(x, y + lift(y, z), z); };

type Prof = P2[];
const LOWER: Prof = [[0.001, -0.35], [0.45, -0.335], [0.74, -0.29], [0.9, -0.215], [0.975, -0.13], [1.0, -0.07]];
const UPPER: Prof = [[1.0, -0.07], [1.015, 0.0], [1.012, 0.08], [0.99, 0.15], [0.95, 0.2], [0.9, 0.212]];

function shell(prof: Prof, a0 = 0) {
  const n = prof.length - 1;
  const at = (i: number, c: number) => prof[Math.max(0, Math.min(n, i))][c];
  return (u: number, v: number, o: THREE.Vector3) => {
    const f = THREE.MathUtils.clamp(v, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), t = f - i;
    const cr = (c: number) => { const p0 = at(i - 1, c), p1 = at(i, c), p2 = at(i + 1, c), p3 = at(i + 2, c); return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); };
    hp(o, a0 + u * Math.PI * 2, Math.max(0.001, cr(0)), cr(1));
  };
}
const ccw = (p: P2[]): P2[] => (p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) < 0 ? [...p].reverse() : p);
const TAU = Math.PI * 2;

/** Index count `body` covers the hull; the hoist rig follows it. */
export function buildSkip(): { b: Builder; body: number } {
  const B = new Builder();
  const add = B.add.bind(B);
  const O = new THREE.Vector3();
  const N_AROUND = 40;

  // ---- hull plating. The seam sits under the bow fender.
  const up = shell(UPPER, -H), low = shell(LOWER, -H);
  const seamU = (a: number) => ((((a + H) / TAU) % 1) + 1) % 1;
  add(surf(N_AROUND, 8, up, [0, 0.05, SZ]), ORANGE, { mode: MODE.hull, aux: 0, keep: true });
  add(surf(N_AROUND, 7, low, [0, 0.2, SZ]), ORANGE, { mode: MODE.hull, aux: 1, keep: true });
  // inner bulwark (normals face inboard) and deck
  const wall = surf(N_AROUND, 1, (u, v, o) => hp(o, -H + u * TAU, 0.9 - 0.03 * v, 0.212 - 0.09 * v), [0, 0.16, SZ]);
  for (let i = 0; i < wall.n.length; i++) wall.n[i] = -wall.n[i];
  for (let i = 0; i < wall.i.length; i += 3) [wall.i[i], wall.i[i + 1]] = [wall.i[i + 1], wall.i[i]];
  add(wall, CREAM);
  add(surf(N_AROUND, 3, (u, v, o) => hp(o, -H + u * TAU, Math.max(0.001, 0.88 * (1 - v)), 0.125), [0, -1, SZ]), { c: 0x55585a, r: 0.75, m: 0.1, mode: MODE.deck });

  // rubber belting
  const loop = (k: number, y: number): V[] => Array.from({ length: N_AROUND }, (_, i) => hp(O, (i / N_AROUND) * TAU, k, y).toArray() as V);
  // Section coordinates: [up, outward].
  const belt = (s: P2[]) => ccw(s.map(([a, b]) => [a, -b] as P2));
  add(tube(loop(0.995, -0.1), 0.058, { raw: true, closed: true, up: [0, 1, 0], sec: belt([[-1, -0.4], [-0.92, 0.4], [-0.55, 0.9], [0, 1], [0.55, 0.9], [0.92, 0.4], [1, -0.4]]) }), RUBBER);
  // capping rail
  add(tube(loop(0.93, 0.208), 0.014, { raw: true, closed: true, n: 3 }), TRIM);

  // moulded bow pudding with raised ribs
  const arcV = (a: number, k: number, y: number) => hp(O, a, k, y).toArray() as V;
  const pudding = Array.from({ length: 17 }, (_, i) => { const t = i / 8 - 1; return arcV(-H + t * 0.62, 1.0 + 0.06 * (1 - t ** 4), -0.1); });
  const ribs = Array.from({ length: 11 }, (_, i) => { const a = (i / 10) * Math.PI; return [-Math.cos(a) * 1.35, Math.sin(a) * (i % 2 ? 0.86 : 1)] as P2; });
  add(tube(pudding, 0.075, { raw: true, up: [0, 1, 0], sec: belt(ribs), caps: true, scale: (u) => 0.55 + 0.45 * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 6)) }), RUBBER);

  // hanging tyre fenders
  B.both(() => {
    for (const a of [-0.1, 0.2]) {
      const p = hp(new THREE.Vector3(), a, 1.0, -0.16), q = hp(new THREE.Vector3(), a, 1.4, -0.16);
      B.along(p.toArray(), q.toArray(), () => {
        add(lathe([[0.04, 0.05, -1], [0.065, 0.035, -1], [0.092, 0.055, -1], [0.092, 0.09, -1], [0.065, 0.11, -1], [0.04, 0.095, -1]], { n: 14, closed: true }), RUBBER);
      });
      const dir = q.clone().sub(p).normalize(), out = (d: number, y: number): V => [p.x + dir.x * d, y, p.z + dir.z * d];
      const top = hp(new THREE.Vector3(), a, 0.93, 0.215).toArray() as V;
      add(tube([top, out(0.02, p.y + 0.31), out(0.065, p.y + 0.1), out(0.1, p.y + 0.095), out(0.118, p.y + 0.065), out(0.1, p.y + 0.036)], 0.008, { n: 4, raw: true }), { c: 0x8a7a5c, r: 0.9, m: 0 });
    }
  });

  // ---- bow lamps
  B.both(() => {
    const a = -H + 0.52, o = new THREE.Vector3();
    up(seamU(a), 0.42, o);
    const left = B.M.determinant() < 0;
    B.along(o.toArray(), [o.x + 0.32, o.y + 0.05, o.z - 1], () => {
      add(lathe([[0.07, -0.1], [0.1, -0.01], [0.1, 0.04, 0.012], [0.086, 0.05, -2], [0.084, 0.03]], { n: 18 }), TRIM);
      add(lathe([[0.101, 0.022], [0.107, 0.028, -1], [0.107, 0.04, -1], [0.098, 0.05]], { n: 18 }), BRASS);
      const inv = new THREE.Matrix3().setFromMatrix4(B.M).invert();
      // +x on the lens points outboard, +y up.
      const out = new THREE.Vector3(left ? -1 : 1, 0, 0).applyMatrix3(inv), upv = new THREE.Vector3(0, 1, 0).applyMatrix3(inv);
      add(lathe([[0.087, 0.032, -1], [0.065, 0.05, -1], [0.035, 0.06, -1], [0, 0.063, -1]], { n: 18 }), LENS, { aux: left ? 1 : 0, decal: (p) => [p.dot(out) / 0.087, p.dot(upv) / 0.087] });
    });
  });

  // ---- deckhouse
  const S = (y: number, x: number, z: number, r: number, cz: number): Sect => ({ y, x, z, r, cz });
  const dz = SZ + 0.12, wz = SZ - 0.02;
  add(loft([S(0.08, 0.28, 0.4, 0.1, dz), S(0.21, 0.28, 0.4, 0.1, dz), S(0.232, 0.258, 0.378, 0.085, dz)], { c: 3, e: 1, capBot: false }), CREAM);
  // wheelhouse: sill, raked glazing, mullions, roof
  add(loft([S(0.22, 0.235, 0.24, 0.08, wz), S(0.305, 0.235, 0.24, 0.08, wz)], { c: 3, e: 1, capBot: false, capTop: false }), CREAM);
  add(loft([S(0.3, 0.243, 0.248, 0.085, wz), S(0.318, 0.243, 0.248, 0.085, wz)], { c: 3, e: 1, capBot: false, capTop: false }), TRIM);
  add(loft([S(0.31, 0.226, 0.23, 0.08, wz), S(0.47, 0.238, 0.25, 0.08, wz - 0.014)], { c: 3, e: 1, capBot: false, capTop: false }), GLASS);
  for (const x of [-0.12, 0, 0.12]) add(tube([[x, 0.31, wz - 0.232], [x * 1.04, 0.47, wz - 0.266]], 0.01, { n: 4 }), CREAM);
  for (const x of [-0.07, 0.07]) add(tube([[x, 0.31, wz + 0.232], [x, 0.47, wz + 0.238]], 0.01, { n: 4 }), CREAM);
  B.both(() => {
    for (const z of [-0.12, 0.0, 0.12]) add(tube([[0.228, 0.31, wz + z], [0.24, 0.47, wz + z - 0.012]], 0.011, { n: 4 }), CREAM);
    // door
    add(slab(rrect(0.1, 0.075, 0.012), 0.012, { b: 0.003, open: true }), GREY, { at: [0.282, 0.17, dz + 0.1], rot: [0, H, 0] });
    // life ring
    add(lathe([[0.032, -0.012, -1], [0.05, -0.014, -1], [0.058, 0, -1], [0.05, 0.014, -1], [0.032, 0.012, -1]], { n: 12, closed: true }), ORANGE, { at: [0.25, 0.268, wz + 0.06], rot: [0, 0, -H] });
  });
  add(loft([S(0.462, 0.23, 0.25, 0.08, wz - 0.014), S(0.498, 0.275, 0.295, 0.1, wz - 0.018), S(0.498, 0.275, 0.295, 0.1, wz - 0.018), S(0.518, 0.24, 0.26, 0.09, wz - 0.018)], { c: 3, e: 1, capBot: false, capTop: 0.012 }), ORANGE);

  // beacon
  B.in([BEACON[0], 0.52, BEACON[2]], null, () => {
    add(cyl(0.06, 0.035, { n: 14, b: 0.008 }), TRIM, { at: [0, 0.015, 0] });
    add(lathe([[0.05, 0.03, -1], [0.05, 0.09, -1], [0.04, 0.115, -1], [0.02, 0.127, -1], [0, 0.13, -1]], { n: 14 }), { c: 0xc46a10, r: 0.12, m: 0, mode: MODE.beacon }, { decal: (p) => [p.x / 0.05, p.z / 0.05] });
  });
  // horns
  for (const s of [-1, 1]) B.in([s * 0.15, 0.55, wz - 0.08 + s * 0.02], [-H, 0, 0], () => {
    const l = s > 0 ? 0.12 : 0.09;
    add(lathe([[0, 0], [0.018, 0.008], [0.012, 0.03, -1], [0.014, l * 0.7, -1], [0.03, l, -2], [0.026, l, -2], [0.006, l * 0.7]], { n: 10 }), BRASS);
  });
  for (const s of [-1, 1]) add(box(0.02, 0.03, 0.03, { r: 0.004, skip: '-y' }), GUN, { at: [s * 0.15, 0.53, wz - 0.1 + s * 0.02] });

  // funnel
  B.in([0, 0.2, dz + 0.27], [0.12, 0, 0], () => {
    const e = { n: 14 };
    add(lathe([[0.09, 0], [0.082, 0.2]], e), ORANGE, { s: [1, 1, 1.25] });
    add(lathe([[0.085, 0.2], [0.083, 0.26]], e), CREAM, { s: [1, 1, 1.25] });
    add(lathe([[0.086, 0.26], [0.086, 0.31, 0.008], [0.07, 0.315, -2], [0.06, 0.28], [0, 0.28]], e), TRIM, { s: [1, 1, 1.25] });
  });
  // bollards and towing staple
  B.both(() => {
    add(lathe([[0.04, 0], [0.025, 0.012], [0.025, 0.07], [0.036, 0.075], [0.036, 0.09], [0, 0.092]], { n: 8 }), GUN, { at: [0.14, 0.2, -0.44 + SZ] });
  });
  add(tube([[-0.25, 0.12, SZ + 0.62], [-0.2, 0.3, SZ + 0.62], [0.2, 0.3, SZ + 0.62], [0.25, 0.12, SZ + 0.62]], 0.014, { n: 6, smooth: 10 }), GREY);

  // ---- rotor pylons and ducts
  B.both(() => {
    for (const zs of [-1, 1]) {
      const c: V = [ROTORS[1][0], ROTORS[1][1], SZ + zs * 0.46], root: V = [0.24, 0.12, SZ + zs * 0.27];
      const dir = new THREE.Vector3(c[0] - root[0], 0, c[2] - root[2]).normalize();
      const tip: V = [c[0] - dir.x * (ROTOR_R + 0.02), c[1], c[2] - dir.z * (ROTOR_R + 0.02)];
      const r0 = ROTOR_R;
      B.along(root, tip, (len) => {
        add(box(0.075, len + 0.04, 0.06, { r: 0.014, top: [0.8, 0.9] }), GREY, { at: [0, len / 2, 0] });
        add(box(0.08, 0.05, 0.065, { r: 0.012 }), ORANGE, { at: [0, len * 0.7, 0] });
      });
      B.along(root, tip, () => add(cyl(0.055, 0.12, { n: 10, r2: 0.042, b: 0.01 }), GREY, { at: [0, 0.05, 0] }));
      B.in(c, null, () => {
        add(lathe([[r0, -0.07], [r0 + 0.03, -0.075, 0.01], [r0 + 0.042, -0.02, -1], [r0 + 0.042, 0.05, -1], [r0 + 0.025, 0.078, -1], [r0 + 0.006, 0.07, -1], [r0 - 0.004, 0.03, -1]], { n: 22, closed: true }), { c: 0x2e3034, r: 0.45, m: 0.2, wear: 0 });
        add(cyl(r0 + 0.045, 0.035, { n: 22, b: 0, open: 'both' }), ORANGE, { at: [0, 0.015, 0] });
        for (let i = 0; i < 3; i++) { const a = Math.atan2(-dir.z, -dir.x) + (i * TAU) / 3; add(tube([[0, -0.04, 0], [Math.cos(a) * r0, -0.05, Math.sin(a) * r0]], 0.01, { n: 4 }), GUN); }
        add(lathe([[0, -0.08], [0.045, -0.07, 0.01], [0.048, 0.005, 0.01], [0.03, 0.03, -1], [0, 0.045]], { n: 10 }), GUN);
        add(ball(0.028, 8), ORANGE, { at: [0, 0.03, 0], s: [1, 0.8, 1] });
      });
    }
  });

  // keel winch
  add(box(0.4, 0.08, 0.56, { r: 0.035, bot: [0.85, 0.9], skip: '+y' }), TRIM, { at: [0, -0.325, SZ] });
  // swivel collar: the lines leave from whichever side faces their corner
  add(cyl(0.18, 0.04, { n: 16, b: 0.008 }), GUN, { at: [0, SWIVEL_Y + 0.012, SZ] });

  const bodyCount = B.idx.length;
  // ---- spreader and hoist lines (hidden while stowed)
  const rope: Mat = { c: 0x55575b, r: 0.5, m: 0.4, mode: MODE.metal };
  const C = (i: number, dx = 0, dy = 0, dz = 0): V => [REST_CORNERS[i][0] + dx, REST_CORNERS[i][1] + dy, REST_CORNERS[i][2] + dz];
  const haz: Mat = { c: 0xd9a01c, r: 0.45, m: 0.1, mode: MODE.hazard };
  const beam = (i: number, j: number, t = 0.028) => B.line(C(i), C(j), t, CORNER + i, CORNER + j, haz, 4, true);
  beam(0, 1); beam(2, 3); beam(0, 2, 0.022); beam(1, 3, 0.022);
  B.line(C(0), C(3), 0.01, CORNER, CORNER + 3, GUN, 4);
  B.line(C(1), C(2), 0.01, CORNER + 1, CORNER + 2, GUN, 4);
  for (let i = 0; i < 4; i++) {
    B.line(HOISTS[i], C(i, 0, 0.05), 0.011, HOIST + i, CORNER + i, rope);
    const k = REST_CLAMPS[i];
    B.line(C(i, 0, -0.04), [k[0], k[1] + CLAMP_TOP, k[2]], 0.011, CORNER + i, CLAMP + i, rope);
    B.cur = CORNER + i;
    add(box(0.1, 0.09, 0.1, { r: 0.015 }), GREY, { at: C(i) });
    add(lathe([[0.012, 0.04], [0.02, 0.06], [0, 0.075]], { n: 6 }), STEEL, { at: C(i) });
    B.cur = CLAMP + i;
    add(lathe([[0, -0.005], [0.045, -0.005], [0.045, 0.03, 0.008], [0.03, 0.05], [0.012, CLAMP_TOP]], { n: 10 }), GREY, { at: k });
    add(cyl(0.047, 0.012, { n: 10, b: 0, open: 'both' }), haz, { at: [k[0], k[1] + 0.014, k[2]] });
  }
  return { b: B, body: bodyCount };
}
