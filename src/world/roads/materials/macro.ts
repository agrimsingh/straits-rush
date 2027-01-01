/**
 * Tileable wear masks, generated once on the CPU so weathering works without downloaded assets.
 * One layer per surface family; the shader reads a single texel of one layer per fragment.
 *  0 asphalt : R tone, G oil, B ravelling, A crack distance (1 = centre line)
 *  1 ground  : R tone, G grime, B damp/moss, A basin depth (puddles, 1 = low)
 *  2 grass   : R tone, G dryness, B bare soil, A clumping
 *  3 wall    : R tone, G runoff streaks, B algae, A runoff below each 2 m course
 */
export const MACRO_LAYERS = 4;
/** Metres covered by one repeat of each layer. */
export const MACRO_METRES = [28, 24, 36, 16];

function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Gen {
  rnd = mulberry(20261229);
  constructor(readonly n: number) {}

  /** Adds one octave of tileable gradient noise with fx by fy cells. */
  octave(out: Float32Array, fx: number, fy: number, amp: number) {
    const n = this.n, G = (fx + 1) * (fy + 1), gx = new Float32Array(G), gy = new Float32Array(G), W = fx + 1;
    for (let j = 0; j < fy; j++) for (let i = 0; i < fx; i++) { const a = this.rnd() * 6.2832; gx[j * W + i] = Math.cos(a); gy[j * W + i] = Math.sin(a); }
    for (let j = 0; j < fy; j++) { gx[j * W + fx] = gx[j * W]; gy[j * W + fx] = gy[j * W]; }
    gx.copyWithin(fy * W, 0, W); gy.copyWithin(fy * W, 0, W);
    const ix = new Int32Array(n), tx = new Float32Array(n), wx = new Float32Array(n);
    const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    for (let x = 0; x < n; x++) { const p = ((x + 0.5) / n) * fx, i = Math.min(fx - 1, Math.floor(p)); ix[x] = i; tx[x] = p - i; wx[x] = fade(p - i); }
    for (let y = 0; y < n; y++) {
      const p = ((y + 0.5) / n) * fy, j = Math.min(fy - 1, Math.floor(p)), t = p - j, w = fade(t), o = j * W;
      for (let x = 0; x < n; x++) {
        const k = o + ix[x], u = tx[x];
        const a = gx[k] * u + gy[k] * t, b = gx[k + 1] * (u - 1) + gy[k + 1] * t;
        const c = gx[k + W] * u + gy[k + W] * (t - 1), d = gx[k + W + 1] * (u - 1) + gy[k + W + 1] * (t - 1);
        const e = a + (b - a) * wx[x], f = c + (d - c) * wx[x];
        out[y * n + x] += (e + (f - e) * w) * amp;
      }
    }
  }

  /** fbm normalised to roughly unit deviation around 0. */
  fbm(fx: number, fy = fx, oct = 5, gain = 0.55) {
    const f = new Float32Array(this.n * this.n);
    let amp = 1;
    for (let i = 0; i < oct && fx <= this.n / 2 && fy <= this.n / 2; i++, fx *= 2, fy *= 2, amp *= gain) this.octave(f, fx, fy, amp);
    let m = 0, v = 0;
    for (let i = 0; i < f.length; i++) m += f[i];
    m /= f.length;
    for (let i = 0; i < f.length; i++) { f[i] -= m; v += f[i] * f[i]; }
    const k = 1 / Math.sqrt(v / f.length || 1);
    for (let i = 0; i < f.length; i++) f[i] *= k;
    return f;
  }

  /** Soft elliptical blob, max-combined. */
  blob(f: Float32Array, cx: number, cy: number, rx: number, ry: number, amp: number, grain: Float32Array) {
    const n = this.n, R = 1.4;
    for (let y = Math.floor(cy - ry * R); y <= cy + ry * R; y++) for (let x = Math.floor(cx - rx * R); x <= cx + rx * R; x++) {
      const i = (((y % n) + n) % n) * n + (((x % n) + n) % n);
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry) + grain[i] * 0.22;
      const v = amp * (1 - sstep(0.55, 1, d));
      if (v > f[i]) f[i] = v;
    }
  }

  /** Wandering crack stored as a distance ramp so the shader can draw it thinner than a texel. */
  crack(f: Float32Array, x: number, y: number, ang: number, len: number, depth = 0) {
    const n = this.n, W = Math.max(3, (n / 128));
    for (let s = 0; s < len; s += 0.7) {
      ang += (this.rnd() - 0.5) * 0.5;
      x += Math.cos(ang) * 0.7; y += Math.sin(ang) * 0.7;
      const life = Math.min(1, s / 20, (len - s) / 20);
      for (let j = Math.floor(y - W); j <= y + W; j++) for (let i = Math.floor(x - W); i <= x + W; i++) {
        const v = (1 - Math.hypot(i - x, j - y) / W) * (0.55 + 0.45 * life);
        const k = (((j % n) + n) % n) * n + (((i % n) + n) % n);
        if (v > f[k]) f[k] = v;
      }
      if (depth < 1 && this.rnd() < 0.012) this.crack(f, x, y, ang + (this.rnd() < 0.5 ? 1 : -1), len * 0.3, depth + 1);
    }
  }
}

const sstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function* macroSteps(n: number): Generator<Float32Array[]> {
  const g = new Gen(n), L = n * n, r = () => g.rnd();
  const map = (f: Float32Array, fn: (v: number, i: number) => number) => { const o = new Float32Array(L); for (let i = 0; i < L; i++) o[i] = fn(f[i], i); return o; };
  const unit = (f: Float32Array, k = 0.2) => map(f, (v) => 0.5 + v * k);

  { // asphalt: v runs along the road
    const px = n / MACRO_METRES[0];
    const streak = g.fbm(24, 3, 4), broad = g.fbm(4, 4, 5), fine = g.fbm(48, 48, 3);
    const tone = map(broad, (v, i) => 0.5 + v * 0.13 + streak[i] * 0.1);
    const oil = map(g.fbm(40, 6, 3), (v, i) => sstep(1.4, 3.0, v) * 0.3);
    for (let c = 0; c < 10; c++) {
      const cx = r() * n, cy = r() * n, drops = 3 + Math.floor(r() * 8);
      for (let d = 0; d < drops; d++) { const s = (0.08 + r() * 0.22) * px; g.blob(oil, cx + (r() - 0.5) * px * 1.2, cy + (r() - 0.5) * px * 3, s, s * (1 + r()), 0.4 + r() * 0.6, fine); }
    }
    // Repairs themselves are lane-aligned decals; this mask only mottles the binder.
    const mottle = g.fbm(12, 7, 5, 0.7);
    const patch = map(mottle, (v, i) => sstep(0.7, 1.6, v + fine[i] * 0.35));
    const crack = new Float32Array(L);
    for (let c = 0; c < 4; c++) g.crack(crack, (0.2 + r() * 0.45) * n, (0.2 + r() * 0.45) * n, (c % 2 ? 0 : Math.PI / 2) + (r() - 0.5) * 0.8, (2 + r() * 3.5) * px);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (Math.min(x, y, n - 1 - x, n - 1 - y) < n * 0.03) crack[y * n + x] = 0;
    yield [tone, oil, patch, crack];
  }
  { // hard ground
    const px = n / MACRO_METRES[1];
    const a = g.fbm(3, 3, 6), b = g.fbm(6, 6, 6, 0.65), c = g.fbm(5, 5, 6, 0.6), d = g.fbm(5, 5, 4), fine = g.fbm(64, 64, 2);
    const grime = map(b, (v, i) => 0.6 * sstep(-0.2, 1.8, v + fine[i] * 0.25));
    // spills with a darker rim, and trodden gum
    for (let k = 0; k < 70; k++) { const rad = (0.15 + r() * 0.6) * px; g.blob(grime, r() * n, r() * n, rad, rad * (0.6 + r() * 0.8), 0.45 + r() * 0.5, fine); }
    for (let k = 0; k < 900; k++) {
      const x = r() * n, y = r() * n;
      if (c[(Math.floor(x) % n) * n + (Math.floor(y) % n)] + (r() - 0.3) < 0) continue;
      g.blob(grime, x, y, 0.035 * px, 0.035 * px, 0.8 + r() * 0.2, fine);
    }
    yield [unit(a), grime, map(c, (v) => sstep(0.3, 1.7, v)), unit(d, 0.2)];
  }
  { // lawn
    const a = g.fbm(3, 3, 6, 0.5), b = g.fbm(6, 6, 6, 0.6), c = g.fbm(8, 8, 6, 0.6), d = g.fbm(32, 32, 3);
    yield [unit(a), map(b, (v, i) => sstep(0.5, 2.2, v + d[i] * 0.25)), map(c, (v, i) => sstep(1.9, 3.0, v + d[i] * 0.4 + b[i] * 0.6)), unit(d, 0.22)];
  }
  { // wall: columns run along v
    const a = g.fbm(4, 4, 5), cols = g.fbm(40, 2, 3), wide = g.fbm(10, 2, 3), gate = g.fbm(5, 3, 3), c = g.fbm(10, 8, 6, 0.65);
    // Runoff hangs from ledges and formwork joints every few metres.
    const drip = new Float32Array(L), px = n / MACRO_METRES[3], courses = 8;
    const len = new Float32Array(n);
    for (let q = 0; q < courses; q++) {
      const top = Math.round(((q + 1) / courses) * n) - 1, reach = (r() < 0.5 ? 0.5 : 1.6) * px * (0.6 + r());
      for (let x = 0; x < n; x++) len[x] = r();
      for (let pass = 0; pass < 4; pass++) for (let x = 0; x < n; x++) len[x] = (len[(x + n - 1) % n] + len[x] + len[(x + 1) % n]) / 3;
      for (let x = 0; x < n; x++) {
        const i0 = top * n + x, L2 = reach * Math.max(0, 0.3 + (len[x] - 0.5) * 3 + cols[i0] * 0.5 + wide[i0] * 0.5);
        const amp = sstep(-0.8, 1.0, gate[i0] + wide[i0] * 0.5);
        for (let y = 0; y < L2; y++) {
          const i = ((top - y + n) % n) * n + x;
          drip[i] = Math.max(drip[i], amp * (1 - y / L2) ** 1.2);
        }
      }
    }
    yield [unit(a), map(cols, (v, i) => sstep(-0.5, 1.8, v + wide[i] * 0.8) * (0.35 + 0.65 * sstep(-1.2, 0.8, gate[i]))), map(c, (v, i) => 0.3 + v * 0.25 + wide[i] * 0.08), drip];
  }
}

export function encodeLayer(out: Uint8Array, layer: number, ch: Float32Array[], n: number) {
  const o = layer * n * n * 4;
  for (let c = 0; c < 4; c++) { const f = ch[c]; for (let i = 0; i < n * n; i++) out[o + i * 4 + c] = Math.max(0, Math.min(255, f[i] * 255 + 0.5)); }
}

/** Gain that keeps the mean lawn colour on target after the dry and bare shifts in the shader. */
export function lawnGain(ch: Float32Array[], target = [0.07, 0.11, 0.03]): [number, number, number] {
  const dryC = [1.7, 1.15, 1.2], soil = [0.1, 0.072, 0.043], out: [number, number, number] = [1, 1, 1];
  for (let c = 0; c < 3; c++) {
    let k = 0, fixed = 0; const L = ch[0].length;
    for (let i = 0; i < L; i++) {
      const bare = sstep(0.3, 0.9, ch[2][i]) * 0.6;
      k += (1 + (dryC[c] - 1) * Math.min(1, ch[1][i])) * (1 + (ch[0][i] - 0.5) * 0.56 + (ch[3][i] - 0.5) * 0.4) * (1 - bare);
      fixed += soil[c] * bare;
    }
    out[c] = (target[c] - fixed / L) / (target[c] * (k / L));
  }
  return out;
}

/**
 * Fifth layer, built for the high tiers only. v runs along the road.
 * R standing-water basins (1 = deepest), G lengthwise streaks, B mottling, A chipping.
 */
export function richMask(n: number): Float32Array[] {
  const g = new Gen(n), L = n * n;
  g.rnd = mulberry(771203);
  const map = (f: Float32Array, fn: (v: number, i: number) => number) => { const o = new Float32Array(L); for (let i = 0; i < L; i++) o[i] = fn(f[i], i); return o; };
  const pool = g.fbm(6, 3, 5, 0.5), edge = g.fbm(24, 12, 3, 0.6), streak = g.fbm(64, 3, 3, 0.7), mottle = g.fbm(10, 10, 5, 0.65), chip = g.fbm(40, 40, 3, 0.8);
  return [map(pool, (v, i) => 0.5 + v * 0.2 + edge[i] * 0.05), map(streak, (v) => 0.5 + v * 0.22), map(mottle, (v) => 0.5 + v * 0.22), map(chip, (v) => 0.5 + v * 0.24)];
}

/** Metres covered by one repeat of the aggregate layer. */
export const GRAIN_METRES = 0.75;

/**
 * Sixth layer, high tiers only: crushed aggregate in binder.
 * RG tilt, B tone around 0.5, A height.
 */
export function grainMask(n: number): Float32Array[] {
  const g = new Gen(n), L = n * n;
  g.rnd = mulberry(90210);
  const H = new Float32Array(L), T = new Float32Array(L).fill(0.3);
  // Stones of two sizes, stamped as irregular domes.
  const stones = (cells: number, fill: number, lift: number) => {
    const c = n / cells;
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      if (g.rnd() > fill) continue;
      const cx = (i + g.rnd()) * c, cy = (j + g.rnd()) * c, rad = c * (0.45 + g.rnd() * 0.4);
      const ang = g.rnd() * 3.1416, ca = Math.cos(ang), sa = Math.sin(ang), sq = 0.65 + g.rnd() * 0.35;
      const top = lift * (0.6 + g.rnd() * 0.4), tone = 0.45 + g.rnd() * 0.3 + (g.rnd() < 0.08 ? 0.2 : 0);
      const R = Math.ceil(rad);
      for (let y = Math.floor(cy) - R; y <= cy + R; y++) for (let x = Math.floor(cx) - R; x <= cx + R; x++) {
        const dx = x - cx, dy = y - cy, u = (dx * ca + dy * sa) / rad, v = (dy * ca - dx * sa) / (rad * sq);
        const d = Math.max(Math.abs(u), Math.abs(v)) * 0.5 + Math.hypot(u, v) * 0.6;
        if (d >= 1) continue;
        const h = top * Math.min(1, (1 - d) * 2.2), k = (((y % n) + n) % n) * n + (((x % n) + n) % n);
        if (h > H[k]) { H[k] = h; T[k] = 0.3 + (tone - 0.3) * Math.min(1, (1 - d) * 4); }
      }
    }
  };
  stones(Math.round(n / 8), 0.9, 1);
  stones(Math.round(n / 4), 0.8, 0.7);
  let mean = 0;
  for (let i = 0; i < L; i++) { T[i] += (g.rnd() - 0.5) * 0.12; mean += T[i]; }
  mean /= L;
  const X = new Float32Array(L), Y = new Float32Array(L), at = (x: number, y: number) => H[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x;
    X[i] = 0.5 + (at(x - 1, y) - at(x + 1, y)) * 0.9;
    Y[i] = 0.5 + (at(x, y - 1) - at(x, y + 1)) * 0.9;
    T[i] += 0.5 - mean;
  }
  return [X, Y, T, H];
}

export interface MacroData { data: Uint8Array<ArrayBuffer>; depth: number; gain: [number, number, number] }

/** All layers encoded. `rich` appends the two layers the high tiers read. */
export function* macroLayers(n: number, rich: boolean): Generator<Float32Array[]> {
  yield* macroSteps(n);
  if (rich) { yield richMask(n); yield grainMask(n); }
}
export const macroDepth = (rich: boolean) => MACRO_LAYERS + (rich ? 2 : 0);

export function macroData(n: number, rich = false): MacroData {
  const depth = macroDepth(rich), data = new Uint8Array(n * n * 4 * depth);
  let gain: MacroData['gain'] = [1, 1, 1], l = 0;
  for (const ch of macroLayers(n, rich)) {
    encodeLayer(data, l, ch, n);
    if (l++ === 2) gain = lawnGain(ch);
  }
  return { data, depth, gain };
}
