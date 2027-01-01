// Mercure ICON Singapore City Centre, 8 Club Street (RSP, 2024): a C-shaped glass tower over a two-storey podium
// of ribbed piers, perforated screens and a recessed arcade. `s` runs west along Cross Street, `d` out to the street.
import type { Vec2 } from '../../../core/types';
import { defineHero, frameOn } from '../../api';
import type { HeroBuilding, HeroFrame, HeroSurface } from '../../api';
import { AMBER, bed, canopy, FRAME, fr, hash, inner, Kit, lamp, paint, part, photo, ringOf, S, shop, shrub, WARM } from './street';
import type { Shop } from './street';

const F = frameOn([-702.1, -8.1], [-742.6, -31.4]);
const at = (s0: number, d0: number, s1: number, d1: number) => fr(F, s0, d0, s1, d1);

/** Gains on the baked light of each part. */
const GAIN = { glass: 1.1, end: 1.3, terra: 1.3, fin: 1.1, screen: 1.1, rib: 1.1, shop: 1.1, lobby: 1.4, soff: 1.2, spill: 1.1 };

const FL = 0.12, G0 = 4.6, G1 = 9.8, DECK = 10.4, B0 = 13.2, FH = 3.1, NF = 18, ROOF = B0 + FH * NF, TOP = ROOF + 3.2;
const TE = 0.5, TW = 47, TN = -3, TNI = -18, TSI = -36, TS = -49.5, TSE = 10.5, TL = 38.5;
const TOWER: Vec2[] = ringOf(F, [[TE, TN], [TW, TN], [TW, TS], [TSE, TS], [TSE, TSI], [TL, TSI], [TL, TNI], [TE, TNI]]);
const PODIUM: Vec2[] = ringOf(F, [[-3, 0], [52, 0], [52, -50], [10, -50], [10, -23.2], [-15.6, -23.2], [-15.6, -16]]);

const SKY = '#c8d8f0';
const M = {
  dark: paint('#34383e', { metal: 0.25, rough: 0.45, glow: 0.02, glowColor: SKY }),
  mull: paint('#5c6670', { metal: 0.3, rough: 0.4, detail: 0, glow: 0.018, glowColor: SKY }),
  finE: paint('#8a8e92', { metal: 0.15, rough: 0.5, glow: 0.015, glowColor: SKY }),
  terraE: paint('#8a3a2a', { glow: 0.05, glowColor: '#ff7a50' }),
  balc: paint('#d0cec8', { bounce: 0.4, glow: 0.035, glowColor: '#f4ece4' }),
  rail: S('glass-clear', '#4a5058', { screen: 0.3, rough: 0.3 }),
  wall: paint('#8a8c8e', { rough: 0.7, joints: [1.5, 1.2, 0.02, 0.5], glow: 0.012, glowColor: SKY }),
  plinth: S('granite', '#4a4a4c', { rough: 0.6, glow: 0.03, glowColor: WARM }),
  pave: S('paving', '#8c8a86', { wear: 0.2, rough: 0.8, glow: 0.015, glowColor: WARM }),
  roof: S('roof', '#7e7e7c', { wear: 0.4, rough: 0.9 }),
  lawn: S('foliage', '#3a4c2c', { rough: 0.9, bounce: 0.3 }),
  strip: lamp('#ffc070', 1.8),
};
const GL = '#4a5a6c';

// ---------------- tower ----------------

function glass(k: Kit, f: HeroFrame, s0: number, s1: number, tile: string, tw: number, shift = 0, d = 0, gain = GAIN.glass) {
  if (k.far) { k.pane(f, s0, B0, s1, ROOF, d, { room: 'hotel', tint: GL, lit: 0.3, litShare: 0.2, kelvin: 3100, reflect: 0.6, cell: [3.4, FH], bars: [2, 1], frame: [0.06, 0.25], frameColor: '#5a6672', seed: Math.round(shift) + 3 }); return; }
  const n = Math.max(1, Math.round((s1 - s0) / tw)), w = (s1 - s0) / n;
  k.use(photo(tile, gain, GL));
  for (let i = 0; i < n; i++) k.pic(f, s0 + i * w, B0, s0 + (i + 1) * w, ROOF, d, (i + Math.round(shift)) % 2 ? [1, 0, 0, 1] : [0, 0, 1, 1]);
}

/** Recessed transfer floor and glazed parapet. */
function ends(k: Kit, f: HeroFrame, s0: number, s1: number) {
  if (k.far) { k.use(M.dark).rect(f, s0, DECK, s1, B0).rect(f, s0, ROOF, s1, TOP); return; }
  k.use(photo('upper', 0.7, '#3a3a3c')).run(f, s0, DECK, s1, B0, -0.6);
  k.use(M.dark).floor(f, s0, -0.6, s1, 0, B0, true).box(f, s0, TOP - 0.3, -0.4, s1, TOP + 0.1, 0.1, 61);
  k.use(photo('endN', 0.9 * GAIN.end, GL)).pic(f, s0, ROOF, s1, TOP, 0, [0.05, 0.9, 0.9, 0.95]);
}

function wingEnd(k: Kit, f: HeroFrame, tile: string) {
  const L = f.len;
  if (k.far) {
    k.pane(f, 0, DECK, L, TOP, 0, { room: 'dark', tint: GL, lit: 0, reflect: 0.7, cell: [3.6, FH], bars: [2, 1], frame: [0.06, 0.22], frameColor: '#7a8694' });
    k.use(M.strip).rect(f, L - 0.6, DECK, L - 0.1, TOP, 0.1); return;
  }
  k.use(photo(tile, GAIN.end, GL)).pic(f, 0, DECK, L, TOP);
  // Corner return and a dark seam down the middle.
  k.use(M.dark).box(f, -0.1, DECK, -0.3, 0.3, TOP, 0.15, 29).box(f, L / 2 - 0.12, DECK, 0, L / 2 + 0.12, TOP, 0.2, 13).box(f, 0, TOP - 0.3, -0.4, L, TOP + 0.1, 0.15, 61);
  if (k.near) {
    k.use(M.mull);
    for (let i = 1; i < 8; i++) if (i !== 4) { const x = (i * L) / 8; k.box(f, x - 0.05, DECK, 0, x + 0.05, TOP, 0.12, 13); }
    for (let j = 0; j <= NF; j++) k.box(f, 0.3, B0 + j * FH, 0, L - 0.7, B0 + j * FH + 0.08, 0.08, 49);
    k.use(M.strip).box(f, L - 0.52, DECK + 0.5, 0, L - 0.18, TOP, 0.2, 13);
  }
}

function terra(k: Kit, f: HeroFrame, s0: number, s1: number, u0 = 0) {
  if (k.far) { k.use(paint('#8a3a2a', { glow: 0.06, glowColor: '#ff7a50' })).rect(f, s0, B0, s1, ROOF, 0.3); return; }
  const w = s1 - s0, n = Math.max(1, Math.round(w / 1.75)), cw = w / n;
  k.use(photo('terra', GAIN.terra, '#8a3a2a')).pic(f, s0, B0, s1, ROOF, 0, [u0, 0, u0 + w / 10.5, 1]);
  if (!k.near) return;
  k.use(M.terraE);
  for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) {
    const y = B0 + j * FH * 3 + (i % 2) * FH * 1.5, y1 = Math.min(ROOF, y + FH * 2.6);
    for (let q = 0; q < 3; q++) { const x = s0 + i * cw + cw * (0.25 + q * 0.25); k.box(f, x - 0.07, y + 0.4, 0, x + 0.07, y1, 0.45, 12); }
  }
}

function longFace(k: Kit, f: HeroFrame, a: number, b: number, tile: string, tw: number, shift = 0) {
  glass(k, f, a, b, tile, tw, shift);
  const n = Math.round((b - a) / 6), w = (b - a) / n;
  for (let i = 1; i < n; i++) {
    const c = a + i * w;
    if (k.far) { k.use(M.finE).rect(f, c - 0.5, B0, c + 0.5, ROOF - 2.5, 0.8); continue; }
    k.use(M.finE).box(f, c - 0.4, B0 - 1, 0, c + 0.4, ROOF - 2.5, 0.8, 60);
    k.use(photo('fin', GAIN.fin, '#8a8e92')).pic(f, c - 0.4, B0 - 1, c + 0.4, ROOF - 2.5, 0.8);
  }
}

function court(k: Kit, f: HeroFrame, tile: string, tw: number, rooms: number, shift = 0) {
  const L = f.len;
  ends(k, f, 0, L); glass(k, f, 0, L, tile, tw, shift);
  if (!k.near) return;
  const n = Math.max(1, Math.round(L / tw)) * rooms, w = L / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < NF; j++) {
    const gi = i % rooms, flip = (Math.floor(i / rooms) + Math.round(shift)) % 2;
    if (((flip ? rooms - 1 - gi : gi) + j) % 2 === 0) continue;
    const a = i * w + w * 0.1, b = (i + 1) * w - w * 0.1, y = B0 + j * FH;
    k.use(M.balc).box(f, a, y, 0, b, y + 0.28, 1.3, 61);
    k.use(M.rail).box(f, a, y + 0.28, 0, b, y + 1.3, 1.28, 13);
  }
}

function tower(k: Kit) {
  const N = at(TE, TN, TW, TN), W = at(TW, TN, TW, TS), Sf = at(TW, TS, TSE, TS);
  const ES = at(TSE, TS, TSE, TSI), CS = at(TSE, TSI, TL, TSI), CW = at(TL, TSI, TL, TNI), CN = at(TL, TNI, TE, TNI), EN = at(TE, TNI, TE, TN);

  ends(k, N, 0, N.len); longFace(k, N, 0, 36, 'long', 36); terra(k, N, 36, N.len);
  ends(k, Sf, 0, Sf.len); longFace(k, Sf, 0, Sf.len, 'west', 24, 1);
  ends(k, W, 0, W.len); glass(k, W, 0, W.len, 'west', 24);
  if (!k.far) for (let i = 1; i < 6; i++) for (const o of [-0.6, 0, 0.6]) { const c = (i * W.len) / 6 + o; k.use(M.dark).box(W, c - 0.12, B0, 0, c + 0.12, ROOF - 3, 0.5, 13); }
  k.use(M.dark).rect(W, 4, ROOF - 3, W.len - 4, TOP, 0.05);
  k.sign(W, 6, ROOF - 2.2, W.len - 6, TOP - 1.2, 0.12, 'MERCURE HOTEL', { glow: 1.2 });

  wingEnd(k, EN, 'endN'); wingEnd(k, ES, 'endS');
  k.sign(EN, 0.8, TOP - 3.8, EN.len - 1.2, TOP - 0.7, 0.5, 'MERCURE', { color: '#f4f4f2', glow: 2.0 });
  k.sign(EN, 3.0, TOP - 6.6, EN.len - 3.4, TOP - 4.3, 0.5, 'HOTEL', { color: '#f4f4f2', glow: 2.0 });

  for (const [a, b] of [[0, 3], [17, 20]]) { ends(k, CN, a, b); terra(k, CN, a, b, a / 60); }
  court(k, part(CN, 3, 17), 'court2', 18, 5); court(k, part(CN, 20, CN.len), 'court2', 18, 5, 1);
  ends(k, CS, CS.len - 3, CS.len); terra(k, CS, CS.len - 3, CS.len, 0.5);
  court(k, part(CS, 0, CS.len - 3), 'court', 25, 7);
  court(k, CW, 'court2', 18, 5);
  k.use(M.roof).cap(TOWER, TOP);
}

// ---------------- podium ----------------

const REC = 2.8, PW = 1.2;
const TENANTS: Shop[] = [
  { tile: 'iLobby', gain: 0.8, room: 'lobby' },
  { tile: 'iIza', name: 'ASHINO', font: 'serif', ink: '#e8c890' },
  { tile: 'iIza', flip: true, gain: 0.85 },
  { tile: 'iDine', gain: 0.9 },
  { tile: 'iDine', flip: true, gain: 0.8 },
  { tile: 'iCafe', name: 'ROLLS HANDROLL', gain: 0.95 },
  { tile: 'iBistro', name: "LA TABLE D'EMMA", font: 'serif', gain: 0.8 },
  { tile: 'iBistro', flip: true, gain: 0.7 },
  { tile: 'iCafe', flip: true, gain: 0.8 },
];

function pier(k: Kit, f: HeroFrame, c: number, top: number) {
  const a = c - PW / 2, b = c + PW / 2, v = top / 13.2;
  if (k.far) { k.use(M.wall).rect(f, a, 0, b, top, 0.2); return; }
  k.use(photo('rib', GAIN.rib, '#8a8c8e')).pic(f, a, -0.3, b, top, 0.25, [0, 0, 1, v]);
  k.use(M.dark).box(f, a, -0.3, -0.8, b, top, 0.25, 28);
  if (k.near) k.use(M.plinth).box(f, a - 0.05, -0.3, -0.8, b + 0.05, 0.5, 0.3, 29);
}

function bays(k: Kit, f: HeroFrame, s0: number, s1: number, n: number, sd: number, upper: boolean, hall = false) {
  const w = (s1 - s0) / n, rec = k.far ? 0 : REC, top = upper ? B0 : DECK;
  for (let i = 0; i <= n; i++) pier(k, f, s0 + i * w, top);
  const jamb: HeroSurface = paint('#4a4644', { glow: 0.04, glowColor: WARM });
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w + PW / 2, b = a + w - PW, x0 = s0 + i * w, x1 = x0 + w;
    if (!hall) {
      const t = TENANTS[(i + sd * 3) % TENANTS.length];
      shop(k, f, x0, x1, FL, G0, -rec, { ...t, gain: (t.gain ?? 1) * GAIN.shop, recess: 0, depth: 1.8, fascia: 0.5, board: '#26282b', door: 0.5, seed: i + sd * 20, furnish: i % 3 === 0, jamb });
    }
    if (upper && i === 3) {
      if (k.far) k.pane(f, a, G0, b, G1, 0, { room: 'dark', tint: GL, lit: 0, reflect: 0.6 });
      else k.use(photo('endS', 0.8, GL)).pic(f, a, G0, b, G1, -0.3, [0.1, 0.3, 0.5, 0.39]);
    } else k.use(photo(`scr${Math.floor(hash(i, sd) * 3)}`, GAIN.screen, '#8a8c8e')).pic(f, a, G0, b, G1, -0.1);
    if (upper) {
      if (k.far) k.use(M.dark).rect(f, a, G1, b, top);
      else {
        k.use(photo('upper', 1, '#3a3a3c')).run(f, x0, G1, x1, top - 0.9, -2.2);
        k.use(M.dark).box(f, a, top - 0.9, -2.2, b, top, 0, 61).box(f, a, G1, -2.2, b, G1 + 0.35, 0.1, 49);
        if (k.near) { k.use(M.rail).rect(f, a, G1 + 0.35, b, G1 + 1.2, -0.1); shrub(k, f, (a + b) / 2, G1 + 0.3, -0.8, 0.7, 1.1, i + 40); }
      }
    }
    if (i % 3 === 1) k.light(f, (a + b) / 2, G0 - 0.6, -1, WARM, 0.6, 9);
  }
  if (hall) lobby(k, f, s0, s1, -rec);
  if (!upper) k.use(M.dark).box(f, s0, G1, -0.5, s1, DECK, 0.05, 49);
  else k.use(M.dark).box(f, s0, G0 - 0.05, -0.6, s1, G0 + 0.25, 0.05, 33);
  if (!k.far) {
    k.use(photo('soff', GAIN.soff, '#6a3a30')).strip(f, s0, s1, -rec, -0.1, G0, true);
    k.use(photo('spill', GAIN.spill, '#7a7670')).strip(f, s0, s1, -rec, 0.4, FL);
    k.use(M.plinth).rect(f, s0, -0.4, s1, FL, 0.4);
    k.use(jamb).side(f, s0, -rec, -0.1, 0, G0, 1).side(f, s1, -rec, -0.1, 0, G0, -1);
  }
}

function lobby(k: Kit, f: HeroFrame, s0: number, s1: number, d: number) {
  const dep = 2.4, g = GAIN.lobby;
  shop(k, f, s0, s1, FL, G0, d, { tile: 'iLobby', gain: g, recess: 0, depth: dep, bay: 2.2, transom: 3.0, door: 0.5, room: 'lobby', seed: 5 });
  if (!k.near) return;
  const w = s1 - s0;
  // Columns and pendants between the glass and the backdrop give the hall depth.
  for (const t of [0.25, 0.75]) k.use(inner('timber', '#7a5a40', 0.12, WARM)).box(f, s0 + w * t - 0.3, FL, d - 1.6, s0 + w * t + 0.3, G0, d - 1.0, 13);
  for (let i = 0; i < 9; i++) {
    const x = s0 + 1 + ((w - 2) * i) / 8, y = 3.1 + (i % 3) * 0.25, q = d - 0.7 - (i % 2) * 0.9;
    k.use(inner('paint', '#1a1816', 0)).box(f, x - 0.015, y + 0.4, q - 0.015, x + 0.015, G0, q + 0.015, 13);
    k.use({ ...lamp(AMBER, 0.8), indoor: 1 }).cyl(f, x, q, 0.2, y, y + 0.4, 8, 0.2);
  }
  for (const t of [0.12, 0.88]) {
    const x = s0 + w * t;
    k.use(inner('fabric', '#8a5a44', 0.1, WARM)).box(f, x - 1, FL, d - 2.0, x + 1, FL + 0.45, d - 1.2, 29).box(f, x - 1, FL + 0.45, d - 2.0, x + 1, FL + 0.85, d - 1.8, 29);
  }
}

function plain(k: Kit, f: HeroFrame, sd: number) {
  k.use(M.wall).rect(f, 0, -0.5, f.len, DECK);
  if (k.far) return;
  const n = Math.max(1, Math.round(f.len / 6.5)), w = f.len / n;
  for (let i = 0; i < n; i++) {
    const a = i * w + 0.7, b = (i + 1) * w - 0.7, t = TENANTS[(i + sd) % TENANTS.length];
    k.use(photo(t.tile, 0.55 * GAIN.shop)).pic(f, a, 0.2, b, 3.8, 0.05);
    k.use(photo(`scr${i % 3}`, 0.8 * GAIN.screen, '#8a8c8e')).pic(f, a, G0, b, G1, 0.05);
    if (k.near) { k.use(FRAME); for (let q = 0; q <= 3; q++) { const x = a + ((b - a) * q) / 3; k.box(f, x - 0.05, 0.2, 0, x + 0.05, 3.8, 0.15, 13); } }
  }
}

function podium(k: Kit) {
  bays(k, F, -3, 52, 9, 0, true);
  // Entrance on the chamfer facing the junction, beside a tall sign pier.
  const C = at(-15.6, -16, -3, 0), e = C.len - 5;
  bays(k, C, 0, e, 3, 2, false, true);
  canopy(k, C, e / 2 - 3.5, e / 2 + 3.5, 3.3, -REC, -0.4, 0.3, M.dark, paint('#6a3a30', { glow: 0.08, glowColor: AMBER }), WARM, 1.8);
  k.use(M.dark).box(C, e, -0.5, -3.2, C.len, B0, 0.3, 29);
  if (!k.far) k.use(photo('mark', 1, '#34383e')).pic(C, e + 0.7, 2.2, C.len - 0.7, 7.2, 0.33);
  k.light(C, e / 2, 3.2, 1.5, WARM, 0.9, 12, true);
  bed(k, C, e + 0.3, C.len - 0.3, 0.3, 1.8, 0.6, M.plinth, 3, 0.9);
  bed(k, C, 0.8, e / 2 - 5, 0.6, 1.8, 0.5, M.plinth, 4, 0.8);
  for (const i of [1, 4, 6]) bed(k, F, -3 + i * 6.11 + 0.9, -3 + (i + 1) * 6.11 - 0.9, 0.7, 1.7, 0.45, M.plinth, 10 + i, 0.7);

  plain(k, at(-15.6, -23.2, -15.6, -16), 1);
  bays(k, at(10, -23.2, -15.6, -23.2), 0, 25.6, 4, 3, false);
  plain(k, at(10, -50, 10, -23.2), 2);
  plain(k, at(52, -50, 10, -50), 3);
  plain(k, at(52, 0, 52, -50), 4);

  k.use(M.pave).cap(PODIUM, DECK);
  k.use(M.dark).box(F, -15.6, DECK, -23.2, 10, DECK + 1.1, -22.9).box(F, -15.6, DECK, -23.2, -15.3, DECK + 1.1, -16, 63);
  k.use(M.lawn)
    .cap(ringOf(F, [[-14.5, -22], [-14.5, -16.5], [-3, -2], [TE, -2], [TE, -22]]), DECK + 0.15)
    .cap(ringOf(F, [[TW + 0.5, -1], [51.5, -1], [51.5, -49], [TW + 0.5, -49]]), DECK + 0.15)
    .cap(ringOf(F, [[TE + 1, TNI - 0.3], [TL - 0.3, TNI - 0.3], [TL - 0.3, TSI + 0.3], [11, TSI + 0.3], [11, -22.5], [TE + 1, -22.5]]), DECK + 0.15);
  for (let i = 0; i < 16; i++) {
    const s = -13 + hash(i, 1) * 12, d = -21 + hash(i, 2) * (s < -4 ? 5 : 16), r = 0.9 + hash(i, 3);
    shrub(k, F, s, DECK, d, r, 1 + r, i + 100);
  }
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-mercure-icon',
  replaces: ['w1061737632'],
  sculpt: 'st-cross-b-r2/sculpt.json',
  finish: { preset: 'new', combine: true, glass: { gain: 1.1, distort: 0.3, vary: 0.3, sat: 0.7, falloff: 0.6 }, clear: 0.8, clearShade: 0.2, weather: 0.4 },
  atlas: { fallback: '#5a6470' },
  shadowInset: 0.5,
  collision: (b) => {
    const y = b[0]?.groundY ?? 4;
    return { mode: 'replace', prisms: [{ ring: PODIUM, y0: y - 3, y1: y + DECK }, { ring: TOWER, y0: y + DECK, y1: y + TOP }] };
  },
  build(c) { const k = new Kit(c); podium(k); tower(k); },
})];
