import { at, LOCAL, type HeroFrame, type HeroRoom, type HeroSurface, type HeroWindow } from '../../api';
import { inset } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { ALL, bays, DARK, FLOORS, FRAME, frames, GLASS_H, GLASS_TINT, headAt, lamp, ledge, louvres, OUT, P2, PARAPET, rngOf, SHAFT0, SHELL, sillAt, slab, TOP, TOWER, type K } from './kit';
import { cladGrid, cladStone, LOOK, louvreSkin, plainStone } from './look';

/** Faces looking into the CBD; the others look over the river. */
const INLAND = [true, true, true, false, false, false];
const PLANT = new Set([18, 19]);
/** Plant louvres wrap the south and east sides and stop after the eastern bay of the north face. */
const hasPlant = (face: number, bay: number) => face < 4 || (face === 4 && bay === 0);
const PANES = 7, RECESS = LOOK.recess;
const LOUVRE: HeroSurface = { mat: 'louvre', tint: '#6a625b' };
const VOID: HeroSurface = { mat: 'concrete', tint: '#1c1b1a', ao: 0.4 };
const SIGNED = new Set([2, 4]);
const CAP: HeroSurface = { mat: 'paint', tint: '#2e2925', rough: 0.45, detail: 0, photo: 'fine' };
const WHITE: HeroSurface = { mat: 'paint', tint: '#e6ebf0', rough: 0.4, detail: 0, wear: 0, glow: 0.9, glowColor: '#eef3fa' };
const up = (fl: number) => fl / FLOORS;

interface Tenant { share: number; kelvin: number; level: number; room: HeroRoom; blinds: number }
const TENANTS: Tenant[] = (() => {
  const r = rngOf(1), out: Tenant[] = [];
  while (out.length < FLOORS) {
    const n = r.int(1, 3), on = r.chance(0.5);
    const t: Tenant = { share: on ? r.range(0.45, 0.85) : 0.04, kelvin: r.pick([3200, 3500, 3800, 4000, 4000, 4500]), level: r.range(0.7, 1), room: r.pick<HeroRoom>(['office', 'office-open', 'office-open']), blinds: r.range(0.3, 1.7) };
    for (let i = 0; i < n; i++) out.push(t);
  }
  return out;
})();

function room(floor: number, face: number, bay: number): HeroWindow {
  const t = TENANTS[floor], r = rngOf(floor * 1000 + face * 100 + bay * 10);
  // Long runs of lit rooms along a tenant floor.
  const cluster = rngOf(floor * 1000 + face * 100 + 50 + Math.floor(bay / 2)).next();
  const on = cluster * 0.7 + r.next() * 0.3 < t.share;
  return {
    room: t.room, tint: GLASS_TINT, reflect: 0.55, depth: 6, photo: INLAND[face] ? 'cbd' : 'office',
    lit: on ? +(t.level * r.range(0.7, 1)).toFixed(2) : 0,
    kelvin: t.kelvin + r.int(-1, 1) * 150,
    blind: 0,
    seed: floor * 97 + face * 13 + bay * 3,
  };
}

type Run = [number, number, number];

/** Runs of neighbouring panes that share a blind height: [first pane, end pane, drop]. Each bay follows one room's setting. */
function runs(floor: number, face: number, bay: number): Run[] {
  if (LOOK.fineBlinds) return fineRuns(floor, face, bay);
  const r = rngOf(floor * 977 + face * 131 + bay * 17 + 3), row = rngOf(floor * 613 + face * 71 + 9);
  const p = Math.min(0.85, LOOK.blinds * (0.5 + 0.5 * TENANTS[floor].blinds));
  const lvl = row.chance(0.6) ? 0.9 : +row.range(0.5, 0.7).toFixed(2);
  const u = row.next() * 0.35 + r.next() * 0.65;
  if (u < p * 0.8) return [[0, PANES, lvl]];
  if (u < p * 1.2) { const c = r.int(3, 4); return r.chance(0.5) ? [[0, c, lvl], [c, PANES, 0]] : [[0, c, 0], [c, PANES, lvl]]; }
  return [[0, PANES, 0]];
}

/** Blinds set pane group by pane group, as measured on the north and west faces: whole floors mostly drawn or open, with short odd runs. */
function fineRuns(floor: number, face: number, bay: number): Run[] {
  const r = rngOf(floor * 977 + face * 131 + bay * 17 + 5), row = rngOf(floor * 613 + face * 71 + 11);
  const p = Math.min(0.9, LOOK.blinds * (0.6 + 0.4 * TENANTS[floor].blinds) * row.range(0.45, 1.55));
  const base = row.chance(0.45) ? 0.95 : +row.range(0.55, 0.8).toFixed(2);
  const u = r.next();
  if (u < p * 0.45) return [[0, PANES, base]];
  if (u > 1 - (1 - p) * 0.45) return [[0, PANES, 0]];
  const out: Run[] = [], drawn = r.chance(p);
  let s = 0, on = drawn;
  while (s < PANES) {
    const e = Math.min(PANES, s + r.int(1, 4)), end = PANES - e < 1 ? PANES : e;
    const l = on ? +Math.min(0.95, Math.max(0.35, base + r.range(-0.2, 0.15))).toFixed(2) : r.chance(0.3) ? 0.2 : 0;
    out.push([s, end, l]); s = end; on = r.chance(0.7) ? !on : on;
  }
  return out;
}

function glaze(k: K, f: HeroFrame, a: number, b: number, h0: number, h1: number, d: number, fl: number, i: number, bi: number) {
  const W = room(fl, i, bi), pw = (b - a) / PANES, R = runs(fl, i, bi);
  if (k.lod === 2) {
    // Two halves keep some of the blind pattern inside the triangle budget.
    const cover = (p0: number, p1: number) => R.reduce((s, [p, q, l]) => s + (Math.max(0, Math.min(q, p1) - Math.max(p, p0)) * l) / (p1 - p0), 0);
    const c0 = cover(0, 4), c1 = cover(4, 7);
    const part = (p0: number, p1: number, c: number) => k.m.pane(f, a + p0 * pw, h0, a + p1 * pw, h1, d, { ...W, blind: +c.toFixed(2), crop: [p0 / PANES, 0, p1 / PANES, 1], frame: [0.03, 0.06], frameColor: '#2e2925' });
    if (Math.abs(c0 - c1) > 0.6) { part(0, 4, c0); part(4, 7, c1); } else part(0, 7, cover(0, 7));
    return;
  }
  for (const [p, q, l] of R) k.m.pane(f, a + p * pw, h0, a + q * pw, h1, d, { ...W, blind: l, crop: [p / PANES, 0, q / PANES, 1] });
}

export function tower(k: K) {
  const { m, lod, g } = k, F = frames(TOWER);
  F.forEach((f, i) => {
    const B = bays(f, i);
    shaft(k, f, i, B);
    crown(k, f, i, B);
  });
  roof(k);
  // Backing so no gap between faces shows sky.
  if (lod === 0) { m.use(VOID); m.prism(inset(TOWER, RECESS + 0.3), g + SHAFT0, g + PARAPET - 2.5, false); }
}

/** Reveals and frames of one storey of one bay. */
function bayModule({ m }: K, w: number, h1: number) {
  return m.module(`bay-${w.toFixed(2)}-${h1}`, (q) => {
    const f = LOCAL, pw = w / PANES, P = (s: number, h: number, d: number) => at(f, s, h, d);
    q.use(plainStone(0.4, 0.95));
    q.box(f, -0.1, 0, -RECESS, 0, h1, 0, 8); q.box(f, w, 0, -RECESS, w + 0.1, h1, 0, 4);
    q.box(f, 0, h1, -RECESS, w, h1 + 0.1, 0, 32);
    q.quad(P(0, 0, 0), P(w, 0, 0), P(w, 0, -RECESS), P(0, 0, -RECESS));
    q.use(CAP);
    for (let p = 1; p < PANES; p++) q.box(f, p * pw - 0.04, 0, -RECESS, p * pw + 0.04, h1, -RECESS + 0.05, SHELL);
  });
}

function shaft(k: K, f: HeroFrame, i: number, B: Vec2[]) {
  const { m, g, lod } = k, y0 = g + SHAFT0, y1 = g + headAt(FLOORS - 1);
  const t = (h: number) => (h - y0) / (y1 - y0), d = lod === 0 ? -RECESS : lod === 1 ? -RECESS * 0.85 : 0.12;
  const cuts = [0, ...B.flat(), f.len];
  for (let c = 0; c < cuts.length; c += 2) {
    if (lod === 2) cladGrid(m, f, cuts[c], y0, cuts[c + 1], y1, 0, 'pier', 3, 8, t);
    else cladGrid(m, f, cuts[c], y0, cuts[c + 1], y1, 0, 'pier', 1.5, 1.9, t);
  }
  const w = B[0][1] - B[0][0];
  const mod = lod === 0 ? bayModule(k, w, GLASS_H) : null, modTop = lod === 0 ? bayModule(k, w, headAt(FLOORS - 1) - sillAt(FLOORS - 1)) : null;
  B.forEach(([a, b], bi) => {
    m.use(plainStone(0, 0.95)); m.rect(f, a, y0, b, g + sillAt(0), 0);
    if (lod === 1) { m.use(plainStone(0.4, 0.95)); m.box(f, a - 0.1, y0, d, a, y1, 0, 8); m.box(f, b, y0, d, b + 0.1, y1, 0, 4); }
    for (let fl = 0; fl < FLOORS; fl++) {
      const h0 = g + sillAt(fl), h1 = g + headAt(fl), last = fl === FLOORS - 1;
      if (!last) { m.use(cladStone(`spandrel${(fl * 7 + bi * 5 + i) % 3}`, up(fl))); m.rect(f, a, h1, b, g + sillAt(fl + 1), 0); }
      if (mod && modTop) m.place(last ? modTop : mod, f, a, h0, 0);
      if (lod === 1) { m.use(plainStone(0.4, 0.9)); m.box(f, a, h0 - 0.1, d, b, h0, 0, 16); m.box(f, a, h1, d, b, h1 + 0.1, 0, 32); }
      if (PLANT.has(fl) && hasPlant(i, bi)) {
        m.use(louvreSkin(up(fl), LOOK.louvre));
        m.rect(f, a, h0, b, h1, lod === 0 ? -RECESS * 0.6 : d);
        continue;
      }
      glaze(k, f, a, b, h0, h1, d, fl, i, bi);
    }
  });
}

function crown({ m, g, lod }: K, f: HeroFrame, i: number, B: Vec2[]) {
  const y0 = g + headAt(FLOORS - 1), y1 = g + PARAPET;
  cladGrid(m, f, 0, y0, f.len, y1, 0, 'wall', 1.4, 1.3, 1);
  m.use(plainStone(1, 1.05));
  if (lod === 0) ledge(m, f, -0.05, f.len + 0.05, y1 - 0.1, y1 + 0.2, -0.5, 0.1, 0.05, false); else m.rect(f, 0, y1, f.len, y1 + 0.2, 0);
  // Louvre panels over each bay of the west crown, just under the parapet.
  if (i === 5) {
    m.use(cladStone('louvre', 1, 1.08));
    for (const [a, b] of B) m.rect(f, a + 0.4, y1 - 3.5, b - 0.4, y1 - 0.8, lod === 2 ? 0.12 : 0.04);
  }
  if (SIGNED.has(i)) {
    const w = 17.6, s0 = i === 2 ? 2.0 : (f.len - w) / 2, h0 = y0 + 3.7, h = 5.4;
    if (lod === 0) { m.use(DARK); for (const y of [h0 + 0.8, h0 + 3.2]) m.box(f, s0 + 0.4, y, 0, s0 + w - 0.4, y + 0.08, 0.3, 1 | 32 | 16); }
    m.sign(f, s0, h0, s0 + w, h0 + h, 0.4, { text: 'CapitaLand', color: '#eef3fa', glow: 1.2, font: 'sans', weight: 700, stretch: 0.72 });
    // The arc under the lettering, thickest in the middle.
    m.use(WHITE);
    const n = lod === 2 ? 6 : 12, a = s0 - 0.3, L = w + 0.8;
    const arc = (t: number, side: number) => {
      const c = y0 + 1.9 + 1.7 * Math.sin(Math.PI * (0.08 + 0.8 * t)) - 0.3 * t, th = 0.08 + 0.62 * Math.sin(Math.PI * t) ** 0.8;
      return at(f, a + L * t, c + (side * th) / 2, 0.35);
    };
    for (let j = 0; j < n; j++) m.quad(arc(j / n, -1), arc((j + 1) / n, -1), arc((j + 1) / n, 1), arc(j / n, 1));
  }
}

function roof({ m, g, lod }: K) {
  const deck = g + PARAPET - 2.2, top = g + TOP, F = frames(TOWER);
  const inner = inset(TOWER, 0.5), screen = inset(TOWER, 5);
  m.use('roof'); m.cap(lod === 2 ? TOWER : inner, lod === 2 ? g + PARAPET : deck);
  if (lod < 2) {
    m.use({ mat: 'concrete', tint: '#7d766e' });
    frames(inner.slice().reverse()).forEach((f) => m.rect(f, 0, deck, f.len, g + PARAPET + 0.15));
    if (lod === 1) { m.use(plainStone(1)); m.cap(TOWER, g + PARAPET + 0.2, false, [inner]); }
  }
  // Gantry rail just inside the parapet, along the west face and the western end of the north face.
  const rail = g + PARAPET + 1.3;
  m.use({ mat: 'paint', tint: '#5d5753', rough: 0.5, detail: 0 });
  for (const [f, a, b] of [[F[5], 0.4, F[5].len - 4], [F[4], F[4].len - 7.5, F[4].len - 0.4]] as [HeroFrame, number, number][]) {
    m.box(f, a, rail - 0.28, -1.0, b, rail, -0.7, lod === 2 ? 1 | 2 : 1 | 2 | 16 | 32);
    if (lod === 2) continue;
    const n = Math.round((b - a) / 2.2);
    for (let q = 0; q <= n; q++) { const s = a + ((b - a) * q) / n; m.box(f, s - 0.08, deck, -0.95, s + 0.08, rail - 0.28, -0.75, lod ? 1 : SHELL); }
  }
  // Low set-back louvred screen around the plant.
  const S: HeroSurface = { mat: 'louvre', tint: '#6a625b' }, stop = g + PARAPET + 0.6;
  frames(screen).forEach((f) => {
    if (lod === 0) {
      m.use(VOID); m.rect(f, 0, deck, f.len, stop - 0.2, -0.25);
      m.use(S); louvres(m, f, 0, deck, f.len, stop - 0.2, 0, 0.3, 0.22);
      m.use(FRAME); const n = Math.round(f.len / 3);
      for (let q = 0; q <= n; q++) { const s = (q / n) * f.len; m.box(f, s - 0.08, deck, -0.3, s + 0.08, stop, 0.05, SHELL); }
      m.box(f, 0, stop - 0.25, -0.35, f.len, stop, 0.08, OUT);
    } else { m.use(S); m.rect(f, 0, lod === 2 ? g + PARAPET : deck, f.len, stop); }
  });
  // Plant inside the screen, laid out along the tower axis.
  const ax = F[2], A = (s: number, d: number) => P2(ax, s, d);
  m.use({ mat: 'concrete', tint: '#8a857e' }); m.box(ax, 18, lod === 2 ? g + PARAPET : deck, -18, 27, top, -12, 31);
  if (lod === 2) return;
  const plant: HeroSurface = { mat: 'aluminium', tint: '#8e9294' };
  for (const s of [9, 14, 31, 36]) {
    m.use(plant); m.box(ax, s - 2, deck, -17.5, s + 2, stop - 1.0, -12.5, 31);
    const [x, z] = A(s, -15);
    m.use(DARK); m.cyl(x, z, 1.6, stop - 1.0, stop - 0.3, lod ? 8 : 16, 1.45);
    if (lod === 0) {
      m.use({ mat: 'steel-brushed' }); m.cyl(x, z, 0.3, stop - 0.3, stop - 0.1, 8);
      m.use(LOUVRE); m.box(ax, s - 2.05, deck + 0.6, -17.55, s + 2.05, stop - 1.3, -12.45, 15);
    }
  }
  if (lod === 0) {
    m.use(plant); m.box(ax, 9, deck + 0.4, -11, 36, deck + 1.4, -9.8, 31);
    m.box(ax, 14, deck + 0.4, -20.5, 31, deck + 1.2, -19.5, 31);
    m.use(DARK); frames(inset(TOWER, 2.6)).forEach((f) => m.box(f, 0, deck, -0.1, f.len, deck + 0.25, 0.1, 1 | 2 | 16));
    m.use({ mat: 'paint', tint: '#c9c6bd' }); m.box(ax, 20, deck + 0.25, -3.6, 24, deck + 1.8, -2, 31);
    m.box(ax, 21.8, deck + 1.8, -3, 22.2, top - 0.2, -2.6, 15);
    m.box(ax, 21.85, top - 0.5, -5, 22.15, top - 0.2, -0.4, ALL);
  }
  m.use(lamp('#ff3020', 1.5, '#a02018'));
  for (const [x, z] of [A(18.3, -12.3), A(26.7, -17.7)]) m.cyl(x, z, 0.2, top, top + 0.4, 6);
}

/** Abstract blue and green ribbon mark on the tower base, standing in for the tenant emblem. `size` is its height. */
export function emblem({ m, lod }: K, f: HeroFrame, s: number, h: number, size: number) {
  const blue: Hex = '#1f5fe0', green: Hex = '#4cc23a', pale: Hex = '#3a80f0';
  // Strokes in units of the mark's height: [x0, y0, x1, y1, half width, colour].
  const strokes: [number, number, number, number, number, Hex][] = [
    [0.1, 0.44, -0.1, 0.2, 0.1, blue], [-0.1, 0.2, 0.1, -0.06, 0.1, blue],
    [-0.12, -0.06, 0.1, -0.36, 0.1, green],
    [0.08, 0.24, 0.16, 0.14, 0.07, green], [-0.14, -0.32, -0.07, -0.41, 0.07, pale],
  ];
  strokes.forEach(([x0, y0, x1, y1, w, c], j) => {
    const l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l, nx = -uy * w, ny = ux * w, e = w * 0.6;
    const P = (x: number, y: number): Vec2 => [s + x * size, h + y * size];
    const pts = [P(x0 - nx, y0 - ny), P(x1 - nx, y1 - ny), P(x1 + ux * e, y1 + uy * e), P(x1 + nx, y1 + ny), P(x0 + nx, y0 + ny), P(x0 - ux * e, y0 - uy * e)];
    m.use({ mat: 'paint', tint: c, glow: 0.2, glowColor: c, rough: 0.35, detail: 0 });
    const d = 0.2 + j * 0.02;
    if (lod === 0) slab(m, f, pts, 0.04, d);
    else {
      let a = 0; for (let q = 0; q < pts.length; q++) { const p = pts[q], r = pts[(q + 1) % pts.length]; a += p[0] * r[1] - r[0] * p[1]; }
      m.poly((a < 0 ? pts.reverse() : pts).map(([x, y]) => at(f, x, y, d + 0.1)));
    }
  });
}
