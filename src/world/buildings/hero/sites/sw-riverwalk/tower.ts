// The Riverwalk tower: two staggered wings around a recessed core, curved balconies and an overhanging penthouse crown.
import { LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroModule, HeroSurface, HeroWindow } from '../../api';
import type { Vec2 } from '../../../core/types';
import { CELLS } from './cells';
import { ALL, at, cylAt, F, flat, hash, Path, rectRing, rib, ring, side, sub, tq, tube, wallWith } from './kit';
import { GLASS_T, H, HOME, home, M, tile, WALL_FAR } from './look';
import type { C } from './look';
import { blades } from './props';
import { TUNE } from './tune';

const L = LOCAL, ST = H.storey;
const fy = (c: C, k: number) => c.g + H.base + k * ST;

// Wing rectangles in grid space: [u0, v0, u1, v1]
const SE: [number, number, number, number] = [11, 3.2, 21.6, 34];
const NW: [number, number, number, number] = [30.6, 2.2, 41.2, 31.6];
const CORE: [number, number, number, number] = [21.6, 8, 30.6, 27];

const balcPath = (cw: number, proj: number, seg: number) => {
  const pts: Vec2[] = [], n = seg, a = cw / 2;
  for (let i = 0; i <= n; i++) { const g = Math.PI - (i / n) * Math.PI, cs = Math.cos(g), sn = Math.sin(g); pts.push([a + cs * a * (1 + 0.12 * sn * sn * Math.abs(cs)), Math.pow(sn, 0.8) * proj]); }
  return new Path(pts);
};

const BACK = -1.0, PAR0 = -0.3, PAR1 = 1.15;

/** Curved solid balcony. v: 0 open, 1 glazed in, 2 planted. */
function balcMod(m: HeroMesh, cw: number, v: number, cheap: boolean): HeroModule {
  return m.module(`balc${cw}_${v}_${cheap}`, (q) => {
    const proj = 1.45, path = balcPath(cw - 0.1, proj, cheap ? 3 : 7);
    const sh = new Path(path.ringAt(0).map((p): Vec2 => [p[0] + 0.05, p[1]]));
    q.use(M.balc);
    if (cheap) sh.smooth(q, [[0, PAR0], [0, PAR1]], true);
    else sh.smooth(q, [[-0.15, PAR0], [-0.03, PAR0 + 0.12], [0, PAR0 + 0.3], [0, PAR1 - 0.06], [-0.05, PAR1]], true, [0, 1, 2, 4]);
    q.use(M.soffit); q.cap([...sh.ringAt(cheap ? 0 : -0.15), [cw - 0.05, BACK], [0.05, BACK]], PAR0, true);
    if (!cheap) { q.use(M.band); sh.strip(q, [[-0.05, PAR1], [-0.16, PAR1]]); }
    if (v === 1) {
      const g = sh.ringAt(-0.12);
      for (let i = 0; i < g.length - 1; i++) {
        const A = g[i], B = g[i + 1];
        q.window([A[0], PAR1, A[1]], [B[0], PAR1, B[1]], [B[0], ST + PAR0, B[1]], [A[0], ST + PAR0, A[1]], { ...HOME, bars: [1, 1], crop: [i / (g.length - 1), 0.4, (i + 1) / (g.length - 1), 1] });
      }
    }
    if (v === 2) blades(q, [cw * 0.4, PAR1 - 0.15, proj * 0.6], 0.7, 6, 3, 1.1);
  });
}

type Cell = { w: number; k: string };

const C_ = (k: string, w = CELLS[k]?.w ?? 1): Cell => ({ w, k });
const LONG: Cell[] = [C_('slotL'), C_('balc', 3.3), C_('small'), C_('wall', 0.5), C_('pair'), C_('wall', 0.5), C_('gap'), C_('balc', 3.3), C_('small'), C_('wide'), C_('slotR')];

const FAR: Record<string, [number, number]> = {
  slotL: [0.8, 0.52], slotR: [0.8, 0.52], balc: [0.1, 0.55], small: [0.15, 0.57], pair: [0.2, 0.6], gap: [0.05, 0.2], wide: [0.32, 0.56], endA: [0.47, 0.57], endB: [0.47, 0.57], ret: [0.6, 0.57], core: [0.6, 0.6],
};

function farCell(c: C, f: HeroFrame, s: number, w: number, k: string, y0: number, y1: number) {
  const fr = FAR[k], m = c.m;
  if (!fr) { m.use(M.wall); m.rect(f, s, y0, s + w, y1, 0); return; }
  const win: HeroWindow = { room: k === 'gap' ? 'dark' : 'home', tint: GLASS_T, lit: 0.45, litShare: 0.34, kelvin: 3100, blind: 0.1, reflect: 0.25, cell: [k === 'pair' ? w / 2 : w, ST], frame: fr, frameColor: k === 'gap' ? '#a8a294' : WALL_FAR };
  m.pane(f, s, y0, s + w, y1, 0, win);
}

const cellSurf = (k: string): HeroSurface => tile(k, { age: TUNE.age, ...(k === 'gap' ? { bounce: TUNE.bounce * 0.5 } : {}) }, 0.5);

/** A column of baked cells, five floors to a tile. */
function strip(c: C, f: HeroFrame, s: number, w: number, k: string, d: number, off: number, id: number) {
  const m = c.m, y0 = fy(c, 0), o = (off % 5) * ST;
  m.use(cellSurf(k)); tq(m, f, s, y0, s + w, fy(c, H.floors), d, 0, o, 1, o + H.floors * ST);
}

function facade(c: C, f: HeroFrame, cells: Cell[], id: number, cheap: boolean) {
  const m = c.m, tot = cells.reduce((a, b) => a + b.w, 0), k = f.len / tot, y0 = fy(c, 0), y1 = fy(c, H.floors);
  let s = 0;
  if (c.lod === 2 && cells === LONG) {
    // fold the narrow piers into the paired windows between them
    cells = cells.filter((q) => q.k !== 'wall').map((q) => (q.k === 'pair' ? { w: q.w + 1, k: q.k } : q));
  }
  cells.forEach((cell, i) => {
    const w = cell.w * k, off = Math.floor(hash(id, i, 7) * 5);
    if (c.lod === 2) { farCell(c, f, s, w, cell.k, y0, y1); s += w; return; }
    switch (cell.k) {
      case 'wall': m.use(M.wall); m.rect(f, s, y0, s + w, y1); break;
      case 'balc': {
        strip(c, f, s, w, 'back', BACK, off, id);
        m.use(M.shade); side(m, f, s, y0, y1, BACK, 0, 1); side(m, f, s + w, y0, y1, BACK, 0, -1);
        m.use(M.soffit); flat(m, f, s, s + w, BACK, 0, y1 + PAR0, true);
        for (let fl = 0; fl < H.floors; fl++) {
          const r = hash(id, i, fl + 500), far = cheap || c.lod === 1;
          m.place(balcMod(m, cell.w, far ? 0 : r < 0.08 ? 1 : r < 0.2 ? 2 : 0, far), f, s, fy(c, fl), 0, { scale: [k, 1, 1], win: home(id, i, fl) });
        }
        break;
      }
      case 'gap': {
        const dp = -3.2;
        strip(c, f, s, w, 'gap', dp, off, id);
        m.use(M.gapWall); side(m, f, s, y0, y1, dp, 0, 1); side(m, f, s + w, y0, y1, dp, 0, -1);
        m.use(M.soffit); flat(m, f, s, s + w, dp, 0, y1, true);
        if (!c.lod) { m.use(M.shade); for (let fl = 0; fl < H.floors; fl++) m.box(f, s, fy(c, fl), dp, s + w, fy(c, fl) + 0.3, -1.4, 1 | 32); }
        break;
      }
      case 'pair':
        strip(c, f, s, w, 'pair', -0.2, off, id);
        m.use(M.wall); side(m, f, s, y0, y1, -0.2, 0, 1); side(m, f, s + w, y0, y1, -0.2, 0, -1);
        // a slim ledge over every floor of the paired windows
        if (!(cheap && c.lod)) for (let fl = 0; fl < H.floors; fl++) m.box(f, s + 0.2, fy(c, fl) + 2.62, -0.2, s + w - 0.2, fy(c, fl) + 2.8, 0.15, c.lod || cheap ? 1 | 32 : 1 | 16 | 32);
        break;
      default:
        strip(c, f, s, w, cell.k, 0, off, id);
        if (c.lod === 0 && !cheap && (cell.k === 'wide' || cell.k === 'small')) {
          // modelled hoods and sills on the face the route sees
          const [a, b, e, t] = CELLS[cell.k].ops[0], kx = w / CELLS[cell.k].w;
          m.use(M.band);
          for (let fl = 0; fl < H.floors; fl++) {
            m.box(f, s + a * kx - 0.12, fy(c, fl) + t, 0, s + e * kx + 0.12, fy(c, fl) + t + 0.14, 0.3, 1 | 32);
            m.box(f, s + a * kx - 0.06, fy(c, fl) + b - 0.1, 0, s + e * kx + 0.06, fy(c, fl) + b, 0.12, 1 | 32);
          }
        }
    }
    s += w;
  });
}

function column(c: C, f: HeroFrame, s: number, y0: number, y1: number, r = 0.55) {
  c.m.use(M.band);
  if (c.lod === 0) for (let y = y0; y < y1 - 0.01; y += 12.2) rib(c.m, f, s, 0, r, y, Math.min(y1, y + 12.2), 6);
  else if (c.lod === 1) c.m.box(f, s - r * 0.8, y0, 0, s + r * 0.8, y1, r * 0.7, 13);
}

/** Wing end: two wide windows either side of a pier. */
const endCells = (): Cell[] => [C_('endA'), C_('endB')];
const COLS = [9.35, 15.45];

export function tower(c: C) {
  const m = c.m, g = c.g, y0 = fy(c, 0), y1 = fy(c, H.floors), deck = g + H.deck;
  const [a0, b0, a1, b1] = SE, [c0, d0, c1, d1] = NW, [, e0, , e1] = CORE;

  const fSE = F(a0, b0, a0, b1), fNW = F(c1, d1, c1, d0);
  for (const [f, id, cheap] of [[fSE, 1, true], [fNW, 2, false]] as const) {
    facade(c, f, LONG, id, cheap);
    const k = f.len / 30.8;
    for (const q of COLS) column(c, f, q * k, y0 - 3, g + H.top + 0.6);
  }
  // wing ends
  const ends: [HeroFrame, boolean][] = [[F(a0, b1, a1, b1), false], [F(c0, d1, c1, d1), false], [F(a1, b0, a0, b0), true], [F(c1, d0, c0, d0), true]];
  ends.forEach(([f, cheap], i) => { facade(c, f, endCells(), 10 + i, cheap); column(c, f, f.len / 2, y0, y1, 0.45); });
  // inner returns of the notches
  const rets: [HeroFrame, boolean][] = [[F(a1, b1, a1, e1), false], [F(c0, e1, c0, d1), false], [F(a1, e0, a1, b0), true], [F(c0, d0, c0, e0), true]];
  rets.forEach(([f, cheap], i) => facade(c, f, [C_('ret')], 20 + i, cheap));
  // core
  const coreN = F(a1, e1, c0, e1), coreS = F(c0, e0, a1, e0);
  facade(c, coreN, [C_('core')], 30, false);
  facade(c, coreS, [C_('core')], 31, true);

  // transfer storey
  const outline = ring([[a0, b0], [a0, b1], [a1, b1], [a1, e1], [c0, e1], [c0, d1], [c1, d1], [c1, d0], [c0, d0], [c0, e0], [a1, e0], [a1, b0]]);
  const path = Path.ring(outline);
  m.use(M.wall); path.wall(m, y0 - 1.3, y0, 0);
  if (c.lod < 2) {
    m.use(M.soffit); path.sweep(m, [[-1.5, y0 - 1.3], [0, y0 - 1.3]]);
    for (let i = 0; i < path.nodes.length - 1; i++) {
      const f = path.frame(path.nodes[i].s, path.nodes[i + 1].s);
      m.pane(f, 0, deck - 0.5, f.len, y0 - 1.3, -1.5, { room: 'lobby', lit: 0.4, kelvin: 3000, reflect: 0.3, cell: [6, 2.2], litShare: 0.6, bars: [3, 1], ...(c.lod ? { frame: [0.18, 0] as [number, number], frameColor: WALL_FAR } : {}) });
      const n = Math.max(1, Math.round(f.len / 6.5));
      m.use(M.wall);
      if (!c.lod) for (let j = 0; j < n; j++) { const s = (f.len * j) / n; m.box(f, s, deck - 0.5, -1.5, s + 1.1, y0 - 1.3, 0, 13); }
    }
  } else { m.use(M.shade); path.wall(m, deck - 0.5, y0 - 1.3, -0.3); }

  crown(c, SE, 0); crown(c, NW, 1);
  // core roof
  m.use(M.wall);
  if (c.lod === 2) for (const f of [coreN, coreS]) m.rect(f, 0, y1, f.len, y1 + 1.2);
  else m.prism(rectRing(a1, e0, c0, e1), y1, y1 + 1.2, false);
  m.use(M.roof); m.cap(rectRing(a1, e0, c0, e1), y1 + 1.2);
  m.use(M.wall2); m.prism(rectRing(a1 + 1.5, e0 + 5, c0 - 1.5, e1 - 5), y1 + 1.2, y1 + 5.5);
  if (c.lod === 0) {
    m.use(M.louvre); m.rect(F(a1 + 1.5, e1 - 5, c0 - 1.5, e1 - 5), 1, y1 + 2.2, 5, y1 + 4.6, 0.03);
    m.use(M.plant); m.box(F(a1, e1 - 1, c0, e1 - 1), 2, y1 + 1.2, -3, 5, y1 + 2.8, 0);
  }
}

/** Two penthouse floors under a deep parapet, with open corner loggias. */
function crown(c: C, R: [number, number, number, number], i: number) {
  const m = c.m, g = c.g, [u0, v0, u1, v1] = R, y0 = g + H.crown0, y1 = g + H.roof - 0.6, top = g + H.top + 0.4;
  const faces = i === 0 ? [F(u0, v0, u0, v1), F(u0, v1, u1, v1), F(u1, v1, u1, v0), F(u1, v0, u0, v0)] : [F(u1, v1, u1, v0), F(u1, v0, u0, v0), F(u0, v0, u0, v1), F(u0, v1, u1, v1)];
  const ov = 0.3;
  const capR = rectRing(u0 - ov, v0 - ov, u1 + ov, v1 + ov);
  m.use(M.wall); m.prism(capR, y1, top, false, true);
  m.use(M.roof); m.cap(capR, top);
  if (c.lod === 2) {
    for (const f of faces) m.pane(f, 0, y0, f.len, y1, 0, { ...HOME, lit: 0.45, litShare: 0.3, cell: [6, 3], frame: [0.2, 0.5], frameColor: WALL_FAR });
    return;
  }
  const ins = 3.0, rib2 = tile('ribbon');
  m.use(M.soffit); m.cap(rectRing(u0, v0, u1, v1), y0);
  const ribbon = (f: HeroFrame, a: number, b: number, e: number, t: number, d: number) => { m.use(rib2); tq(m, f, a, b, e, t, d, a, 0, e, 1); };
  faces.forEach((f, j) => {
    const len = f.len, k = len / 30.8, n0 = 3.2;
    // open loggias at both ends of the long face
    const cuts = j === 0 ? [n0, COLS[0] * k, COLS[1] * k, len - n0] : j === 3 ? [0, len - n0] : j === 1 ? [n0, len] : [0, len];
    for (let p = 0; p < 2; p++) {
      const b = y0 + p * 3.1, t = p ? y1 : b + 3.1;
      if (j !== 2) { ribbon(f, ins, b, len - ins, t, -ins); if (!p) { m.use(M.shade); m.rect(f, 0, b, ins, y1, -ins); m.rect(f, len - ins, b, len, y1, -ins); } }
      for (let q = 0; q < cuts.length - 1; q++) {
        const s0 = cuts[q], s1 = cuts[q + 1];
        if (j === 2) { if (!p) { m.use(M.wall); m.rect(f, s0, b, s1, y1, 0); } continue; }
        const hole = [s0 + 1.0, b + 1.0, s1 - 1.0, Math.min(t - 0.5, b + 2.5)];
        m.use(M.wall);
        if (c.lod) { if (!p) m.rect(f, s0, b, s1, y1, 0); ribbon(f, hole[0], hole[1], hole[2], hole[3], 0.04); continue; }
        wallWith(m, f, s0, b, s1, t, 0, [hole]);
        m.reveal(f, hole[0], hole[1], hole[2], hole[3], -0.35, 0);
        ribbon(f, hole[0], hole[1], hole[2], hole[3], -0.35);
      }
    }
    m.use(M.wall);
    const e = cuts[cuts.length - 1];
    if (cuts[0] > 0) side(m, f, cuts[0], y0, y1, -ins, 0, -1); if (e < len) side(m, f, e, y0, y1, -ins, 0, 1);
    for (const [s0, s1] of [[0, cuts[0]], [e, len]]) {
      if (s1 - s0 < 0.1) continue;
      m.use(M.band); m.box(f, s0, y0, -0.2, s1, y0 + 1.1, 0, 19);
    }
  });
  // rooftop plant
  const rf = sub(faces[0], 0, 0);
  m.use(M.sheet); m.box(rf, 11, top, -7.5, 19, top + 2.6, -3);
  if (c.lod === 0) {
    m.use(M.plant);
    for (const s of [5, 7.5, 23]) { m.box(rf, s, top, -6.5, s + 2, top + 1.4, -4); m.use(M.plantDark); cylAt(m, rf, s + 1, -5.2, 0.7, top + 1.4, top + 1.6, 8); m.use(M.plant); }
    m.use(M.steel); tube(m, at(rf, 15, top + 2.6, -5), at(rf, 15, top + 7, -5), 0.07, 4);
    m.use(M.beacon); m.box(rf, 14.85, top + 7, -5.15, 15.15, top + 7.3, -4.85, ALL);
  }
}
