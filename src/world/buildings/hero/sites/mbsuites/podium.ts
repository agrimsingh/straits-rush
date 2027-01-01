import { Rng, hashStr } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import { DECK_FRONT, FA, PD, W0, boulevard } from './boulevard';
import { A, FIN, H, KF, LEDGE, M, PE, PODIUM, a, beam, coated, column, face, hedge, kf, loc, meet, side, soft, tree, w } from './kit';
import type { K } from './kit';
import { front, lobby } from './rooms';

/** Pergola court in the lobby frame. */
const P1 = 31, L1 = 24, C1 = 29, CD = 6, CY = 5.2, WD = 5, WH = 3.8;
/** Piered base that wraps the tower from the lobby to its north end. */
const BASE: Vec2[] = [kf(7, -1.5), kf(13, -1.5), kf(18, -3.5), w(40, 24.5), w(3.5, 22.3)];

/** Stone cladding in large panels with recessed joints. */
export function clad(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, d: number, pw = 1.6, ph = 3.2) {
  const m = k.m;
  if (k.lod) { m.use(M.stone).rect(f, s0, y0, s1, y1, d + (k.lod === 1 ? -0.2 : 0)); return; }
  m.use(M.aluDark).rect(f, s0, y0, s1, y1, d - 0.05);
  const nx = Math.max(1, Math.round((s1 - s0) / pw)), ny = Math.max(1, Math.round((y1 - y0) / ph)), cw = (s1 - s0) / nx, ch = (y1 - y0) / ny;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    m.use(hashStr(`${i}.${j}.${Math.round(s0)}`) % 4 ? M.stone : M.stone2);
    m.box(f, s0 + i * cw + 0.015, y0 + j * ch + 0.015, d - 0.05, s0 + (i + 1) * cw - 0.015, y0 + (j + 1) * ch - 0.015, d, 29);
  }
}

const DOWN: HeroSurface = { mat: 'emissive', tint: '#a8a49c', glow: 0.9, glowColor: '#ffe4c4' };

const FRAME: HeroSurface = { mat: 'panel', tint: '#aeb1b4', wear: 0.03, rough: 0.55, fill: 0.1 };
const CANOPY: HeroSurface = { mat: 'panel', tint: '#7c7a78', rough: 0.7, sculpt: 'soffit', fill: 0.08 };

// ---------- Marina View pergola ----------
function pergola(k: K) {
  const m = k.m, g = k.g, top = g + H.screen - 0.6, yb = top - 0.9, f = KF, D0 = -0.5, BW = 1.3;
  // The court is cut parallel to Central Boulevard, where the sign slab closes it.
  const cut = (d: number, back = 1.1) => loc(KF, meet(A, FA - back, KF, d))[0];
  const quad = (d0: number, d1: number): Vec2[] => [kf(cut(d0), d0), kf(cut(d1), d1), kf(P1, d1), kf(P1, d0)];
  // Perimeter beam.
  m.use(FRAME);
  m.prism(quad(PD - BW, PD), yb, top, true, true);
  m.prism([kf(5.5, D0), kf(5.5, D0 + BW), kf(P1, D0 + BW), kf(P1, D0)], yb, top, true, true);
  m.box(f, P1 - 1.6, yb, D0 + BW, P1, top, PD - BW, 60);
  m.use(M.paving).cap([a(W0, FA - 1), kf(cut(PD + 3, 1), PD + 3), kf(38, PD + 3), kf(44, 2), kf(L1, 2), kf(L1, 0), kf(7, 0), BASE[0], DECK_FRONT[5]], g + 0.1);
  // Columns, cross beams and braces.
  const n = 5, cy = g + CY;
  for (let i = 0; i < n; i++) {
    const s = 6 + ((P1 - 7.5) * i) / (n - 1);
    for (const d of [PD - 0.8, D0 + 1.2]) {
      const c = kf(s, d), sl = k.lod === 2 || d < CD ? cy : g + 2.6, y0 = d < CD ? cy : g;
      m.use(M.column); column(k, c[0], c[1], 0.36, sl, yb, 16);
      if (sl > y0) { m.use({ mat: 'steel-brushed', tint: '#c8ccd0', rough: 0.12, metal: 1, detail: 0, wear: 0, mirror: 0.7, weather: 0.2 }); column(k, c[0], c[1], 0.37, y0, sl, 16); }
      if (!k.lod && d > CD) beam(m.use(FRAME), at(f, s, yb - 3.2, d), at(f, s, yb + 0.2, d - 3), 0.16);
    }
    m.use(FRAME).box(f, s - 0.25, yb + 0.1, D0 + BW, s + 0.25, top - 0.1, PD - BW, 60);
  }
  if (k.lod === 2) { m.use(M.louvre).cap(quad(D0, PD), top - 0.3); m.cap(quad(D0, PD), top - 0.3, true); }
  else {
    // Louvred roof, blades parallel to the street.
    const pitch = k.lod ? 0.8 : 0.28, bl = pitch * 0.9, rise = pitch * 0.6, y = yb + 0.4;
    m.use({ mat: 'panel', tint: '#aeb0b0', rough: 0.55, metal: 0.2, ao: 1.3 });
    for (let d = PD - BW - 0.05; d > D0 + BW + bl; d -= pitch) {
      const p = cut(d - bl), q = P1 - 1.6;
      if (k.lod) m.box(f, p, y, d - bl, q, y + 0.1, d, 48);
      else for (const [o, sg] of [[0, 1], [-0.03, -1]]) face(m, [at(f, p, y + o, d), at(f, q, y + o, d), at(f, q, y + o + rise, d - bl), at(f, p, y + o + rise, d - bl)], [0, sg, 0]);
    }
  }
  // Lower canopy, cantilevered past the lobby.
  const k0 = cut(CD), roof = [DECK_FRONT[5], kf(k0, CD), kf(C1, CD), kf(C1, 0), kf(7, 0), BASE[0]];
  m.use(FRAME).prism(roof, cy, cy + 0.45, true, false);
  m.use(CANOPY).cap(roof, cy, true);
  // Roof of the lobby pavilion where it runs out from under the tower base.
  m.use(FRAME).prism([kf(7, 0), kf(L1, 0), kf(L1, -8), kf(7, -8)], cy, cy + 0.45, true, true);
  if (!k.lod) {
    m.use(DOWN);
    for (let s = k0 + 2; s < C1 - 1; s += 3) for (const d of [CD - 1.2, CD - 4]) m.box(f, s, cy - 0.03, d, s + 0.22, cy, d + 0.22, 32);
    m.light({ pos: at(f, 14, cy - 0.5, 4), color: '#ffe0bc', intensity: 0.8, range: 14, live: true });
  }
  // Glazed lobby.
  const fl = g + 0.1, L0 = 7;
  if (front(k, f, L0, L1, fl, cy, 0, 'lobby', 3300, [17], 5, 0.5)) lobby(k, f, L0, L1, fl, cy, 0, -8);
  m.use(M.wallDark); side(m, kf(L1, 0), kf(L1, -8), g, cy); side(m, kf(L1, -8), kf(18, -8), g, cy);
  if (!k.lod) {
    // Steps and a ramp at the lobby door.
    m.use(M.granite);
    for (let i = 0; i < 2; i++) m.box(f, 14, g, 0, 20, g + 0.3 - i * 0.1, 1.2 + i * 0.4, 29);
    m.box(f, 20, g, 0, L1, g + 0.2, 1.6, 29);
    m.use(M.steel).box(f, 20, g + 1.0, 1.5, L1, g + 1.05, 1.55, 51);
    for (const s of [20.1, 22, 23.9]) m.box(f, s, g + 0.2, 1.5, s + 0.04, g + 1.0, 1.54, 15);
  }
  // Solid stone over the south end of the lobby, split by a strip of fins.
  const sf = frameOn(BASE[0], BASE[1]), y0 = cy + 0.45, yt = g + H.deck, q0 = 1.2, q1 = 3.4;
  clad(k, sf, 0, q0, y0, yt, 0);
  clad(k, sf, q1, sf.len, y0, yt, 0);
  m.use(M.shadow).rect(sf, q0, y0, q1, yt, -0.4);
  if (k.lod === 2) m.use(M.louvre).rect(sf, q0, y0, q1, yt, -0.2);
  else {
    m.use(M.aluDark);
    for (let s = q0 + 0.15; s < q1 - 0.1; s += k.lod ? 0.8 : 0.4) m.box(sf, s, y0, -0.4, s + 0.14, yt, -0.1, FIN);
    for (let y = y0 + 3; y < yt - 1; y += 3) m.box(sf, q0, y, -0.4, q1, y + 0.2, -0.05, LEDGE);
    m.use(M.stone).reveal(sf, q0, y0, q1, yt, -0.4, 0);
  }
  // Garden wall: it leaves the lobby end, carries the name and encloses the ground-level garden.
  const gw = [kf(L1, 0), kf(L1 + 2, WD), kf(35, WD), kf(42, 0), w(2, 27.5), w(1.5, 21.5)];
  const yw = g + WH;
  for (let i = 0; i + 1 < gw.length; i++) {
    const e = frameOn(gw[i], gw[i + 1]);
    if (i === 1) gardenWall(k, e, 0, e.len, yw, 0, [], [1.2, e.len - 1.2]);
    else if (i === 3) gardenWall(k, e, 0, e.len, yw, 0, [9, 20, 30], [2, 8]);
    else gardenWall(k, e, 0, e.len, yw, 0, i === 2 ? [0.8] : []);
  }
  m.use({ mat: 'foliage', tint: '#3f5230' }).cap([...gw, w(3.5, 20), w(38, 22), kf(L1, -8)], g + 0.6);
  if (k.lod < 2) {
    for (const [s, d] of [[29, -3], [33, 1.5], [38, -4], [37, -12], [40, -20], [42, -29]]) { const c = kf(s, d); tree(k, c[0], g + 0.6, c[1], 7 + ((s * 3) % 4) * 0.5); }
    hedge(k, kf(43, -2), w(4, 26), g + 0.6, 3.6, 1.4);
  }
}

const RIB: HeroSurface = { mat: 'granite', tint: '#4a4847', detail: 0.6, rough: 0.8, sculpt: 'rib', age: 0.2 };
/** Dark ribbed granite garden wall with groups of pale fins in recesses and the building's name. */
function gardenWall(k: K, f: HeroFrame, s0: number, s1: number, y1: number, d: number, fins: number[], name?: [number, number]) {
  const m = k.m, g = k.g;
  m.use(M.wallDark).box(f, s0, g, d - 0.4, s1, y1, d, 30);
  m.use(RIB).rect(f, s0, g, s1, y1, d);
  if (k.lod === 2) return;
  m.use(M.graniteDark).box(f, s0, g, d, s1, g + 0.35, d + 0.04, 17);
  for (const s of fins) {
    m.use(M.shadow).rect(f, s, g + 0.35, s + 2.4, y1, d + 0.02);
    m.use({ mat: 'panel', tint: '#8e8a86', rough: 0.6 });
    for (let i = 0; i < 6; i += k.lod ? 2 : 1) m.box(f, s + 0.15 + i * 0.4, g + 0.35, d, s + 0.27 + i * 0.4, y1, d + 0.2, FIN);
  }
  if (name) m.sign(f, name[0] + 0.6, g + 2.4, name[1] - 0.6, g + 2.8, d + 0.06, { text: 'MARINA BAY SUITES', color: '#c4c6c8', glow: 0.7, font: 'sans', weight: 400 });
}

/** Upper podium storey: stone piers and tall windows under a projecting fascia and a dark glass parapet. */
export function piers(k: K, f: HeroFrame, s0: number, s1: number, y0: number, d: number, key: string) {
  const m = k.m, yb = k.g + H.screen - 1.4, yt = k.g + H.deck, n = Math.max(1, Math.round((s1 - s0) / 4.6)), bw = (s1 - s0) / n;
  const r = new Rng(hashStr(key)), out = d + 1.0, fy = yb + 1.8;
  const win = (i: number) => ({ room: 'lobby' as const, tint: '#3c4e5c', lit: r.chance(0.3) ? 0.3 : 0, kelvin: 3600, reflect: 0.6, seed: hashStr(key) % 500 + i, depth: 5 });
  m.use(M.stone).box(f, s0, yb, d - 0.8, s1, fy, out, 61);
  m.pane(f, s0, fy, s1, yt + 0.8, out - 0.05, { ...coated(hashStr(key) % 300, '#2c3640', 0.6), bars: [Math.round((s1 - s0) / 1.6), 1], frameColor: '#6a7076' });
  m.use(M.aluDark).box(f, s0, fy, out - 0.3, s1, yt + 0.8, out - 0.1, 30);
  if (k.lod === 2) {
    m.pane(f, s0, y0, s1, yb, d, { ...win(0), lit: 0.4, cell: [bw, yb - y0], litShare: 0.3, frame: [0.3, 0.1], frameColor: '#a3a19c' });
    return;
  }
  const rec = k.lod ? 0.3 : 0.8;
  m.use(M.stone).box(f, s0, y0, d - rec, s1, y0 + 0.6, d, 17);
  m.box(f, s0, yb - 1.0, d - rec, s1, yb, d, 33);
  for (let i = 0; i <= n; i++) {
    const s = s0 + i * bw;
    m.use(M.stone); soft(k, f, Math.max(s0, s - 0.75), y0 + 0.6, d - rec, Math.min(s1, s + 0.75), yb - 1.0, d, 0.05);
    if (i === n) break;
    m.pane(f, s + 0.75, y0 + 0.6, s + bw - 0.75, yb - 1.0, d - rec, k.lod ? { ...win(i), bars: [2, 4], frameColor: '#4c5258' } : win(i));
    if (!k.lod) {
      m.use(M.aluDark).box(f, s + bw / 2 - 0.04, y0 + 0.6, d - rec, s + bw / 2 + 0.04, yb - 1.0, d - rec + 0.1, FIN);
      for (let y = y0 + 3.0; y < yb - 1.5; y += 2.6) m.box(f, s + 0.75, y, d - rec, s + bw - 0.75, y + 0.08, d - rec + 0.08, LEDGE);
    }
  }
}

// ---------- rear on Marina View Link ----------
function rear(k: K) {
  const m = k.m, g = k.g, yt = g + H.deck;
  // Panelled walls along the link.
  for (const i of [5, 6, 7, 8]) {
    const f = i === 5 ? frameOn(w(4, 20.9), PODIUM[6]) : PE[i], L = f.len;
    const y0 = g + 5;
    m.use(M.wallDark).rect(f, 0, g, L, y0, -1.5);
    m.use(M.wallDark).box(f, 0, g, -1.5, 0.8, y0, 0, 9 | 4);
    m.box(f, L - 0.8, g, -1.5, L, y0, 0, 5 | 8);
    m.use(M.aluDark).box(f, 0, y0, -1.5, L, y0 + 0.01, 0, 32);
    if (!k.lod && i === 6) {
      m.use(M.shadow).rect(f, 3, g, L - 3, g + 3.6, -1.45);
      m.use(M.lampOut).box(f, 3, g + 3.6, -1.5, L - 3, g + 3.7, -1.4, 33);
      m.light({ pos: at(f, L / 2, g + 3.5, -0.5), color: '#e8ecff', intensity: 0.7, range: 10 });
    }
    if (k.lod === 2) { m.use(M.stone).rect(f, 0, y0, L, yt, 0); continue; }
    const n = Math.max(1, Math.round(L / 8)), bw = L / n;
    m.use(M.shadow).rect(f, 0, y0, L, yt, -0.8);
    for (let j = 0; j < n; j++) {
      const s = j * bw;
      if (k.lod) { m.use(M.stone).rect(f, s + 0.6, y0, s + bw - 0.6, yt, 0); continue; }
      const rows = 8, h = (yt - y0) / rows;
      for (let t = 0; t < rows; t++) {
        const cut = s + bw * (t % 2 ? 0.38 : 0.62);
        m.use(hashStr(`${i}${j}${t}`) % 3 ? M.stone : M.stone2).box(f, s + 0.6, y0 + t * h + 0.03, -0.8, cut - 0.02, y0 + (t + 1) * h - 0.03, 0, 61);
        m.use(M.stone).box(f, cut + 0.02, y0 + t * h + 0.03, -0.8, s + bw - 0.6, y0 + (t + 1) * h - 0.03, 0, 61);
      }
      m.use(M.louvre).rect(f, s + bw - 0.6, y0, Math.min(L, s + bw + 0.6), yt, -0.4);
    }
  }
  // Party wall against One Raffles Quay.
  m.use(M.concrete).rect(PE[9], 0, g, PE[9].len, yt, -0.2);
}

/** Outline of the level 6 deck. */
export const DECK: Vec2[] = [...DECK_FRONT, ...BASE, w(4, 20.9), PODIUM[6], PODIUM[7], PODIUM[8], a(0.3, -66.5)];

export function podium(k: K) {
  boulevard(k, BASE[0]);
  pergola(k);
  rear(k);
}

/** Piered base of the tower, over a shaded ground storey inside the garden. */
export function eastBase(k: K) {
  const m = k.m, g = k.g, y0 = g + CY + 0.45;
  for (let i = 1; i + 1 < BASE.length; i++) {
    const f = frameOn(BASE[i], BASE[i + 1]);
    piers(k, f, 0, f.len, y0, 0, `base${i}`);
    m.use(M.wallDark).rect(f, 0, g, f.len, y0, -1.5);
    m.box(f, 0, y0, -1.5, f.len, y0, 0, 32);
    if (k.lod < 2) { m.use(M.stone); for (let s = 0; s < f.len - 1; s += 4.6) m.box(f, s, g, -1.5, s + 1.2, y0, -0.1, 13); }
  }
  m.use(M.stone); side(m, BASE[4], w(4, 20.9), g, g + H.deck);
}
