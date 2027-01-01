import type { MaterialDef } from './catalog';

export interface GeneratedMaps { size: number; albedo: Uint8Array; normal: Uint8Array; data: Uint8Array }

const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tileable fbm field normalised to mean 0, std 1. */
function field(n: number, fx: number, fy: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(n * n);
  let amp = 1;
  for (let o = 0; o < octaves && fx <= n && fy <= n; o++, amp *= 0.55, fx *= 2, fy *= 2) {
    const lat = new Float32Array(fx * fy);
    for (let j = 0; j < fy; j++) for (let i = 0; i < fx; i++) lat[j * fx + i] = hash(i, j, seed + o * 31);
    for (let y = 0, k = 0; y < n; y++) {
      const gy = (y / n) * fy, j0 = Math.floor(gy), j1 = (j0 + 1) % fy;
      let ty = gy - j0; ty = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++, k++) {
        const gx = (x / n) * fx, i0 = Math.floor(gx), i1 = (i0 + 1) % fx;
        let tx = gx - i0; tx = tx * tx * (3 - 2 * tx);
        const a = lat[j0 * fx + i0]!, b = lat[j0 * fx + i1]!, c = lat[j1 * fx + i0]!, d = lat[j1 * fx + i1]!;
        out[k]! += amp * (a + (b - a) * tx + (c - a + (a - b - c + d) * tx) * ty);
      }
    }
  }
  let m = 0, v = 0;
  for (const f of out) m += f;
  m /= out.length;
  for (const f of out) v += (f - m) ** 2;
  const inv = 1 / (Math.sqrt(v / out.length) || 1);
  for (let k = 0; k < out.length; k++) out[k] = (out[k]! - m) * inv;
  return out;
}

const cache = new Map<string, Float32Array>();
const shared = (key: string, make: () => Float32Array) => cache.get(key) ?? (cache.set(key, make()), cache.get(key)!);

export function generateMaps(d: MaterialDef, avg: [number, number, number], rough: number, n = 256): GeneratedMaps {
  const seed = [...(d.set ?? d.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);
  const shift = seed % n;
  const low = shared('low', () => field(n, 4, 4, 5, 1));
  const fine = shared('fine', () => field(n, 64, 64, 3, 2));
  const mid = shared('mid', () => field(n, 16, 16, 4, 3));
  const streak = d.pattern === 'brushed' || d.pattern === 'wood' || d.pattern === 'planks' || d.pattern === 'boards'
    ? shared('streak', () => field(n, 2, 64, 3, 4)) : low;
  const [cx, cy, con, bump] = d.cells;
  const count = n * n;
  const col = new Float32Array(count * 3), hgt = new Float32Array(count), rgh = new Float32Array(count), ao = new Float32Array(count);
  const sum = [0, 0, 0];
  const edge = (f: number, cells: number, px: number) => Math.min(1, Math.min(f, 1 - f) * (n / cells) / px);
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k++) {
    const s = ((y + shift) % n) * n + ((x + shift * 3) % n);
    const L = low[s]!, F = fine[s]!, M = mid[s]!, W = hash(x, y, seed) - 0.5;
    const u = (x + 0.5) / n, v = (y + 0.5) / n;
    let tone = 1, hue = 0, h = 0.5, r = 0, occ = 1;
    const unit = (rows: number, cols: number, off: number, gap: number, vary: number) => {
      const gy = v * rows, j = Math.floor(gy), fy = gy - j;
      const gx = u * cols + (j % 2) * off, i = ((Math.floor(gx) % cols) + cols) % cols, fx = gx - Math.floor(gx);
      const e = Math.min(edge(fx, cols, gap), edge(fy, rows, gap));
      const a = hash(i, j, seed) - 0.5, b = hash(i, j, seed + 9) - 0.5;
      tone = (1 + a * vary + F * 0.06 + M * 0.05);
      hue = b;
      h = 0.15 + e * (0.6 + a * 0.15) + F * 0.03;
      occ = 0.55 + 0.45 * e;
      r = (1 - e) * 0.25 + b * 0.06;
      tone *= 0.6 + 0.4 * e;
      return [fx, fy, a] as const;
    };
    switch (d.pattern) {
      case 'grain': tone = 1 + con * (F * 0.5 + W * 1.2 + M * 0.3 + L * 0.2); h = 0.5 + F * 0.15 + W * 0.3 + M * 0.08; occ = 1 - Math.max(0, -F) * 0.08; r = F * 0.04; break;
      case 'mottle': tone = 1 + con * (L * 0.45 + M * 0.3 + F * 0.2 + W * 0.3); h = 0.5 + M * 0.1 + F * 0.08; r = M * 0.04; hue = L * 0.1; break;
      case 'smooth': tone = 1 + con * (L * 0.6 + F * 0.4); h = 0.5 + M * 0.1; r = L * 0.04; break;
      case 'brushed': tone = 1 + con * streak[k]!; h = 0.5 + streak[k]! * 0.15; r = streak[k]! * 0.05; break;
      case 'wood': tone = 1 + con * (streak[k]! * 0.5 + L * 0.35); h = 0.5 + streak[k]! * 0.12; r = streak[k]! * 0.04; hue = L * 0.2; break;
      case 'grid': unit(cy, cx, 0, 1.2, con * 2); break;
      case 'bond': unit(cy, cx, 0.5, 1.2, con * 2.5); break;
      case 'boards': {
        const gx = u * cx, i = Math.floor(gx), a = hash(i, 0, seed) - 0.5, e = edge(gx - i, cx, 1.2);
        tone = (1 + a * con + streak[((x + i * 37) % n) * n + y]! * con * 0.4) * (0.5 + 0.5 * e);
        h = 0.3 + 0.4 * e; hue = a * 0.3; occ = 0.7 + 0.3 * e; break;
      }
      case 'planks': {
        const [, , a] = unit(cy, cx, cx === 1 ? 0 : 0.37, 1.4, con);
        tone *= 1 + streak[(k + Math.floor((a + 0.5) * 97) * n) % count]! * con * 0.4;
        if (d.id === 'concrete-board') { occ = 0.8 + occ * 0.2; hue = 0; }
        break;
      }
      case 'roof': {
        const [fx, fy] = unit(cy, cx, 0, 2, con * 1.5);
        const arch = 0.5 + 0.5 * Math.cos(fx * Math.PI * 4);
        h = 0.2 + arch * 0.5 + (1 - fy) * 0.25;
        const moss = Math.max(0, L - 0.6) * 0.5;
        tone *= 1 - moss; hue -= moss * 1.5;
        break;
      }
      case 'corrugated': h = 0.5 + 0.4 * Math.sin(u * cx * Math.PI * 2); tone = 0.85 + h * 0.3 + L * 0.05; occ = 0.75 + 0.25 * h; r = M * 0.05; break;
      case 'grass': tone = 1 + con * (F * 0.5 + W * 1.3 + M * 0.3 + L * 0.15); hue = M * 0.4; h = 0.5 + F * 0.18 + W * 0.3; occ = 1 - Math.max(0, -F) * 0.12; break;
      case 'speckle': {
        const g = Math.floor(128 / Math.max(cx, 1) + 0.5) + 1;
        const a = hash(Math.floor((x + M * 1.5 + n * 2) / g), Math.floor((y + F + n * 2) / g), seed);
        tone = a < 0.18 ? 1 - con : a > 0.8 ? 1 + con * 0.6 : 1 + M * 0.08;
        hue = a > 0.6 ? 0.4 : 0; h = 0.5 + (a - 0.5) * 0.1; break;
      }
      case 'weave': {
        const gx = u * cx, gy = v * cy, i = Math.floor(gx), j = Math.floor(gy);
        const along = (i + j) % 4 < 2, t = along ? gy - j : gx - i;
        h = Math.sin(t * Math.PI); tone = (0.6 + 0.7 * h) * (along ? 1.25 : 0.8); r = along ? -0.06 : 0.06; occ = 0.8 + 0.2 * h; break;
      }
      case 'seams': { const e = edge((u * cx) % 1, cx, 1.5); tone = (1 + con * (L * 0.4 + F * 0.2)) * (0.8 + 0.2 * e); h = 0.4 + (1 - e) * 0.3 + F * 0.03; r = L * 0.04; break; }
      default: { const never: never = d.pattern; throw new Error(String(never)); }
    }
    tone = Math.max(0.08, tone);
    const c0 = tone * (1 + hue * 0.25), c2 = tone * (1 - hue * 0.25);
    col[k * 3] = c0; col[k * 3 + 1] = tone; col[k * 3 + 2] = c2;
    sum[0]! += c0; sum[1]! += tone; sum[2]! += c2;
    hgt[k] = Math.min(1, Math.max(0, h)); rgh[k] = r; ao[k] = occ;
  }
  const gain = avg.map((a, i) => (a * count) / sum[i]!);
  const albedo = new Uint8Array(count * 4), normal = new Uint8Array(count * 4), data = new Uint8Array(count * 4);
  const b8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++, k++) {
    for (let c = 0; c < 3; c++) albedo[k * 4 + c] = b8(toSrgb(Math.min(1, col[k * 3 + c]! * gain[c]!)));
    const dx = (hgt[y * n + ((x + 1) % n)]! - hgt[y * n + ((x + n - 1) % n)]!) * bump;
    const dy = (hgt[((y + 1) % n) * n + x]! - hgt[((y + n - 1) % n) * n + x]!) * bump;
    const il = 1 / Math.hypot(dx, dy, 1);
    normal[k * 4] = b8(0.5 - dx * il * 0.5); normal[k * 4 + 1] = b8(0.5 - dy * il * 0.5); normal[k * 4 + 2] = b8(0.5 + il * 0.5);
    data[k * 4] = b8(ao[k]!); data[k * 4 + 1] = b8(Math.min(1, Math.max(0.04, rough + rgh[k]!))); data[k * 4 + 2] = b8(hgt[k]!);
    albedo[k * 4 + 3] = normal[k * 4 + 3] = data[k * 4 + 3] = 255;
  }
  return { size: n, albedo, normal, data };
}
