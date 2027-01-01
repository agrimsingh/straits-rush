/**
 * Procedural, deterministic textures shared by every kart. Two samplers in total:
 *  - a tiling array of detail layers: R,G = normal xy, B = height, A = variation
 *  - a decal atlas of signed distance fields (digits, league badge, sidewall marks).
 */
import * as THREE from 'three';

export const LAYER = { noise: 0, flake: 1, carbon: 2, leather: 3, wood: 4, weave: 5, brushed: 6, grain: 7, finish: 8, road: 9, scuff: 10 } as const;

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Tiling value noise on an n x n grid with cx x cy cells. */
function noise(n: number, cx: number, cy: number, r: () => number): Float32Array {
  const g = new Float32Array(cx * cy); for (let i = 0; i < g.length; i++) g[i] = r();
  const o = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * cy, y0 = fy | 0, y1 = (y0 + 1) % cy; let ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * cx, x0 = fx | 0, x1 = (x0 + 1) % cx; let tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
      const a = g[y0 * cx + x0], b = g[y0 * cx + x1], c = g[y1 * cx + x0], d = g[y1 * cx + x1];
      o[y * n + x] = a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
    }
  }
  return o;
}
function fbm(n: number, cx: number, cy: number, oct: number, r: () => number) {
  const o = new Float32Array(n * n); let amp = 0.5, tot = 0;
  for (let k = 0; k < oct && cx << k <= n / 2 && cy << k <= n / 2; k++) {
    const l = noise(n, cx << k, cy << k, r);
    for (let i = 0; i < o.length; i++) o[i] += l[i] * amp;
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < o.length; i++) o[i] = Math.min(1, Math.max(0, (o[i] / tot - 0.5) * 1.8 + 0.5));
  return o;
}
function cells(n: number, c: number, r: () => number) {
  const px = new Float32Array(c * c), py = new Float32Array(c * c), id = new Float32Array(c * c);
  for (let i = 0; i < c * c; i++) { px[i] = r(); py[i] = r(); id[i] = r(); }
  const h = new Float32Array(n * n), v = new Float32Array(n * n);
  // Neighbour offsets for the current cell.
  const ox = new Float64Array(9), oy = new Float64Array(9), ok = new Int32Array(9);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * c, iy = fy | 0;
    let last = -1;
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * c, ix = fx | 0;
      if (ix !== last) {
        last = ix;
        for (let j = 0; j < 9; j++) {
          const a = ix + (j % 3) - 1, b = iy + ((j / 3) | 0) - 1, k = ((b + c) % c) * c + ((a + c) % c);
          ox[j] = a + px[k]; oy[j] = (b + py[k] - fy) ** 2; ok[j] = k;
        }
      }
      let d1 = 9, d2 = 9, k1 = 0;
      for (let j = 0; j < 9; j++) {
        const dx = ox[j] - fx, d = dx * dx + oy[j];
        if (d < d1) { d2 = d1; d1 = d; k1 = ok[j]; } else if (d < d2) d2 = d;
      }
      const i = y * n + x;
      h[i] = Math.min(1, (Math.sqrt(d2) - Math.sqrt(d1)) * 2.2); v[i] = id[k1];
    }
  }
  return { h, v };
}

const u8 = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));

/** `rich` adds the finish and road-film layers used by the hero material. */
export function makeDetailTexture(n = 256, rich = false): THREE.DataArrayTexture {
  const LAYERS = rich ? 11 : 8;
  const data = new Uint8Array(n * n * 4 * LAYERS), r = rng(20260);
  const put = (layer: number, h: Float32Array, v: Float32Array, strength: number, nx?: Float32Array, ny?: Float32Array) => {
    strength *= n / 256;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, o = (layer * n * n + i) * 4;
      const dx = nx ? nx[i] : (h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)]) * strength;
      const dy = ny ? ny[i] : (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]) * strength;
      data[o] = u8(0.5 - dx * 0.5); data[o + 1] = u8(0.5 - dy * 0.5); data[o + 2] = u8(h[i]); data[o + 3] = u8(v[i]);
    }
  };
  put(LAYER.noise, fbm(n, 6, 6, 4, r), fbm(n, 4, 4, 5, r), 4);
  {
    // Flakes: 2x2 texels per facet.
    const hx = new Float32Array(n * n), hy = new Float32Array(n * n), h = new Float32Array(n * n), v = new Float32Array(n * n);
    for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x += 2) {
      const a = r() * 2 - 1, b = r() * 2 - 1, c = r(), d = r();
      for (let k = 0; k < 4; k++) { const i = (y + (k >> 1)) * n + x + (k & 1); hx[i] = a; hy[i] = b; h[i] = c; v[i] = d; }
    }
    put(LAYER.flake, h, v, 1, hx, hy);
  }
  {
    // 2x2 twill, 8 tows per tile.
    const h = new Float32Array(n * n), v = new Float32Array(n * n), T = 8, w = n / T;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const cx = (x / w) | 0, cy = (y / w) | 0, fx = (x % w) / w, fy = (y % w) / w;
      const k = (cx + cy) % 4, horiz = k < 2;
      const across = horiz ? fy : fx, along = horiz ? (k + fx) / 2 : (k - 2 + fy) / 2;
      const prof = Math.pow(Math.sin(across * Math.PI), 0.5), len = Math.pow(Math.sin(along * Math.PI), 0.35);
      const fib = 0.5 + 0.5 * Math.sin(across * Math.PI * 10);
      h[y * n + x] = prof * (0.45 + 0.55 * len) * (0.93 + 0.07 * fib);
      v[y * n + x] = (horiz ? 0.25 : 0.8) * (0.6 + 0.4 * len) + 0.08 * fib;
    }
    put(LAYER.carbon, h, v, 2.2);
  }
  {
    const c = cells(n, 28, r), m = fbm(n, 8, 8, 3, r), h = new Float32Array(n * n), v = new Float32Array(n * n);
    for (let i = 0; i < h.length; i++) { h[i] = Math.sqrt(c.h[i]) * 0.8 + m[i] * 0.2; v[i] = 0.5 + (c.v[i] - 0.5) * 0.3 + (m[i] - 0.5) * 0.5; }
    put(LAYER.leather, h, v, 0.9);
  }
  {
    // Grain runs along U.
    const warp = fbm(n, 2, 3, 3, r), fine = fbm(n, 4, 64, 2, r), pore = noise(n, 16, 128, r);
    const h = new Float32Array(n * n), v = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, t = (y / n) * 7 + (warp[i] - 0.5) * 3.2, f = t - Math.floor(t);
      const ring = Math.pow(f, 3) * (1 - Math.max(0, (f - 0.92) * 12));
      v[i] = 0.72 - ring * 0.45 + (fine[i] - 0.5) * 0.4 - (pore[i] > 0.78 ? 0.2 : 0);
      h[i] = 0.5 + (fine[i] - 0.5) * 0.6 - ring * 0.2 - (pore[i] > 0.78 ? 0.25 : 0);
    }
    put(LAYER.wood, h, v, 1.2);
  }
  {
    const h = new Float32Array(n * n), v = new Float32Array(n * n), T = 32, w = n / T, m = fbm(n, 8, 8, 3, r);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const cx = (x / w) | 0, cy = (y / w) | 0, fx = (x % w) / w, fy = (y % w) / w, i = y * n + x;
      const o = (cx + cy) & 1; h[i] = Math.sin((o ? fx : fy) * Math.PI) * (0.6 + 0.4 * Math.sin((o ? fy : fx) * Math.PI));
      v[i] = 0.5 + (m[i] - 0.5) * 0.5 + (h[i] - 0.5) * 0.3;
    }
    put(LAYER.weave, h, v, 0.7);
  }
  {
    const a = fbm(n, 4, 128, 1, r), b = fbm(n, 8, 64, 2, r), h = new Float32Array(n * n);
    for (let i = 0; i < h.length; i++) h[i] = a[i] * 0.6 + b[i] * 0.4;
    put(LAYER.brushed, h, fbm(n, 3, 12, 3, r), 0.5);
  }
  {
    const a = fbm(n, 64, 64, 2, r); put(LAYER.grain, a, fbm(n, 16, 16, 3, r), 1.0);
  }
  if (rich) {
    const k = n / 256;
    {
      // Paint finish: RG soft panel waviness, B smudges and water spots, A swirl marks and fine scratches.
      const wave = fbm(n, 5, 5, 2, r), smudge = fbm(n, 4, 4, 5, r), spots = fbm(n, 32, 32, 1, r), scratch = new Float32Array(n * n), h = new Float32Array(n * n);
      for (let i = 0; i < h.length; i++) {
        const spot = Math.max(0, 1 - Math.abs(spots[i] - 0.82) * 25) * 0.3;
        h[i] = Math.min(1, Math.max(0, (smudge[i] - 0.35) * 1.6) * 0.8 + spot);
      }
      for (let s = 0; s < 90; s++) {
        let x = r() * n, y = r() * n, a = (r() < 0.7 ? 0 : r() * 3.14) + (r() - 0.5) * 0.5;
        const len = (20 + r() * 90) * k, bend = (r() - 0.5) * 0.02 / k, w = 0.3 + r() * 0.7;
        for (let i = 0; i < len; i++) {
          const o = (((y | 0) % n) + n) % n * n + ((((x | 0) % n) + n) % n);
          scratch[o] = Math.max(scratch[o], w * Math.sin((i / len) * Math.PI));
          x += Math.cos(a); y += Math.sin(a); a += bend;
        }
      }
      // Clusters of concentric polishing swirls.
      for (let c = 0; c < 14; c++) {
        const cx = r() * n, cy = r() * n;
        for (let s = 0; s < 16; s++) {
          const rad = (6 + r() * 50) * k, a0 = r() * 6.28, span = 0.6 + r() * 2.2, w = 0.25 + r() * 0.5, steps = Math.ceil(rad * span);
          for (let i = 0; i < steps; i++) {
            const a = a0 + (i / steps) * span, x = Math.floor(cx + Math.cos(a) * rad), y = Math.floor(cy + Math.sin(a) * rad);
            const o = (((y % n) + n) % n) * n + (((x % n) + n) % n);
            scratch[o] = Math.max(scratch[o], w * Math.sin((i / steps) * Math.PI));
          }
        }
      }
      put(LAYER.finish, h, scratch, 0);
      // Replace the normals with the broad waviness.
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const o = (LAYER.finish * n * n + y * n + x) * 4;
        data[o] = u8(0.5 - (wave[y * n + ((x + 1) % n)] - wave[y * n + ((x + n - 1) % n)]) * 12 * k);
        data[o + 1] = u8(0.5 - (wave[((y + 1) % n) * n + x] - wave[((y + n - 1) % n) * n + x]) * 12 * k);
      }
    }
    {
      // Road film: R streaks along V, G speckle, B broad patches, A rubber grain.
      const streak = fbm(n, 24, 3, 4, r), patch = fbm(n, 5, 5, 6, r), grit = fbm(n, 48, 48, 3, r), speck = noise(n, 96, 96, r);
      for (let i = 0; i < n * n; i++) {
        const o = (LAYER.road * n * n + i) * 4;
        data[o] = u8(streak[i]);
        data[o + 1] = u8((speck[i] - 0.72) * 6);
        data[o + 2] = u8(patch[i]);
        data[o + 3] = u8(grit[i]);
      }
    }
    {
      // Scuffed rubber: B height of torn grain and pick-up, A short irregular scuffs, mostly along U.
      const c = cells(n, 40, r), clump = fbm(n, 10, 10, 4, r), fine = fbm(n, 96, 96, 2, r);
      const h = new Float32Array(n * n), v = new Float32Array(n * n);
      for (let i = 0; i < h.length; i++) {
        const lump = c.v[i] > 0.72 ? Math.min(1, c.h[i] * 1.6) * 0.35 : 0;
        h[i] = 0.4 + (fine[i] - 0.5) * 0.5 + (c.h[i] - 0.5) * 0.2 * clump[i] + lump * clump[i];
        v[i] = 0.15 + 0.25 * fine[i] * clump[i];
      }
      for (let s = 0; s < 2600; s++) {
        let x = r() * n, y = r() * n, a = (r() < 0.65 ? 0 : r() * 3.14) + (r() - 0.5) * 0.9;
        const L = (4 + r() * r() * 26) * k, w = (0.5 + r() * 0.5) * (0.5 + clump[(y | 0) * n + (x | 0)]);
        for (let i = 0; i < L; i++) {
          const o = ((((y | 0) % n) + n) % n) * n + ((((x | 0) % n) + n) % n), t = Math.sin((i / L) * Math.PI) * w;
          v[o] = Math.max(v[o], 0.2 + t * 0.9); h[o] -= 0.1 * t;
          const o2 = (o + n) % (n * n); v[o2] = Math.max(v[o2], 0.2 + t * 0.6);
          x += Math.cos(a); y += Math.sin(a); a += (r() - 0.5) * 0.3;
        }
      }
      put(LAYER.scuff, h, v, 1.6);
    }
  }
  const t = new THREE.DataArrayTexture(data, n, n, LAYERS);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = rich ? 8 : 4; t.needsUpdate = true; t.name = 'kart-detail';
  t.userData.shared = true;
  return t;
}

// ---------- decal SDF atlas ----------
// 1024 x 512 atlas. Digits: 128 px cells, 8 per row. Badge: 256 px square at (0, 256).
// Sidewall marks: 768 x 64 strip at (256, 256).
type Seg = [number, number, number, number];
const line = (pts: number[][]): Seg[] => pts.slice(1).map((p, i) => [pts[i][0], pts[i][1], p[0], p[1]] as Seg);
const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 14): Seg[] => {
  const pts: number[][] = [];
  for (let i = 0; i <= n; i++) { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  return line(pts);
};
/** Wide, squared racing digits in a box x -0.5..0.5, y -0.5..0.5 (centre lines). */
function glyph(d: number): Seg[] {
  const X = 0.5, Y = 0.5, R = 0.28;
  const rr = (x0: number, y0: number, x1: number, y1: number, R = Math.min(0.28, (y1 - y0) / 2 - 0.01)) => [...arc(x1 - R, y1 - R, R, R, 0, 90, 5), ...line([[x1 - R, y1], [x0 + R, y1]]), ...arc(x0 + R, y1 - R, R, R, 90, 180, 5), ...line([[x0, y1 - R], [x0, y0 + R]]), ...arc(x0 + R, y0 + R, R, R, 180, 270, 5), ...line([[x0 + R, y0], [x1 - R, y0]]), ...arc(x1 - R, y0 + R, R, R, 270, 360, 5), ...line([[x1, y0 + R], [x1, y1 - R]])];
  switch (d) {
    case 0: return rr(-X, -Y, X, Y);
    case 1: return line([[0.12, -Y], [0.12, Y], [-0.38, 0.25]]);
    case 2: return [...arc(-X + R, Y - R, R, R, 180, 90, 5), ...line([[-X + R, Y], [X - R, Y]]), ...arc(X - R, Y - R, R, R, 90, 0, 5), ...arc(X - R, R * 0.9, R, R, 0, -90, 5), ...line([[X - R, -0.03], [-X + R, -0.03]]), ...arc(-X + R, -0.03 - R, R, R, 90, 180, 5), ...line([[-X, -0.03 - R], [-X, -Y], [X, -Y]])];
    case 3: return [...line([[-X, Y], [X - R, Y]]), ...arc(X - R, Y - R * 0.8, R, R * 0.8, 90, 0, 5), ...arc(X - R, R * 0.8 + 0.02, R, R * 0.8, 0, -90, 5), ...line([[X - R, 0.02], [-0.25, 0.02]]), ...arc(X - R, 0.02 - R * 0.8, R, R * 0.8, 90, 0, 5), ...arc(X - R, -Y + R * 0.8, R, R * 0.8, 0, -90, 5), ...line([[X - R, -Y], [-X, -Y]])];
    case 4: return [...line([[0.28, -Y], [0.28, Y], [-X, -0.2], [X + 0.08, -0.2]])];
    case 5: return [...line([[X, Y], [-X + 0.04, Y], [-X + 0.02, 0.1], [X - R, 0.1]]), ...arc(X - R, 0.1 - R, R, R, 90, 0, 5), ...line([[X, 0.1 - R], [X, -Y + R]]), ...arc(X - R, -Y + R, R, R, 0, -90, 5), ...line([[X - R, -Y], [-X, -Y]])];
    case 6: return [...rr(-X, -Y, X, 0.08), ...line([[-X, -0.2], [-X, Y - R]]), ...arc(-X + R, Y - R, R, R, 180, 90, 5), ...line([[-X + R, Y], [X - 0.05, Y]])];
    case 7: return line([[-X, Y], [X, Y], [-0.12, -Y]]);
    case 8: return [...rr(-X + 0.05, 0.03, X - 0.05, Y), ...rr(-X, -Y, X, 0.03)];
    default: return glyph(6).map(([a, b, c, e]) => [-a, -b, -c, -e] as Seg);
  }
}
function segDist(s: Seg[], x: number, y: number) {
  let m = 1e9;
  for (const [ax, ay, bx, by] of s) {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const ex = x - ax - dx * t, ey = y - ay - dy * t, d = ex * ex + ey * ey; if (d < m) m = d;
  }
  return Math.sqrt(m);
}

/** League emblem: two opposed slanted banks split by an S-shaped channel. Coords -1..1. */
function emblem(x: number, y: number): [number, number] {
  // Parallelogram bounds.
  const sx = x - y * 0.35;
  const bound = Math.max(Math.abs(sx) - 0.78, Math.abs(y) - 0.78);
  // Channel centre line runs up the shape with an S bend.
  const c = 0.42 * Math.sin(y * 3.3);
  const slope = 0.42 * 3.3 * Math.cos(y * 3.3);
  const d = (sx - c) / Math.sqrt(1 + slope * slope);
  const gap = 0.13 + 0.06 * Math.abs(y);
  return [Math.max(bound, d + gap), Math.max(bound, -d + gap)];
}

export function makeDecalTexture(): THREE.DataTexture {
  const W = 1024, H = 512, data = new Uint8Array(W * H * 4);
  // Digits: each glyph spans 1.0 x 1.25 inside a 1.9-unit cell. SDF range 0.25 units each side.
  for (let d = 0; d < 10; d++) {
    const ox = (d % 8) * 128, oy = (d >> 3) * 128, s = glyph(d).map(([a, b, c, e]) => [a * 0.78, b * 1.12, c * 0.78, e * 1.12] as Seg);
    for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) {
      const x = ((i + 0.5) / 128 - 0.5) * 1.9, y = ((j + 0.5) / 128 - 0.5) * 1.9;
      const dist = Math.max(Math.abs(x) - 0.8, Math.abs(y) - 0.9) > 0 ? 0.3 : segDist(s, x - y * 0.16, y) - 0.14;
      data[((oy + j) * W + ox + i) * 4] = u8(0.5 - dist / 0.5);
    }
  }
  for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) {
    const [a, b] = emblem(((i + 0.5) / 256 - 0.5) * 2.6, ((j + 0.5) / 256 - 0.5) * 2.6), o = ((256 + j) * W + i) * 4;
    data[o] = u8(0.5 - a / 0.4); data[o + 1] = u8(0.5 - b / 0.4);
  }
  // Sidewall lettering in a 7-segment block face, 768 x 64 at (256, 256).
  const SEG: Record<string, Seg> = { a: [0, 1, 1, 1], b: [1, 1, 1, 0.5], c: [1, 0.5, 1, 0], d: [0, 0, 1, 0], e: [0, 0, 0, 0.5], f: [0, 0.5, 0, 1], g: [0, 0.5, 1, 0.5], h: [0.5, 1, 0.5, 0], i: [0, 0, 1, 1], j: [0, 1, 1, 0], k: [0.5, 0.5, 1, 0] };
  const F: Record<string, string> = { C: 'adef', H: 'bcefg', A: 'abcefg', N: 'bcefj', E: 'adefg', L: 'def', R: 'abefgk', S: 'acdfg', P: 'abefg', O: 'abcdef', T: 'ah' };
  const marks: Seg[] = [];
  let x0 = 0.6;
  for (const ch of 'CHANNEL RACE SPORT') { if (F[ch]) for (const k of F[ch]) { const [p, q, r, t] = SEG[k]; marks.push([x0 + p * 0.9 + q * 0.2, q, x0 + r * 0.9 + t * 0.2, t]); } x0 += ch === ' ' ? 0.9 : 1.5; }
  for (let i = 0; i < 768; i++) {
    const x = ((i + 0.5) / 768) * 28.8, near = marks.filter((m) => m[0] > x - 1.5 && m[0] < x + 0.5);
    if (!near.length) continue;
    for (let j = 0; j < 64; j++) data[((256 + j) * W + 256 + i) * 4] = u8(0.5 - (segDist(near, x, ((j + 0.5) / 64) * 2.4 - 0.7) - 0.13) / 0.5);
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  t.anisotropy = 4; t.name = 'kart-decals'; t.userData.shared = true;
  return t;
}
