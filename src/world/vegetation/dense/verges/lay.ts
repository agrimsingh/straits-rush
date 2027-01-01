// Lays pre-composed clumps (tools/verges.py) along roadside beds. Pure, so it runs in tests.
import { noise, runOf, sectionsOf, type KitCell, type KitManifest, type Lod, type Section } from '../hedges/geo';
import type { DenseBed } from '../types';
import type { Packed } from '../work';

interface View { cell: string; box: [number, number, number, number]; vis: number }
interface Variant { lods: [number, number, number, number][]; top: number; f: View; s: View }
interface Family { size: [number, number, number]; v: Variant[] }
export interface VergeManifest extends KitManifest { clumps: Record<string, Family> }
export interface VergeKit { man: VergeManifest; bin: ArrayBuffer }

/**
 * One row of a bed, from the road inward. `f` lists families that take turns in drifts of `drift` clumps.
 * `d` is the row's share of the depth and `h` its height in metres. `hue` tints it and `mute` takes that share of its own colour out first.
 */
export interface Row { f: string[]; h: number; d?: number; drift?: number; tone?: number; hue?: [number, number, number]; mute?: number }
/**
 * `rows` fill the bed; `even` keeps heights level, as on clipped hedges; `vary` adds a slow rise and fall along it.
 * `lead` keeps the front row where the bed narrows.
 * `keep` lists signs the planting stays below and `near` the spectators it gives way to, rising `lift` metres behind them. `accent` sets a specimen
 * plant about every `gap` metres toward the back.
 */
export interface VergeBed extends DenseBed { rows: Row[]; even?: boolean; vary?: number; lift?: number; lead?: boolean; floor?: 'mulch' | 'none'; keep?: [number, number][]; near?: [number, number][]; accent?: { f: string[]; h: number; gap: number } }
export interface Piece extends Section { bed: VergeBed }

const STRIDE = 20, EL = 0.15;
const CLIPPED = new Set(['hedge', 'tall', 'gold', 'pink']);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

export const covers = (kit: VergeKit, b: VergeBed) => Array.isArray(b.rows) && b.rows.length > 0 && b.rows.every((r) => r.f.length > 0 && r.f.every((f) => !!kit.man.clumps[f])) && (b.accent?.f ?? []).every((f) => !!kit.man.clumps[f]);

export function piecesOf(b: VergeBed): Piece[] {
  const run = runOf({ ...b, form: 'loose-shrubs', look: '' });
  return run ? sectionsOf(run, 8).map((s) => ({ ...s, bed: b })) : [];
}
export const topOf = (b: VergeBed) => Math.max(b.accent?.h ?? 0, ...b.rows.map((r) => r.h)) * 1.3;

interface Spot { v: Variant; lod: number; x: number; y: number; z: number; ax: number; az: number; bx: number; bz: number; sx: number; sy: number; sz: number; slope: number; vis: number; tone: [number, number, number]; mute?: number }

function spots(kit: VergeKit, sec: Piece, lod: Lod, grow: number, out: Spot[]) {
  const { run, bed } = sec, st = run.st, F = kit.man.clumps, total = st[st.length - 1].s;
  const s0 = st[sec.i0].s, s1 = sec.i1 === st.length - 1 ? Infinity : st[sec.i1].s;
  // A narrow bed keeps its front row and its last.
  let rows = bed.rows;
  const most = Math.max(1, Math.round(run.depth / 0.95));
  if (rows.length > most) rows = most === 1 ? [rows[bed.lead ? 0 : Math.min(1, rows.length - 1)]] : [rows[0], ...rows.slice(rows.length - most + 1)];
  // Where the bed pinches in, its rear rows give way to the front one.
  const pinch = bed.lead ? run.depth * 0.6 : 0;
  const share = rows.reduce((a, r) => a + (r.d ?? 1), 0), vary = bed.vary ?? 0;
  let from = 0;
  rows.forEach((row, r) => {
    const part = (row.d ?? 1) / share, mid = from + part / 2;
    from += part;
    const L0 = F[row.f[0]].size[0], n = Math.max(1, Math.round(total / (L0 * 0.95))), L = total / n;
    for (let i = 0; i < n; i++) {
      const h1 = hash(i + r * 57, run.seed), h2 = hash(i * 1.7 + r * 13, run.seed + 3), h3 = hash(i * 0.31 + r * 91, run.seed + 7);
      const drift = row.drift ?? 2, g = Math.floor((i + Math.floor(run.seed) + r) / drift);
      const s = clamp((i + 0.5 + (CLIPPED.has(row.f[g % row.f.length]) ? 0 : (r % 2 && i < n - 1 ? 0.3 : 0) + (h1 - 0.5) * 0.15)) * L, 0, total - 1e-3);
      if (s < s0 || s >= s1) continue;
      let k = sec.i0; while (k < st.length - 2 && st[k + 1].s < s) k++;
      const a = st[k], b = st[k + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
      const w = a.w + (b.w - a.w) * t, pitch = w * part;
      const own = w < pinch ? rows[0] : row, name = own.f[g % own.f.length], fam = F[name], clip = CLIPPED.has(name);
      // Rows wander in and out, so the bands between them are never ruled lines.
      const f = clamp(mid + (clip ? 0 : ((h2 - 0.5) * 0.12 + (noise(s * 0.09, run.seed + 21) - 0.5) * vary * 3) * part), 0.1, 0.9);
      let bx = a.bx + (b.bx - a.bx) * t, bz = a.bz + (b.bz - a.bz) * t; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl;
      const x = a.x + (b.x - a.x) * t + bx * w * f, z = a.z + (b.z - a.z) * t + bz * w * f;
      // Follow the bed at this depth, which on bends runs longer or shorter than its front edge.
      const e0 = st[Math.max(0, k - 1)], e1 = st[Math.min(st.length - 1, k + 2)];
      const dx = e1.x - e0.x + (e1.bx * e1.w - e0.bx * e0.w) * f, dz = e1.z - e0.z + (e1.bz * e1.w - e0.bz * e0.w) * f, l = Math.hypot(dx, dz) || 1;
      const stretch = clamp(l / (e1.s - e0.s || 1), 0.6, 1.6);
      // Neighbours never repeat.
      const v = fam.v[(i + r * 2 + Math.floor(run.seed)) % fam.v.length];
      const end = Math.min(s, total - s), even = bed.even || clip;
      const taper = even ? 1 : 0.85 + 0.15 * clamp(end / 3, 0, 1);
      const swell = even ? 0.98 + 0.04 * noise(s * 0.2, run.seed + r) : 0.9 + 0.2 * noise(s * 0.22, run.seed + r * 3) + vary * (noise(s * 0.07, run.seed + 31 + r * 1.3) - 0.5) * 2;
      let want = own.h * grow * swell * taper;
      for (const [kx, kz] of bed.keep ?? []) { const d = Math.hypot(x - kx, z - kz); if (d < 4) want = Math.min(want, 1.3 + Math.max(0, want - 1.3) * clamp((d - 1.5) / 2.5, 0, 1)); }
      // Rise a little behind spectators to show over them, step down in front of and beside them, and leave out
      // whatever would stand on them.
      let gap = Infinity, lift = 0;
      for (const [px, pz] of bed.near ?? []) {
        const ox = px - x, oz = pz - z;
        if (Math.abs(ox) > 9 || Math.abs(oz) > 9) continue;
        const along = (ox * dx + oz * dz) / l, out = ox * bx + oz * bz;
        if (Math.abs(along) < L * 0.4 && Math.abs(out) < pitch * 0.4) { gap = -1; break; }
        const da = Math.max(0, Math.abs(along) - L * 0.4), dout = Math.max(0, Math.abs(out) - pitch * 0.4);
        if (out < 0) { lift = Math.max(lift, 1 - clamp((da + dout) / 4, 0, 1)); continue; }
        // Beds run with the route, so planting before a spectator (along > 0) stands in the camera's way.
        gap = Math.min(gap, Math.hypot(da * (along > 0 ? 0.6 : 1), dout));
      }
      if (gap < 0) continue;
      want += (bed.lift ?? 0) * lift;
      if (gap < 4) want = Math.min(want, 1.4 + Math.max(0, want - 1.4) * clamp((gap - 0.5) / 3.5, 0, 1));
      const sy = clamp(want / fam.size[2], 0.55, 1.8);
      const sx = clamp((L * stretch) / fam.size[0], 0.55, 1.6) * (end < L * 0.6 ? 0.95 : 1.04);
      const sz = clamp(pitch / fam.size[1], 0.6, 1.5);
      const flip = h1 < 0.5 ? -1 : 1;
      // Tone drifts in patches several clumps long.
      const patch = noise(s * 0.12, run.seed + 5 + r * 0.7);
      const gn = (own.tone ?? 1) * (0.88 + 0.22 * patch + (0.08 + vary) * (h2 - 0.5)), warm = (h3 - 0.5) * (0.08 + vary) + (patch - 0.5) * 0.08;
      const rise = a.rise + (b.rise - a.rise) * t;
      out.push({
        v, lod: lod === 0 && r >= 3 ? 1 : lod, x, y: a.y + (b.y - a.y) * t + rise * f - 0.04, z,
        ax: (dx / l) * flip, az: (dz / l) * flip, bx, bz, sx, sy, sz, slope: clamp(rise / w, -0.4, 0.4),
        mute: own.mute, vis: 0.82 + 0.3 * noise(s * 0.3, run.seed + 11 + r * 0.5) - 0.05 * r, tone: own.hue ? [gn * (1 + warm) * own.hue[0], gn * own.hue[1], gn * (1 - warm) * own.hue[2]] : [gn * (1 + warm), gn, gn * (1 - warm)],
      });
    }
  });
  const A = bed.accent;
  if (!A) return;
  for (let i = 0, s = A.gap * (0.3 + 0.4 * hash(i, run.seed)); s < total - 2; i++, s += A.gap * (0.7 + 0.6 * hash(i, run.seed + 2))) {
    if (s < s0 || s >= s1) continue;
    let k = sec.i0; while (k < st.length - 2 && st[k + 1].s < s) k++;
    const q = st[k], f = 0.7, x = q.x + q.bx * q.w * f, z = q.z + q.bz * q.w * f;
    if ([...(bed.near ?? []), ...(bed.keep ?? [])].some(([px, pz]) => Math.hypot(px - x, pz - z) < 5)) continue;
    const fam = F[A.f[i % A.f.length]], h = hash(i, run.seed + 9), sy = (A.h * grow * (0.9 + 0.2 * h)) / fam.size[2];
    out.push({ v: fam.v[(i + Math.floor(run.seed)) % fam.v.length], lod, x, y: q.y + q.rise * f - 0.04, z, ax: -q.bz, az: q.bx, bx: q.bx, bz: q.bz, sx: 1, sy, sz: 1, slope: 0, vis: 1, tone: [1, 1, 1] });
  }
}

/** Geometry of one chunk of beds. */
export function packVerge(kit: VergeKit, secs: Piece[], lod: Lod, grow = 1): Packed {
  const list: Spot[] = [];
  for (const s of secs) spots(kit, s, lod, grow, list);
  let nv = 0, ni = 0;
  const step = [2, 3, 4][lod];
  for (const p of list) { if (p.lod < 2) { nv += p.v.lods[p.lod][1]; ni += p.v.lods[p.lod][3]; } else { nv += 8; ni += 12; } }
  const floors = secs.filter((s) => s.bed.floor !== 'none');
  for (const s of floors) { const m = Math.ceil((s.i1 - s.i0) / step) + 1; nv += m * 2; ni += (m - 1) * 6; }
  const pos = new Float32Array(nv * 3), nrm = new Int8Array(nv * 4), uv = new Float32Array(nv * 3), tint = new Uint8Array(nv * 4), idx = new Uint32Array(ni), up = new Int8Array(nv * 4);
  const dv = new DataView(kit.bin);
  let v = 0, o = 0;
  const vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, l: number, c: ArrayLike<number>, vis: number) => {
    const k = 127 / (Math.hypot(nx, ny, nz) || 1);
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    nrm[v * 4] = nx * k; nrm[v * 4 + 1] = ny * k; nrm[v * 4 + 2] = nz * k;
    uv[v * 3] = u; uv[v * 3 + 1] = w; uv[v * 3 + 2] = l;
    tint[v * 4] = Math.min(255, c[0] * 127.5); tint[v * 4 + 1] = Math.min(255, c[1] * 127.5); tint[v * 4 + 2] = Math.min(255, c[2] * 127.5); tint[v * 4 + 3] = Math.min(255, vis * 255);
    v++;
  };
  const quad = (a: number, b: number, c: number, d: number) => { idx[o++] = a; idx[o++] = b; idx[o++] = d; idx[o++] = a; idx[o++] = d; idx[o++] = c; };

  for (const s of floors) {
    const st = s.run.st, soil: KitCell = kit.man.cells[s.bed.floor ?? 'mulch'];
    for (let i = s.i0, prev = -1; ; i = Math.min(s.i1, i + step)) {
      const q = st[i], b = v;
      for (let j = 0; j < 2; j++) {
        const x = q.x + q.bx * q.w * j, z = q.z + q.bz * q.w * j;
        vert(x, q.y + q.rise * j + 0.06, z, 0, 1, 0, x / 3, z / 1.5, soil.layer, [0.75, 0.75, 0.75], 0.5);
      }
      if (prev >= 0) quad(prev, prev + 1, b, b + 1);
      prev = b;
      if (i === s.i1) break;
    }
  }

  const ce = Math.cos(EL), se = Math.sin(EL);
  for (const p of list) {
    if (p.mute) for (let i = v, e = v + (p.lod < 2 ? p.v.lods[p.lod][1] : 8); i < e; i++) up[i * 4] = p.mute * 127;
    if (p.lod === 2) {
      for (const side of [0, 1]) {
        const V = side ? p.v.s : p.v.f, c = kit.man.cells[V.cell], [x0, y0, x1, y1] = V.box, b = v;
        const rx = side ? 0 : 1, rz = side ? 1 : 0, ux = side ? -se : 0, uz = side ? 0 : se;
        for (let j = 0; j < 4; j++) {
          const X = j & 1 ? x1 : x0, Y = j & 2 ? y1 : y0;
          const lx = (rx * X + ux * Y) * p.sx, ly = ce * Y * p.sy, lz = (rz * X + uz * Y) * p.sz;
          const e = j & 1 ? 0.6 : -0.6;
          vert(p.x + p.ax * lx + p.bx * lz, p.y + ly + lz * p.slope, p.z + p.az * lx + p.bz * lz,
            -p.bx * 0.7 + p.ax * e * rx + p.bx * e * rz, j & 2 ? 1 : 0.3, -p.bz * 0.7 + p.az * e * rx + p.bz * e * rz,
            j & 1 ? c.rect[2] : c.rect[0], j & 2 ? c.rect[3] : c.rect[1], c.layer, p.tone, j & 2 ? 0.85 : 0.4);
        }
        quad(b, b + 1, b + 2, b + 3);
      }
      continue;
    }
    const [off, n, io, cnt] = p.v.lods[p.lod], b = v;
    const kx = p.sx / 4096, ky = p.sy / 4096, kz = p.sz / 4096, [tr, tg, tb] = p.tone;
    for (let i = 0, q = off; i < n; i++, q += STRIDE, v++) {
      const lx = dv.getInt16(q, true) * kx, ly = dv.getInt16(q + 2, true) * ky, lz = dv.getInt16(q + 4, true) * kz;
      pos[v * 3] = p.x + p.ax * lx + p.bx * lz; pos[v * 3 + 1] = p.y + ly + lz * p.slope; pos[v * 3 + 2] = p.z + p.az * lx + p.bz * lz;
      const nx = dv.getInt8(q + 8), ny = dv.getInt8(q + 9), nz = dv.getInt8(q + 10);
      const wx = p.ax * nx + p.bx * (nz - 20), wz = p.az * nx + p.bz * (nz - 20), k = 127 / (Math.hypot(wx, ny, wz) || 1);
      nrm[v * 4] = wx * k; nrm[v * 4 + 1] = ny * k; nrm[v * 4 + 2] = wz * k;
      uv[v * 3] = dv.getUint16(q + 12, true) / 65535; uv[v * 3 + 1] = dv.getUint16(q + 14, true) / 65535; uv[v * 3 + 2] = dv.getUint8(q + 6);
      tint[v * 4] = Math.min(255, dv.getUint8(q + 16) * tr); tint[v * 4 + 1] = Math.min(255, dv.getUint8(q + 17) * tg); tint[v * 4 + 2] = Math.min(255, dv.getUint8(q + 18) * tb); tint[v * 4 + 3] = Math.min(255, dv.getUint8(q + 19) * p.vis);
    }
    const I = new Uint16Array(kit.bin, io, cnt);
    for (let i = 0; i < cnt; i++) idx[o + i] = I[i] + b;
    o += cnt;
  }
  return { pos, nrm, uv, tint, up, idx };
}
