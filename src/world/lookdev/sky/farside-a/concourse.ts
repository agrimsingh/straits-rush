// The Concourse office tower and the two Concourse Skyline condominiums beside it.
import { FX, edges, frame, grow, hull, on, rect } from './mesh';
import type { Fit, Mesh, Style, Vec2 } from './mesh';

const WHITE = 0xececea, GOLD = 0xffc27c;
const roof: Style = { wall: 0x9a9a98 };
const spandrel: Style = { wall: WHITE, wash: 0.35, washColor: GOLD, fit: { fx: FX.course, fill: 0.4 } };
/** Far tier body: filtered floor stripes over one flared shell. */
const tiers: Style = { wall: WHITE, glass: 0x56667c, cell: [3, 4.1], open: [0.97, 0.45], gloss: 0.45, lit: 0.4, warm: 0.6, zone: 5, recess: 0.4, wash: 1.0, washColor: GOLD, kind: 5, piers: [4, 0.27], gain: 0.6, fit: { lit: 0.3, gain: 0.35, room: [12, 4.1], pane: 0.5 } };
const soffit: Style = { wall: 0xdcdfe2, glass: 0x56667c, cell: [1.6, 40], open: [0.7, 1], gloss: 0.5, lit: 0.5, warm: 0.6, zone: 8, recess: 0, wash: 1.3, washColor: GOLD, gain: 0.8, fit: { lit: 0, gain: 0, fx: FX.dots, fill: 0.4 } };
/** The same soffit up close, where every floor has one. */
const soffitNear: Style = { ...soffit, wash: 0.4, fit: { lit: 0.35, gain: 0.5, room: [10, 40], pane: 0.8, fx: FX.course } };
const deep: Style = { wall: 0xd8dade, glass: 0x4a586c, cell: [7, 40], open: [0.75, 1], gloss: 0.45, lit: 0.3, warm: 0.7, zone: 2, recess: 0, wash: 0.5, washColor: GOLD, gain: 0.7, fit: { lit: 0.25, gain: 0.4, room: [10, 4.1] } };
const plain: Style = { wall: WHITE, wash: 0.3, washColor: GOLD };
const crownW: Style = { ...plain, wash: 0.85, fit: { fx: FX.course, at: 4.1 } };
const core: Style = { wall: 0xd4d8de, glass: 0x46546a, cell: [6, 4.1], open: [0.85, 0.6], gloss: 0.5, lit: 0.3, warm: 0.6, zone: 3, recess: 0.3, wash: 0.2, washColor: GOLD, fit: { lit: 0.2, gain: 0.5, room: [8, 4.1] } };
/** Core showing in the joint between the lobes. */
const joint: Style = { ...core, wash: 0.5, fit: { lit: 0.2, gain: 0.3, room: [8, 4.1], fx: FX.course, at: 4.1 } };
const podium: Style = { wall: 0xdedcd6, glass: 0x30363a, cell: [6, 3.6], open: [0.9, 0.5], gloss: 0.3, lit: 0.3, warm: 0.6, zone: 3, recess: 1, wash: 0.15 };
const mast: Style = { wall: 0xc8c8c8, wash: 0.3, washColor: 0xff3020 };

/** One cantilevered floor: a sloped glazed soffit under a white spandrel. */
function flare(m: Mesh, inner: Vec2[], outer: Vec2[], y0: number, h: number, slope = 0.38, ao = 1) {
  const ym = y0 + h * slope;
  m.use(m.lod === 2 ? soffit : soffitNear, ao, 0.8); m.band(inner, y0, outer, ym, 0.9, 1, 0.8, 1.2, true);
  m.use(spandrel, ao, m.lod === 2 ? 1.8 : 1.3); m.walls(outer, ym, y0 + h, 1, 1, 1.6, 0.6);
}

export function concourse(m: Mesh) {
  const F = frame([1068, -1985.5], (13 * Math.PI) / 180), y = (h: number) => m.base + h, L = m.lod;
  const A: [number, number] = [-7.5, 10.5], B: [number, number] = [9, -7], H = 17.5;
  const lobe = (c: [number, number], d: number, cut = 9.5) => F.rect(c[0], c[1], H - d, H - d, Math.max(2, cut - d * 0.58));
  const both = (d: number) => hull([...lobe(A, d), ...lobe(B, d)]);
  m.seed = 0.13;

  // Podium stepping outward, behind and under the tower.
  const pod = (d: number) => F.poly([[-22 + d, 16 - d], [-13 + d * 0.5, 26 - d], [3 - d * 0.4, 26 - d], [40 - d, -9], [40 - d, -15], [-4, -60 + d], [-9, -60 + d], [-22 + d, -47 + d * 0.5], [-22 + d, -41], [-8 - d, -30 + d], [6 - d, -18 + d], [-20 + d, -18 + d]]);
  if (L < 2) {
    m.use(podium); m.prism(pod(4), y(-2), y(10.8), roof, 0.7);
    flare(m, pod(4), pod(2), y(10.8), 3.6); flare(m, pod(2), pod(0), y(14.4), 3.6);
    m.use(roof); m.cap(pod(0), y(18));
  } else { m.use(podium); m.prism(pod(1), y(-2), y(18), roof, 0.7); }

  // Open storeys on tall columns under the shaft.
  const T0 = 32.8, FH = 4.1, TIER = FH * 4, TIERS = 7, TOP = T0 + TIER * TIERS;
  m.use(joint); m.prism(F.rect(2, 2, 10, 13), y(0), y(TOP), roof, 0.8);
  m.use(crownW, 0.95); m.prism(F.rect(1, 0, 8.5, 12), y(TOP), y(TOP + 20), roof);
  m.use(core, 0.85, 0.5); m.walls(both(6), y(18), y(T0), 0.8, 0.8);
  m.use(plain);
  for (const e of edges(both(4.5))) for (let s = 0; s < e.len - 4; s += [8, 12, 16][L]) m.post(on(e, s), L === 2 ? 1.5 : 1.1, y(16), y(T0 + 4), F.ang);
  m.use(plain, 0.6); m.cap(both(4), y(T0), true);

  for (let i = 0; i < TIERS; i++) {
    const b = y(T0 + i * TIER);
    if (L === 2) {
      m.use(tiers);
      for (const c of [A, B]) m.band(lobe(c, 4), b, lobe(c, 1.4), b + FH * 3, 0.85, 1, 1, 1, true);
      m.use(soffit); m.band(both(2), b + FH * 3, both(0), b + FH * 3.35, 1, 1, 1, 1, true);
      m.use(spandrel); m.walls(both(0), b + FH * 3.35, b + TIER, 1, 1, 4.0, 3.0);
      m.use(roof); m.cap(both(0), b + TIER);
      continue;
    }
    for (const c of [A, B]) {
      m.use(deep, 0.92); m.walls(lobe(c, 3.6), b, b + FH * 0.8);
      flare(m, lobe(c, 3.6), lobe(c, 2.4), b + FH * 0.8, FH * 1.2, 0.4);
      flare(m, lobe(c, 2.4), lobe(c, 1.2), b + FH * 2, FH);
      if (L === 0) for (const e of edges(lobe(c, 2.4))) for (let s = 0.8; s < e.len; s += 3.2) m.use(plain).box(e, s, s + 0.2, b + FH * 1.3, b + FH * 2, -0.6, 0.15);
      m.use(plain);
      for (const e of edges(lobe(c, 3))) if (e.i % 2 === 0) for (const s of [1, e.len - 1]) m.post(on(e, s), 0.6, b, b + FH * 1.3, F.ang);
    }
    flare(m, both(1.6), both(0), b + FH * 3, FH);
    m.use(roof); m.cap(both(0), b + TIER);
  }

  // Crown: the front lobe keeps rising, the rear one steps back, the core ends in a mast.
  const c0 = y(TOP);
  if (L === 2) {
    m.use(tiers); m.band(lobe(A, 3.6), c0, lobe(A, 1.2), c0 + FH * 3, 0.85, 1, 1, 1, true);
    flare(m, lobe(A, 1.6), lobe(A, 0.1), c0 + FH * 3, FH);
  } else {
    m.use(deep, 0.92); m.walls(lobe(A, 3.6), c0, c0 + FH);
    for (let k = 0; k < 3; k++) flare(m, lobe(A, 3.6 - k * 1.2), lobe(A, 2.4 - k * 1.2), c0 + FH * (k + 1), FH);
  }
  const ca = c0 + FH * 4;
  m.use(roof); m.cap(lobe(A, 0.3), ca);
  m.use(crownW); m.walls(lobe(A, 2.5), ca, ca + 1.5);
  m.band(lobe(A, 2.5), ca + 1.5, lobe(A, 5.5), ca + 4.5, 1, 1, 1.4, 1);
  m.use(roof); m.cap(lobe(A, 5.5), ca + 4.5);
  const B2: [number, number] = [B[0] - 2, B[1] - 3], B3: [number, number] = [B[0] - 6, B[1] - 2];
  m.use(deep, 0.92); m.walls(lobe(B2, 5), c0, c0 + FH);
  flare(m, lobe(B2, 5), lobe(B2, 3.6), c0 + FH, FH);
  flare(m, lobe(B2, 3.6), lobe(B2, 2.2), c0 + FH * 2, FH);
  m.use(roof); m.cap(lobe(B2, 2.2), c0 + FH * 3);
  m.use(crownW); m.prism(lobe(B3, 6), c0 + FH * 3, c0 + FH * 4, roof);
  m.use(crownW); m.prism(F.rect(5, 5, 4.5, 7), y(TOP), y(174), roof, 0.9);
  m.use(mast, 1, 2); m.post(F.P(6, 3), L === 2 ? 0.8 : 0.4, y(174), y(181), F.ang);
}

// ------------------------------------------------------------------ condominiums
const BAY = 9;
/** About a fifth of the flats lit, in singles and pairs. */
const HOME: Fit = { lit: 0.2, gain: 0.8, fill: 1.5, fx: FX.home, room: [4.5, 3.4], pane: 0.6 };
const glassHome: Style = { wall: 0xe4e5e4, glass: 0x5c7290, cell: [4.5, 3.4], open: [0.95, 0.8], gloss: 0.65, lit: 0.3, warm: 0.75, zone: 1, recess: 0.6, kind: 1, piers: [2, 0.13], gain: 0.9, fit: HOME };
const glassBare: Style = { ...glassHome, kind: 0, open: [0.94, 0.84], piers: [0, 0], bars: 2 };
const frameW: Style = { wall: 0xe4e5e4 };
const roofBand: Style = { ...frameW, wash: 2.6, washColor: 0xfff6e8, fit: { fx: FX.flat } };
const coreG: Style = { wall: 0x808a96, glass: 0x5a6880, cell: [3, 3.4], open: [0.5, 0.7], gloss: 0.5, lit: 0.15, warm: 0.4, recess: 0.3, fit: { lit: 0.05, gain: 0.6, fill: 1.5 } };
const steel: Style = { wall: 0x7e8690, wash: 0.3, washColor: 0xdfe8ff };
const cage: Style = { wall: 0x7e8690, wash: 2.4, fit: { fx: FX.cage } };
const ladderBars: Style = { wall: 0x808a96, wash: 3.6, fit: { fx: FX.ladder } };
const lobby: Style = { wall: 0xcfcfca, glass: 0x3a4044, cell: [5, 6], open: [0.8, 0.7], gloss: 0.4, lit: 0.7, warm: 0.8, recess: 1.5 };

/** Open steel frame over the lift core. */
function crownCage(m: Mesh, c: Vec2, ang: number, hu: number, hv: number, y0: number, h: number, lit: boolean) {
  const r = rect(c, ang, hu, hv), L = m.lod;
  m.use(steel, 1, lit ? 6 : 1);
  const t = [0.25, 0.4, 0.7][L], gap = [2.2, 4, 20][L];
  for (const e of edges(r)) {
    const n = Math.max(2, Math.round(e.len / gap));
    for (let i = 0; i < n; i++) m.post(on(e, (i * e.len) / n), t, y0, y0 + h, ang);
    for (const k of L ? [1] : [0.5, 1]) m.box(e, 0, e.len, y0 + h * k - t * 2, y0 + h * k, -t, t);
  }
  m.use(coreG); m.prism(rect(c, ang, hu * 0.45, hv * 0.45), y0, y0 + h * 0.5, roof);
  // After dark the cage reads as a solid block of white slats.
  if (lit) m.lights(cage, () => m.walls(rect(c, ang, hu * 1.1, hv * 1.05), y0, y0 + h));
}

/** White parapet blocks with an opening, standing on the roof edge. */
function parapet(m: Mesh, r: Vec2[], y: number, h: number) {
  m.use(frameW);
  const es = edges(r).filter((e) => e.len > 5).sort((a, b) => b.len - a.len).slice(0, 4);
  es.forEach((e, i) => {
    const w = Math.min(e.len, 9), s = i % 2 ? e.len - w : 0;
    if (m.lod === 2) { if (i < 2) m.box(e, s, s + w, y, y + h * 0.8, -2, 0); return; }
    m.box(e, s, s + w, y, y + 1.4, -0.8, 0);
    m.box(e, s, s + w, y + h - 1.6, y + h, -0.8, 0, true);
    m.box(e, s, s + 1.6, y + 1.4, y + h - 1.6, -0.8, 0);
    m.box(e, s + w - 1.6, s + w, y + 1.4, y + h - 1.6, -0.8, 0);
  });
}

/** Both condominiums share one grid: [u, v, half u, half v, top]. */
const G = frame([0, 0], Math.atan2(5.1, 15.1));
type Block = [number, number, number, number, number];

/** `ladder`: Tower 1, with a lit cage and bars down the core. Otherwise the roof band glows. */
function condo(m: Mesh, core: Block, wings: Block[], seed: number, ladder: boolean) {
  const L = m.lod, y = (h: number) => m.base + h, FH = 3.4;
  const top = Math.max(...wings.map((w) => w[4]));
  const [cu, cv, ca, cb, ch] = core;
  m.seed = seed;
  m.use(coreG); m.prism(G.rect(cu, cv, ca, cb), y(-2), y(ch - 9), roof, 0.8);
  crownCage(m, G.P(cu, cv), G.ang, ca * 0.85, cb * 0.85, y(ch - 9), 12, ladder);
  wings.forEach(([u, v, a, b, h], k) => {
    m.seed = seed + (k + 1) * 0.07;
    const r = G.rect(u, v, a, b), body = h - 4, band = !ladder && h > top * 0.9;
    const fit: Fit = band ? { ...HOME, fx: FX.band, at: body } : HOME;
    if (L === 2) {
      m.use({ ...glassHome, fit }); m.bays(r, y(-2), y(body), BAY, BAY * 0.07, 0.8);
      m.use(roof); m.cap(r, y(body));
    } else {
      m.use({ ...glassBare, fit }); m.prism(grow(r, -1.2), y(-2), y(body), roof, 0.8);
      m.use(frameW);
      for (const e of edges(r)) {
        // Vertical frame piers.
        const n = Math.max(1, Math.round(e.len / BAY));
        for (let i = 0; i <= n; i++) { const s = Math.min(e.len - 0.9, (i * e.len) / n); m.box(e, s, s + 0.9, y(6), y(body), -1.3, 0.2); }
        // Slab edges and staggered parapets.
        const step = L ? 3 : 1;
        for (let f = 2; f * FH < body - 1; f += step) {
          const fy = y(f * FH);
          if (L) m.box(e, 0, e.len, fy, fy + 0.9, -1.3, 0.1); else m.wall(e, fy, fy + 0.7, 0.1);
          const span = e.len / n;
          for (let i = 0; i < n; i++) {
            const s0 = i * span + ((f + i + e.i) % 2 ? span * 0.5 : 0.9);
            m.wall(e, fy, fy + 1.5, 0.15, s0, Math.min(e.len, s0 + span * 0.45));
          }
        }
      }
      m.use(lobby); m.walls(r, y(-2), y(6.8));
    }
    m.use(band ? roofBand : frameW); m.walls(grow(r, 0.3), y(body - 1.5), y(body + 0.6));
    if (h > top * 0.6) parapet(m, r, y(body), 5);
  });
  if (ladder) {
    // A ladder of white bars down the edge of the tall wing beside the core, seen from the south.
    const [u, v, a, b, h] = wings[0], e = edges(G.rect(u + a - 2.6, v + b, 1.9, 0.6)).find((q) => q.n[1] > 0.7)!;
    m.lights(ladderBars, () => m.wall(e, y(8), y(h - 5.5)));
  }
}

/** Wings fitted to the mapped outlines of both towers. */
export function skylineCondos(m: Mesh) {
  condo(m, [297.5, -2138, 6.5, 7, 150], [
    [287, -2127, 11, 6.5, 146.2], [283, -2138, 6.5, 5, 146.2],
    [308.8, -2139.4, 3.9, 7, 126.9], [319, -2132, 6.4, 12, 123.1], [306, -2126, 6, 6, 88.5],
  ], 0.31, true);
  condo(m, [337.3, -2161, 5, 6, 104], [
    [338, -2149.5, 12, 5.5, 97.2], [330.6, -2162, 6.2, 6.6, 93.6], [344, -2162, 6.2, 6.6, 93.6],
    [330.7, -2174.6, 6.2, 5.5, 68.4], [337.5, -2185.5, 11, 4.8, 66], [344, -2174.8, 6.5, 5.5, 57.6],
  ], 0.57, false);
}
