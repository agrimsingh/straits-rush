// Surroundings the glass of the three towers mirrors by day, drawn once at load.
import * as THREE from 'three';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type RGB = [number, number, number];
const mixc = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** sRGB encoding of 0..1 in 4096 steps. */
const ENC = new Uint8Array(4097);
for (let i = 0; i <= 4096; i++) { const v = i / 4096; ENC[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); }
const enc = (v: number) => ENC[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096) | 0];

function tex(data: Uint8Array, w: number, h: number, name: string, wrapT: THREE.Wrapping) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = name; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = wrapT;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

/** Cylinder radius and the heights its panorama spans. */
export const ENV_R = 260, ENV_Y0 = -40, ENV_Y1 = 560;

function noise(seed: number, period: number) {
  const R = rng(seed), g = new Float32Array(period * 64);
  for (let i = 0; i < g.length; i++) g[i] = R();
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = ((xi % period) + period) % period, b = (a + 1) % period, r0 = (yi & 63) * period, r1 = ((yi + 1) & 63) * period;
    return (g[r0 + a] * (1 - u) + g[r0 + b] * u) * (1 - v) + (g[r1 + a] * (1 - u) + g[r1 + b] * u) * v;
  };
}

/**
 * Panorama around the site. u is the bearing from north, clockwise. Alpha holds how much of the texel is open sky.
 * RGB is stored at half scale.
 */
export function envMap(): THREE.DataTexture {
  const W = 2048, H = 512, d = new Uint8Array(W * H * 4), buf = new Float32Array(W * H * 4);
  const n1 = noise(3, 24), n2 = noise(5, 64), n3 = noise(9, 128);
  const yOf = (j: number) => ENV_Y0 + ((j + 0.5) / H) * (ENV_Y1 - ENV_Y0);
  for (let j = 0; j < H; j++) {
    const y = yOf(j), el = Math.atan2(y - 60, ENV_R);
    const up = sstep(-0.05, 1.1, el);
    const sky = mixc([0.62, 0.8, 1.05], [0.22, 0.45, 1.0], up);
    for (let i = 0; i < W; i++) {
      const u = i / W;
      const cy = y / 130 + 1;
      const c = n1(u * 24, cy) * 0.55 + n2(u * 64, cy * 2.7) * 0.3 + n3(u * 128, cy * 5.3) * 0.15;
      const cl = sstep(0.48, 0.72, c) * sstep(-0.05, 0.15, el);
      const shade = 0.7 + 0.55 * sstep(0.4, 0.8, n2(u * 64, cy * 2.7 - 0.5));
      let r = sky[0], g = sky[1], b = sky[2], a = 1;
      r += (1.15 * shade - r) * cl; g += (1.2 * shade - g) * cl; b += (1.28 * shade - b) * cl;
      if (y < 8) {
        // Ground and water.
        const k = 0.5 + 0.5 * n3(u * 128, y * 0.3 + 20);
        r = 0.16 * k + 0.08; g = 0.19 * k + 0.1; b = 0.2 * k + 0.11; a = 0;
      }
      const o = (j * W + i) * 4;
      buf[o] = r; buf[o + 1] = g; buf[o + 2] = b; buf[o + 3] = a;
    }
  }
  const R = rng(21);
  const row = (y: number) => Math.max(0, Math.min(H - 1, Math.round(((y - ENV_Y0) / (ENV_Y1 - ENV_Y0)) * H)));
  const tower = (bearing: number, width: number, top: number, tone: RGB, lit: number, slope: number, floor: number, haze: number) => {
    const w = Math.round((width / 360) * W), i0 = Math.round((bearing / 360) * W - w / 2);
    const split = 0.35 + 0.4 * R(), side = R() < 0.5;
    const notch = R() < 0.5 ? 0.15 + 0.2 * R() : 0, drop = 15 + 40 * R();
    const mull = 3 + ((R() * 4) | 0), glassy = R();
    const rows = new Float32Array(128).map(() => R());
    for (let x = 0; x < w; x++) {
      const fx = x / w, i = (((i0 + x) % W) + W) % W;
      let t = top - slope * fx;
      if (fx < notch) t -= drop;
      const front = side ? fx < split : fx > split;
      const k = front ? lit : lit * 0.55;
      const colv = 0.9 + 0.2 * (((x / mull) | 0) * 0.618 % 1);
      for (let j = row(-10); j < row(t); j++) {
        const y = yOf(j), fl = (y + 20) / floor, fi = fl | 0, ff = fl - fi;
        let v = k * colv * (0.85 + 0.3 * rows[fi & 127]);
        v *= ff < 0.3 ? (glassy > 0.5 ? 1.2 : 1.35) : 0.88;
        if (x % mull === 0) v *= 0.88;
        v *= 0.7 + 0.45 * sstep(0, top, y);
        const o = (j * W + i) * 4;
        buf[o] = tone[0] * v + (0.6 - tone[0] * v) * haze;
        buf[o + 1] = tone[1] * v + (0.7 - tone[1] * v) * haze;
        buf[o + 2] = tone[2] * v + (0.85 - tone[2] * v) * haze;
        buf[o + 3] = 0;
      }
    }
  };
  // Bearing of the open bay, to the north-east.
  const open = (b: number) => { const a = Math.abs((((b - 50) % 360) + 540) % 360 - 180); return 1 - sstep(35, 70, a); };
  const tones: RGB[] = [[0.2, 0.28, 0.38], [0.26, 0.3, 0.35], [0.17, 0.25, 0.36], [0.36, 0.37, 0.38], [0.2, 0.3, 0.34]];
  // Far skyline.
  for (let k = 0; k < 70; k++) {
    const b = R() * 360, o = open(b);
    tower(b, 3 + 5 * R(), (60 + 170 * R()) * (1 - 0.75 * o), tones[k % 5], 0.9 + 0.6 * R(), R() * 20, 4.2, 0.35);
  }
  // The resort across the bay.
  for (const b of [44, 52, 60]) tower(b, 5, 130, [0.3, 0.31, 0.33], 1.1, 0, 4.5, 0.25);
  tower(92, 9, 150, tones[0], 1.1, 10, 4.2, 0.1); tower(12, 8, 120, tones[2], 1.1, 0, 4.2, 0.15);
  // Nearer neighbours inland.
  for (let k = 0; k < 18; k++) {
    const b = 105 + k * 16 + R() * 8;
    if (open(b % 360) > 0.3) continue;
    tower(b % 360, 7 + 8 * R(), 110 + 190 * R(), tones[(k * 3) % 5], 0.8 + 0.7 * R(), R() < 0.5 ? 25 * R() : 0, 3.6 + R(), 0.08);
  }
  // Tree line.
  for (let i = 0; i < W; i++) {
    const t = 6 + 12 * n3((i / W) * 128, 7) * (0.5 + n2((i / W) * 64, 9));
    for (let j = row(-6); j < row(t); j++) {
      const o = (j * W + i) * 4, k = 0.6 + 0.8 * n3((i / W) * 128 * 3, j * 0.3);
      buf[o] = 0.07 * k; buf[o + 1] = 0.11 * k; buf[o + 2] = 0.07 * k; buf[o + 3] = 0;
    }
  }
  for (let i = 0; i < W * H; i++) {
    d[i * 4] = enc(buf[i * 4] * 0.5); d[i * 4 + 1] = enc(buf[i * 4 + 1] * 0.5); d[i * 4 + 2] = enc(buf[i * 4 + 2] * 0.5); d[i * 4 + 3] = buf[i * 4 + 3] * 255;
  }
  return tex(d, W, H, 'mbfc-light-env', THREE.ClampToEdgeWrapping);
}
