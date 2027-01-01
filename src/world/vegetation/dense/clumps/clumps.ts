// Lays pre-composed planting clumps (tools/clumps.py) along the beds. Pure, so it runs in a worker.
import { noise, type KitCell, type KitManifest, type Lod, type Run, type Section, type Station } from '../hedges/geo';
import type { Fixture, LampIndex } from '../hedges/lamps';
import type { Packed } from '../work';

interface View { cell: string; box: [number, number, number, number]; vis: number }
interface Variant { lods: [number, number, number, number][]; top: number; f: View; s: View }
interface Family { size: [number, number, number]; v: Variant[] }
export interface ClumpManifest extends KitManifest { clumps: Record<string, Family> }
/** `grow` scales height where a bed is tall enough to allow it; `gain` scales albedo; `tall` scales the signature masses; `every` spaces accent spots in metres. */
export interface ClumpKit { man: ClumpManifest; bin: ArrayBuffer; grow: number; gain: number; tall: number; every: number }

const STRIDE = 20, EL = 0.3;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Families from the path inward, with an optional height of their own in metres, or one per row in `hs`. `skew` fills the whole depth of a slanted bed. `alt` takes every third place in the front row, to break up a long run. */
interface Mix { f: string[]; h?: number; hs?: number[]; rows?: number; skew?: boolean; alt?: string[] }

const ids = (pre: string, list: string) => list.split(' ').map((i) => pre + i);
/** Signature planting of the garden survey, by bed. */
const PLACES = new Map<string, Mix>();
const place = (m: Mix, ...l: string[]) => l.forEach((i) => PLACES.set(i, m));
// East garden path: tall song of India on the left, cycads behind the bromeliads on the right.
place({ f: ['drac'], h: 3, hs: [2.6, 3.1, 3.3], rows: 3, alt: ['cycads', 'lady'] }, ...ids('st-v', '008-3b0 027-1b6 027-1b12 027-1b0-c2'));
place({ f: ['drac'], h: 2.4, hs: [2.0, 2.5, 2.8], rows: 3 }, 'st-v008-2b0');
place({ f: ['drac'], h: 2.6, rows: 2 }, ...ids('st-v089', 'b0 b6'), 'g-bed-5');
place({ f: ['cycads', 'cycads', 'screen'], h: 2.4, hs: [1.9, 2.4, 3.2], rows: 3 }, 'st-v015-1b', 'st-v015-2b');
place({ f: ['cycads', 'screen'], h: 1.8, hs: [1.4, 2.2], rows: 2 }, 'st-v015-3b-c2');
place({ f: ['fern', 'drac', 'drac'], h: 2, hs: [0.8, 2.0, 2.6], rows: 3 }, 'st-v008-1-c2', 'st-v008-1');
place({ f: ['fern', 'palms'], h: 1.4, rows: 2 }, 'st-v027-2', 'st-v015-4');
place({ f: ['screen'], h: 3.2, rows: 2 }, 'st-v153');
// Heritage main path: a continuous mass of lady palms on the left, deep strappy cover on the right.
place({ f: ['lady'], h: 2, hs: [1.7, 2.0, 2.2], rows: 3, skew: true }, ...ids('heritage-', 'b22 b23 b25-c1 b26 b28'));
place({ f: ['lady'], h: 1.9, hs: [1.6, 1.9, 2.1], rows: 3, skew: true }, 'heritage-b27');
// A narrow wedge between the track and a side path.
place({ f: ['lady'], h: 1.6, hs: [1.3, 1.7, 1.9], rows: 3, skew: true }, 'heritage-b24-c1');
// Spectators stand upstream of these two, so only their back half rises a little.
place({ f: ['fern', 'lady', 'lady'], h: 1.3, hs: [0.7, 1.3, 1.6], rows: 3, skew: true }, 'heritage-b24', 'heritage-b25');
place({ f: ['gold', 'palms'], h: 1.3, rows: 2 }, ...ids('heritage-', 'b19 b20 b18 b40-c1 b43 b42'));
place({ f: ['carpet'], h: 0.55 }, ...ids('heritage-', 'b48f b49f b50f b46f b44f'));
place({ f: ['carpet', 'fern'], h: 0.65 }, ...ids('heritage-', 'b50b b46b'));
place({ f: ['carpet', 'fern', 'palms'], h: 1.2, hs: [0.6, 0.8, 1.3], rows: 3 }, 'heritage-b44b');
place({ f: ['fern', 'palms', 'screen'], h: 1.8, hs: [0.8, 1.5, 2.4], rows: 3 }, ...ids('heritage-', 'b45 b51 b53'));
// Arrival approach and the World of Palms: groups of lady palms and cycads among the ferns.
place({ f: ['fern', 'palms'], h: 1.4, rows: 2 }, 'st-v077', 'st-v077-1', 'st-v022-c1', 'st-v061-c1');
place({ f: ['under', 'palms'], h: 1.3, rows: 2 }, ...ids('grove-', 'b0 b1 b2 b3 b11 b11-c2'));

/** Arches and the map board of the Heritage Gardens, with the radius kept low around each so they stay in view. */
const KEEP: [number, number, number][] = [[1142.8, 31.6, 3], [1145.4, 26.8, 3], [1147.9, 22.1, 3], [1150.5, 17.3, 3], [1160.5, 27.7, 2.5]];
const kept = (x: number, z: number, h: number) => {
  for (const [kx, kz, r] of KEEP) { const d = Math.hypot(x - kx, z - kz); if (d < r + 3) h = Math.min(h, 1.1 + Math.max(0, h - 1.1) * clamp((d - r) / 3, 0, 1)); }
  return h;
};

function mixOf(r: Run, tall = 1): Mix | null {
  const p = tall > 0 && r.id ? PLACES.get(r.id) : undefined;
  if (p) return p;
  const f = familiesOf(r);
  // Low beds carry no tall lead plants.
  return f && { f: r.height <= 0.5 ? f.map((n) => (n === 'back' ? 'fern' : n === 'lush' ? 'gold' : n)) : f };
}

function familiesOf(r: Run): string[] | null {
  switch (r.style) {
    case 'lily': return ['lily'];
    case 'crinum': return r.depth < 2 ? ['band'] : ['crinum'];
    case 'liriope': return ['carpet'];
    case 'dianella': return ['silver'];
    case 'tufts': return ['tufts'];
    case 'reeds': return ['reed'];
    case 'bromeliad': return ['brom'];
    case 'dracaena': return ['drac'];
    case 'understorey': return ['under', 'under', 'back'];
    case 'fernbed': return ['fern', 'fern', 'back'];
    case 'goldedge': return ['gold', 'fern', 'back'];
    case 'flowering': return ['flower'];
    case 'blossom': return ['blossom'];
    case 'fern': return ['fern', 'shrub', 'back'];
    case 'plain': return ['silver', 'silver', 'shrub'];
    case 'strap': return ['crinum'];
    case 'red': return ['blossom'];
  }
  switch (r.form) {
    case 'clipped-mounds': return ['mound'];
    case 'garden-bed': return r.bloom ? ['lush', 'flower', 'back'] : ['lush', 'lush', 'back'];
    case 'mixed-bed': return ['shrub', 'lush'];
    case 'loose-shrubs': return ['shrub'];
    default: return null;
  }
}

export const clumpsCover = (r: Run) => familiesOf(r) !== null;
/** Tallest the clumps of a run may reach. */
export const clumpTop = (r: Run) => { const m = mixOf(r); return Math.max(r.height * 1.5, m?.h ?? 0, ...(m?.hs ?? [])) * 1.4; };

function groundAt(q: Station, f: number) {
  const y = q.y + q.rise * f;
  if (!q.lift) return y;
  const n = q.lift.length - 1, u = clamp(f, 0, 1) * n, k = Math.min(n - 1, Math.floor(u));
  return y + q.lift[k] + (q.lift[k + 1] - q.lift[k]) * (u - k);
}

interface Spot { v: Variant; lod: number; x: number; y: number; z: number; ax: number; az: number; bx: number; bz: number; sx: number; sy: number; sz: number; slope: number; vis: number; tone: [number, number, number] }

function spots(kit: ClumpKit, sec: Section, lod: Lod, out: Spot[]) {
  const { run } = sec, st = run.st, M = mixOf(run, kit.tall)!, mix = M.f, F = kit.man.clumps;
  const [L0, D0] = F[mix[0]].size, total = st[st.length - 1].s;
  const rows = M.rows ? clamp(Math.round(run.depth / (D0 * 0.8)), 1, M.rows) : clamp(Math.round(run.depth / (D0 * 1.05)), 1, 3);
  const n = Math.max(1, Math.round(total / (L0 * 0.92))), L = total / n;
  const s0 = st[sec.i0].s, s1 = sec.i1 === st.length - 1 ? Infinity : st[sec.i1].s;
  // Beds kept low for sightlines stay low.
  const grow = 1 + (kit.grow - 1) * clamp((run.height - 0.5) / 0.3, 0, 1);
  const own = M.h === undefined ? 0 : M.h > 1 ? M.h * kit.tall : M.h;
  for (let r = 0; r < rows; r++) {
    const u = rows > 1 ? r / (rows - 1) : 0;
    const at = rows === 1 ? (M.rows ? mix.length - 1 : 0) : Math.min(mix.length - 1, Math.round(u * (mix.length - 1)));
    const name = mix[at];
    for (let i = 0; i < n; i++) {
      const h1 = hash(i + r * 57, run.seed), h2 = hash(i * 1.7 + r * 13, run.seed + 3), h3 = hash(i * 0.31 + r * 91, run.seed + 7);
      const j = i + Math.floor(run.seed), other = M.alt && r === 0 && rows > 1 && j % 3 === 1 ? M.alt[Math.floor(j / 3) % M.alt.length] : '';
      const fam = F[other || name];
      const fit = M.hs !== undefined;
      const s = clamp((i + 0.5 + (r % 2 && i < n - 1 ? 0.25 : 0) + (h1 - 0.5) * 0.15) * L, 0, total - 1e-3);
      if (s < s0 || s >= s1) continue;
      let k = sec.i0; while (k < st.length - 2 && st[k + 1].s < s) k++;
      const a = st[k], b = st[k + 1], t = clamp((s - a.s) / (b.s - a.s || 1), 0, 1);
      const w = a.w + (b.w - a.w) * t;
      // Masses keep their true depth and stand at the front of a deep bed.
      const pitch = M.rows && !M.skew ? Math.min(w / rows, fam.size[1] * 1.05) : w / rows;
      const inset = fit && !M.skew && r === 0 ? 0.25 : 0;
      const f = clamp(((r + 0.5 + (h2 - 0.5) * 0.15) * pitch + inset) / w, 0.1, 0.9);
      let bx = a.bx + (b.bx - a.bx) * t, bz = a.bz + (b.bz - a.bz) * t; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl;
      const x = a.x + (b.x - a.x) * t + bx * w * f, z = a.z + (b.z - a.z) * t + bz * w * f;
      // Neighbours in a signature mass never repeat.
      const v = fit ? fam.v[(i + r * 2 + Math.floor(run.seed)) % fam.v.length] : fam.v[Math.floor(hash(i + r * 7, run.seed) * fam.v.length) % fam.v.length];
      const end = Math.min(run.open[0] ? 9 : s, run.open[1] ? 9 : total - s), taper = 0.85 + 0.15 * clamp(end / 2.5, 0, 1);
      // In a tall mass the front row rises and falls, opening views into the rows behind.
      const swell = !M.hs ? 0.9 + 0.2 * noise(s * 0.3, run.seed + r) : r === 0 && rows > 1 && (M.h ?? 0) > 2.2 ? 0.78 + 0.34 * h3 : 0.85 + 0.3 * noise(s * 0.3, run.seed + r);
      let want: number;
      if (M.hs) { const q = M.hs[rows === 1 ? M.hs.length - 1 : Math.round(u * (M.hs.length - 1))]; want = (q > 1 ? q * kit.tall : q) * (other ? 0.75 : 1); }
      else if (own) want = r === rows - 1 || name === mix[mix.length - 1] ? own * (r || rows === 1 ? 1 : 0.92) : Math.min(own, Math.max(run.height, fam.size[2] * 0.9));
      else want = run.height * grow * (mix.length > 1 && rows > 1 ? 0.8 + 0.4 * u : 1);
      // Where a slanted bed narrows to a point the mass steps down.
      if (M.skew) want *= 0.7 + 0.3 * clamp((w - 2) / 2, 0, 1);
      if (fit) want = kept(x, z, want);
      const sy = clamp((want * swell * taper) / fam.size[2], 0.5, 1.6);
      // At a closed end the mass stays inside its bed.
      const room = M.skew && end < L ? 0.85 : fit && end < L ? 0.95 : 1.06;
      const sx = clamp(L / fam.size[0], 0.6, 1.4) * room, sz = clamp(pitch / fam.size[1], 0.6, 1.5) * (fit ? 0.95 : 1.05);
      const flip = h1 < 0.5 ? -1 : 1;
      let ax = bz, az = -bx;
      if (M.skew) {
        const e0 = st[Math.max(0, k - 1)], e1 = st[Math.min(st.length - 1, k + 2)];
        const dx = e1.x - e0.x + (e1.bx * e1.w - e0.bx * e0.w) * f, dz = e1.z - e0.z + (e1.bz * e1.w - e0.bz * e0.w) * f, l = Math.hypot(dx, dz) || 1;
        ax = dx / l; az = dz / l;
      }
      const g = kit.gain * (fit ? 0.88 + 0.25 * h2 - 0.05 * r : 0.92 + 0.16 * h2), warm = (h3 - 0.5) * 0.12;
      // Rows behind the first two are partly hidden and take the lighter mesh.
      out.push({
        v, lod: lod === 0 && r >= 2 ? 1 : lod, x, y: groundAt(a, f) + (groundAt(b, f) - groundAt(a, f)) * t - 0.03, z,
        ax: ax * flip, az: az * flip, bx, bz, sx, sy, sz, slope: clamp((a.rise / a.w), -0.5, 0.5), vis: fit ? 0.75 + 0.4 * noise(s * 0.32, run.seed + 11 + r * 0.5) - 0.06 * r : 1, tone: [g * (1 + warm), g, g * (1 - warm)],
      });
    }
  }
}

/** Accent spots at the front of the beds, spaced irregularly along the route. */
function accents(kit: ClumpKit, secs: Section[]): Fixture[] {
  const out: Fixture[] = [], seen = new Set<string>();
  if (!(kit.every > 0)) return out;
  for (const s of secs) {
    const st = s.run.st, M = mixOf(s.run, kit.tall)!, h = M.h ?? s.run.height;
    if (h < 0.45) continue;
    // Low edging takes fewer and weaker spots, so the pools fall on the masses behind it.
    const every = h > 1.2 ? kit.every : kit.every * 1.6;
    for (let i = Math.max(0, s.i0 - 6); i <= Math.min(st.length - 1, s.i1 + 6); i++) {
      const q = st[i], cell = Math.floor(q.s / every), at = (cell + 0.2 + 0.6 * hash(cell, s.run.seed)) * every;
      if (Math.abs(q.s - at) > 0.55) continue;
      const key = `${s.run.seed}:${cell}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const x = q.x - q.bx * 0.4, z = q.z - q.bz * 0.4, y = groundAt(q, 0) + 0.15;
      out.push({ p: [x, y, z], to: [q.x + q.bx, y + Math.max(0.6, h), q.z + q.bz], lux: (0.9 + 0.6 * hash(cell + 9, s.run.seed)) * (h > 1.2 ? 1.5 : 0.6), range: 2 + Math.min(h, 2.5) * 0.9 });
    }
  }
  return out;
}

function light(pos: Float32Array, spots: Fixture[], lamps: LampIndex): Int8Array {
  const up = lamps.write(pos), n = pos.length / 3;
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    // Path lamps leave only a faint wash; the accents make the pools.
    let sum = (up[v * 4 + 3] / 127) * 0.32, dx = (up[v * 4] / 127) * sum, dy = (up[v * 4 + 1] / 127) * sum, dz = (up[v * 4 + 2] / 127) * sum;
    for (const f of spots) {
      const ax = f.p[0] - x, ay = f.p[1] - y, az = f.p[2] - z;
      if (Math.abs(ax) > f.range || Math.abs(az) > f.range) continue;
      const d = Math.hypot(ax, ay * 0.6, az);
      if (d >= f.range) continue;
      const t = 1 - d / f.range, w = f.lux * t * t * 1.8, l = Math.hypot(ax, ay, az) || 1;
      sum += w; dx += (ax / l) * w; dy += (ay / l) * w; dz += (az / l) * w;
    }
    if (sum < 0.01) { up[v * 4 + 3] = 0; continue; }
    const l = Math.hypot(dx, dy, dz) || 1;
    up[v * 4] = (dx / l) * 127; up[v * 4 + 1] = (dy / l) * 127; up[v * 4 + 2] = (dz / l) * 127; up[v * 4 + 3] = Math.min(1, sum / 2) * 127;
  }
  return up;
}

/** Geometry of one chunk of beds. */
export function packClumps(kit: ClumpKit, secs: Section[], lod: Lod, lamps: LampIndex): Packed {
  const list: Spot[] = [];
  for (const s of secs) spots(kit, s, lod, list);
  let nv = 0, ni = 0;
  const floorCols = 3, step = [2, 3, 4][lod];
  for (const p of list) { if (p.lod < 2) { nv += p.v.lods[p.lod][1]; ni += p.v.lods[p.lod][3]; } else { nv += 8; ni += 12; } }
  for (const s of secs) { const m = Math.ceil((s.i1 - s.i0) / step) + 1; nv += m * floorCols; ni += (m - 1) * (floorCols - 1) * 6; }
  const pos = new Float32Array(nv * 3), nrm = new Int8Array(nv * 4), uv = new Float32Array(nv * 3), tint = new Uint8Array(nv * 4), idx = new Uint32Array(ni);
  const dv = new DataView(kit.bin);
  let v = 0, o = 0;
  const vert = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, l: number, c: ArrayLike<number>, vis: number) => {
    const k = 127 / (Math.hypot(nx, ny, nz) || 1);
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    nrm[v * 4] = nx * k; nrm[v * 4 + 1] = ny * k; nrm[v * 4 + 2] = nz * k;
    uv[v * 3] = u; uv[v * 3 + 1] = w; uv[v * 3 + 2] = l;
    tint[v * 4] = Math.min(255, c[0] * 127.5); tint[v * 4 + 1] = Math.min(255, c[1] * 127.5); tint[v * 4 + 2] = Math.min(255, c[2] * 127.5); tint[v * 4 + 3] = vis * 255;
    v++;
  };
  const quad = (b: number) => { idx.set([b, b + 1, b + 3, b, b + 3, b + 2], o); o += 6; };

  // Mulch under the planting.
  for (const s of secs) {
    const st = s.run.st, open = s.run.style === 'bromeliad' || s.run.style === 'tufts', c = open ? [0.75, 0.75, 0.75] : [0.8, 0.8, 0.8];
    const soil: KitCell = kit.man.cells[open ? 'mulch' : 'cover'];
    for (let i = s.i0, prev = -1; ; i = Math.min(s.i1, i + step)) {
      const q = st[i], b = v;
      for (let j = 0; j < floorCols; j++) {
        const f = j / (floorCols - 1), m = q.w * f;
        const x = q.x + q.bx * m, z = q.z + q.bz * m;
        vert(x, groundAt(q, f) + 0.05, z, 0, 1, 0, x / 3, z / 1.5, soil.layer, c, open ? 0.8 : 0.5);
      }
      if (prev >= 0) for (let j = 0; j < floorCols - 1; j++) { idx.set([prev + j, prev + j + 1, b + j + 1, prev + j, b + j + 1, b + j], o); o += 6; }
      prev = b;
      if (i === s.i1) break;
    }
  }

  const ce = Math.cos(EL), se = Math.sin(EL);
  for (const p of list) {
    if (p.lod === 2) {
      for (const side of [0, 1]) {
        const V = side ? p.v.s : p.v.f, c = kit.man.cells[V.cell], [x0, y0, x1, y1] = V.box, b = v;
        // Right and up of the baked view, in clump space.
        const rx = side ? 0 : 1, rz = side ? 1 : 0, ux = side ? -se : 0, uz = side ? 0 : se;
        for (let j = 0; j < 4; j++) {
          const X = j & 1 ? x1 : x0, Y = j & 2 ? y1 : y0;
          const lx = (rx * X + ux * Y) * p.sx, ly = ce * Y * p.sy, lz = (rz * X + uz * Y) * p.sz;
          const e = j & 1 ? 0.6 : -0.6;
          vert(p.x + p.ax * lx + p.bx * lz, p.y + ly + lz * p.slope, p.z + p.az * lx + p.bz * lz,
            -p.bx * 0.7 + p.ax * e * rx + p.bx * e * rz, j & 2 ? 1 : 0.3, -p.bz * 0.7 + p.az * e * rx + p.bz * e * rz,
            j & 1 ? c.rect[2] : c.rect[0], j & 2 ? c.rect[3] : c.rect[1], c.layer, p.tone, j & 2 ? 0.85 : 0.35);
        }
        quad(b);
      }
      continue;
    }
    const [off, n, io, cnt] = p.v.lods[p.lod], b = v;
    const kx = p.sx / 4096, ky = p.sy / 4096, kz = p.sz / 4096, [tr, tg, tb] = p.tone;
    for (let i = 0, q = off; i < n; i++, q += STRIDE, v++) {
      const lx = dv.getInt16(q, true) * kx, ly = dv.getInt16(q + 2, true) * ky, lz = dv.getInt16(q + 4, true) * kz;
      pos[v * 3] = p.x + p.ax * lx + p.bx * lz; pos[v * 3 + 1] = p.y + ly + lz * p.slope; pos[v * 3 + 2] = p.z + p.az * lx + p.bz * lz;
      const nx = dv.getInt8(q + 8), ny = dv.getInt8(q + 9), nz = dv.getInt8(q + 10);
      // Lean the light a little toward the path, where lamps and viewers are.
      const wx = p.ax * nx + p.bx * (nz - 30), wz = p.az * nx + p.bz * (nz - 30), k = 127 / (Math.hypot(wx, ny, wz) || 1);
      nrm[v * 4] = wx * k; nrm[v * 4 + 1] = ny * k; nrm[v * 4 + 2] = wz * k;
      uv[v * 3] = dv.getUint16(q + 12, true) / 65535; uv[v * 3 + 1] = dv.getUint16(q + 14, true) / 65535; uv[v * 3 + 2] = dv.getUint8(q + 6);
      tint[v * 4] = Math.min(255, dv.getUint8(q + 16) * tr); tint[v * 4 + 1] = Math.min(255, dv.getUint8(q + 17) * tg); tint[v * 4 + 2] = Math.min(255, dv.getUint8(q + 18) * tb); tint[v * 4 + 3] = Math.min(255, dv.getUint8(q + 19) * p.vis);
    }
    const I = new Uint16Array(kit.bin, io, cnt);
    for (let i = 0; i < cnt; i++) idx[o + i] = I[i] + b;
    o += cnt;
  }
  return { pos, nrm, uv, tint, up: light(pos, accents(kit, secs), lamps), idx };
}
