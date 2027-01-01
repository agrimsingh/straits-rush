// The prop kit. Each model is centred on the edge line with +z toward the playable side.
import { Frame, UP, lin, type Mat, type V3 } from '../trackside/geo';
import { heroBoard, heroTimber, heroWall } from '../trackside/hero';
import { buoy } from '../trackside/props';
import { THEMES } from '../trackside/themes';
import { MURALS, MURAL_PANELS, cell, type Art } from './atlas';
import { F0, K, Model, surf } from './mesh';
import { EDGE_VIS } from './tuning';

const C = EDGE_VIS.color;
const body = surf(0xffffff, K.plastic, { rough: 0.62, tint: true });
const bodyDark = surf(0xc4c4c4, K.plastic, { rough: 0.7, tint: true, ao: 0.8 });
const galv = surf(C.galv, K.metal, { rough: 0.5, metal: 0.7 });
const steel = surf(C.steel, K.metal, { rough: 0.6, metal: 0.5 });
const rubber = surf(C.rubber, K.rubber, { rough: 0.9 });
const hole = surf(0x141414, K.rubber, { rough: 1, ao: 0.4 });
const conc = surf(C.concrete, K.concrete, { rough: 0.88 });
const retroW = surf(0xd8d6d0, K.retro, { rough: 0.4 });
const retroA = surf(0xd88a20, K.retro, { rough: 0.4 });
const yellowF = surf(C.frame, K.paint, { rough: 0.55, metal: 0.2 });
const redP = surf(C.red, K.plastic, { rough: 0.6 });
const hazard = surf(0xc8a02a, K.hazard, { rough: 0.6 });
const stripes = surf(0xc0402c, K.stripe, { rough: 0.45 });
const print = surf(0xffffff, K.sign, { rough: 0.45 });
const mural = surf(0xffffff, K.mural, { rough: 0.75 });
const back = surf(0x8d9092, K.metal, { rough: 0.55, metal: 0.6 });
const flash = surf(C.amber, K.flash, { rough: 0.35, glow: 5 });
const spin = surf(C.amber, K.spin, { rough: 0.35, glow: 6 });
const lamp = surf(0xfff0dc, K.lamp, { rough: 0.35, glow: 4 });
const theme = { ...THEMES.skyline, concrete: 0xd0d0d0 };

export interface ModelDef {
  /** Nominal length along the edge, for units laid end to end. */
  len: number;
  /** Footprint radius for clearance checks. */
  r: number;
  /** Contact shadow half extents [x, z], or 0 for none. */
  shade: [number, number];
  /** Outer distance override for the last level. */
  far?: number;
  /** Drop beyond the middle level. */
  small?: boolean;
  shadow?: boolean;
  /** Glowing points [x, y, z, mode] for distant glare. */
  glow?: [number, number, number, number][];
  build(m: Model): void;
}

/** Lens-type flashing beacon standing at height y. */
function beacon(m: Model, x: number, y: number, z: number) {
  const house = surf(0xc9952a, K.plastic, { rough: 0.55 });
  if (!m.mid) { m.box(x, y + 0.2, z, 0.2, 0.3, 0.12, flash); return; }
  m.box(x, y + 0.08, z, 0.17, 0.16, 0.11, house, 0.02);
  const f = new Frame([x, y + 0.28, z], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
  m.lathe(0, -0.04, 0, [[0.001, 0], [0.07, 0.005], [0.1, 0.025], [0.1, 0.055], [0.07, 0.075], [0.001, 0.08]], flash, 14, f);
  if (m.hi) { m.box(x, y + 0.17, z, 0.06, 0.04, 0.06, house); m.face([[x - 0.02, y + 0.1, z + 0.057], [x + 0.02, y + 0.1, z + 0.057], [x + 0.02, y + 0.14, z + 0.057], [x - 0.02, y + 0.14, z + 0.057]], [0, 0, 1], hole); }
}
function rotator(m: Model, x: number, y: number, z: number) {
  if (!m.mid) { m.box(x, y + 0.1, z, 0.16, 0.2, 0.16, spin); return; }
  m.lathe(x, y, z, [[0.09, 0], [0.09, 0.05], [0.075, 0.06]], rubber, 12);
  m.lathe(x, y + 0.06, z, [[0.075, 0], [0.072, 0.12], [0.055, 0.16], [0.001, 0.17]], spin, 12);
}

/** Moulded water-filled barricade, 2.0 x 0.5 x 0.9 m, with rounded shoulders and three narrow slots. */
export const WATER_H = 0.9;
function waterBarrier(m: Model) {
  const H = WATER_H;
  if (!m.mid) { m.extrude(-1, 1, [[0.25, 0], [0.13, H], [-0.13, H], [-0.25, 0]], body); return; }
  if (!m.hi) {
    m.extrude(-0.98, 0.98, [[0.25, 0], [0.24, 0.2], [0.15, 0.34], [0.12, H], [-0.12, H], [-0.15, 0.34], [-0.24, 0.2], [-0.25, 0]], body);
    for (const x of [-0.5, 0, 0.5]) m.face([[x - 0.04, 0.4, 0.152], [x + 0.04, 0.4, 0.152], [x + 0.04, 0.74, 0.134], [x - 0.04, 0.74, 0.134]], [0, 0, 1], bodyDark);
    m.face([[-0.3, 0.79, 0.132], [0.3, 0.79, 0.132], [0.3, 0.84, 0.129], [-0.3, 0.84, 0.129]], [0, 0, 1], retroW);
    return;
  }
  // Profile from the front foot over the crown to the back foot: [z, y, slot weight].
  const front: [number, number, number][] = [[0.245, 0, 0], [0.25, 0.14, 0], [0.215, 0.24, 0.2], [0.16, 0.33, 1], [0.135, 0.72, 1], [0.14, 0.78, 0], [0.132, 0.855, 0], [0.09, H, 0]];
  const prof = [...front, ...front.slice().reverse().filter((_, i) => i !== 2 && i !== 5).map(([z, y, w]) => [-z, y, w] as [number, number, number])];
  // Stations along the length: [x, end rounding, slot depth].
  const st: [number, number, number][] = [[-0.99, 0.6, 0], [-0.93, 1, 0]];
  for (const x of [-0.5, 0, 0.5]) st.push([x - 0.075, 1, 0], [x - 0.035, 1, 1], [x + 0.035, 1, 1], [x + 0.075, 1, 0]);
  st.push([0.93, 1, 0], [0.99, 0.6, 0]);
  const grid = prof.map(([z, y, w]) => st.map(([x, e, s]) => [x, y * (0.94 + 0.06 * e), (z - Math.sign(z) * 0.05 * w * s) * e] as V3));
  m.skin(grid, body, [0, 1, 0], (i, j) => (prof[i][1] < 0.1 ? 0.8 : 1 - 0.3 * prof[i][2] * st[j][2]));
  for (const [j, s] of [[0, -1], [st.length - 1, 1]] as const) m.face(grid.map((r) => r[j]), [s, 0, 0], body, undefined, 0.85);
  // Drain notches, fill cap and a reflective strip.
  for (const x of [-0.45, 0.45]) m.face([[x - 0.09, 0.005, 0.252], [x + 0.09, 0.005, 0.252], [x + 0.07, 0.06, 0.253], [x - 0.07, 0.06, 0.253]], [0, 0, 1], hole);
  m.tube([0.62, H - 0.005, 0], [0.62, H + 0.02, 0], 0.055, bodyDark, 10, true);
  for (const x of [-0.25, 0.25]) m.face([[x - 0.16, 0.79, 0.143], [x + 0.16, 0.79, 0.143], [x + 0.16, 0.84, 0.14], [x - 0.16, 0.84, 0.14]], [0, 0, 1], retroW);
}

/** Precast concrete barrier from the trackside kit. */
function concreteBarrier(m: Model) {
  const b = surf(0xffffff, K.concrete, { rough: 0.85, tint: true });
  if (m.hi) {
    m.adoptRun(4, 0.3, (c, st) => heroWall(c, st, theme, false), { tint: lin(0xd0d0d0) });
    m.extrude(-1.98, 1.98, [[0.2, 0], [0.05, 0.5], [0.05, 1.0], [-0.15, 1.0], [-0.25, 0]], b);
    return;
  }
  m.extrude(-1.99, 1.99, m.mid ? [[0.3, 0], [0.3, 0.1], [0.15, 0.42], [0.12, 1.05], [-0.2, 1.05], [-0.32, 0]] : [[0.3, 0], [0.12, 1.05], [-0.2, 1.05], [-0.32, 0]], b);
}

/** Plastic barricade: post on a rubber foot with two striped boards. */
function barricade(m: Model) {
  const x = -1;
  if (!m.mid) { for (const y of [0.45, 0.9]) m.face([[-1, y - 0.08, 0], [1, y - 0.08, 0], [1, y + 0.08, 0], [-1, y + 0.08, 0]], [0, 0, 1], stripes); m.face([[x - 0.04, 0, 0.01], [x + 0.04, 0, 0.01], [x + 0.04, 1.05, 0.01], [x - 0.04, 1.05, 0.01]], [0, 0, 1], redP); return; }
  m.lathe(x, 0, 0, [[0.22, 0], [0.22, 0.04], [0.16, 0.08], [0.06, 0.1]], rubber, 10);
  m.lathe(x, 0.08, 0, [[0.045, 0], [0.04, 0.95], [0.05, 0.97], [0.03, 1.02], [0.001, 1.03]], redP, 10);
  for (const y of [0.45, 0.9]) {
    m.g.box(F0, 0, y, 0.055, 1.96, 0.16, 0.025, stripes, m.hi);
    if (m.hi) { m.box(x, y, 0.02, 0.13, 0.2, 0.12, redP); m.box(x + 1.93, y, 0.02, 0.06, 0.2, 0.1, redP); }
  }
}

/** Yellow steel crowd barrier. */
function crowdBarrier(m: Model) {
  const y = surf(0xc29a2c, K.paint, { rough: 0.55, metal: 0.2 });
  const X = 1.05;
  if (!m.mid) { for (const h of [0.25, 1.05]) m.face([[-X, h - 0.05, 0], [X, h - 0.05, 0], [X, h + 0.05, 0], [-X, h + 0.05, 0]], [0, 0, 1], y); return; }
  for (const h of [0.25, 1.08]) m.tube([-X, h, 0], [X, h, 0], 0.022, y, 6);
  for (const s of [-1, 1]) { m.tube([s * X, 0.02, 0], [s * X, 1.08, 0], 0.022, y, 6); m.g.box(F0, s * 0.8, 0.012, 0, 0.06, 0.024, 0.6, y); m.tube([s * 0.8, 0.02, 0], [s * 0.8, 0.25, 0], 0.018, y, 5); }
  const n = m.hi ? 13 : 6;
  for (let i = 1; i < n; i++) { const x = -X + (2 * X * i) / n; m.g.tube([x, 0.25, 0], [x, 1.08, 0], m.hi ? 0.011 : 0.02, m.hi ? 0.011 : 0.02, y, 3); }
}

function cone(m: Model) {
  const o = surf(C.cone, K.plastic, { rough: 0.6 });
  const R = (y: number) => 0.15 - (y - 0.04) * 0.17;
  if (!m.mid) { m.g.lathe(F0, 0, 0, 0, [[0.17, 0], [0.03, 0.75]], o, 4); return; }
  m.box(0, 0.02, 0, 0.4, 0.04, 0.4, rubber, 0.015);
  const band = (a: number, b: number, s: Mat) => m.lathe(0, 0, 0, [[R(a), a], [R(b), b]], s, 14);
  band(0.04, 0.2, o); band(0.2, 0.28, retroW); band(0.28, 0.43, o); band(0.43, 0.56, retroW); band(0.56, 0.74, o);
  m.lathe(0, 0.74, 0, [[R(0.74), 0], [0.001, 0.012]], o, 14);
  if (m.hi) m.lathe(0, 0.04, 0, [[0.18, 0], [0.155, 0.03]], o, 14);
}

function sandbag(m: Model, x: number, y: number, z: number, a = 0) {
  const s = surf(0xa89c80, K.cloth, { rough: 0.95 });
  if (m.hi) m.g.blob([x, y + 0.07, z], 0.26 - a * 0.1, 0.09, 0.17 + a * 0.1, s, 8, 4, () => 0.3 + x); else m.g.box(F0, x, y + 0.07, z, 0.45, 0.14, 0.3, s);
}

/** Rectangular sign on a ballasted stand, with a rotating lamp. */
function board(art: Art, w: number, h: number, y0: number) {
  return (m: Model) => {
    const y = y0 + h / 2, px = w * 0.32;
    if (m.hi) {
      m.adopt((g) => heroBoard(g, F0, y, w, h, [-px, px], { ...theme, concrete: C.concrete }));
      m.print(0, y, 0.06, w, h, cell(art), print);
      for (const s of [-1, 1]) sandbag(m, s * px, 0.24, -0.5);
    } else {
      m.g.box(F0, 0, y, 0, w + 0.06, h + 0.06, 0.08, steel);
      m.print(0, y, 0.05, w, h, cell(art), print);
      for (const s of [-1, 1]) { m.g.box(F0, s * px, y0 / 2, -0.12, 0.07, y0, 0.07, galv); if (m.mid) m.g.box(F0, s * px, 0.1, -0.3, 0.5, 0.25, 0.9, conc); }
    }
    m.g.box(F0, 0, y0 + h + 0.1, -0.02, 0.05, 0.14, 0.05, galv);
    rotator(m, 0, y0 + h + 0.16, -0.02);
  };
}

/** Diamond warning sign on a yellow A-frame, with an optional arrow plate. */
function aFrame(art: Art, plate?: Art) {
  return (m: Model) => {
    const r = 0.62, y = plate ? 1.45 : 1.05;
    const f = Frame.at([0, 0, 0.25], 0).pitch(-0.14);
    for (const s of [-1, 1]) {
      const top = f.p(s * 0.3, y + 0.3, -0.05), foot = f.p(s * 0.42, 0, -0.05);
      m.g.tube(foot, top, 0.02, 0.02, yellowF, m.hi ? 6 : 3);
      if (m.mid) m.g.tube([s * 0.42, 0, -0.5], top, 0.02, 0.02, yellowF, m.hi ? 6 : 3);
      if (m.hi) { m.g.tube(f.p(s * 0.39, 0.4, -0.05), [s * 0.39, 0.4, -0.5 + ((top[2] + 0.5) * 0.4) / top[1]], 0.012, 0.012, yellowF, 4); sandbag(m, s * 0.42, 0, -0.5); }
    }
    if (m.mid) for (const h of [0.45, y + 0.28]) m.g.tube(f.p(-0.36, h, -0.04), f.p(0.36, h, -0.04), 0.018, 0.018, yellowF, 4);
    m.plate(0, y, -0.005, r, 4, back, f);
    m.printPoly(0, y, 0.01, r, 4, cell(art), print, f);
    if (plate) { m.g.box(f, 0, 0.6, -0.01, 0.9, 0.36, 0.02, back); m.print(0, 0.6, 0.005, 0.9, 0.36, cell(plate), print, f); }
  };
}

/** Lateral shift marker on a weighted stand. */
function marker(art: Art) {
  return (m: Model) => {
    m.g.box(F0, 0, 1.45, 0, 0.84, 1.05, 0.03, back);
    m.print(0, 1.45, 0.02, 0.84, 1.05, cell(art), print);
    m.g.box(F0, 0, 0.5, -0.05, 0.06, 1, 0.06, yellowF);
    if (m.mid) { m.box(0, 0.06, -0.05, 0.6, 0.12, 0.45, rubber, 0.03); m.g.box(F0, 0, 1.45, -0.04, 0.05, 1.1, 0.04, yellowF); }
    if (m.hi) for (const s of [-1, 1]) m.g.tube([s * 0.25, 0.1, -0.05], [0, 0.6, -0.05], 0.015, 0.015, yellowF, 4);
  };
}

/** Round mandatory sign clipped to the face of a barrier. */
function clipSign(art: Art) {
  return (m: Model) => {
    const n = m.hi ? 20 : 10;
    m.plate(0, 0.62, 0.2, 0.32, n, back); m.printPoly(0, 0.62, 0.215, 0.32, n, cell(art), print);
    if (m.mid) { m.g.box(F0, 0, 0.8, 0.17, 0.06, 0.26, 0.06, steel); m.g.box(F0, 0, 0.92, 0.08, 0.06, 0.04, 0.22, steel); }
  };
}

/** Trailer-mounted sequential arrow board. */
function arrowBoard(m: Model) {
  const dark = surf(0x232425, K.paint, { rough: 0.6 });
  m.box(0, 2.5, 0, 2.4, 1.3, 0.14, dark, 0.03, F0, true);
  const dots: [number, number][] = [];
  for (let i = 0; i < 8; i++) dots.push([0.9 - i * 0.24, 0]);
  for (let i = 1; i < 3; i++) for (const s of [-1, 1]) dots.push([-0.78 + i * 0.22, s * i * 0.2]);
  for (const [x, y] of dots) {
    const led = surf(C.amber, K.chase, { rough: 0.4, glow: 6 });
    const f = new Frame([x, 2.5 + y, 0.075], [1, 0, 0], [0, 0, 1], [0, -1, 0]);
    if (m.hi) { m.lathe(0, 0, 0, [[0.08, 0], [0.07, 0.03], [0.001, 0.05]], led, 8, f); m.g.box(F0, x, 2.5 + y + 0.09, 0.12, 0.18, 0.015, 0.1, dark, true); }
    else m.face([[x - 0.08, 2.42 + y, 0.08], [x + 0.08, 2.42 + y, 0.08], [x + 0.08, 2.58 + y, 0.08], [x - 0.08, 2.58 + y, 0.08]], [0, 0, 1], led);
  }
  m.g.box(F0, 0, 1.2, -0.15, 0.12, 1.6, 0.12, galv);
  m.box(0, 0.5, -0.5, 1.5, 0.12, 1.6, yellowF);
  m.box(0, 0.8, -0.6, 1.0, 0.5, 0.8, surf(0xb8b4aa, K.paint, { rough: 0.6 }));
  if (m.mid) {
    for (const s of [-1, 1]) { m.tube([s * 0.78, 0.28, -0.5], [s * 0.95, 0.28, -0.5], 0.28, rubber, 12, true); m.g.box(F0, s * 0.7, 0.22, 0.25, 0.06, 0.45, 0.06, galv); }
    m.face([[-0.75, 0.45, 0.305], [0.75, 0.45, 0.305], [0.75, 0.56, 0.305], [-0.75, 0.56, 0.305]], [0, 0, 1], stripes);
    const p = Frame.at([0, 3.25, -0.3], 0).pitch(0.5);
    m.g.box(p, 0, 0, 0, 1.4, 0.04, 0.8, surf(0x1e2a40, K.plastic, { rough: 0.3, metal: 0.4 }), true);
  }
}

const HW = 2.4, HH = 2.6;

/** Painted hoarding panel with capping, plinth and rear bracing. */
function hoarding(art?: Art, part = 0, notice?: Art, kind: 'plain' | 'band' | 'window' = 'plain') {
  return (m: Model) => {
    const x = HW / 2, sheet = surf(0xffffff, art ? K.paint : K.sheet, { rough: 0.6, tint: true });
    const cap = surf(0x9a9c9a, K.metal, { rough: 0.55, metal: 0.4 });
    const trim = surf(kind === 'band' ? 0x2f4a6a : 0x8c8f8e, K.paint, { rough: 0.6 });
    if (!m.mid) {
      m.face([[-x, -0.3, 0.04], [x, -0.3, 0.04], [x, HH, 0.04], [-x, HH, 0.04]], [0, 0, 1], sheet);
      m.face([[-x, -0.3, -0.04], [x, -0.3, -0.04], [x, HH, -0.04], [-x, HH, -0.04]], [0, 0, -1], sheet);
      if (art) m.print(0, 1.3, 0.05, HW, 2.5, cell(art, part, MURAL_PANELS), mural);
      else if (kind === 'band') m.face([[-x, 2.15, 0.05], [x, 2.15, 0.05], [x, HH, 0.05], [-x, HH, 0.05]], [0, 0, 1], trim);
      return;
    }
    m.g.box(F0, 0, (HH + 0.1) / 2, 0, HW - 0.012, HH - 0.1, 0.06, sheet);
    m.g.box(F0, 0, -0.15, 0, HW, 0.6, 0.14, conc);
    m.g.box(F0, 0, HH + 0.02, 0, HW, 0.05, 0.12, cap, m.hi);
    if (art) m.print(0, 1.36, 0.034, HW - 0.012, 2.4, cell(art, part, MURAL_PANELS), mural);
    else if (m.hi) for (let i = 0; i < 4; i++) {
      // Shallow pressed ribs.
      const cx = -x + 0.3 + i * 0.6, rib = surf(0xf6f6f6, K.sheet, { rough: 0.6, tint: true });
      m.face([[cx - 0.05, 0.15, 0.042], [cx + 0.05, 0.15, 0.042], [cx + 0.05, HH - 0.02, 0.042], [cx - 0.05, HH - 0.02, 0.042]], [0, 0, 1], rib);
      m.face([[cx - 0.09, 0.15, 0.03], [cx - 0.05, 0.15, 0.042], [cx - 0.05, HH - 0.02, 0.042], [cx - 0.09, HH - 0.02, 0.03]], [-0.3, 0, 0.95], rib);
      m.face([[cx + 0.05, 0.15, 0.042], [cx + 0.09, 0.15, 0.03], [cx + 0.09, HH - 0.02, 0.03], [cx + 0.05, HH - 0.02, 0.042]], [0.3, 0, 0.95], rib);
    }
    if (kind === 'band') m.g.box(F0, 0, 2.38, 0.045, HW, 0.42, 0.012, trim);
    if (kind === 'window') {
      // Viewing window into the site.
      m.g.box(F0, 0, 1.5, 0.05, 1.0, 0.7, 0.03, steel);
      m.print(0, 1.5, 0.068, 0.9, 0.6, cell('view'), print);
    }
    m.g.box(F0, -x, 1.36, 0.035, art ? 0.015 : 0.03, 2.44, art ? 0.01 : 0.025, cap);
    // Rear post and raking strut.
    m.g.box(F0, -x + 0.05, 1.25, -0.08, 0.08, 2.5, 0.08, galv);
    m.g.tube([-x + 0.05, 2.0, -0.1], [-x + 0.05, 0.1, -1.3], 0.03, 0.03, galv, m.hi ? 6 : 3);
    if (m.hi) {
      for (const y of [0.6, 2.1]) m.g.box(F0, 0, y, -0.06, HW, 0.06, 0.05, galv);
      m.box(-x + 0.05, 0.12, -1.3, 0.45, 0.3, 0.45, conc, 0.03);
    }
    if (notice) { m.g.box(F0, 0, 1.6, 0.06, 1.0, 0.75, 0.02, back); m.print(0, 1.6, 0.075, 1.0, 0.75, cell(notice), print); }
  };
}

/** Two-leaf site gate, 4.8 m wide, with a beacon over one post. */
function gate(m: Model) {
  const W = HW * 2, x = W / 2, leaf = surf(0xffffff, K.sheet, { rough: 0.6, tint: true }), post = surf(0x4a4f55, K.paint, { rough: 0.55, metal: 0.3 });
  m.g.box(F0, 0, 1.3, -0.08, W - 0.3, 2.4, 0.06, leaf);
  for (const s of [-1, 1]) m.g.box(F0, s * (x - 0.1), 1.35, -0.05, 0.2, 3.1, 0.2, post);
  m.face([[-x + 0.2, 0.3, -0.045], [x - 0.2, 0.3, -0.045], [x - 0.2, 0.5, -0.045], [-x + 0.2, 0.5, -0.045]], [0, 0, 1], hazard);
  if (!m.mid) return;
  m.g.box(F0, 0, 1.3, -0.04, 0.04, 2.4, 0.03, post);
  m.print(-1.1, 1.6, -0.04, 0.9, 0.68, cell('danger'), print);
  m.print(1.1, 1.6, -0.04, 0.8, 0.62, cell('site'), print);
  beacon(m, x - 0.1, 2.9, -0.05);
  if (m.hi) {
    for (const s of [-1, 1]) {
      for (const y of [0.15, 1.2, 2.45]) m.g.box(F0, s * 1.12, y, -0.04, 2.2, 0.06, 0.03, post);
      m.g.beam(F0, [s * 0.1, 0.2, -0.04], [s * 2.1, 1.2, -0.04], 0.025, post);
      m.g.box(F0, s * 0.12, 1.1, 0.0, 0.03, 0.3, 0.05, galv);
    }
    m.g.box(F0, 0, -0.1, 0.3, W, 0.24, 0.9, conc);
  }
}

/** Half-height hoarding with an open mesh above, used beside junctions. */
function halfHoard(m: Model) {
  const x = HW / 2, sheet = surf(0xffffff, K.ribbed, { rough: 0.65, tint: true });
  m.g.box(F0, 0, 0.3, 0, HW - 0.01, 1.0, 0.06, sheet);
  m.face([[-x, 0.62, 0.035], [x, 0.62, 0.035], [x, 0.76, 0.035], [-x, 0.76, 0.035]], [0, 0, 1], hazard);
  m.g.box(F0, -x + 0.03, 1.0, -0.02, 0.06, 2.2, 0.06, galv);
  m.g.box(F0, 0, 2.08, -0.02, HW, 0.05, 0.05, galv);
  if (m.hi) {
    for (let i = 1; i < 6; i++) m.g.box(F0, -x + (HW * i) / 6, 1.44, -0.02, 0.02, 1.28, 0.02, galv);
    m.g.box(F0, 0, 1.44, -0.02, HW, 0.02, 0.02, galv);
  }
}

/** Lamp arm over hoarding. */
function hoardLamp(m: Model) {
  m.g.box(F0, 0, 2.9, -0.1, 0.07, 1.2, 0.07, galv);
  m.g.tube([0, 3.45, -0.1], [0, 3.6, 0.7], 0.025, 0.025, galv, 4);
  m.box(0, 3.58, 0.78, 0.4, 0.1, 0.26, steel, 0.02);
  m.face([[-0.17, 3.525, 0.68], [0.17, 3.525, 0.68], [0.17, 3.525, 0.88], [-0.17, 3.525, 0.88]], [0, -1, 0], lamp);
}

/** Portable floodlight on a tripod mast. The head aims forward and down. */
export const WORK_LAMP: V3 = [0, 3.6, 0.15];
function workLamp(m: Model) {
  const [x, y, z] = WORK_LAMP, f = Frame.at([x, y, z], 0).pitch(0.6);
  m.g.box(F0, 0, 1.9, 0, 0.06, 3.4, 0.06, galv);
  m.box(0, 0, 0, 0.9, 0.3, 0.14, steel, 0.02, f, true);
  m.face([f.p(-0.4, -0.11, 0.075), f.p(0.4, -0.11, 0.075), f.p(0.4, 0.11, 0.075), f.p(-0.4, 0.11, 0.075)], f.d(0, 0, 1), lamp);
  m.g.box(F0, 0, 0.3, -0.35, 0.6, 0.5, 0.45, yellowF);
  if (!m.mid) return;
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; m.g.tube([0, 1.0, 0], [Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6], 0.02, 0.02, yellowF, 4); }
  if (m.hi) { m.g.box(F0, 0, 1.6, 0, 0.09, 0.08, 0.09, steel); m.g.tube([0.05, 3.4, -0.04], [0.05, 0.5, -0.2], 0.012, 0.012, rubber, 3); sandbag(m, 0.45, 0, 0.25); }
}

/** Green chain-link fence bay. The mesh itself is drawn by the fence layer. */
function fence(m: Model) {
  const g = surf(C.fence, K.paint, { rough: 0.6, metal: 0.3 }), x = -1.5;
  if (!m.mid) { m.face([[x - 0.05, 0, 0], [x + 0.05, 0, 0], [x + 0.05, 2.1, 0], [x - 0.05, 2.1, 0]], [0, 0, 1], g); m.face([[-1.5, 2.0, 0], [1.5, 2.0, 0], [1.5, 2.1, 0], [-1.5, 2.1, 0]], [0, 0, 1], g); return; }
  m.tube([x, -0.2, 0], [x, 2.15, 0], 0.035, g, 8, true);
  m.tube([-1.5, 2.05, 0], [1.5, 2.05, 0], 0.022, g, 6);
  m.g.box(F0, 0, -0.1, 0, 3, 0.4, 0.15, conc);
  if (m.hi) {
    m.g.tube([-1.5, 0.2, 0.01], [1.5, 0.2, 0.01], 0.006, 0.006, g, 3);
    m.g.tube([x, 2.1, 0], [x, 2.5, -0.35], 0.025, 0.025, g, 5);
    for (const t of [0.4, 0.9]) m.g.tube([-1.5, 2.1 + 0.4 * t, -0.35 * t], [1.5, 2.1 + 0.4 * t, -0.35 * t], 0.006, 0.006, steel, 3);
    for (const y of [0.5, 1.1, 1.7]) m.tube([x, y, 0], [x, y + 0.03, 0], 0.045, g, 8);
  }
}

/** Timber post-and-rail from the trackside kit. */
function timber(m: Model) {
  if (m.hi) { m.adoptRun(2.6, 0.1, (c, st) => heroTimber(c, st), { dropLast: true }); return; }
  const w = surf(0x75604c, K.wood, { rough: 0.88 });
  m.g.box(F0, -1.3, 0.5, -0.07, 0.16, 1.4, 0.16, w);
  for (const y of [0.53, 1.03]) m.g.box(F0, 0, y, 0.06, 2.6, 0.16, 0.08, w);
}

/** Boom section: closely strung floats on a cable, each a little different. */
function boom(v: number) {
  return (m: Model) => {
    const f = surf(0xffffff, K.float, { rough: 0.55, tint: true });
    if (!m.mid) { m.extrude(-3, 3, [[0.36, -0.1], [0.24, 0.34], [-0.24, 0.34], [-0.36, -0.1]], f, false); return; }
    const J = [[0.02, 1.0, 0xff, 0.05], [-0.04, 0.95, 0xe6, -0.06], [0.05, 1.05, 0xf2, 0.02], [-0.01, 0.98, 0xd8, 0.08]];
    for (let i = 0; i < 4; i++) {
      const [dy, k, g, yaw] = J[(i + v * 3 + (v ? i >> 1 : 0)) % 4], x = -2.25 + i * 1.5 + (v ? dy : -dy), R = 0.37 * k, L = 1.36;
      const c = Math.cos(yaw), s = Math.sin(yaw), mat2 = surf((g << 16) | (g << 8) | (g - 8), K.float, { rough: 0.55, tint: true });
      const fr = new Frame([x, 0.04 + dy * 0.6, dy], [s, 0, c], [c, dy * 0.5, -s], UP);
      const prof: [number, number][] = m.hi ? [[0.1, 0], [R * 0.8, 0.05], [R, 0.16], [R, L - 0.16], [R * 0.8, L - 0.05], [0.1, L]] : [[R * 0.7, 0], [R, 0.2], [R, L - 0.2], [R * 0.7, L]];
      m.lathe(0, -L / 2, 0, prof, mat2, m.hi ? 9 : 8, fr);
      if (m.hi && (i + v) % 2 === 0) m.lathe(0, -0.5, 0, [[R + 0.006, 0], [R + 0.006, 0.1]], retroW, 9, fr);
    }
    m.g.tube([-3, 0.05, 0], [3, 0.05, 0], 0.035, 0.035, rubber, 3);
  };
}

/** Lit special-mark buoy: float collar, lattice tower, radar reflector and cross topmark. */
function markBuoy(m: Model) {
  const y = surf(C.buoy, K.float, { rough: 0.55 }), p = surf(0xc89a26, K.paint, { rough: 0.6, metal: 0.2 });
  const panel = surf(0x1c2638, K.plastic, { rough: 0.3, metal: 0.4 });
  m.lathe(0, 0, 0, m.mid ? [[0.8, -0.4], [1.0, -0.05], [1.02, 0.45], [0.95, 0.62], [0.7, 0.7], [0.001, 0.72]] : [[1, -0.3], [1, 0.7], [0.01, 0.7]], y, 20);
  if (m.mid) m.lathe(0, 0.22, 0, [[1.03, 0], [1.08, 0.07], [1.03, 0.15]], rubber, 20);
  if (m.mid) m.lathe(0, 0.7, 0, [[0.5, 0], [0.46, 0.5], [0.001, 0.52]], p, 12);
  const leg = (i: number, h: number): V3 => { const a = (i * Math.PI) / 2 + 0.785, r = 0.62 - h * 0.2; return [Math.cos(a) * r, 0.7 + h, Math.sin(a) * r]; };
  if (!m.mid) m.lathe(0, 0.7, 0, [[0.55, 0], [0.28, 1.8], [0.001, 1.8]], p, 4);
  else for (let i = 0; i < 4; i++) {
    m.g.tube(leg(i, 0), leg(i, 1.8), 0.035, 0.03, p, m.hi ? 6 : 3);
    m.g.tube(leg(i, 1.8), leg(i + 1, 1.8), 0.025, 0.025, p, 3);
    const a = (i * Math.PI) / 2, f = Frame.at([Math.cos(a) * 0.36, 1.75, Math.sin(a) * 0.36], Math.atan2(Math.cos(a), Math.sin(a))).pitch(-0.2);
    // Daymark plates on two faces, solar panels on the others.
    if (i % 2) m.g.box(f, 0, 0, 0.02, 0.5, 0.55, 0.03, panel, m.hi);
    else { m.g.box(f, 0, 0.05, 0.02, 0.56, 0.7, 0.03, p, m.hi); if (m.hi) m.print(0, 0.05, 0.04, 0.5, 0.6, cell('buoyMark'), print, f); }
    if (m.hi) { m.g.tube(leg(i, 0.5), leg(i + 1, 0.5), 0.02, 0.02, p, 3); m.g.tube(leg(i, 0.5), leg(i + 1, 1.8), 0.015, 0.015, p, 3); }
  }
  m.g.box(F0, 0, 2.52, 0, 0.5, 0.05, 0.5, p);
  if (m.hi) for (const a of [0, 1.571]) m.g.box(Frame.at([0, 2.0, 0], a), 0, 0, 0, 0.3, 0.3, 0.01, galv);
  m.lathe(0, 2.55, 0, [[0.1, 0], [0.1, 0.08]], rubber, 8);
  m.lathe(0, 2.63, 0, [[0.08, 0], [0.08, 0.14], [0.001, 0.18]], flash, 8);
  m.g.tube([0.2, 2.5, 0], [0.2, 3.1, 0], 0.03, 0.03, p, 4);
  for (const a of [0.785, -0.785]) { const f = new Frame([0.2, 3.25, 0], [Math.cos(a), Math.sin(a), 0], [-Math.sin(a), Math.cos(a), 0], [0, 0, 1]); m.g.box(f, 0, 0, 0, 0.75, 0.13, 0.04, p, true); }
  if (m.hi) for (let i = 0; i < 3; i++) { const a = i * 2.094; m.g.box(Frame.at([Math.cos(a) * 0.8, 0.72, Math.sin(a) * 0.8], -a), 0, 0, 0, 0.04, 0.14, 0.16, steel); }
}

/** Floating warning board. */
function floatSign(m: Model) {
  const y = surf(C.buoy, K.float, { rough: 0.55 });
  m.box(0, 0.1, 0, 2.0, 0.7, 1.2, y, 0.12);
  for (const s of [-1, 1]) m.g.box(F0, s * 0.6, 1.1, -0.05, 0.07, 1.4, 0.07, galv);
  m.g.box(F0, 0, 1.6, 0, 1.8, 1.23, 0.04, back);
  m.print(0, 1.6, 0.025, 1.8, 1.23, cell('keepAway'), print);
  beacon(m, 0, 2.22, 0);
}

/** Small marker from the trackside kit. */
function smallBuoy(m: Model) {
  if (m.mid) m.adopt((g) => buoy(g, [0, 0, 0], C.buoy, 0.9, true));
  else m.g.lathe(F0, 0, -0.2, 0, [[0.55, 0], [0.25, 1.5], [0.01, 1.8]], surf(C.buoy, K.float), 4);
}

/** Site clutter behind a closure: stacked spare cones and a pallet of blocks. */
function clutter(m: Model) {
  const wood = surf(0x8a7050, K.wood, { rough: 0.9 });
  m.box(0, 0.07, 0, 1.2, 0.14, 1.0, wood);
  m.box(0, 0.5, 0, 1.1, 0.72, 0.9, conc, 0.03);
  if (m.hi) for (const x of [-0.3, 0.3]) m.g.box(F0, x, 0.5, 0, 0.04, 0.73, 0.91, surf(0x2f5a8a, K.plastic));
  const o = surf(C.cone, K.plastic);
  m.box(1.1, 0.1, 0.1, 0.4, 0.2, 0.4, rubber);
  m.lathe(1.1, 0.2, 0.1, [[0.15, 0], [0.08, 0.4], [0.06, 0.52], [0.03, 0.75]], [o, retroW, o], 10);
  sandbag(m, -1.0, 0, 0.1); sandbag(m, -1.05, 0.14, 0.15, 0.3);
}

const none: [number, number] = [0, 0];
const unit = (len: number, d: number, build: (m: Model) => void, o: Partial<ModelDef> = {}): ModelDef => ({ len, r: d + 0.3, shade: [len / 2 + 0.3, d + 0.5], shadow: true, build, ...o });
const signDef = (art: Art, w: number, h: number, y0: number): ModelDef => ({ len: w, r: w / 2, shade: [w / 2 + 0.3, 0.8], shadow: true, far: 320, glow: [[0, y0 + h + 0.28, 0, 1]], build: board(art, w, h, y0) });
const stand = (build: (m: Model) => void): ModelDef => ({ len: 1.2, r: 0.6, shade: [0.7, 0.6], far: 200, build });

export const MODELS: Record<string, ModelDef> = {
  water: unit(2, 0.25, waterBarrier),
  concrete: unit(4, 0.3, concreteBarrier),
  barricade: unit(2, 0.15, barricade, { shadow: false, far: 180 }),
  crowd: unit(2.2, 0.2, crowdBarrier, { shadow: false, far: 160 }),
  hoard: unit(HW, 0.15, hoarding(), { far: 340 }),
  hoardNotice: unit(HW, 0.15, hoarding(undefined, 0, 'danger'), { far: 340 }),
  hoardSite: unit(HW, 0.15, hoarding(undefined, 0, 'site'), { far: 340 }),
  hoardBand: unit(HW, 0.15, hoarding(undefined, 0, undefined, 'band'), { far: 340 }),
  hoardWindow: unit(HW, 0.15, hoarding(undefined, 0, undefined, 'window'), { far: 340 }),
  gate: unit(HW * 2, 0.15, gate, { far: 340, glow: [[HW - 0.1, 3.18, -0.05, 0]] }),
  workLamp: { len: 1.2, r: 0.6, shade: [0.7, 0.7], far: 200, glow: [[0, 3.55, 0.25, 3]], build: workLamp },
  halfHoard: unit(HW, 0.1, halfHoard),
  fence: unit(3, 0.1, fence, { shadow: false, shade: [1.6, 0.35] }),
  timber: unit(2.6, 0.15, timber, { shadow: false, far: 200 }),
  boom: { len: 6, r: 0.4, shade: none, far: 400, build: boom(0) },
  boomB: { len: 6, r: 0.4, shade: none, far: 400, build: boom(1) },
  cone: { len: 0.4, r: 0.25, shade: [0.4, 0.4], small: true, build: cone },
  beacon: { len: 0.2, r: 0.1, shade: none, glow: [[0, 0.28, 0, 0]], far: 300, build: (m) => beacon(m, 0, 0, 0) },
  closed: signDef('closed', 1.5, 1.8, 1.2),
  closedHigh: signDef('closed', 1.5, 1.8, 1.5),
  diversionHigh: signDef('diversion', 1.7, 1.82, 1.5),
  diversion: signDef('diversion', 1.8, 1.93, 1.2),
  pathClosed: signDef('noAccess', 1.5, 0.82, 1.2),
  works: stand(aFrame('works')),
  slow: stand(aFrame('slow')),
  divertL: stand(aFrame('hazard', 'arrowL')),
  divertR: stand(aFrame('hazard', 'arrowR')),
  chevL: stand(marker('chevL')),
  chevR: stand(marker('chevR')),
  keepL: { len: 0.8, r: 0.3, shade: none, far: 160, build: clipSign('keepL') },
  keepR: { len: 0.8, r: 0.3, shade: none, far: 160, build: clipSign('keepR') },
  arrowBoard: { len: 2.4, r: 1.3, shade: [1.4, 1.3], shadow: true, far: 320, build: arrowBoard },
  hoardLamp: { len: 0.4, r: 0.2, shade: none, glow: [[0, 3.5, 0.78, 3]], far: 300, build: hoardLamp },
  markBuoy: { len: 2, r: 1, shade: none, far: 600, glow: [[0, 2.72, 0, 0]], build: markBuoy },
  floatSign: { len: 2, r: 1, shade: none, far: 400, glow: [[0, 2.5, 0, 0]], build: floatSign },
  buoy: { len: 1.2, r: 0.6, shade: none, far: 300, glow: [[0, 1.7, 0, 3]], build: smallBuoy },
  clutter: { len: 2.4, r: 1.2, shade: [1.5, 0.9], small: true, build: clutter },
};
for (const a of MURALS) for (let i = 0; i < MURAL_PANELS; i++) MODELS[`${a}${i}`] = unit(HW, 0.15, hoarding(a, i), { far: 340 });

