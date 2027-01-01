import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';
import { Rng } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { curtain, screen } from './curtain';
import type { Run } from './curtain';
import { FASCIA, FRONT, P, PDECK, PROW, PTOP, S, SOFFIT, STREET, W, bevelBox, bx, lettering, lf, louvres, rc, tube, y } from './kit';
import type { C } from './kit';
import { parapet, plantBox } from './tower';

/** The podium fills the surveyed lot between CIMB Plaza and 21 Collyer Quay. */
export const PW = 0.2; // front line behind the chord joining the neighbours
export const N0 = 24.4, N1 = 32.6, NA = 27.9, ND = 7.4;
/** u of the party walls at depth w. */
export const southU = (w: number) => -0.2 * w + 0.1;
// Meets the south wall of the 21 Collyer Quay hero podium.
export const northU = (w: number) => FRONT - 3.35 - 0.113 * w;
export const PF: HeroFrame = lf(0, PW, northU(PW), PW);

const L = (u: number, w: number) => W(u, w);
export const PODIUM: Vec2[] = [
  L(southU(PW), PW), L(N0, PW), L(NA, ND), L(N1, PW), L(northU(PW), PW),
  L(northU(41.2), 41.2), L(southU(35.5), 35.5),
];

function bnpMark(c: C, f: HeroFrame, s: number, h: number, k: number, d: number) {
  const m = c.m;
  m.use({ mat: 'emissive', tint: '#0c8a5c', glow: 1.2, glowColor: '#10b878' }); bx(m, f, s, h, d - 0.15, s + k, h + k, d, 61);
  if (c.lod === 2) return;
  m.use({ mat: 'emissive', tint: '#ffffff', glow: 1.2 });
  for (const [a, b, r] of [[0.25, 0.3, 0.1], [0.45, 0.55, 0.12], [0.7, 0.72, 0.13], [0.72, 0.4, 0.08]]) {
    const cx = s + a * k, cy = h + b * k, q = r * k;
    m.poly([P(f, cx - q, cy, d + 0.02), P(f, cx, cy - q, d + 0.02), P(f, cx + q, cy, d + 0.02), P(f, cx, cy + q, d + 0.02)]);
  }
}

/** Granite-clad fascia with faint joints between panels. */
function fascia(c: C, f: HeroFrame, s0: number, s1: number, h1: number, d = 0.12) {
  const m = c.m;
  // The underside sits just below the soffit plane.
  m.use(S.granite); bx(m, f, s0, SOFFIT - 0.02, -0.3, s1, h1, d, c.lod === 2 ? 61 : 60);
  if (c.lod === 2) return;
  const n = Math.max(1, Math.round((s1 - s0) / 1.1)), rows = Math.max(1, Math.round((h1 - SOFFIT) / 0.9)), h0 = SOFFIT - 0.02;
  m.use({ ...S.granite, joints: [(s1 - s0) / n, (h1 - h0) / rows, 0.014, 0.45] });
  m.quad(P(f, s0, h0, d), P(f, s1, h0, d), P(f, s1, h1, d), P(f, s0, h1, d));
}

function side(c: C, a: Vec2, b: Vec2, id: number, from: number) {
  const m = c.m, f = frameOn(a, b);
  m.use(S.stone); rc(m, f, 0, -0.5, f.len, from);
  const run: Run = { pts: [a, b], id, detail: 0 };
  const n = Math.floor((PTOP - from) / (2 * PROW));
  const h0 = PTOP - PROW - n * 2 * PROW;
  if (h0 > from) screen(c, run, from, h0, 1);
  if (n > 0) curtain(c, run, { h0, pitch: 2 * PROW, floors: n, floor0: 5 - n });
  screen(c, run, PTOP - PROW, PTOP, 1);
}

export function podium(c: C) {
  const m = c.m, [p0, p1, p2, p3, p4, p5, p6] = PODIUM;
  const st = { h0: FASCIA, pitch: 2 * PROW, floors: 4, floor0: 1 };
  const fronts: Run[] = [{ pts: [p0, p1], id: 20, detail: 2, bays: 23 }, { pts: [p1, p2], id: 21, detail: 2, bays: 7, dim: true }, { pts: [p2, p3], id: 22, detail: 2, bays: 7, dim: true }, { pts: [p3, p4], id: 23, detail: 2, bays: 20 }];
  for (const r of fronts) { curtain(c, r, st); screen(c, r, PTOP - PROW, PTOP, 1); }
  side(c, p4, p5, 24, 16); side(c, p6, p0, 25, 16);
  // Rear service elevation.
  const rear = frameOn(p5, p6);
  m.use(S.stone); rc(m, rear, 0, -0.5, rear.len, FASCIA);
  const rr: Run = { pts: [p5, p6], id: 26, detail: 1 };
  curtain(c, rr, st); screen(c, rr, PTOP - PROW, PTOP, 1);
  if (c.lod < 2) for (let s = 6; s < rear.len - 8; s += 14) louvres(c, rear, s, 0.3, s + 5, 3.8, 0.15, S.louvre, 0.25);

  parapet(c, PODIUM, PTOP, PDECK, 0.3);
  if (c.lod < 2) {
    m.use(S.frame);
    for (const r of fronts) {
      const f = frameOn(r.pts[0], r.pts[1]);
      bx(m, f, 0, PTOP - 0.1, 0, f.len, PTOP + 0.04, 0.07, 49);
      for (const s of [0.1, f.len - 0.1]) (c.lod ? bx : bevelBox)(m, f, s - 0.15, FASCIA, -0.15, s + 0.15, PTOP, 0.07);
    }
  }
  // Unbroken dark posts flanking the notch.
  m.use(S.post);
  for (const [s0, s1] of [[N0 - 0.45, N0 + 0.25], [N1 - 0.25, N1 + 0.45]]) (c.lod ? bx : bevelBox)(m, PF, s0, SOFFIT, -0.5, s1, PTOP + 0.05, 0.14);
  { const f = frameOn(p1, p2), g = frameOn(p2, p3); bx(m, f, f.len - 0.25, FASCIA, -0.1, f.len, PTOP, 0.1, 13); bx(m, g, 0, FASCIA, -0.1, 0.25, PTOP, 0.1, 13); }

  // Fascia and the raised entrance band across the notch.
  const fs = frameOn(p0, p1), fn = frameOn(p3, p4), fe = frameOn(p1, p3);
  fascia(c, fs, 0, fs.len, FASCIA); fascia(c, fn, 0, fn.len, FASCIA);
  fascia(c, fe, 0.25, fe.len - 0.25, SOFFIT + 2.1, 0.12);
  if (c.lod === 0) { m.use(S.granite); bx(m, fe, 0, SOFFIT - 0.02, -0.5, fe.len, SOFFIT + 2.1, -0.3, 50); }

  // Signs.
  const hs = PTOP - PROW + 0.25;
  bnpMark(c, fs, 6.5, hs - 0.1, 1.5, 0.3);
  lettering(m, fs, 15.0, hs, 1.25, 0.25, 1.15, { text: 'BNP PARIBAS', color: '#f2efe6', glow: 1.3 }, 14.4);
  lettering(m, fn, 8.3, hs, 1.25, 0.25, 1.1, { text: 'AMER GROUP', color: '#e02a3a', glow: 1.4 }, 13);
  // The lower sign stands two thirds of a row tall on the fascia.
  lettering(m, fs, 11.5, FASCIA + 0.02, PROW * 0.64, 0.22, 1.15, { text: 'BNP PARIBAS', color: '#f6f6f2', glow: 1.4 });
  lettering(m, fe, fe.len / 2, SOFFIT + 0.7, 0.7, 0.18, 1, { text: '20 COLLYER QUAY', color: '#f6f6f2', glow: 1.5 }, fe.len - 0.9);

  // Roof plant: three green-grey housings on the south block, pale clutter on the north.
  plantBox(c, 2.0, 1.3, 7.5, 2.6, 3.6, PDECK, S.plant, false);
  plantBox(c, 11.0, 1.5, 5.0, 2.4, 3.0, PDECK, S.plant, false);
  plantBox(c, 16.8, 1.5, 5.0, 2.4, 3.0, PDECK, S.plant, false);
  if (c.lod === 0) {
    m.use(S.plantGrey);
    for (const [u, n, h] of [[2.0, 3, 3.6], [11.0, 2, 3.0], [16.8, 2, 3.0]]) for (let i = 0; i < n; i++) {
      const s = u + 1.2 + i * 2.4, d = -(u < 5 ? 1.3 : 1.5);
      bx(m, STREET, s, PDECK + 0.9, d, s + 1.0, PDECK + h - 0.7, d + 0.04, 61);
      m.use(S.steel); bx(m, STREET, s + 0.8, PDECK + 1.8, d + 0.04, s + 0.85, PDECK + 2.0, d + 0.09); m.use(S.plantGrey);
    }
    m.use(S.steel);
    for (let i = 0; i < 4; i++) tube(m, P(STREET, 21.8, PDECK + 0.4 + i * 0.25, -3.6), P(STREET, 24, PDECK + 0.4 + i * 0.25, -4.6), 0.08);
  }
  plantBox(c, 45.5, 14, 4.5, 6, 2.6, PDECK, S.white);
  plantBox(c, 43, 25, 5.5, 7, 3.0, PDECK, S.plantGrey);
  plantBox(c, 2, 29.5, 8, 4, 2.6, PDECK, S.plantGrey);
  if (c.lod === 2) return;
  m.use(S.duct);
  bx(m, STREET, 42, PDECK + 0.5, -9, 51, PDECK + 1.2, -8, 63);
  bx(m, STREET, 47, PDECK + 0.5, -14, 48, PDECK + 1.2, -9, 63);
  bx(m, STREET, 10, PDECK + 0.4, -32, 44, PDECK + 1.1, -31, 63);
  const r = new Rng(77);
  for (let i = 0; i < 9; i++) {
    const u = i < 5 ? 38 + r.range(0, 11) : 14 + r.range(0, 24), w = i < 5 ? 3 + r.range(0, 3.5) : 36 + r.range(0, 0.5);
    plantBox(c, u, w, r.range(1, 2), r.range(0.8, 1.4), r.range(0.9, 1.5), PDECK, i % 2 ? S.white : S.duct, false);
  }
  if (c.lod) return;
  // Railing and stair bulkhead door.
  m.use(S.steel);
  for (let u = 34; u <= 52; u += 2) tube(m, P(STREET, u, PTOP, -1.0), P(STREET, u, PTOP + 0.9, -1.0), 0.03, 4);
  for (const h of [0.45, 0.9]) tube(m, P(STREET, 34, PTOP + h, -1.0), P(STREET, 52, PTOP + h, -1.0), 0.03, 4);
}
