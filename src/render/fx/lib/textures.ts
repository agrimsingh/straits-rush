/**
 * Procedural effect textures. CPU generated, deterministic, safe in Node.
 */
import * as THREE from 'three';

export function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise. Evaluates in lattice units; `period` must be a power of two <= 256. */
export function makeNoise(seed = 7): (x: number, y: number, period: number) => number {
  const r = mulberry(seed), lat = new Float32Array(256 * 256);
  for (let i = 0; i < lat.length; i++) lat[i] = r();
  return (x, y, period) => {
    const m = period - 1, xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = xi & m, x1 = (xi + 1) & m, y0 = (yi & m) << 8, y1 = ((yi + 1) & m) << 8;
    const a = lat[y0 + x0], b = lat[y0 + x1], c = lat[y1 + x0], d = lat[y1 + x1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

/** Tileable fractal noise, u,v in 0..1 across one tile. */
export function makeFbm(seed = 7, octaves = 5, base = 4): (u: number, v: number) => number {
  const n = makeNoise(seed);
  return (u, v) => {
    let sum = 0, amp = 0.5, tot = 0, p = base;
    for (let i = 0; i < octaves; i++, p *= 2, amp *= 0.5) { sum += n(u * p + i * 31.7, v * p + i * 17.3, p) * amp; tot += amp; }
    return sum / tot;
  };
}

function dataTex(data: Uint8Array, w: number, h: number, repeat: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  t.userData.shared = true;
  return t;
}
const byte = (v: number) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const cache = new Map<string, THREE.DataTexture>();
const cached = (k: string, make: () => THREE.DataTexture) => { let t = cache.get(k); if (!t) cache.set(k, (t = make())); return t; };

/** Generic cached texture from a pixel function writing 0..1 into `o`. */
export function pixelTexture(key: string, w: number, h: number, fn: (u: number, v: number, o: number[]) => void, repeat = false): THREE.DataTexture {
  return cached('px:' + key, () => {
    const d = new Uint8Array(w * h * 4), o = [0, 0, 0, 1];
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      fn((x + 0.5) / w, (y + 0.5) / h, o);
      d[i] = byte(o[0]); d[i + 1] = byte(o[1]); d[i + 2] = byte(o[2]); d[i + 3] = byte(o[3]);
    }
    return dataTex(d, w, h, repeat);
  });
}

/** Tileable four-channel noise: R/G independent fbm, B ridged, A fine fbm. */
export function noiseTexture(): THREE.DataTexture {
  return cached('noise', () => {
    const a = makeFbm(11, 5, 4), b = makeFbm(23, 5, 4), c = makeFbm(37, 4, 8), e = makeFbm(41, 3, 16);
    return pixelTexture('__noise', 256, 256, (u, v, o) => {
      o[0] = (a(u, v) - 0.5) * 1.8 + 0.5; o[1] = (b(u, v) - 0.5) * 1.8 + 0.5;
      o[2] = 1 - Math.abs(c(u, v) - 0.5) * 4; o[3] = (e(u, v) - 0.5) * 1.6 + 0.5;
    }, true);
  });
}

/** Soft round sprite, white RGB with alpha. */
export function softDotTexture(): THREE.DataTexture {
  return pixelTexture('__dot', 64, 64, (u, v, o) => {
    const r = Math.min(1, Math.hypot(u - 0.5, v - 0.5) * 2);
    o[0] = o[1] = o[2] = 1; o[3] = (1 - r) * (1 - r) * (1 - r * 0.2);
  });
}

/** Atlas cells: 0-1 billows, 2 wisp, 3 droplet/debris cluster. */
export const ATLAS_CELLS = 4;

/**
 * 2x2 sprite atlas used by the particle shader.
 * RG = sprite-space normal xy, B = cavity (1 open, 0 deep), A = density.
 */
export function atlasTexture(): THREE.DataTexture {
  return cached('atlas', () => {
    const C = 192, S = C * 2, d = new Uint8Array(S * S * 4);
    const h = new Float32Array(C * C), a = new Float32Array(C * C), cav = new Float32Array(C * C);
    for (let cell = 0; cell < 4; cell++) {
      const rnd = mulberry(101 + cell * 13), f = makeFbm(50 + cell, 5, 4), g = makeFbm(90 + cell, 5, 8);
      h.fill(0); a.fill(0); cav.fill(1);
      const lobes: number[][] = [];
      if (cell === 3) {
        for (let i = 0; i < 26; i++) {
          const ang = rnd() * Math.PI * 2, rad = Math.sqrt(rnd()) * 0.36;
          lobes.push([0.5 + Math.cos(ang) * rad, 0.5 + Math.sin(ang) * rad, 0.012 + rnd() * 0.035]);
        }
        for (const [lx, ly, lr] of lobes) {
          const x0 = Math.floor((lx - lr) * C), x1 = Math.ceil((lx + lr) * C), y0 = Math.floor((ly - lr) * C), y1 = Math.ceil((ly + lr) * C);
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const q = Math.hypot((x + 0.5) / C - lx, (y + 0.5) / C - ly) / lr;
            if (q >= 1) continue;
            const i = y * C + x, z = Math.sqrt(1 - q * q) * lr * 2;
            if (z > h[i]) h[i] = z;
            a[i] = Math.max(a[i], sstep(1, 0.55, q));
          }
        }
      } else {
        lobes.push([0.5, 0.5, 0.27]);
        for (let i = 0; i < 11; i++) {
          const ang = (i / 11) * Math.PI * 2 + rnd() * 0.5, rad = 0.1 + rnd() * 0.13;
          lobes.push([0.5 + Math.cos(ang) * rad, 0.5 + Math.sin(ang) * rad, 0.11 + rnd() * 0.1]);
        }
        for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
          const u = (x + 0.5) / C, v = (y + 0.5) / C, i = y * C + x;
          const r = Math.hypot(u - 0.5, v - 0.5) * 2;
          if (r > 0.98) continue;
          const n1 = f(u * 0.7, v * 0.7), n2 = g(u + n1 * 0.4, v - n1 * 0.4);
          const edge = 1 - sstep(0.55, 0.94, r);
          if (cell < 2) {
            const wu = u + (n1 - 0.5) * 0.22, wv = v + (n2 - 0.5) * 0.22;
            let s = 0, top = 0;
            for (const [lx, ly, lr] of lobes) {
              const q2 = ((wu - lx) ** 2 + (wv - ly) ** 2) / (lr * lr);
              if (q2 < 2.5) { const k = Math.exp(-q2 * 1.6); s += k; if (k * lr > top) top = k * lr; }
            }
            const dens = Math.min(1.2, s) * (0.55 + n2 * 0.9);
            a[i] = sstep(0.12, 1.0, dens) * edge;
            h[i] = Math.min(1, s * 0.7) * 0.22 + top * 0.5 + n2 * 0.12;
            cav[i] = Math.min(1, 0.45 + top * 2.2 + (n2 - 0.4) * 0.8 + (1 - Math.min(1, s)) * 0.3);
          } else {
            const wx = f(u * 0.9 + 0.3, v * 0.9);
            const n3 = g(u * 0.8 + wx * 0.9, v * 0.8 + n1 * 0.9);
            const ridge = 1 - Math.min(1, Math.abs(n3 - 0.5) * 5);
            const body = Math.exp(-r * r * 3.2);
            a[i] = Math.min(1, body * (0.25 + ridge * 0.95) * sstep(0.3, 0.65, n1 + 0.08)) * edge;
            h[i] = body * 0.08 + ridge * 0.03;
            cav[i] = 0.8 + ridge * 0.2;
          }
        }
      }
      const ox = (cell & 1) * C, oy = (cell >> 1) * C, k = cell === 3 ? 3 : 2;
      for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
        const i = y * C + x, o = ((y + oy) * S + x + ox) * 4;
        const L = h[y * C + Math.max(0, x - 2)], R = h[y * C + Math.min(C - 1, x + 2)];
        const D = h[Math.max(0, y - 2) * C + x], U = h[Math.min(C - 1, y + 2) * C + x];
        const nx = (-(R - L) * C * 0.25 * k) / 4, ny = (-(U - D) * C * 0.25 * k) / 4, inv = 1 / Math.hypot(nx, ny, 1);
        d[o] = byte(nx * inv * 0.5 + 0.5); d[o + 1] = byte(ny * inv * 0.5 + 0.5); d[o + 2] = byte(cav[i]); d[o + 3] = byte(a[i]);
      }
    }
    return dataTex(d, S, S, false);
  });
}

/**
 * Tileable vapour texture for lit smoke. R broad soft billows, G finer erosion,
 * B a third independent field, A smooth warped flow.
 */
export function vapourTexture(): THREE.DataTexture {
  return cached('vapour', () => {
    const w = makeFbm(301, 3, 4), a = makeFbm(302, 4, 4), b = makeFbm(303, 4, 8), c = makeFbm(304, 3, 2), d = makeFbm(305, 3, 4);
    const wrap = (x: number) => x - Math.floor(x);
    return pixelTexture('__vapour', 256, 256, (u, v, o) => {
      const du = (w(u, v) - 0.5) * 0.25, dv = (d(v, u) - 0.5) * 0.25;
      o[0] = (a(wrap(u + du), wrap(v + dv)) - 0.5) * 2.2 + 0.5;
      o[1] = (b(wrap(u - dv * 0.6), wrap(v + du * 0.6)) - 0.5) * 2.2 + 0.5;
      o[2] = (c(wrap(u + dv), wrap(v - du)) - 0.5) * 2.2 + 0.5;
      o[3] = (d(u, v) - 0.5) * 2 + 0.5;
    }, true);
  });
}
