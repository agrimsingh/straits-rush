// Park Regis, 23 Merchant Road: an L-shaped guest block over a podium, with two dark-framed glass volumes.
import { LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroWindow } from '../../api';
import type { Hex, Vec2 } from '../../../core/types';
import { across, at, back, balustrade, block, BOX, cladding, cyl, DARKBAR, emblem, F, flat, front, GREEN, hash, holed, lotus, louvres, M, nw, OUT, outline, pier, plantRoom, punched, rear, se, slabY, spill, trellis, WHITE } from './kit';
import type { K } from './kit';
import { band, farRoom, frontage, glaze } from './rooms';
import type { Kind } from './rooms';

/** Plan in grid space. */
export const Ht = { s0: 0.5, wing: 14, corner: 6.5, notch: 24.5, s1: 63, deck: 14.8, front: 30.9, x0: 48.6, x1: 61.8, xBack: 14.8 };
const G = 5.6, DECK = 9.4, FL = 3.3, FLOORS = 5, ROOF = DECK + FL * FLOORS, TOP = ROOF + 1.9, PENT = ROOF + 3.6;
const ROW = 1.85, XTOP = G + 7 * ROW;
const TINTS: Hex[] = [GREEN, '#406c66', '#3c6862'];
export const hotelOutline: Vec2[] = [[Ht.s0, 0], [Ht.s1, 0], [Ht.s1, Ht.deck], [Ht.x1, Ht.deck], [Ht.x1, Ht.front], [Ht.corner, Ht.front], [Ht.s0, Ht.notch]];

function guest(fl: number, id: number, i: number): HeroWindow {
  const r = hash(fl, i, id + 1), r2 = hash(fl, i, id + 2), on = r < 0.3;
  return { room: 'hotel', tint: TINTS[Math.floor(hash(fl, i, id) * 3)], lit: on ? +(0.3 + r2 * 0.25).toFixed(1) : 0, kelvin: [2700, 3000, 3200][Math.floor(r2 * 3)], blind: r2 > 0.75 ? 0.5 : r2 > 0.5 ? 0.25 : 0, depth: 5, reflect: 0.55, mullion: false, seed: Math.floor(hash(fl, i, id + 3) * 64) };
}

/** Projecting box window: glazed front and cheeks in a bronze frame on a concrete tray. */
function oriel(m: HeroMesh, w: number) {
  return m.module(`oriel${w}`, (q) => {
    const h = 2.2, p = 0.6, a = -w / 2, b = w / 2, f = LOCAL, win: HeroWindow = { room: 'hotel', tint: GREEN, lit: 0 };
    q.pane(f, a, 0, b, h, p, win);
    q.pane(across(f, b, p, 1), 0, 0, p, h, 0, win); q.pane(across(f, a, 0, -1), 0, 0, p, h, 0, win);
    q.use(M.frame);
    for (const s of [a, b]) q.box(f, s - 0.06, 0, p - 0.07, s + 0.06, h, p + 0.05, 15);
    for (const s of w > 3 ? [-w / 6, w / 6] : [0]) q.rect(f, s - 0.045, 0, s + 0.045, h, p + 0.04);
    for (const y of [0, 0.5, h - 0.1]) q.rect(f, a, y, b, y + 0.1, p + 0.03);
    for (const s of [a, b]) q.box(f, s - 0.05, 0.5, 0, s + 0.05, 0.6, p, 4 | 8);
    q.box(f, a - 0.08, -0.2, 0, b + 0.08, 0, p + 0.1, BOX);
    q.box(f, a - 0.08, h, 0, b + 0.08, h + 0.14, p + 0.1, BOX);
  });
}

/** Guest-room wall with staggered box windows between floors f0 and FLOORS. */
function guestWall(k: K, f: HeroFrame, id: number, f0 = 0, s0 = 0, s1 = f.len, f1 = FLOORS, plain = false) {
  const { m, g } = k, lod = plain ? Math.max(1, k.lod) : k.lod, y0 = g + DECK + f0 * FL, y1 = g + DECK + f1 * FL, L = s1 - s0;
  if (f1 <= f0) return;
  const n = Math.max(1, Math.floor((L - 0.4) / 5.6)), pitch = L / n;
  if (lod > 0) {
    if (lod === 1) {
      m.use(M.wall); m.rect(f, s0, y0, s1, y1);
      for (let fl = f0; fl < f1; fl++) for (const [c, w, i] of layout(n, pitch, fl)) m.pane(f, s0 + c - w / 2, g + DECK + fl * FL + 0.5, s0 + c + w / 2, g + DECK + fl * FL + 2.7, 0.3, { ...guest(fl, id, i), bars: [w > 3 ? 2 : 1, 1], frameColor: '#6a5a4c' });
    } else m.pane(f, s0, y0, s1, y1, 0, { room: 'hotel', tint: GREEN, lit: 0.45, kelvin: 3000, reflect: 0.5, cell: [pitch, FL], litShare: 0.3, frame: [0.25, 0.3], frameColor: WHITE, seed: id });
    return;
  }
  for (let fl = f0; fl < f1; fl++) {
    const y = g + DECK + fl * FL;
    m.use([M.wall, M.wall2, M.wall3][(fl + id) % 3]); m.rect(f, s0, y, s1, y + FL);
    for (const [c, w, i] of layout(n, pitch, fl)) {
      m.place(oriel(m, w), f, s0 + c, y + 0.5, 0, { win: guest(fl, id, i) });
    }
  }
}
function layout(n: number, pitch: number, fl: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  if (pitch < 5.2) { for (let i = 0; i < n; i++) out.push([(i + 0.5) * pitch, 2.6, i]); return out; }
  for (let i = 0; i < n; i++) {
    const odd = (i + fl * 2) % 5 === 3, sh = fl % 2 ? 0.4 : -0.4;
    out.push([(i + 0.5) * pitch + sh * Math.min(1, (pitch - 4.8) / 0.8), odd ? 2.6 : 4.4, i]);
  }
  return out;
}

/** Dark-framed glass grid. */
function grid(k: K, f: HeroFrame, y0: number, rows: number, id: number, kind: 'meeting' | 'office' = 'meeting', rh = ROW) {
  const { m, lod } = k, L = f.len, cols = Math.max(1, Math.round(L / 0.95)), w = L / cols, y1 = y0 + rows * rh;
  if (lod > 0) {
    const per = Math.max(1, Math.round(cols / 4)), up = Math.max(1, Math.round(rows / 2));
    m.pane(f, 0, y0, L, y1, 0, { room: kind, tint: GREEN, lit: 0.4, kelvin: 3200, reflect: 0.55, cell: [L / per, (y1 - y0) / up], litShare: 0.3, bars: [4, 2], frameColor: DARKBAR, seed: id });
    return;
  }
  for (let r = 0; r < rows; r += 2) for (let c = 0; c < cols; c += 4) {
    const on = hash(r, c, id) < 0.3, b = Math.min(L, (c + 4) * w), t = y0 + Math.min(rows, r + 2) * rh;
    m.pane(f, c * w, y0 + r * rh, b, t, 0, { room: kind, tint: TINTS[(r + c) % 3], lit: on ? 0.35 : 0, kelvin: 3200, depth: 6, reflect: 0.58, seed: id * 50 + r * 7 + c, mullion: false, blind: hash(c, r, id) < 0.2 ? 0.4 : 0 });
  }
  m.use(M.darkMullion);
  for (let c = 0; c <= cols; c++) m.box(f, c * w - 0.06, y0, 0, c * w + 0.06, y1, 0.14, OUT);
  for (let r = 0; r <= rows; r++) m.box(f, 0, y0 + r * rh - 0.06, 0, L, y0 + r * rh + 0.06, 0.1, 1 | 16 | 32);
}

/** Parapet band above the guest floors. */
function crown(k: K, f: HeroFrame) {
  const { m, lod, g } = k;
  m.use(M.wall3); m.rect(f, 0, g + ROOF, f.len, g + TOP);
  if (lod === 0) {
    m.use(M.sill); m.box(f, 0, g + TOP - 0.1, -0.3, f.len, g + TOP + 0.05, 0.06, 1 | 16 | 32);
    m.use(M.wall2); back(m, f, 0, g + ROOF + 0.6, f.len, g + TOP, -0.3);
  }
}
function nameSign(k: K, f: HeroFrame, c: number, w: number) {
  const { m, g, lod } = k;
  if (lod === 2) return;
  lotus(m, f, c - w / 2 + 0.6, g + ROOF + 0.95, 0.08, 1.2, { mat: 'steel-brushed', tint: '#8a8c8c', rough: 0.35, glow: 0.3 });
  m.sign(f, c - w / 2 + 1.5, g + ROOF + 0.4, c + w / 2, g + ROOF + 1.5, 0.1, { text: 'PARK REGIS', color: '#6e7072', glow: 0.45, weight: 600 });
}

/** Column of tall narrow windows. */
function slotWall(k: K, f: HeroFrame, id: number, cols: number[]) {
  const { m, lod, g } = k;
  if (lod > 0) { m.pane(f, 0, g + DECK, f.len, g + ROOF, 0, { room: 'hotel', tint: GREEN, lit: 0.4, kelvin: 3000, cell: [f.len / cols.length, FL], litShare: 0.3, frame: [0.6, 0.2], frameColor: WHITE, seed: id }); return; }
  for (let fl = 0; fl < FLOORS; fl++) {
    const y = g + DECK + fl * FL, hs = cols.map((c) => [c - 0.55, y + 0.4, c + 0.55, y + 2.9]);
    m.use(fl % 2 ? M.wall : M.wall2); holed(m, f, 0, y, f.len, y + FL, hs);
    hs.forEach((q, i) => punched(m, f, q, guest(fl, id, i), 1, 0.2));
  }
}

function umbrella(k: K, f: HeroFrame, s: number, d: number, h: number) {
  const { m } = k;
  m.use(M.black); cyl(m, f, s, d, 0.04, h, h + 2.6, 4, 0.04, false);
  m.use(M.redCanvas); cyl(m, f, s, d, 1.4, h + 2.2, h + 2.75, 8, 0.02, false);
  const [x, , z] = at(f, s, 0, d);
  m.cap(Array.from({ length: 8 }, (_, i) => [x + Math.cos((i / 8) * 6.283) * 1.38, z - Math.sin((i / 8) * 6.283) * 1.38] as Vec2), h + 2.22, true);
}

function tower(k: K) {
  const { m, lod, g } = k, { s0, wing, corner, notch, s1, deck, front: fr } = Ht;
  const main = front(wing, s1, deck), inner = se(wing, deck, fr), west = nw(s0, 0, notch), south = rear(s0, s1, 0), east = se(s1, 0, deck);
  guestWall(k, main, 1);
  guestWall(k, inner, 2, 0, 0, inner.len - 2.5);
  m.use(M.wall); m.rect(inner, inner.len - 2.5, g + DECK, inner.len, g + ROOF);
  // The faces turned away from Merchant Road keep the simpler windows.
  guestWall(k, west, 3, 0, 3.5, west.len, FLOORS, true);
  guestWall(k, south, 4, 0, 0, south.len, FLOORS, true);
  guestWall(k, east, 5);
  for (const f of [main, inner, west, south, east]) crown(k, f);
  nameSign(k, main, 30, 11);
  nameSign(k, inner, 7, 10);

  // Full-height glass strip at the end of the wing.
  const strip = front(corner, wing, fr);
  grid(k, strip, g + G, 12, 30, 'office', (TOP - G) / 12);

  // Cut corner with narrow windows and balconies.
  const cut = F(corner, fr, corner, notch + 3.5), cut2 = F(corner, notch + 3.5, s0, notch + 3.5), cut3 = nw(s0, notch, notch + 3.5);
  slotWall(k, cut, 6, [1.4]); slotWall(k, cut2, 7, [1.6, 4.2]); slotWall(k, cut3, 8, [1.75]);
  for (const f of [cut, cut2]) crown(k, f);
  const diag = F(corner, fr, s0, notch);
  for (const fl of [3, 4]) {
    const y = g + DECK + fl * FL, r = outline([[corner, fr], [corner, notch + 3.5], [s0, notch + 3.5], [s0, notch]]);
    m.use(M.clad); m.prism(r, y - 0.45, y, true, true);
    balustrade(k, diag, 0.2, diag.len - 0.2, y, -0.15, 1.05);
    if (lod === 0) umbrella(k, diag, diag.len / 2, -1.3, y);
  }
  if (lod === 0) umbrella(k, diag, diag.len / 2, -1.5, g + DECK);

  // Roof and set-back top floor.
  m.use(M.roof); m.cap(outline([[s0, 0], [s1, 0], [s1, deck], [wing, deck], [wing, fr], [corner, fr], [corner, notch + 3.5], [s0, notch + 3.5]]), g + (lod === 0 ? ROOF + 0.6 : TOP));
  const pr = [4, 56, 3, 11.5], base = g + ROOF + 0.6, top = g + PENT;
  [front(pr[0], pr[1], pr[3]), nw(pr[0], pr[2], pr[3]), rear(pr[0], pr[1], pr[2]), se(pr[1], pr[2], pr[3])].forEach((f, i) => {
    if (lod > 0 || i === 1 || i === 2) { m.use(M.wall2); m.rect(f, 0, base, f.len, top); return; }
    const hs: number[][] = [];
    for (let s = 1.5; s + 4 < f.len; s += 6.5) hs.push([s, top - 1.5, s + 4, top - 0.7]);
    m.use(M.wall2); holed(m, f, 0, base, f.len, top, hs);
    hs.forEach((q, j) => punched(m, f, q, guest(9, 40 + i, j), 3, 0.2));
  });
  m.use(M.roof); slabY(m, pr[0], pr[1], pr[2], pr[3], top);
  trellis(k, 6, 44, 2, 12.5, top, top + 1.3);
  plantRoom(k, 46, 54, 4.5, 10, top, 2.2);
  plantRoom(k, 3, 10, 16, 22, base, 2.4);
}

const CRAB: Vec2[][] = [
  [[-0.45, -0.25], [-0.2, -0.4], [0.2, -0.4], [0.45, -0.25], [0.35, 0], [-0.35, 0]],
  ...[-1, 1].flatMap((o): Vec2[][] => [
    [[o * 0.3, -0.1], [o * 0.55, -0.05], [o * 0.62, 0.2], [o * 0.5, 0.22]],
    [[o * 0.48, 0.15], [o * 0.66, 0.2], [o * 0.62, 0.45], [o * 0.5, 0.32], [o * 0.42, 0.5], [o * 0.38, 0.3]],
    [[o * 0.35, -0.2], [o * 0.68, -0.3], [o * 0.66, -0.38], [o * 0.3, -0.3]],
    [[o * 0.2, -0.35], [o * 0.55, -0.48], [o * 0.5, -0.52], [o * 0.15, -0.4]],
  ]),
];

/** Ground-floor frontage: recessed glazing under a band of point-fixed glass. */
function tenancy(k: K, f: HeroFrame, s0: number, s1: number, kind: Kind, seed: number, o: { band?: 'thin' | 'thick' | 'none'; door?: number; depth?: number; lit?: number } = {}) {
  const { m, lod, g } = k, h0 = g + 0.3, top = g + G, rec = -0.6;
  const t = g + (o.band === 'thick' ? 2.3 : 3.3), u = g + (o.band === 'thick' ? 3.5 : o.band === 'none' ? 3.3 : 3.6);
  if (lod > 0) {
    m.pane(f, s0, g - 0.5, s1, top, rec, farRoom(kind, seed));
    if (o.band === 'thick') { m.use(M.beige); m.rect(f, s0, t, s1, u, -0.1); }
    return;
  }
  frontage(k, f, s0, s1, h0, t, rec, kind, seed, 0);
  m.use(M.soffit); flat(m, f, s0, s1, rec, 0, top - 0.3, true);
  m.use(M.clad2); m.rect(f, s0, top - 0.3, s1, top, 0);
  m.use(M.granite); m.box(f, s0, g - 0.5, rec, s1, h0, 0.3, 1 | 16);
  glaze(m, f, s0, s1, h0, t, rec, o.door, 9);
  if (u > t) { m.use(M.beige); m.box(f, s0, t, rec, s1, u, -0.05, 1 | 16 | 32); }
  band(k, f, s0, s1, u, top - 0.3, -0.12, seed + 50);
  if (u === t) { m.use(M.soffit); flat(m, f, s0, s1, rec, -0.12, t, true); }
}

function podium(k: K) {
  const { m, lod, g } = k, { s0, wing, corner, notch, s1, deck, front: fr, x0, x1, xBack } = Ht;
  // Three bays under the white fascia.
  const f = front(wing, x0, fr), L = f.len, bw = L / 3;
  m.use(M.fascia); m.rect(f, 0, g + G, L, g + DECK);
  balustrade(k, f, 0, L, g + DECK);
  if (lod === 0) { m.use(M.soffit); flat(m, f, 0, L, -0.6, 0, g + G, true); m.use(M.trim); m.box(f, 0, g + DECK - 0.05, -0.3, L, g + DECK + 0.03, 0.04, 1 | 16 | 32); }
  for (let i = 0; i <= 3; i++) pier(k, f, Math.min(L - 0.5, Math.max(0.5, i * bw)), -0.4, 1.0, 0.8, g - 0.5, g + G);
  const kinds: Kind[] = ['cafe', 'bar', 'chinese'];
  for (let i = 0; i < 3; i++) tenancy(k, f, i * bw + 0.5 + (i ? 0 : 0.5), (i + 1) * bw - 0.5 - (i === 2 ? 0.5 : 0), kinds[i], 10 + i, { band: i === 2 ? 'thick' : 'thin', door: i === 0 ? 3 : i === 1 ? bw * 1.5 : undefined, lit: [0.9, 0.75, 0.6][i] });
  if (lod < 2) m.sign(f, bw * 1.5 - 1.3, g + 2.75, bw * 1.5 + 1.3, g + 3.2, -0.5, { text: 'SPLASH', color: '#f0e6d4', glow: 0.6, weight: 600 });
  spill(k, f, 4, g + 3.2, 0.8);
  spill(k, f, bw * 1.5, g + 3.2, 0.8);

  // Glass box over Tung Lok Seafood.
  const xf = front(x0, x1, fr), xs = se(x1, deck, fr), xw = nw(x0, xBack, fr);
  grid(k, xf, g + G, 7, 31);
  grid(k, xs, g + G, 7, 32);
  grid(k, xw, g + DECK, 5, 33, 'meeting', (XTOP - DECK) / 5);
  m.use(M.roof); slabY(m, x0, x1, xBack, fr, g + XTOP);
  if (lod === 0) {
    m.use(M.clad); m.box(xf, 0, g + G - 0.15, -0.6, xf.len, g + G - 0.05, 0.1, 1 | 32);
    for (let s = x0 + 1; s < x1 - 1; s += 1.2) { m.use(M.redCanvas); block(m, s, s + 0.3, fr - 3, fr - 0.8, g + XTOP, g + XTOP + 0.5, 31); }
  }
  pier(k, xf, 0.4, -0.4, 0.8, 0.8, g - 0.5, g + G); pier(k, xf, 4.4, -0.4, 1.0, 0.8, g - 0.5, g + G);
  tenancy(k, xf, 0.8, 3.9, 'chinese', 20, { band: 'none', door: 2.35, depth: 5.5 });
  tenancy(k, xf, 4.9, xf.len, 'chinese', 21, { band: 'none', depth: 9 });
  const board = { mat: 'paint' as const, tint: '#2f8aa6' as Hex, rough: 0.4, glow: 0.18, glowColor: '#60c0e0' as Hex };
  m.use(board); m.box(xf, 4.9, g + 2.2, -0.12, xf.len, g + 3.4, 0.05, BOX);
  if (lod < 2) {
    m.sign(xf, 5.2, g + 2.8, 7.9, g + 3.28, 0.08, { text: 'TUNG LOK', color: '#f4f4f0', glow: 0.6, weight: 700 });
    m.sign(xf, 5.4, g + 2.35, 7.7, g + 2.72, 0.08, { text: 'SEAFOOD', color: '#f4f4f0', glow: 0.6, weight: 700 });
    m.use({ mat: 'paint', tint: '#d0602e', rough: 0.4, glow: 0.4, glowColor: '#ff8040' }); emblem(m, xf, 8.9, g + 2.8, 0.08, 1.15, CRAB);
    m.sign(xf, 10.0, g + 2.4, 12.9, g + 3.2, 0.08, { text: '同乐海鲜', color: '#f4f4f0', glow: 0.6, weight: 700 });
  }
  spill(k, xf, 2.4, g + 3.6, 0.8, true);
  m.use(M.wall2); m.rect(xs, 0, g - 0.5, xs.len, g + G);
  m.rect(front(x1, s1, deck), 0, g - 0.5, s1 - x1, g + DECK);

  // Wing end and the cut corner.
  const wf = front(corner, wing, fr);
  pier(k, wf, 0.5, -0.4, 1.0, 0.8, g - 0.5, g + G); pier(k, wf, wf.len - 0.5, -0.4, 1.0, 0.8, g - 0.5, g + G);
  tenancy(k, wf, 1, wf.len - 1, 'lobby', 25, { band: 'none', door: wf.len / 2, depth: 8 });
  if (lod < 2) { m.use({ mat: 'paint', tint: '#6e3a66', rough: 0.45 }); m.box(wf, wf.len - 0.95, g + 2.2, 0, wf.len - 0.05, g + 3.0, 0.05, BOX); m.sign(wf, wf.len - 0.9, g + 2.5, wf.len - 0.1, g + 2.7, 0.07, { text: 'PARK REGIS', color: '#f4f0f0', glow: 0.5, weight: 600 }); }
  const diag = F(corner, fr, s0, notch);
  cladding(k, diag, 0, g + G, diag.len, g + DECK, 0, 1.45, 1.9, 8);
  balustrade(k, diag, 0, diag.len, g + DECK);
  pier(k, diag, diag.len - 0.5, -0.4, 1.0, 0.8, g - 0.5, g + G);
  service(k, diag, 0, diag.len - 1, 1.2);

  // Keng Cheow Street: loading bay and service doors under a glazed band.
  const wf2 = nw(s0, 0, notch);
  cladding(k, wf2, 0, g + G, wf2.len, g + DECK, 0, 1.6, 1.9, 9);
  balustrade(k, wf2, 0, 6, g + DECK);
  for (const s of [8, 16, wf2.len - 0.5]) pier(k, wf2, s, -0.4, 1.0, 0.8, g - 0.5, g + G);
  service(k, wf2, 0, 7.5, 1.2); service(k, wf2, 8.5, 15.5, 2.5, true); service(k, wf2, 16.5, wf2.len - 1, 1.2);
  for (const w of [rear(s0, s1, 0), se(s1, 0, deck)]) {
    if (lod > 0 || w.len > 30) { m.use(M.wall2); m.rect(w, 0, g - 0.5, w.len, g + DECK); continue; }
    m.use(M.foot); m.rect(w, 0, g - 0.5, w.len, g + 1.2);
    const hs: number[][] = []; for (let s = 2; s + 3 < w.len; s += 6.5) hs.push([s, g + 6.6, s + 3.5, g + 8.4]);
    m.use(M.wall2); holed(m, w, 0, g + 1.2, w.len, g + DECK, hs);
    hs.forEach((q, i) => punched(m, w, q, { room: 'office', tint: GREEN, lit: i % 4 === 1 ? 0.3 : 0, kelvin: 3500, seed: i }, 2));
    m.use(M.louvreTex); for (let s = 3; s + 4 < w.len; s += 13) m.box(w, s, g + 1.5, 0, s + 4, g + 4, 0.08, OUT);
  }

  // Pool deck.
  m.use(M.deckWood); m.cap(outline([[s0, notch], [s0, notch + 3.5], [corner, notch + 3.5], [corner, fr]]), g + DECK);
  slabY(m, wing, x0, deck, fr, g + DECK);
  if (lod < 2) {
    m.use(M.water); slabY(m, 20, 40, 19, 26, g + DECK + 0.04);
    if (lod === 0) {
      m.use(M.cream); for (const [a, b, c, d] of [[19.6, 40.4, 18.6, 19], [19.6, 40.4, 26, 26.4], [19.6, 20, 19, 26], [40, 40.4, 19, 26]]) block(m, a, b, c, d, g + DECK, g + DECK + 0.1);
      for (let s = 21; s < 40; s += 2.6) { m.use(M.canvas); block(m, s, s + 0.7, 27.2, 29.2, g + DECK + 0.1, g + DECK + 0.4, 31); }
      const df = front(wing, x0, fr);
      for (const s of [10, 20, 30]) umbrella(k, df, s, -13.5, g + DECK);
      m.use(M.cream); m.box(df, 0.3, g + DECK, -1.5, df.len - 0.3, g + DECK + 0.35, -0.4, 31);
    }
  }
}

function service(k: K, f: HeroFrame, s0: number, s1: number, rec: number, dock = false) {
  const { m, lod, g } = k, top = g + G;
  if (lod > 0) { m.use(M.wall2); m.rect(f, s0, g - 0.5, s1, top, -rec); m.use(M.spandrelG); m.rect(f, s0, g + 3.4, s1, top, -0.1); return; }
  m.use(M.foot); m.rect(f, s0, g - 0.5, s1, g + 1, -rec);
  m.use(M.wall2); m.rect(f, s0, g + 1, s1, top, -rec);
  m.reveal(f, s0, g - 0.5, s1, top, -rec, 0);
  m.use(M.paving); flat(m, f, s0, s1, -rec, 0.2, g + 0.06);
  band(k, f, s0, s1, g + 3.4, top, -0.1, 90);
  if (dock) {
    m.use(M.void); m.rect(f, s0 + 1, g + 0.1, s1 - 1, g + 3.2, -rec + 0.02);
    m.use(M.louvre); louvres(m, f, s0 + 1, g + 1.6, s1 - 1, g + 3.2, -rec + 0.15, 0.2, 0.08);
    m.use(M.yellow); for (const s of [s0 + 0.8, s1 - 0.8]) cyl(m, f, s, -0.3, 0.1, g, g + 1, 8);
  } else {
    m.use(M.void); m.rect(f, s0 + 1, g + 0.2, s0 + 3.6, g + 2.8, -rec + 0.02);
    m.use(M.louvre); louvres(m, f, s0 + 1, g + 0.2, s0 + 3.6, g + 2.8, -rec + 0.15, 0.16, 0.1);
    m.use({ mat: 'timber-painted', tint: '#8a8c8a', wear: 0.4 }); m.box(f, s1 - 2.6, g, -rec, s1 - 1, g + 2.3, -rec + 0.06, OUT);
    m.use({ mat: 'paint', tint: '#9a3a30' }); m.box(f, s1 - 3.4, g + 1, -rec, s1 - 3, g + 1.6, -rec + 0.2, 29);
  }
  m.light({ pos: at(f, (s0 + s1) / 2, g + 3.1, -rec / 2), color: '#ffe8cc', intensity: 0.4, range: 7, spill: false });
}

export function hotel(k: K) { tower(k); podium(k); }
