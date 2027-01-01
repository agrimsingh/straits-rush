// Procedural clump atlas, generated once at startup. RGB holds a colour multiplier around 0.5; A is coverage.
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { Rng } from '../core/build';
import { coverageMips } from '../core/atlas';

export const TILE_W = 256, TILE_H = 256, COLS = 4, ROWS = 2;
/** Tiles: 0-1 lawn, 2-3 meadow, 4 sparse low grass, 5 sedge, 6 meadow with seed heads, 7 weeds. */

class Canvas {
  w = TILE_W * COLS; h = TILE_H * ROWS;
  c = new Float32Array(this.w * this.h * 3);
  a = new Float32Array(this.w * this.h);
  ox = 0; oy = 0;
  tile(i: number) { this.ox = (i % COLS) * TILE_W; this.oy = Math.floor(i / COLS) * TILE_H; }
  /** Soft-edged horizontal span. */
  span(y: number, xc: number, hw: number, r: number, g: number, b: number) {
    y = Math.round(y);
    if (y < 6 || y >= TILE_H - 6) return;
    const x0 = Math.max(6, Math.floor(xc - hw - 1)), x1 = Math.min(TILE_W - 7, Math.ceil(xc + hw + 1));
    for (let x = x0; x <= x1; x++) {
      const d = x + 0.5 - xc, cov = Math.min(1, hw + 0.5 - Math.abs(d));
      if (cov <= 0) continue;
      const i = (this.oy + y) * this.w + this.ox + x;
      const e = hw > 1.5 ? d / hw : 0, k = 0.95 + 0.08 * (e > 0 ? 1 : -0.2) + (Math.abs(e) < 0.2 ? 0.05 : 0);
      const o = this.a[i], m = o > 0 ? cov : 1;
      this.c[i * 3] += (r * k - this.c[i * 3]) * m;
      this.c[i * 3 + 1] += (g * k - this.c[i * 3 + 1]) * m;
      this.c[i * 3 + 2] += (b * k - this.c[i * 3 + 2]) * m;
      this.a[i] = Math.max(o, cov);
    }
  }
}

type Prof = (t: number) => number;
const BROAD: Prof = (t) => (t < 0.75 ? 1 : Math.sqrt(Math.max(0, 1 - (t - 0.75) / 0.25)));
const FINE: Prof = (t) => Math.max(0.15, 1 - t * t);
const LEAF: Prof = (t) => Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.03));

function blade(C: Canvas, x: number, y: number, L: number, hw: number, lean: number, bend: number, col: number[], prof: Prof, tipDry = 0) {
  const steps = Math.ceil(L);
  let px = x, py = y;
  for (let i = 0; i < steps; i++) {
    const t = i / steps, ang = lean + bend * t * t;
    const dx = Math.sin(ang), dy = Math.cos(ang);
    if (dy < 0.05) break;
    px += dx; py += dy;
    // One span per pixel row crossed.
    if (i && Math.floor(py) === Math.floor(py - dy)) continue;
    const sh = 0.88 + 0.22 * t;
    const w = (hw * prof(t)) / Math.max(0.45, dy);
    const dry = t > 1 - tipDry ? 1 : 0;
    C.span(py, px, Math.max(0.55, w), col[0] * sh * (dry ? 1.7 : 1), col[1] * sh * (dry ? 1.15 : 1), col[2] * sh * (dry ? 1.2 : 1));
  }
  return [px, py];
}

/** Blade drawn into an anisotropically mapped tile. `L` is in texels of height. */
function strip(C: Canvas, x: number, y: number, L: number, hw: number, lean: number, bend: number, col: number[], A: number) {
  let px = x;
  const rows = Math.floor(L * Math.cos(lean));
  for (let i = 0; i < rows; i += 1) {
    const t = i / rows, ang = lean + bend * t * t;
    px += Math.tan(ang) / A;
    const sh = 0.94 + 0.12 * t;
    C.span(y + i, px, Math.max(0.6, hw * BROAD(t)), col[0] * sh, col[1] * sh, col[2] * sh);
  }
}

const tone = (r: Rng, k = 1, v = 1): number[] => {
  const s = (0.9 + r.next() * 0.2) * v, h = r.gauss() * 0.1 * k;
  return [s * (1 + h), s, s * (1 - h * 0.8)];
};

/** Centre the covered texels of each tile on a neutral multiplier. */
function normalise(C: Canvas, data: Uint8Array, tiles: number[]) {
  for (const t of tiles) {
    C.tile(t);
    const m = [0, 0, 0]; let w = 0;
    for (let y = 0; y < TILE_H; y++) for (let x = 0; x < TILE_W; x++) {
      const i = (C.oy + y) * C.w + C.ox + x, a = C.a[i];
      w += a; for (let k = 0; k < 3; k++) m[k] += C.c[i * 3 + k] * a;
    }
    for (let y = 0; y < TILE_H; y++) for (let x = 0; x < TILE_W; x++) {
      const i = (C.oy + y) * C.w + C.ox + x;
      for (let k = 0; k < 3; k++) data[i * 4 + k] = C.a[i] > 0 ? Math.min(255, Math.round((C.c[i * 3 + k] * w) / m[k] * 127.5)) : 128;
    }
  }
}

/** Box-filtered mips flatten fine blades to one tone; restore part of the lost contrast. */
function holdContrast(mips: { data: Uint8Array; width: number; height: number }[], tiles: number[]) {
  const spread = (d: Uint8Array, W: number, x0: number, y0: number, w: number, h: number) => {
    let s = 0, s2 = 0, n = 0;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const o = (y * W + x) * 4; if (d[o + 3] < 128) continue;
      s += d[o + 1]; s2 += d[o + 1] ** 2; n++;
    }
    const mean = n ? s / n : 128;
    return [mean, n ? Math.sqrt(Math.max(0, s2 / n - mean * mean)) : 0];
  };
  for (const t of tiles) {
    const tx = t % COLS, ty = Math.floor(t / COLS), base = spread(mips[0].data, mips[0].width, tx * TILE_W, ty * TILE_H, TILE_W, TILE_H)[1];
    for (let l = 1; l < 6 && l < mips.length; l++) {
      const { data, width } = mips[l], w = TILE_W >> l, h = TILE_H >> l, [mean, sd] = spread(data, width, tx * w, ty * h, w, h);
      if (sd < 0.5) continue;
      const k = Math.min(2, Math.max(1, (base * (1 - l * 0.1)) / sd));
      for (let y = ty * h; y < (ty + 1) * h; y++) for (let x = tx * w; x < (tx + 1) * w; x++) {
        const o = (y * width + x) * 4;
        for (let c = 0; c < 3; c++) data[o + c] = Math.max(0, Math.min(255, 128 + (data[o + c] - mean) * k));
      }
    }
  }
}

export function makeGrassTexture(): DataTexture {
  const C = new Canvas(), r = new Rng('grass-atlas'), Y0 = 7;
  // Mown turf. Tiles 0, 1 and 4 map onto a strip about four times wider than tall (0.32 x 0.075 m),
  // so one texel is 1.3 mm across and 0.3 mm high; lean is scaled to keep true angles.
  const A = 4;
  const mown = (n: number, spread: number, lo: number, hi: number, rough: number, mat: number) => {
    const ph = r.range(0, 6), ph2 = r.range(0, 6);
    // Tufts a few centimetres across share height and tone, so texture survives in the lower mips.
    const tufts = Array.from({ length: 14 }, () => ({ x: r.range(-1, 1), h: r.range(-1, 1), v: r.gauss() * 0.06, hue: r.gauss() * 0.04 }));
    const tuftAt = (u: number) => {
      let h = 0, v = 0, hue = 0, wsum = 0.15;
      for (const t of tufts) { const w = Math.exp(-(((u - t.x) / 0.09) ** 2)); h += t.h * w; v += t.v * w; hue += t.hue * w; wsum += w; }
      return [h / wsum, v / wsum, hue / wsum];
    };
    // Thatch closes the gaps at the foot of the blades.
    if (mat > 0) for (let x = 10; x < 246; x++) {
      const u = (x - 128) / spread, top = mat * Math.max(0, 1 - u ** 4 * 1.2) * (0.8 + 0.2 * Math.sin(x * 0.21 + ph2));
      for (let y = 0; y < top; y++) { const k = 0.85 + 0.1 * (y / top); C.span(Y0 + y, x + 0.5, 0.6, k, k, k); }
    }
    for (let i = 0; i < n; i++) {
      const u = r.range(-1, 1), x = 128 + u * spread, [th, tv, thue] = tuftAt(u);
      const env = (1 - rough * u * u) * (0.92 + 0.03 * Math.sin(u * 5 + ph) + 0.08 * th);
      const lean = r.gauss() * 0.32;
      const depth = i / n, v = 0.92 + 0.16 * depth + tv + r.gauss() * 0.16, h = thue + r.gauss() * 0.05;
      const col = r.chance(0.025) ? [1.3, 1.08, 0.95] : [v * (1 + h), v, v * (1 - h)];
      strip(C, x, Y0, Math.min(238, r.range(lo, hi) * env), r.range(1.5, 2.5), lean, (Math.sign(lean) || 1) * r.range(0.1, 0.6), col, A);
    }
  };
  C.tile(0); mown(400, 116, 130, 245, 0.12, 70);
  C.tile(1); mown(400, 116, 120, 245, 0.15, 70);
  C.tile(4); mown(200, 100, 110, 235, 0.6, 0);
  // Rough meadow: a low underlayer with taller blades above.
  for (const t of [2, 3, 6]) {
    C.tile(t);
    for (let i = 0; i < 130; i++) {
      const u = r.range(-1, 1), x = 128 + u * 100, lean = u * 0.12 + r.gauss() * 0.2;
      const col = r.chance(0.04) ? [1.25, 1.06, 1.0] : tone(r, 0.8, 0.94 + i / 1000);
      const low = i < 60;
      blade(C, x, Y0, (low ? r.range(60, 130) : r.range(130, t === 6 ? 205 : 240)) * (1 - 0.2 * u * u), r.range(1.4, 2.4), lean, Math.sign(lean) * r.range(0, 0.7), col, FINE);
    }
    if (t !== 2) for (let i = 0; i < (t === 6 ? 5 : 1); i++) {
      const lean = r.gauss() * 0.18, [ex, ey] = blade(C, 128 + r.gauss() * 40, Y0, r.range(190, 235), 1.0, lean, 0.05, [1.05, 1.02, 0.95], () => 1);
      for (let k = 0; k < 3; k++) blade(C, ex, ey - 26, 26, 1.5, (k - 1) * 0.35 + lean, 0, [1.2, 1.08, 1.0], LEAF);
    }
  }
  // Sedge: stiff upright stems in a tight clump, a few with umbels.
  C.tile(5);
  for (let i = 0; i < 60; i++) {
    const lean = r.gauss() * 0.25;
    blade(C, 128 + r.gauss() * 30, Y0, r.range(150, 245), r.range(2.6, 4.2), lean, Math.sign(lean) * r.range(0.1, 0.7), tone(r, 0.8), FINE, r.chance(0.1) ? 0.15 : 0);
  }
  for (let i = 0; i < 3; i++) {
    const [ex, ey] = blade(C, 128 + r.gauss() * 25, Y0, r.range(200, 225), 1.6, r.gauss() * 0.15, 0, [0.9, 0.95, 0.8], () => 1);
    for (let k = 0; k < 7; k++) blade(C, ex, ey - 10, r.range(14, 24), 2.6, (k - 3) * 0.4, 0, [1.5, 1.05, 0.8], LEAF);
  }
  // Broadleaf weed.
  C.tile(7);
  for (let i = 0; i < 22; i++) {
    const lean = r.gauss() * 0.7, [ex, ey] = blade(C, 128 + r.gauss() * 20, Y0, r.range(40, 150), 1.6, lean * 0.7, 0, [0.8, 0.85, 0.8], () => 1);
    blade(C, ex, ey, r.range(30, 50), r.range(7, 10), lean, 0.3, tone(r), LEAF);
  }

  const data = new Uint8Array(C.w * C.h * 4);
  for (let y = 0; y < C.h; y++) for (let x = 0; x < C.w; x++) {
    const i = y * C.w + x, o = i * 4;
    const fill = 0.9 + 0.16 * ((y % TILE_H) / TILE_H);
    for (let k = 0; k < 3; k++) data[o + k] = Math.min(255, Math.round((C.a[i] > 0 ? C.c[i * 3 + k] : fill) * 127.5));
    data[o + 3] = Math.round(Math.min(1, C.a[i]) * 255);
  }
  normalise(C, data, [0, 1, 4]);
  const tex = new DataTexture(data, C.w, C.h, RGBAFormat, UnsignedByteType);
  const mips = coverageMips(C.w, C.h, data);
  holdContrast(mips, [0, 1, 4]);
  (tex as { mipmaps: unknown }).mipmaps = mips;
  tex.generateMipmaps = false;
  tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Metres per repeat of the world-space turf texture. */
export const TURF_M = 4;

/**
 * Tileable turf sampled in world space, so detail runs unbroken across overlapping cards.
 * r: fine blades seen from above, g: tuft-scale mottling, b: patch-scale mottling, a: hue drift. Centred on 0.5.
 */
export function makeTurfTexture(n = 1024): DataTexture {
  const r = new Rng('grass-turf'), M = n * n;
  // Mottling is evaluated at a quarter of the resolution.
  const q = n >> 2;
  const noise = (p: number, out: Float32Array, amp: number) => {
    const g = Float32Array.from({ length: p * p }, () => r.next() - 0.5);
    for (let y = 0; y < q; y++) {
      const fy = (y / q) * p, j = Math.floor(fy), r0 = j * p, r1 = ((j + 1) % p) * p; let v = fy - j; v = v * v * (3 - 2 * v);
      for (let x = 0; x < q; x++) {
        const fx = (x / q) * p, i = Math.floor(fx), i1 = (i + 1) % p; let u = fx - i; u = u * u * (3 - 2 * u);
        const a = g[r0 + i], b = g[r0 + i1], c = g[r1 + i], d = g[r1 + i1];
        out[y * q + x] += amp * (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v);
      }
    }
  };
  const fbm = (o: [number, number][]) => { const f = new Float32Array(q * q); for (const [p, a] of o) noise(p, f, a); return f; };
  // Short blades in every direction, later ones lying on top.
  const blades = new Float32Array(M).fill(0.3), count = 60000;
  for (let k = 0; k < count; k++) {
    let x = r.next() * n, y = r.next() * n;
    const ang = r.next() * 6.2832, L = 4 + r.next() * 8, dx = Math.cos(ang), dy = Math.sin(ang), bend = (r.next() - 0.5) * 0.12;
    const t = 0.45 + 0.4 * (k / count) + (r.next() - 0.5) * 0.5;
    let ex = dx, ey = dy;
    for (let i = 0; i < L; i++) {
      const o = ((Math.floor(y) & (n - 1)) * n) + (Math.floor(x) & (n - 1));
      blades[o] = t * (0.85 + (0.3 * i) / L);
      x += ex; y += ey; ex -= ey * bend; ey += ex * bend;
    }
  }
  const ch = [blades, fbm([[20, 1], [40, 0.8], [80, 0.6]]), fbm([[4, 1], [8, 0.7], [16, 0.4]]), fbm([[3, 1], [6, 0.6], [24, 0.4]])];
  const data = new Uint8Array(M * 4);
  ch.forEach((f, k) => {
    let s = 0, s2 = 0;
    for (let i = 0; i < f.length; i++) { s += f[i]; s2 += f[i] * f[i]; }
    const mean = s / f.length, gain = 50 / Math.sqrt(s2 / f.length - mean * mean);
    for (let i = 0; i < f.length; i++) f[i] = Math.max(0, Math.min(255, 127.5 + (f[i] - mean) * gain));
    if (f.length === M) { for (let i = 0; i < M; i++) data[i * 4 + k] = f[i]; return; }
    for (let y = 0; y < n; y++) {
      const j = y >> 2, v = (y & 3) / 4, r0 = j * q, r1 = ((j + 1) % q) * q;
      for (let x = 0; x < n; x++) {
        const i = x >> 2, i1 = (i + 1) % q, u = (x & 3) / 4;
        data[(y * n + x) * 4 + k] = (f[r0 + i] * (1 - u) + f[r0 + i1] * u) * (1 - v) + (f[r1 + i] * (1 - u) + f[r1 + i1] * u) * v;
      }
    }
  });
  const tex = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter; tex.minFilter = LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
