/**
 * Geometric leaf clusters for the nearest trees. Each large foliage card of a grown tree becomes a
 * volume of smaller, finer clusters spread through its depth. Pure, so it runs in Node.
 */

/** The foliage atlas whose rows the spray atlas follows. */
export const SPRAY_SOURCE = 'hero-grown/leaves';

export interface Geo { count: number; tris: number; position: Float32Array; normal: Int8Array; uv: Float32Array; tint: Uint8Array; part: Uint8Array; index: Uint16Array | Uint32Array }
/** Floats per card: centre xyz, size, normal xyz, seed, tint rgb, sky visibility, heading, tilt, openness, height in the crown, reach from the trunk, offset from its lobe's centre xyz, lobe rank, offset from its clump's centre xyz, clump rank, order in which cards give way to openings, push along the outline, clump radius, closeness to a window, growth direction xyz, uneven field over the crown, shoulder position xyz, shoulder rank, place along the shoulder. */
export const STRIDE = 38;

export interface Crown {
  n: number;
  /** Row of the atlas. */
  family: number;
  /** Atlas layer and part code of the source cards. */
  layer: number; code: number;
  data: Float32Array;
  /** Foliage density on a coarse grid, for occlusion and self-shadowing. */
  grid: Float32Array; lo: [number, number, number]; dim: [number, number, number]; cell: number;
  /** Mean tint and top of the foliage. */
  tone: number; top: number;
  /** Mean card size in metres. */
  size: number;
  /** Index range of the wood in the source level. */
  wood: number;
  /** Height of the lowest foliage and middle of the crown. */
  base: number; mid: [number, number, number];
  /** Cards kept at the coarser level; the first `far` entries. */
  far: number;
  /** Read from cards that `gatherCrown` made. */
  gathered?: boolean;
  /** Half width and half height of the foliage, filled when first needed. */
  extent?: [number, number];
}

export function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/** Number of leading indices that belong to wood, or -1 when the layout is unexpected. */
export function woodRange(part: ArrayLike<number>, count: number, index: ArrayLike<number>) {
  let first = 0;
  while (first < count && part[first * 4 + 2] !== 2) first++;
  let wood = 0;
  while (wood < index.length && index[wood] < first) wood++;
  for (let i = wood; i < index.length; i++) if (index[i] < first) return -1;
  return wood;
}

/** Read the 3×3-vertex cards of a grown tree's finest level. Null for any other layout. */
export function readCrown(g: Geo, seed = 1): Crown | null {
  let first = 0;
  while (first < g.count && g.part[first * 4 + 2] !== 2) first++;
  const verts = g.count - first;
  if (verts < 90 || verts % 9) return null;
  for (let i = first; i < g.count; i++) if (g.part[i * 4 + 2] !== 2) return null;
  const wood = woodRange(g.part, g.count, g.index);
  if (wood < 0) return null;
  const all = verts / 9, A = new Float32Array(all * STRIDE), P = g.position, U = g.uv, R = rng(seed);
  let size = 0, tone = 0;
  const lo: [number, number, number] = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const family = Math.max(0, Math.min(3, Math.floor((1 - U[(first + 4) * 2 + 1]) * 4)));
  for (let k = 0; k < all; k++) {
    const a = first + k * 9, m = a + 4, o = k * STRIDE;
    const sx = P[a * 3 + 6] - P[a * 3], sy = P[a * 3 + 7] - P[a * 3 + 1], sz = P[a * 3 + 8] - P[a * 3 + 2];
    const ux = P[a * 3 + 18] - P[a * 3], uy = P[a * 3 + 19] - P[a * 3 + 1], uz = P[a * 3 + 20] - P[a * 3 + 2];
    const s = (Math.hypot(sx, sy, sz) + Math.hypot(ux, uy, uz)) / 2;
    size += s;
    for (let j = 0; j < 3; j++) {
      // The middle of the card's four corners, moved back to the card's own centre.
      const c = (P[a * 3 + j] + P[a * 3 + 6 + j] + P[a * 3 + 18 + j] + P[a * 3 + 24 + j]) / 4;
      A[o + j] = c + (P[m * 3 + j] - c) * 0.4; lo[j] = Math.min(lo[j], c); hi[j] = Math.max(hi[j], c);
      A[o + 4 + j] = g.normal[m * 4 + j] / 127;
      A[o + 8 + j] = (g.tint[m * 4 + j] / 255) * 2;
    }
    A[o + 3] = s; tone += A[o + 9];
    A[o + 7] = R();
    A[o + 11] = g.tint[m * 4 + 3] / 255;
    const fx = sy * uz - sz * uy, fy = sz * ux - sx * uz, fz = sx * uy - sy * ux;
    A[o + 12] = Math.atan2(fx, fz); A[o + 13] = Math.atan2(fy, Math.hypot(fx, fz));
  }
  size /= all;
  const span = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const cell = Math.max(size * 0.3, span / 28);
  for (let j = 0; j < 3; j++) lo[j] -= size;
  const dim = [0, 1, 2].map((j) => Math.ceil((hi[j] + size - lo[j]) / cell) + 1) as [number, number, number];
  const grid = new Float32Array(dim[0] * dim[1] * dim[2]);
  const crown: Crown = { n: all, family, layer: g.part[first * 4], code: g.part[first * 4 + 3], data: A, grid, lo, dim, cell, tone: tone / all, top: hi[1], size, wood, base: 0, mid: [0, 0, 0], far: all };
  // Optical depth per metre: each card's covered area spread over its volume.
  const splat = (k: number, wgt: number) => {
    const o = k * STRIDE, r = A[o + 3] * 0.36, area = A[o + 3] ** 2 * 0.38 * wgt;
    const reach = Math.max(1, Math.ceil(r / cell));
    const ci = [0, 1, 2].map((j) => Math.floor((A[o + j] - lo[j]) / cell));
    let wsum = 0;
    const hits: number[] = [];
    for (let z = -reach; z <= reach; z++) for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) {
      const i = ci[0] + x, j = ci[1] + y, l = ci[2] + z;
      if (i < 0 || j < 0 || l < 0 || i >= dim[0] || j >= dim[1] || l >= dim[2]) continue;
      const d = Math.hypot(lo[0] + (i + 0.5) * cell - A[o], lo[1] + (j + 0.5) * cell - A[o + 1], lo[2] + (l + 0.5) * cell - A[o + 2]);
      const w = Math.max(0, 1 - d / (r + cell * 0.6));
      if (w <= 0) continue;
      hits.push(i + dim[0] * (j + dim[1] * l), w); wsum += w;
    }
    const k2 = (area * 0.6) / (cell * cell * cell) / Math.max(wsum, 1e-6);
    for (let h = 0; h < hits.length; h += 2) grid[hits[h]] += hits[h + 1] * k2;
  };
  // Openness: how much sky and surroundings a card sees past its neighbours, spread over 0..1.
  const openness = (ext: number, from = 0) => {
    const open = new Float32Array(all);
    for (let k = 0; k < all; k++) {
      const o = k * STRIDE; let v = 0;
      for (const d of SKY) v += d[3] * Math.exp(-depthAlong(crown, A[o], A[o + 1], A[o + 2], d[0], d[1], d[2], size * 0.3, size * 5) * ext);
      open[k] = v;
    }
    const sorted = open.filter((_, k) => A[k * STRIDE + 25] >= from).sort(), o10 = sorted[Math.floor(sorted.length * 0.05)], o95 = sorted[Math.floor(sorted.length * 0.95)];
    for (let k = 0; k < all; k++) open[k] = Math.min(1, Math.max(0, (open[k] - o10) / Math.max(o95 - o10, 1e-3)));
    return open;
  };
  for (let k = 0; k < all; k++) splat(k, 1);
  const open0 = openness(1.2);
  const cx = (lo[0] + hi[0] + size) / 2, cz = (lo[2] + hi[2] + size) / 2, y0 = lo[1] + size;
  const rad = Math.max((hi[0] - lo[0] + hi[2] - lo[2] - 2 * size) / 4, 1e-3);
  const H = Math.max(hi[1] - y0, 1e-3), cy = y0 + H * 0.45;

  // Each limb carries one broad lobe of the crown, and each of its branches a smaller clump.
  const sk = skeleton(g, wood);
  const hasWood = sk.limbs.length >= 2 && sk.branches.length >= 6;
  let lobe: Group, clump: Group;
  if (hasWood) {
    const seeds: number[] = [];
    for (const b of sk.branches) seeds.push(...along(b.pts, 0.85));
    clump = group(A, all, sk.branches.length, R, 1.5, seeds, 0.6);
    lobe = regroup(A, all, clump, sk.limbs.length, (i) => sk.branches[i].limb);
  } else {
    lobe = group(A, all, Math.max(3, Math.min(6, Math.round(all / 110))), R, 1);
    clump = group(A, all, Math.max(6, Math.min(28, Math.round(all / 18))), R, 1.4);
  }
  const rank = Array.from({ length: lobe.k }, () => R()), crank = Array.from({ length: clump.k }, () => R());
  // A smooth swell and recession over the whole crown, so the outline turns uneven and stays connected.
  const ph = Array.from({ length: 6 }, () => R() * 6.283);
  const push = (px: number, py: number, pz: number) => {
    const x = (px - cx) / rad, y = (py - cy) / (H * 0.5), z = (pz - cz) / rad, az = Math.atan2(z, x);
    return Math.max(-1, Math.min(1, 0.55 * Math.sin(2 * az + ph[0] + y * 1.5) + 0.5 * Math.sin(3 * az + ph[1] - y * 2.5) + 0.4 * Math.sin(5 * az + ph[2] + y * 4) + 0.3 * Math.sin(x * 4 + z * 3 + y * 3 + ph[3])));
  };
  // Windows: a few flattened shafts through the lower and middle crown, so some sky shows from whichever side it is seen.
  const shafts: number[][] = [];
  const a0 = R() * 3.14, wide = Math.max(rad, H * 0.6);
  for (let i = 0; i < 5; i++) {
    const t = a0 + i * 1.26 + R() * 0.4, e = 0.05 + R() * 0.45;
    const dx = Math.cos(t) * Math.cos(e), dy = Math.sin(e), dz = Math.sin(t) * Math.cos(e);
    const side = (i % 2 ? 1 : -1) * (0.15 + R() * 0.4) * rad;
    shafts.push([cx - Math.sin(t) * side, y0 + H * (0.25 + R() * 0.4), cz + Math.cos(t) * side, dx, dy, dz, Math.max((0.09 + R() * 0.06) * wide, size * 0.4)]);
  }
  // The lower part of each limb stays clear of foliage.
  const clear: number[] = [];
  if (hasWood) for (const l of sk.limbs) for (let t = 0.2; t <= 0.7; t += 0.1) clear.push(...along(l, t), size * (0.95 - 0.8 * t));
  // Foliage gathers along the outer part of each branch.
  const hold: number[][] = hasWood ? sk.branches.map((b) => [0.5, 0.7, 0.9, 1].flatMap((t) => along(b.pts, t))) : [];
  // The way each clump grows: along its branch, leaning out from the trunk.
  const grow = new Float32Array(clump.k * 3);
  for (let i = 0; i < clump.k; i++) {
    const ox = clump.c[i * 3] - cx, oy = clump.c[i * 3 + 1] - cy, oz = clump.c[i * 3 + 2] - cz, ol = Math.hypot(ox, oy, oz) || 1;
    let gx = ox / ol, gy = (oy / ol) * 0.6 + 0.2, gz = oz / ol;
    if (hasWood) {
      const p = sk.branches[i].pts, n = p.length - 3, bx = p[n] - p[3], by = p[n + 1] - p[4], bz = p[n + 2] - p[5], bl = Math.hypot(bx, by, bz) || 1;
      gx += bx / bl; gy += by / bl; gz += bz / bl;
    }
    const gl = Math.hypot(gx, gy, gz) || 1;
    grow[i * 3] = gx / gl; grow[i * 3 + 1] = gy / gl; grow[i * 3 + 2] = gz / gl;
  }

  const score = new Float32Array(all);
  for (let k = 0; k < all; k++) {
    const o = k * STRIDE, x = A[o] - cx, y = A[o + 1] - y0, z = A[o + 2] - cz;
    const high = y / H, reach = Math.min(1.5, Math.hypot(x, z) / rad);
    let win = 3;
    for (const w of shafts) {
      const px = A[o] - w[0], py = A[o + 1] - w[1], pz = A[o + 2] - w[2], t = px * w[3] + py * w[4] + pz * w[5];
      win = Math.min(win, Math.hypot(px - w[3] * t, (py - w[4] * t) * 1.5, pz - w[5] * t) / w[6]);
    }
    let bare = 0;
    for (let i = 0; i < clear.length; i += 4) bare = Math.max(bare, 1 - Math.hypot(A[o] - clear[i], A[o + 1] - clear[i + 1], A[o + 2] - clear[i + 2]) / clear[i + 3]);
    const c = clump.own[k] * 3;
    let edge = Math.hypot(A[o] - clump.c[c], (A[o + 1] - clump.c[c + 1]) * 1.6, A[o + 2] - clump.c[c + 2]) / clump.r;
    const hp = hold[clump.own[k]];
    if (hp) { edge = 9; for (let i = 0; i < 12; i += 3) edge = Math.min(edge, Math.hypot(A[o] - hp[i], (A[o + 1] - hp[i + 1]) * 1.7, A[o + 2] - hp[i + 2]) / clump.r); }
    edge = Math.min(2.5, edge);
    const fork = Math.max(0, 1 - high * 2.2) * Math.max(0, 1.1 - reach);
    // The heart of the crown, its windows, the lower limbs and the seams between masses open first.
    score[k] = open0[k] * 0.45 + high * 0.3 - fork * 1.5 - edge * 0.55 - bare * 2.5 - Math.max(0, 1.3 - win) * 3 + (crank[clump.own[k]] - 0.5) * 0.6 + (R() - 0.5) * 0.5;
    A[o + 15] = high; A[o + 16] = reach; A[o + 28] = Math.max(0, Math.min(1, (2.4 - win) / 1.4));
    const l = lobe.own[k] * 3;
    for (let j = 0; j < 3; j++) { A[o + 17 + j] = (A[o + j] - lobe.c[l + j]) / lobe.r; A[o + 21 + j] = (A[o + j] - clump.c[c + j]) / clump.r; A[o + 29 + j] = grow[c + j]; }
    A[o + 20] = rank[lobe.own[k]]; A[o + 24] = crank[clump.own[k]]; A[o + 26] = push(A[o], A[o + 1], A[o + 2]); A[o + 27] = clump.r;
  }
  // Take the best cards first and hold back close neighbours a little, so no part empties at once.
  const taken = new Uint8Array(all), near = size * 0.6, n2 = near * near;
  for (let i = 0; i < all; i++) {
    let b = -1, bs = -1e9;
    for (let k = 0; k < all; k++) if (!taken[k] && score[k] > bs) { bs = score[k]; b = k; }
    taken[b] = 1;
    const o = b * STRIDE;
    A[o + 25] = 1 - (i + 0.5) / all;
    for (let k = 0; k < all; k++) {
      if (taken[k]) continue;
      const q = k * STRIDE, d2 = (A[q] - A[o]) ** 2 + (A[q + 1] - A[o + 1]) ** 2 + (A[q + 2] - A[o + 2]) ** 2;
      if (d2 < n2) score[k] -= 0.25 * (1 - Math.sqrt(d2) / near);
    }
  }
  // A loose, uneven field over the crown at the scale of a few sprays, with no round cells in it.
  const field = (x: number, y: number, z: number) => {
    const k = 2.2 / size;
    x *= k; y *= k * 1.3; z *= k;
    return (Math.sin(x + ph[0] + Math.sin(z * 0.7 + ph[1]) * 1.5) + Math.sin(y * 1.1 + ph[2] + Math.sin(x * 0.8 + ph[3]) * 1.5) + Math.sin(z * 0.9 + ph[4] + Math.sin(y * 0.6 + ph[5]) * 1.5)
      + 0.6 * Math.sin((x + y) * 1.9 + ph[1]) * Math.sin((z - y) * 1.7 + ph[3])) / 2.2;
  };
  for (let k = 0; k < all; k++) { const o = k * STRIDE; A[o + 32] = Math.max(-1, Math.min(1, field(A[o] - cx, A[o + 1] - y0, A[o + 2] - cz))); }
  shoulders(A, all, lobe, H, rng(seed * 7 + 3));
  // Shade follows the foliage that is left.
  grid.fill(0);
  for (let k = 0; k < all; k++) splat(k, A[k * STRIDE + 25] > KEPT_FROM ? 1.3 : 0.2);
  const open = openness(1.4, KEPT_FROM);
  for (let k = 0; k < all; k++) A[k * STRIDE + 14] = open[k];
  // The coarser level draws a prefix; cards come in random order, so any prefix covers the crown.
  crown.far = Math.ceil(all * FAR_SHARE); crown.base = y0; crown.mid = [cx, cy, cz];
  return crown;
}

/** Crowns built from many small sprays that also take clusters, with the atlas row and the grown species whose look they borrow. */
export const GATHERED: Record<string, { family: number; like: string }> = { 'hero-street-tree': { family: 0, like: 'mahogany' } };

/**
 * Gather the small sprays of a crown into larger cards laid out like a grown tree's, so `readCrown`
 * can read them. `layer` is the atlas layer whose look the cards take. Null for any other layout.
 */
export function gatherCrown(g: Geo, family: number, layer: number, seed = 1): Geo | null {
  let first = 0;
  while (first < g.count && g.part[first * 4 + 2] !== 2) first++;
  for (let i = first; i < g.count; i++) if (g.part[i * 4 + 2] !== 2) return null;
  const wood = woodRange(g.part, g.count, g.index), P = g.position, I = g.index;
  if (wood < 0) return null;
  // Each spray: centre, area, normal, visibility.
  const S: number[] = [], lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  let area = 0;
  for (let i = wood; i + 2 < I.length;) {
    const a = Math.min(I[i], I[i + 1], I[i + 2]);
    let b = Math.max(I[i], I[i + 1], I[i + 2]), ar = 0;
    for (; i + 2 < I.length && Math.min(I[i], I[i + 1], I[i + 2]) <= b; i += 3) {
      b = Math.max(b, I[i], I[i + 1], I[i + 2]);
      const p = I[i] * 3, q = I[i + 1] * 3, r = I[i + 2] * 3;
      const ux = P[q] - P[p], uy = P[q + 1] - P[p + 1], uz = P[q + 2] - P[p + 2], vx = P[r] - P[p], vy = P[r + 1] - P[p + 1], vz = P[r + 2] - P[p + 2];
      ar += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
    if (b - a > 15) return null;
    const s = [0, 0, 0, ar, 0, 0, 0, 0], n = b - a + 1;
    for (let v = a; v <= b; v++) {
      for (let j = 0; j < 3; j++) { s[j] += P[v * 3 + j] / n; s[4 + j] += g.normal[v * 4 + j] / 127; }
      s[7] += g.tint[v * 4 + 3] / 255 / n;
    }
    for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], s[j]); hi[j] = Math.max(hi[j], s[j]); }
    S.push(...s); area += ar;
  }
  const count = S.length / 8;
  if (count < 100 || area <= 0) return null;
  // Cards of the size and density grown crowns have.
  const size = Math.min(2.6, Math.max(1.6, (hi[0] - lo[0] + hi[2] - lo[2]) / 2 / 4.6));
  const want = Math.max(60, Math.min(600, Math.round(area * 1.45 / (size * size))));
  const R = rng(seed * 13 + 1);
  // Seeds spread by area, then each spray joins its nearest seed.
  const seeds: number[] = [];
  for (let k = 0, acc = R() * (area / want); k < count && seeds.length < want * 3; k++) {
    acc -= S[k * 8 + 3];
    if (acc <= 0) { seeds.push(S[k * 8], S[k * 8 + 1], S[k * 8 + 2]); acc += area / want; }
  }
  const m = seeds.length / 3, cell = size * 0.5, key = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
  const hash = new Map<number, number[]>();
  for (let i = 0; i < m; i++) {
    const h = key(Math.floor(seeds[i * 3] / cell), Math.floor(seeds[i * 3 + 1] / cell), Math.floor(seeds[i * 3 + 2] / cell));
    const l = hash.get(h); if (l) l.push(i); else hash.set(h, [i]);
  }
  const sum = new Float32Array(m * 8);
  for (let k = 0; k < count; k++) {
    const o = k * 8, cx = Math.floor(S[o] / cell), cy = Math.floor(S[o + 1] / cell), cz = Math.floor(S[o + 2] / cell);
    let best = -1, bd = 1e9;
    for (let r = 1; r <= 2 && best < 0; r++) for (let z = -r; z <= r; z++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const l = hash.get(key(cx + x, cy + y, cz + z));
      if (l) for (const i of l) { const d = (S[o] - seeds[i * 3]) ** 2 + (S[o + 1] - seeds[i * 3 + 1]) ** 2 + (S[o + 2] - seeds[i * 3 + 2]) ** 2; if (d < bd) { bd = d; best = i; } }
    }
    if (best < 0) continue;
    const w = S[o + 3] + 1e-6;
    for (let j = 0; j < 8; j++) sum[best * 8 + j] += j === 3 ? w : S[o + j] * w;
  }
  // Random order, so any prefix covers the crown.
  const order = Array.from({ length: m }, (_, i) => i).filter((i) => sum[i * 8 + 3] > 0);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const n = order.length, total = first + n * 9, mean = area / Math.max(n, 1);
  const out: Geo = { count: total, tris: wood / 3, position: new Float32Array(total * 3), normal: new Int8Array(total * 4), uv: new Float32Array(total * 2), tint: new Uint8Array(total * 4), part: new Uint8Array(total * 4), index: I };
  out.position.set(P.subarray(0, first * 3)); out.part.set(g.part.subarray(0, first * 4));
  const mid = [(lo[0] + hi[0]) / 2, lo[1] + (hi[1] - lo[1]) * 0.4, (lo[2] + hi[2]) / 2];
  order.forEach((i, k) => {
    const w = sum[i * 8 + 3], c = [0, 1, 2].map((j) => sum[i * 8 + j] / w);
    const nl = Math.hypot(sum[i * 8 + 4], sum[i * 8 + 5], sum[i * 8 + 6]) || 1;
    const away = [c[0] - mid[0], (c[1] - mid[1]) * 0.8 + 0.5, c[2] - mid[2]], al = Math.hypot(away[0], away[1], away[2]) || 1;
    const N = [0, 1, 2].map((j) => (sum[i * 8 + 4 + j] / nl) * 0.6 + (away[j] / al) * 0.4), l = Math.hypot(N[0], N[1], N[2]) || 1;
    // These bakes run darker than a grown crown's; match its range.
    const vis = Math.min(1, 0.48 + Math.pow(Math.min(1, Math.max(0, (sum[i * 8 + 7] / w - 0.4) / 0.6)), 0.6) * 0.52);
    const half = (size / 2) * Math.min(1.15, Math.max(0.85, Math.sqrt(w / mean)));
    const hd = Math.atan2(N[0], N[2]) + (R() - 0.5) * 1.6, tl = Math.min(0.7, Math.max(-0.1, Math.asin(Math.max(-1, Math.min(1, N[1] / l))) * 0.6 + (R() - 0.3) * 0.4));
    const side = [Math.cos(hd), 0, -Math.sin(hd)], up = [-Math.sin(hd) * Math.sin(tl), Math.cos(tl), -Math.cos(hd) * Math.sin(tl)];
    const tone = 0.94 + R() * 0.12;
    for (let q = 0; q < 9; q++) {
      const v = first + k * 9 + q, x = (q % 3) - 1, y = Math.floor(q / 3) - 1;
      for (let j = 0; j < 3; j++) { out.position[v * 3 + j] = c[j] + (side[j] * x + up[j] * y) * half; out.normal[v * 4 + j] = Math.round((N[j] / l) * 127); }
      out.uv[v * 2] = 0.1; out.uv[v * 2 + 1] = 1 - (family + 0.5) / 4;
      out.tint.set([Math.round(125 * tone), Math.round(123 * tone), Math.round(119 * tone), Math.round(vis * 255)], v * 4);
      out.part.set([layer, 170, 2, g.part[first * 4 + 3]], v * 4);
    }
  });
  return out;
}

/** Cards ranked above this are the ones a typical look keeps. */
const KEPT_FROM = 0.4;

/**
 * The leading limb carries its lobe well above the others. Cards given up elsewhere can fill the
 * shoulders between the two, so the top grows out of the crown and does not sit on it. For a given-up
 * card this stores a place on a shoulder, a rank above zero and how far down the shoulder it lies;
 * for a kept card of the top lobe, a small shift that widens the lobe toward its foot.
 */
function shoulders(A: Float32Array, all: number, lobe: Group, H: number, R: () => number) {
  const cnt = new Float32Array(lobe.k), C = lobe.c;
  for (let k = 0; k < all; k++) cnt[lobe.own[k]]++;
  let top = -1;
  for (let l = 0; l < lobe.k; l++) if (cnt[l] && (top < 0 || C[l * 3 + 1] > C[top * 3 + 1])) top = l;
  const others: number[] = [];
  let meanY = 0;
  for (let l = 0; l < lobe.k; l++) if (cnt[l] && l !== top) { others.push(l); meanY += C[l * 3 + 1]; }
  if (!others.length) return;
  const T = top * 3, gap = C[T + 1] - meanY / others.length;
  const join = Math.min(1, Math.max(0, (gap / H - 0.2) / 0.15));
  if (join <= 0) return;
  // Some shoulders are fuller than others.
  const weight = others.map(() => 0.4 + R() * 1.2), wsum = weight.reduce((p, q) => p + q, 0);
  for (let k = 0; k < all; k++) {
    const o = k * STRIDE, l = lobe.own[k], L = l * 3;
    const sx = A[o] - C[L], sy = A[o + 1] - C[L + 1], sz = A[o + 2] - C[L + 2];
    if (A[o + 25] >= KEPT_FROM) {
      if (l !== top) continue;
      const foot = Math.min(1, Math.max(0, 0.6 - sy / (lobe.r * 0.8))) * join;
      A[o + 33] = sx * 0.45 * foot; A[o + 34] = -gap * 0.12 * foot; A[o + 35] = sz * 0.45 * foot;
      continue;
    }
    let pick = R() * wsum, j = 0;
    while (j < others.length - 1 && (pick -= weight[j]) > 0) j++;
    const B = others[j] * 3, t = 0.25 + R() * 0.55;
    A[o + 33] = C[T] + (C[B] - C[T]) * t + sx * 0.7;
    A[o + 34] = C[T + 1] + (C[B + 1] - C[T + 1]) * t * t * 1.1 + sy * 0.6;
    A[o + 35] = C[T + 2] + (C[B + 2] - C[T + 2]) * t + sz * 0.7;
    A[o + 36] = 0.001 + R() / join;
    A[o + 37] = t;
  }
}

interface Group { k: number; c: Float32Array; own: Int32Array; r: number }

function regroup(A: Float32Array, all: number, g: Group, k: number, of: (i: number) => number): Group {
  const c = new Float32Array(k * 3), own = new Int32Array(all), n = new Float32Array(k);
  for (let i = 0; i < all; i++) {
    const l = (own[i] = of(g.own[i])); n[l]++;
    for (let j = 0; j < 3; j++) c[l * 3 + j] += A[i * STRIDE + j];
  }
  for (let l = 0; l < k; l++) for (let j = 0; j < 3; j++) c[l * 3 + j] /= Math.max(n[l], 1);
  let r = 0;
  for (let i = 0; i < all; i++) { const l = own[i] * 3, o = i * STRIDE; r += Math.hypot(A[o] - c[l], A[o + 1] - c[l + 1], A[o + 2] - c[l + 2]); }
  return { k, c, own, r: Math.max(r / all, 1e-3) };
}

/** Point at share `t` along a polyline of xyz triples. */
function along(p: number[], t: number): number[] {
  const n = p.length / 3 - 1, f = Math.min(n - 1e-6, t * n), i = Math.floor(f), u = f - i;
  return [0, 1, 2].map((j) => p[i * 3 + j] + (p[i * 3 + 3 + j] - p[i * 3 + j]) * u);
}

/**
 * Centre lines of the limbs and branches in the wood. Each tube is its own run of vertices: the trunk
 * first, then each limb (ten rings of nine) followed by its branches (five rings of six), then twigs.
 */
export function skeleton(g: Geo, wood: number) {
  const P = g.position, runs = tubes(g.index, wood);
  const limbs: number[][] = [], branches: { pts: number[]; limb: number }[] = [];
  for (let r = 3; r < runs.length; r += 3) {
    const len = runs[r + 1] - runs[r] + 1, sides = runs[r + 2];
    if (len === 90 && sides === 9) limbs.push(centreLine(P, runs[r], 10, 9));
    else if (len === 30 && sides === 6 && limbs.length) branches.push({ pts: centreLine(P, runs[r], 5, 6), limb: limbs.length - 1 });
  }
  return { limbs, branches };
}

/** Runs of vertices that make up each tube: first, last and vertices per ring. */
function tubes(I: ArrayLike<number>, wood: number) {
  const runs: number[] = [];
  let start = 0, max = -1, ring = 0;
  for (let i = 0; i + 2 < wood; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2], mn = Math.min(a, b, c), mx = Math.max(a, b, c);
    if (max >= 0 && mn > max) { runs.push(start, max, ring); start = mn; ring = 0; }
    if (!ring) ring = mx - mn;
    max = Math.max(max, mx);
  }
  if (max >= 0) runs.push(start, max, ring);
  return runs;
}

function centreLine(P: ArrayLike<number>, a: number, rings: number, sides: number) {
  const out: number[] = [];
  for (let r = 0; r < rings; r++) for (let j = 0; j < 3; j++) {
    let m = 0;
    for (let s = 0; s < sides - 1; s++) m += P[(a + r * sides + s) * 3 + j];
    out.push(m / (sides - 1));
  }
  return out;
}

/**
 * The wood under the clusters: trunk and limbs a little slimmer, and no twigs left bare where their
 * foliage was given up. `cut` is the share of cards given up.
 */
export function trimWood(c: Crown, P: Float32Array, I: Uint16Array | Uint32Array, wood: number, slim: number, cut: number) {
  const runs = tubes(I, wood), pos = P.slice(0, runs.length ? (runs[runs.length - 2] + 1) * 3 : 0), drop = new Set<number>();
  const D = c.data, near2 = (c.size * 0.4) ** 2;
  for (let r = 0; r < runs.length; r += 3) {
    const a = runs[r], len = runs[r + 1] - a + 1, sides = runs[r + 2], rings = len / sides;
    // The bare spikes under gathered sprays.
    if (c.gathered && len === 4) { drop.add(a); continue; }
    if (sides < 4 || !Number.isInteger(rings) || rings < 2) continue;
    const line = centreLine(P, a, rings, sides);
    if (len === 12 && sides === 4) {
      let held = 0;
      for (let k = 0; k < c.n && held < 3; k++) {
        const o = k * STRIDE;
        if (D[o + 25] >= cut && (D[o] - line[6]) ** 2 + (D[o + 1] - line[7]) ** 2 + (D[o + 2] - line[8]) ** 2 < near2) held++;
      }
      if (held < 3) drop.add(a);
      continue;
    }
    // Trunks slim most; branches keep their girth.
    const k = r === 0 ? slim : rings >= 7 ? 1 - (1 - slim) * 0.8 : 1;
    if (k === 1) continue;
    for (let i = 0; i < rings; i++) for (let s = 0; s < sides; s++) for (let j = 0; j < 3; j++) {
      const v = (a + i * sides + s) * 3 + j, m = line[i * 3 + j];
      pos[v] = m + (P[v] - m) * k;
    }
  }
  const index = I.slice(0, wood);
  let n = 0, r = 0;
  for (let i = 0; i + 2 < wood; i += 3) {
    while (r + 3 < runs.length && I[i] >= runs[r + 3]) r += 3;
    if (drop.has(runs[r])) continue;
    index[n++] = I[i]; index[n++] = I[i + 1]; index[n++] = I[i + 2];
  }
  return { position: pos, index: index.slice(0, n) };
}

/** Split the cards into `k` groups by k-means from well-spread seeds. `squash` > 1 makes groups flatter. */
function group(A: Float32Array, all: number, k: number, R: () => number, squash: number, seeds?: ArrayLike<number>, stay = 0): Group {
  const c = new Float32Array(k * 3), own = new Int32Array(all), acc = new Float32Array(k * 4);
  const d2 = (n: number, i: number) => (A[n * STRIDE] - c[i * 3]) ** 2 + ((A[n * STRIDE + 1] - c[i * 3 + 1]) * squash) ** 2 + (A[n * STRIDE + 2] - c[i * 3 + 2]) ** 2;
  if (seeds) c.set(seeds);
  else for (let i = 0; i < k; i++) {
    let best = Math.floor(R() * all), bd = -1;
    if (i) for (let t = 0; t < 24; t++) {
      const n = Math.floor(R() * all); let d = 1e9;
      for (let j = 0; j < i; j++) d = Math.min(d, d2(n, j));
      if (d > bd) { bd = d; best = n; }
    }
    for (let j = 0; j < 3; j++) c[i * 3 + j] = A[best * STRIDE + j];
  }
  for (let it = 0; it < 6; it++) {
    acc.fill(0);
    for (let n = 0; n < all; n++) {
      let b = 0, bd = 1e9;
      for (let i = 0; i < k; i++) { const d = d2(n, i); if (d < bd) { bd = d; b = i; } }
      own[n] = b; acc[b * 4 + 3]++;
      for (let j = 0; j < 3; j++) acc[b * 4 + j] += A[n * STRIDE + j];
    }
    for (let i = 0; i < k; i++) if (acc[i * 4 + 3]) for (let j = 0; j < 3; j++) c[i * 3 + j] = (acc[i * 4 + j] / acc[i * 4 + 3]) * (1 - stay) + (seeds ? seeds[i * 3 + j] * stay : 0);
  }
  let r = 0;
  for (let n = 0; n < all; n++) r += Math.sqrt(d2(n, own[n]));
  return { k, c, own, r: Math.max(r / all, 1e-3) };
}

// Directions and weights: most light comes from above.
const SKY: [number, number, number, number][] = [[0, 1, 0, 2]];
for (let i = 0; i < 10; i++) {
  const t = i * 2.4, e = i < 5 ? 0.15 : 0.75;
  SKY.push([Math.cos(t) * Math.cos(e), Math.sin(e), Math.sin(t) * Math.cos(e), i < 5 ? 0.8 : 1.3]);
}
SKY.push([0.6, -0.6, 0.5, 0.4], [-0.6, -0.6, -0.5, 0.4]);

/** Optical depth of foliage from a point along a unit direction, starting `skip` metres out. */
export function depthAlong(c: Crown, x: number, y: number, z: number, dx: number, dy: number, dz: number, skip: number, max = 30) {
  const { grid, lo, dim, cell } = c, step = cell;
  let sum = 0;
  for (let t = skip; t < max; t += step) {
    const i = Math.floor((x + dx * t - lo[0]) / cell), j = Math.floor((y + dy * t - lo[1]) / cell), l = Math.floor((z + dz * t - lo[2]) / cell);
    if (i < 0 || j < 0 || l < 0 || i >= dim[0] || j >= dim[1] || l >= dim[2]) break;
    sum += grid[i + dim[0] * (j + dim[1] * l)];
  }
  return sum * step;
}

// ---------- cluster template ----------

export const FAR_SHARE = 0.8;
export interface Template { count: number; position: Float32Array; normal: Float32Array; info: Float32Array; pivot: Float32Array; index: Uint16Array }
export interface Habit { sprays: number; spray: number; reach: number; depth: number; turn: number; dome: boolean; seed: number }

/** A fan of clusters along a shoot: along, across, up, size. Largest at the root, tapering to the tip. */
const FAN = [[-0.5, 0.1, -0.4, 1.25], [0.2, 0.9, 0.6, 0.95], [0.4, -0.8, -0.6, 0.9], [1.2, 0.2, 0.3, 0.75]];
const FAN3 = [[-0.5, 0.2, -0.4, 1.2], [0.3, -0.8, 0.6, 0.95], [1.0, 0.6, -0.2, 0.8]];

/**
 * The clusters that replace one card, in units of its size, laid out as a fan along its shoot.
 * Pivot x runs along the shoot, y across it and z up from it. The vertex shader unfolds each cluster
 * around its pivot. position: corner x, y in -0.5..0.5 and dome height. info: turn, tilt, size, random.
 */
export function template(h: Habit): Template {
  const R = rng(h.seed);
  const pos: number[] = [], nrm: number[] = [], info: number[] = [], piv: number[] = [], idx: number[] = [];
  const corners = h.dome ? [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0], [0, 0, 1]] : [[-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0]];
  const fan = h.sprays <= 3 ? FAN3 : FAN;
  for (let s = 0; s < h.sprays; s++) {
    const [x, y, z, k] = fan[s % fan.length];
    // Neighbouring clusters cross one another, so some face the viewer from every side.
    const turn = (((s * 0.618 + 0.5) % 1) - 0.5) * 2 * h.turn, tilt = (R() - 0.4) * 0.5;
    const size = h.spray * k * (0.92 + R() * 0.16), rnd = (s + R()) / h.sprays;
    const base = pos.length / 3;
    for (const c of corners) {
      pos.push(c[0], c[1], c[2]); nrm.push(0, 0, 1); piv.push(x * h.reach, y * h.reach, z * h.depth); info.push(turn, tilt, size, rnd);
    }
    if (h.dome) for (let i = 0; i < 4; i++) idx.push(base + i, base + ((i + 1) % 4), base + 4);
    else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { count: pos.length / 3, position: new Float32Array(pos), normal: new Float32Array(nrm), info: new Float32Array(info), pivot: new Float32Array(piv), index: new Uint16Array(idx) };
}

export const NEAR: Habit = { sprays: 4, spray: 0.7, reach: 0.3, depth: 0.26, turn: 0.8, dome: true, seed: 3 };
/** The same clusters further off: fewer, larger and flat. */
export const FAR: Habit = { sprays: 3, spray: 0.8, reach: 0.26, depth: 0.22, turn: 0.7, dome: false, seed: 5 };
