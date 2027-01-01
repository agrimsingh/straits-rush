// Remodelled wheel: one-way braced truss with X-braced node boxes, pyramid cradles, modelled fixtures,
// and square-ended capsules outlined by their LED strips. Members thicken with distance so the truss survives.
import { surface, type MeshBuilder, type Surface, type SurfaceSpec, type Vec2, type Vec3 } from '../_kit/kit';
import { FG_ROLE, PART } from './flyer-geo-look';
import { flyerUber } from './look';
import { CAPSULE_COUNT, CAPSULE_R, HUB_Y, restAngle, RIM_R } from './wheel';

/** Member thickening and capsule scale at LOD1; LOD2 goes further. */
const THICK = 1.4, CAB = 1.2;

const TAU = Math.PI * 2, STEP = TAU / CAPSULE_COUNT;
const HW = 2.6, NODE = 1.8, RING = 1.35, FLANGE = 8;

const STEEL = 0xd8d4cc;
function surf(part: keyof typeof PART, lod: number, s: SurfaceSpec = {}, scale = 1): Surface {
  return surface({ color: STEEL, roughness: 0.5, metalness: 0.1, variation: 0.05, grime: 0, ...s, shift: FG_ROLE, params: [PART[part], scale, lod], uber: flyerUber });
}

/** Emits geometry in a local frame with uv = (x, y). */
class Emit {
  constructor(readonly b: MeshBuilder, readonly k = 1) {}
  use(s: Surface) { this.b.begin(s); return this; }
  v(p: Vec3, n: Vec3) { const k = this.k; return this.b.vert(p[0] * k, p[1] * k, p[2] * k, n[0], n[1], n[2], p[0] * k, p[1] * k); }
  /** Quad wound to face along n. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, ns?: Vec3[]) {
    const e = sub(b, a), g = sub(c, a), flip = dot(cross(e, g), n) < 0;
    const i = [a, b, c, d].map((p, j) => this.v(p, ns ? ns[j] : n));
    if (flip) { this.b.tri(i[0], i[2], i[1]); this.b.tri(i[0], i[3], i[2]); } else { this.b.tri(i[0], i[1], i[2]); this.b.tri(i[0], i[2], i[3]); }
  }
  tri(a: Vec3, b: Vec3, c: Vec3, n: Vec3) {
    const flip = dot(cross(sub(b, a), sub(c, a)), n) < 0;
    const i = this.v(a, n), j = this.v(b, n), k = this.v(c, n);
    if (flip) this.b.tri(i, k, j); else this.b.tri(i, j, k);
  }
  /** Round member. */
  rod(s: Surface, a: Vec3, c: Vec3, r: number, seg: number, r1 = r) {
    const d = norm(sub(c, a));
    const u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), w = cross(d, u);
    this.use(s);
    // Few-sided prisms read thinner than their radius.
    const g = seg <= 3 ? 1.25 : seg === 4 ? 1.12 : 1;
    let p0 = -1, p1 = -1;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * TAU, n = add(mul(u, Math.cos(t)), mul(w, Math.sin(t)));
      const i0 = this.v(add(a, mul(n, r * g)), n), i1 = this.v(add(c, mul(n, r1 * g)), n);
      if (i) { this.b.tri(p0, i0, i1); this.b.tri(p0, i1, p1); }
      p0 = i0; p1 = i1;
    }
  }
  /** Revolve [radius, z] about an axis parallel to z through (cx, cy). Profile runs from -z to +z. */
  lathe(s: Surface, prof: readonly Vec2[], seg: number, cx = 0, cy = 0, rot = 0) {
    this.use(s);
    for (let k = 0; k < prof.length - 1; k++) {
      const [r0, z0] = prof[k], [r1, z1] = prof[k + 1];
      const l = Math.hypot(r1 - r0, z1 - z0) || 1, nr = (z1 - z0) / l, nz = -(r1 - r0) / l;
      let p0 = -1, p1 = -1;
      for (let i = 0; i <= seg; i++) {
        const t = rot + (i / seg) * TAU, c = Math.cos(t), n = Math.sin(t), N: Vec3 = [c * nr, n * nr, nz];
        const i0 = this.v([cx + c * r0, cy + n * r0, z0], N), i1 = this.v([cx + c * r1, cy + n * r1, z1], N);
        if (i) { this.b.tri(p0, i0, i1); this.b.tri(p0, i1, p1); }
        p0 = i0; p1 = i1;
      }
    }
  }
  /** Round hoop about the hub. */
  hoop(s: Surface, R: number, z: number, r: number, sides: number, seg: number) {
    this.use(s);
    const g = sides <= 3 ? 1.25 : sides === 4 ? 1.12 : 1;
    let prev: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const t = -Math.PI / 2 + (i / seg) * TAU, c = Math.cos(t), n = Math.sin(t);
      const row: number[] = [];
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU + Math.PI / sides, ca = Math.cos(a), sa = Math.sin(a);
        row.push(this.v([c * (R + ca * r * g), n * (R + ca * r * g), z + sa * r * g], [c * ca, n * ca, sa]));
      }
      // (along t) × (along a) = tangent × (-radial*sa + z*ca); at a=0 that is tangent × z = radial.
      if (i) for (let j = 0; j < sides; j++) { this.b.tri(prev[j], row[j], row[j + 1]); this.b.tri(prev[j], row[j + 1], prev[j + 1]); }
      prev = row;
    }
  }
  box(s: Surface, c: Vec3, ax: Vec3, ay: Vec3, az: Vec3) {
    this.use(s);
    const P = (i: number, j: number, k: number) => add(c, add(mul(ax, i), add(mul(ay, j), mul(az, k))));
    for (const e of [-1, 1]) {
      this.quad(P(e, -1, -1), P(e, 1, -1), P(e, 1, 1), P(e, -1, 1), mul(ax, e));
      this.quad(P(-1, e, -1), P(1, e, -1), P(1, e, 1), P(-1, e, 1), mul(ay, e));
      this.quad(P(-1, -1, e), P(1, -1, e), P(1, 1, e), P(-1, 1, e), mul(az, e));
    }
  }
}
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => add(a, mul(sub(b, a), t));

const at = (a: number, t: number, r: number, z: number): Vec3 => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c * r - s * t, s * r + c * t, z];
};

/** Spoke from the flange to a node corner. Alternate bays cross the wheel plane. */
export function fgSpoke(i: number, side: number, k: number): [Vec3, Vec3] {
  const a = restAngle(i);
  const crossed = i % 2 === 1;
  const twist = (crossed ? 1.5 : 0.6) * k;
  return [at(a, twist, 2.3, side * FLANGE + k * 0.3), at(a, k * NODE, RIM_R - 0.4, (crossed ? -side : side) * HW)];
}

const cabScale = (lod: number) => (lod === 0 ? 1 : lod === 1 ? CAB : CAB * 1.15);

export function fgRim(b: MeshBuilder) {
  const lod = b.lod, E = new Emit(b);
  const T = lod === 0 ? 1 : lod === 1 ? THICK : THICK * 1.5;
  const cs = cabScale(lod);
  const chord = surf('chord', lod), brace = surf('brace', lod), crossM = surf('cross', lod), cradle = surf('cradle', lod);
  const lamp = surf('lamp', lod, { color: 0x9a9c9e }), hub = surf('hub', lod);
  const ring = surf('ring', lod, { color: 0x8a8c8e, metalness: 0.5, roughness: 0.4 });
  const rail = surf('rail', lod, { color: 0x3a3a3a, metalness: 0.3 });
  const ladder = surf('ladder', lod, { color: 0x9a9c9c, metalness: 0.4 });
  const q = [8, 4, 3][lod], q2 = [6, 3, 3][lod];

  for (const s of [-1, 1]) E.hoop(chord, RIM_R, s * HW, 0.43 * T, [12, 5, 3][lod], [224, 84, 56][lod]);
  if (lod === 0) for (const s of [-1, 1]) E.hoop(rail, RIM_R, s * (HW + 0.5), 0.1, 4, 168);

  // Spindle sleeve with the two spoke flanges.
  E.lathe(hub, lod === 2 ? [[0, -10], [2, -9], [2, 9], [0, 10]]
    : [[0, -10.2], [1.45, -10.2], [1.7, -9.4], [2.6, -8.6], [2.6, -7.4], [1.6, -6.8], [1.6, 6.8], [2.6, 7.4], [2.6, 8.6], [1.7, 9.4], [1.45, 10.2], [0, 10.2]], [32, 12, 6][lod]);

  for (let i = 0; i < CAPSULE_COUNT; i++) {
    const a = restAngle(i), P = (t: number, r: number, z: number) => at(a, t, r, z);
    const rad: Vec3 = [Math.cos(a), Math.sin(a), 0], tan: Vec3 = [-rad[1], rad[0], 0];
    // Node box.
    for (const t of lod === 2 ? [0] : [-NODE, NODE]) E.rod(crossM, P(t, RIM_R, -HW), P(t, RIM_R, HW), 0.36 * T, q);
    if (lod < 2) for (const e of [-1, 1]) E.rod(brace, P(-NODE * e, RIM_R, -HW), P(NODE * e, RIM_R, HW), 0.16 * T, q2);
    // Every bay braces the same way.
    E.rod(brace, P(NODE, RIM_R, -HW), at(a + STEP, -NODE, RIM_R, HW), 0.28 * T, q);

    // Cradle: a braced pyramid under each turning ring.
    const top = CAPSULE_R - 2.0 * cs, rz = RING * cs;
    if (lod === 2) {
      E.rod(cradle, P(0, RIM_R, 0), P(0, top + 0.6, 0), 1.1, 3);
      continue;
    }
    for (const s of [-1, 1]) {
      for (const e of [-1, 1]) {
        const foot = P(e * NODE, RIM_R + 0.2, s * HW), head = P(e * 0.7, top + 0.15, s * rz);
        E.rod(cradle, foot, head, 0.17 * T, q2);
        if (lod === 0 || e > 0) E.rod(cradle, foot, P(-e * 0.7, top + 0.15, -s * rz), 0.1 * T, q2);
        if (lod === 0) E.rod(cradle, foot, P(-e * 0.7, top + 0.15, s * rz), 0.1, 5);
      }
      if (lod === 0) {
        E.rod(cradle, P(-0.9, top + 0.15, s * rz), P(0.9, top + 0.15, s * rz), 0.16, 6);
        E.box(ladder, P(0, top - 0.1, s * rz), mul(tan, 0.5), mul(rad, 0.2), [0, 0, 0.3]);
        const c = P(0, CAPSULE_R, 0);
        E.lathe(ring, [[1.88, s * RING - 0.24], [2.04, s * RING - 0.17], [2.04, s * RING + 0.17], [1.88, s * RING + 0.24], [1.88, s * RING - 0.24]], 24, c[0], c[1]);
      }
    }
    E.rod(cradle, P(0, top + 0.1, -rz), P(0, top + 0.1, rz), 0.16 * T, q2);

    // Linear fixtures on the cross members and flood heads on the chords.
    const lw = 0.12 * T * (lod ? 1.8 : 1);
    for (const e of [-1, 1]) {
      E.rod(lamp, P(e * (NODE + 0.36 * T), RIM_R - 0.1, -1.6), P(e * (NODE + 0.36 * T), RIM_R - 0.1, 1.6), lw, 3);
    }
    if (lod === 0) {
      for (const s of [-1, 1]) {
        E.box(lamp, P(3.4, RIM_R - 0.05, s * (HW - 0.48)), mul(tan, 0.45), mul(rad, 0.2), [0, 0, 0.12]);
        for (const e of [-1, 1]) {
          // Cast node collars and spoke lugs.
          E.rod(chord, P(e * NODE - 0.6, RIM_R, s * HW), P(e * NODE + 0.6, RIM_R, s * HW), 0.5, 10);
          E.box(chord, P(e * NODE, RIM_R - 0.6, s * HW), mul(tan, 0.22), mul(rad, 0.25), [0, 0, 0.08]);
        }
        for (const k of [-1, 1]) {
          const [p0, p1] = fgSpoke(i, s, k);
          E.rod(ladder, lerp(p0, p1, 0), lerp(p0, p1, 0.03), 0.12, 5, 0.07);
          E.rod(ladder, lerp(p0, p1, 0.965), lerp(p0, p1, 1), 0.07, 5, 0.12);
        }
      }
    }
  }
  if (lod === 0) {
    for (const z of [-1.5, -0.9]) E.hoop(ladder, RIM_R + 0.35, z, 0.04, 3, 168);
    E.use(ladder);
    for (let k = 0; k < 720; k++) {
      const a = (k / 720) * TAU, n: Vec3 = [Math.cos(a), Math.sin(a), 0];
      const c: Vec3[] = [at(a, 0, RIM_R + 0.35, -0.9), at(a, 0.06, RIM_R + 0.35, -0.9), at(a, 0.06, RIM_R + 0.35, -1.5), at(a, 0, RIM_R + 0.35, -1.5)];
      E.quad(c[0], c[1], c[2], c[3], n); E.quad(c[0], c[1], c[2], c[3], mul(n, -1));
    }
  }
}

/** Capsule centred on the origin, long axis along z. */
export function fgCapsule(b: MeshBuilder) {
  const lod = b.lod, k = cabScale(lod), E = new Emit(b, k);
  const spec: SurfaceSpec = { color: 0x66727a, color2: 0x2c4650, roughness: 0.5, metalness: 0.2, variation: 0 };
  const body = surf('cab', lod, spec, k), cap = surf('cap', lod, spec, k);
  const R = 1.9, L = 3.5, seg = [24, 12, 8][lod];
  // Distant capsules are squarer, so their outline keeps its corners.
  const sq = lod === 0 ? 2 : 2.8;
  const sec = (t: number, r: number): Vec2 => {
    const c = Math.cos(t), s = Math.sin(t);
    return [r * Math.sign(c) * Math.abs(c) ** (2 / sq), r * Math.sign(s) * Math.abs(s) ** (2 / sq)];
  };
  const prof: Vec2[] = lod === 0 ? [[1.72, -L], [1.86, -L + 0.1], [R, -L + 0.35], [R, L - 0.35], [1.86, L - 0.1], [1.72, L]]
    : lod === 1 ? [[1.75, -L], [R, -L + 0.25], [R, L - 0.25], [1.75, L]] : [[R, -L], [R, L]];
  const rot = lod === 2 ? TAU / 16 : 0;
  const grow = lod === 2 ? 1.06 : 1;
  E.use(body);
  const rows = prof.map(([r, z], j) => {
    const a = prof[Math.max(0, j - 1)], c = prof[Math.min(prof.length - 1, j + 1)];
    const slope = (c[0] - a[0]) / (c[1] - a[1]);
    return Array.from({ length: seg + 1 }, (_, i) => {
      const t = rot + (i / seg) * TAU, [x, y] = sec(t, r * grow);
      return E.v([x, y, z], norm([Math.cos(t), Math.sin(t), -slope]));
    });
  });
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < seg; i++) {
    b.tri(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1]); b.tri(rows[j][i], rows[j + 1][i + 1], rows[j + 1][i]);
  }
  E.use(cap);
  for (const e of [-1, 1]) {
    const r = prof[0][0] * grow, n: Vec3 = [0, 0, e];
    for (let i = 0; i < seg; i++) {
      const [x0, y0] = sec(rot + (i / seg) * TAU, r), [x1, y1] = sec(rot + ((i + 1) / seg) * TAU, r);
      E.tri([0, 0, e * L], [x0, y0, e * L], [x1, y1, e * L], n);
    }
  }
  if (lod === 1) {
    // Raised turning rings.
    E.use(body);
    for (const s of [-1, 1]) for (let i = 0; i < seg; i++) {
      const t0 = (i / seg) * TAU, t1 = ((i + 1) / seg) * TAU;
      const [x0, y0] = sec(t0, R + 0.12), [x1, y1] = sec(t1, R + 0.12);
      const n0: Vec3 = [Math.cos(t0), Math.sin(t0), 0], n1: Vec3 = [Math.cos(t1), Math.sin(t1), 0];
      E.quad([x0, y0, s * RING - 0.2], [x1, y1, s * RING - 0.2], [x1, y1, s * RING + 0.2], [x0, y0, s * RING + 0.2], n0, [n0, n1, n1, n0]);
    }
  }
}

export const fgLift = (p: Vec3): Vec3 => [p[0], p[1] + HUB_Y, p[2]];
