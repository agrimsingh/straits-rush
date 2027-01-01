// Ribbon facade of 21 Collyer Quay: paired panes between dark column modules, two-row cladding bands,
// and the floor-by-floor night occupancy read from photographs taken across the bay.
import type { HeroFrame, HeroMesh, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import type {} from '../../reflections';
import type { Vec2, Vec3 } from '../../../core/types';
import { at, extrude, hash, SIDES } from './kit';
import type { Lod, Run } from './kit';
import { LETTERS } from './letters';
import { H } from './look';

export const TUNE = {
  /** Brightness of a fully lit office bay. */
  lit: 1.15,
  /** Night ambient on the cladding. */
  wash: 0.0045,
  /** Extra night light on cladding beside lit bays. */
  spill: 0.3,
  clad: '#c2e0d8',
  glass: '#78989c',
  reflect: 0.5,
  /** Share of the storey given to cladding. */
  band: 0.54,
  /** Share of each bay taken by the column module. */
  col: 0.26,
  /** Daylight fill on the shaded faces. */
  east: 0.4,
  north: 0.04,
  blinds: 1.1,
  sign: 2.6,
  gap: '#4c6266',
  joint: 0.5,
  see: 1.3,
  gain: 1.3,
  falloff: 0.8,
};
if (process.env.CQT) Object.assign(TUNE, JSON.parse(process.env.CQT));

const SOUTH = 0, EAST = 1, NORTH = 2;
const REC = 0.12;

/** One character per bay, left to right seen from outside, top floor first. 0 dark .. 9 fully lit. */
const NORTH_NIGHT = [
  '0000000000', '7998868856', '9998001115', '7899999999',
  '0111111216', '0162111111', '8999988895', '9999899898',
  '6999999998', '0112101110', '1111156554', '8999988898',
  '9899899998', '8999899989', '6898988988', '7788877887',
];
const EAST_NIGHT = [
  '000000', '112346', '023457', '223567',
  '000011', '011122', '234677', '456778',
  '345677', '001110', '112234', '566778',
  '455678', '344567', '223455', '334456',
];
const LEVEL = [0, 0.04, 0.08, 0.18, 0.3, 0.44, 0.6, 0.74, 0.88, 1];
const WARM = [2900, 3200, 3000, 3400, 2800];

const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 1e4) / 1e4;

/** Night level 0..1 of bay `k` of `n` on floor `fl` (0 lowest). */
function occupancy(fl: number, side: number, k: number, n: number): number {
  const row = H.floors - 1 - fl;
  const map = side === NORTH ? NORTH_NIGHT : side === EAST ? EAST_NIGHT : null;
  if (map) { const s = map[row]; return LEVEL[+s[Math.min(s.length - 1, Math.floor((k * s.length) / n))]]; }
  if (row === 0) return 0;
  const s = NORTH_NIGHT[row], avg = [...s].reduce((a, c) => a + +c, 0) / s.length / 9;
  const run = hash(fl, side * 10 + ((k + fl) >> 2), 71);
  return run < avg * 0.7 ? 0.55 + 0.4 * hash(fl, k, side) : run < avg ? 0.1 : 0;
}

const kelvinOf = (fl: number) => WARM[Math.floor(hash(fl >> 1, 3, 5) * WARM.length)];

/** Roller blinds by day: tenant stretches draw them together. */
function blinds(fl: number, side: number, k: number, n: number) {
  const u = k / n, row = H.floors - 1 - fl;
  let share = 0.3;
  if (side === NORTH) share = row < 6 ? (u < 0.45 ? 0.6 : 0.15) : row < 11 ? (u < 0.4 ? 0.45 : 0.25) : 0.35;
  else if (side === EAST) share = row < 5 ? 0.55 : row < 10 ? 0.25 : 0.4;
  const grp = hash(fl, side * 40 + (k >> 1), 41), own = hash(fl, side * 80 + k, 42);
  if (grp > share * TUNE.blinds) return own < 0.06 ? 0.5 : 0;
  return own < 0.15 ? 0 : r2(0.45 + 0.5 * hash(fl, side * 40 + (k >> 1), 43));
}

function bayWin(fl: number, side: number, k: number, n: number): HeroWindow {
  const o = occupancy(fl, side, k, n), r = hash(fl, side * 40 + (k >> 1), 11), v = hash(fl, side * 80 + k, 51);
  const room: HeroRoom = r < 0.7 ? 'office-open' : r < 0.9 ? 'office' : 'meeting';
  // Lit bays keep their blinds mostly up; an occasional one is half drawn.
  const blind = o > 0.15 ? (v < 0.1 ? 0.35 : 0) : blinds(fl, side, k, n);
  return { room, tint: TUNE.glass, lit: r2(o * TUNE.lit * (0.7 + 0.6 * v)), kelvin: kelvinOf(fl), blind, depth: room === 'office-open' ? 8 : 5, seed: 1000 + fl * 131 + side * 29 + k, reflect: TUNE.reflect };
}

const fill = (side: number) => (side === EAST ? TUNE.east : side === NORTH ? TUNE.north : 0.2);

const cladOf = (side: number, glow: number, o: Partial<HeroSurface> = {}): HeroSurface =>
  ({ mat: 'paint', tint: TUNE.clad, rough: 0.4, detail: 0, wear: 0, weather: 0.15, ao: 1.5, bounce: fill(side), glow: r4(glow), glowColor: '#f2f4f6', ...o });

/** Cladding under floor `fl`; light from the rooms above and below lifts it a little. */
function washAt(fl: number, side: number, n: number, k0 = 0, k1 = n) {
  let a = 0;
  for (let k = k0; k < k1; k++) a += occupancy(fl, side, k, n) + (fl > 0 ? occupancy(fl - 1, side, k, n) * 0.6 : 0);
  a /= Math.max(1, k1 - k0);
  return TUNE.wash * (1 + (Math.round(a * 3) / 3) * TUNE.spill);
}
const edgeOf = (side: number, tint: string) => cladOf(side, TUNE.wash * 0.6, { tint });
const GAP = TUNE.gap;
const colOf = (side: number): HeroSurface => ({ mat: 'paint', tint: GAP, rough: 0.35, detail: 0, wear: 0, weather: 0, bounce: fill(side) });
const MULL: HeroSurface = { mat: 'paint', tint: '#6c7e80', rough: 0.45, detail: 0, wear: 0 };

/** Bays across a face on a 3.6 m module. */
function bays(len: number) {
  const n = Math.max(1, Math.round(len / 3.6));
  return { n, p: len / n };
}

/** Cladding quad whose UVs line the panel joints up with the bays. */
function panel(m: HeroMesh, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d = 0) {
  m.quad(at(f, s0, h0, d), at(f, s1, h0, d), at(f, s1, h1, d), at(f, s0, h1, d), [s0, 0]);
}

/** All cladding of one face, emitted before any glazing so it claims the shared light samples. */
export function sideClad(m: HeroMesh, lod: Lod, r: Run, y0: number) {
  const f = r.f, { n, p } = bays(f.len), side = r.i, bh = H.storey * TUNE.band;
  const segs = lod === 2 ? 1 : Math.ceil(n / 3);
  const joints: [number, number, number, number] = [r4(p / 2), r4(bh / 2), 0.05, TUNE.joint];
  for (let fl = 0; fl < H.floors; fl++) {
    const h0 = y0 + fl * H.storey;
    for (let s = 0; s < segs; s++) {
      const k0 = Math.floor((s * n) / segs), k1 = Math.floor(((s + 1) * n) / segs);
      m.use(cladOf(side, washAt(fl, side, n, k0, k1), { joints }));
      panel(m, f, k0 * p, h0, k1 * p, h0 + bh);
    }
  }
}

export function sideGlass(m: HeroMesh, lod: Lod, r: Run, y0: number) {
  const f = r.f, L = f.len, { n, p } = bays(L), side = r.i, front = side === EAST || side === NORTH;
  const bh = H.storey * TUNE.band, rec = lod === 0 ? REC : 0;
  for (let fl = 0; fl < H.floors; fl++) {
    const h0 = y0 + fl * H.storey, hs = h0 + bh, h1 = h0 + H.storey;
    if (lod === 2) {
      // Runs of bays with like occupancy.
      for (let k = 0; k < n;) {
        const o = occupancy(fl, side, k, n); let e = k + 1;
        while (e < n && Math.abs(occupancy(fl, side, e, n) - o) < 0.2 && e - k < 5) e++;
        let avg = 0; for (let i = k; i < e; i++) avg += occupancy(fl, side, i, n); avg /= e - k;
        const t = bayWin(fl, side, k, n);
        m.pane(f, k * p, hs, e * p, h1, 0, { ...t, room: 'office-open', lit: r2(avg * TUNE.lit * 1.2), blind: avg > 0.3 ? 0 : 0.3,
          cell: [p, h1 - hs], litShare: 1, frame: [TUNE.col, 0], frameColor: GAP, bars: [2, 1] });
        k = e;
      }
      continue;
    }
    if (lod === 0) {
      m.use(edgeOf(side, '#b4c8c4')); extrude(m, f, 0, L, [[0, hs], [-rec, hs]]);
      m.use(edgeOf(side, '#8a9c9a')); extrude(m, f, 0, L, [[-rec, h0], [0, h0]]);
    }
    const g = (p * TUNE.col) / 2;
    for (let k = 0; k < n; k++) {
      const s0 = k * p, sm = s0 + p / 2, t = bayWin(fl, side, k, n), u = (k & 1) * 0.5;
      m.use(colOf(side));
      m.rect(f, k ? s0 - g : 0, hs, s0 + g, h1, -rec);
      if (k === n - 1) m.rect(f, L - g, hs, L, h1, -rec);
      if (t.lit > 0.2 && (front || lod === 0)) {
        // Each pane of the pair shows its own stretch of the room.
        const v = hash(fl, side * 80 + k, 61), w = hash(fl, side * 80 + k, 62);
        const a = v < 0.5 ? 0.55 + 0.5 * w : 1.15, b = v < 0.5 ? 1.15 : 0.55 + 0.5 * w;
        const seed = 1000 + fl * 131 + side * 29 + (k >> 1) * 2;
        m.pane(f, s0 + g, hs, sm, h1, -rec, { ...t, seed, lit: r2(t.lit * a), crop: [u, 0, u + 0.25, 1] });
        m.pane(f, sm, hs, s0 + p - g, h1, -rec, { ...t, seed, lit: r2(t.lit * b), crop: [u + 0.25, 0, u + 0.5, 1] });
      } else m.pane(f, s0 + g, hs, s0 + p - g, h1, -rec, { ...t, bars: [2, 1], frameColor: GAP });
      if (lod === 0 && front) {
        m.use(MULL); m.box(f, sm - 0.03, hs, -rec, sm + 0.03, h1, -rec + 0.05, SIDES.front | SIDES.left | SIDES.right);
      }
    }
  }
}

const arcSide = (r: Run) => (r.i === 2 || r.i === 3 ? NORTH : r.i === 1 ? EAST : SOUTH);

/** Smooth band around a corner with UVs starting at its foot. */
function arcBand(m: HeroMesh, r: Run, h0: number, h1: number, d: number) {
  const i = m.uv.length;
  r.path.band(m, h0, h1, d);
  for (let j = i + 1; j < m.uv.length; j += 2) m.uv[j] -= h0;
}

export function arcClad(m: HeroMesh, r: Run, y0: number) {
  const bh = H.storey * TUNE.band, side = arcSide(r), k = r.i === 3 ? 9 : 0;
  for (let fl = 0; fl < H.floors; fl++) {
    const h0 = y0 + fl * H.storey;
    m.use(cladOf(side, washAt(fl, side, 10, k, k + 1), { joints: [0, r4(bh / 2), 0.05, TUNE.joint] }));
    arcBand(m, r, h0, h0 + bh, 0);
  }
}

export function arcGlass(m: HeroMesh, lod: Lod, r: Run, y0: number) {
  const p = r.path, bh = H.storey * TUNE.band, rec = lod === 0 ? REC : 0;
  const side = arcSide(r), k = r.i === 3 ? 9 : 0, segs = p.nodes.length - 1;
  for (let fl = 0; fl < H.floors; fl++) {
    const h0 = y0 + fl * H.storey, hs = h0 + bh, h1 = h0 + H.storey, t = bayWin(fl, side, k, 10);
    if (lod === 0) {
      m.use(edgeOf(side, '#b4c8c4')); p.sweep(m, [[0, hs], [-rec, hs]]);
      m.use(edgeOf(side, '#8a9c9a')); p.sweep(m, [[-rec, h0], [0, h0]]);
    }
    const st = segs >= 4 ? 2 : 1;
    for (let i = 0; i < segs; i += st) {
      const e = Math.min(segs, i + st), a = p.nodes[i].s, b = p.nodes[e].s;
      m.window(p.at(a, hs, -rec), p.at(b, hs, -rec), p.at(b, h1, -rec), p.at(a, h1, -rec),
        { ...t, lit: r2(t.lit * 0.8), blind: t.lit ? 0 : t.blind, crop: [0.2 + (0.6 * i) / segs, 0, 0.2 + (0.6 * e) / segs, 1] });
    }
  }
}

/** Crown cladding: three rows of panels on a 2 m grid, unlit apart from the spill of the signs. */
export function crown(m: HeroMesh, lod: Lod, runs: Run[], c0: number, c1: number, lip: number) {
  const row = r4((c1 - c0) / 3);
  for (const r of runs) {
    if (r.kind === 'side') {
      const n = Math.round(r.f.len / 2.0);
      m.use(cladOf(r.i, TUNE.wash, { joints: [r4(r.f.len / n), row, 0.05, TUNE.joint] }));
      panel(m, r.f, 0, c0, r.f.len, c1, lip);
    } else {
      m.use(cladOf(arcSide(r), TUNE.wash, { joints: [0, row, 0.05, TUNE.joint] }));
      if (lod < 2) arcBand(m, r, c0, c1, lip); else r.path.wall(m, c0, c1, lip);
    }
  }
}

/** The "wework" channel letters, `w` metres wide and centred on (s, h). */
export function letters(m: HeroMesh, lod: Lod, f: HeroFrame, s: number, h: number, w: number, d: number, glow = TUNE.sign) {
  const L = LETTERS[lod], k = w / 1000, x0 = s - w / 2, y0 = h - (L.h * k) / 2;
  const draw = (dx: number, dy: number, dd: number) => {
    const n: Vec3 = [f.n[0], 0, f.n[1]];
    // One face per letter keeps them out of the relief bake.
    L.e.forEach((end, j) => {
      const run = L.i.slice(j ? L.e[j - 1] : 0, end), lo = Math.min(...run), hi = Math.max(...run), pos: Vec3[] = [], uv: Vec2[] = [];
      for (let i = lo; i <= hi; i++) {
        const a = x0 + dx + L.p[i * 2] * k, b = y0 + dy + L.p[i * 2 + 1] * k;
        pos.push(at(f, a, b, dd)); uv.push([a, b]);
      }
      m.raw(pos, pos.map(() => n), uv, run.map((i) => i - lo));
    });
  };
  if (lod < 2) { m.use({ mat: 'paint', tint: '#46585a', rough: 0.6, detail: 0, wear: 0, weather: 0 }); draw(w * 0.01, -w * 0.014, d - 0.15); }
  m.use({ mat: 'emissive', tint: '#ffffff', rough: 0.6, glow, glowColor: '#f4f7ff', ao: 2, bounce: 1.6 });
  draw(0, 0, d);
}
