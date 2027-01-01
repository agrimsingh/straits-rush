// Opaque leaf area of a model: card area times the share of texels with alpha >= 0.5, divided by the
// outer surface (top plus sides) of the LOD0 bounding box.
// npm run headless -- src/world/vegetation/species/hero-c/tools/coverage.ts <assets/vegetation> [report.json]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import type { AtlasManifest, PlantGeometry, PlantLod } from '../../../core/model';
import { readModel } from '../../../runtime/heroPack';
import { species } from '../index';

/** Opacity masks at half resolution, bottom-up like the UVs. */
export interface Mask { n: number; a: Float32Array }
const masks = new Map<string, Mask>();

export function loadMask(root: string, atlas: string): Mask {
  const hit = masks.get(atlas);
  if (hit) return hit;
  const dir = mkdtempSync(`${tmpdir()}/mask-`), out = `${dir}/a.pam`;
  execFileSync('dwebp', ['-quiet', '-pam', `${root}/atlas/${atlas}.albedo.webp`, '-o', out]);
  const b = readFileSync(out), end = b.indexOf('ENDHDR\n') + 7;
  rmSync(dir, { recursive: true });
  const w = Number(/WIDTH (\d+)/.exec(b.subarray(0, end).toString())![1]), n = w / 2, a = new Float32Array(n * n);
  for (let y = 0; y < w; y++) {
    const row = ((w - 1 - y) >> 1) * n;
    for (let x = 0; x < w; x++) if (b[end + (y * w + x) * 4 + 3] >= 128) a[row + (x >> 1)] += 0.25;
  }
  const m = { n, a };
  masks.set(atlas, m);
  return m;
}

const BARY: [number, number][] = [];
for (let i = 0; i < 64; i++) {
  let u = (i + 0.5) / 64, v = ((i * 0.618034) % 1);
  if (u + v > 1) { u = 1 - u; v = 1 - v; }
  BARY.push([u, v]);
}

export function triArea(p: ArrayLike<number>, a: number, b: number, c: number) {
  const x1 = p[b * 3] - p[a * 3], y1 = p[b * 3 + 1] - p[a * 3 + 1], z1 = p[b * 3 + 2] - p[a * 3 + 2];
  const x2 = p[c * 3] - p[a * 3], y2 = p[c * 3 + 1] - p[a * 3 + 1], z2 = p[c * 3 + 2] - p[a * 3 + 2];
  return 0.5 * Math.hypot(y1 * z2 - z1 * y2, z1 * x2 - x1 * z2, x1 * y2 - y1 * x2);
}

/** Share of a triangle's texels that pass the alpha test. */
export function triCover(M: Mask, uv: ArrayLike<number>, a: number, b: number, c: number) {
  const u0 = uv[a * 2], v0 = uv[a * 2 + 1], du1 = uv[b * 2] - u0, dv1 = uv[b * 2 + 1] - v0, du2 = uv[c * 2] - u0, dv2 = uv[c * 2 + 1] - v0;
  let s = 0;
  for (const [i, j] of BARY) {
    const x = Math.min(M.n - 1, Math.max(0, ((u0 + du1 * i + du2 * j) * M.n) | 0)), y = Math.min(M.n - 1, Math.max(0, ((v0 + dv1 * i + dv2 * j) * M.n) | 0));
    s += M.a[y * M.n + x];
  }
  return s / BARY.length;
}

export function opaqueArea(M: Mask, g: Pick<PlantGeometry, 'position' | 'uv' | 'index'>) {
  let s = 0;
  for (let i = 0; i < g.index.length; i += 3) {
    const a = g.index[i], b = g.index[i + 1], c = g.index[i + 2];
    s += triArea(g.position, a, b, c) * triCover(M, g.uv, a, b, c);
  }
  return s;
}

export const outerSurface = (min: ArrayLike<number>, max: ArrayLike<number>) => {
  const x = max[0] - min[0], y = max[1] - (min[1] < -1 ? min[1] : Math.max(0, min[1])), z = max[2] - min[2];
  return x * z + 2 * y * (x + z);
};

export const leafRatio = (root: string, lods: PlantLod[], min: ArrayLike<number>, max: ArrayLike<number>) => {
  const S = outerSurface(min, max);
  return lods.map((l) => +(l.parts.reduce((s, p) => s + opaqueArea(loadMask(root, p.atlas), p.geometry), 0) / S).toFixed(2));
};

export default async function main([root = 'public/__cursor/assets/vegetation', out]: string[]) {
  const ids = new Set<string>(species.map((s) => s.id)), report: Record<string, number[]> = {};
  for (const f of readdirSync(`${root}/models`).sort()) {
    const name = f.replace(/\.bin$/, '');
    if (!ids.has(name.replace(/-\d+$/, ''))) continue;
    const b = readFileSync(`${root}/models/${f}`), m = await readModel(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    report[name] = leafRatio(root, m.lods, m.min, m.max);
    console.log(name.padEnd(22), report[name].map((v) => v.toFixed(1).padStart(5)).join(' '));
  }
  if (out) writeFileSync(out, JSON.stringify(report));
}

// --- thinning ----------------------------------------------------------------
interface Piece { part: number; tris: number[]; area: number; fixed: boolean; keep: boolean; f0: number; f1: number; seen: number }

const manifests = new Map<string, AtlasManifest>();
function manifest(root: string, atlas: string) {
  let m = manifests.get(atlas);
  if (!m) manifests.set(atlas, (m = JSON.parse(readFileSync(`${root}/atlas/${atlas}.json`, 'utf8')) as AtlasManifest));
  return m;
}

/** Connected pieces of one level, each named after the atlas cell it samples. */
function pieces(root: string, lod: PlantLod, cullable: (cell: string) => boolean): Piece[] {
  const out: Piece[] = [];
  lod.parts.forEach(({ atlas, geometry: g }, part) => {
    const M = loadMask(root, atlas), cells = Object.entries(manifest(root, atlas).cells);
    const up = Int32Array.from({ length: g.vertexCount }, (_, i) => i);
    const find = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    for (let i = 0; i < g.index.length; i += 3) { const a = find(g.index[i]); up[find(g.index[i + 1])] = a; up[find(g.index[i + 2])] = a; }
    const at = new Map<number, Piece>();
    for (let i = 0; i < g.index.length; i += 3) {
      const a = g.index[i], b = g.index[i + 1], c = g.index[i + 2], k = find(a);
      let p = at.get(k);
      if (!p) {
        const u = (g.uv[a * 2] + g.uv[b * 2] + g.uv[c * 2]) / 3, v = (g.uv[a * 2 + 1] + g.uv[b * 2 + 1] + g.uv[c * 2 + 1]) / 3;
        const hit = cells.find(([, q]) => u >= q.rect[0] && u <= q.rect[2] && v >= q.rect[1] && v <= q.rect[3]);
        const fixed = !hit || !cullable(hit[0]);
        at.set(k, (p = { part, tris: [], area: 0, fixed, keep: fixed, f0: 0, f1: 0, seen: 0 }));
        out.push(p);
      }
      p.tris.push(i);
      p.area += triArea(g.position, a, b, c) * triCover(M, g.uv, a, b, c);
    }
  });
  return out;
}

function compact(g: PlantGeometry, tris: number[]): PlantGeometry {
  tris.sort((a, b) => a - b);
  const map = new Int32Array(g.vertexCount).fill(-1), order: number[] = [];
  for (const t of tris) for (let k = 0; k < 3; k++) map[g.index[t + k]] = 0;
  for (let i = 0; i < g.vertexCount; i++) if (!map[i]) { map[i] = order.length; order.push(i); }
  const pick = <T extends Float32Array | Uint8Array>(src: T, n: number): T => {
    const dst = src.slice(0, order.length * n) as T;
    order.forEach((o, i) => dst.set(src.subarray(o * n, o * n + n), i * n));
    return dst;
  };
  const index = g.index.slice(0, tris.length * 3);
  tris.forEach((t, i) => { for (let k = 0; k < 3; k++) index[i * 3 + k] = map[g.index[t + k]]; });
  return { vertexCount: order.length, position: pick(g.position, 3), normal: pick(g.normal, 3), uv: pick(g.uv, 2), tint: pick(g.tint, 4), wind: pick(g.wind, 4), index };
}

/** View directions (toward the eye) around and above the plant. */
const VIEWS: [number, number, number, number][] = [];
for (const [el, n, w] of [[0.08, 12, 1], [0.45, 8, 1], [0.95, 6, 0.9], [1.5, 1, 1.5]])
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + el; VIEWS.push([Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el), w]); }

/**
 * Drop the cards that contribute least to what is seen. Every card is rasterised from many directions;
 * cards are then kept greedily by how much uncovered or recessed surface they restore per square metre,
 * until `limit` square metres of opaque area are used. Cards hidden from nearly everywhere always go.
 */
export function thin(root: string, lod: PlantLod, limit: number, cullable: (cell: string) => boolean, o: { linear?: boolean; res?: number; hidden?: number } = {}): { lod: PlantLod; dropped: number; of: number } {
  const P = pieces(root, lod, cullable), free = P.filter((p) => !p.fixed);
  if (!free.length) return { lod, dropped: 0, of: 0 };
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const { geometry: g } of lod.parts) for (let i = 0; i < g.position.length; i++) { const a = i % 3; lo[a] = Math.min(lo[a], g.position[i]); hi[a] = Math.max(hi[a], g.position[i]); }
  const ctr = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2), R = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
  const N = o.res ?? 192, px = (2 * R) / N, total = N * N * VIEWS.length;
  const front = new Float32Array(total).fill(1e9), cur = new Float32Array(total).fill(1e9);
  let cap = 1 << 20, nf = 0, fpix = new Int32Array(cap), fdep = new Float32Array(cap);
  const frames = VIEWS.map(([x, y, z, w]) => {
    const l = Math.hypot(x, z) || 1, rx = z / l, rz = -x / l;
    // up = view × right
    const ux = y * rz, uy = z * rx - x * rz, uz = -y * rx;
    return { x, y, z, rx, rz, ux, uy, uz, w: o.linear ? w * (0.35 + 0.65 * Math.min(1, Math.hypot(y, z) * 1.3)) : w };
  });
  const masks = lod.parts.map((p) => loadMask(root, p.atlas));
  const S = new Float32Array(15);
  for (const p of P) {
    const g = lod.parts[p.part].geometry, M = masks[p.part], pos = g.position, uv = g.uv;
    p.f0 = nf;
    frames.forEach((F, vi) => {
      for (const t of p.tris) {
        for (let k = 0; k < 3; k++) {
          const i = g.index[t + k], x = pos[i * 3] - ctr[0], y = pos[i * 3 + 1] - ctr[1], z = pos[i * 3 + 2] - ctr[2];
          S[k * 5] = (x * F.rx + z * F.rz) / px + N / 2;
          S[k * 5 + 1] = (x * F.ux + y * F.uy + z * F.uz) / px + N / 2;
          S[k * 5 + 2] = -(x * F.x + y * F.y + z * F.z);
          S[k * 5 + 3] = uv[i * 2] * M.n; S[k * 5 + 4] = uv[i * 2 + 1] * M.n;
        }
        const ax = S[0], ay = S[1], e1x = S[5] - ax, e1y = S[6] - ay, e2x = S[10] - ax, e2y = S[11] - ay, det = e1x * e2y - e2x * e1y;
        if (Math.abs(det) < 1e-6) continue;
        const x0 = Math.max(0, Math.floor(Math.min(ax, S[5], S[10]))), x1 = Math.min(N - 1, Math.ceil(Math.max(ax, S[5], S[10])));
        const y0 = Math.max(0, Math.floor(Math.min(ay, S[6], S[11]))), y1 = Math.min(N - 1, Math.ceil(Math.max(ay, S[6], S[11])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const qx = x + 0.5 - ax, qy = y + 0.5 - ay, b = (qx * e2y - e2x * qy) / det, c = (e1x * qy - qx * e1y) / det;
          if (b < 0 || c < 0 || b + c >= 1) continue;
          const u = (S[3] + (S[8] - S[3]) * b + (S[13] - S[3]) * c) | 0, v = (S[4] + (S[9] - S[4]) * b + (S[14] - S[4]) * c) | 0;
          if (M.a[v * M.n + u] < 0.5) continue;
          const d = S[2] + (S[7] - S[2]) * b + (S[12] - S[2]) * c, q = vi * N * N + y * N + x;
          if (d < front[q]) front[q] = d;
          if (p.fixed) { if (d < cur[q]) cur[q] = d; continue; }
          if (nf === cap) { cap *= 2; const A = new Int32Array(cap), B = new Float32Array(cap); A.set(fpix); B.set(fdep); fpix = A; fdep = B; }
          fpix[nf] = q; fdep[nf++] = d;
        }
      }
    });
    p.f1 = nf;
  }
  const view = N * N;
  for (const p of free) { for (let f = p.f0; f < p.f1; f++) if (fdep[f] <= front[fpix[f]] + 1e-4) p.seen++; p.seen /= Math.max(1, p.f1 - p.f0); }
  // Hidden from nearly every direction: at most the least visible fifth.
  const bySeen = [...free].sort((a, b) => a.seen - b.seen);
  const hidden = new Set(bySeen.slice(0, Math.floor(free.length * (o.hidden ?? 0.2))).filter((p) => p.seen < 0.04));
  const mean = free.reduce((s, p) => s + p.area, 0) / free.length;
  const score = (p: Piece) => {
    let s = 0;
    for (let f = p.f0; f < p.f1; f++) {
      const q = fpix[f], d = fdep[f], c = cur[q];
      if (d >= c) continue;
      // Surface close to the original shell counts most.
      const shell = Math.exp(-(d - front[q]) / 0.12);
      const gain = c > 1e8 ? 1.5 : Math.min(1, (c - d) / 0.15) * 0.8 + 0.1;
      s += gain * (0.25 + shell) * frames[(q / view) | 0].w;
    }
    return s / Math.pow(p.area + mean * 0.3, 0.75);
  };
  let used = P.reduce((s, p) => s + (p.fixed ? p.area : 0), 0);
  // Lazy greedy on a binary heap of [score, piece].
  const H: [number, Piece][] = free.filter((p) => !hidden.has(p)).map((p) => [score(p), p]);
  const down = (i: number) => { for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < H.length && H[l][0] > H[m][0]) m = l; if (r < H.length && H[r][0] > H[m][0]) m = r; if (m === i) return; [H[i], H[m]] = [H[m], H[i]]; i = m; } };
  for (let i = H.length >> 1; i >= 0; i--) down(i);
  const rest = H.reduce((s, h) => s + h[1].area, 0);
  if (used + rest <= limit) for (const [, p] of H) p.keep = true;
  else while (H.length) {
    const top = H[0];
    top[0] = score(top[1]);
    if ((H[1] && H[1][0] > top[0]) || (H[2] && H[2][0] > top[0])) { down(0); continue; }
    H[0] = H[H.length - 1]; H.pop(); down(0);
    const p = top[1];
    if (used + p.area > limit) { if (limit - used < mean * 0.5) break; continue; }
    p.keep = true; used += p.area;
    for (let f = p.f0; f < p.f1; f++) if (fdep[f] < cur[fpix[f]]) cur[fpix[f]] = fdep[f];
  }
  const dropped = free.filter((p) => !p.keep).length;
  if (!dropped) return { lod, dropped, of: free.length };
  const parts = lod.parts.map((part, i) => ({ atlas: part.atlas, geometry: compact(part.geometry, P.filter((p) => p.part === i && p.keep).flatMap((p) => p.tris)) }));
  return { lod: { parts: parts.filter((p) => p.geometry.index.length) }, dropped, of: free.length };
}

/** Opaque-area targets per level, a little under the runtime's 4× and 2.5×. */
export const TARGET = [3.8, 2.35, 2.35];

/** Thin every level of a finished model to its target. */
export function fitArea(root: string, lods: PlantLod[], cullable: (cell: string) => boolean, linear: boolean) {
  const box = (l: PlantLod) => {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const { geometry: g } of l.parts) for (let i = 0; i < g.position.length; i++) { const a = i % 3; lo[a] = Math.min(lo[a], g.position[i]); hi[a] = Math.max(hi[a], g.position[i]); }
    return outerSurface(lo, hi);
  };
  let S = box(lods[0]);
  // Coarse levels have few cards, so only the nearest level sheds hidden ones when already under target.
  const opt = (i: number) => ({ linear, hidden: i ? 0 : 0.2 });
  const dropped: string[] = [];
  const out = lods.map((l, i) => {
    let r = thin(root, l, TARGET[i] * S, cullable, opt(i));
    if (!i) {
      // Dropping rim cards shrinks the box the target is measured against.
      const s1 = box(r.lod);
      if (s1 < S * 0.97) r = thin(root, l, TARGET[i] * s1, cullable, opt(i));
      S = box(r.lod);
    }
    dropped.push(`${r.dropped}/${r.of}`);
    return r.lod;
  });
  return { lods: out as [PlantLod, PlantLod, PlantLod], dropped };
}
