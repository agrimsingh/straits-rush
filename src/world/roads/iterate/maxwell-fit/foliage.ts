// Calmer foliage for dusk and finer-leaved planting on Cross Street.
import { TILES, type Tile } from '../maxwell-photo/atlas';
import { Geo, Rng, UP, add, mul, noise, norm, surf, type Surf, type V } from '../maxwell-photo/geo';
import { tune } from '../maxwell-photo/material';
import { discU } from '../maxwell-photo/props';
import { KINDS, sample, shrub, type BedKind, type Station } from '../maxwell-photo/plants';

/** Tallest stretch of the broad-leaf strip on one plant, in metres. The streetscape's own shrubs stretch it over about 1.6 m. */
let LEAF = 1.15;
/** Share of small-leaved shrubs among the broad-leaved ones. */
let MIX = 0.25;

/** Adjusts the shared foliage settings for one build and returns how to restore them. */
export function calmFoliage(deep: boolean): () => void {
  const was = Object.values(tune).map((u) => u.value.clone());
  const kinds = Object.fromEntries(Object.entries(KINDS).map(([k, v]) => [k, { ...v }])) as typeof KINDS;
  LEAF = deep ? 1.0 : 1.1;
  MIX = deep ? 0.35 : 0.25;
  discU.k = -1;
  // A little less light and colour; the shader holds back the brightest tips and lamp-lit patches.
  tune.cpC.value.set(deep ? 0.66 : 0.68, deep ? 0.28 : 0.3, deep ? 0.6 : 0.62, 0.1);
  tune.cpD.value.w = deep ? 1.15 : 0.95;
  const set = (k: BedKind, o: Partial<(typeof KINDS)[BedKind]>) => Object.assign(KINDS[k], o);
  // Softer shoulders and finer leaves on the clipped hedges.
  set('clip', { tint: [0.95, 1.0, 0.98], round: 0.4, relief: 0.07, swell: 0.09, scale: 1.3 });
  set('block', { tint: [0.98, 1.03, 0.95], round: 0.4, relief: 0.07, swell: 0.08, scale: 1.25 });
  set('ixora', { tint: [0.95, 1.0, 0.98], round: 0.45, relief: 0.08, scale: 1.3 });
  set('bloom', { tint: [1.02, 1.02, 0.98], scale: 1.3 });
  set('red', { scale: 1.35 });
  set('loose', { tint: [0.96, 1.0, 1.06], scale: 1.3, accent: 'ixora' });
  set('cover', { tint: [1.0, 0.98, 1.0], scale: 1.3 });
  set('mixed', { scale: 1.1 });
  set('broad', { clumps: ['leafy', 'leafy', 'loose'], scale: 0.85 });
  return () => {
    discU.k = 1;
    Object.values(tune).forEach((u, i) => u.value.copy(was[i]!));
    for (const k of Object.keys(kinds) as BedKind[]) KINDS[k] = kinds[k];
  };
}

const leaf = (tile: Tile, tone: number, tint: V = [1.02, 1.0, 1.04]): Surf => surf(tile, { leaf: 1, rough: 0.9, tint: mul(tint, tone) });
const aspect = TILES.broad[5] / TILES.broad[6];

/** One broad-leaved plant: a dome inside a flared drum of cut-out foliage, with leaves held near their real size. */
function plant(g: Geo, c: V, r: number, h: number, rng: Rng, tone: number, crests: number) {
  const seg = 7, ph = rng.f() * 6, u0 = rng.f() * 3;
  const T = Math.min(h, LEAF), rep = T * aspect * 1.1, du = (6.28 * r) / rep;
  const lump = (a: number) => 1 + 0.16 * Math.sin(a * 2 + ph) + 0.08 * Math.sin(a * 3 + ph * 2);
  const at = (a: number, rr: number, y: number): V => [c[0] + Math.cos(a) * rr, c[1] + y, c[2] + Math.sin(a) * rr];
  const body = h * 0.68;
  g.use(leaf('broad', tone * 0.92));
  g.grid(seg, 3, (i, j) => {
    const a = (i / seg) * Math.PI * 2 + ph, t = j / 3, el = -0.25 + t * 1.75;
    return [at(a, r * 0.92 * Math.cos(el) * lump(a), j ? body * (0.3 + 0.7 * Math.sin(el)) : -0.05), norm([Math.cos(a) * Math.cos(el), Math.sin(el) + 0.35, Math.sin(a) * Math.cos(el)]), u0 + (i / seg) * du, 0.08 + t * 0.62, 0.35 + 0.6 * t];
  });
  g.use(leaf('broad', tone));
  const drum = (y0: number, H: number, r0: number, r1: number, shift: number, ao: number) => g.grid(seg, 2, (i, j) => {
    const a = (i / seg) * Math.PI * 2 + ph + shift, t = j / 2;
    return [at(a, r * (r0 + (r1 - r0) * t) * lump(a), y0 + H * (0.1 + t)), norm([Math.cos(a), 0.3 + t * 0.8, Math.sin(a)]), u0 + shift + (i / seg) * du, 0.1 + t * 0.9, ao * (0.5 + 0.5 * t)];
  });
  drum(0, T, 0.78, 1.2, 0.4, 1);
  // Taller plants carry a second, narrower crown of leaves above the first.
  if (h > T * 1.08) drum(h - T, T, 0.52, 0.95, 1.4, 1);
  for (let k = 0; k < crests; k++) {
    const a = ph + k * 1.7, ax: V = [Math.cos(a), 0, Math.sin(a)], bow: V = [-ax[2] * 0.2 * r, 0, ax[0] * 0.2 * r], uu = rng.f() * 3;
    g.grid(2, 1, (i, j) => {
      const p = add(add(c, ax, (i - 1) * r * 0.95), bow, i === 1 ? 1 : 0);
      return [add(p, UP, h * 1.15 - (j ? 0 : T * 0.65)), norm(add(mul(ax, (i - 1) * 0.6), UP, 1)), uu + (i * r * 0.95) / rep, j ? 1 : 0.38, j ? 1 : 0.7];
    });
  }
}

/** A clump of broad-leaved shrubs: a taller plant with a shorter one beside it. */
export function clump(g: Geo, c: V, r: number, h: number, seed: number, tone = 1) {
  const rng = new Rng(seed);
  plant(g, c, r, h, rng, tone, 2);
  const a = rng.f() * 6.28;
  plant(g, [c[0] + Math.cos(a) * r * 0.6, c[1], c[2] + Math.sin(a) * r * 0.6], r * 0.7, h * rng.r(0.6, 0.75), rng, tone * 0.95, 0);
}

/** A bed of those clumps over a low continuous heart, with small-leaved shrubs among them. */
export function leafyBed(g: Geo, st: Station[], seed: number, far: boolean, tone = 1) {
  const d0 = st[0]!.d, d1 = st[st.length - 1]!.d, rng = new Rng(seed * 17 + 3);
  const topRep = TILES.topb[5] * 1.1, rep = LEAF * aspect * 1.1;
  const heart = far ? 0.75 : 0.55, inset = far ? 0.05 : 0.15;
  const nrm = (s: Station, k: number, up: number) => norm(add(mul(s.out, k), UP, up));
  const end = (s: Station) => Math.min(1, 0.65 + Math.min(s.d - d0, d1 - s.d) / 0.8);
  const shade = (d: number) => 1 + noise(d * 0.21 + seed, 3.3) * 0.16;
  g.use(leaf('broad', tone * (far ? 1 : 0.8)));
  for (const side of [0, 1]) g.grid(st.length - 1, 1, (i, j) => {
    const s = st[i]!, w = s.width * (side ? 1 - inset - j * 0.08 : inset + j * 0.08);
    return [s.at(w, j ? s.height * heart * end(s) : -0.05), nrm(s, side ? 1 : -1, 0.4), s.d / rep, j ? 0.7 : 0.05, j ? 0.85 : 0.35, shade(s.d)];
  });
  g.use(leaf('topb', tone * 0.85));
  g.grid(st.length - 1, 1, (i, j) => {
    const s = st[i]!, w = s.width * (j ? 0.92 - inset : inset + 0.08);
    return [s.at(w, s.height * heart * end(s)), nrm(s, j ? 0.3 : -0.3, 1), s.d / topRep, w / topRep, 0.85, shade(s.d)];
  });
  if (far) {
    g.use(leaf('broad', tone));
    for (const [w, k] of [[0.05, 0.9], [0.5, 1.1]] as const) g.grid(st.length - 1, 1, (i, j) => {
      const s = st[i]!; return [s.at(s.width * w, s.height * (j ? k : 0.1)), nrm(s, -1, 0.6), s.d / rep + w, j ? 1 : 0.1, j ? 1 : 0.5, shade(s.d)];
    });
    return;
  }
  const rows = st[0]!.width > 1.1 ? 2 : 1;
  for (let r = 0; r < rows; r++) for (let d = d0 + 0.3 + r * 0.35; d < d1 - 0.15;) {
    const s = sample(st, d), rad = Math.min(s.width * (rows > 1 ? 0.36 : 0.55), rng.r(0.45, 0.65));
    const w = rows > 1 ? s.width * (r ? 0.68 : 0.32) : s.width / 2;
    const p = s.at(w + rng.r(-0.1, 0.1), -0.03);
    // Heights swell and dip along the bed so its outline stays broken.
    const ht = s.height * rng.r(0.85, 1.15) * (r ? 1.15 : 0.95) * (1 + 0.15 * noise(d * 0.5, seed));
    const id = Math.floor(rng.f() * 1e6), k = tone * rng.r(0.88, 1.1), pick = rng.f();
    if (pick < MIX) shrub(g, p, rad, ht * 0.92, pick < MIX * 0.6 ? 'loose' : 'ixora', id, false, k);
    else plant(g, p, rad, ht * 1.08, rng, k, 2);
    d += rad * rng.r(1.15, 1.45);
  }
}

/** A lawn whose tone drifts between lush and worn growth, crowned slightly in the middle. */
export function lawn(g: Geo, st: Station[], y: number, s: Surf, rows = 4, wear = 1) {
  const was = g.drift;
  g.drift = (p) => {
    const a = noise(p[0] * 0.45, p[2] * 0.45), b = noise(p[0] * 1.3 + 7, p[2] * 1.3), dry = Math.max(0, a * 0.8 + b * 0.45 + 0.1) * wear;
    const k = 1 + b * 0.12;
    return [k * (1 + dry * 0.7), k * (1 - dry * 0.1), k * (1 - dry * 0.05)];
  };
  g.use(s).grid(st.length - 1, rows, (i, j) => {
    const q = st[i]!, t = j / rows, w = q.width * t;
    return [q.at(w, y + 0.03 * (1 - Math.abs(t * 2 - 1))), UP, q.d / 3, w / 3, 0.9 + 0.1 * t];
  });
  g.drift = was;
}
