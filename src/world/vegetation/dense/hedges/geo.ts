// Geometry of continuous beds and hedges between two edges. Pure, so it runs in tests or Node.
import { Rng, type V3 } from '../../core/build';
import { styleOf, type Garden, type Style } from './style';

/** `rect` is [u0, vBottom, u1, vTop] with v running down the layer. */
export interface KitCell { layer: number; rect: [number, number, number, number]; aspect: number; body: number; fill: number }
export interface KitManifest { size: [number, number]; layers: number; cells: Record<string, KitCell> }
export type Lod = 0 | 1 | 2;
type P3 = readonly [number, number, number];

/** One bed of the dense layout. `inner` is the road side. */
export interface Bed { id: string; form: string; height: number; inner: readonly P3[]; outer: readonly P3[]; seed?: number; s?: number; look?: string; species?: string }

export const FORMS = { 'loose-shrubs': 0.8, 'garden-bed': 0.75, 'mixed-bed': 0.8, 'clipped-hedge': 0.8, 'clipped-mounds': 0.7, grass: 0.1 } as const;
export type Form = keyof typeof FORMS;

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}

/** Growable vertex store. */
export class KitGeo {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; tint: number[] = []; idx: number[] = [];
  color: V3 = [1, 1, 1];
  get count() { return this.pos.length / 3; }
  get tris() { return this.idx.length / 3; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, layer: number, vis: number) {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z); this.nrm.push(nx / l, ny / l, nz / l); this.uv.push(u, w, layer);
    this.tint.push(this.color[0], this.color[1], this.color[2], vis);
  }
  grid(b: number, rows: number, cols: number) {
    for (let r = 0; r < rows - 1; r++) for (let k = 0; k < cols - 1; k++) { const a = b + r * cols + k, d = a + cols; this.idx.push(a, a + 1, d + 1, a, d + 1, d); }
  }
}

/** A cross-section: front point, unit direction into the bed, depth and rise across it, metres along. */
export interface Station { x: number; y: number; z: number; bx: number; bz: number; w: number; rise: number; s: number; lift?: number[] }
export interface Run { form: Form; st: Station[]; depth: number; height: number; seed: number; style: Style; open: [boolean, boolean]; bloom?: string; id?: string }

const STEP = 1;
const dist = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

function resample(P: readonly P3[], n: number): number[][] {
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + dist(P[i], P[i - 1]));
  const total = cum[cum.length - 1], out: number[][] = [];
  for (let i = 0, k = 1; i <= n; i++) {
    const s = (total * i) / n;
    while (k < P.length - 1 && cum[k] < s) k++;
    const a = P[k - 1], b = P[k], t = clamp((s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1), 0, 1);
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

/** Resample a bed into stations about a metre apart. Returns null for beds that grow nothing. */
export function runOf(bed: Bed): Run | null {
  if (bed.form === 'none' || !bed.inner || !bed.outer || bed.inner.length < 2 || bed.outer.length < 2) return null;
  const form: Form = bed.form in FORMS ? (bed.form as Form) : 'loose-shrubs';
  const A = bed.inner;
  let B = bed.outer;
  // Guard against an outer edge listed the other way round.
  if (dist(A[0], B[0]) + dist(A[A.length - 1], B[B.length - 1]) > dist(A[0], B[B.length - 1]) + dist(A[A.length - 1], B[0])) B = [...B].reverse();
  let I: number[][], O: number[][];
  if (A.length === B.length) {
    I = [[...A[0]]]; O = [[...B[0]]];
    for (let i = 1; i < A.length; i++) {
      const l = Math.max(dist(A[i], A[i - 1]), dist(B[i], B[i - 1]));
      if (l < 0.05) continue;
      const n = Math.max(1, Math.round(l / STEP));
      for (let k = 1; k <= n; k++) {
        const t = k / n, mix = (P: readonly P3[]) => [0, 1, 2].map((c) => P[i - 1][c] + (P[i][c] - P[i - 1][c]) * t);
        I.push(mix(A)); O.push(mix(B));
      }
    }
  } else {
    let l = 0; for (let i = 1; i < A.length; i++) l += dist(A[i], A[i - 1]);
    const n = Math.max(1, Math.round(l / STEP));
    I = resample(A, n); O = resample(B, n);
  }
  if (I.length < 2) return null;
  const st: Station[] = [];
  let s = 0, sum = 0;
  for (let i = 0; i < I.length; i++) {
    const [x, y, z] = I[i], dx = O[i][0] - x, dz = O[i][2] - z, w = Math.hypot(dx, dz);
    if (i) s += Math.hypot((x + O[i][0] - I[i - 1][0] - O[i - 1][0]) / 2, (z + O[i][2] - I[i - 1][2] - O[i - 1][2]) / 2);
    let bx = dx / (w || 1), bz = dz / (w || 1);
    if (w < 0.05) { const a = I[Math.max(0, i - 1)], b = I[Math.min(I.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; bx = -(b[2] - a[2]) / l; bz = (b[0] - a[0]) / l; }
    const W = clamp(w, 0.4, 30);
    st.push({ x, y, z, bx, bz, w: W, rise: clamp(O[i][1] - y, -0.7 * W, 0.7 * W), s });
    sum += W;
  }
  if (s < 0.5) return null;
  const height = bed.height > 0 ? clamp(bed.height, 0.05, 3) : FORMS[form];
  return { id: bed.id, form, st, depth: sum / st.length, height: form === 'grass' ? height : Math.max(0.25, height), seed: new Rng(bed.seed ?? bed.id).range(0, 500), style: styleOf(form, bed.id, bed.look, bed.species), bloom: /red flowers/.test(bed.look ?? '') ? 'b_ixora' : /yellow flowers/.test(bed.look ?? '') ? 'b_gold' : undefined, open: [false, false] };
}

/** Lift a bed onto made-up ground, such as an embankment, that lies above the heights it was given. */
export function seat(bed: Bed, made: (x: number, z: number) => number): Bed {
  let moved = false;
  const up = (P: readonly P3[]) => P?.map((p): P3 => {
    const y = made(p[0], p[2]);
    if (!(y > p[1] + 0.02 && y < p[1] + 6)) return p;
    moved = true; return [p[0], y, p[2]];
  });
  const inner = up(bed.inner), outer = up(bed.outer);
  return moved ? { ...bed, inner, outer } : bed;
}

const LIFTS = 6;
/** Follow made-up ground that bulges above the straight line between a bed's edges. */
export function drape(run: Run, made: (x: number, z: number) => number) {
  for (const q of run.st) {
    const lift = [0];
    for (let k = 1; k < LIFTS; k++) {
      const f = k / LIFTS, y = q.y + q.rise * f, up = made(q.x + q.bx * q.w * f, q.z + q.bz * q.w * f) - y;
      lift.push(up > 0.05 && up < 3 ? up : 0);
    }
    lift.push(0);
    if (lift.some((v) => v > 0)) q.lift = lift;
  }
  return run;
}

/** Leave ends open where one bed runs straight on into another of the same form. */
export function joinRuns(runs: Run[]) {
  const ends = new Map<string, { r: Run; e: 0 | 1; q: Station }[]>();
  const key = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  for (const r of runs) for (const e of [0, 1] as const) {
    const q = r.st[e ? r.st.length - 1 : 0], k = key(q.x, q.z), l = ends.get(k);
    if (l) l.push({ r, e, q }); else ends.set(k, [{ r, e, q }]);
  }
  for (const l of ends.values()) for (const a of l) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of ends.get(key(a.q.x + i * 4, a.q.z + j * 4)) ?? []) {
    if (a.r === b.r || a.r.form !== b.r.form || a.r.style !== b.r.style || Math.abs(a.r.height - b.r.height) > 0.15) continue;
    if (Math.hypot(a.q.x - b.q.x, a.q.z - b.q.z) < 0.6 && Math.abs(a.q.y - b.q.y) < 0.3 && Math.abs(a.q.w - b.q.w) < 0.6) a.r.open[a.e] = true;
  }
  return runs;
}

export interface Section { run: Run; i0: number; i1: number; first: boolean; last: boolean }
/** Cut a run into sections of about `len` metres that share their end stations. */
export function sectionsOf(run: Run, len = 12): Section[] {
  const n = run.st.length - 1, k = Math.max(1, Math.round(n / len)), out: Section[] = [];
  for (let i = 0; i < k; i++) out.push({ run, i0: Math.round((n * i) / k), i1: Math.round((n * (i + 1)) / k), first: i === 0 && !run.open[0], last: i === k - 1 && !run.open[1] });
  return out;
}

interface Kind { strip: string; plant: string; k: number; tint: V3 }
const ONE: V3 = [1, 1, 1];
const K = (strip: string, plant: string, k = 1, tint: V3 = ONE): Kind => ({ strip, plant, k, tint });
const SHRUB = [K('s_loose', 'b_loose'), K('s_mass', 'b_loose', 1.05, [0.88, 0.92, 0.95]), K('s_leafy', 'b_loose', 0.95, [1.06, 1.04, 0.98]), K('s_loose', 'b_loose', 1.0, [0.95, 1, 1])];
const FINE = K('s_fine', 'b_loose', 0.9, [1.3, 1.22, 0.85]);
const STRAP = [K('s_strap', 'b_pandan', 1, [1.05, 1.02, 0.95]), K('s_pandan', 'b_pandan'), K('s_strap', 'b_broad', 0.9, [1.1, 1.1, 0.97])];
const GARDEN = [K('s_pandan', 'b_pandan', 0.95, [1.05, 1.02, 0.95]), K('s_ginger', 'b_galangal', 1.1, [0.9, 0.92, 0.95]), K('s_strap', 'b_broad', 0.85, [1.12, 1.1, 0.97]),
  K('s_lush', 'b_fern', 1.0), K('s_ginger', 'b_galangal', 1.05), K('s_loose', 'b_loose', 1.0), K('s_pandan', 'b_heart', 0.9)];
const LOW = [K('s_strap', 'b_heart', 1), K('s_leafy', 'b_broad', 1, [1.1, 1.08, 0.97]), K('s_pandan', 'b_pandan', 1)];
const FERNS = [K('s_fern', 'b_fern', 1.05), K('s_leafy', 'b_loose'), K('s_lush', 'b_fern', 1), K('s_mass', 'b_loose', 1.05, [0.9, 0.93, 0.95]), K('s_loose', 'b_heart', 0.9)];
const FERN_LOW = [K('s_fern', 'b_fern', 1, [1.2, 1.15, 0.9]), K('s_strap', 'b_fern', 0.95, [1.15, 1.12, 0.92]), K('s_leafy', 'b_broad', 1, [1.2, 1.15, 0.92]), K('s_lush', 'b_fern', 1.05, [1.1, 1.12, 1])];
const SILVER = [K('s_leafy', 'b_broad', 1, [0.95, 0.95, 1.3]), K('s_fine', 'b_loose', 0.9), K('s_strap', 'b_fern', 1, [0.95, 0.95, 1.25])];
const TALL = [K('s_ginger', 'b_galangal', 1.05, [0.85, 0.9, 0.95]), K('s_mass', 'b_heart', 1, [0.85, 0.9, 0.95]), K('s_ginger', 'b_broad', 1, [0.9, 0.92, 0.95]), K('s_pandan', 'b_pandan', 1.05, [0.95, 0.95, 0.9]), K('s_mass', 'b_loose', 1, [0.9, 0.92, 0.95])];
const LILY = [K('s_liriope', 'b_tuft', 1), K('s_strap', 'b_lily', 0.95), K('s_liriope', 'b_tuft', 1.05, [1.08, 1.05, 0.95]), K('s_strap', 'b_pandan', 1)];
const CRINUM = [K('s_strap', 'b_pandan', 1, [1.1, 1.08, 0.95]), K('s_liriope', 'b_tuft', 1, [1.1, 1.08, 0.95]), K('s_strap', 'b_lily', 1)];
const LIRIOPE = [K('s_liriope', 'b_tuft', 1), K('s_liriope', 'b_pandan', 1, [1.15, 1.1, 0.9]), K('s_strap', 'b_tuft', 0.95, [0.95, 1, 1])];
const DIANELLA = [K('s_liriope', 'b_tuft', 1, [1.5, 1.3, 1.6]), K('s_strap', 'b_pandan', 1, [1.45, 1.3, 1.55])];
const REEDS = [K('s_pandan', 'b_pandan', 1, [1.1, 1.05, 0.9]), K('s_pandan', 'b_tuft', 1.1, [1.2, 1.08, 0.85]), K('s_strap', 'b_pandan', 0.95)];
const FERN = [K('s_fern', 'b_fern', 1), K('s_lush', 'b_fern', 1), K('s_fern', 'b_fern', 1.05, [1.1, 1.08, 0.95]), K('s_leafy', 'b_broad', 0.95)];
const LIME: V3 = [1.35, 1.28, 0.9];
const DRACAENA = [K('s_lush', 'b_pandan', 1, LIME), K('s_ginger', 'b_loose', 1.05, LIME), K('s_lush', 'b_pandan', 1, [1.2, 1.18, 0.95])];
/** Dark red foliage: the strip takes the tint, the plant carries its own colour. */
const WINE: V3 = [1.1, 0.3, 0.28];
const RED = K('s_ginger', 'b_red', 1, WINE);
/** Keeps the red plant from turning pink under strong light. */
const PLUM: V3 = [0.8, 0.68, 0.55];
const BURGUNDY = K('s_ginger', 'b_plum', 1, WINE);

/** Stand-ins for cells that archives packed before the survey planting lack. */
const OLDER: Record<string, string> = { s_liriope: 's_strap', s_fern: 's_lush', t_soil: 't_cover', b_lily: 'b_pandan', b_tuft: 'b_pandan', b_lime: 'b_pandan', b_plum: 'b_red', b_wine: 'b_red', b_ixora: 'b_loose', b_bloom: 'b_loose', b_gold: 'b_loose' };
export function completeCells(cells: Record<string, KitCell>) {
  const out = { ...cells };
  for (const [k, old] of Object.entries(OLDER)) out[k] ??= cells[old];
  return out;
}

/** Station spacing in metres per level. */
const SPACING = [1, 2, 4];

class Builder {
  st: Station[];
  dir: number;
  /** Face every plant toward the path, where the light and the viewer are. */
  front = false;
  constructor(public g: KitGeo, public cells: Record<string, KitCell>, public sec: Section, public lod: Lod, public r: Rng) {
    this.st = [];
    for (let i = sec.i0; i < sec.i1; i += SPACING[lod]) this.st.push(sec.run.st[i]);
    this.st.push(sec.run.st[sec.i1]);
    const a = this.st[0], b = this.st[1];
    this.dir = (b.x - a.x) * -a.bz + (b.z - a.z) * a.bx < 0 ? -1 : 1;
  }
  get D() { return this.sec.run.depth; }
  get H() { return this.sec.run.height; }
  get seed() { return this.sec.run.seed; }
  /** Depths are given for the mean depth and stretched to each station's own. */
  d(i: number, d: number) { return (d * this.st[i].w) / this.D; }
  yAt(i: number, d: number) {
    const q = this.st[i], f = d / this.D, y = q.y + q.rise * f;
    if (!q.lift) return y;
    const u = clamp(f, 0, 1) * LIFTS, k = Math.min(LIFTS - 1, Math.floor(u));
    return y + q.lift[k] + (q.lift[k + 1] - q.lift[k]) * (u - k);
  }
  /** Swell of the mass along the bed, the same at every level. */
  swell(s: number) { return noise(s * 0.45, this.seed) * 0.65 + noise(s * 1.1, this.seed + 9) * 0.35; }
  hAt(i: number, k = 1, taper = 0.75, lump = 0) {
    const end = (i === 0 && this.sec.first) || (i === this.st.length - 1 && this.sec.last);
    return this.H * k * (end ? taper : 1) * (1 + lump * (this.swell(this.st[i].s) - 0.5) * 2);
  }
  tone(t: V3 = ONE, k = 1) { this.g.color = [t[0] * k, t[1] * k, t[2] * k]; }

  /** A strip standing `d` metres behind the front edge. `face` is -1 to look forward. */
  sheet(name: string, d: number | ((i: number) => number), k: number, o: { face?: number; lean?: number; bulge?: number; low?: number; high?: number; from?: number; to?: number; taper?: number; phase?: number; lump?: number; up?: number } = {}) {
    const c = this.cells[name], g = this.g, face = o.face ?? -1, lean = o.lean ?? 0.15, bulge = o.bulge ?? 0.08, up = o.up ?? 1;
    const rows = this.lod === 0 ? 3 : 2, low = o.low ?? 0.15, high = o.high ?? 1, L = this.H * k * c.aspect;
    const i0 = o.from ?? 0, i1 = o.to ?? this.st.length - 1, b = g.count, ph = o.phase ?? 0;
    if (i1 <= i0) return;
    for (let i = i0; i <= i1; i++) {
      const q = this.st[i], dd = typeof d === 'number' ? d : d(i), y = this.yAt(i, dd), m = this.d(i, dd);
      const h = this.hAt(i, k, o.taper, o.lump) * ((o.from !== undefined && (i === i0 || i === i1)) ? 0.85 : 1);
      const u = q.s / L + ph, ox = q.bx * face, oz = q.bz * face;
      for (let j = 0; j < rows; j++) {
        const t = j / (rows - 1), f = (bulge * Math.sin(t * Math.PI) - lean * t * t) * h;
        g.v(q.x + q.bx * m + ox * f, y - 0.05 + t * (h + 0.05), q.z + q.bz * m + oz * f, ox * (1 - t * 0.55), (0.25 + t * 0.8) * up, oz * (1 - t * 0.55),
          u, c.rect[1] + (c.rect[3] - c.rect[1]) * t, c.layer, low + (high - low) * t);
      }
    }
    g.grid(b, i1 - i0 + 1, rows);
  }

  /** Opaque body between depths d0 and d1. `rise` lifts the back relative to the front. */
  body(name: string, d0: number, d1: number, k: number, o: { square?: boolean; vis?: number; lump?: number; metres?: number; rise?: number } = {}) {
    const c = this.cells[name], g = this.g, b = g.count, vis = o.vis ?? 0.8, m = o.metres ?? 1.6, rise = o.rise ?? 0;
    const P: [number, number][] = o.square
      ? (this.lod === 2 ? [[0.03, 0], [0.06, 1], [0.94, 1], [0.97, 0]] : [[0.03, 0], [0.03, 0.88], [0.12, 1], [0.88, 1], [0.97, 0.88], [0.97, 0]])
      : (this.lod === 2 ? [[0.06, 0], [0.28, 1], [0.72, 1], [0.96, 0]] : [[0.08, 0], [0.13, 0.65], [0.32, 1], [0.7, 1], [0.9, 0.65], [0.96, 0]]);
    const W = d1 - d0;
    this.st.forEach((q, i) => {
      const h = this.hAt(i, k, o.square ? 1 : 0.6, o.lump);
      let arc = 0, pd = 0, ph = 0;
      P.forEach(([f, t], j) => {
        const d = d0 + f * W, mm = this.d(i, d), hh = t * h * (1 + rise * (f - 0.5));
        if (j) arc += Math.hypot(mm - pd, hh - ph);
        pd = mm; ph = hh;
        const side = f < 0.5 ? -1 : 1, out = 1 - t * 0.85;
        g.v(q.x + q.bx * mm, this.yAt(i, d) - 0.08 + hh + t * 0.08, q.z + q.bz * mm, q.bx * side * out, 0.2 + t, q.bz * side * out, q.s / (m * 2), arc / m, c.layer, vis * (0.35 + 0.65 * t));
      });
    });
    g.grid(b, this.st.length, P.length);
  }

  /** A piece of strip across the run at station i. */
  fin(name: string, i: number, d0: number, d1: number, h: number, o: { inset?: number; round?: boolean; low?: number } = {}) {
    const c = this.cells[name], g = this.g, q = this.st[i], b = g.count, W = this.d(i, d1 - d0), cols = o.round ? 3 : 2;
    const tx = -q.bz, tz = q.bx, u0 = this.r.next(), span = W / (h * c.aspect), sk = o.inset ?? 0;
    for (let a = 0; a < cols; a++) {
      const f = a / (cols - 1), d = d0 + f * (d1 - d0), m = this.d(i, d), top = o.round && a !== 1 ? 0.7 : 1, y = this.yAt(i, d);
      for (let j = 0; j < 2; j++) {
        const t = j * top;
        g.v(q.x + q.bx * m + tx * sk, y - 0.05 + t * (h + 0.05), q.z + q.bz * m + tz * sk, q.bx * (f - 0.5) * 1.2, 0.4 + t * 0.6, q.bz * (f - 0.5) * 1.2,
          u0 + f * span, c.rect[1] + (c.rect[3] - c.rect[1]) * t, c.layer, j ? 0.95 : o.low ?? 0.15);
      }
    }
    g.grid(b, cols, 2);
  }

  /** Close a free end with a solid cap behind a strip. */
  cap(i: number, name: string, tile: string, d0: number, d1: number, k: number, inward: number) {
    const q = this.st[i], g = this.g, c = this.cells[tile], h = this.hAt(i, k, 1), b = g.count;
    const a = this.st[i === 0 ? 1 : i - 1], l = Math.hypot(q.x - a.x, q.z - a.z) || 1, ox = (q.x - a.x) / l, oz = (q.z - a.z) / l;
    for (const [f, t] of [[0.04, 0], [0.04, 0.92], [0.96, 0], [0.96, 0.92]]) {
      const d = d0 + f * (d1 - d0), m = this.d(i, d);
      g.v(q.x + q.bx * m - ox * 0.06, this.yAt(i, d) - 0.08 + t * (h + 0.08), q.z + q.bz * m - oz * 0.06, ox, 0.2 + t * 0.5, oz, m / 2.4, (t * h) / 1.2, c.layer, 0.25 + 0.5 * t);
    }
    g.grid(b, 2, 2);
    const keep = g.color; g.color = [keep[0] / 1.1, keep[1] / 1.1, keep[2] / 1.1];
    if (this.lod < 2) this.fin(name, i, d0 - 0.03, d1 + 0.03, this.hAt(i, 1, 1) * inward, { low: 0.25 });
    g.color = keep;
  }

  /** World point at a fraction between stations i and i+1. */
  at(i: number, along: number, d: number): V3 {
    const q = this.st[i], n = this.st[Math.min(i + 1, this.st.length - 1)], j = Math.min(i + 1, this.st.length - 1);
    const a = this.d(i, d), b = this.d(j, d), ya = this.yAt(i, d);
    return [q.x + q.bx * a + (n.x + n.bx * b - q.x - q.bx * a) * along, ya + (this.yAt(j, d) - ya) * along, q.z + q.bz * a + (n.z + n.bz * b - q.z - q.bz * a) * along];
  }

  /** Crossed, folded cards of one plant, lit as one volume that leans out of the bed. */
  plant(name: string, i: number, along: number, d: number, h: number, wide = 1, vis = 1, lift = 0) {
    const c = this.cells[name], g = this.g, q = this.st[i], [x, y0, z] = this.at(i, along, d), y = y0 - h * 0.1 + lift;
    const W = h * 1.1 * c.aspect * wide, a0 = this.r.range(0, TAU), flip = this.r.chance(0.5);
    const N = this.lod === 0 ? 3 : 2, cols = this.lod === 0 ? 3 : 2;
    const lean = this.front ? -0.7 : clamp((d / this.D - 0.5) * 1.6, -0.6, 0.6), lx = q.bx * lean, lz = q.bz * lean;
    for (let k = 0; k < N; k++) {
      const a = a0 + (k * Math.PI) / N, dx = Math.cos(a), dz = Math.sin(a), b = g.count, bow = (k % 2 ? 0.22 : -0.22) * W;
      for (let s = 0; s < cols; s++) for (let t = 0; t < 2; t++) {
        const f = s / (cols - 1), e = f - 0.5, u = c.rect[0] + (c.rect[2] - c.rect[0]) * (flip ? 1 - f : f), o = s === 1 && cols === 3 ? bow : 0;
        const px = dx * e * W - dz * o, pz = dz * e * W + dx * o;
        g.v(x + px, y + t * h * 1.1, z + pz, (px / W) * 2.2 + lx, 0.1 + t * 0.7, (pz / W) * 2.2 + lz, u, t ? c.rect[3] : c.rect[1], c.layer, (t ? 1 : lift > 0.2 ? 0.45 : 0.1) * vis);
      }
      g.grid(b, cols, 2);
    }
  }

  /** A rounded clipped mound. */
  mound(i: number, along: number, d: number, h: number, wide = 1.5) {
    const c = this.cells.t_top, g = this.g, [x, y, z] = this.at(i, along, d), b = g.count;
    const seg = [12, 8, 6][this.lod], rings = [5, 3, 2][this.lod], R = (h * wide) / 2, a0 = this.r.range(0, TAU), rep = Math.max(1, Math.round((TAU * R) / 2));
    for (let k = 0; k <= rings; k++) for (let s = 0; s <= seg; s++) {
      const e = -0.1 + (k / rings) * (Math.PI / 2 + 0.1), rr = Math.cos(e), hh = Math.sin(e), a = a0 + (s / seg) * TAU;
      const wob = 0.93 + 0.14 * noise((s % seg) * 0.6 + a0, k * 0.5), cx = Math.cos(a), cz = Math.sin(a);
      g.v(x + cx * R * rr * wob, y + hh * h, z + cz * R * rr * wob, cx * rr, hh + 0.1, cz * rr, (s / seg) * rep, (e * h) / 1.0, c.layer, 0.15 + 0.85 * clamp(hh * 1.2, 0, 1));
    }
    g.grid(b, rings + 1, seg + 1);
  }

  /** Flat ground strip. */
  floor(name: string, d0: number, d1: number, metres: number, vis: number, lift = 0.04) {
    const c = this.cells[name], g = this.g, b = g.count, cols = this.lod === 0 && d1 - d0 > 3 ? 4 : this.st.some((q) => q.lift) ? 4 : 2, keep = g.color;
    this.st.forEach((q, i) => {
      for (let j = 0; j < cols; j++) {
        const d = d0 + ((d1 - d0) * j) / (cols - 1), m = this.d(i, d), x = q.x + q.bx * m, z = q.z + q.bz * m;
        const n = 0.88 + 0.24 * noise(x * 0.18, z * 0.18);
        g.color = [keep[0] * n, keep[1] * n, keep[2] * n * 0.98];
        g.v(x, this.yAt(i, d) + lift, z, 0, 1, 0, x / (metres * 2), z / metres, c.layer, vis);
      }
    });
    g.color = keep;
    g.grid(b, this.st.length, cols);
  }

  /** Index of the drift at a distance along the line; drifts are 3–8 m and agree across levels. */
  drift(s: number, row: number, n: number) {
    const w = s + (noise(s * 0.11, this.seed + row) - 0.5) * 5;
    return Math.floor(hash(Math.floor(w / 5.5), this.seed + row * 3.1) * n) % n;
  }
  /** Lay a row as consecutive drifts. */
  drifts(d: number, k: number, row: number, kinds: Kind[], wobble: number, face = -1) {
    const at = (i: number) => d + (noise(this.st[i].s * 0.25, this.seed + row * 7) - 0.5) * wobble;
    let i0 = 0;
    while (i0 < this.st.length - 1) {
      const id = this.drift((this.st[i0].s + this.st[i0 + 1].s) / 2, row, kinds.length);
      let i1 = i0 + 1;
      while (i1 < this.st.length - 1 && this.drift((this.st[i1].s + this.st[i1 + 1].s) / 2, row, kinds.length) === id) i1++;
      const Q = kinds[id];
      this.tone(Q.strip === 's_fine' ? ONE : Q.tint, 0.94 + 0.12 * hash(Math.floor(this.st[i0].s / 5.5), row));
      this.sheet(Q.strip, at, k * Q.k, { from: i0, to: i1, lean: 0.3, bulge: 0.14, low: 0.12, phase: id * 0.37 + row * 0.21, lump: 0.15, face });
      i0 = i1;
    }
  }
  /** Scatter overlapping plants through the piece. `grow` scales height from front to back. */
  plants(d0: number, d1: number, perM2: number, k: number, kinds: Kind[], wide = 1, grow = 0.15, row = 0) {
    // Very deep beds thin out, so one bed cannot take the whole budget.
    const dens = perM2 * Math.min(1, 5 / Math.max(1, d1 - d0));
    for (let i = 0; i < this.st.length - 1; i++) {
      const seg = this.st[i + 1].s - this.st[i].s, want = seg * (d1 - d0) * dens;
      for (let n = Math.floor(want + this.r.next()); n > 0; n--) {
        const t = this.r.next(), f = this.r.next(), s = this.st[i].s + t * seg, Q = kinds[this.drift(s, row + Math.floor(f * 2), kinds.length)];
        this.tone(Q === RED ? PLUM : Q === BURGUNDY ? ONE : Q.tint, this.r.range(0.88, 1.12));
        this.plant(Q.plant, i, t, d0 + (d1 - d0) * f, this.H * k * Q.k * (1 + grow * (f - 0.5)) * (0.85 + 0.3 * this.swell(s)) * this.r.range(0.92, 1.08), wide);
      }
    }
  }
  /** Visit fixed spots every `gap` metres, the same at every level. */
  spots(gap: number, salt: number, each: (i: number, along: number, r: number) => void) {
    const s0 = this.st[0].s, s1 = this.st[this.st.length - 1].s;
    for (let n = Math.floor(s0 / gap); n * gap < s1; n++) {
      const s = (n + 0.2 + 0.6 * hash(n, this.seed + salt)) * gap;
      if (s < s0 || s >= s1) continue;
      let i = 0; while (i < this.st.length - 2 && this.st[i + 1].s <= s) i++;
      each(i, (s - this.st[i].s) / (this.st[i + 1].s - this.st[i].s || 1), hash(n, this.seed + salt + 50));
    }
  }
}

/** Append one section's geometry at a level of detail. */
export function buildSection(g: KitGeo, cells: Record<string, KitCell>, sec: Section, lod: Lod) {
  const { run } = sec, B = new Builder(g, cells, sec, lod, new Rng(`${run.seed}:${sec.i0}:${lod}`)), D = run.depth, last = B.st.length - 1;
  const ends = (f: (i: number) => void) => { if (sec.first) f(0); if (sec.last) f(last); };
  /** A continuous loose mass: dark core, rows of strips and overlapping clumps. */
  const mass = (d0: number, d1: number, k: number, kinds: Kind[], tile: string, grow: number, dens: number) => {
    const W = d1 - d0, inset = Math.min(0.25, W * 0.18);
    B.tone(kinds[0] === RED && kinds[1] === RED ? WINE : ONE, lod === 2 ? 1.05 : 0.9);
    const hide = lod === 2 ? 0 : Math.min(0.35, W * 0.2);
    B.body(tile, d0 + hide, d1 - hide, k * [0.42, 0.55, 0.75][lod], { vis: [0.3, 0.45, 0.85][lod], lump: 0.3, rise: grow, metres: 1.5 });
    const rows = lod === 2 ? 1 : lod === 1 ? clamp(Math.round(W / 1.6), 2, 3) : clamp(Math.round(W / 1.0), 2, 5);
    for (let i = 0; i < rows; i++) {
      const f = rows === 1 ? 0.35 : i / (rows - 1);
      B.drifts(d0 + inset + (W - 2 * inset) * f, k * (lod === 0 ? 0.8 : 0.92) * (1 + grow * (f - 0.5)), i % 2, kinds, Math.min(0.5, W * 0.25), rows > 1 && i === rows - 1 && !B.front ? 1 : -1);
    }
    if (lod === 0) B.plants(d0 + inset, d1 - inset, dens * 1.6, k, kinds, 1.15, grow);
    else if (lod === 1) B.plants(d0 + inset, d1 - inset, dens * 1.1, k, kinds, 1.35, grow);
    else B.plants(d0 + inset, d1 - inset, dens * 0.2, k, kinds, 1.7, grow);
    ends((i) => {
      if (lod === 2) { B.tone(kinds[0].tint); B.fin(kinds[0].strip, i, d0, d1, B.hAt(i, k * 0.9, 1), { round: true }); return; }
      const n = Math.max(1, Math.round(W / 0.7));
      for (let j = 0; j < n; j++) { const f = (j + 0.5) / n, Q = kinds[B.drift(B.st[i].s, Math.floor(f * 2), kinds.length)]; B.tone(Q === RED ? PLUM : Q === BURGUNDY ? ONE : Q.tint); B.plant(Q.plant, i, 0, d0 + W * f, B.H * k * Q.k * 0.9 * (1 + grow * (f - 0.5)), 1.2); }
    });
  };

  /** Scattered plants at a level's usual spacing. */
  const scatter = (d0: number, d1: number, per: number, k: number, kinds: Kind[], wide = 1.15, grow = 0.15) =>
    B.plants(d0, d1, per * [1.6, 1.1, 0.25][lod], k, kinds, wide * [1, 1.15, 1.4][lod], grow);
  /** Small groups of one accent plant. */
  const clumps = (name: string, gap: number, salt: number, f0: number, f1: number, h: number, tint: V3 = ONE) => B.spots(gap, salt, (i, t, r) => {
    B.tone(tint, 0.95 + 0.15 * r);
    for (let j = 0; j < (lod === 2 ? 1 : 3); j++) B.plant(name, i, t + j * 0.4, D * (f0 + (f1 - f0) * r) + (j % 2) * 0.3, h * (j ? 0.85 : 1), 1.1);
  });
  /** A low carpet of strappy plants: a covered core under many overlapping tufts, with few long rows. */
  const carpet = (kinds: Kind[], per: number) => {
    if (lod === 2 || D < 1.6) { mass(0, D, 1, kinds, 't_cover', 0.1, per); return; }
    B.tone(kinds[0].tint, 0.95); B.body('t_cover', 0.1, D - 0.1, 0.6, { vis: 0.7, lump: 0.2, metres: 1.2 });
    B.drifts(0.15, 0.85, 0, kinds, 0.3);
    B.drifts(D * 0.55, 0.95, 1, kinds, 0.8);
    scatter(0.2, D - 0.2, per, 1.05, kinds, 1.3, 0.1);
  };
  const garden = (st: Garden) => {
    B.front = true;
    const H = run.height, e = Math.min(0.3, D * 0.2);
    switch (st) {
      case 'lily': mass(0, D, 1, LILY, 't_cover', 0.2, 2.6); clumps('b_red', 3.5, 3, 0.35, 0.75, H * 1.2, PLUM); break;
      case 'crinum': mass(0, D, 1, CRINUM, 't_cover', 0.1, 3); break;
      case 'liriope': carpet(LIRIOPE, 2.6); break;
      case 'dianella': carpet(DIANELLA, 2.4); break;
      case 'reeds': mass(0, D, 1, REEDS, 't_cover', 0.3, 2.2); break;
      case 'tufts':
        // Separate clumps with ground showing between.
        B.spots(0.8, 4, (i, t, r) => { B.tone([1.1, 1.08, 0.95], 0.9 + 0.2 * r); B.plant(r < 0.6 ? 'b_tuft' : 'b_pandan', i, t, D * (0.3 + 0.4 * ((r * 5) % 1)), H * (1.0 + 0.4 * r), 1.3); });
        break;
      case 'bromeliad':
        // Drifts of rosettes and upright blades over bare soil.
        B.tone(ONE, 0.75); B.floor('t_soil', 0, D, 1.3, 0.8, 0.06);
        B.spots(1.2, 5, (i, t, r) => {
          const n = lod === 2 ? 1 : 4, blade = r > 0.65;
          for (let j = 0; j < n; j++) {
            B.tone(blade ? [1.15, 1.15, 0.9] : j % 2 ? [1.4, 1.0, 0.85] : [1.3, 1.2, 0.9]);
            B.plant(blade ? 'b_galangal' : 'b_lime', i, t + j * 0.3, D * (0.25 + 0.5 * ((r * 3 + j * 0.37) % 1)), H * (blade ? 1.5 : 0.9), blade ? 0.7 : 1.4);
          }
        });
        break;
      case 'dracaena': {
        // A tall mass built from stacked clumps, so leaves keep their size.
        const tiers = Math.max(1, Math.round(H / 0.9)), th = H / tiers;
        if (tiers === 1 || lod === 2) { mass(0, D, 1, DRACAENA, 't_leaf', 0.1, 2.4); break; }
        const inset = Math.min(0.6, D * 0.2);
        B.tone([1.15, 1.1, 0.9], 0.8); B.body('t_leaf', inset * 0.7, D - inset * 0.7, 0.65, { vis: 0.4, lump: 0.3, metres: 1.5 });
        const rows = clamp(Math.round(D / 1.3), 2, 3), step = lod === 0 ? 0.8 : 1.3;
        for (let k = 0; k < tiers; k++) for (let r = 0; r < rows; r++) B.spots(step, 20 + k * 5 + r, (i, t, q) => {
          const top = 0.78 + 0.4 * B.swell(B.st[i].s), j = (q * 7.3) % 1, f = r / (rows - 1);
          // The front sits lower than the middle, which rounds the mass off.
          const lift = Math.max(0, (k + (j - 0.5) * 0.7) * th * 0.9 * top * (0.8 + 0.25 * Math.sin(f * Math.PI)));
          B.tone(q < 0.6 ? LIME : [1.25, 1.25, 0.95], 0.88 + 0.24 * j);
          B.plant(q < 0.6 ? 'b_pandan' : 'b_loose', i, t, inset * 0.8 + (D - 1.6 * inset) * f + (j - 0.5) * 0.5, Math.min(1.3, th * 1.4) * (lod ? 1.2 : 1), 1.1, 0.7 + (0.3 * (k + 1)) / tiers, lift);
        });
        break;
      }
      case 'understorey':
        B.tone(ONE, 0.75); B.floor('t_soil', 0, D, 1.3, 0.7);
        mass(e, D - e, 0.8, FERN, 't_leaf', 0.25, 2.2);
        clumps('b_wine', 3, 6, 0.1, 0.6, H * 1.35);
        break;
      case 'fernbed': mass(0, D, 1, FERN, 't_leaf', 0.3, 2.2); break;
      case 'goldedge': {
        const E = Math.min(0.8, D * 0.25);
        mass(0, E + 0.3, 0.6, [K('s_edge', 'b_lime', 1), K('s_fine', 'b_loose', 1, [1.3, 1.22, 0.85])], 't_top', 0.1, 3);
        mass(E, D, 1, FERN, 't_leaf', 0.35, 2.4);
        break;
      }
      case 'flowering': mass(0, D, 1, [K('s_loose', 'b_gold', 1), K('s_leafy', 'b_gold', 1), SHRUB[0]], 't_leaf', 0.2, 2.8); break;
      case 'blossom': {
        const E = D * 0.4;
        B.tone(ONE, 0.75); B.floor('t_soil', 0, D, 1.3, 0.8);
        scatter(0.2, E + 0.2, 3, 0.45, [BURGUNDY, LIRIOPE[0], BURGUNDY], 1.4);
        mass(E, D, 1, [K('s_loose', 'b_bloom', 1.05), K('s_leafy', 'b_bloom', 1), K('s_loose', 'b_loose', 0.95)], 't_leaf', 0.15, 2.4);
        break;
      }
      default: { const never: never = st; throw new Error(`unknown planting ${never}`); }
    }
  };
  const st = run.style;
  if (st !== '' && st !== 'red' && st !== 'gold' && st !== 'strap' && st !== 'fern' && st !== 'plain') { garden(st); g.color = ONE; return; }

  switch (run.form) {
    case 'clipped-hedge': {
      const T = run.style === 'red' ? WINE : run.style === 'gold' ? FINE.tint : ONE;
      B.tone(T, 1.15);
      B.body('t_top', 0, D, 0.98, { square: true, vis: 1, lump: 0.02, metres: 1.2 });
      B.tone(T);
      if (lod < 2) {
        B.sheet('s_clip', 0.01, 1.0, { lean: 0.14, bulge: 0.03, taper: 1, low: 0.2, high: 0.9, up: 0.5 });
        B.sheet('s_clip', D - 0.01, 1.0, { face: 1, lean: 0.14, bulge: 0.03, taper: 1, low: 0.2, high: 0.9, up: 0.5, phase: 0.5 });
      }
      ends((i) => { B.tone(T, 1.1); B.cap(i, 's_clip', 't_top', 0, D, 1.0, 0.98); });
      break;
    }
    case 'loose-shrubs': {
      mass(0, D, 1, run.style === 'red' ? [RED, RED, RED, STRAP[1]] : run.style === 'strap' ? [...STRAP, SHRUB[0]] : [...SHRUB, FINE], 't_leaf', 0.1, 2.4);
      break;
    }
    case 'mixed-bed': {
      const E = D * 0.4;
      B.tone(ONE, 0.9); B.floor('t_cover', 0, D, 1.8, 0.5);
      mass(0, E + 0.4, 0.6, LOW, 't_cover', 0.2, 3.2);
      mass(E, D, 1, run.style === 'red' ? [RED, SHRUB[0], RED, STRAP[1], SHRUB[2]] : [...SHRUB.slice(0, 3), GARDEN[1], FINE, STRAP[1]], 't_leaf', 0.15, 2.2);
      break;
    }
    case 'garden-bed': {
      // Tiers rising from the path: a low edge, ferns and ground cover, leafy shrubs, then taller broad leaves at the back.
      const E = Math.min(0.7, D * 0.2), gold = !run.style, silver = run.style === 'plain', edge = gold ? 's_edge' : 's_leafy';
      B.front = true;
      const front = silver ? SILVER : gold ? LOW : FERN_LOW, mid = gold ? GARDEN : [...FERNS, FINE], back = gold ? GARDEN : TALL;
      let d0 = 0;
      if (gold || silver) {
        B.tone(gold ? [1.3, 1.25, 1.0] : [1.0, 0.98, 1.25]);
        B.body('t_top', 0, E + 0.15, 0.26, { vis: 0.8, lump: 0.15, metres: 1.2 });
        B.tone(silver ? [0.95, 0.95, 1.3] : ONE);
        B.sheet(edge, 0.05, 0.38, { lean: 0.3, bulge: 0.1, low: 0.3, lump: 0.15 });
        if (lod === 0) for (let i = 0; i < last; i++) for (const k of [0.2, 0.7]) B.fin(edge, i, 0.05, E, B.hAt(i, 0.4, 1), { inset: k * (B.st[i + 1].s - B.st[i].s) * B.dir, round: true });
        d0 = E * 0.8;
      }
      const W = D - d0;
      if (W < 2.2 || lod === 2) mass(d0, D, 1, [...mid, ...back.slice(0, 2)], 't_cover', W < 2.2 ? 0.6 : 0.8, 2.8);
      else {
        const d1 = d0 + W * 0.32, d2 = d0 + W * 0.66;
        // The tiers overlap and the back ones are partly hidden, so each holds fewer plants than a lone mass.
        const thin = Math.min(1, 5 / W);
        mass(d0, d1 + 0.5, 0.5, front, 't_cover', 0.25, 3.2 * thin);
        mass(d1, d2 + 0.5, 0.85, mid, 't_leaf', 0.2, 2.2 * thin);
        mass(d2, D, 1.2, back, 't_leaf', 0.15, 1.6 * thin);
      }
      if (run.bloom) clumps(run.bloom, 9, 8, 0.3, 0.55, Math.min(0.8, run.height * 0.8));
      // Clumps that break the skyline of the back tier, only where the bed has its full height.
      if (run.height >= 0.8 && D > 2.5) B.spots(4.5, 1, (i, t, r) => {
        const name = r < 0.35 ? 'b_palm' : r < 0.65 ? 'b_galangal' : r < 0.85 ? 'b_heart' : 'b_pandan';
        B.tone(r < 0.35 ? [1.15, 1.15, 1.05] : ONE, 0.95 + 0.15 * r);
        const n = lod === 2 ? 1 : 2 + (r > 0.5 ? 1 : 0);
        for (let j = 0; j < n; j++) B.plant(name, i, t + j * 0.45, D * (0.78 + 0.08 * (j % 2)), Math.min(1.7, run.height * (j ? 1.2 : 1.4)), 1.05);
        if (gold && r > 0.6) { B.tone(PLUM); for (let j = 0; j < (lod === 2 ? 1 : 3); j++) B.plant('b_red', i, t + 1.5 + j * 0.4, D * 0.4, run.height); }
      });
      break;
    }
    case 'clipped-mounds': {
      B.tone(ONE, 1.0); B.floor('t_cover', 0, D, 1.8, 0.7);
      if (lod < 2) B.plants(0.2, D - 0.2, lod === 0 ? 1.6 : 0.6, 0.4, LOW, 1.4);
      const rows = clamp(Math.round(D / 1.8), 1, 4);
      for (let r = 0; r < rows; r++) B.spots(1.7, 10 + r, (i, t, q) => {
        B.tone(q < 0.5 ? [1.5, 1.45, 0.9] : [1.15, 1.15, 1.1]);
        B.mound(i, t, (D * (r + 0.5)) / rows, run.height * (0.8 + 0.3 * ((q * 7) % 1)), Math.min(1.7, (D / rows) / run.height + 0.3));
      });
      break;
    }
    case 'grass': {
      B.tone(ONE, 1.15);
      B.floor('t_lawn', 0, D, 2.2, 1);
      break;
    }
    default: { const never: never = run.form; throw new Error(`unknown bed form ${never}`); }
  }
  g.color = ONE;
}
