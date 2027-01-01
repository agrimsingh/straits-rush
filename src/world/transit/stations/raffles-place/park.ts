/** Planting and the bronze sculpture in Raffles Place park. */
import type { Rng } from '../../../../core/rng';
import type { MeshBuf, Surf, V3 } from '../../kit/mesh';
import { Q } from './finish';
import { PI, lathe } from './kit';

const GREENS = [0x4a7424, 0x5a8428, 0x3e6426, 0x6a8e2c, 0x527a2a];
const STRAPS = [0x46682a, 0x50722c, 0x3e602a, 0x5a7a2e];

const norm = (x: number, y: number, z: number): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mixc = (c: number, k: number) => [16, 8, 0].reduce((a, s) => a | (Math.min(255, Math.round(((c >> s) & 255) * k)) << s), 0);

/** Two-sided card centred on c, spanning half-vectors u and v, lit as part of a rounded mass. */
function card(o: MeshBuf, f: Surf, c: V3, u: V3, v: V3, n: V3) {
  const b = o.count;
  for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) o.vert(f, c[0] + u[0] * s + v[0] * t, c[1] + u[1] * s + v[1] * t, c[2] + u[2] * s + v[2] * t, n[0], n[1], n[2], (s + 1) / 2, (t + 1) / 2);
  o.tri(b, b + 1, b + 2); o.tri(b, b + 2, b + 3); o.tri(b, b + 2, b + 1); o.tri(b, b + 3, b + 2);
}

/** Dense bed of leafy shrubs over a rectangle, clothed to the ground. */
export function bed(o: MeshBuf, r: Rng, x0: number, z0: number, x1: number, z1: number, y: number, h = 1.0, density = 8) {
  const W = x1 - x0, D = z1 - z0, ph = r.range(0, 9);
  const H = (x: number, z: number) => {
    const u = x - x0, v = z - z0, e = Math.max(0, Math.min(u, W - u, v, D - v));
    const lump = 0.6 * Math.sin(u * 2.4 + ph) * Math.sin(v * 2.1 + ph * 2) + 0.4 * Math.sin(u * 4.1 - v * 3.5 + ph);
    return h * (0.8 + 0.2 * Math.min(1, e / 1.2)) * (0.95 + 0.3 * lump);
  };
  o.floor({ c: 0x2e2418, r: 0.95 }, x0, z0, x1, z1, y + 0.12);
  // A dark core deep inside the foliage only stops the eye seeing through.
  const I = 0.45;
  o.grid({ c: 0x243a16, p: Q.hedge, r: 0.95 }, Math.ceil(W / 1.2), Math.ceil(D / 1.2), (u, v) => {
    const x = x0 + I + u * (W - 2 * I), z = z0 + I + v * (D - 2 * I), edge = u === 0 || v === 0 || u === 1 || v === 1;
    return [x, y + (edge ? -0.1 : H(x, z) * 0.75), z];
  }, [W, D], true);
  const leaf = (k: number): Surf => ({ c: mixc(r.pick(GREENS), k), p: Q.spray, r: 0.65 });
  // Top of the mass.
  const n = Math.round(W * D * density);
  for (let i = 0; i < n; i++) {
    const x = x0 + r.range(0.15, W - 0.15), z = z0 + r.range(0.15, D - 0.15), deep = r.next() ** 0.6;
    const a = r.range(0, PI * 2), tilt = r.range(0.3, 1.3), s = r.range(0.38, 0.55), ca = Math.cos(a), sa = Math.sin(a);
    card(o, leaf(0.6 + 0.5 * deep), [x, y + H(x, z) * (0.55 + 0.45 * deep), z], [ca * s, 0, sa * s], [-sa * s * Math.cos(tilt), s * Math.sin(tilt), ca * s * Math.cos(tilt)], norm(-sa * 0.4, 1, ca * 0.4));
  }
  // Upright skirts on every side.
  const sides: [number, number, number, number, number, number][] = [[x0, z0, x1, z0, 0, -1], [x0, z1, x1, z1, 0, 1], [x0, z0, x0, z1, -1, 0], [x1, z0, x1, z1, 1, 0]];
  for (const [ax, az, bx, bz, nx, nz] of sides) {
    const L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, m = Math.round(L * h * density * 1.1);
    for (let i = 0; i < m; i++) {
      const t = r.range(0.1, L - 0.1), px = ax + tx * t, pz = az + tz * t, top = H(px, pz), k = r.range(0.25, top), out = r.range(-0.35, 0.08) - (k / top) ** 3 * 0.2;
      const s = r.range(0.34, 0.48), yaw = r.range(-0.9, 0.9), lean = r.range(-0.1, 0.6);
      const ux = tx * Math.cos(yaw) + nx * Math.sin(yaw), uz = tz * Math.cos(yaw) + nz * Math.sin(yaw);
      card(o, leaf(0.55 + 0.5 * (k / top)), [px + nx * out, y + k, pz + nz * out], [ux * s, 0, uz * s], [-nx * s * lean, s * (1 - lean * 0.4), -nz * s * lean], norm(nx * 0.8, 0.7, nz * 0.8));
    }
  }
}

/** One strap leaf rising from p and arching over. */
function strap(o: MeshBuf, f: Surf, p: V3, a: number, L: number, up: number, w: number) {
  const c = Math.cos(a), s = Math.sin(a), b = o.count, n = norm(c * 0.7, 0.7, s * 0.7);
  for (let j = 0; j <= 2; j++) {
    const t = j / 2, d = L * t * Math.cos(up) * (0.8 + 0.4 * t), yy = p[1] + L * (Math.sin(up) * t - 0.7 * t * t * (1.25 - up * 0.6));
    const ww = w * (j === 2 ? 0.1 : j ? 1 : 0.6);
    for (const e of [-1, 1]) o.vert(f, p[0] + c * d - s * e * ww, yy, p[2] + s * d + c * e * ww, n[0], n[1], n[2], (e + 1) / 2, t);
    if (j) { const q = b + j * 2; o.tri(q - 2, q - 1, q + 1); o.tri(q - 2, q + 1, q); o.tri(q - 2, q + 1, q - 1); o.tri(q - 2, q, q + 1); }
  }
}

/** Crown of strap leaves radiating from a stem tip. */
function crown(o: MeshBuf, r: Rng, p: V3, L: number, col: number) {
  const a0 = r.range(0, PI);
  for (let i = 0; i < 5; i++) {
    const a = a0 + (i / 5) * PI, c = Math.cos(a), s = Math.sin(a), R = L * r.range(1.0, 1.2);
    // The fan's root sits at uv (0.5, 0.35).
    card(o, { c: mixc(col, r.range(0.9, 1.1)), p: Q.frond, r: 0.8 }, [p[0], p[1] + R * 0.3, p[2]], [c * R, 0, s * R], [0, R, 0], norm(-s * 0.3, 1, c * 0.3));
  }
  const f: Surf = { c: col, p: Q.strap, r: 0.75 };
  for (let i = 0; i < 10; i++) strap(o, f, p, (i / 10) * PI * 2 + r.range(0, 0.5), L * r.range(0.9, 1.2), r.range(0.5, 1.45), 0.05);
}

/** Clump of tall stems, each ending in a crown of upright strap leaves. */
export function clump(o: MeshBuf, r: Rng, x: number, y: number, z: number, stems = 4, tall = 1) {
  const bark: Surf = { c: 0x5e5446, r: 0.9 }, col = r.pick(STRAPS);
  for (let k = 0; k < stems; k++) {
    const a = (k / stems) * PI * 2 + r.range(0, 1), h = r.range(1.3, 4.0) * tall, d = r.range(0.25, 0.8);
    const p: V3 = [x + Math.cos(a) * d, y + h, z + Math.sin(a) * d];
    o.tube(bark, [x + Math.cos(a) * 0.15, y - 0.1, z + Math.sin(a) * 0.15], p, 0.06, 4, false, 0.045);
    crown(o, r, p, r.range(1.0, 1.3), col);
  }
}

/** Smooth patch over a grid of points, wound to face `out`. */
function patch(o: MeshBuf, f: Surf, P: V3[][], out: (i: number, j: number) => V3) {
  const ni = P.length, nj = P[0].length, b = o.count;
  for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
    const du = sub(P[Math.min(ni - 1, i + 1)][j], P[Math.max(0, i - 1)][j]), dv = sub(P[i][Math.min(nj - 1, j + 1)], P[i][Math.max(0, j - 1)]);
    let n = norm(...cross(du, dv)); if (dot(n, out(i, j)) < 0) n = [-n[0], -n[1], -n[2]];
    const p = P[i][j]; o.vert(f, p[0], p[1], p[2], n[0], n[1], n[2], i / (ni - 1), j / (nj - 1));
  }
  for (let i = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) {
    const q = b + i * nj + j, g = cross(sub(P[i + 1][j], P[i][j]), sub(P[i][j + 1], P[i][j]));
    if (dot(g, out(i, j)) >= 0) { o.tri(q, q + nj, q + nj + 1); o.tri(q, q + nj + 1, q + 1); } else { o.tri(q, q + nj + 1, q + nj); o.tri(q, q + 1, q + nj + 1); }
  }
}

interface Sec { x: number; y: number; z: number; /** half width in the XY plane */ w: number; /** half depth across it */ d: number }

/** Cast member swept along a path in the XY plane with a rounded section. `cup` bows the section across its depth. */
function sweep(o: MeshBuf, f: Surf, n: number, at: (t: number) => Sec, cup = 0, m = 10) {
  const S = Array.from({ length: n + 1 }, (_, i) => at(i / n));
  const N = S.map((_, i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return [-(b.y - a.y) / l, (b.x - a.x) / l]; });
  const sq = (v: number) => Math.sign(v) * Math.abs(v) ** 0.55;
  const off = (i: number, j: number): [number, number] => { const a = (j / m) * PI * 2, cz = sq(Math.cos(a)); return [sq(Math.sin(a)) * S[i].w + cup * (cz * cz - 0.4), cz * S[i].d]; };
  const P = S.map((s, i) => Array.from({ length: m + 1 }, (_, j): V3 => { const [a, c] = off(i, j); return [s.x + N[i][0] * a, s.y + N[i][1] * a, s.z + c]; }));
  patch(o, f, P, (i, j) => { const a = (j / m) * PI * 2; return [N[i][0] * Math.sin(a), N[i][1] * Math.sin(a), Math.cos(a)]; });
  for (const [i, sg] of [[0, -1], [n, 1]]) {
    const t: V3 = [N[i][1] * sg, -N[i][0] * sg, 0], c = o.vert(f, S[i].x, S[i].y, S[i].z, t[0], t[1], 0, 0.5, 0.5);
    for (let j = 0; j < m; j++) o.vert(f, ...P[i][j], t[0], t[1], 0, 0.5, 0.5);
    for (let j = 0; j < m; j++) {
      const A = P[i][j], B = P[i][j + 1], C: V3 = [S[i].x, S[i].y, S[i].z], k = c + 1 + j, k2 = c + 1 + ((j + 1) % m);
      if (dot(cross(sub(A, C), sub(B, C)), t) >= 0) o.tri(c, k, k2); else o.tri(c, k2, k);
    }
  }
}

/** Rendition after Aw Tee Hong's "Struggle for Survival": a hull of two curved beams, a cupped sail and prongs on a round pedestal. Spans local x. */
export function sculpture(o: MeshBuf, x: number, y: number, z: number, rot: number) {
  const br: Surf = { c: 0x5e5854, p: Q.bronze, r: 0.26, m: 0.9 }, sail: Surf = { ...br, c: 0x6e6864, r: 0.24 };
  const stone: Surf = { c: 0x7a5a4c, p: Q.plinth, r: 0.7 }, base: Surf = { c: 0x3c3c3e, p: Q.pave, r: 0.6 };
  o.disc(base, x, y + 0.04, z, 1.3, 24);
  lathe(o, base, x, y - 0.05, z, [[1.3, 0], [1.3, 0.09]], 24);
  lathe(o, stone, x, y, z, [[0.68, 0], [0.68, 2.05], [0.36, 2.05], [0.36, 2.5]], 24);
  o.at(x, y + 2.4, z, rot, () => {
    const keel = (px: number) => 0.15 + 0.1 * px * px;
    // Two beams splay apart from the keel, each ending in a hooked prong.
    for (const [sg, x0, x1, lift] of [[1, -2.8, 2.6, 0.1], [-1, -2.5, 3.0, 0]]) {
      const spread = (px: number) => sg * (0.2 + 0.12 * Math.abs(px));
      sweep(o, br, 18, (t) => { const px = x0 + (x1 - x0) * t; return { x: px, y: keel(px) + lift, z: spread(px), w: 0.17 + 0.12 * Math.sin(t * PI), d: 0.14 }; });
      const prong = (px: number, lean: number, len: number, w: number) => {
        const y0 = keel(px) + lift, zz = spread(px);
        sweep(o, br, 8, (t) => ({ x: px + lean * t * t, y: y0 + len * t, z: zz + sg * 0.08 * t, w: w * (1 - 0.7 * t) + 0.02, d: 0.1 - 0.04 * t }), 0, 8);
      };
      prong(x0 + 0.12, 0.8, 1.5, 0.32);
      prong(x1 - 0.08, -0.6, 1.3, 0.16);
      if (sg > 0) prong(-1.7, 0.5, 1.05, 0.24); else prong(2.0, -0.25, 1.0, 0.13);
    }
    sweep(o, br, 6, (t) => ({ x: -1.6 + 3.2 * t, y: keel(-1.6 + 3.2 * t) - 0.06, z: 0, w: 0.16, d: 0.42 }));
    // Broad sail curving up and over, cupped across its width and turned a little off the hull.
    o.at(0, 0, 0, 0.6, () => sweep(o, sail, 20, (t) => {
      const a = PI * (1.3 - t * 0.84), R = 1.6;
      return { x: 0.8 + Math.cos(a) * R, y: 1.55 + Math.sin(a) * R, z: 0, w: 0.12 - 0.04 * t, d: 0.55 + 0.5 * t };
    }, 0.4, 16));
  });
}
