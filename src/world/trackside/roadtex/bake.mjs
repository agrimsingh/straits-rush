// Bakes the packed road texture from CC0 Poly Haven scans (asphalt_track, aerial_asphalt_01). Needs ffmpeg.
// node bake.mjs <asphalt_diff.jpg> <asphalt_nor_gl.jpg> <aerial_diff.jpg> <out.jpg>
// Output: three 1024 px tiles stacked, packed at load into two RGBA layers.
//   Tile 0: R grain, G and B tangent normal (0.5 + 0.16 per standard deviation).
//   Tile 1: 8 lanes across, 256 m along. R lane tone - 0.5, G wheel load, B broad tone (0.5 + 0.2 per deviation).
//   Tile 2: R paint integrity for tile 0, G wear threshold x 1.6 for tile 1.
// Repairs and cross joints keep clear of the manhole slots, every 32 m at 14 + 4 * (lane % 2) metres.
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';

const N = 1024, M = N * N, LANES = 8, LEN = 256, LW = 3.4, TAU = Math.PI * 2;
const [diffF, norF, macroF, out] = process.argv.slice(2);
const read = (f) => spawnSync('ffmpeg', ['-loglevel', 'error', '-i', f, '-vf', `scale=${N}:${N}:flags=lanczos`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1e8 }).stdout;
const lin = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const luma = (b) => Float32Array.from({ length: M }, (_, i) => 0.2126 * lin[b[i * 3]] + 0.7152 * lin[b[i * 3 + 1]] + 0.0722 * lin[b[i * 3 + 2]]);
const W = (i) => (i + N * 8) % N;
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const sq = (x) => x * x, fr = (x) => x - Math.floor(x);

function blur(a, r) {
  let s = a;
  for (let k = 0; k < 3; k++) for (const [st, ln] of [[1, N], [N, 1]]) {
    const o = new Float32Array(M);
    for (let j = 0; j < N; j++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += s[j * ln + W(i) * st];
      for (let i = 0; i < N; i++) { o[j * ln + i * st] = acc / (2 * r + 1); acc += s[j * ln + W(i + r + 1) * st] - s[j * ln + W(i - r) * st]; }
    }
    s = o;
  }
  return s;
}
function norm(a) {
  let m = 0, v = 0; for (const x of a) m += x; m /= M; for (const x of a) v += (x - m) ** 2; v = Math.sqrt(v / M) || 1;
  return a.map((x) => (x - m) / v);
}
function equalise(a) {
  const idx = Uint32Array.from({ length: M }, (_, i) => i).sort((i, j) => a[i] - a[j]), o = new Float32Array(M);
  idx.forEach((i, k) => { o[i] = k / (M - 1); });
  return o;
}
let seed = 3950;
const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Periodic fractal noise, cx by cy cells at the coarsest octave. */
function fbm(cx, cy, octaves) {
  const o = new Float32Array(M); let amp = 1;
  for (let k = 0; k < octaves; k++, amp *= 0.5, cx *= 2, cy *= 2) {
    const g = Float32Array.from({ length: cx * cy }, rnd);
    for (let y = 0; y < N; y++) {
      const v = (y / N) * cy, j = v | 0, fy = ss(0, 1, v - j), r0 = j * cx, r1 = ((j + 1) % cy) * cx;
      for (let x = 0; x < N; x++) {
        const u = (x / N) * cx, i = u | 0, fx = ss(0, 1, u - i), i1 = (i + 1) % cx;
        const a = g[r0 + i] + (g[r0 + i1] - g[r0 + i]) * fx, b = g[r1 + i] + (g[r1 + i1] - g[r1 + i]) * fx;
        o[y * N + x] += amp * (a + (b - a) * fy);
      }
    }
  }
  return norm(o);
}
const wave = (s, k, ph) => Math.sin((TAU * Math.max(1, Math.round((k * LEN) / TAU)) * s) / LEN + ph);

// Aggregate. The scan's bright stones are compressed a little and the mid band lifted so grit survives minification.
const D = luma(read(diffF)), Nr = read(norF);
const low = blur(D, 96), raw = norm(D.map((x, i) => Math.sqrt(x / low[i])));
const b1 = blur(raw, 1), b2 = blur(raw, 6), speck = fbm(128, 128, 2);
const grain = norm(raw.map((x, i) => x + 1.0 * (b1[i] - b2[i]) + 0.2 * speck[i]));
const nx = norm(Float32Array.from({ length: M }, (_, i) => Nr[i * 3])), ny = norm(Float32Array.from({ length: M }, (_, i) => 255 - Nr[i * 3 + 1]));
// Paint wears first over the hollows, in soft clusters.
const clus = fbm(6, 6, 4), gritS = norm(blur(raw, 2));
const paint = equalise(clus.map((x, i) => 0.8 * x + 0.6 * gritS[i]));

// Broad soft tone: wide drift, metre-scale breakup and long tyre streaks, with some of the aerial scan.
const big = fbm(6, 56, 4), mid = fbm(24, 200, 2), streak = fbm(48, 90, 3), wander = fbm(8, 24, 2), patchy = fbm(16, 40, 2);
const A = luma(read(macroF)), al = blur(A, 64), ah = blur(A, 3), aer = norm(ah.map((x, i) => x / al[i]));
const broad = norm(big.map((x, i) => {
  const px = i % N, py = (i / N) | 0;
  return 0.05 * x + 0.03 * mid[i] + 0.01 * streak[i] + 0.02 * aer[((py * 8) % N) * N + px];
}));

const per = N / LANES, tone = new Float32Array(M), wheel = new Float32Array(M), thr = new Float32Array(M);
const RUNS = 4, runLen = LEN / RUNS, OLD = 28, oldLen = LEN / OLD, share = 0.45, wear = 0.3;
const slot = (id) => 14 + 4 * (id % 2);
let sum = 0;
for (let id = 0; id < LANES; id++) for (let y = 0; y < N; y++) {
  const s = ((y + 0.5) / N) * LEN;
  // Cross joints fall 4 m into a 32 m cell, away from the manhole slots.
  const run = fr((s - 4 - 32 * (id % 2)) / LEN) * RUNS, ri = run | 0, rf = (run - ri - 0.5) * runLen;
  const batch = 0.96 + 0.08 * hash(id, ri, 5), seamOn = hash(id, ri, 71) > 0.6;
  // Whole stretches of road are nearly even; others show their wheel paths, and each lane differs a little.
  const zone = fr((s + 9) / LEN) * 4, zi = zone | 0, zf = ss(0.75, 1, zone - zi);
  const calm = (z) => [0.3, 1.0, 0.55, 0.85][z % 4];
  const use0 = (calm(zi) + (calm(zi + 1) - calm(zi)) * zf) * (0.65 + 0.6 * hash(id, ri, 91));
  const sway = 0.9 + 0.25 * wave(s, 0.13, id * 4.1);
  // Traffic wanders across the lane and the two tracks differ in width and depth.
  const mid0 = y * N + id * per, drift = 0.22 * wander[mid0 + per / 2] + 0.08 * wave(s, 0.11, id * 2.4);
  const gauge = 0.72 + 0.12 * hash(id, ri, 17), soft = 0.5 + 0.15 * hash(id, ri, 19);
  const drip = ss(0.4, 1, wave(s, 0.31, id * 5.3) * wave(s, 0.13, id * 1.7) * 1.3);
  const joint = 1 - 0.08 * (1 - ss(0, LEN / N, runLen / 2 - Math.abs(rf)));
  // One repair per 32 m cell at most. It either spans the slot or stops well short of it.
  const cell = Math.floor(s / 32), h = hash(cell, id, 13), kind = hash(cell, id, 47), at = slot(id);
  const over = kind < 0.4, before = kind < 0.7, ext = hash(cell, id, 29);
  let r0, r1;
  if (over) { r0 = at - 2.5 - 7 * ext; r1 = at + 2.5 + 8 * hash(cell, id, 31); }
  else if (before) { r0 = 0.5 + 2 * ext; r1 = at - 2 - 2 * hash(cell, id, 31); }
  else { r0 = at + 2 + 2 * ext; r1 = 31.5 - 3 * hash(cell, id, 31); }
  const depth = 0.8 + 0.09 * hash(cell, id, 3), narrow = !over && hash(cell, id, 61) < 0.35;
  const oc = s / oldLen, oi = oc | 0, env = ss(0, 0.08, 0.5 - Math.abs(oc - oi - 0.5));
  for (let i = 0; i < per; i++) {
    const p = y * N + id * per + i, lc = ((i + 0.5) / per - 0.5) * LW;
    const w = Math.exp(-sq((Math.abs(lc - drift - 0.05 * big[p]) - gauge) / soft));
    const use = clamp(use0 * (sway + 0.2 * big[p] + 0.4 * patchy[p]), 0, 1.2);
    let o = batch * (1 - 0.065 * w * use);
    o *= 1 - 0.12 * drip * Math.exp(-sq((lc - drift) / 0.3)) * clamp(0.8 + 0.4 * mid[p], 0.3, 1.3);
    if (seamOn) o *= 1 - 0.12 * (1 - ss(0.015, 0.04, Math.abs(lc - LW / 2 + 0.22 + 0.02 * big[p])));
    let fix = 0;
    if (h < share) {
      const q = s % 32;
      fix = 1 - ss(-0.12, 0.12, Math.max(r0 - q, q - r1) + 0.03 * mid[p]);
      // Most repairs span the lane; some cover part of it.
      if (narrow) fix *= 1 - ss(-0.02, 0.02, Math.abs(lc - 0.3) - 0.95 + 0.02 * mid[p]);
    }
    o *= joint * (1 + (depth - 1) * fix);
    tone[p] = o; sum += o; wheel[p] = w;
    // Older paint comes in strips half a lane wide and about one dash long, one strip centred on each lane line.
    const strip = (id * 2 + (i < per / 4 ? 0 : i < (per * 3) / 4 ? 1 : 2)) % (LANES * 2);
    const age = hash(strip, oi, 3), old = ss(0.76, 0.92, age) * env;
    thr[p] = Math.max(wear * ss(0.3, 1, w) * (0.6 + 0.5 * old), 0.5 * old, 0.1 * age * env) * (1 - fix);
  }
}
const mean = sum / M;
const buf = Buffer.alloc(M * 9), q8 = (v) => Math.round(clamp(v) * 255), e = (v) => q8(0.5 + v * 0.16);
for (let i = 0; i < M; i++) {
  buf[i * 3] = e(grain[i]); buf[i * 3 + 1] = e(nx[i]); buf[i * 3 + 2] = e(ny[i]);
  const j = (M + i) * 3, k = (2 * M + i) * 3;
  buf[j] = q8(tone[i] / mean - 0.5); buf[j + 1] = q8(wheel[i]); buf[j + 2] = q8(0.5 + 0.2 * broad[i]);
  buf[k] = q8(paint[i]); buf[k + 1] = q8(thr[i] * 1.6); buf[k + 2] = 128;
}
const tmp = out + '.raw';
writeFileSync(tmp, buf);
spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${N}x${N * 3}`, '-i', tmp, '-pix_fmt', 'yuvj444p', '-q:v', '3', out], { stdio: 'inherit' });
rmSync(tmp);
