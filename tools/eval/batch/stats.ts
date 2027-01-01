import { r1, r3 } from './model';

export interface Dist { n: number; mean: number; sd: number; min: number; p10: number; p25: number; p50: number; p75: number; p90: number; p95: number; max: number }

export const sum = (a: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
export const mean = (a: ArrayLike<number>) => (a.length ? sum(a) / a.length : 0);

export function quantile(sorted: ArrayLike<number>, q: number) {
  if (!sorted.length) return NaN;
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}
export const sorted = (a: ArrayLike<number>) => Float64Array.from(a as ArrayLike<number>).sort();
export const median = (a: ArrayLike<number>) => quantile(sorted(a), 0.5);

export function dist(a: number[]): Dist | null {
  if (!a.length) return null;
  const s = sorted(a), m = mean(s);
  let v = 0;
  for (const x of s) v += (x - m) ** 2;
  const q = (p: number) => r3(quantile(s, p));
  return { n: s.length, mean: r3(m), sd: r3(s.length > 1 ? Math.sqrt(v / (s.length - 1)) : 0), min: r3(s[0]), p10: q(0.1), p25: q(0.25), p50: q(0.5), p75: q(0.75), p90: q(0.9), p95: q(0.95), max: r3(s[s.length - 1]) };
}

/** Pearson correlation; on ranks this is Spearman's rho. */
export function correlation(a: number[], b: number[]): number | null {
  if (a.length < 2) return null;
  const ma = mean(a), mb = mean(b);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; }
  return aa && bb ? ab / Math.sqrt(aa * bb) : null;
}

export function histogram(a: number[], bins = 24) {
  if (!a.length) return [];
  const s = sorted(a);
  let lo = s[0], hi = s[s.length - 1];
  // Keep a handful of outliers from flattening the chart.
  if (s.length > 50) { lo = quantile(s, 0.005); hi = quantile(s, 0.995); }
  if (hi - lo < 1e-9) { lo -= 0.5; hi += 0.5; }
  const w = (hi - lo) / bins, out = Array.from({ length: bins }, (_, i) => ({ from: r3(lo + i * w), to: r3(lo + (i + 1) * w), count: 0 }));
  for (const x of s) out[Math.max(0, Math.min(bins - 1, Math.floor((x - lo) / w)))].count++;
  return out;
}

export interface Hotspot { rank: number; x: number; z: number; s: number; section: string; count: number; share: number; races: number; perRace: number }

/** Greedy mode seeking: densest neighbourhood first, each point counted once. Points: [x, z, s, raceIdx]. */
export function cluster(pts: number[][], radius: number, top: number, races: number, section: (s: number) => string): Hotspot[] {
  if (!pts.length) return [];
  const key = (i: number, j: number) => (i + 50000) * 100000 + (j + 50000);
  const cell = Math.max(1, radius / 2);
  const grid = new Map<number, number[]>();
  const ci = (v: number) => Math.floor(v / cell);
  pts.forEach((p, i) => { const k = key(ci(p[0]), ci(p[1])); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); });
  const cells = [...grid.entries()].map(([k, l]) => {
    const x = mean(l.map((i) => pts[i][0])), z = mean(l.map((i) => pts[i][1]));
    const nb: number[] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const m = key(ci(x) + a, ci(z) + b); const g = grid.get(m); if (g) nb.push(...g); }
    return { k, x, z, nb };
  });
  const used = new Uint8Array(pts.length);
  const around = (x: number, z: number) => {
    const out: number[] = [];
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const i of grid.get(key(ci(x) + a, ci(z) + b)) ?? []) {
      if (!used[i] && Math.hypot(pts[i][0] - x, pts[i][1] - z) <= radius) out.push(i);
    }
    return out;
  };
  // Shortlist by coarse density, best first, with a deterministic tie-break.
  const cand = cells.sort((a, b) => b.nb.length - a.nb.length || a.k - b.k).slice(0, 600).map((c) => ({ ...c, score: around(c.x, c.z).length }));
  const out: Hotspot[] = [];
  while (out.length < top && cand.length) {
    cand.sort((a, b) => b.score - a.score || a.k - b.k);
    const c = cand[0];
    const real = around(c.x, c.z).length;
    if (!real) { cand.shift(); continue; }
    if (real !== c.score) { c.score = real; continue; }
    let x = c.x, z = c.z, m = around(x, z);
    for (let it = 0; it < 4; it++) {
      const nx = mean(m.map((i) => pts[i][0])), nz = mean(m.map((i) => pts[i][1])), nm = around(nx, nz);
      if (nm.length < m.length) break;
      x = nx; z = nz; m = nm;
    }
    for (const i of m) used[i] = 1;
    const s = median(m.map((i) => pts[i][2]));
    out.push({ rank: out.length + 1, x: r1(x), z: r1(z), s: r1(s), section: section(s), count: m.length, share: r3(m.length / pts.length), races: new Set(m.map((i) => pts[i][3])).size, perRace: r3(m.length / races) });
    c.score = 0;
  }
  return out.sort((a, b) => b.count - a.count).map((h, i) => ({ ...h, rank: i + 1 }));
}
