import { lerp, type MeshBuilder, type Surf } from '../_kit/kit';

export interface WaveSpec {
  /** Rear and front x of the longest wave. */
  x0: number; x1: number;
  /** Half width of the whole group. */
  hw: number;
  y0: number; h: number;
  /** Waves on each side of the core. */
  fins: number;
  /** Half width of the solid core under the statue. */
  core: number;
}

export interface WaveLook {
  /** Per wave: crest surface, then the bands running down each side as [surface, height in metres at full scale]. The last band reaches the foot. */
  sets: readonly { top: Surf; bands: readonly (readonly [Surf, number])[] }[];
}

/** Height profile 0..1 along a wave: swell behind, trough under the body, crest and plunge in front. */
function crest(t: number, k: number) {
  const swell = 0.68 + 0.06 * Math.sin(t * 7 + k * 1.6 + 0.4);
  const c = 0.76 - k * 0.16 + 0.04 * Math.sin(k * 11);
  const hump = 0.32 * Math.exp(-(((t - c) / 0.15) ** 2)) + 0.14 * Math.exp(-(((t - 0.24 - k * 0.06) / 0.13) ** 2));
  const rear = t < 0.26 ? Math.sqrt(1 - (1 - t / 0.26) ** 2) : 1;
  const f = c + 0.05, front = t > f ? Math.sqrt(Math.max(0, 1 - ((t - f) / (1 - f)) ** 1.8)) : 1;
  return (swell + hump) * rear * front;
}

/** One cross-section point: z offset, drop below the crest (m, Infinity = foot), sideways tilt of the normal, glow, ao. */
type Q = [number, number, number, number, number];

/** Floodlight pools along the base. */
const pool = (x: number, z: number) => 0.15 + 1.3 * Math.exp(-(((x - 1.8) / 1.3) ** 2)) + 0.8 * Math.exp(-(((x + 1.4) / 0.9) ** 2)) + 0.1 * Math.sin(z * 3);

/** Glass-mosaic wave base: broad waves running fore and aft, each with long bands of colour following its crest. */
export function waves(b: MeshBuilder, w: WaveSpec, look: WaveLook, nu: number) {
  const pitch = (w.hw - w.core) / w.fins, L = w.x1 - w.x0, sc = w.h / 1.35;
  const detail = b.lod < 2;
  let g = 1, o = 1;
  b.shade({ glow: (x, _y, z) => g * pool(x / sc, z / sc), ao: () => o }, () => {
    // [palette index, centre z, half width, rear x, front x, height, outer fraction]
    const specs: number[][] = [];
    if (b.near && w.core > 0.5) {
      const c = w.core / 1.5;
      for (let q = -1; q <= 1; q++) specs.push([q + 3, q * c, c / 2, w.x0, w.x1 - 0.15 * Math.abs(q), w.h * (1.04 - 0.05 * Math.abs(q)), 0.15 * Math.abs(q)]);
    } else specs.push([0, 0, w.core, w.x0, w.x1, w.h, 0]);
    for (let i = -w.fins; i <= w.fins; i++) {
      if (!i) continue;
      const s = Math.abs(i), k = s / w.fins;
      const j = Math.sin(s * 2.4 + (i > 0 ? 0 : 1.3));
      specs.push([s, Math.sign(i) * (w.core + (s - 0.5) * pitch), pitch * 0.5, w.x0 + L * (0.16 * k * k + 0.02 * j), w.x1 - L * (0.28 * k * k + 0.03 * j), w.h * (1 - 0.45 * k ** 1.2 + 0.04 * j), k]);
    }
    for (const [s, zc, half, x0, x1, hh, k] of specs) {
      const xs: number[] = [], ys: number[] = [], acc: number[] = [0];
      for (let j = 0; j <= nu; j++) {
        const t = j / nu, u = lerp(t, 0.5 - 0.5 * Math.cos(t * Math.PI), 0.6);
        xs.push(lerp(x0, x1, u)); ys.push(w.y0 + hh * crest(u, k));
        if (j) acc.push(acc[j - 1] + Math.hypot(xs[j] - xs[j - 1], ys[j] - ys[j - 1]));
      }
      const { top, bands } = look.sets[s % look.sets.length];
      const r = Math.min(half * 0.35, 0.06 * sc);
      // Right half of the section, from the crest outward and down.
      const R: [Q, Q, Surf][] = [];
      if (detail) {
        R.push([[0, 0, 0, 1.0, 1], [b.near ? half - r : half, 0, 0.25, 1.8, 1], top]);
        if (b.near) R.push([[half - r, 0, 0.25, 2.4, 1], [half, r, 0.85, 2.4, 1], top]);
        const list = b.near ? bands : [bands[0], [bands[bands.length - 1][0], 0] as const];
        let d = b.near ? r : 0;
        list.forEach(([surf, hgt], i) => {
          const last = i === list.length - 1, e = last ? Infinity : d + hgt * sc;
          const gl = (q: number) => 0.15 + 0.85 * Math.exp(-q / (0.25 * sc)), ao = (q: number) => 1 - 0.35 * Math.min(1, q / sc);
          R.push([[half, d, i || !b.near ? 1 : 0.85, gl(d), ao(d)], [half, e, 1, last ? 0.1 : gl(e), last ? 0.65 : ao(e)], surf]);
          d = e;
        });
      } else R.push([[0, 0, 0, 2.4, 1], [half, 0, 0, 2.4, 1], top], [[half, 0, 1, 0.8, 0.9], [half, Infinity, 1, 0.4, 0.6], bands[bands.length - 1][0]]);
      for (const side of [-1, 1]) for (const [A, B, surf] of R) {
        b.begin(surf);
        const flat = A[0] !== B[0];
        let prev: number[] = [];
        for (let j = 0; j <= nu; j++) {
          const a = Math.max(0, j - 1), c = Math.min(nu, j + 1);
          const l = Math.hypot(xs[c] - xs[a], ys[c] - ys[a]) || 1, nx = -(ys[c] - ys[a]) / l, ny = (xs[c] - xs[a]) / l;
          const cur = [A, B].map(([z, d, tilt, gl, ao]) => {
            const y = Math.max(w.y0, ys[j] - d), m = 1 - tilt;
            g = gl; o = ao;
            return b.vert(xs[j], y, zc + side * z, nx * m, ny * m, side * tilt, acc[j], flat ? zc + side * z : -Math.min(d, ys[j] - w.y0));
          });
          if (j) {
            if (side > 0) { b.tri(prev[0], prev[1], cur[1]); b.tri(prev[0], cur[1], cur[0]); }
            else { b.tri(prev[0], cur[1], prev[1]); b.tri(prev[0], cur[0], cur[1]); }
          }
          prev = cur;
        }
      }
      // A low swell grows out of the foot of the outermost wave on each side and tapers away at both ends.
      if (detail && k === 1) {
        const side = Math.sign(zc), m = b.pick(4, 2), step = b.pick(1, 2);
        b.begin(bands[bands.length - 1][0]);
        let prev: number[] = [];
        for (let j = 0; j <= nu; j = Math.min(nu, j + step)) {
          const t = j / nu, taper = Math.sin(Math.PI * t) ** 0.7;
          const hgt = Math.min(ys[j] - w.y0, (0.2 + 0.06 * Math.sin(t * 9 + s)) * sc) * taper, out = 0.16 * sc * taper;
          const cur: number[] = [];
          for (let q = 0; q <= m; q++) {
            const p = (q / m) * Math.PI / 2, cp = Math.cos(p), sp = Math.sin(p);
            // concave fillet from the flank down to the water
            g = 0.15 + 0.2 * cp; o = 0.55 + 0.3 * sp;
            cur.push(b.vert(xs[j], w.y0 + hgt * (1 - sp), zc + side * (half + out * (1 - cp)), 0, sp, side * cp, acc[j], -hgt + p * out));
          }
          if (j) for (let q = 0; q < m; q++) {
            if (side > 0) { b.tri(prev[q], prev[q + 1], cur[q + 1]); b.tri(prev[q], cur[q + 1], cur[q]); }
            else { b.tri(prev[q], cur[q + 1], prev[q + 1]); b.tri(prev[q], cur[q], cur[q + 1]); }
          }
          prev = cur;
          if (j === nu) break;
        }
      }
    }
  });
}
