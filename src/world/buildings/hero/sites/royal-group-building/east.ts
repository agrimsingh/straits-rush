import { frameOn, LOCAL, type HeroFrame, type HeroSurface, type HeroWindow } from '../../api';
import { inset } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import {
  ALL, CLAD, CLAD_D, CLAD_L, CLAD_M, DARK, DECK, EAST, FASCIA, FLOOR, FLOORS, FRAME, frames, GRANITE, JOINT, lamp, ledge, lockup, louvres,
  NORTH, office, OUT, P2, panels, PLAN, rngOf, SHAFT0, SHAFT1, SHELL, SILVER, SOLID, SOUTH, TOP, VOID, wallWith, WARM, WEST, type K,
} from './kit';

type Kind = 'win' | 'vent' | 'blank' | 'stair';
interface Col { a: number; b: number; kind: Kind; grille: boolean }

/** Window columns of the east face, south to north, measured on a 38 m face. */
const COLS: Col[] = ([
  [1.3, 4.3, 'win', true], [5.6, 8.8, 'blank', true], [10.1, 13.1, 'vent', true], [16.6, 19.3, 'vent', false],
  [22.7, 24.1, 'stair', false], [26.2, 29.0, 'win', true], [30.2, 33.0, 'win', true], [34.2, 37.0, 'win', true],
] as [number, number, Kind, boolean][]).map(([a, b, kind, grille]) => ({ a: (a / 38) * EAST.len, b: (b / 38) * EAST.len, kind, grille }));

const SILL = 0.5, HEAD = 3.4, REC = 0.25, TRANSOM = 0.8;
const MULLION: HeroSurface = { mat: 'paint', tint: '#6d747c', rough: 0.4 };
const GLASS: Hex = '#2f4a6a';
const GRILLE: HeroSurface = { mat: 'paint', tint: '#a4a7ad', rough: 0.4 };
const GRILLE_BG: HeroSurface = { mat: 'louvre', tint: '#55585e' };

function glass(fl: number, i: number, c: Col): HeroWindow {
  if (c.kind === 'stair') return { room: 'plant', tint: '#6c747c', reflect: 0.35, lit: fl % 4 === 1 ? 0.35 : 0.08, kelvin: 4800, seed: 700 + fl, depth: 3 };
  return office(fl, 1, i, GLASS, 0.45);
}
/** The storey under the crown is blind except over the middle columns. */
const open = (fl: number, c: Col) => fl < FLOORS - 1 || (c.a > 15 && c.a < 25);

function module(k: K, c: Col, v: number) {
  const w = c.b - c.a;
  return k.m.module(`e-${c.kind}-${w.toFixed(2)}-${v}`, (q) => {
    const f = LOCAL, kk: K = { m: q, lod: 0, g: 0 };
    panels(kk, f, 0, 0, w, SILL, 0, 1.5, 1, undefined, v);
    panels(kk, f, 0, HEAD, w, FLOOR, 0, 1.5, 1, undefined, v + 5);
    if (c.kind === 'blank') {
      q.use(CLAD_D); q.reveal(f, 0, SILL, w, HEAD, -0.14, 0);
      panels(kk, f, 0, SILL, w, HEAD, -0.14, 1.1, 1.3, [CLAD_M, CLAD, CLAD_M], v);
      return;
    }
    q.use(CLAD_D); q.reveal(f, 0, SILL, w, HEAD, -REC, 0);
    q.use(CLAD_L); ledge(q, f, 0, w, SILL - 0.06, SILL + 0.02, -REC, 0.05, 0.02, false);
    const d0 = -REC, d1 = -REC + 0.08;
    q.use(c.kind === 'stair' ? GRILLE : MULLION);
    q.box(f, 0, SILL, d0, 0.07, HEAD, d1, 1 | 8); q.box(f, w - 0.07, SILL, d0, w, HEAD, d1, 1 | 4);
    q.box(f, 0, HEAD - 0.07, d0, w, HEAD, d1, 1 | 32); q.box(f, 0, SILL, d0, w, SILL + 0.09, d1, 1 | 16);
    q.box(f, w / 2 - 0.06, SILL, d0, w / 2 + 0.06, HEAD, d1 + 0.03, SHELL);
    for (const t of c.kind === 'stair' ? [0.95, 1.9] : [TRANSOM]) q.box(f, 0, SILL + t, d0, w, SILL + t + 0.1, d1, 1 | 16 | 32);
    if (c.kind === 'vent') {
      q.use(GRILLE_BG); q.rect(f, w / 2 - 0.4, HEAD + 0.12, w / 2 + 0.4, HEAD + 0.46, 0.02);
      q.use(GRILLE); q.box(f, w / 2 - 0.46, HEAD + 0.46, 0, w / 2 + 0.46, HEAD + 0.52, 0.08, OUT);
    }
  });
}

function grille(k: K, f: HeroFrame, a: number, b: number, h0: number, h1: number) {
  const { m, lod } = k;
  if (lod > 0) { m.use(GRILLE_BG); m.rect(f, a, h0, b, h1, lod === 1 ? -0.35 : 0.08); if (lod === 1) { m.use(CLAD_D); m.reveal(f, a, h0, b, h1, -0.35, 0); } return; }
  m.use(CLAD_D); m.reveal(f, a, h0, b, h1, -0.35, 0);
  m.use(VOID); m.rect(f, a, h0, b, h1, -0.35);
  m.use(GRILLE_BG); louvres(m, f, a, h0, b, h1, -0.2, 0.2, 0.12);
  m.use(GRILLE);
  const nx = 3, ny = 4;
  for (let i = 0; i <= nx; i++) { const s = a + ((b - a) * i) / nx; m.box(f, s - 0.08, h0, -0.22, s + 0.08, h1, -0.06, SHELL); }
  for (let i = 0; i <= ny; i++) { const h = h0 + ((h1 - h0) * i) / ny; m.box(f, a, h - 0.08, -0.22, b, h + 0.08, -0.07, 1 | 16 | 32); }
}

export function east(k: K) {
  const { m, g, lod } = k, f = EAST, y0 = g + SHAFT0, y1 = g + SHAFT1, top = g + TOP;
  const fill = (a: number, b: number, c: number, e: number) => panels(k, f, a, b, c, e, 0, 1.3, FLOOR / 2);
  if (lod === 2) {
    m.use(CLAD); m.rect(f, 0, g, f.len, top, 0);
    COLS.forEach((c, i) => {
      if (c.kind === 'blank') return;
      for (let fl = 0; fl < FLOORS; fl++) if (open(fl, c)) {
        const y = y0 + fl * FLOOR, w = glass(fl, i, c);
        m.pane(f, c.a, y + SILL, c.b, y + HEAD, 0.15, { ...w, lit: +(w.lit * 0.85).toFixed(2), bars: [2, 1] });
      }
    });
  } else {
    const cuts = [0, ...COLS.flatMap((c) => [c.a, c.b]), f.len];
    for (let i = 0; i < cuts.length; i += 2) fill(cuts[i], y0, cuts[i + 1], y1);
    COLS.forEach((c, i) => {
      for (let fl = 0; fl < FLOORS; fl++) {
        const y = y0 + fl * FLOOR, w = glass(fl, i, c);
        if (!open(fl, c)) { fill(c.a, y, c.b, y + FLOOR); continue; }
        if (lod === 0) {
          m.place(module(k, c, (fl * 5 + i) % 3), f, c.a, y, 0);
          if (c.kind === 'blank') continue;
          const mid = (c.a + c.b) / 2, r = rngOf(w.seed! + 77);
          const b2 = w.blind ? Math.min(0.95, Math.max(0, w.blind + r.range(-0.2, 0.2))) : r.chance(0.15) ? 0.4 : 0;
          if (c.kind === 'stair') { m.pane(f, c.a, y + SILL, c.b, y + HEAD, -REC, w); continue; }
          const t = y + SILL + TRANSOM + 0.05, v = (t - y - SILL) / (HEAD - SILL);
          m.pane(f, c.a, t, mid, y + HEAD, -REC, { ...w, crop: [0, v, 0.5, 1] });
          m.pane(f, mid, t, c.b, y + HEAD, -REC, { ...w, blind: +b2.toFixed(2), crop: [0.5, v, 1, 1] });
          // Darker fixed light under the transom.
          m.pane(f, c.a, y + SILL, c.b, t, -REC, { ...w, blind: 0, reflect: 0.25, lit: +(w.lit * 0.5).toFixed(2), crop: [0, 0, 1, v] });
          continue;
        }
        m.use(CLAD); m.rect(f, c.a, y, c.b, y + SILL); m.rect(f, c.a, y + HEAD, c.b, y + FLOOR);
        if (c.kind === 'blank') { m.use(CLAD_M); m.rect(f, c.a, y + SILL, c.b, y + HEAD); continue; }
        m.use(CLAD_D); m.reveal(f, c.a, y + SILL, c.b, y + HEAD, -REC, 0);
        m.pane(f, c.a, y + SILL, c.b, y + HEAD, -REC, { ...w, bars: [2, c.kind === 'stair' ? 3 : 1], frame: [0.05, 0.03], frameColor: '#6d747c' });
      }
    });
    service(k);
  }
  // Crown band.
  const g0 = y1 + 1.2, g1 = y1 + 4.6, G = COLS.filter((c) => c.grille);
  if (lod < 2) wallWith(G.map((c) => [c.a, g0, c.b, g1]), 0, y1, f.len, top, fill);
  for (const c of G) grille(k, f, c.a, c.b, g0, g1);
  lockup(k, f, 13.4, y1 + 4.9, 12.6, 0);
}

/** Unseen ground floor on the service lane: car park mouth, doors and plant louvres. */
function service(k: K) {
  const { m, g, lod } = k, f = EAST, y1 = g + SHAFT0;
  const holes: [number, number, number, number][] = [[3, g, 9.5, g + 3.4], [13, g, 15, g + 2.6], [27, g + 0.8, 35, g + 3.6], [3, g + 6, 35, g + 9]];
  wallWith(holes, 0, g, f.len, y1, (a, b, c, e) => panels(k, f, a, b, c, e, 0, 2, 2.2));
  holes.forEach(([a, b, c, e], i) => {
    const d = i === 0 ? -4 : -0.3;
    m.use(CLAD_D); m.reveal(f, a, b, c, e, d, 0);
    if (i === 3) {
      for (let j = 0; j < 8; j++) {
        const s = a + j * 4;
        m.pane(f, s, b, s + 4, e, d, { room: 'office', tint: GLASS, lit: j === 2 || j === 3 ? 0.6 : 0, kelvin: 4000, blind: (j % 3) * 0.25, seed: 300 + j, bars: [2, 1] });
        if (lod === 0) { m.use(FRAME); m.box(f, s - 0.05, b, d, s + 0.05, e, d + 0.12, SHELL); }
      }
      return;
    }
    m.use(i === 0 ? VOID : i === 1 ? FRAME : GRILLE_BG); m.rect(f, a, b, c, e, d);
    if (lod === 0 && i === 2) { m.use(GRILLE); louvres(m, f, a, b, c, e, -0.08, 0.25, 0.18); }
    if (lod === 0 && i === 0) {
      m.use({ mat: 'paint', tint: '#d8b030' }); m.box(f, a + 0.5, g + 0.9, -1.2, c - 1.5, g + 1.0, -1.1, ALL);
      m.use(lamp(WARM, 1)); m.box(f, a + 2, e - 0.05, -2.2, c - 2, e, -2, 32 | 1);
    }
  });
}

/** End walls. `hide` is the height covered by the neighbour; `west` is the s of the Phillip Street corner. */
function end(k: K, f: HeroFrame, hide: number, westAtEnd: boolean, set: HeroSurface[]) {
  const { m, g, lod } = k, top = g + TOP, pier = 2.0;
  const [a, b] = westAtEnd ? [0, f.len - pier] : [pier, f.len];
  m.use(CLAD_D); m.rect(f, a, g, b, g + hide);
  m.use(SILVER); m.rect(f, westAtEnd ? b : 0, g, westAtEnd ? f.len : a, g + hide);
  panels(k, f, a, g + hide, b, top, 0, 1.6, FLOOR / 2, set);
  const [p, q] = westAtEnd ? [b, f.len] : [0, a];
  if (lod > 0) { m.use(SILVER); m.rect(f, p, g + hide, q, top); return; }
  // The corner pier stands slightly proud of the end wall.
  panels(k, f, p, g + hide, q, top, 0.12, 2, 1.28, [SILVER, SILVER, CLAD_M]);
  m.use(SILVER); m.box(f, p, g + hide, -0.05, q, top, 0.12, 4 | 8 | 16 | 32);
}

export function ends(k: K) {
  const { m, g, lod } = k;
  end(k, NORTH, 56, true, [CLAD, CLAD_L, CLAD, CLAD_L]);
  lockup(k, NORTH, 4.8, g + SHAFT1 + 4.8, 13.6, 0);
  const grey: HeroSurface[] = [{ ...CLAD, tint: '#85878c' }, { ...CLAD, tint: '#8a8c91' }, { ...CLAD, tint: '#808287' }];
  end(k, SOUTH, 30, false, grey);
  if (lod === 0) {
    // A few service vents on the south wall.
    for (let fl = 6; fl < FLOORS - 1; fl += 2) {
      const y = g + SHAFT0 + fl * FLOOR + 1.2;
      m.use(GRILLE_BG); m.rect(SOUTH, 12, y, 13.6, y + 1.2, 0.03);
      m.use(grey[0]); m.box(SOUTH, 11.9, y + 1.2, 0, 13.7, y + 1.3, 0.12, OUT);
    }
  }
}

export function roof(k: K) {
  const { m, g, lod } = k, top = g + TOP, deck = g + DECK;
  const slabS: HeroSurface = { mat: 'concrete', tint: '#a3a19b', wear: 0.1 };
  const plant: HeroSurface = { mat: 'aluminium', tint: '#8d9194' };
  // Plant well cut in from the middle of the east edge.
  const w0 = 15.5, w1 = 23.5, wd = 8, well = g + 78.4;
  const W: Vec2[] = [P2(EAST, w0, -0.6), P2(EAST, w1, -0.6), P2(EAST, w1, -wd), P2(EAST, w0, -wd)];
  if (lod === 2) {
    m.use(slabS); m.cap(PLAN, top);
    m.use(FASCIA); m.cap(W, top + 0.1);
    return;
  }
  const inner = inset(PLAN, 0.4);
  m.use(CLAD_L); m.cap(PLAN, top, false, [inner]);
  m.use(CLAD_D); for (const f of frames(inner.slice().reverse())) m.rect(f, 0, deck, f.len, top);
  m.use(slabS); m.cap(inner, deck, false, [W]);
  m.use({ mat: 'concrete', tint: '#6e6e6c' }); m.cap(W, well);
  m.use({ mat: 'concrete', tint: '#8a8a88' });
  for (let i = 0; i < 4; i++) { const f = frameOn(W[(i + 1) % 4], W[i]); m.rect(f, 0, well, f.len, deck); }
  for (const s of [w0 + 2.1, w1 - 2.1]) {
    m.use(plant); m.box(EAST, s - 1.6, well, -6.8, s + 1.6, deck + 0.2, -2.2, SOLID);
    const [x, z] = P2(EAST, s, -4.5);
    m.use(DARK); m.cyl(x, z, 1.3, deck + 0.2, deck + 0.7, lod ? 8 : 16, 1.15);
    if (lod === 0) {
      m.use(plant); m.cyl(x, z, 0.25, deck + 0.7, deck + 0.85, 8);
      m.use(GRILLE_BG); m.box(EAST, s - 1.65, well + 0.5, -6.85, s + 1.65, deck - 0.4, -2.15, 15);
    }
  }
  // Ribbed strip along the west edge.
  m.use(FASCIA); m.box(WEST, 1, deck, -3.4, WEST.len - 1, deck + 0.5, -1.6, SOLID);
  if (lod === 1) return;
  m.use(SILVER);
  for (let s = 1.2; s < WEST.len - 1.2; s += 0.9) m.box(WEST, s, deck + 0.5, -3.4, s + 0.25, deck + 0.8, -1.6, 4 | 8 | 16);
  // Ducts, hatch and guard rail around the well.
  m.use(plant); m.box(EAST, 8, deck, -7, w0, deck + 0.7, -6, 1 | 2 | 4 | 16); m.box(EAST, 8, deck, -12, 9, deck + 0.7, -7, SOLID);
  m.use(CLAD_D); m.box(EAST, 28, deck, -12, 31, deck + 1.1, -9.5, SOLID);
  m.use(JOINT); m.box(EAST, 27.9, deck + 1.1, -12.1, 31.1, deck + 1.2, -9.4, SOLID | 32);
  m.use(DARK);
  m.box(EAST, w0, deck + 1.0, -wd - 0.05, w1, deck + 1.05, -wd, ALL);
  for (const s of [w0, w1]) m.box(EAST, s - 0.03, deck + 1.0, -wd, s + 0.03, deck + 1.05, -0.6, ALL);
  for (let s = w0; s <= w1 + 0.01; s += 2) m.box(EAST, s - 0.03, deck, -wd - 0.05, s + 0.03, deck + 1.0, -wd, 15);
  // Backing behind the recessed east windows.
  m.use(VOID); m.rect(EAST, 0.5, g + SHAFT0, EAST.len - 0.5, g + SHAFT1, -1);
}
