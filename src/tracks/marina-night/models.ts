// Models of the temporary hardware seen around the Marina Bay night race.
// Every model is drawn in a Frame whose +z faces the track, at one of three levels of detail.
import { E, Frame, Geo, P, UP, add, cross, dot, len, lerp3, mat, mul, norm, rng, shade, sub, type Mat, type V3 } from '../../world/trackside/geo';
import { bevelBox } from '../../world/trackside/hero';

/** 0 far, 1 medium, 2 high. */
export type Level = 0 | 1 | 2;

export const M = {
  galv: mat(0xa3a7aa, { pat: P.metal, metal: 0.6, rough: 0.5 }),
  alu: mat(0xb0b3b6, { pat: P.metal, metal: 0.65, rough: 0.48 }),
  // Aluminium beside the floodlights, catching their spill.
  litAlu: mat(0xb8bcc0, { pat: P.metal, metal: 0.15, rough: 0.5, glow: 0.22, mode: E.always }),
  steel: mat(0x55595d, { pat: P.metal, metal: 0.5, rough: 0.55 }),
  iron: mat(0x2b2d2f, { pat: P.metal, metal: 0.4, rough: 0.6 }),
  black: mat(0x1e1e1f, { pat: P.rubber, rough: 0.85 }),
  conc: mat(0x9a968e, { pat: P.concrete, rough: 0.85 }),
  red: mat(0x9c3328, { pat: P.paint, rough: 0.5 }),
  rampRed: mat(0x8e3a30, { pat: P.rubber, rough: 0.8 }),
  orange: mat(0xb8622c, { pat: P.paint, rough: 0.55 }),
  white: mat(0xc4c2bc, { pat: P.paint, rough: 0.6 }),
  yellow: mat(0xb8973f, { pat: P.paint, rough: 0.6 }),
  cream: mat(0xb9ae94, { pat: P.paint, rough: 0.5 }),
  blue: mat(0x3d5878, { pat: P.paint, rough: 0.55 }),
  wood: mat(0x8a6c4c, { pat: P.wood, rough: 0.85 }),
  sack: mat(0x9a8e74, { pat: P.cloth, rough: 0.95 }),
  cloth: mat(0xc9c7c1, { pat: P.cloth, rough: 0.9 }),
  drape: mat(0x232426, { pat: P.cloth, rough: 0.95 }),
  bin: mat(0x4a3f5c, { pat: P.paint, rough: 0.6 }),
  genset: mat(0xa9aaa6, { pat: P.paint, rough: 0.6 }),
};
export const LAMP = 0xfff6ec, WARM = 0xffd9a8;
export const lit = (c: number, k: number) => mat(c, { glow: k, mode: E.night, rough: 0.4 });
const pick = <T>(l: Level, a: T, b: T, c: T) => (l === 0 ? a : l === 1 ? b : c);
const seg = (l: Level, n: number) => pick(l, Math.max(3, n >> 2), Math.max(4, n >> 1), n);

/** Flat polygon facing `n`. */
export function face(g: Geo, pts: V3[], n: V3, m: Mat, ao = 1) {
  const q = dot(cross(sub(pts[1]!, pts[0]!), sub(pts[2]!, pts[0]!)), n) < 0 ? [...pts].reverse() : pts;
  const t = norm(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : cross(UP, n)), b = cross(n, t), i0 = g.count;
  for (const p of q) g.vert(p, n, dot(p, t), dot(p, b), m, ao);
  for (let i = 1; i < q.length - 1; i++) g.tri(i0, i0 + i, i0 + i + 1);
}

/** Box standing on y. */
export function blk(g: Geo, l: Level, f: Frame, x: number, y: number, z: number, sx: number, sy: number, sz: number, m: Mat, r = 0.02, bottom = false) {
  if (l === 2) bevelBox(g, f, x, y + sy / 2, z, sx, sy, sz, m, r, bottom);
  else g.box(f, x, y + sy / 2, z, sx, sy, sz, m, bottom);
}
/** Darken a material and its glow together, for baked occlusion. */
const dim = (m: Mat, k: number): Mat => ({ ...m, c: mul(m.c, k), glow: m.glow * k });

/** Raised pad on a surface at z, facing +z, with no back face. */
function pad(g: Geo, f: Frame, x0: number, x1: number, y0: number, y1: number, z: number, d: number, m: Mat) {
  const Z = z + d, e = dim(m, 0.7);
  g.quad(f.p(x0, y0, Z), f.p(x1, y0, Z), f.p(x1, y1, Z), f.p(x0, y1, Z), m, undefined, 0.85);
  g.quad(f.p(x0, y1, Z), f.p(x1, y1, Z), f.p(x1, y1, z), f.p(x0, y1, z), m);
  g.quad(f.p(x0, y0, z), f.p(x1, y0, z), f.p(x1, y0, Z), f.p(x0, y0, Z), dim(m, 0.45));
  g.quad(f.p(x1, y0, Z), f.p(x1, y0, z), f.p(x1, y1, z), f.p(x1, y1, Z), e);
  g.quad(f.p(x0, y0, z), f.p(x0, y0, Z), f.p(x0, y1, Z), f.p(x0, y1, z), e);
}

/** Frame standing proud around an opening centred at (x, y), so what lies inside at z reads as recessed. */
function bezel(g: Geo, f: Frame, x: number, y: number, z: number, w: number, h: number, t: number, d: number, m: Mat) {
  const a = x - w / 2, b = x + w / 2, c = y - h / 2, e = y + h / 2;
  pad(g, f, a - t, b + t, e, e + t, z, d, m); pad(g, f, a - t, b + t, c - t, c, z, d, m);
  pad(g, f, a - t, a, c, e, z, d, m); pad(g, f, b, b + t, c, e, z, d, m);
}

/** Shadow falling down a surface below y. */
const cast = (g: Geo, f: Frame, x0: number, x1: number, y: number, h: number, z: number, m: Mat) =>
  sheet(g, 1, 1, (u, v) => f.p(x0 + (x1 - x0) * u, y - h + h * v, z), (_u, v) => dim(m, 1 - 0.6 * v), false, (_u, v) => 1 - 0.5 * v);

const rod = (g: Geo, l: Level, f: Frame, a: V3, b: V3, r: number, m: Mat, n = 8) => g.tube(f.p(...a), f.p(...b), r, r, m, seg(l, n));

/** Profile in (z, y), clockwise from the back foot over the top, run along x. */
function prism(g: Geo, f: Frame, x0: number, x1: number, prof: [number, number][], m: Mat | Mat[], caps = true) {
  const at = (k: number) => (Array.isArray(m) ? m[Math.min(k, m.length - 1)]! : m);
  for (let k = 0; k < prof.length - 1; k++) {
    const [z0, y0] = prof[k]!, [z1, y1] = prof[k + 1]!;
    const n = f.d(0, z1 - z0, -(y1 - y0));
    face(g, [f.p(x0, y0, z0), f.p(x1, y0, z0), f.p(x1, y1, z1), f.p(x0, y1, z1)], n, at(k));
  }
  if (caps) for (const [x, s] of [[x0, -1], [x1, 1]] as const) face(g, prof.map(([z, y]) => f.p(x, y, z)), f.d(s, 0, 0), at(0), 0.85);
}

/** Smooth grid surface; `fn` returns a world point. */
function sheet(g: Geo, nu: number, nv: number, fn: (u: number, v: number) => V3, m: Mat | ((u: number, v: number) => Mat), two = false, ao: (u: number, v: number) => number = () => 1, size: [number, number] = [1, 1]) {
  for (const s of two ? [1, -1] : [1]) {
    const base = g.count;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, e = 0.02;
      const du = sub(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v)), dv = sub(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)));
      g.vert(fn(u, v), mul(norm(cross(du, dv)), s), u * size[0], v * size[1], typeof m === 'function' ? m(u, v) : m, ao(u, v));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const k = base + j * (nu + 1) + i, w = nu + 1;
      if (s > 0) g.idx.push(k, k + 1, k + w + 1, k, k + w + 1, k + w); else g.idx.push(k, k + w + 1, k + 1, k, k + w, k + w + 1);
    }
  }
}

// ---------- lighting ----------

/** Four-chord aluminium truss between two world points. */
export function truss(g: Geo, l: Level, a: V3, b: V3, size = 0.5, m: Mat = M.alu) {
  const f = Frame.along(a, sub(b, a), Math.abs(norm(sub(b, a))[1]) > 0.95 ? [1, 0, 0] : UP), L = len(sub(b, a)), h = size / 2;
  if (l === 0) {
    for (const y of [-h, h]) g.tube(f.p(0, y, 0), f.p(0, y, -L), 0.07, 0.07, m, 3);
    const n = Math.max(1, Math.round(L / 4));
    for (let i = 0; i < n; i++) {
      const z0 = (-i / n) * L, z1 = (-(i + 1) / n) * L, y = i % 2 ? h : -h;
      g.quad2(f.p(0, y, z0), f.p(0, y, z0 - 0.4), f.p(0, -y, z1), f.p(0, -y, z1 + 0.4), m);
    }
    return;
  }
  const cs: [number, number][] = [[h, h], [-h, h], [-h, -h], [h, -h]];
  // Lower chords sit beside the lamps; upper chords and bracing fall into shade.
  const low = m.glow ? { ...m, glow: m.glow * 1.35 } : m, high = m.glow ? { ...dim(m, 0.75), glow: m.glow * 0.55 } : dim(m, 0.8), web = { ...dim(m, 0.8), glow: m.glow * 0.8 };
  for (const [x, y] of cs) g.tube(f.p(x, y, 0), f.p(x, y, -L), l === 2 ? 0.035 : 0.045, l === 2 ? 0.035 : 0.045, y < 0 ? low : high, l === 2 ? 6 : 3);
  const n = Math.max(1, Math.round(L / (l === 2 ? size * 1.8 : size * 4)));
  for (let i = 0; i < n; i++) {
    const z0 = (-i / n) * L, z1 = (-(i + 1) / n) * L;
    for (let k = 0; k < 4; k++) {
      if (k === 0 || (k === 2 && l < 2)) continue;
      const [x0, y0] = cs[k]!, [x1, y1] = cs[(k + 1) % 4]!;
      const A = f.p(x0, y0, i % 2 ? z1 : z0), B = f.p(x1, y1, i % 2 ? z0 : z1);
      if (l === 2) g.tube(A, B, 0.02, 0.02, web, 3);
      else g.quad2(A, add(A, f.z, -0.08), add(B, f.z, -0.08), B, web);
    }
  }
  if (l === 2) for (let d = 4; d < L - 1; d += 4) for (const [x, y] of cs) g.tube(f.p(x, y, -d + 0.06), f.p(x, y, -d - 0.06), 0.05, 0.05, M.steel, 6);
}

/** LED floodlight hung below `f`, aimed along +z and downward. */
export function flood(g: Geo, l: Level, f: Frame, tilt = 0.75, k = 16) {
  const h = f.child(0, -0.42, 0.1).pitch(tilt), lens = lit(LAMP, k);
  if (l === 0) {
    g.quad(h.p(-0.3, -0.24, 0.09), h.p(0.3, -0.24, 0.09), h.p(0.3, 0.24, 0.09), h.p(-0.3, 0.24, 0.09), lens);
    g.quad(h.p(0.3, -0.24, -0.05), h.p(-0.3, -0.24, -0.05), h.p(-0.3, 0.24, -0.05), h.p(0.3, 0.24, -0.05), M.iron);
    return;
  }
  if (l < 2) {
    g.box(h, 0, 0, 0, 0.62, 0.5, 0.14, M.iron, true);
    for (const x of [-0.14, 0.14]) g.quad(h.p(x - 0.12, -0.2, 0.08), h.p(x + 0.12, -0.2, 0.08), h.p(x + 0.12, 0.2, 0.08), h.p(x - 0.12, 0.2, 0.08), lens);
    // Visor over the lens.
    g.quad2(h.p(-0.31, 0.25, 0.07), h.p(0.31, 0.25, 0.07), h.p(0.31, 0.22, 0.24), h.p(-0.31, 0.22, 0.24), M.steel);
    return;
  }
  blk(g, l, h, 0, -0.26, -0.04, 0.64, 0.52, 0.12, M.iron, 0.025, true);
  for (const x of [-0.15, 0.15]) g.quad(h.p(x - 0.13, -0.21, 0.03), h.p(x + 0.13, -0.21, 0.03), h.p(x + 0.13, 0.21, 0.03), h.p(x - 0.13, 0.21, 0.03), lens);
  // Yoke.
  for (const x of [-0.35, 0.35]) g.box(f, x, -0.3, 0.1, 0.02, 0.3, 0.06, M.steel, true);
  g.box(f, 0, -0.15, 0.1, 0.72, 0.03, 0.06, M.steel, true);
  g.tube(f.p(0, -0.15, 0.1), f.p(0, 0.05, 0), 0.025, 0.025, M.steel, 4);
  if (l === 2) {
    for (let i = 0; i < 5; i++) g.box(h, 0, -0.2 + i * 0.1, -0.13, 0.56, 0.02, 0.07, M.steel, true);
    g.box(h, 0, 0.27, 0.1, 0.64, 0.015, 0.18, M.iron, true);
    bezel(g, h, 0, 0, 0.02, 0.58, 0.44, 0.03, 0.05, M.steel);
  }
}

const HAZARD = mat(0xc8a030, { pat: P.hazard, rough: 0.6, c2: 0x202020 });

/** Square steel lighting pylon on a wide flat base plate edged with red ramps. `foot` is local y of the ground. */
export function pylon(g: Geo, l: Level, f: Frame, top: number, foot = 0, plate = true, col: Mat = M.galv) {
  const b = foot + 0.06, H = top + 2.2 - b;
  if (plate) {
    g.box(f, 0, foot - 0.12, -0.1, 1.7, 0.36, 1.5, M.galv);
    if (l > 0) {
      // Red edge ramps on the walking sides.
      prism(g, f.child(0, foot, -0.85, Math.PI), -0.85, 0.85, [[0, 0], [0, 0.06], [0.3, 0]], M.rampRed);
      for (const s of [-1, 1]) prism(g, f.child(s * 0.85, foot, -0.1, (s * Math.PI) / 2), -0.75, 0.75, [[0, 0], [0, 0.06], [0.3, 0]], M.rampRed);
    }
  } else g.box(f, 0, foot - 0.2, 0, 0.9, 0.52, 0.9, M.galv);
  blk(g, l, f, 0, b, 0, 0.3, H, 0.3, col, 0.02);
  // Saddle carrying the truss toward the track.
  g.box(f, 0, top - 0.36, 0.35, 0.3, 0.16, 1.0, M.galv, true);
  if (l === 0) return;
  g.box(f, 0, b + 0.02, 0, 0.62, 0.04, 0.62, M.galv);
  // Bolted splice flanges where the column sections meet, and a painted collar at eye height.
  for (const y of [b + 3.6, b + 7.4]) if (y < top - 2) { g.box(f, 0, y, 0, 0.42, 0.07, 0.42, M.steel, true); if (l === 2) for (const x of [-0.18, 0.18]) for (const z of [-0.18, 0.18]) g.tube(f.p(x, y - 0.06, z), f.p(x, y + 0.06, z), 0.015, 0.015, M.iron, 4, true); }
  if (plate) {
    g.box(f, 0, b + 1.0, 0, 0.34, 1.0, 0.34, HAZARD, true);
    // Ballast blocks clamping the plate.
    for (const s of [-1, 1]) { blk(g, l, f, s * 0.6, b, -0.4, 0.4, 0.24, 0.8, shade(M.conc, s > 0 ? 1 : 0.9), 0.04); g.box(f, s * 0.6, b + 0.25, -0.4, 0.42, 0.02, 0.06, M.iron); }
  }
  g.box(f, 0, top + 2.22, 0, 0.38, 0.05, 0.38, M.steel, true);
  for (let i = 0; i < 4; i++) {
    const q = f.child(0, b, 0, (i * Math.PI) / 2);
    prism(g, q.child(0, 0.04, 0, Math.PI / 2), -0.015, 0.015, [[0.15, 0], [0.15, 0.4], [0.3, 0]], dim(M.galv, 0.85));
    if (l === 2) for (const z of [-0.2, 0.2]) g.tube(q.p(0.26, 0.04, z), q.p(0.26, 0.09, z), 0.022, 0.022, M.iron, 6, true);
  }
  rod(g, l, f, [0, top - 1.6, 0.1], [0, top - 0.4, 0.8], 0.04, M.galv, 6);
  for (const y of [top - 0.36, top + 0.1]) g.box(f, 0, y, 0, 0.36, 0.16, 0.36, M.steel);
  // Junction box and feeder cables strapped up the back.
  blk(g, l, f, 0, b + 1.1, -0.26, 0.36, 0.5, 0.18, M.white, 0.015, true);
  const jb = f.child(0, b + 1.1, -0.35, Math.PI);
  g.box(f, 0, b + 1.62, -0.28, 0.42, 0.04, 0.26, M.steel, true);
  if (l === 2) { pad(g, jb, -0.15, 0.15, 0.04, 0.46, 0, 0.015, shade(M.white, 0.9)); pad(g, jb, 0.09, 0.12, 0.2, 0.3, 0.015, 0.02, M.iron); }
  for (const x of l === 2 ? [-0.06, 0.06] : [0]) g.sweepTube([f.p(x, foot + 0.02, -1.4), f.p(x, foot + 0.03, -1.1), f.p(x, b + 0.03, -0.8), f.p(x, b + 0.1, -0.3), f.p(x, b + 0.4, -0.18), f.p(x, top - 0.5, -0.18), f.p(x, top - 0.2, 0.4)], 0.022, M.black, 4);
  if (l === 2) for (let y = b + 2.5; y < top - 1; y += 2) g.box(f, 0, y, 0, 0.32, 0.04, 0.36, M.iron);
}

/** PA loudspeaker and camera clamped to a pylon. */
export function pylonKit(g: Geo, l: Level, f: Frame, y: number, cam: boolean) {
  if (l === 0) return;
  if (cam) {
    rod(g, l, f, [0, y, 0], [0.9, y, 0.3], 0.03, M.galv, 6);
    const c = f.child(0.9, y - 0.2, 0.3, 0.9).pitch(0.3);
    blk(g, l, c, 0, -0.08, 0, 0.16, 0.16, 0.4, M.white, 0.02, true);
    g.tube(c.p(0, 0, 0.2), c.p(0, 0, 0.24), 0.06, 0.06, M.iron, 8, true);
    return;
  }
  for (const s of [-1, 1]) {
    const c = f.child(s * 0.45, y, -0.1, s * 1.9).pitch(0.25);
    blk(g, l, c, 0, -0.35, 0, 0.42, 0.7, 0.36, M.iron, 0.03, true);
    g.quad(c.p(-0.17, -0.3, 0.185), c.p(0.17, -0.3, 0.185), c.p(0.17, 0.3, 0.185), c.p(-0.17, 0.3, 0.185), shade(M.steel, 0.6));
    if (l === 2) bezel(g, c, 0, 0, 0.18, 0.34, 0.6, 0.04, 0.04, M.black);
  }
  g.box(f, 0, y, -0.1, 0.9, 0.06, 0.08, M.steel, true);
}

// ---------- small clutter ----------

export function extinguisher(g: Geo, l: Level, f: Frame, x: number, y: number, z: number, foam = false) {
  if (l === 0) { g.tube(f.p(x, y, z), f.p(x, y + 0.55, z), 0.1, 0.1, M.red, 4, true); return; }
  const n = seg(l, 12);
  g.lathe(f, x, y, z, l === 2 ? [[0.085, 0], [0.095, 0.03], [0.095, 0.44], [0.075, 0.5], [0.03, 0.54]] : [[0.095, 0], [0.095, 0.45], [0.03, 0.54]], M.red, n);
  g.lathe(f, x, y, z, [[0.098, 0.3], [0.098, 0.38]], foam ? M.cream : M.blue, n);
  g.tube(f.p(x, y + 0.54, z), f.p(x, y + 0.6, z), 0.022, 0.022, M.galv, 6, true);
  g.box(f, x + 0.03, y + 0.61, z, 0.13, 0.025, 0.03, M.iron, true);
  if (l === 2) g.sweepTube([f.p(x - 0.02, y + 0.57, z), f.p(x - 0.12, y + 0.52, z), f.p(x - 0.125, y + 0.22, z)], 0.012, M.black, 4);
}

/** Steel rack holding a marshal post's extinguishers. */
export function extinguisherRack(g: Geo, l: Level, f: Frame, n = 4) {
  const w = n * 0.28 + 0.1;
  if (l === 0) { g.box(f, 0, 0.5, 0, w, 0.55, 0.2, M.red); g.box(f, 0, 0.12, 0, w, 0.24, 0.3, M.steel); return; }
  blk(g, l, f, 0, 0.2, 0, w, 0.04, 0.32, M.steel, 0.012, true);
  for (const s of [-1, 1]) { rod(g, l, f, [s * w / 2, 0, -0.15], [s * w / 2, 1.0, -0.15], 0.02, M.steel, 6); rod(g, l, f, [s * w / 2, 0, 0.15], [s * w / 2, 0.22, 0.15], 0.02, M.steel, 6); }
  rod(g, l, f, [-w / 2, 0.65, -0.15], [w / 2, 0.65, -0.15], 0.015, M.steel, 6);
  for (let i = 0; i < n; i++) extinguisher(g, l, f, (i - (n - 1) / 2) * 0.28, 0.24, 0, i % 2 === 1);
}

export function icebox(g: Geo, l: Level, f: Frame) {
  blk(g, l, f, 0, 0, 0, 0.7, 0.38, 0.4, M.blue, 0.03);
  blk(g, l, f, 0, 0.38, 0, 0.72, 0.08, 0.42, M.white, 0.025);
  if (l === 2) for (const s of [-1, 1]) g.box(f, s * 0.37, 0.3, 0, 0.03, 0.04, 0.2, M.white, true);
}

/** Bucket of rolled signal flags and a pair of brooms. */
export function flagStand(g: Geo, l: Level, f: Frame) {
  if (l === 0) return;
  g.lathe(f, 0, 0, 0, [[0.13, 0], [0.16, 0.4], [0.14, 0.4], [0.12, 0.1]], M.iron, seg(l, 10));
  [0xb8a03a, 0x4c7a52, 0x3d5878, 0x9c3328, 0xc4c2bc].slice(0, l === 2 ? 5 : 3).forEach((c, i) => {
    const a = i * 1.3, t: V3 = [Math.cos(a) * 0.16, 1.25 + (i % 2) * 0.08, Math.sin(a) * 0.16];
    rod(g, l, f, [0, 0.1, 0], t, 0.012, M.wood, 4);
    g.tube(f.p(t[0] * 0.7, t[1] * 0.72, t[2] * 0.7), f.p(...t), 0.035, 0.04, mat(c, { pat: P.cloth, rough: 0.9 }), 5, true);
  });
  for (const x of [0.45, 0.75]) {
    blk(g, l, f, x, 0, 0, 0.4, 0.08, 0.08, M.black, 0.012);
    g.box(f, x, 0.1, 0, 0.4, 0.04, 0.07, M.wood);
    rod(g, l, f, [x, 0.12, 0], [x + 0.05, 1.45, -0.3], 0.015, M.wood, 5);
  }
}

/** Cable protector with sloped sides, running along x. */
export function cableRamp(g: Geo, l: Level, f: Frame, n = 2, lid: Mat = M.rampRed) {
  const prof: [number, number][] = [[-0.28, 0], [-0.1, 0.07], [0.1, 0.07], [0.28, 0]];
  for (let i = 0; i < n; i++) {
    const x = (i - n / 2) * 1.0;
    prism(g, f, x + 0.005, x + 0.995, prof, [M.black, lid, M.black], l > 0);
    if (l === 2) for (let k = 1; k < 6; k++) for (const s of [-1, 1]) {
      const u = x + k / 6;
      face(g, [f.p(u, 0.012, s * 0.26), f.p(u + 0.03, 0.012, s * 0.26), f.p(u + 0.03, 0.072, s * 0.11), f.p(u, 0.072, s * 0.11)], f.d(0, 1, s * 0.4), shade(M.black, 1.8));
    }
  }
}

/** Bundle of thin power cables lying loosely on the ground. */
export function cables(g: Geo, l: Level, pts: V3[], n = 3, slack = 0.12) {
  if (pts.length < 2 || l === 0) return;
  // Catmull-Rom through the given points.
  const path: V3[] = [], N = pts.length, step = l === 2 ? 0.35 : 0.7;
  for (let i = 0; i < N - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(N - 1, i + 2)]!;
    const k = Math.max(1, Math.ceil(len(sub(p2, p1)) / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      path.push([0, 1, 2].map((a) => 0.5 * (2 * p1[a]! + (p2[a]! - p0[a]!) * t + (2 * p0[a]! - 5 * p1[a]! + 4 * p2[a]! - p3[a]!) * t * t + (3 * p1[a]! - p0[a]! - 3 * p2[a]! + p3[a]!) * t * t * t)) as V3);
    }
  }
  path.push(pts[N - 1]!);
  const cnt = l === 2 ? n : Math.min(2, n), r = 0.016;
  for (let c = 0; c < cnt; c++) {
    let d0 = 0;
    g.sweepTube(path.map((p, i) => {
      if (i) d0 += len(sub(p, path[i - 1]!));
      const d = norm(sub(path[Math.min(path.length - 1, i + 1)]!, path[Math.max(0, i - 1)]!)), ends = Math.sin((Math.PI * i) / (path.length - 1));
      const o = (c - (cnt - 1) / 2) * 0.045 + ends * slack * (Math.sin(d0 * 1.3 + c * 0.7) + 0.5 * Math.sin(d0 * 3.1 + c * 2.3));
      return [p[0] - d[2] * o, p[1] + r, p[2] + d[0] * o] as V3;
    }), r, M.black, l === 2 ? 5 : 3);
  }
}

const SOCKET_RED = mat(0xc8201c, { rough: 0.45 }), SOCKET_BLUE = mat(0x1c50c0, { rough: 0.45 });

/** Event distribution cabinet on a tubular skid frame, with rows of industrial sockets facing +z. */
export function distro(g: Geo, l: Level, f: Frame) {
  const y0 = 0.42, H = 0.85, w = 0.34, d = 0.2;
  blk(g, l, f, 0, y0, 0, w * 2, H, d * 2, M.genset, 0.02, true);
  g.quad(f.p(-w + 0.04, y0 + 0.04, d + 0.004), f.p(w - 0.04, y0 + 0.04, d + 0.004), f.p(w - 0.04, y0 + H - 0.04, d + 0.004), f.p(-w + 0.04, y0 + H - 0.04, d + 0.004), M.iron, undefined, 0.6);
  if (l === 0) { g.box(f, 0, y0 / 2, 0, w * 2, y0, d * 2, M.galv); return; }
  // The socket panel sits inside a deep rim, under a rain hood, with pressed ribs on the sides.
  bezel(g, f, 0, y0 + H / 2, d, w * 2 - 0.08, H - 0.08, 0.04, 0.06, M.genset);
  g.box(f, 0, y0 + H + 0.01, d + 0.08, w * 2 + 0.06, 0.03, 0.12, M.steel, true);
  for (const s of [-1, 1]) {
    const k = f.child(s * w, 0, 0, (s * Math.PI) / 2);
    for (let i = 0; i < (l === 2 ? 4 : 2); i++) pad(g, k, -0.14, 0.14, y0 + 0.15 + i * (l === 2 ? 0.16 : 0.4), y0 + 0.21 + i * (l === 2 ? 0.16 : 0.4), 0, 0.015, shade(M.genset, 0.85));
    g.box(k, 0, y0 + H - 0.08, 0.03, 0.2, 0.03, 0.06, M.black, true);
  }
  blk(g, l, f, 0, y0 + H, 0.02, w * 2 + 0.06, 0.03, d * 2 + 0.08, M.genset, 0.01, true);
  // Skid frame: two side loops joined by cross bars.
  for (const x of [-w, w]) g.sweepTube([f.p(x, 0.03, 0.3), f.p(x, 0.03, -0.3), f.p(x, y0, -d), f.p(x, y0, d), f.p(x, 0.03, 0.3)], 0.028, M.galv, seg(l, 6));
  for (const z of [-0.3, 0.3]) rod(g, l, f, [-w, 0.03, z], [w, 0.03, z], 0.026, M.galv, 6);
  rod(g, l, f, [-w, y0 - 0.02, 0], [w, y0 - 0.02, 0], 0.026, M.galv, 6);
  const rows: [number, number, number, Mat][] = [[1.08, 5, 0.032, SOCKET_BLUE], [0.92, 4, 0.045, SOCKET_RED], [0.74, 4, 0.045, SOCKET_RED], [0.56, 2, 0.075, SOCKET_RED]];
  for (const [y, n, r, m] of l === 2 ? rows : rows.slice(1)) for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * (0.5 / n);
    if (l === 2) g.box(f, x, y, d + 0.012, r * 2.3, r * 2.3, 0.016, M.white);
    g.tube(f.p(x, y, d), f.p(x, y - 0.02, d + 0.07), r, r, m, seg(l, 10), true);
    // Leads plugged into the lower sockets drop to the ground.
    if (y < 0.8 && (l === 2 || y < 0.6)) g.sweepTube([f.p(x, y - 0.02, d + 0.06), f.p(x, y - 0.06, d + 0.16), f.p(x * 0.9, 0.25, d + 0.24), f.p(x * 0.4, 0.03, d + 0.3), f.p(x * 0.2, 0.018, 0.56)], 0.017, M.black, l === 2 ? 5 : 3);
  }
  g.tube(f.p(0, 1.18, d), f.p(0, 1.18, d + 0.04), 0.03, 0.03, SOCKET_RED, 8, true);
  g.quad(f.p(0.2, 1.17, d + 0.01), f.p(0.24, 1.17, d + 0.01), f.p(0.24, 1.2, d + 0.01), f.p(0.2, 1.2, d + 0.01), lit(0x6fcf8a, 1.2));
  // Warning label on the back.
  face(g, [f.p(-0.12, 0.9, -d - 0.004), f.p(0.12, 0.9, -d - 0.004), f.p(0, 1.1, -d - 0.004)], f.d(0, 0, -1), M.yellow);
}

/** Work light on a short mast clamped to a container corner: two lamps on a crossbar, aimed along +z. */
export function workLight(g: Geo, l: Level, f: Frame, H: number) {
  rod(g, l, f, [0, 1.6, 0], [0, H, 0], 0.045, M.galv, 8);
  rod(g, l, f, [-0.75, H, 0], [0.75, H, 0], 0.03, M.galv, 6);
  for (const x of [-0.4, 0.4]) flood(g, l, f.child(x, H, 0), 0.6, 8);
  if (l === 0) return;
  for (const y of [1.8, 2.4]) g.box(f, 0, y, -0.06, 0.16, 0.1, 0.14, M.iron, true);
  g.box(f, 0, 1.45, 0.04, 0.2, 0.26, 0.12, M.yellow, true);
  rod(g, l, f, [0.06, 1.6, 0.03], [0.06, H - 0.05, 0.03], 0.012, M.black, 4);
}

/** Timber cable drum lying on its side. */
export function drum(g: Geo, l: Level, f: Frame) {
  const n = seg(l, 16);
  for (const x of [-0.35, 0.35]) g.tube(f.p(x - 0.03, 0.6, 0), f.p(x + 0.03, 0.6, 0), 0.6, 0.6, M.wood, n, true);
  g.tube(f.p(-0.32, 0.6, 0), f.p(0.32, 0.6, 0), 0.42, 0.42, M.black, n);
  if (l === 2) {
    for (let i = 0; i < 6; i++) g.tube(f.p(-0.28 + i * 0.1, 0.6, 0), f.p(-0.24 + i * 0.1, 0.6, 0), 0.44, 0.44, M.black, n);
    for (const x of [-0.39, 0.39]) g.tube(f.p(x, 0.6, 0), f.p(x * 1.03, 0.6, 0), 0.12, 0.12, M.steel, 8, true);
  }
}

/** Interlocking galvanised crowd barrier, 2 m by 1.2 m. */
export function barricade(g: Geo, l: Level, f: Frame, w = 2) {
  const h = w / 2 - 0.04, r = 0.022;
  if (l === 0) { rod(g, l, f, [-h, 1.18, 0], [h, 1.18, 0], 0.03, M.galv); return; }
  g.sweepTube([f.p(-h, 0.02, 0), f.p(-h, 1.1, 0), f.p(-h + 0.08, 1.18, 0), f.p(h - 0.08, 1.18, 0), f.p(h, 1.1, 0), f.p(h, 0.02, 0)], r, M.galv, l === 2 ? 6 : 4);
  rod(g, l, f, [-h, 0.25, 0], [h, 0.25, 0], 0.018, M.galv, 6);
  for (const x of [-h, h]) {
    g.sweepTube([f.p(x, 0.01, -0.32), f.p(x, 0.12, -0.15), f.p(x, 0.12, 0.15), f.p(x, 0.01, 0.32)], 0.018, M.galv, 4);
  }
  const n = Math.round(w / (l === 2 ? 0.14 : 0.28));
  for (let i = 1; i < n; i++) {
    const x = -h + (2 * h * i) / n;
    if (l === 2) g.tube(f.p(x, 0.25, 0), f.p(x, 1.18, 0), 0.01, 0.01, M.galv, 3);
    else g.quad2(f.p(x - 0.012, 0.25, 0), f.p(x + 0.012, 0.25, 0), f.p(x + 0.012, 1.18, 0), f.p(x - 0.012, 1.18, 0), M.galv);
  }
}

/** Flattened, slumping sack with pinched corners. */
export function sandbag(g: Geo, l: Level, c: V3, yaw: number, k = 1) {
  if (l === 0) return;
  const f = Frame.at(c, yaw), m = shade(M.sack, k), A = 0.32, B = 0.2;
  const pt = (u: number, v: number): V3 => {
    const x = u * 2 - 1, z = v * 2 - 1, e = Math.max(0, (1 - x ** 4) * (1 - z ** 4));
    const pinch = 1 - 0.12 * (1 - Math.abs(x * z));
    const crease = 1 + 0.18 * Math.sin(x * 7 + z * 2 + yaw * 3) - 0.2 * Math.exp(-x * x * 12);
    return f.p(x * A * pinch, 0.01 + 0.13 * Math.sqrt(e) * crease, z * B * pinch);
  };
  const tone = (u: number, v: number) => 0.55 + 0.45 * Math.sqrt(Math.max(0, Math.sin(Math.PI * u) * Math.sin(Math.PI * v))) * (0.9 + 0.1 * Math.sin(u * 14 + yaw * 3));
  sheet(g, l === 2 ? 12 : 6, l === 2 ? 8 : 4, (u, v) => pt(u, 1 - v), (u, v) => shade(m, tone(u, v)), false, tone);
  // Tied neck.
  if (l === 2) g.tube(f.p(A * 0.9, 0.05, 0), f.p(A + 0.08, 0.06, 0.03), 0.04, 0.05, shade(m, 0.8), 6, true);
}

export function cone(g: Geo, l: Level, f: Frame) {
  const n = seg(l, 12);
  if (l > 0) blk(g, l, f, 0, 0, 0, 0.38, 0.035, 0.38, M.black, 0.012);
  const r = (y: number) => 0.14 - (0.105 * y) / 0.7;
  const bands: [number, number, Mat][] = l === 0 ? [[0, 0.7, M.orange]] : [[0.03, 0.36, M.orange], [0.36, 0.52, M.white], [0.52, 0.7, M.orange]];
  for (const [a, b, m] of bands) g.tube(f.p(0, a, 0), f.p(0, b, 0), r(a), r(b), m, n, b === 0.7);
}

/** Round recycling bin with a domed steel cap and a side opening. */
export function bin(g: Geo, l: Level, f: Frame) {
  const n = seg(l, 16);
  if (l === 0) { g.tube(f.o, f.p(0, 0.95, 0), 0.25, 0.25, M.bin, 5, true); return; }
  g.lathe(f, 0, 0, 0, [[0.2, 0], [0.2, 0.05]], M.iron, n);
  g.lathe(f, 0, 0.05, 0, [[0.25, 0], [0.25, 0.6]], M.bin, n);
  g.lathe(f, 0, 0.65, 0, [[0.22, 0], [0.22, 0.2]], shade(M.black, 0.5), n);
  for (const s of [-1, 1]) g.box(f, s * 0.22, 0.75, 0, 0.06, 0.2, 0.24, M.bin);
  g.lathe(f, 0, 0.85, 0, [[0.26, 0], [0.26, 0.05], [0.18, 0.11], [0.01, 0.13]], M.galv, n);
  if (l === 2) g.quad(f.p(-0.04, 0.2, 0.256), f.p(0.04, 0.2, 0.256), f.p(0.04, 0.55, 0.256), f.p(-0.04, 0.55, 0.256), M.white);
}

/** Small A-frame notice board. */
export function aFrame(g: Geo, l: Level, f: Frame) {
  for (const s of [-1, 1]) {
    const q = [f.p(-0.3, 0.15, s * 0.25), f.p(0.3, 0.15, s * 0.25), f.p(0.3, 1.0, s * 0.02), f.p(-0.3, 1.0, s * 0.02)];
    face(g, q, f.d(0, 0.27, s), M.white);
    if (l > 0) {
      face(g, q, f.d(0, -0.27, -s), M.steel);
      face(g, [f.p(-0.3, 0.78, s * 0.085), f.p(0.3, 0.78, s * 0.085), f.p(0.3, 0.95, s * 0.04), f.p(-0.3, 0.95, s * 0.04)], f.d(0, 0.27, s), M.red);
      for (const x of [-0.3, 0.3]) rod(g, l, f, [x, 0, s * 0.29], [x, 1.02, 0], 0.015, M.galv, 4);
      if (l === 2) for (let i = 0; i < 3; i++) { const y = 0.35 + i * 0.12, z = (yy: number) => s * (0.25 - ((yy - 0.15) / 0.85) * 0.23 + 0.006); face(g, [f.p(-0.2, y, z(y)), f.p(0.2 - i * 0.08, y, z(y)), f.p(0.2 - i * 0.08, y + 0.04, z(y + 0.04)), f.p(-0.2, y + 0.04, z(y + 0.04))], f.d(0, 0.27, s), M.iron); }
    }
  }
}

// ---------- larger event structures ----------

/** One face of an enclosure: a skin with openings cut `depth` deep. `f` sits on the outer skin, +z outward. */
function skin(g: Geo, f: Frame, hw: number, y0: number, y1: number, holes: [number, number, number, number][], depth: number, m: Mat) {
  const q = (x0: number, x1: number, a: number, b: number, z = 0, mm = m) => { if (x1 - x0 > 1e-3 && b - a > 1e-3) g.quad(f.p(x0, a, z), f.p(x1, a, z), f.p(x1, b, z), f.p(x0, b, z), mm); };
  let x = -hw;
  for (const [a, b, c, d] of holes) {
    q(x, a, y0, y1); q(a, b, y0, c); q(a, b, d, y1); x = b;
    const e = shade(m, 0.6), z = -depth;
    face(g, [f.p(a, c, 0), f.p(a, c, z), f.p(a, d, z), f.p(a, d, 0)], f.d(1, 0, 0), e, 0.7);
    face(g, [f.p(b, c, 0), f.p(b, c, z), f.p(b, d, z), f.p(b, d, 0)], f.d(-1, 0, 0), e, 0.7);
    face(g, [f.p(a, c, 0), f.p(b, c, 0), f.p(b, c, z), f.p(a, c, z)], UP, e, 0.8);
    face(g, [f.p(a, d, 0), f.p(b, d, 0), f.p(b, d, z), f.p(a, d, z)], [0, -1, 0], e, 0.6);
    q(a, b, c, d, z, shade(M.iron, 0.6));
  }
  q(x, hw, y0, y1);
}

/** Containerised generator set: 6 m enclosure with recessed doors and louvres, a radiator end and a cable end. */
export function genset(g: Geo, l: Level, f: Frame) {
  const W = 6.06, H = 2.6, D = 2.44;
  blk(g, l, f, 0, 0, 0, W, 0.18, D, M.iron, 0.02);
  g.tube(f.p(-1.6, H, 0.3), f.p(-1.6, H + 0.9, 0.3), 0.16, 0.16, M.steel, seg(l, 10), true);
  if (l === 0) {
    g.box(f, 0, (H + 0.18) / 2, 0, W - 0.1, H - 0.18, D - 0.1, M.genset);
    for (const s of [1, -1]) {
      const z = s * (D / 2 - 0.04);
      face(g, [f.p(-2.7, 0.6, z), f.p(-1.1, 0.6, z), f.p(-1.1, 2.2, z), f.p(-2.7, 2.2, z)], f.d(0, 0, s), shade(M.iron, 0.7));
      face(g, [f.p(-2.98, 2.25, z), f.p(2.98, 2.25, z), f.p(2.98, 2.42, z), f.p(-2.98, 2.42, z)], f.d(0, 0, s), M.orange);
    }
    return;
  }
  const hx = W / 2 - 0.05, hz = D / 2 - 0.05, dep = 0.12, door = { ...shade(M.genset, 0.9), rough: 0.45 };
  face(g, [f.p(-hx, H, hz), f.p(hx, H, hz), f.p(hx, H, -hz), f.p(-hx, H, -hz)], UP, M.genset);
  const louvre = (k: Frame, a: number, b: number, c: number, d: number) => {
    const n = Math.round((d - c) / (l === 2 ? 0.11 : 0.22));
    for (let i = 0; i < n; i++) { const y = c + ((d - c) * i) / n, t = (d - c) / n; face(g, [k.p(a, y, -0.01), k.p(b, y, -0.01), k.p(b, y + t * 0.8, -dep), k.p(a, y + t * 0.8, -dep)], k.d(0, 0.6, 1), M.steel); }
  };
  const leaf = (k: Frame, a: number, b: number, c: number, d: number, hinge: number) => {
    const z = -dep + 0.035;
    g.quad(k.p(a + 0.02, c + 0.02, z), k.p(b - 0.02, c + 0.02, z), k.p(b - 0.02, d - 0.02, z), k.p(a + 0.02, d - 0.02, z), door, undefined, 0.6);
    cast(g, k, a + 0.02, b - 0.02, d - 0.02, 0.3, z + 0.003, door);
    // Pressed stiffening ribs.
    for (let y = c + 0.25; y < Math.min(d - 0.2, c + 0.8); y += l === 2 ? 0.22 : 0.4) pad(g, k, a + 0.12, b - 0.24, y, y + 0.07, z, 0.02, shade(door, 1.08));
    const hx2 = hinge < 0 ? b - 0.14 : a + 0.14, gx = hinge < 0 ? a + 0.03 : b - 0.03;
    g.box(k, hx2, (c + d) / 2, z + 0.02, 0.04, 0.18, 0.04, M.iron);
    for (const y of [c + 0.3, d - 0.3]) g.box(k, gx, y, z + 0.02, 0.05, 0.14, 0.04, M.steel);
  };
  for (const s of [1, -1]) {
    const k = f.child(0, 0, s * hz, s > 0 ? 0 : Math.PI);
    skin(g, k, hx, 0.18, H, [[-2.7, -1.1, 0.55, 2.15], [-0.7, 0.3, 0.35, 2.15], [0.45, 1.45, 0.35, 2.15], [1.6, 2.6, 0.35, 2.15]], dep, M.genset);
    g.quad(k.p(-hx, 2.25, 0.005), k.p(hx, 2.25, 0.005), k.p(hx, 2.42, 0.005), k.p(-hx, 2.42, 0.005), M.orange);
    louvre(k, -2.7, -1.1, 0.55, 2.15);
    for (const x of [-0.7, 0.45, 1.6]) leaf(k, x, x + 1, 0.35, 2.15, -1);
    // Rain hoods over the openings, a kick plate and a mullion in the louvre.
    for (const [a, b] of [[-2.78, -1.02], [-0.78, 2.68]] as const) pad(g, k, a, b, 2.16, 2.23, 0, 0.1, M.galv);
    pad(g, k, -hx + 0.1, hx - 0.1, 0.18, 0.32, 0, 0.025, { ...shade(M.steel, 0.9), rough: 0.7 });
    g.box(k, -1.9, 1.35, -0.02, 0.06, 1.6, 0.05, M.genset);
    for (const x of [-1.0, -0.85]) pad(g, k, x, x + 0.06, 0.45, 2.1, 0, 0.03, shade(M.genset, 0.92));
    const z = -dep + 0.04;
    g.quad(k.p(0.65, 1.4, z), k.p(1.25, 1.4, z), k.p(1.25, 1.85, z), k.p(0.65, 1.85, z), mat(0x2c3236, { rough: 0.2 }));
    bezel(g, k, 0.95, 1.625, z, 0.6, 0.45, 0.04, 0.04, M.steel);
    g.quad(k.p(0.75, 1.62, z + 0.005), k.p(0.95, 1.62, z + 0.005), k.p(0.95, 1.74, z + 0.005), k.p(0.75, 1.74, z + 0.005), lit(0x6fcf8a, 1.2));
    g.quad(k.p(1.9, 1.5, z), k.p(2.2, 1.5, z), k.p(2.2, 1.8, z), k.p(1.9, 1.8, z), M.yellow);
  }
  // Radiator end.
  const r = f.child(-hx, 0, 0, -Math.PI / 2);
  skin(g, r, hz, 0.18, H, [[-0.9, 0.9, 0.45, 2.3]], dep, M.genset);
  louvre(r, -0.9, 0.9, 0.45, 2.3);
  g.box(r, 0, 1.37, -0.01, 0.06, 1.85, 0.04, M.genset);
  bezel(g, r, 0, 1.375, 0, 1.8, 1.85, 0.08, 0.07, M.steel);
  // Cable end: double doors over an outlet panel.
  const e = f.child(hx, 0, 0, Math.PI / 2);
  skin(g, e, hz, 0.18, H, [[-0.85, 0.85, 0.35, 2.3]], dep, M.genset);
  leaf(e, -0.85, 0, 1.0, 2.3, -1); leaf(e, 0, 0.85, 1.0, 2.3, 1);
  g.box(e, 0, 0.98, -0.03, 1.7, 0.06, 0.16, M.genset, true);
  for (let i = 0; i < 4; i++) {
    const x = -0.55 + i * 0.36;
    g.tube(e.p(x, 0.75, -dep), e.p(x, 0.75, 0.04), 0.07, 0.07, i % 2 ? M.blue : M.red, 8, true);
    if (l === 2 || i % 2 === 0) g.sweepTube([e.p(x, 0.75, 0.04), e.p(x, 0.6, 0.25), e.p(x * 1.2, 0.15, 0.4), e.p(x * 1.5 + 0.3, 0.02, 0.7)], 0.02, M.black, 4);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(f, x * (W / 2 - 0.06), H / 2, z * (D / 2 - 0.06), 0.14, H, 0.14, M.steel);
  for (const z of [-1, 1]) g.box(f, 0, H - 0.04, z * hz, W, 0.1, 0.08, M.steel);
  for (const x of [-1, 1]) g.box(f, x * hx, H - 0.04, 0, 0.08, 0.1, D, M.steel);
  g.tube(f.p(-2.4, H + 0.25, 0.3), f.p(-1.6, H + 0.25, 0.3), 0.22, 0.22, M.steel, 8, true);
  // Roof ribs and a vent housing.
  for (let x = -0.9; x < 2.8; x += l === 2 ? 0.4 : 0.8) g.box(f, x, H + 0.025, 0, 0.12, 0.05, D - 0.3, shade(M.genset, 0.9));
  blk(g, l, f, 1.2, H, -0.3, 1.4, 0.3, 1.0, shade(M.genset, 0.85), 0.03);
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(f, x * (W / 2 - 0.08), H - 0.06, z * (D / 2 - 0.08), 0.2, 0.16, 0.2, M.iron);
  if (l === 2) {
    g.box(f, -1.6, H + 0.95, 0.3, 0.4, 0.03, 0.4, M.steel, true);
    for (const x of [-1, 1]) g.box(f, x, 0.09, D / 2 + 0.003, 0.36, 0.1, 0.01, shade(M.black, 0.3));
  }
}

/** Fabric lit from inside: keeps its albedo and adds a soft glow. */
const fabric = (c: number, k: number) => mat(c, { pat: P.cloth, glow: k, mode: E.always, rough: 0.9 });
export const TENT = { half: 2.5, eave: 2.75, valance: 0.5 };

/** High-peak bazaar tent used as a food stall. `kind` varies the roof colour, height and walls. */
export function pagoda(g: Geo, l: Level, f: Frame, accent: Mat, seed: number, kind = 0) {
  const { half: W, eave, valance } = TENT, r = rng(seed), v4 = kind % 4;
  const peak = [6.1, 5.7, 6.4, 5.5][v4]!, dark = v4 === 1;
  const cs: [number, number][] = [[-W, W], [W, W], [W, -W], [-W, -W]];
  const glowIn = mat(0xe0c8a4, { glow: 0.55, mode: E.night, rough: 0.9 });
  const canopy = dark ? fabric(0x34363a, 0.12) : fabric(v4 === 2 ? 0xe6dcc8 : 0xe4e2dc, 0.2);
  const open = v4 === 3;
  cs.forEach(([x, z], i) => {
    const [x2, z2] = cs[(i + 1) % 4]!;
    rod(g, l, f, [x, 0, z], [x, eave, z], 0.05, M.alu, 8);
    if (l > 0) blk(g, l, f, x, 0, z, 0.4, 0.2, 0.4, M.conc, 0.03);
    // Each roof panel is tensioned into a concave sweep up to the peak.
    const P3 = (u: number, v: number): V3 => {
      const ex = x + (x2 - x) * u, ez = z + (z2 - z) * u, t = v * 0.97;
      const sag = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.2;
      return f.p(ex * (1 - t), eave + (peak - eave) * Math.pow(t, 2.1) - sag, ez * (1 - t));
    };
    const n = pick(l, 1, 4, 8);
    // Panels facing away from the lamps are dimmer, and each panel darkens toward its seams.
    const turn = [1, 0.82, 0.7, 0.9][i]!, edge = (u: number) => (l ? 0.72 + 0.28 * Math.sin(u * Math.PI) : 1);
    sheet(g, n, pick(l, 3, 5, 8), P3, (u, v) => ({ ...dim(canopy, turn * edge(u)), glow: canopy.glow * (1.4 - 0.9 * v) * edge(u) }), false, edge, [5, 3.5]);
    sheet(g, Math.min(n, 2), 3, (u, v) => add(P3(1 - u, v), UP, -0.03), (_u, v) => dim(glowIn, 1 - 0.6 * v));
    const k = f.child((x + x2) / 2, 0, (z + z2) / 2, (i * Math.PI) / 2);
    if (l > 0) {
      // Welded seam up each hip and an eave rail under the cloth.
      g.sweepTube([0, 0.25, 0.5, 0.75, 0.95].map((v) => add(P3(0, v), UP, 0.02)), 0.03, dark ? M.steel : shade(M.cloth, 0.8), 3);
      g.box(k, 0, eave - 0.02, -0.06, W * 2, 0.07, 0.07, M.alu, true);
    }
    if (i === 0) {
      // The printed valance has a backing and a hem rail.
      g.box(k, 0, eave - valance / 2, -0.02, W * 2, valance, 0.05, M.cloth, true);
      if (l > 0) { pad(g, k, -W, W, eave, eave + 0.06, -0.04, 0.1, M.alu); g.box(k, 0, eave - valance - 0.02, 0.01, W * 2, 0.04, 0.06, shade(accent, 0.8), true); }
      return;
    }
    g.quad2(f.p(x, eave - valance, z), f.p(x2, eave - valance, z2), f.p(x2, eave, z2), f.p(x, eave, z), dark ? M.drape : dim(fabric(0xd8d6d0, 0.12), turn));
    if (open && i !== 2) return;
    const wn = pick(l, 1, 6, 14), wm = v4 === 2 ? shade(accent, 0.9) : fabric(0xcfcbc2, 0.08), top = eave - valance;
    const crest = (u: number) => (l === 0 ? 1 : Math.round(u * wn) % 2);
    const wall = (u: number, v: number, inset = 0): V3 => k.p((u - 0.5) * W * 2, v * top, -0.04 - inset - (l ? (crest(u) ? 0 : 0.07) * (1 - 0.6 * v) : 0));
    sheet(g, wn, l ? 2 : 1, (u, v) => wall(u, v), (u, v) => dim(wm, turn * (crest(u) ? 1 : 0.78) * (v > 0.9 && l ? 0.7 : 0.85 + 0.15 * Math.min(1, v * 2))), false, (u, v) => (crest(u) ? 1 : 0.65) * (0.7 + 0.3 * v), [5, 2.3]);
    sheet(g, l === 2 ? wn : Math.min(wn, 6), l ? 2 : 1, (u, v) => wall(1 - u, v, l === 1 ? 0.08 : 0.015), (u, v) => shade(glowIn, ((i === 2 ? 0.5 : 0.3) + 0.5 * v) * (crest(1 - u) ? 0.85 : 1)));
    if (l > 0) pad(g, k, -W + 0.05, W - 0.05, 0, 0.18, -0.12, 0.1, shade(M.drape, 1.6));
  });
  g.tube(f.p(0, peak - 0.4, 0), f.p(0, peak + 0.1, 0), 0.14, 0.04, dark ? M.iron : M.white, 6);
  // Counter, full width or to one side.
  const cw = v4 === 2 ? 2.6 : 4.2, cx = v4 === 2 ? -0.8 : 0;
  if (l === 0) blk(g, l, f, cx, 0, 1.7, cw, 1.0, 0.6, accent, 0.02);
  else {
    // Counter of upright timber battens over a recessed, shadowed core, on a raised floor.
    g.box(f, 0, 0.03, 0, W * 2 - 0.2, 0.06, W * 2 - 0.2, shade(M.wood, 0.6));
    g.box(f, cx, 0.5, 1.66, cw, 1.0, 0.52, { ...shade(accent, 0.5), ao: 0.6 });
    const k = f.child(cx, 0, 1.92), nb = Math.round(cw / (l === 2 ? 0.16 : 0.32)), bm = { ...accent, pat: P.wood, rough: 0.7 };
    for (let i = 0; i < nb; i++) {
      const x0 = -cw / 2 + (i * cw) / nb, bw = cw / nb;
      pad(g, k, x0 + 0.01, x0 + bw - 0.03, 0.14, 0.98, 0, 0.05 + (i % 2) * 0.02, shade(bm, 0.85 + 0.3 * (((i * 7 + seed) % 5) / 4)));
    }
    for (const s of [-1, 1]) g.box(f, cx + s * (cw / 2 - 0.04), 0.5, 1.72, 0.1, 1.0, 0.64, shade(M.wood, 0.8));
  }
  blk(g, l, f, cx, 1.0, 1.74, cw + 0.16, 0.07, 0.86, M.wood, 0.015, true);
  g.box(f, 0, eave - 0.05, 0.6, 1.4, 0.06, 0.12, lit(WARM, 3), true);
  g.box(f, 0, eave - valance - 0.04, W - 0.08, 4.4, 0.05, 0.06, lit(WARM, 2.5), true);
  if (v4 === 2) {
    blk(g, l, f, 1.6, 0, 0.6, 0.9, 1.9, 0.7, M.white, 0.02); g.quad(f.p(1.25, 0.3, 0.96), f.p(1.95, 0.3, 0.96), f.p(1.95, 1.7, 0.96), f.p(1.25, 1.7, 0.96), lit(0xcfe4f0, 0.9));
    if (l > 0) {
      bezel(g, f, 1.6, 1.0, 0.95, 0.7, 1.4, 0.08, 0.08, M.steel);
      for (let j = 0; j < 4; j++) { pad(g, f, 1.25, 1.95, 0.4 + j * 0.33, 0.43 + j * 0.33, 0.96, 0.05, M.galv); for (let q = 0; q < (l === 2 ? 5 : 3); q++) pad(g, f, 1.3 + q * (l === 2 ? 0.13 : 0.22), 1.39 + q * (l === 2 ? 0.13 : 0.22), 0.43 + j * 0.33, 0.63 + j * 0.33, 0.96, 0.04, [M.red, M.orange, M.blue, M.yellow][(q + j) % 4]!); }
    }
  }
  if (l === 0) return;
  blk(g, l, f, 0, 0, -2.0, 4.0, 0.9, 0.6, { ...M.galv, rough: 0.35 }, 0.02);
  for (let i = 0; i < 4; i++) pad(g, f, -1.95 + i, -1.05 + i, 0.12, 0.82, -1.7, 0.03, shade(M.galv, 0.8 + (i % 2) * 0.12));
  g.box(f, 0, 0.92, -1.98, 4.1, 0.05, 0.7, M.alu, true);
  if (open) {
    // Rail of shirts.
    rod(g, l, f, [-1.8, 1.9, -1.2], [1.8, 1.9, -1.2], 0.02, M.galv, 4);
    for (const x of [-1.8, 1.8]) rod(g, l, f, [x, 0, -1.2], [x, 1.9, -1.2], 0.02, M.galv, 4);
    for (let i = 0; i < 8; i++) {
      const sm = mat([0xb03030, 0x2a4a90, 0xd8d8d0, 0x303030][i % 4]!, { pat: P.cloth, rough: 0.95 }), q = f.child(-1.6 + i * 0.45, 0, -1.2, 0.5);
      sheet(g, 4, 1, (u, v) => q.p((u - 0.5) * 0.44, 1.15 + v * 0.7, Math.round(u * 4) % 2 ? 0.04 : 0), (u, v) => shade(sm, (Math.round(u * 4) % 2 ? 1.1 : 0.7) * (0.8 + 0.2 * v)), true);
    }
  } else for (const x of [-1.2, 0, 1.2]) {
    const mz = -2.28;
    g.box(f, x, 1.75, mz - 0.03, 1.0, 0.7, 0.06, mat(0x2a2a2a, { rough: 0.8 }), true);
    bezel(g, f, x, 1.75, mz, 0.92, 0.62, 0.05, 0.04, M.wood);
    for (let k = 0; k < (l === 2 ? 4 : 2); k++) g.quad(f.p(x - 0.38, 1.52 + k * 0.13, mz + 0.01), f.p(x + 0.1 + r() * 0.28, 1.52 + k * 0.13, mz + 0.01), f.p(x + 0.1, 1.56 + k * 0.13, mz + 0.01), f.p(x - 0.38, 1.56 + k * 0.13, mz + 0.01), mat(0xcfc8b8, { glow: 0.25, mode: E.night }));
  }
  if (!open) {
    // Shelf of jars under the menus.
    g.box(f, 0, 1.18, -2.2, 3.6, 0.04, 0.26, M.wood, true);
    const nj = l === 2 ? 12 : 6;
    for (let i = 0; i < nj; i++) g.tube(f.p(-1.6 + (i * 3.2) / (nj - 1), 1.2, -2.18), f.p(-1.6 + (i * 3.2) / (nj - 1), 1.32 + (i % 3) * 0.02, -2.18), 0.06, 0.06, [M.red, M.cream, M.orange, M.white][i % 4]!, 5, true);
  }
  const items = Math.floor(cw / (l === 2 ? 0.8 : 1.4));
  for (let i = 0; i < items; i++) {
    const x = cx - cw / 2 + 0.4 + i * ((cw - 0.8) / Math.max(1, items - 1));
    if ((i + v4) % 2) g.lathe(f, x, 1.07, 1.7, [[0.16, 0], [0.16, 0.35], [0.05, 0.4]], M.galv, seg(l, 12));
    else blk(g, l, f, x, 1.07, 1.7, 0.45, 0.12, 0.32, mat([0xa86a3a, 0x8a8a50, 0xb89a60][i % 3]!, { rough: 0.7 }), 0.02);
  }
}

export const MARQUEE = { w: 12, d: 8, eave: 3, ridge: 5.6 };

/** Clear-span gabled marquee with an open front and lit interior. */
export function marquee(g: Geo, l: Level, f: Frame) {
  const { w, d, eave, ridge } = MARQUEE, hw = w / 2, hd = d / 2;
  const roof = fabric(0xe2e0da, 0.18), inner = mat(0xd8c4a4, { glow: 0.45, mode: E.night, rough: 0.9 });
  const wallM = fabric(0xcfcbc2, 0.08), glass = lit(0xc8a880, 0.5), frameM = { ...M.alu, metal: 0.4 };
  for (const s of [1, -1]) {
    const sag = (u: number, v: number) => Math.abs(Math.sin((u * w * Math.PI) / 4)) * Math.sin(v * Math.PI);
    const P3 = (u: number, v: number): V3 => { const x = (s > 0 ? u : 1 - u) * w - hw; return f.p(x, eave + (ridge - eave) * v - sag(u, v) * 0.22, s * hd * (1 - v)); };
    sheet(g, pick(l, 1, 9, 15), pick(l, 1, 3, 4), P3, (u, v) => dim(roof, (s > 0 ? 1 : 0.8) * (1 - 0.25 * sag(u, v))), false, undefined, [w, 5]);
    sheet(g, 1, 1, (u, v) => add(P3(1 - u, v), UP, l ? -0.26 : -0.05), (_u, v) => dim(inner, 1 - 0.4 * v));
    g.quad2(f.p(-hw, eave - 0.45, s * hd), f.p(hw, eave - 0.45, s * hd), f.p(hw, eave, s * hd), f.p(-hw, eave, s * hd), fabric(0xd8d6d0, 0.12));
    const x = s * hw;
    face(g, [f.p(x, eave, hd), f.p(x, eave, -hd), f.p(x, ridge, 0)], f.d(s, 0, 0), dim(roof, 0.85));
    face(g, [f.p(x - s * 0.03, eave, hd), f.p(x - s * 0.03, eave, -hd), f.p(x - s * 0.03, ridge, 0)], f.d(-s, 0, 0), inner);
    // Gutter along the eave.
    if (l > 0) g.box(f, 0, eave + 0.03, s * (hd + 0.04), w + 0.1, 0.1, 0.16, frameM, true);
  }
  if (l > 0) g.box(f, 0, ridge, 0, w + 0.1, 0.12, 0.3, shade(M.cloth, 0.85));
  // Side and back walls: bays between exposed frame members, each with a recessed, mullioned window.
  const walls: [Frame, number][] = [[f.child(hw, 0, 0, Math.PI / 2), hd], [f.child(-hw, 0, 0, -Math.PI / 2), hd], [f.child(0, 0, -hd, Math.PI), hw]];
  for (const [k, half] of walls) {
    const bays = Math.round(half / 2), holes: [number, number, number, number][] = [];
    for (let i = 0; i < bays; i++) { const c = -half + 2 + i * 4; holes.push([c - 1.3, c + 1.3, 0.9, 2.3]); }
    if (l === 0) {
      g.quad(k.p(-half, 0, 0), k.p(half, 0, 0), k.p(half, eave, 0), k.p(-half, eave, 0), wallM);
      for (const [a, b, c, e] of holes) g.quad(k.p(a, c, 0.02), k.p(b, c, 0.02), k.p(b, e, 0.02), k.p(a, e, 0.02), glass);
      g.quad(k.p(half, 0, -0.03), k.p(-half, 0, -0.03), k.p(-half, eave, -0.03), k.p(half, eave, -0.03), shade(inner, 0.7));
      continue;
    }
    skin(g, k, half, 0.2, eave, holes, 0.14, wallM);
    cast(g, k, -half, half, eave - 0.05, 0.5, 0.01, wallM);
    pad(g, k, -half, half, 0, 0.3, -0.05, 0.12, shade(M.wood, 0.7));
    for (let i = 0; i <= bays; i++) g.box(k, -half + i * 4, eave / 2, 0.04, 0.14, eave, 0.2, frameM);
    for (const [a, b, c, e] of holes) {
      g.quad(k.p(a, c, -0.13), k.p(b, c, -0.13), k.p(b, e, -0.13), k.p(a, e, -0.13), glass);
      for (let j = 1; j < (l === 2 ? 4 : 3); j++) { const mx = a + ((b - a) * j) / (l === 2 ? 4 : 3); pad(g, k, mx - 0.03, mx + 0.03, c, e, -0.13, 0.06, M.white); }
      pad(g, k, a, b, 1.85, 1.9, -0.13, 0.06, M.white);
      pad(g, k, a - 0.08, b + 0.08, c - 0.08, c, 0, 0.08, frameM);
    }
    const back = k.child(0, 0, -0.18, Math.PI);
    folds(g, l, back, -half, half, 0.1, eave, (v) => shade(inner, 0.5 + 0.4 * v));
  }
  face(g, [f.p(-hw, 0.08, hd), f.p(hw, 0.08, hd), f.p(hw, 0.08, -hd), f.p(-hw, 0.08, -hd)], UP, mat(0x5a3034, { pat: P.cloth, glow: 0.15 }));
  for (let x = -hw; x <= hw + 0.1; x += 4) {
    g.box(f, x, eave / 2, hd, 0.14, eave, 0.2, M.alu);
    if (l > 0 && Math.abs(x) < hw) for (const s of [1, -1]) g.tube(f.p(x, eave - 0.36, s * (hd - 0.1)), f.p(x, ridge - 0.36, 0), 0.07, 0.07, M.alu, 4);
    if (l > 0) blk(g, l, f, x, 0, hd + 0.05, 0.5, 0.25, 0.5, M.conc, 0.03);
  }
  for (const x of [-3, 0, 3]) g.box(f, x, ridge - 1.2, 0, 1.5, 0.08, 0.2, lit(WARM, 3), true);
  blk(g, l, f, 0, 0.08, -2.2, 6, 1.05, 0.7, mat(0x8a2a2c, { pat: P.paint }), 0.02);
  if (l === 0) return;
  // Bar front with raised panels, an overhanging top and a lit shelf behind.
  for (let i = 0; i < 6; i++) pad(g, f, -2.9 + i, -2.1 + i, 0.25, 0.95, -1.85, 0.05, mat(0x6e2224, { pat: P.wood, rough: 0.6 }));
  g.box(f, 0, 1.16, -2.15, 6.3, 0.07, 0.95, M.wood, true);
  g.box(f, 0, 1.9, -3.5, 5, 0.05, 0.3, M.wood, true);
  g.quad(f.p(-2.5, 1.95, -3.62), f.p(2.5, 1.95, -3.62), f.p(2.5, 2.4, -3.62), f.p(-2.5, 2.4, -3.62), lit(WARM, 0.8));
  for (let i = 0; i < (l === 2 ? 16 : 8); i++) { const x = -2.3 + (4.6 * i) / (l === 2 ? 15 : 7); g.tube(f.p(x, 1.92, -3.45), f.p(x, 2.25, -3.45), 0.05, 0.03, [M.iron, M.red, M.blue][i % 3]!, 5); }
  // Tied-back curtains at the entrance.
  for (const s of [-1, 1]) folds(g, l, f.child(s * (hw - 0.7), 0, hd - 0.15), -0.6, 0.6, 0.1, eave - 0.45, fabric(0xb8b4ac, 0.1), true);
  for (const x of [-4, -1.4, 1.4, 4]) table(g, l, f.child(x, 0.08, 1.2));
}

/** High standing table. */
export function table(g: Geo, l: Level, f: Frame) {
  const n = seg(l, 14);
  g.tube(f.p(0, 1.05, 0), f.p(0, 1.09, 0), 0.4, 0.4, M.wood, n, true);
  g.tube(f.o, f.p(0, 1.05, 0), 0.035, 0.035, M.iron, 5);
  if (l > 0) g.lathe(f, 0, 0, 0, [[0.28, 0], [0.26, 0.03], [0.04, 0.06]], M.iron, n);
}

/** String of festoon bulbs. */
export function festoon(g: Geo, l: Level, a: V3, b: V3) {
  const L = len(sub(b, a)), n = Math.max(2, Math.round(L / (l === 0 ? 2.4 : 1.1)));
  const at = (t: number) => add(lerp3(a, b, t), UP, -Math.sin(t * Math.PI) * L * 0.06);
  if (l > 0) g.sweepTube(Array.from({ length: 9 }, (_, i) => at(i / 8)), 0.012, M.black, 3);
  const m = lit(WARM, 3.5);
  for (let i = 1; i < n; i++) { const p = at(i / n); g.tube(add(p, UP, -0.14), add(p, UP, -0.02), 0.05, 0.03, m, l === 2 ? 6 : 3, l === 2); }
}

/** A picture or printed board on a model, centred at (x, y, z) in `f` and facing +z. */
export interface Panel { f: Frame; x: number; y: number; z: number; w: number; h: number; art: 'race' | 'lights' | 'backdrop' | 'fascia' | 'banner' }

/** Trackside big screen on ballasted truss legs. */
export function bigScreen(g: Geo, l: Level, f: Frame) {
  for (const x of [-3, 3]) {
    blk(g, l, f, x, -0.2, -0.6, 2.0, 1.0, 2.6, M.conc, 0.05);
    if (l === 0) g.box(f, x, 4.5, -0.4, 0.5, 7.5, 0.5, M.alu); else truss(g, l, f.p(x, 0.8, -0.4), f.p(x, 8.2, -0.4), 0.5);
    rod(g, l, f, [x, 0.8, -1.8], [x, 4.5, -0.6], 0.06, M.galv, 8);
  }
  blk(g, l, f, 0, 3.6, 0, 8.4, 4.8, 0.3, M.iron, 0.04, true);
  if (l === 0) return;
  for (const y of [4.2, 6, 7.8]) g.box(f, 0, y, -0.2, 8, 0.12, 0.12, M.steel, true);
  bezel(g, f, 0, 6, 0.15, 8.0, 4.5, 0.2, 0.14, M.black);
  g.box(f, 0, 8.5, 0.25, 8.6, 0.1, 0.9, M.steel, true);
  // Cabinet ribs on the back and a skirt below.
  const back = f.child(0, 0, -0.15, Math.PI);
  for (let x = -3.5; x <= 3.6; x += l === 2 ? 1 : 2) pad(g, back, x - 0.4, x + 0.4, 4.4, 5.8, 0, 0.1, M.steel);
  for (let x = -3.5; x <= 3.6; x += l === 2 ? 1 : 2) pad(g, back, x - 0.4, x + 0.4, 6.2, 7.6, 0, 0.1, M.steel);
  folds(g, l, f.child(0, 0, 0.05), -4.1, 4.1, 2.4, 3.6, M.drape, true);
}
export const screenPanel = (f: Frame): Panel => ({ f, x: 0, y: 6, z: 0.17, w: 8, h: 4.5, art: 'race' });

export const STAGE = { w: 26, d: 10, deck: 1.8, h: 13 };
const OPEN = 7.5;

export function stagePanels(f: Frame): Panel[] {
  const { w, d, h } = STAGE, cx = (w / 2 + OPEN) / 2;
  return [
    { f, x: 0, y: h + 0.6, z: 0.91, w: 20.5, h: 1.6, art: 'fascia' },
    { f, x: 0, y: 6.6, z: -d + 0.75, w: 11.2, h: 6.3, art: 'backdrop' },
    ...[-1, 1].flatMap((s): Panel[] => [
      { f, x: s * cx, y: 7.2, z: -0.75, w: 4.8, h: 2.7, art: 'lights' },
      { f, x: s * cx, y: 3.4, z: -0.95, w: 4.8, h: 0.9, art: 'banner' },
    ]),
  ];
}

/** Hanging drape with vertical folds, from x0 to x1 in `f`, facing +z. */
function folds(g: Geo, l: Level, f: Frame, x0: number, x1: number, y0: number, y1: number, m: Mat | ((v: number) => Mat), two = false, deep = 1) {
  const L = x1 - x0, n = l === 0 ? 1 : Math.max(2, Math.round(L / ((l === 2 ? 0.3 : 0.6) * Math.max(1, deep * 0.8)))), amp = (l === 0 ? 0 : l === 2 ? 0.1 : 0.14) * deep;
  const crest = (u: number) => l === 0 || Math.round(u * n) % 2 === 1;
  sheet(g, n, typeof m === 'function' ? 3 : l ? 2 : 1, (u, v) => f.p(x0 + L * u, y0 + (y1 - y0) * v, (crest(u) ? amp : -amp) * (1 - 0.5 * v)),
    (u, v) => { const b = typeof m === 'function' ? m(v) : m; return l ? dim(b, (crest(u) ? 1.1 : 0.62) * (v > 0.9 ? 0.75 : 1)) : b; }, two, (u, v) => (crest(u) ? 1 : 0.55) * (0.85 + 0.15 * v), [L, y1 - y0]);
}

/** Outdoor concert stage after the circuit-park stages: truss towers, red fascia, wing screens and flown speakers. */
export function stage(g: Geo, l: Level, f: Frame) {
  const { w, d, deck, h } = STAGE, hw = w / 2, open = OPEN;
  const frameM = mat(0x8a8e92, { pat: P.metal, metal: 0.35, rough: 0.5, glow: 0.06 }), cloth = mat(0x555862, { pat: P.cloth, rough: 0.95, glow: 0.04 });
  const wing = mat(0x34363c, { pat: P.cloth, rough: 0.95 });
  const beamT = (a: V3, b: V3, s = 0.5) => { if (l === 0) g.tube(f.p(...a), f.p(...b), s * 0.45, s * 0.45, frameM, 4); else truss(g, l, f.p(...a), f.p(...b), s, frameM); };
  if (l === 0) blk(g, l, f, 0, -0.5, -d / 2, w, deck + 0.5, d, M.drape, 0.03);
  else {
    // Pleated skirt under an overhanging deck edge.
    g.box(f, 0, 0.55, -d / 2 - 0.1, w - 0.4, 2.1, d - 0.2, M.drape);
    g.box(f, 0, deck - 0.1, -d / 2, w + 0.3, 0.2, d + 0.3, { ...M.steel, rough: 0.4 }, true);
    folds(g, l, f.child(0, 0, -0.1), -hw, hw, 0, deck - 0.2, wing);
    for (const s of [-1, 1]) folds(g, l, f.child(s * (hw - 0.1), 0, -d / 2, (s * Math.PI) / 2), -d / 2, d / 2, 0, deck - 0.2, wing);
    folds(g, l, f.child(0, 0, -d + 0.1, Math.PI), -hw, hw, 0, deck - 0.2, wing);
    g.box(f, 0, deck - 0.1, 0.17, open * 2, 0.05, 0.04, lit(0x8fa8ff, 1.5));
  }
  // Stage floor washed by the rig.
  sheet(g, 6, 4, (u, v) => f.p((u - 0.5) * open * 2, deck + 0.02, -v * d), (u, v) => mat(lerp3([0.5, 0.2, 0.45], [0.15, 0.25, 0.6], 0.5 + 0.5 * Math.sin(u * 6 + v * 2)), { glow: 0.25 + 0.35 * Math.sin(v * Math.PI), rough: 0.6 }));
  // Back: folded drape set inside an exposed truss frame.
  folds(g, l, f.child(0, 0, -d + 0.5, Math.PI), -hw, hw, deck, h, cloth, true, 1.5);
  for (const x of [-hw, -open, -2.5, 2.5, open, hw]) beamT([x, deck, -d], [x, h, -d]);
  for (const y of l ? [7.4, h - 0.3] : [h - 0.3]) beamT([-hw, y, -d], [hw, y, -d]);
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [-hw, -open] : [open, hw];
    folds(g, l, f.child(0, 0, -1.4), a, b, deck, h, wing, true, 1.4);
    if (l > 0) {
      // Cross members and a valance layer the wing.
      for (const y of [4.6, 9.4]) g.box(f, (a + b) / 2, y, -1.05, b - a, 0.16, 0.16, frameM, true);
      folds(g, l, f.child(0, 0, -0.7), a + 0.2, b - 0.2, 11.2, h - 0.6, cloth);
      g.box(f, (a + b) / 2, 11.2, -0.7, b - a - 0.4, 0.08, 0.3, M.steel, true);
      g.box(f, (a + b) / 2, 3.4, -1.02, 4.9, 1.0, 0.1, M.iron, true);
      bezel(g, f, (a + b) / 2, 3.4, -0.97, 4.8, 0.9, 0.08, 0.08, M.steel);
      bezel(g, f, (a + b) / 2, 7.2, -0.78, 4.8, 2.7, 0.14, 0.14, M.black);
    }
    // Outer side.
    const side = f.child(s * (hw - 0.45), 0, -d / 2, (s * Math.PI) / 2);
    folds(g, l, side, -d / 2 + 1, d / 2 - 1, deck, h, cloth, true, 1.5);
    if (l > 0) for (const y of [4.6, 10.2]) g.box(side, 0, y, 0.4, d - 1.2, 0.12, 0.12, frameM, true);
    beamT([s * hw, deck, -d / 2], [s * hw, h, -d / 2]);
    for (const y of l ? [7.4, h - 0.3] : [h - 0.3]) beamT([s * hw, y, -1], [s * hw, y, -d]);
    if (l > 0) { g.tube(f.p(s * hw, deck, -1), f.p(s * hw, 7.4, -d / 2), 0.03, 0.03, M.galv, 3); g.tube(f.p(s * hw, 7.4, -d / 2), f.p(s * hw, h, -d), 0.03, 0.03, M.galv, 3); }
    // Inner side, lit by uplights.
    const inner = f.child(s * open, 0, -d / 2 - 0.4, (-s * Math.PI) / 2);
    folds(g, l, inner, -4.2, 4.2, deck, h, (v) => mat(lerp3([0.7, 0.25, 0.6], [0.2, 0.3, 0.8], v), { glow: 0.75 * (1 - v) + 0.08, mode: E.night, rough: 0.9 }));
    for (const x of [a, b]) beamT([x, deck, -1], [x, h, -1]);
    const cx = (a + b) / 2;
    blk(g, l, f, cx, 5.75, -0.9, 5.0, 2.9, 0.25, M.iron, 0.03, true);
    for (let i = 0; i < (l ? 8 : 1); i++) {
      if (!l) { g.box(f, s * (open - 0.8), 9.3, 0.2, 1.1, 3.2, 0.7, M.iron, true); break; }
      const q = f.child(s * (open - 0.8), 10.8 - i * 0.4, 0.3 - i * i * 0.008).pitch(i * 0.05);
      blk(g, l, q, 0, -0.19, 0, 1.2, 0.36, 0.7, M.iron, 0.02, true);
      g.quad(q.p(-0.52, -0.14, 0.36), q.p(0.52, -0.14, 0.36), q.p(0.52, 0.12, 0.36), q.p(-0.52, 0.12, 0.36), shade(M.steel, 0.7));
      if (l === 2) bezel(g, q, 0, -0.01, 0.35, 1.04, 0.26, 0.05, 0.05, M.black);
    }
    for (const y of [9.6, 11.4]) { g.box(f, s * (open + 0.5), y, -0.6, 0.4, 0.4, 0.3, M.iron, true); g.quad(f.p(s * (open + 0.5) - 0.16, y - 0.16, -0.44), f.p(s * (open + 0.5) + 0.16, y - 0.16, -0.44), f.p(s * (open + 0.5) + 0.16, y + 0.16, -0.44), f.p(s * (open + 0.5) - 0.16, y + 0.16, -0.44), lit(WARM, 8)); }
    for (let i = 0; i < 2; i++) {
      const x = s * (open - 1.2 - i * 1.3);
      blk(g, l, f, x, deck, -0.8, 1.2, 0.7, 0.9, M.iron, 0.03);
      if (l > 0) for (const o of [-0.28, 0.28]) g.tube(f.p(x + o, deck + 0.35, -0.36), f.p(x + o, deck + 0.35, -0.3), 0.24, 0.12, shade(M.steel, 0.8), seg(l, 12), true);
    }
    // Upright LED battens either side of the backdrop.
    g.box(f, s * 6.5, 6.2, -d + 0.9, 0.18, 7, 0.12, lit(s > 0 ? 0x6a8cff : 0xe060c0, 2.5));
  }
  // Roof and fascia.
  g.quad2(f.p(-hw - 0.5, h + 1.2, 0.8), f.p(hw + 0.5, h + 1.2, 0.8), f.p(hw + 0.5, h + 0.4, -d - 0.3), f.p(-hw - 0.5, h + 0.4, -d - 0.3), mat(0x55575a, { pat: P.cloth, rough: 0.9 }));
  const fas = mat(0xb8262c, { glow: 0.45, mode: E.always, rough: 0.8 });
  g.box(f, 0, h + 0.6, 0.75, w + 1, 1.6, 0.28, fas, true);
  if (l > 0) {
    // Capping rails on the fascia and ribs across the roof.
    for (const y of [h - 0.26, h + 1.46]) g.box(f, 0, y, 0.85, w + 1.2, 0.14, 0.5, dim(fas, 0.6), true);
    for (let x = -hw; x <= hw + 0.1; x += l === 2 ? 2.6 : 5.2) g.tube(f.p(x, h + 1.22, 0.6), f.p(x, h + 0.44, -d - 0.2), 0.06, 0.06, M.steel, 4);
    bezel(g, f, 0, 6.6, -d + 0.72, 11.2, 6.3, 0.25, 0.25, M.black);
    // Stepped platforms either side of the riser.
    for (const s of [-1, 1]) { g.box(f, s * 4.5, deck + 0.15, -7.4, 3.4, 0.3, 3, mat(0x4a4060, { glow: 0.15, rough: 0.5 })); g.box(f, s * 4.5, deck + 0.27, -5.88, 3.4, 0.04, 0.04, lit(0xe070c8, 1.5)); }
  }
  for (const s of [-1, 1]) g.quad2(f.p(s * (hw + 0.5), h - 0.2, 0.85), f.p(s * (hw + 0.5), h - 0.6, -4), f.p(s * (hw + 0.5), h + 0.85, -4), f.p(s * (hw + 0.5), h + 1.4, 0.85), fas);
  beamT([-hw, h - 0.4, -1], [hw, h - 0.4, -1], 0.6);
  g.box(f, 0, 6.6, -d + 0.65, 11.4, 6.5, 0.15, M.iron, true);
  for (const z of [-2, -5.5]) {
    if (l === 0) g.box(f, 0, 11.2, z, open * 2, 0.3, 0.3, M.steel, true); else truss(g, l, f.p(-open, 11.2, z), f.p(open, 11.2, z), 0.4, M.steel);
    for (let i = 0; i < 8; i++) {
      const x = (i - 3.5) * 1.8, c = RIG[i % RIG.length]!;
      if (l) blk(g, l, f, x, 10.5, z, 0.35, 0.45, 0.35, M.iron, 0.04, true);
      g.quad(f.p(x - 0.14, 10.55, z + 0.19), f.p(x + 0.14, 10.55, z + 0.19), f.p(x + 0.14, 10.83, z + 0.19), f.p(x - 0.14, 10.83, z + 0.19), lit(c, 6));
    }
  }
  // Riser, drum kit and wedges.
  const riser = mat(0x6a5a80, { glow: 0.2, rough: 0.6 });
  blk(g, l, f, 0, deck, -6.5, 4, 0.6, 2.6, riser, 0.03);
  if (l === 0) return;
  g.tube(f.p(0, deck + 0.95, -6.2), f.p(0, deck + 0.95, -5.7), 0.32, 0.32, mat(0xc03030, { glow: 0.3 }), 12, true);
  for (const x of [-0.8, 0.8]) { rod(g, l, f, [x, deck + 0.6, -6.3], [x, deck + 1.9, -6.3], 0.015, M.galv, 4); g.lathe(f, x, deck + 1.9, -6.3, [[0.28, 0], [0.02, 0.06]], mat(0xd0a040, { glow: 0.4 }), 10); }
  for (const x of [-4.5, 4.5]) { const y = deck + 0.3; blk(g, l, f, x, y, -7.5, 1.0, 1.6, 0.5, M.iron, 0.03); g.quad(f.p(x - 0.4, y + 0.2, -7.24), f.p(x + 0.4, y + 0.2, -7.24), f.p(x + 0.4, y + 1.2, -7.24), f.p(x - 0.4, y + 1.2, -7.24), mat(0x8a7a90, { glow: 0.25 })); bezel(g, f, x, y + 0.7, -7.25, 0.8, 1.0, 0.08, 0.07, M.black); }
  for (let i = -2; i <= 2; i++) prism(g, f.child(i * 2.2, deck, -1.6, Math.PI), -0.35, 0.35, [[-0.25, 0], [-0.25, 0.35], [0.25, 0.1], [0.25, 0]], M.iron);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) blk(g, l, f, s * (hw + 0.9), 0, -d + 1 + i * 0.3, 1.2, deck - i * 0.3, 0.3, M.galv, 0.012);
}
export const RIG = [0x8fa8ff, WARM, 0xe070c8, 0x70c0ff];

/** Truss tower flanking the glide launch, carrying a lamp head and a lit band. */
export function launchTower(g: Geo, l: Level, f: Frame, H: number) {
  g.box(f, 0, -0.3, 0, 2, 0.8, 2, M.steel);
  g.tube(f.p(0, -0.6, 0), f.p(0, -0.8, 3.5), 0.18, 0.18, M.steel, 4);
  g.tube(f.p(0, -0.6, 0), f.p(0, -4, 3.2), 0.14, 0.14, M.steel, 4);
  if (l === 0) g.box(f, 0, H / 2, 0, 1.1, H, 1.1, M.alu); else truss(g, l, f.p(0, 0, 0), f.p(0, H, 0), 1.2);
  const amber = lit(0xffb030, 4);
  for (let y = 2.5; y < H - 1; y += 2) {
    g.box(f, 0, y, 0, 1.4, 0.5, 1.4, amber, true);
    if (l > 0) for (const o of [-0.3, 0.3]) g.box(f, 0, y + o, 0, 1.6, 0.1, 1.6, M.iron, true);
  }
  g.box(f, 0, H + 0.6, 0, 2.6, 1.4, 0.4, M.iron, true);
  if (l > 0) for (const z of [1, -1]) {
    const k = f.child(0, H + 0.6, z * 0.2, z > 0 ? 0 : Math.PI);
    bezel(g, k, 0, 0, 0, 2.3, 0.9, 0.15, 0.18, M.steel);
    for (const x of [-0.4, 0.4]) pad(g, k, x - 0.05, x + 0.05, -0.45, 0.45, 0, 0.14, M.steel);
  }
  for (const x of [-0.8, 0, 0.8]) for (const z of [1, -1]) face(g, [f.p(x - 0.3, H + 0.2, z * 0.22), f.p(x + 0.3, H + 0.2, z * 0.22), f.p(x + 0.3, H + 1.0, z * 0.22), f.p(x - 0.3, H + 1.0, z * 0.22)], f.d(0, 0, z), lit(LAMP, 8));
}
