/** What commuters carry: laptop cases, cabin suitcases, backpacks and a phone of life size. Node-safe. */
import { B, B_BAG, B_PHONE, B_UMBRELLA, cross, norm, sub, type V3 } from '../../../world/crowds/people/rig';
import type { Geometry, Person } from '../pedfit/format';
import { Kit, type PropMesh } from '../pedfit/props';

/** Where the handle of a cabin suitcase stands, on the left of its owner. */
export const HANDLE: V3 = [-0.36, 0.93, -0.06];
/** Depth of the back and of the chest the backpacks are built against. */
export const BACK = 0.11, FRONT = -0.09;

/** A soft rounded box: half sizes across, up and along. */
function soft(k: Kit, c: V3, h: V3, seg = 12, sq = 0.45, taper = 1) {
  const rows: [number, number][] = [[0.001, -1], [0.8, -1], [0.96, -0.9], [1, -0.6], [1, 0.4], [0.95, 0.8], [0.8, 0.97], [0.001, 1]];
  const from = k.m.pos.length;
  k.lathe(c, rows.map(([r, y]) => [r * (y > 0 ? 1 + (taper - 1) * y : 1), y * h[1]]), seg, h[0], h[2], sq);
  // Keep the normals true to the stretched shape.
  const P = k.m.pos, N = k.m.nrm;
  for (let i = from; i < P.length; i += 3) {
    const nx = N[i]! / h[0], ny = N[i + 1]! / Math.max(h[0], h[2]), nz = N[i + 2]! / h[2], l = Math.hypot(nx, ny, nz) || 1;
    N[i] = nx / l; N[i + 1] = ny / l; N[i + 2] = nz / l;
  }
  return k;
}
function loop(k: Kit, w: number, drop: number, r = 0.008) {
  const p = (j: number): V3 => { const t = (j / 6) * Math.PI; return [0, -drop * (1 - Math.sin(t)) + 0.01, -w * Math.cos(t)]; };
  for (let i = 0; i < 6; i++) k.rod(p(i), p(i + 1), r, 4);
}

/** A slim laptop case by its handles. */
function briefcase() {
  const k = new Kit(B_BAG);
  soft(k.use(0xffffff, 2), [0, -0.19, 0], [0.035, 0.13, 0.17], 12, 0.3);
  k.use(0xffffff, 2, 0.7);
  for (const s of [-1, 1]) k.box([s * 0.036, -0.22, 0], [0.004, 0.075, 0.12]);
  k.use(0x1c1c1e).box([0, -0.062, 0], [0.008, 0.004, 0.14]);
  loop(k, 0.06, 0.07);
  return k.m;
}
/** A handbag hanging from the left hand. */
function handbag() {
  const k = new Kit(B_BAG);
  soft(k.use(0xffffff, 2), [0, -0.25, 0], [0.055, 0.11, 0.15], 12, 0.45, 0.85);
  k.use(0xffffff, 2, 0.75);
  for (const s of [-1, 1]) k.box([s * 0.052, -0.2, 0], [0.005, 0.05, 0.12]);
  k.use(0xb09a70);
  for (const s of [-1, 1]) k.box([s * 0.058, -0.24, 0], [0.004, 0.012, 0.018]);
  loop(k.use(0xffffff, 2, 0.8), 0.08, 0.15, 0.008);
  return k.m;
}
/** A cabin suitcase on its wheels, handle drawn up. Built about the point under its handle. */
function suitcase(fine: boolean) {
  const k = new Kit(B_UMBRELLA), H = HANDLE[1];
  if (!fine) { k.use(0xffffff, 3).box([0, 0.29, 0], [0.11, 0.25, 0.17]); k.use(0x55585c).box([0.07, 0.72, 0], [0.01, 0.2, 0.08]); return k.m; }
  soft(k.use(0xffffff, 3), [0, 0.3, 0], [0.115, 0.25, 0.175], 16, 0.3);
  k.use(0xffffff, 3, 0.65);
  for (const z of [-0.08, 0, 0.08]) for (const s of [-1, 1]) k.box([s * 0.116, 0.3, z], [0.003, 0.18, 0.01]);
  k.use(0x26272a).box([0, 0.3, 0], [0.008, 0.252, 0.177]);
  for (const x of [-0.08, 0.08]) for (const z of [-0.13, 0.13]) k.box([x, 0.03, z], [0.015, 0.03, 0.025]);
  k.use(0x8d9096);
  for (const z of [-0.08, 0.08]) k.rod([0.07, 0.54, z], [0.07, H, z], 0.009, 4);
  k.use(0x222326).box([0.07, H, 0], [0.016, 0.016, 0.1]);
  return k.m;
}

/** A backpack worn on the back (`s` 1) or on the chest (`s` -1), in the bind space of the chest. */
function pack(s: 1 | -1, fine: boolean) {
  const k = new Kit(B_UMBRELLA), face = s > 0 ? BACK : FRONT, y = s > 0 ? 1.2 : 1.15, d = 0.07, z = face + s * (d - 0.012);
  if (!fine) { k.use(0xffffff, 3).box([0, y, z], [0.13, 0.18, d]); return k.m; }
  soft(k.use(0xffffff, 3), [0, y, z], [0.14, 0.2, d], 14, 0.5, 0.88);
  soft(k.use(0xffffff, 3, 0.82), [0, y - 0.08, z + s * (d - 0.008)], [0.1, 0.085, 0.028], 10, 0.45);
  k.use(0x1f2023).box([0, y + 0.005, z + s * (d + 0.008)], [0.08, 0.005, 0.01]);
  k.box([0, y + 0.203, z - s * 0.02], [0.04, 0.01, 0.01]);
  return k.m;
}

/** How a body's trunk is shaped where backpack straps run: front and back depth at each of ROWS. */
export interface Trunk { back: number; front: number; top: number; wide: number; f: number[]; b: number[] }
const ROWS = [1.1, 1.18, 1.26, 1.33, 1.39, 1.42];

/** Measures the trunk of one body along the line of its straps. Null when straps would not sit well on it. */
export function trunkOf(p: Person, g: Geometry): Trunk | null {
  if (p.kind === 'senior' || p.kind === 'staff' || p.kind === 'kit' || p.extras.some((e) => e === 'pack' || e === 'scarf' || e === 'long')) return null;
  const P = g.pos, [first, count] = p.lods[0]!, o = p.v[0] * 3;
  const f = ROWS.map(() => 1), b = ROWS.map(() => -1);
  let top = 0, wide = 0;
  for (let i = first; i < first + count; i += 3) {
    const A = o + g.index[i]! * 3, Q = o + g.index[i + 1]! * 3, C = o + g.index[i + 2]! * 3;
    const ay = P[A + 1]!, qy = P[Q + 1]!, cy = P[C + 1]!;
    if ((ay < 1.05 && qy < 1.05 && cy < 1.05) || (ay > 1.55 && qy > 1.55 && cy > 1.55)) continue;
    const ax = P[A]!, qx = P[Q]!, cx = P[C]!, az = P[A + 2]!, qz = P[Q + 2]!, cz = P[C + 2]!;
    if (Math.abs(ay - 1.12) < 0.03 && g.skin[A]! <= B.chest) wide = Math.max(wide, Math.abs(ax));
    for (const x of [-0.1, 0.1]) {
      if ((ax < x && qx < x && cx < x) || (ax > x && qx > x && cx > x)) continue;
      // Where the triangle crosses the plane of the strap.
      const cut: number[] = [];
      const edge = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
        if ((x0 < x) === (x1 < x)) return;
        const t = (x - x0) / (x1 - x0); cut.push(y0 + (y1 - y0) * t, z0 + (z1 - z0) * t);
      };
      edge(ax, ay, az, qx, qy, qz); edge(qx, qy, qz, cx, cy, cz); edge(cx, cy, cz, ax, ay, az);
      if (cut.length < 4) continue;
      const [y0, z0, y1, z1] = cut as [number, number, number, number];
      for (let r = 0; r < ROWS.length; r++) {
        const y = ROWS[r]!;
        if ((y0 < y) === (y1 < y)) continue;
        const z = z0 + ((z1 - z0) * (y - y0)) / (y1 - y0);
        if (z < f[r]!) f[r] = z;
        if (z > b[r]!) b[r] = z;
      }
      if ((z0 < 0.03) !== (z1 < 0.03)) { const y = y0 + ((y1 - y0) * (0.03 - z0)) / (z1 - z0); if (y < 1.52) top = Math.max(top, y); }
    }
  }
  if (top < 1.43 || f.some((v, r) => b[r]! - v < 0.04)) return null;
  const back = Math.max(b[2]!, b[3]!), front = Math.min(f[1]!, f[2]!);
  if (back - front > 0.26 || back - front < 0.13) return null;
  return { back, front, top, wide: Math.min(0.17, Math.max(0.12, wide)), f, b };
}

/** Flat shoulder straps lying on one body's trunk, for a pack on the back (`s` 1) or the chest (`s` -1). */
function straps(T: Trunk, s: 1 | -1) {
  const k = new Kit(B.chest).use(0x2a2b2e, 1, 0.9);
  const y = s > 0 ? 1.2 : 1.15, out = 0.01;
  const near = (r: number) => (s > 0 ? T.b[r]! : T.f[r]!), far = (r: number) => (s > 0 ? T.f[r]! : T.b[r]!);
  for (const sx of [-1, 1]) {
    // From the top of the pack over the shoulder, down the far side and round under the arm.
    const pts: V3[] = [[sx * 0.075, y + 0.17, near(3) + s * 0.02], [sx * 0.09, 1.41, near(5) + s * out], [sx * 0.1, T.top + 0.002, 0.03 + s * 0.035], [sx * 0.1, T.top + out, 0.03],
      [sx * 0.1, T.top - 0.004, 0.03 - s * 0.03]];
    for (let r = 5; r >= 1; r--) pts.push([sx * (0.1 + (5 - r) * 0.004), ROWS[r]!, far(r) - s * out]);
    pts.push([sx * (T.wide - 0.005), 1.13, far(0) * 0.6], [sx * (T.wide + 0.008), 1.1, 0.01], [sx * 0.11, y - 0.17, near(0) + s * 0.02]);
    let prev = -1;
    pts.forEach((p, i) => {
      const d = norm(sub(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!));
      const w = norm(cross(d, norm(sub(p, [p[0] * 0.5, 1.27, 0.02])))), n = norm(cross(w, d)), half = i > pts.length - 4 ? 0.012 : 0.022;
      const a = k.v([p[0] - w[0] * half, p[1] - w[1] * half, p[2] - w[2] * half], n), c = k.v([p[0] + w[0] * half, p[1] + w[1] * half, p[2] + w[2] * half], n);
      if (prev >= 0) k.quad(prev, prev + 1, c, a);
      prev = a;
    });
  }
  return k.m;
}

/** A phone of life size. */
function phone() {
  const k = new Kit(B_PHONE);
  k.use(0x1c1d20).box([0, 0.04, 0], [0.04, 0.082, 0.006]);
  k.use(0x8a9cb0).box([0, 0.04, 0.0065], [0.035, 0.074, 0.001]);
  return k.m;
}
/** A book held open in both hands. */
function book() {
  const k = new Kit(B_PHONE);
  k.use(0x6a3a34).box([0, 0.05, -0.012], [0.14, 0.1, 0.004]);
  k.use(0xd8d2c4).box([0, 0.05, -0.002], [0.132, 0.094, 0.008]);
  k.use(0x8a8478).box([0, 0.05, 0.0065], [0.003, 0.09, 0.001]);
  return k.m;
}
/** A bag set down between the feet of someone seated. */
function floorBag() {
  const k = new Kit(B_UMBRELLA);
  soft(k.use(0xffffff, 3), [0, 0.18, 0], [0.13, 0.18, 0.085], 12, 0.55, 0.85);
  k.use(0xffffff, 3, 0.75).box([0, 0.13, -0.088], [0.085, 0.065, 0.015]);
  k.use(0x1f2023).box([0, 0.365, 0], [0.04, 0.012, 0.01]);
  return k.m;
}

/** Every prop commuters carry. With trunks given, each body that suits a backpack gets straps cut to fit. */
export function commuterProps(trunks: readonly (Trunk | null)[] = []): [string, PropMesh][] {
  const out: [string, PropMesh][] = [['c-case', briefcase()], ['c-handbag', handbag()], ['c-suit', suitcase(true)], ['c-suitFar', suitcase(false)],
    ['c-pack', pack(1, true)], ['c-packFar', pack(1, false)], ['c-hug', pack(-1, true)], ['c-hugFar', pack(-1, false)],
    ['c-phone', phone()], ['c-book', book()], ['c-floor', floorBag()]];
  trunks.forEach((T, i) => { if (T) out.push([`c-pack${i}`, straps(T, 1)], [`c-hug${i}`, straps(T, -1)]); });
  return out;
}
