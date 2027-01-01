import * as THREE from 'three';
import { MATERIALS } from '../core/types';
import type { Material } from '../core/types';

/** metres per tile, roughness, metalness, bump strength */
export const SURFACE: Record<Material, [number, number, number, number]> = {
  concrete: [4, 0.86, 0, 0.9], plaster: [9, 0.82, 0, 0.35], stone: [3.6, 0.72, 0, 0.9], granite: [3.6, 0.55, 0, 0.7],
  brick: [2, 0.85, 0, 1], tile: [2, 0.42, 0, 0.6], metal: [4.5, 0.5, 0.5, 0.6], timber: [2, 0.7, 0, 0.8],
  membrane: [6, 0.8, 0, 0.5], clay: [2, 0.7, 0, 1.2], slate: [2, 0.68, 0, 0.9], gravel: [2, 0.95, 0, 1],
  foliage: [2.5, 0.75, 0, 1.4], water: [6, 0.08, 0, 0.25], glass: [4, 0.08, 0.5, 0.1], fabric: [1.5, 0.9, 0, 0.5],
  paint: [6, 0.58, 0, 0.3], solar: [2, 0.15, 0.4, 0.3], rubber: [2, 0.85, 0, 0.4], louvre: [1, 0.62, 0.4, 1.4],
  shutter: [1, 0.6, 0, 1.3], paving: [3, 0.8, 0, 0.7], grass: [3, 0.95, 0, 0.8], rustic: [3, 0.8, 0, 1.2],
};

let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
function hash(x: number, y: number, s: number) { let h = Math.imul(x + 374761, 668265263) ^ Math.imul(y + s * 31, 2246822519); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

/** Tileable value noise. */
function noise(n: number, px: number, py = px): Float32Array {
  const g = new Float32Array(px * py).map(() => rnd()), o = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * py, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty), y0 = (iy % py) * px, y1 = ((iy + 1) % py) * px;
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * px, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx), x0 = ix % px, x1 = (ix + 1) % px;
      o[y * n + x] = (g[y0 + x0] * (1 - sx) + g[y0 + x1] * sx) * (1 - sy) + (g[y1 + x0] * (1 - sx) + g[y1 + x1] * sx) * sy;
    }
  }
  return o;
}
function fbm(n: number, p0 = 4, oct = 5, ax = 1) {
  const o = new Float32Array(n * n); let a = 0.5, tot = 0;
  for (let i = 0; i < oct; i++) { const p = Math.min(n, p0 << i), q = noise(n, Math.min(n, Math.round(p * ax)), p); for (let k = 0; k < o.length; k++) o[k] += q[k] * a; tot += a; a *= 0.5; }
  for (let k = 0; k < o.length; k++) o[k] /= tot;
  return o;
}

/** `detail` holds one layer per material followed by a noise layer, which saves a sampler. */
export interface SurfaceTex { detail: THREE.DataArrayTexture }
export const NOISE_LAYER = MATERIALS.length;

/** channels: r,g = normal xy; b = albedo multiplier (0.5 = 1); a = roughness offset (0.5 = 0) */
export function makeSurfaceTextures(aniso = 4): SurfaceTex {
  seed = 11;
  const N = 256, data = new Uint8Array(N * N * 4 * (MATERIALS.length + 1));
  const big = fbm(N, 4, 5), fine = fbm(N, 32, 3), streak = fbm(N, 4, 4, 12), cells = noise(N, 16);
  const white = new Float32Array(N * N).map(() => rnd());
  const H = new Float32Array(N * N), A = new Float32Array(N * N), R = new Float32Array(N * N);
  MATERIALS.forEach((m, layer) => {
    const shift = layer * 977;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, j = (i + shift * 3) % (N * N);
      const b = big[j] - 0.5, f = fine[i] - 0.5, w = white[(i + shift) % (N * N)] - 0.5, u = x / N, v = y / N;
      let h = f * 0.3 + w * 0.1, a = 1 + b * 0.15 + f * 0.08, r = b * 0.2;
      const bricks = (cols: number, rows: number, off: number, gap: number, vary: number) => {
        const ry = v * rows, row = Math.floor(ry), rx = u * cols + (row % 2) * off, colI = Math.floor(rx) % cols;
        const fx = rx - Math.floor(rx), fy = ry - row, gx = gap * cols / rows;
        const edge = Math.min(Math.min(fx, 1 - fx) / gx, Math.min(fy, 1 - fy) / gap);
        const k = Math.min(1, edge);
        h = k * 0.8 + f * 0.2; a = (0.62 + 0.38 * k) * (1 + (hash(colI, row, layer) - 0.5) * vary + f * 0.1); r = (hash(colI, row, 9) - 0.5) * 0.25 + (1 - k) * 0.2;
      };
      switch (m) {
        case 'concrete': {
          bricks(2, 2, 0, 0.016, 0.12);
          const tx = (u * 8) % 1 - 0.5, ty = (v * 8) % 1 - 0.5, tie = tx * tx + ty * ty < 0.004 ? 1 : 0, st = streak[j] - 0.5;
          h = h * 0.8 + f * 0.4 - tie * 0.6;
          a *= (1 + b * 0.25 + f * 0.18 + st * 0.12 - (w > 0.46 ? 0.2 : 0)) * (1 - tie * 0.25); r = b * 0.3 + st * 0.2; break;
        }
        case 'plaster': { const st = streak[i] - 0.5; h = f * 0.4 + w * 0.1; a = 1 + b * 0.14 + f * 0.07 + st * 0.1; r = b * 0.3; break; }
        case 'stone': bricks(3, 6, 0.5, 0.04, 0.18); a *= 1 + b * 0.22 + w * 0.05; r += b * 0.15; break;
        case 'granite': bricks(3, 4, 0, 0.022, 0.18); a *= 1 + w * 0.3 + f * 0.12 + b * 0.15; r *= 1.3; break;
        case 'brick': bricks(9, 26, 0.5, 0.12, 0.35); break;
        case 'tile': bricks(16, 16, 0, 0.08, 0.12); break;
        case 'metal': bricks(3, 2, 0, 0.014, 0.1); h += b * 0.4; a *= 1 + (streak[i] - 0.5) * 0.12 + b * 0.15; r += (streak[i] - 0.5) * 0.25 + b * 0.2; break;
        case 'timber': { bricks(10, 1, 0, 0.005, 0.3); const s = streak[i] - 0.5; a *= 1 + s * 0.4; h += s * 0.4; break; }
        case 'membrane': bricks(6, 1, 0, 0.01, 0.05); a *= 1 + b * 0.5 + f * 0.15; r = b * 0.5; break;
        case 'clay': case 'slate': {
          const rows = m === 'clay' ? 7 : 10, cols = m === 'clay' ? 9 : 8, ry = v * rows, row = Math.floor(ry), rx = u * cols + (m === 'slate' ? (row % 2) * 0.5 : 0), ci = Math.floor(rx) % cols;
          const fx = rx % 1, fy = ry - row, wav = m === 'clay' ? Math.sin(fx * Math.PI * 2) * 0.5 : Math.min(1, fx * 12) * 0.2;
          h = (1 - fy) * 0.8 + wav; a = (0.6 + 0.4 * Math.min(1, (1 - fy) * 5)) * (0.85 + 0.3 * hash(ci, row, layer)) * (1 + wav * 0.25) * (1 + b * 0.45); r = b * 0.3; break;
        }
        case 'gravel': h = f * 1.2 + w * 0.6; a = 1 + w * 0.5 + f * 0.5 + b * 0.3; break;
        case 'foliage': case 'grass': { const c = cells[i] - 0.5; h = c + f * 1.5 + w * 0.8; a = 1 + (m === 'grass' ? 0.5 : 1.1) * (c * 0.6 + f * 1.2 + w * 0.6) + b * 0.4; break; }
        case 'water': h = Math.sin(u * 40 + b * 12) * 0.2 + b; a = 1 + b * 0.3; r = 0; break;
        case 'glass': h = b * 0.5; a = 1 + b * 0.1; r = 0; break;
        case 'fabric': h = ((x + y) % 2) * 0.2 + b; a = 1 + b * 0.2 + w * 0.1; break;
        case 'paint': h = b * 0.5 + f * 0.2; a = 1 + b * 0.16 + (streak[i] - 0.5) * 0.08; r = b * 0.4; break;
        case 'solar': bricks(6, 10, 0, 0.05, 0.04); a = 1.6 - a * 0.6; break;
        case 'rubber': a = 1 + w * 0.15; break;
        case 'louvre': case 'shutter': { const t = (v * (m === 'louvre' ? 8 : 16)) % 1; h = t; a = 0.45 + 0.6 * Math.min(1, t * 3) + w * 0.05; if (m === 'shutter' && (u % 0.5) < 0.04) { h = 0.9; a = 1; } break; }
        case 'paving': bricks(5, 5, 0.5, 0.03, 0.15); a *= 1 + b * 0.3; break;
        case 'rustic': bricks(1, 8, 0, 0.12, 0.05); a *= 1 + f * 0.15; break;
      }
      H[i] = h; A[i] = a; R[i] = r;
    }
    // normalise mean albedo to 1 so mips keep the authored colour
    let mean = 0; for (let i = 0; i < N * N; i++) mean += A[i]; mean /= N * N;
    const bump = SURFACE[m][3] * 2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, o = (layer * N * N + i) * 4;
      const dx = H[y * N + ((x + 1) % N)] - H[y * N + ((x + N - 1) % N)], dy = H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x];
      const c = (q: number) => Math.max(0, Math.min(255, Math.round(q * 255)));
      data[o] = c(0.5 - dx * bump); data[o + 1] = c(0.5 - dy * bump); data[o + 2] = c((A[i] / mean) * 0.5); data[o + 3] = c(0.5 + R[i]);
    }
  });
  // r: broad fbm, g: vertical streaks, b: medium fbm, a: white noise
  const n1 = fbm(N, 4, 5), n2 = fbm(N, 2, 5, 16), n3 = fbm(N, 12, 4), o0 = NOISE_LAYER * N * N * 4;
  const st = (q: number) => Math.max(0, Math.min(255, (q - 0.5) * 2.2 * 255 + 128));
  for (let i = 0; i < N * N; i++) { const o = o0 + i * 4; data[o] = st(n1[i]); data[o + 1] = st(n2[i]); data[o + 2] = st(n3[i]); data[o + 3] = rnd() * 255; }
  const detail = new THREE.DataArrayTexture(data, N, N, MATERIALS.length + 1);
  detail.format = THREE.RGBAFormat; detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.minFilter = THREE.LinearMipmapLinearFilter; detail.magFilter = THREE.LinearFilter; detail.generateMipmaps = true; detail.anisotropy = aniso; detail.needsUpdate = true;
  return { detail };
}

/** Layout of the baked night window map. Each cell is one window on one floor. */
export const LIGHTS = { cols: 128, rows: 64, cw: 8, ch: 16, shares: [0.12, 0.3, 0.6], layers: 4, max: 3 } as const;

/**
 * Bakes a tileable map of lit windows. Layers: 0 clustered offices, 1 scattered offices, 2 homes and hotels, 3 long office runs between dark stretches (opt-in).
 * r, g, b hold light for nested occupancy shares; a holds warmth times b, so mip filtering stays correct.
 * Inside each row the lit band spans 0.25..0.75 of the height, bright under the ceiling and dim at the sill.
 */
export function bakeWindowLights(): Uint8Array {
  const { cols, rows, cw, ch, shares, layers, max } = LIGHTS, W = cols * cw, H = rows * ch;
  const out = new Uint8Array(W * H * 4 * layers);
  let s = 20261229;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const ri = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  for (let L = 0; L < layers; L++) {
    const n = cols * rows, score = new Float32Array(n), lvl = new Float32Array(n), warm = new Float32Array(n), style = new Float32Array(n);
    const office = L !== 2, k = L === 0 ? 1 : 0.45, long = L === 3;
    let block = r();
    let y = 0;
    while (y < rows) {
      const run = Math.min(rows - y, long ? [1, 2, 3, 4, 5][ri(0, 4)] : L === 0 ? [1, 1, 2, 2, 3, 3][ri(0, 5)] : L === 1 ? ri(1, 2) : 1);
      const runS = r(), runW = r();
      if (r() < 0.4) block = r();
      // tenant spans shared by the floors of this run
      const spans: [number, number, number, number, number][] = [];
      const x0 = ri(0, cols - 1);
      for (let x = 0; x < cols;) {
        const w = Math.min(cols - x, long ? ri(14, 40) : L === 0 ? ri(5, 18) : L === 1 ? ri(3, 10) : ri(1, 3));
        spans.push([(x0 + x) % cols, w, r(), r(), r()]);
        x += w;
      }
      for (let f = 0; f < run; f++) {
        const fs = r(), fl = r(), fw = r();
        for (const [sx, w, ss, sl, sw] of spans) {
          const seg = r(), segL = r();
          let pair = r();
          for (let i = 0; i < w; i++) {
            if (i % 4 === 0) pair = r();
            const c = (y + f) * cols + ((sx + i) % cols), own = r();
            if (long) score[c] = 1.2 * block + 1.0 * runS + 0.8 * fs + 0.9 * ss + 0.3 * seg + 0.25 * own - (own < 0.08 ? 0.7 : 0);
            if (office) {
              if (!long) score[c] = k * (0.7 * runS + 1.0 * fs + 0.9 * ss) + 0.5 * seg + (1.35 - k) * (0.8 * pair + 0.4 * own) + (own < 0.13 ? -0.8 : own > 0.975 ? 0.9 : 0);
              const v = 0.4 * fl + 0.35 * sl + 0.25 * segL;
              lvl[c] = (0.35 + 1.4 * Math.min(1, Math.max(0, (v - 0.5) * 1.8 + 0.5)) ** 1.4) * (0.6 + 0.8 * r());
              warm[c] = Math.min(1, Math.max(0, (0.45 * runW + 0.35 * sw + 0.2 * fw - 0.5) * 1.9 + 0.5));
            } else {
              score[c] = 0.8 * ss + 0.6 * own + 0.25 * fs;
              lvl[c] = (0.3 + 1.4 * (0.6 * sl + 0.4 * r()) ** 1.5);
              warm[c] = 0.7 * sw + 0.3 * r();
            }
            style[c] = office ? seg * 0.7 + r() * 0.3 : r();
          }
        }
      }
      y += run;
    }
    const sorted = Float32Array.from(score).sort().reverse();
    const th = shares.map((q) => sorted[Math.floor(q * n)]);
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
      const c = cy * cols + cx;
      if (score[c] < th[2]) continue;
      const st = style[c], blind = st > 0.78 ? 0.3 + 0.4 * r() : 0, desk = 0.12 + 0.2 * r(), lamp = r();
      for (let py = 0; py < ch; py++) {
        const t = ((py + 0.5) / ch - 0.25) * 2;
        if (t < 0 || t > 1) continue;
        let v: number;
        if (office) {
          v = 0.18 + 1.5 * t * t + (t > 0.72 ? 0.9 : 0);
          if (t < desk) v *= 0.35;
          if (blind && t > 1 - blind) v = 0.75;
        } else {
          v = 0.25 + 1.1 * t * t + 0.6 * Math.exp(-((t - 0.55) ** 2) * 14) * lamp;
          if (t < desk) v *= 0.5;
        }
        for (let px = 0; px < cw; px++) {
          const u = (px + 0.5) / cw;
          let m = v * lvl[c];
          if (office) { if (px === 0) m *= long ? 0.4 : 0.1; else if (px === 1 && !long) m *= 0.5; else if (t > 0.72 && lamp > 0.5 && (px === 3 || px === 4)) m *= 1.25; }
          else { const edge = Math.abs(u - 0.5) * 2; m *= (st > 0.4 && edge > 0.6 - 0.3 * lamp ? 0.35 : 1 - 0.4 * edge) * (px === 4 && lamp > 0.4 ? 0.5 : 1); }
          m = Math.min(1, m / max);
          const o = ((L * H + cy * ch + py) * W + cx * cw + px) * 4, b8 = Math.round(m * 255);
          if (score[c] >= th[0]) out[o] = b8;
          if (score[c] >= th[1]) out[o + 1] = b8;
          out[o + 2] = b8; out[o + 3] = Math.round(m * warm[c] * 255);
        }
      }
    }
  }
  return out;
}

export function makeWindowLights(aniso = 8): THREE.DataArrayTexture {
  const { cols, rows, cw, ch, layers } = LIGHTS;
  const t = new THREE.DataArrayTexture(bakeWindowLights(), cols * cw, rows * ch, layers);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
