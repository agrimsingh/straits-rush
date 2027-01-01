import { rng } from '../kit/geom';

/** Layers of the detail array. Each texel: r brightness (0.5 = neutral), g/b normal xy, a micro height. */
export const DL = { noise: 0, grass: 1, slab: 2, paver: 3, concrete: 4, ashlar: 5, rock: 6, timber: 7, grain: 8, soil: 9, concreteWall: 10, streak: 11, granite: 12, leaves: 13 } as const;
export const DETAIL_LAYERS = 14;

type Fn = (x: number, y: number) => number;

/** Tileable value noise with `p` cells across [0,1). */
function vnoise(rand: () => number, px: number, py = px): Fn {
  const g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (x, y) => {
    const fx = x * px, fy = y * py, i = Math.floor(fx), j = Math.floor(fy);
    let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const i0 = ((i % px) + px) % px, i1 = (i0 + 1) % px, j0 = (((j % py) + py) % py) * px, j1 = ((((j + 1) % py) + py) % py) * px;
    const a = g[j0 + i0], b = g[j0 + i1], c = g[j1 + i0], d = g[j1 + i1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
function fbm(rand: () => number, p: number, oct = 4, py = p): Fn {
  const o: Fn[] = []; for (let i = 0; i < oct; i++) o.push(vnoise(rand, p << i, py << i));
  let tot = 0; for (let i = 0; i < oct; i++) tot += 0.5 ** i;
  return (x, y) => { let s = 0, a = 1; for (let i = 0; i < oct; i++) { s += o[i](x, y) * a; a *= 0.5; } return s / tot; };
}
const sm = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Coursed masonry: returns [joint 0..1 (1 = face), block random, local u, local v]. */
function courses(rand: () => number, rows: number, cols: number, joint: number, shift: number, jitter = 0) {
  const offs: number[] = [], ids: number[] = [];
  for (let r = 0; r < rows; r++) offs.push((r * shift + (rand() - 0.5) * jitter) / cols);
  for (let i = 0; i < rows * cols; i++) ids.push(rand());
  const out = [0, 0, 0, 0];
  return (x: number, y: number) => {
    const fy = y * rows, r = Math.floor(fy) % rows, v = fy - Math.floor(fy);
    let fx = (x + offs[r]) * cols; fx = ((fx % cols) + cols) % cols;
    const c = Math.floor(fx) % cols, u = fx - Math.floor(fx);
    const du = Math.min(u, 1 - u) / cols, dv = Math.min(v, 1 - v) / rows;
    out[0] = sm(joint * 0.5, joint * 1.8, Math.min(du, dv)); out[1] = ids[r * cols + c]; out[2] = u; out[3] = v;
    return out;
  };
}

export function makeDetail(N: number): Uint8Array {
  const rand = rng(1937), data = new Uint8Array(N * N * 4 * DETAIL_LAYERS), A = new Float32Array(N * N), H = new Float32Array(N * N);
  const speck = new Float32Array(N * N); for (let i = 0; i < speck.length; i++) speck[i] = rand();
  const bake = (layer: number, bump: number, f: (x: number, y: number, k: number) => void) => {
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) f(i / N, j / N, j * N + i);
    // normalise mean brightness to neutral
    let mean = 0; for (let k = 0; k < A.length; k++) mean += A[k]; mean /= A.length;
    const o0 = layer * N * N * 4, s = (bump * N) / 256;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * N + i, l = H[j * N + ((i + N - 1) % N)], r = H[j * N + ((i + 1) % N)], d = H[((j + N - 1) % N) * N + i], u = H[((j + 1) % N) * N + i];
      const put = (c: number, v: number) => (data[o0 + k * 4 + c] = v <= 0 ? 0 : v >= 1 ? 255 : v * 255);
      put(0, (A[k] / mean) * 0.5); put(1, 0.5 - (r - l) * s * 0.5); put(2, 0.5 - (u - d) * s * 0.5); put(3, H[k]);
    }
  };

  // raw noise layer: four independent channels
  {
    const ch = [fbm(rand, 4, 5), fbm(rand, 8, 4), fbm(rand, 16, 3), fbm(rand, 6, 4)];
    for (let c = 0; c < 4; c++) for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) data[(j * N + i) * 4 + c] = Math.min(255, Math.max(0, ((ch[c](i / N, j / N) - 0.5) * 2.4 + 0.5) * 255));
  }
  // grass: clumps plus drawn blades
  {
    const cl = fbm(rand, 8, 4); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, v = cl(i / N, j / N); A[k] = 0.55 + v * 0.5; H[k] = v * 0.4; }
    for (let b = 0; b < (N * N) / 5; b++) {
      const x = rand() * N, y = rand() * N, a = rand() * 6.283, len = ((2 + rand() * 5) * N) / 256 + 1, t = 0.6 + rand() * 0.9, h = 0.4 + rand() * 0.6;
      for (let s = 0; s < len; s++) { const k = (((Math.round(y + Math.sin(a) * s) % N) + N) % N) * N + (((Math.round(x + Math.cos(a) * s) % N) + N) % N); A[k] = A[k] * 0.35 + t * 0.6; H[k] = h * (0.5 + (0.5 * s) / len); }
    }
    bake(DL.grass, 1.6, () => {});
  }
  // granite slabs 2 x 4
  {
    const c = courses(rand, 4, 2, 0.0022, 0.5), f = fbm(rand, 8, 3), g = fbm(rand, 32, 2);
    bake(DL.slab, 2.5, (x, y, k) => {
      const [e, id] = c(x, y), sp = speck[k];
      A[k] = (0.93 + id * 0.14) * (0.9 + f(x, y) * 0.2) * (0.82 + sp * 0.36) * (0.45 + 0.55 * e);
      H[k] = e * (0.6 + id * 0.15) + g(x, y) * 0.1 + sp * 0.05;
    });
  }
  // pavers 6 x 12 running bond
  {
    const c = courses(rand, 12, 6, 0.0035, 0.5), f = fbm(rand, 16, 3);
    bake(DL.paver, 2.2, (x, y, k) => {
      const [e, id] = c(x, y);
      A[k] = (0.78 + id * 0.44) * (0.85 + f(x, y) * 0.3) * (0.88 + speck[k] * 0.24) * (0.5 + 0.5 * e);
      H[k] = e * (0.55 + id * 0.25) + f(x, y) * 0.15;
    });
  }
  // concrete slabs 2 x 2
  {
    const c = courses(rand, 2, 2, 0.0025, 0), f = fbm(rand, 4, 5), f2 = fbm(rand, 12, 3);
    bake(DL.concrete, 1.5, (x, y, k) => {
      const [e, id] = c(x, y), n = f(x, y);
      const stain = sm(0.55, 0.7, f2(x, y));
      A[k] = (0.96 + id * 0.07) * (0.86 + n * 0.28) * (0.9 + speck[k] * 0.2) * (1 - stain * 0.07) * (0.6 + 0.4 * e);
      H[k] = e * 0.6 + n * 0.3 + speck[k] * 0.05;
    });
  }
  // ashlar
  {
    const c = courses(rand, 8, 4, 0.004, 0.5, 0.3), f = fbm(rand, 16, 4), st = fbm(rand, 3, 3);
    bake(DL.ashlar, 3, (x, y, k) => {
      const [e, id] = c(x, y), n = f(x, y);
      A[k] = (0.82 + id * 0.36) * (0.7 + n * 0.6) * (0.8 + st(x, y) * 0.4) * (0.88 + speck[k] * 0.24) * (0.55 + 0.45 * e);
      H[k] = e * (0.4 + id * 0.2) + n * 0.45;
    });
  }
  // rock: voronoi
  {
    const P = 7, pts = Array.from({ length: P * P }, () => [rand(), rand(), rand(), rand() - 0.5, rand() - 0.5]);
    const f = fbm(rand, 16, 4), w = fbm(rand, 6, 3);
    bake(DL.rock, 5, (x, y, k) => {
      const wx = x * P + (w(x, y) - 0.5) * 0.8, wy = y * P + (w(y, x) - 0.5) * 0.8, ci = Math.floor(wx), cj = Math.floor(wy);
      let d1 = 9, d2 = 9, q = pts[0], ox = 0, oy = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const p = pts[((cj + j + P * 4) % P) * P + ((ci + i + P * 4) % P)], dx = ci + i + p[0] - wx, dy = cj + j + p[1] - wy, d = Math.hypot(dx, dy);
        if (d < d1) { d2 = d1; d1 = d; q = p; ox = dx; oy = dy; } else if (d < d2) d2 = d;
      }
      const e = sm(0.0, 0.18, d2 - d1), n = f(x, y);
      A[k] = (0.75 + q[2] * 0.5) * (0.65 + n * 0.7) * (0.5 + 0.5 * e) * (0.88 + speck[k] * 0.24);
      H[k] = Math.min(1, Math.max(0, e * (0.55 - d1 * 0.25 + ox * q[3] * 0.5 + oy * q[4] * 0.5) + n * 0.35));
    });
  }
  // timber grain along x (boards themselves are laid out in the shader)
  {
    const g = fbm(rand, 3, 4, 96), w = fbm(rand, 4, 3), f = vnoise(rand, 8, 192);
    bake(DL.timber, 2, (x, y, k) => {
      const n = g(x + w(x, y) * 0.1, y + w(y, x) * 0.04), l = f(x, y);
      A[k] = 0.72 + n * 0.45 + l * 0.18 + speck[k] * 0.06;
      H[k] = n * 0.6 + l * 0.35;
    });
  }
  // asphalt / aggregate grain
  {
    const f = fbm(rand, 6, 4), g = vnoise(rand, 128);
    bake(DL.grain, 1.2, (x, y, k) => { const n = g(x, y), sp = speck[k]; A[k] = (0.85 + f(x, y) * 0.3) * (0.75 + n * 0.5) * (0.8 + sp * 0.4) + (sp > 0.985 ? 0.6 : 0); H[k] = n * 0.6 + sp * 0.25 + f(x, y) * 0.15; });
  }
  // soil and litter
  {
    const f = fbm(rand, 6, 5), g = vnoise(rand, 64);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, n = f(i / N, j / N), m = g(i / N, j / N); A[k] = 0.4 + n * 1.1 + m * 0.3 + speck[k] * 0.15; H[k] = n * 0.7 + m * 0.3; }
    for (let b = 0; b < N * 3; b++) {
      const x = Math.floor(rand() * N), y = Math.floor(rand() * N), r = Math.max(1, Math.round(((1 + rand() * 2.5) * N) / 256)), t = rand() < 0.3 ? 1.8 : 0.7 + rand() * 0.9;
      for (let j = -r; j <= r; j++) for (let i = -r * 2; i <= r * 2; i++) if ((i * i) / 4 + j * j <= r * r) { const k = ((y + j + N) % N) * N + ((x + i + N) % N); A[k] = t; H[k] = Math.min(1, H[k] + 0.1); }
    }
    bake(DL.soil, 3, () => {});
  }
  // cast concrete wall panels with form lines
  {
    const c = courses(rand, 4, 2, 0.002, 0), f = fbm(rand, 4, 5), s = fbm(rand, 24, 3, 2);
    bake(DL.concreteWall, 1.2, (x, y, k) => {
      const [e, id, u, v] = c(x, y), n = f(x, y);
      const hole = (Math.abs(((u * 3) % 1) - 0.5) < 0.012 && Math.abs(v - 0.5) < 0.024) ? 0.5 : 1;
      A[k] = (0.95 + id * 0.1) * (0.85 + n * 0.3) * (0.86 + s(x, y) * 0.28) * (0.9 + speck[k] * 0.2) * (0.65 + 0.35 * e) * hole;
      H[k] = e * 0.55 * hole + n * 0.35 + speck[k] * 0.05;
    });
  }
  // vertical streaks
  {
    const s = fbm(rand, 16, 4, 2), f = fbm(rand, 4, 4);
    bake(DL.streak, 0, (x, y, k) => { A[k] = 0.5 + s(x, y) * 1.0; H[k] = Math.min(1, Math.max(0, (f(x, y) - 0.5) * 2.5 + 0.5)); });
  }
  // flamed granite: crystals, faint veining and gum spots
  {
    const f = fbm(rand, 4, 4), g = vnoise(rand, 96), gum = vnoise(rand, 48), gm = vnoise(rand, 8);
    bake(DL.granite, 1.2, (x, y, k) => {
      const n = f(x, y), c = g(x, y), sp = speck[k];
      const spot = sm(0.86, 0.93, gum(x, y)) * sm(0.55, 0.7, gm(x, y));
      A[k] = (0.9 + n * 0.2) * (0.86 + c * 0.28) * (0.84 + sp * 0.32) * (sp > 0.97 ? 0.7 : 1) * (1 - spot * 0.35);
      H[k] = 0.55 + (c - 0.5) * 0.3 + (n - 0.5) * 0.4 + (sp - 0.5) * 0.15 - spot * 0.2;
    });
  }
  // overlapping leaves
  {
    for (let k = 0; k < A.length; k++) { A[k] = 0.25; H[k] = 0.1; }
    const sc = N / 256, count = 2600;
    for (let b = 0; b < count; b++) {
      const x = rand() * N, y = rand() * N, a = rand() * 6.283, ca = Math.cos(a), sa = Math.sin(a);
      const L = (5 + rand() * 5) * sc, Wd = L * 0.42, h = 0.3 + 0.7 * (b / count), t = 0.55 + h * 0.6 + rand() * 0.4, R = Math.ceil(L);
      for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
        const u = (i * ca + j * sa) / L, v = (-i * sa + j * ca) / Wd;
        if (u * u + v * v > 1) continue;
        const k = ((((Math.round(y) + j) % N) + N) % N) * N + ((((Math.round(x) + i) % N) + N) % N);
        A[k] = t * (0.8 + 0.3 * (u * 0.5 + 0.5)) * (Math.abs(v) < 0.12 ? 1.2 : 1);
        H[k] = Math.min(1, h * 0.85 + 0.15 * (1 - Math.abs(v)));
      }
    }
    bake(DL.leaves, 2.5, () => {});
  }
  return data;
}
