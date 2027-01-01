import { clamp, cone, ell, smax, smin, ss } from './sdf';

/**
 * Serene crowned head in its own frame: eye line at y = 0, chin near -0.5, facing +z.
 * `FACE_GLSL` paints brows, lids and lips in the same frame.
 */
const g2 = (v: number, w: number) => Math.exp(-(v / w) * (v / w));
const eyeY = (ax: number) => { const t = clamp((ax - 0.08) / 0.155); return -0.02 - 0.008 * Math.sin(t * Math.PI) + 0.018 * t; };
const mouthY = (ax: number) => -0.3 + 0.9 * ax * ax;

export function face(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  let d = ell(x, y - 0.1, z + 0.05, 0.33, 0.4, 0.4);
  d = smin(d, ell(x, y + 0.14, z - 0.07, 0.29, 0.33, 0.31), 0.12);
  d = smin(d, ell(ax - 0.14, y + 0.15, z - 0.16, 0.135, 0.15, 0.18), 0.12);
  d = smin(d, ell(ax - 0.125, y + 0.3, z - 0.08, 0.115, 0.1, 0.16), 0.1);
  d = smin(d, ell(x, y + 0.42, z - 0.22, 0.1, 0.075, 0.11), 0.1);
  d = smin(d, ell(x, y + 0.45, z - 0.06, 0.16, 0.07, 0.15), 0.06);
  let neck = Math.hypot(x, (z + 0.05) * 1.05) - (0.185 + 0.08 * ss(-0.6, -0.95, y));
  neck += 0.004 * g2(y + 0.6 - 0.6 * x * x, 0.012) + 0.004 * g2(y + 0.66 - 0.6 * x * x, 0.012);
  neck = Math.max(neck, -0.95 - y, y + 0.1);
  d = smin(d, neck, 0.07);
  if (z > 0.1 && y > -0.45 && y < 0.22) {
    d = smax(d, -ell(ax - 0.15, y - 0.005, z - 0.4, 0.095, 0.05, 0.07), 0.07);
    d = smin(d, cone(ax, y, z, 0.06, 0.065, 0.335, 0.24, 0.085, 0.26, 0.025, 0.02), 0.07);
    d = smin(d, ell(ax - 0.155, y + 0.012, z - 0.305, 0.08, 0.04, 0.05), 0.035);
    const et = (ax - 0.08) / 0.155;
    if (et > -0.1 && et < 1.1 && z > 0.25) d += 0.005 * g2(y - eyeY(ax), 0.008) * ss(-0.1, 0.15, et) * ss(1.1, 0.85, et);
    let n = cone(x, y, z, 0, 0.05, 0.345, 0, -0.16, 0.425, 0.024, 0.033);
    n = smin(n, ell(x, y + 0.17, z - 0.43, 0.038, 0.034, 0.038), 0.03);
    n = smin(n, ell(ax - 0.045, y + 0.185, z - 0.39, 0.03, 0.026, 0.035), 0.03);
    d = smin(d, n, 0.035);
    const my = mouthY(ax);
    d = smin(d, ell(x, y - my, z - 0.345, 0.12, 0.07, 0.05), 0.06);
    if (ax < 0.13 && z > 0.28) {
      const fz = ss(0.3, 0.35, z);
      d -= 0.008 * ss(0.09, 0.045, ax) * g2(y - my - 0.015, 0.013) * fz;
      d -= 0.01 * ss(0.075, 0.035, ax) * g2(y - my + 0.02, 0.015) * fz;
      d += 0.009 * ss(0.09, 0.07, ax) * g2(y - my, 0.007) * fz;
      d += 0.006 * g2(y - my + 0.055, 0.02) * ss(0.08, 0.03, ax) * fz;
    }
  }
  if (ax > 0.24) {
    let e = ell(ax - 0.325, y + 0.07, z + 0.03, 0.035, 0.13, 0.07);
    e = smin(e, cone(ax, y, z, 0.322, -0.14, -0.02, 0.305, -0.36, 0.02, 0.03, 0.034), 0.04);
    e = smax(e, -ell(ax - 0.36, y + 0.08, z + 0.01, 0.025, 0.08, 0.035), 0.02);
    d = smin(d, e, 0.03);
  }
  return d;
}

export function hair(x: number, y: number, z: number): number {
  const ax = Math.abs(x);
  let d = ell(x, y - 0.12, z + 0.06, 0.355, 0.42, 0.43);
  const line = 0.17 + 0.045 * Math.sin(clamp(ax / 0.3) * Math.PI) - 0.5 * ss(0.02, -0.25, z) - 0.1 * ss(0.26, 0.33, ax);
  d = smax(d, line - y, 0.025);
  d += 0.0025 * Math.sin(Math.atan2(x, z) * 70 + y * 25);
  return d;
}

/** Tall tiered tiara. */
export function crown(x: number, y: number, z: number, tall = 1): number {
  const zz = (z + 0.06) / 1.17, r = Math.hypot(x, zz), a = Math.atan2(x, zz);
  const by = y - 0.26 + 0.04 * (1 - Math.cos(a));
  if (by < -0.2) return -0.1 - by;
  let d = Math.max(Math.abs(r - 0.36) - 0.025, Math.abs(by) - 0.045) - 0.006;
  d = Math.min(d, Math.hypot(r - 0.385, Math.abs(by) - 0.05) - 0.012);
  // beads on the band
  const bs = (Math.PI * 2) / 24, ba = a - Math.round(a / bs) * bs;
  d = Math.min(d, Math.hypot(r - 0.39, ba * r, by) - 0.022);
  // tapering core with tiers
  const H = 0.62 * tall, t = clamp((by - 0.05) / H);
  const core = 0.33 * Math.pow(1 - t * 0.85, 0.8) + 0.02;
  let c = Math.max(r - core - 0.012 * Math.sin(t * 22), by - 0.05 - H, -by);
  const ca = a * 18;
  c -= 0.012 * Math.sin(ca) * Math.sin(t * 22) + 0.012 * g2(Math.abs(((t * 3.5) % 1) - 0.5), 0.08);
  d = Math.min(d, c);
  // two rings of leaves
  for (let ring = 0; ring < 2; ring++) {
    const n = ring ? 6 : 8, sec = (Math.PI * 2) / n, aa = a + (ring ? 0 : 0), k = Math.round(aa / sec), la = aa - k * sec;
    const front = 1 - Math.abs(k) / (n / 2);
    const y0 = ring ? 0.05 + H * 0.42 : 0.04, L = (ring ? 0.3 + 0.22 * front : 0.24 + 0.36 * front * front * front) * tall;
    const s = (by - y0) / L;
    if (s < -0.05 || s > 1.05) continue;
    const sc = clamp(s), base = ring ? 0.25 : 0.37;
    const w = (ring ? 0.12 : 0.155) * Math.pow(Math.sin(Math.PI * (0.12 + 0.88 * Math.pow(sc, 0.8))), 0.8);
    const rr = base + 0.04 * Math.sin(sc * 2.6) - (ring ? 0.1 : 0.08) * sc;
    const u = la * r;
    let l = smax(smax(Math.abs(r - rr) - 0.02, Math.abs(u) - w, 0.015), (s - 1) * L, 0.015);
    l -= 0.012 * g2(Math.hypot(u * 1.3, (sc - 0.4) * L), 0.04);
    l += 0.01 * g2(Math.abs(u) - w * 0.62, 0.018) * ss(0.1, 0.3, sc);
    l -= 0.008 * g2(u, 0.02) * ss(0.5, 0.7, sc);
    l -= 0.008 * g2(Math.abs(u) - w * 0.85, 0.015);
    d = Math.min(d, l);
  }
  d = Math.min(d, cone(x, y, z, 0, 0.26 + H, -0.05, 0, 0.26 + H + 0.22 * tall, -0.05, 0.07, 0.012));
  d = smin(d, ell(x, y - 0.3 - H, z + 0.05, 0.085, 0.06, 0.085), 0.02);
  // ornaments over the ears
  const ax = Math.abs(x);
  d = Math.min(d, ell(ax - 0.38, y - 0.2, z + 0.04, 0.045, 0.09, 0.09));
  return d;
}

/** Returns (ink, lip) masks for a point in head space. */
export const FACE_GLSL = /* glsl */ `
vec2 btFace(vec3 p, float aa) {
  if (p.z < 0.2) return vec2(0.0);
  float ax = abs(p.x);
  aa = max(aa, 0.002);
  float bt = (ax - 0.05) / 0.23, bc = clamp(bt, 0.0, 1.0);
  float byy = 0.068 + 0.03 * sin(bc * 2.5) - 0.004;
  float bw = 0.008 * (1.0 - 0.65 * bc * bc) * smoothstep(0.0, 0.12, bc) ;
  float ink = (1.0 - smoothstep(bw - aa, bw + aa, abs(p.y - byy))) * step(0.001, bt) * step(bt, 1.0);
  float et = (ax - 0.08) / 0.155, ec = clamp(et, 0.0, 1.0), es = sin(ec * 3.1416);
  float ey = -0.02 - 0.008 * es + 0.018 * ec;
  float inE = step(0.0, et) * step(et, 1.0);
  float open_ = 0.016 * pow(es, 0.8), dy0 = p.y - ey;
  float lid = 1.0 - smoothstep(0.004 + 0.003 * es - aa, 0.004 + 0.003 * es + aa, abs(dy0 - open_));
  float inside = step(0.0, dy0) * step(dy0, open_);
  float pupil = inside * (1.0 - smoothstep(0.022, 0.026 + aa, abs(ax - 0.155)));
  ink = max(ink, max(lid, max(pupil, inside * 0.35)) * inE);
  ink = max(ink, 0.5 * (1.0 - smoothstep(0.002, 0.004 + aa, abs(dy0))) * inE);
  ink = max(ink, 0.3 * (1.0 - smoothstep(0.002, 0.005 + aa, abs(dy0 - 0.036 * es))) * inE);
  float my = -0.3 + 0.9 * ax * ax, dy = p.y - my;
  float lw = 1.0 - smoothstep(0.065, 0.09, ax);
  float th = (dy > 0.0 ? 0.022 : 0.028) * sqrt(max(0.0, 1.0 - ax * ax / 0.0081));
  float lip = (1.0 - smoothstep(th - aa, th + aa, abs(dy))) * lw;
  ink = max(ink, 0.6 * (1.0 - smoothstep(0.002, 0.005 + aa, abs(dy))) * lw);
  float urna = 1.0 - smoothstep(0.01, 0.012 + aa, length(vec2(p.x, p.y - 0.105)));
  return vec2(ink, max(lip, urna));
}
`;
