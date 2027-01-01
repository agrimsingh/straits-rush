import { at, LOCAL, type HeroFrame, type HeroSurface } from '../../api';
import { inset } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { coarse, deck, ALL, tableSet, BAND, bar, bulb, clad, CLEAR, frames, glazing, hedge, inner, lamp, OUT, pier, placeTree, POST, rngOf, SHELL, shift, shop, SOLID, tube, type K, type Shop } from './kit';
import { BAYS, CORE, DARKF, eastU, FACES, fr, L3, MULLION, PODIUM, poly, SKIN, SLAB, STEEL, W, W3, WARM, WHITE, WING } from './plan';
import { circle } from './tower';

const FL = 0.3, CEIL = L3 - 0.9, SHOPH = 4.5;
const SOFFIT: HeroSurface = clad('#c8ccca', 0.6, { ao: 1.4 });
const EARTH = inner('plaster', '#7c6454', { indoor: 0.6 });
const STONE = inner('granite-polished', '#8c8a86', { rough: 0.15 });
// lobby glazing line
const LOBBY: Vec2[] = [[10.5, 3.5], [52, 3.5], [52, 20], [44, 20], [44, 34], [29, 57.5], [5.5, 57.5], [5.5, 13]];

export function ground(k: K) {
  const { m, lod, g } = k, y = g + FL, yc = g + CEIL, r = rngOf(138);
  const pod = poly(PODIUM);

  // paving and soffit
  m.use({ mat: 'paving', tint: '#a4a29c', wear: 0.1 });
  const pav = inset(pod, -0.8);
  m.prism(pav, g - 0.5, g + 0.12, false); deck(m, pav, g + 0.12);
  m.use(SOFFIT); deck(m, pod, yc, true);
  m.use(WHITE); m.prism(pod, yc, g + L3 - 0.45, false);

  // colonnade
  const cols: [HeroFrame, number][] = [];
  FACES.forEach((f, fi) => { for (let b = 0; b < BAYS[fi]; b++) cols.push([f, (b * f.len) / BAYS[fi]]); });
  const wing = frames(poly(WING));
  for (const i of [1, 2, 3]) { const f = wing[i], n = Math.round(f.len / 7); for (let b = i === 1 ? 1 : 0; b < n; b++) cols.push([f, (b * f.len) / n]); }
  cols.forEach(([f, s], i) => {
    const ss = s === 0 ? 1.4 : s;
    m.use(WHITE);
    if (lod === 0) {
      pier(m, f, ss, -1.5, 1.2, g, yc, 0.1);
      m.use({ mat: 'granite', tint: '#8e8e8a' }); pier(m, f, ss, -1.5, 1.3, g, g + 0.5, 0.1);
      if (i % 2 === 0) m.light({ pos: at(f, ss + 3.4, g + 4.9, -2.6), color: WARM, intensity: 0.4, range: 12 });
      m.use(lamp(WARM, 1.2)); m.box(f, ss + 3.2, yc - 0.06, -3.4, ss + 3.8, yc, -2.8, 32);
      m.use(lamp(WARM, 1.2)); m.box(f, ss - 0.3, g + 0.12, -0.6, ss + 0.3, g + 0.16, -0.3, 16);
      if (i % 3 === 1) m.light({ pos: at(f, ss, g + 1, 0.6), color: WARM, intensity: 0.45, range: 12, dir: [-f.n[0] * 0.25, 1, -f.n[1] * 0.25], cone: 0.6 });
    } else m.box(f, ss - 0.6, g, -2.1, ss + 0.6, yc, -0.9, lod === 2 ? 1 : POST);
  });
  // edge beams under the soffit
  if (lod === 0) {
    m.use(SOFFIT);
    coarse(m, W3(20, 30, g), (q) => { for (let v = 7; v < 80; v += 7.2) { const f = fr([v < 14 ? 6 : 1, v], [Math.min(55.5, eastU(v) - 1), v]); q.box(f, 0, yc - 0.7, -0.4, f.len, yc, 0.4, 1 | 2 | 32); } });
  }

  // outer glass screen and catwalks around the tower base
  const screen = (w: number) => m.module(`screen${lod}-${w.toFixed(2)}`, (q) => {
    const f = LOCAL;
    for (const h of [5.8, 10.7]) {
      q.use(SLAB); q.box(f, 0, h - 0.35, -2, w, h, 0.1, lod === 2 ? 1 : BAND);
      if (lod === 0) {
        q.use(STEEL); q.rect(f, 0, h + 1, w, h + 1.08, -0.15); q.rect(f, 0, h + 0.55, w, h + 0.6, -0.15);
        q.use(lamp(WARM, 1.2)); q.box(f, w / 2 - 0.5, h - 0.38, -1.2, w / 2 + 0.5, h - 0.35, -0.9, 32);
      }
    }
    if (lod === 0) {
      for (const [h0, h1] of [[5.8, 10.35], [10.7, CEIL]]) {
        q.use({ mat: 'glass-clear', tint: '#9cc8d4', frost: 0.3 }); q.rect(f, 0, h0, w, h0 + 1, -0.12);
        q.use(SKIN); q.rect(f, 0, h0 + 1.1, w, h1, 0.12);
      }
      q.use(MULLION);
      for (let i = 0; i < 4; i += 2) { const s = (i * w) / 4; q.box(f, s, 5.8, 0.08, s + 0.07, CEIL, 0.18, SHELL); }
    }
  });
  FACES.forEach((f, fi) => {
    if (fi === 3) return;
    const w = f.len / BAYS[fi], mod = screen(w);
    for (let b = 0; b < BAYS[fi]; b++) m.place(mod, f, b * w, g, 0);
  });

  // signs on the chamfer and the Market Street corner
  if (lod < 2) for (const [ch, s0, k2] of [[FACES[5], 2.6, 1], [FACES[1], 0.6, 0.9]] as [HeroFrame, number, number][]) {
    m.use(STEEL); m.box(ch, s0, g + 10.75, 0.2, s0 + 11.6 * k2, g + 10.9, 0.4, BAND);
    m.sign(ch, s0 + 0.2, g + 10.95, s0 + 6.2 * k2, g + 12.15, 0.45, { text: 'CAPITA', color: '#f4f6f4', glow: 1.5, weight: 600 });
    m.sign(ch, s0 + 6.2 * k2, g + 10.95, s0 + 11.6 * k2, g + 12.15, 0.45, { text: 'GREEN', color: '#5cc04a', glow: 1.5, weight: 600 });
  }

  const L = frames(poly(LOBBY));
  if (lod > 0) {
    L.forEach((f, i) => m.pane(f, 0, g, f.len, yc, 0, { room: i === 0 || i === 7 ? 'cafe' : 'lobby', lit: 0.6, kelvin: 3300, tint: '#8aa0a0', reflect: 0.3, cell: [6, 4.9], litShare: 0.9, bars: [3, 2], frameColor: '#6a7072', seed: 90 + i }));
    plaza(k);
    return;
  }

  // ---- lobby shell ----
  m.use(STONE); m.prism(poly(LOBBY), g, y, false); deck(m, poly(LOBBY), y);
  m.use(inner('plaster', '#8e8a84', { indoor: 0.6 })); deck(m, poly(LOBBY), yc - 0.8, true);
  const top = yc - 0.8;
  const shops: Shop[] = [
    { room: 'cafe', name: 'ROAST', kelvin: 3200, glow: '#ffdcb0', wall: '#b8ae9e', accent: '#5a4a40', depth: 5, signBg: '#1e2a44' },
    { room: 'shop', name: 'ATELIER', kelvin: 4200, glow: '#fff0dc', wall: '#c0b8ac', accent: '#5a4a40', depth: 5, signBg: '#26282c' },
    { room: 'cafe', name: 'GRAIN', kelvin: 3000, glow: '#ffd2a0', wall: '#b0a08a', accent: '#6a4a32', depth: 5, signBg: '#2e3a2a' },
    { room: 'restaurant', name: 'PHO 138', kelvin: 2800, glow: '#ffc890', wall: '#a08a74', accent: '#7a3a2a', depth: 5, signBg: '#3a1e18', font: 'serif' },
    { room: 'cafe', name: 'MATCHA', kelvin: 3400, glow: '#ffe0b8', wall: '#b8ae9c', accent: '#8a5a30', depth: 5, signBg: '#222222' },
  ];
  // one tenancy per structural bay so signs sit between columns
  const f0 = L[0], bw = FACES[0].len / 7, cuts = [bw - 1.8, ...[2, 3, 4, 5].map((i) => i * bw - 1.8), f0.len];
  // stair core in the short first bay
  m.use(clad('#8a8e90')); m.box(f0, 0, y, -5, cuts[0], y + SHOPH, 0, SHELL);
  m.use(DARKF); m.rect(f0, 1.6, y, 3.4, y + 2.6, 0.03);
  shops.forEach((s, i) => shop(k, f0, cuts[i] + 0.2, cuts[i + 1] - 0.2, y, y + SHOPH, 0, s, 40 + i, DARKF));
  m.use(WHITE);
  for (const c of cuts) m.box(f0, c - 0.2, y, -5, c + 0.2, y + SHOPH, 0.1, SHELL);
  m.box(f0, 0, y + SHOPH, -5.2, f0.len, y + SHOPH + 0.5, 0.1, 1 | 16);
  // two recessed office levels above the shops
  {
    const mh = (top - (y + SHOPH + 0.5)) / 2;
    for (let j = 0; j < 2; j++) {
      const h = y + SHOPH + 0.5 + j * mh;
      m.use(inner('plaster', '#8a8884', { indoor: 0.6 })); m.box(f0, 0, h - 0.5, -9, f0.len, h + 0.5, -6, 1 | 16 | 32);
      for (let i = 0; i < 5; i++) {
        const rr = rngOf(700 + j * 10 + i);
        m.pane(f0, cuts[i], h + 0.5, cuts[i + 1], h + mh - 0.5, -9, { room: i % 3 ? 'office-open' : 'meeting', lit: rr.chance(0.6) ? 0.7 : 0, kelvin: j ? 4000 : 3400, blind: rr.pick([0, 0, 0.3, 0.6]), tint: '#8a9a9c', reflect: 0.25, bars: [4, 1], frameColor: '#4a4e50', seed: 700 + j * 10 + i });
        m.use(inner('plaster', '#9a9894', { indoor: 0.6 })); m.box(f0, cuts[i] - 0.4, h, -9, cuts[i] + 0.4, h + mh, -6.4, SHELL);
      }
      m.pane(f0, 0, h + 0.5, cuts[0], h + mh - 0.5, -9, { room: 'office', lit: 0, tint: '#8a9a9c', reflect: 0.25, bars: [3, 1], frameColor: '#4a4e50', seed: 790 + j });
    }
    m.use(inner('plaster', '#8a8884', { indoor: 0.6 }));
    coarse(m, at(f0, 0, g, 0), (q) => q.box(f0, 0, y + SHOPH, -9.2, f0.len, top, -9.1, 2));
    m.box(f0, -0.1, y + SHOPH, -9, 0, top, -6, 8); m.box(f0, f0.len, y + SHOPH, -9, f0.len + 0.1, top, -6, 4);
    m.box(f0, 0, y + SHOPH + 0.4, -14, f0.len, y + SHOPH + 0.45, -5.2, 16);
    hedge(m, f0, 1, f0.len - 1, y + SHOPH + 0.5, -1.2, r, 0.6, 0);
  }

  L.forEach((f, i) => {
    if (i === 2) return;
    const h0 = i === 0 ? y + SHOPH + 0.5 : y;
    const dr = i === 6 ? [12, 24, 34] : i === 5 ? [8, 16] : i === 4 ? [8, 19] : [];
    coarse(m, at(f, 0, g, 0), (q) => glazing(q, f, 0, f.len, h0, top, 0, MULLION, { pitch: 2.4, rows: [3, 6, 9, 12], door: dr, depth: 0.3 }));
    if (dr.length) {
      // entrance canopy
      for (const c of dr) {
        m.use(WHITE); m.box(f, c - 2.2, y + 3.4, 0, c + 2.2, y + 3.65, 2.4, OUT);
        m.use(lamp(WARM, 1.6)); m.box(f, c - 1.6, y + 3.36, 1.1, c + 1.6, y + 3.4, 1.3, 32);
      }
    }
  });

  // car park entrance on the short Market Street face
  {
    const ff = shift(L[1], L[1].len, 0, 9);
    m.use({ mat: 'concrete', tint: '#6a6a68' });
    m.rect(ff, 0, g, 9, g + 6, -8);
    m.quad(at(ff, 0, g, 0), at(ff, 0, g, -8), at(ff, 0, g + 6, -8), at(ff, 0, g + 6, 0));
    m.quad(at(ff, 9, g, -8), at(ff, 9, g, 0), at(ff, 9, g + 6, 0), at(ff, 9, g + 6, -8));
    m.box(ff, 0, g + 6, -8, 9, g + 6, 0, 32);
    m.use(clad('#3a3c3e')); m.rect(ff, 0.5, g, 8.5, g + 4.5, -7.9);
    m.use(WHITE); m.box(ff, 0, g + 5, -0.5, 9, g + 6.2, 0.2, OUT);
    m.sign(ff, 2.5, g + 5.2, 6.5, g + 6, 0.25, { text: 'CAR PARK', color: '#2a4a8a', glow: 1 });
    glazing(m, ff, 0, 9, g + 6.2, top, 0, MULLION, { pitch: 2.4, rows: [3.5, 6] });
    m.use(lamp('#ff3020', 1.5, '#c03020')); m.box(ff, 0.6, g + 1, -3, 4.2, g + 1.1, -2.9, ALL);
    m.use(clad('#d8b030')); m.box(ff, 4.2, g, -4, 4.8, g + 1.2, -2, SOLID);
    m.light({ pos: at(ff, 4.5, g + 5, -4), color: '#e8f0ff', intensity: 1, range: 10 });
  }

  // ---- core ----
  const core = poly(CORE);
  m.use(EARTH); m.prism(core, y, top, false);
  const cf = frames(core);
  for (const f of cf) {
    m.use(inner('plaster', '#5e4a3e', { indoor: 0.6 }));
    for (let h = 1.2; h < 13; h += 1.2) m.rect(f, 0, y + h, f.len, y + h + 0.06, 0.04);
    // vertical timber battens on alternate panels
    m.use(inner('timber', '#6e5440', { indoor: 0.6 }));
    for (let s = 1; s < f.len - 3; s += 9.5) for (let q = 0; q < 2.4; q += 0.3) m.box(f, s + q, y + 5, 0, s + q + 0.12, top - 1, 0.2, 1 | 4 | 8);
    m.use(bulb('#ffcf98', 1)); m.box(f, 0.3, top - 0.4, 0.05, f.len - 0.3, top - 0.3, 0.3, 32 | 1);
  }
  // lift lobbies on the Cecil side of the core
  const cw = cf[4];
  for (const s of [5, 14.5, 24]) {
    m.use(inner('timber', '#b08a60')); m.rect(cw, s - 1.6, y, s + 1.6, y + 4, 0.08);
    m.use(inner('steel-brushed', '#b0aca4')); m.rect(cw, s - 0.7, y, s + 0.7, y + 2.6, 0.1);
    m.use(bulb('#ffe0b0', 1.4)); m.box(cw, s - 1.6, y + 4, 0, s + 1.6, y + 4.15, 0.3, BAND);
    m.use(inner('bronze', '#a08060')); for (const o of [-1.8, 1.6]) m.box(cw, s + o, y, 0, s + o + 0.2, y + 4.2, 0.4, SHELL);
    // turnstiles
    for (let i = 0; i < 5; i++) {
      const q = s - 2.4 + i * 1.2;
      m.use(inner('steel-brushed', '#a8a8a8')); m.box(cw, q - 0.12, y, 1.5, q + 0.12, y + 1, 3, SOLID);
      m.use(bulb('#60c0ff', 1, '#203040')); m.box(cw, q - 0.08, y + 1, 2.7, q + 0.08, y + 1.04, 2.95, 16);
      if (i < 4) { m.use(CLEAR); m.rect(cw, q + 0.12, y + 0.4, q + 1.08, y + 1.1, 2.2); }
    }
  }
  // reception
  {
    const f = cf[3], c = f.len / 2;
    m.use(inner('marble', '#d8d0c4')); m.box(f, c - 3, y, 3, c + 3, y + 1.05, 3.9, SOLID);
    m.use(bulb('#ffd8a8', 1)); m.rect(f, c - 3, y + 0.05, c + 3, y + 0.12, 3.92);
    m.sign(f, c - 3.5, y + 5, c + 3.5, y + 6.2, 0.1, { text: 'CAPITAGREEN', color: '#f0e6d8', glow: 1.2 });
  }
  // benches and indoor trees
  for (const [u, v] of [[9, 22], [9, 40], [9, 52], [22, 54], [36, 44]] as Vec2[]) {
    const p = W(u, v);
    m.use(inner('timber', '#9a7450')); m.prism(circle(p, 1.8, 14), y, y + 0.45);
    placeTree(m, p, y + 0.45, 4.5, r, 1, true);
  }
  // pendant lights
  const pend: Vec2[] = [];
  for (let v = 18; v < 56; v += 6) pend.push([10, v]);
  for (let u = 14; u < 30; u += 6) pend.push([u, 52]);
  pend.push([38, 42], [41.5, 30], [30, 15.5]);
  for (const [u, v] of pend) {
    const p = W(u, v);
    m.use(bulb('#ffdcae', 1.6)); tube(m, [p[0], y + 8, p[1]], [p[0], y + 10, p[1]], 0.25, 0.25, 8);
    m.use(inner('paint', '#333333')); bar(m, [p[0], y + 10, p[1]], [p[0], top, p[1]], 0.03, 3);
  }
  for (const [u, v] of [[10, 20], [10, 34], [10, 50], [24, 52], [39, 42], [41.5, 27], [28, 15.5]] as Vec2[]) m.light({ pos: W3(u, v, y + 7), color: '#ffe6cc', intensity: 0.8, range: 20 });
  // lounge seating
  const seat = tableSet(m, 'lobby', inner('marble', '#b8b2a8'), inner('fabric', '#5a5048'));
  for (const [u, v] of [[9, 28], [9, 31], [9, 46], [17, 54], [27, 54]] as Vec2[]) m.place(seat, fr([u, v], [u + 1, v]), 0, y, 0);
  m.light({ pos: W3(-3, 36, g + 6), color: WARM, intensity: 0.7, range: 18, live: true });
  m.light({ pos: W3(30, -3, g + 5), color: WARM, intensity: 0.7, range: 18, live: true });
  m.light({ pos: W3(10, 72, g + 8), color: WARM, intensity: 0.7, range: 20, live: true });
  plaza(k);
}

function plaza(k: K) {
  const { m, lod, g } = k, r = rngOf(81);
  // underpass enclosure
  const enc = poly([[2.5, 64], [11, 64], [11, 76], [2.5, 76]]);
  const fs = frames(enc);
  m.use({ mat: 'plaster', tint: '#c8a888' });
  fs.forEach((f, i) => {
    if (i === 1 && lod === 0) {
      m.rect(f, 0, g, 2, g + 4, 0); m.rect(f, 10, g, f.len, g + 4, 0); m.rect(f, 2, g + 3, 10, g + 4, 0);
      m.reveal(f, 2, g + 0.12, 10, g + 3, -6, 0);
      m.use(clad('#2a2c2e')); m.rect(f, 2, g, 10, g + 3, -6);
      m.use(DARKF); for (const s of [2.6, 5.6, 6.4, 9.4]) bar(m, at(f, s, g + 0.6, -0.5), at(f, s, g + 0.5, -5.5), 0.3, 4, [0, 1, 0], 0.9);
      m.use(lamp('#fff0d8', 1.5)); m.box(f, 3, g + 2.95, -3, 9, g + 3, -2.7, 32);
      m.light({ pos: at(f, 6, g + 2.5, -2.5), color: '#fff0d8', intensity: 1, range: 8 });
      m.use(DARKF); m.rect(f, 2.6, g + 3.1, 9.4, g + 3.95, 0.03);
      m.sign(f, 3, g + 3.2, 9, g + 3.85, 0.05, { text: 'RAFFLES PLACE MRT', color: '#f4f0e8', glow: 1 });
      m.use({ mat: 'plaster', tint: '#c8a888' });
    } else m.rect(f, 0, g, f.len, g + 4, 0);
  });
  m.use(WHITE); m.prism(inset(enc, -0.6), g + 4, g + 4.5, true, true);
  if (lod === 2) return;
  // drop-off lane
  const lane = poly([[44.5, 34], [29.5, 57.5], [33, 61], [52, 33], [52, 22], [44.5, 22]]);
  m.use({ mat: 'concrete', tint: '#55575a' }); deck(m, lane, g + 0.15);
  if (lod > 0) return;
  // taxi stand canopy on Cecil Street
  const t = fr([-3.2, 36], [-3.2, 14]);
  m.use(clad('#5a6064')); m.box(t, 0, g + 3.3, -3, 22, g + 3.6, 0, ALL);
  m.use(STEEL); for (const s of [1, 7.5, 14.5, 21]) m.box(t, s - 0.1, g, -2.8, s + 0.1, g + 3.3, -2.6, POST);
  m.use({ mat: 'timber', tint: '#8a6a4c' }); m.box(t, 2, g + 0.4, -2.6, 20, g + 0.48, -2.1, ALL);
  m.use(lamp('#fff0d8', 1.5)); m.box(t, 1, g + 3.26, -1.6, 21, g + 3.3, -1.4, 32);
  m.sign(t, 5, g + 3.32, 9, g + 3.58, 0.03, { text: 'TAXI STAND', color: '#f0c040', glow: 1 });
  m.light({ pos: at(t, 7, g + 2.8, -1.5), color: '#fff0d8', intensity: 0.8, range: 9 });
  // planters along the edges
  const beds: [Vec2, Vec2][] = [[[-0.7, 60], [-0.7, 38]], [[12, -0.6], [26, -0.6]], [[38, -0.6], [53, -0.6]], [[19, 82], [3, 82]]];
  for (const [a, b] of beds) {
    const f = fr(a, b); if (f.len < 3) continue;
    m.use({ mat: 'granite', tint: '#7e7e7a' }); m.box(f, 0, g, -1.1, f.len, g + 0.55, 0, SOLID);
    hedge(m, f, 0.4, f.len - 0.4, g + 0.5, -0.55, r, 0.55, 3, ['#4a6e2e', '#5a7a34', '#6a3a3a', '#4f7030']);
  }
  // bollards
  m.use(STEEL);
  for (let u = 27; u < 38; u += 2) tube(m, W3(u, -0.5, g), W3(u, -0.5, g + 0.9), 0.1, 0.1, 8, true);
  // benches in the plaza
  for (const v of [66, 72]) {
    const f = fr([16, v], [21, v]);
    m.use({ mat: 'timber', tint: '#8a6a4c' }); m.box(f, 0, g + 0.4, -0.6, 5, g + 0.5, 0, ALL);
    m.use(DARKF); for (const s of [0.5, 4.4]) m.box(f, s, g, -0.5, s + 0.1, g + 0.4, -0.1, POST);
  }
}
