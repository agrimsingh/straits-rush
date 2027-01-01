import type { HeroMesh, HeroSurface } from '../../api';
import type { Vec2 } from '../../../core/types';
import { at, beam, BOX, extrude, F, hash, P, rounded, SIDES, tube, W } from './kit';
import type { Lod, Path } from './kit';
import { letters } from './facade';
import { GLASS, H, M } from './look';
import { enclosure, fan } from './tower';

/** Podium outline in grid space. Side 0 south, 1 east, 2 north, 3 west, 4 south-west; arc 2 is the broad NE curve. */
const CORNERS: Vec2[] = [[33.5, -34.6], [-7.6, -34.0], [-9.6, 1.8], [41.2, 1.8], [41.2, -20.4]];
const RADII = [0.6, 0.4, 15, 0.6, 0.6];

export function podiumPlan(lod: Lod) {
  return rounded(CORNERS.map(([u, v]) => P(u, v)), RADII, lod === 0 ? [1, 1, 18, 1, 1] : lod === 1 ? [1, 1, 9, 1, 1] : [1, 1, 5, 1, 1]);
}

const CAV = 0.6; // parapet thickness

/** Four-arm point fixing on a joint. Kept within 3.5 cm of the skin so it never covers a baked light sample. */
function spider(m: HeroMesh, path: Path, s: number, h: number, fine: boolean) {
  const f = path.frameAt(s), d = 0.034;
  m.use(M.fixing);
  const disc = (x: number, y: number, r: number, n: number, dd: number) => m.poly(Array.from({ length: n }, (_, k) => at(f, x + Math.cos((k / n) * 6.2832) * r, y + Math.sin((k / n) * 6.2832) * r, dd)));
  if (!fine) { disc(0, h, 0.11, 4, d); return; }
  for (const g of [1, -1]) {
    const x = 0.12, y = 0.12 * g, w = 0.018;
    m.poly([at(f, -x, h - y + w * 1.4, d - 0.004), at(f, -x, h - y - w * 1.4, d - 0.004), at(f, x, h + y - w * 1.4, d - 0.004), at(f, x, h + y + w * 1.4, d - 0.004)]);
  }
  for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) disc(a * 0.12, h + b * 0.12, 0.04, 6, d);
  disc(0, h, 0.05, 6, d);
}

/** Night level of the tenancy behind one group of three bays and one storey (two rows). */
function tenancy(g: number, st: number) {
  const run = hash(Math.floor((g + st * 2) / 3), st, 90), on = [0.3, 0.5, 0.2, 0.4][st];
  return run < on ? 0.6 + hash(g, st, 93) * 0.4 : 0;
}
const GLOW = ['#ffd6a4', '#ffe2c0', '#fff0de', '#ffdcb2'];
const glowCol = (g: number, st: number) => GLOW[(st + (g >> 2)) % 4];
/** Frosted field, optionally backlit. */
const field = (base: HeroSurface, g: number, st: number, k: number): HeroSurface => {
  const t = tenancy(g, st) * k;
  return t > 0 ? { ...base, glow: +(t * 0.045).toFixed(3), glowColor: glowCol(g, st) } : base;
};

function screen(m: HeroMesh, lod: Lod, path: Path, A: number, B: number, y0: number, y1: number) {
  const n = 3 * Math.round((B - A) / 5.1), w = (B - A) / n, G3 = n / 3;
  const PIL = 0.36, OUT = 0.12; // half width and projection of the wide pale strips
  if (lod > 0) {
    // Overlays stay inside the 4 cm light-sample offset.
    const fr = Array.from({ length: G3 }, (_, g) => path.frame(A + g * 3 * w, A + (g + 1) * 3 * w));
    fr.forEach((f, g) => { for (let st = 0; st < 4; st++) { m.use(field(M.screen[0], g, st, 0.6)); m.rect(f, 0, y0 + st * 4, f.len, y0 + st * 4 + 4, 0); } });
    m.use(M.frit);
    for (const f of fr) {
      m.rect(f, 0, y0, PIL * 1.6, y1, 0.02);
      if (lod === 1) {
        for (let k = 1; k < 3; k++) m.rect(f, (f.len * k) / 3 - 0.06, y0, (f.len * k) / 3 + 0.06, y1, 0.02);
        for (let j = 1; j < H.rows; j++) m.rect(f, 0, y0 + j * 2 - 0.08, f.len, y0 + j * 2 + 0.08, 0.025);
      }
    }
    return;
  }
  const bays = Array.from({ length: n }, (_, i) => {
    const s0 = A + i * w, f = path.frame(s0, s0 + w);
    return { f, a: i % 3 === 0 ? PIL + 0.12 : 0, b: f.len - (i % 3 === 2 ? PIL + 0.12 : 0), g: Math.floor(i / 3) };
  });
  // Wide strips, outermost and emitted first so nothing darkens their light samples.
  m.use(M.frit);
  for (let g = 0; g <= G3; g++) {
    const f = path.frameAt(A + g * 3 * w), a = g === 0 ? 0 : -PIL - 0.02, b = g === G3 ? 0 : PIL + 0.02;
    m.rect(f, a + 0.04, y0, b - 0.04, y1, OUT);
  }
  // Frosted fields
  bays.forEach(({ f, a, b, g }, i) => {
    for (let j = 0; j < H.rows; j++) {
      const h0 = y0 + j * H.row, h1 = h0 + H.row, st = j >> 1, base = M.screen[Math.floor(hash(i, j, 33) * 3)];
      if (tenancy(g, st) > 0) {
        const ks = j % 2 ? [0.7, 0.85, 1, 1, 0.85] : [0.25, 0.32, 0.4, 0.5, 0.6], v = 0.8 + hash(i, st, 94) * 0.4;
        ks.forEach((k, q) => { m.use(field(base, g, st, k * v)); m.rect(f, a, h0 + q * 0.4, b, h0 + (q + 1) * 0.4, 0); });
      } else if (j % 2 === 0) {
        // slab edge faintly visible through the lower panes
        m.use(base); m.rect(f, a, h0, b, h1, 0);
        m.use(M.ghost); m.rect(f, a, h0 + 0.1, b, h0 + 0.5, 0.008);
      } else { m.use(base); m.rect(f, a, h0, b, h1, 0); }
    }
  });
  // Fritted borders and transoms
  bays.forEach(({ f, a, b }, i) => {
    m.use(M.frit2);
    if (i % 3 === 0) m.rect(f, PIL - 0.05, y0, a, y1, 0);
    if (i % 3 === 2) m.rect(f, b, y0, f.len - PIL + 0.05, y1, 0);
    if (i % 3 !== 0) m.rect(f, a, y0, a + 0.07, y1, 0.012);
    if (i % 3 !== 2) m.rect(f, b - 0.07, y0, b, y1, 0.012);
    for (let j = 1; j < H.rows; j++) { const h = y0 + j * H.row; m.rect(f, a, h - 0.1, b, h + 0.1, 0.014); }
  });
  // Sides of the wide strips and their inset lines
  for (let g = 0; g <= G3; g++) {
    const f = path.frameAt(A + g * 3 * w), a = g === 0 ? 0 : -PIL - 0.02, b = g === G3 ? 0 : PIL + 0.02;
    m.use(M.frit2);
    m.quad(at(f, a, y0, -0.03), at(f, a + 0.04, y0, OUT), at(f, a + 0.04, y1, OUT), at(f, a, y1, -0.03));
    m.quad(at(f, b - 0.04, y0, OUT), at(f, b, y0, -0.03), at(f, b, y1, -0.03), at(f, b - 0.04, y1, OUT));
    m.use(M.fritEdge);
    for (const s of g === 0 || g === G3 ? [(a + b) / 2] : [-0.17, 0.17]) m.rect(f, s - 0.025, y0, s + 0.025, y1, OUT + 0.01);
  }
  // Outer glass skin for reflections
  m.use(M.sheen);
  bays.forEach(({ f, a, b }) => { for (let j = 0; j < H.rows; j++) m.rect(f, a, y0 + j * 2 + 0.1, b, y0 + j * 2 + 1.9, 0.02); });
  // Slim metal rails in the joints
  m.use(M.rail);
  bays.forEach(({ f, a, b }, i) => {
    for (let j = 1; j < H.rows; j++) { const h = y0 + j * H.row; m.rect(f, a, h - 0.02, b, h + 0.02, 0.025); }
    if (i % 3 !== 0) m.rect(f, -0.018, y0, 0.018, y1, 0.025);
  });
  for (let i = 1; i < n; i++) for (let j = 1; j < H.rows; j++) {
    const s = A + i * w, h = y0 + j * H.row;
    if (i % 3) spider(m, path, s, h, j <= 5);
  }
}

export function buildPodium(m: HeroMesh, lod: Lod, G: number) {
  const { path, runs } = podiumPlan(lod);
  const y0 = G + H.screen0, y1 = G + H.screen1, ys = G + H.soffit, yd = G + H.deck;
  const east = runs.find((r) => r.kind === 'side' && r.i === 1)!, north = runs.find((r) => r.kind === 'side' && r.i === 2)!;
  const A = east.s0, B = north.s1;

  // Soffit
  m.use(M.soffit); m.cap(path.ringAt(-0.15), ys, true);

  // Rear faces: plainer curtain wall
  for (const r of runs) {
    if (r.s0 >= A - 0.01 && r.s1 <= B + 0.01) continue;
    m.use(M.screen[0]); r.path.wall(m, y0, y1, 0);
    if (r.kind === 'side' && lod < 2) {
      const f = r.f, n = Math.round(f.len / 5), w = f.len / n;
      for (let j = 0; j < 3; j++) for (let i = 0; i < n; i++) {
        const h = y0 + 1.5 + j * 4.8;
        m.pane(f, i * w + 0.5, h, (i + 1) * w - 0.5, h + 2.4, 0.03, { room: 'office-open', tint: GLASS, lit: hash(i, j, r.i + 60) < 0.25 ? 0.6 : 0, kelvin: 3600, blind: 0.4, seed: 500 + i * 3 + j });
      }
      if (lod === 0) { m.use(M.trim); for (let j = 0; j <= 3; j++) extrude(m, f, 0, f.len, [[0, y0 + 0.6 + j * 4.8], [0.15, y0 + 0.6 + j * 4.8], [0.15, y0 + 0.9 + j * 4.8], [0, y0 + 0.9 + j * 4.8]]); }
    }
  }

  screen(m, lod, path, A, B, y0, y1);

  // Edge trims and parapet
  m.use(M.alu);
  path.sweep(m, lod === 0 ? [[-0.2, y0 - 0.06], [0.15, y0 - 0.06], [0.17, y0 - 0.02], [0.17, y0 + 0.08], [-0.1, y0 + 0.1]] : [[-0.2, y0], [0, y0]], A, B);
  m.use(M.trim);
  path.sweep(m, lod === 0 ? [[-0.1, y1 - 0.05], [0.16, y1 - 0.05], [0.19, y1], [0.19, y1 + 0.14], [0.15, y1 + 0.18], [-CAV - 0.1, y1 + 0.18], [-CAV - 0.1, y1]] : [[0, y1], [0, y1 + 0.15], [-CAV, y1 + 0.15]]);
  m.use(M.concrete); path.wall(m, y1 + 0.1, yd, -CAV - 0.05);
  m.use(M.deck); m.cap(path.ringAt(-CAV), yd);

  // Signs at the upper left of the east screen and toward the west end of the north screen.
  const sh = y1 - 2.4;
  letters(m, lod, path.frame(A + 1, A + 14), 6.5, sh, 11, 0.45, 1.6);
  letters(m, lod, path.frame(B - 17, B - 4), 6.5, sh, 11, 0.45, 1.6);

  // Plant on the podium roof
  enclosure(m, lod, -5.5, -32, 3, -27.6, yd, yd + 4.6, M.clad[0]);
  enclosure(m, lod, 6.5, -32.5, 15, -28.4, yd, yd + 4.6, M.clad[1]);
  enclosure(m, lod, -6.2, -26, -1.6, -20, yd, yd + 3.6, M.clad[2]);
  const df = F(3.2, -32.2, 6.3, -32.2);
  m.use(M.blackPanel); m.box(df, 0, yd + 0.8, -0.3, df.len, yd + 5.6, 0, 63);
  if (lod === 0) {
    m.use(M.plantDark);
    for (const s of [0.5, df.len - 0.5]) m.box(df, s - 0.08, yd, -0.2, s + 0.08, yd + 0.8, -0.05);
    // ducts and fans along the south deck
    m.use(M.alu); m.box(F(0, 0, 1, 0), 15, yd + 0.5, -31, 26, yd + 1.4, -29.8, BOX | SIDES.back);
    for (let i = 0; i < 4; i++) { const u = 17 + i * 3; m.use(M.plant); m.box(F(0, 0, 1, 0), u, yd, -33.2, u + 2, yd + 1.6, -31.6, 31); fan(m, u + 1, -32.4, yd + 1.6, 0.6); }
    tube(m, W(-4, yd + 0.4, -20), W(-4, yd + 0.4, -12), 0.15, 6, 0.15, true);
    // walkway railing
    m.use(M.alu);
    const rl = path.slice(A + 1, B - 1);
    for (let i = 0; i < rl.length - 1; i++) beam(m, rl[i].at(y1 + 0.9, -1.6), rl[i + 1].at(y1 + 0.9, -1.6), 0.05);
    for (let s = A + 1; s <= B - 1; s += 2.5) beam(m, path.at(s, yd, -1.6), path.at(s, y1 + 0.9, -1.6), 0.05);
  }
}
