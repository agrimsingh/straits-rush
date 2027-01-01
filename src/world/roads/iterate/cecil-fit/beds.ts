// Planting added over cecil-bake's beds: fuller drifts of mixed cover, planted ends, and a bed that
// tapers toward the bus stop. Model space as in cecil-bake: x along the kerb, z away from the road.
import { ASPECT, Rng, UP, add, clamp, cross, norm, type Mesh, type V } from './mesh';

export type Cover = 'strap' | 'mixed' | 'hedge' | 'balls';
const Z0 = 0.28;
/** Soil height across a baked bed (cecil-bake/build.py, mound). */
export const soil = (H: number, t: number) => 0.2 + H * Math.sin(Math.PI * Math.min(1, clamp(t) * 1.05)) ** 0.8;

/** A rounded shrub of crossed leaf cards. */
export function shrub(m: Mesh, R: Rng, c: V, r: number, h: number, cells: number[], tint = 'card') {
  const mid: V = [c[0], c[1] + h * 0.4, c[2]];
  const nrm = (p: V): V => [p[0] - mid[0], (p[1] - mid[1]) * 1.3 + 0.25, p[2] - mid[2]];
  const ao = (p: V) => clamp(0.25 + (0.8 * (p[1] - c[1])) / h);
  const n = m.far ? 4 : Math.round(7 + r * 10);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + R.r(0, 1), e = R.r(-0.1, 1.3), ce = Math.cos(e);
    const d: V = [Math.cos(a) * ce, Math.sin(e), Math.sin(a) * ce];
    const p: V = [mid[0] + d[0] * r * 0.6, mid[1] + d[1] * h * 0.45, mid[2] + d[2] * r * 0.6];
    const f = norm(add(d, [R.r(-0.6, 0.6), 0.3, R.r(-0.6, 0.6)]));
    const rt = norm(cross(UP, f)), up = cross(f, rt), k = R.pick(cells), s = Math.max(0.5, r * 1.25) * R.r(0.85, 1.15) * (m.far ? 1.4 : 1);
    m.use(tint, R.r(0.85, 1.12)).card(k, p, rt, up, s * ASPECT[k]!, s, nrm, ao, false, R.f() < 0.5);
  }
}

/**
 * Cover over a strip from x0 to x1. `width(x)` is the bed's depth and `H` its mound.
 * Drifts of one plant give way to the next along the strip.
 */
export function cover(m: Mesh, kind: Cover, x0: number, x1: number, width: (x: number) => number, H: number, seed: number, tall = 1) {
  const R = new Rng(seed), far = m.far, ph = R.r(0, 6);
  const W = width((x0 + x1) / 2);
  const nrm = (p: V): V => { const w = width(p[0]); return [0, 1, ((p[2] - Z0) / w - 0.5) * 1.8]; };
  const ao = (p: V) => clamp(0.3 + (p[1] - soil(H, (p[2] - Z0) / width(p[0])) + 0.1) * 1.5, 0.25, 1);
  if (kind === 'balls') {
    for (let x = x0 + 0.4; x < x1 - 0.2; x += R.r(0.9, 1.3)) {
      const w = width(x), t = R.r(0.4, 0.6), r = Math.min(0.6, w * 0.45) * R.r(0.85, 1.1);
      shrub(m, R, [x, soil(H, t) - 0.1, Z0 + t * w], r, r * 1.25 * tall, [11, 13, 10, 11], 'cardg');
    }
    return;
  }
  const rows = Math.max(2, Math.round(W / (far ? 0.9 : 0.45))), step = far ? 0.85 : 0.36;
  for (let j = 0; j < rows; j++) {
    for (let x = x0 + R.r(0, step); x < x1; x += step * R.r(0.8, 1.2)) {
      const t = (j + R.r(0.25, 0.75)) / rows, w = width(x), y = soil(H, t), z = Z0 + t * w;
      const drift = Math.sin(x * 0.55 + ph + j * 0.8) + 0.5 * Math.sin(x * 1.3 + ph * 2);
      const swell = 1 + 0.12 * Math.sin(x * 0.8 + ph + j) + R.r(-0.06, 0.06);
      const a = R.r(-1.3, 1.3), rt: V = [Math.cos(a), 0, Math.sin(a)];
      const strap = kind === 'strap' ? drift < 0.5 || t < 0.3 : kind === 'mixed' ? t < 0.4 + 0.2 * drift : false;
      if (strap) {
        const k = R.pick(drift > 0 ? [7, 9, 8, 9, 8] : [8, 9, 8, 9, 7]);
        const h = R.r(0.62, 0.78) * swell * (0.85 + 0.3 * t) * tall * (far ? 1.1 : 1);
        const up = norm([R.r(-0.15, 0.15), 1, (t - 0.5) * 0.8]);
        m.use(drift > 0.1 ? 'cfgrass' : drift < -0.8 ? 'cfdeep' : 'card', R.r(0.88, 1.15)).card(k, [x, y - 0.12, z], rt, up, (h / tall) * ASPECT[k]! * (far ? 1.5 : 1.2), h, nrm, ao, true, R.f() < 0.5);
      } else {
        const cells = kind === 'hedge' ? [11, 13, 11, 10] : kind === 'strap' ? [10, 11, 12, 10] : drift > 0.5 ? [15, 12, 10] : drift < -0.5 ? [11, 13, 10] : [10, 12, 10];
        const k = R.pick(cells), s = R.r(0.55, 0.75) * swell * (0.5 + 0.5 * tall) * (far ? 1.5 : 1);
        const lift = (kind === 'hedge' ? 0.3 : kind === 'strap' ? 0.2 + 0.15 * t : 0.25 + 0.25 * t) * tall * (kind === 'hedge' ? 1 : swell);
        const c: V = [x, y + lift - 0.08 * Math.abs(t - 0.5) * 2, z];
        m.use(kind === 'hedge' ? 'cfgold' : k === 13 ? 'cardg' : 'card', R.r(0.85, 1.12));
        for (const q of far ? [0] : [0, 1.57]) {
          const r2: V = [Math.cos(a + q), 0, Math.sin(a + q)];
          m.card(k, c, r2, norm([R.r(-0.3, 0.3), 1, (t - 0.5) * 0.8 + R.r(-0.3, 0.3)]), s * ASPECT[k]!, s, nrm, ao, false, R.f() < 0.5);
        }
      }
    }
  }
}

/** Cover over the rounded nose of a baked bed, which lies toward +x. */
export function nose(m: Mesh, kind: Cover, W: number, H: number, seed: number, tall = 1) {
  const R = new Rng(seed), rad = Math.min(1.2, W / 2), c = Z0 + W / 2;
  const n = Math.round((m.far ? 4 : 9) * (0.6 + W * 0.5));
  const nrm = (p: V): V => [p[0] - 0.4, 0.9, p[2] - c];
  const ao = (p: V) => clamp(0.3 + (p[1] - 0.25) * 1.2, 0.3, 1);
  for (let i = 0; i < n; i++) {
    const a = R.r(-1.5, 1.5), r = R.r(0.2, 0.85), o: V = [-Math.cos(a), 0, Math.sin(a)];
    const p: V = [o[0] * rad * r, 0.15 + (H + 0.05) * Math.cos(r * 1.4) - 0.1, c + (o[2] * W * r) / 2];
    const rt = norm(add([-o[2], 0, o[0]], [R.r(-0.5, 0.5), 0, R.r(-0.5, 0.5)]));
    if (kind === 'strap') {
      const k = R.pick([8, 9, 8, 9, 7]), h = R.r(0.58, 0.7) * tall;
      m.use('card', R.r(0.85, 1.1)).card(k, p, rt, norm([o[0] * 0.5, 1, o[2] * 0.5]), h * ASPECT[k]! * 1.1, h, nrm, ao, true, R.f() < 0.5);
    } else {
      const k = R.pick(kind === 'balls' ? [11, 13] : [10, 12, 15]), s = R.r(0.5, 0.65) * (0.5 + 0.5 * tall) * (m.far ? 1.3 : 1);
      m.use('card', R.r(0.85, 1.1)).card(k, add(p, [0, 0.2 * tall, 0]), rt, norm([o[0] * 0.4, 1, o[2] * 0.4]), s * ASPECT[k]!, s, nrm, ao, false, R.f() < 0.5);
    }
  }
}

/** Black and white kerb stones along the front of a bed. */
export function kerb(m: Mesh, L: number) {
  const R = new Rng(L * 3);
  m.occ((p) => 0.7 + 0.3 * clamp(p[1] / 0.25));
  for (let i = 0; i < Math.round(L); i++) {
    const a = i, b = i + 1, z0 = 0.04, z1 = 0.32, h = 0.27;
    m.use(i % 2 ? 'cfkerbw' : 'cfkerbk', R.r(0.9, 1.05));
    m.poly([[a, -0.3, z0], [b, -0.3, z0], [b, h - 0.04, z0], [a, h - 0.04, z0]], [0, 0, -1]);
    m.poly([[a, h - 0.04, z0], [b, h - 0.04, z0], [b, h, z0 + 0.04], [a, h, z0 + 0.04]], [0, 1, -1]);
    m.poly([[a, h, z0 + 0.04], [b, h, z0 + 0.04], [b, h, z1], [a, h, z1]], UP);
  }
}

/** Soil and back edging of a bed whose depth changes along x. */
export function tapered(m: Mesh, L: number, width: (x: number) => number, H: number) {
  const nu = Math.ceil(L / (m.far ? 3 : 1)), nv = m.far ? 3 : 5, R = new Rng(L);
  const P = (i: number, j: number): V => { const x = (L * i) / nu, t = j / nv; return [x, soil(H, t) - 0.04, Z0 + t * width(x)]; };
  m.occ(0.9).use('leaf');
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) m.poly([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], UP);
  for (let i = 0; i < nu; i++) {
    const a = (L * i) / nu + 0.006, b = (L * (i + 1)) / nu - 0.006, za = Z0 + width(a) - 0.05, zb = Z0 + width(b) - 0.05;
    m.occ((p) => 0.55 + 0.45 * clamp(p[1] / 0.3)).use('kerb', R.r(0.85, 1.08));
    m.poly([[a, 0.32, za], [b, 0.32, zb], [b, 0.32, zb + 0.13], [a, 0.32, za + 0.13]], UP);
    m.poly([[a, 0.1, za], [b, 0.1, zb], [b, 0.32, zb], [a, 0.32, za]], [0, 0, -1]);
    m.poly([[a, -0.2, za + 0.13], [b, -0.2, zb + 0.13], [b, 0.32, zb + 0.13], [a, 0.32, za + 0.13]], [0, 0, 1]);
  }
}
