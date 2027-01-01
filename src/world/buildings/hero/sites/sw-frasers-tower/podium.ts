// The Oasis: three-storey podium on Telok Ayer Street with a covered walkway, finned upper floors and cascading planted terraces.
import { Rng } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { LOCAL, at, frameOn } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { FIN, LEDGE, M, U0, W, bev, art, chamfer, hedge, indoors, lit, openSeed, louvres, panels, pot, rail, railing, rectRing, ringOf, shell, shrub, table, tree, vary, xz } from './kit';
import { cabinet, cctv, conduit, cone, grate, serviceDoor } from './props';
import type { K } from './kit';
import { downlight, glazing, light, shop, surf } from './rooms';
import type { Shop } from './rooms';

const G1 = 5.0, G2 = 10.2, G3 = 15.0, ARC = 3.4;

// Outline, travelling with the outside on the right.
const A: Vec2 = W(-34.3, -54.2), Bp: Vec2 = W(-27.5, -18.3), C: Vec2 = W(-20.6, -0.6), D: Vec2 = W(-16.6, 4.2), E: Vec2 = W(-11.6, 3.8), F: Vec2 = W(-10.2, -1.5), Gp: Vec2 = W(-10.6, -12.8), H: Vec2 = W(U0, -13.4), I: Vec2 = W(U0, -57.4);
export const PODIUM = ringOf([[-34.3, -54.2], [-27.5, -18.3], [-20.6, -0.6], [-16.6, 4.2], [-11.6, 3.8], [-10.2, -1.5], [-10.6, -12.8], [U0, -13.4], [U0, -57.4]]);
const UPPER = ringOf([[-24, -55], [-20, -28], [-17, -21], [-14, -22], [-8, -18], [U0, -18], [U0, -56.6]]);

const FINS: HeroSurface = { mat: 'paint', tint: '#c3c6ca', rough: 0.5, metal: 0.15, wear: 0.2, detail: 0 };
const SPANDREL: HeroSurface = art('fins');
const PITCH = 0.25;

/** Run of fine vertical fins. */
function finRun(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, every = 1, d = -0.3) {
  if (k.lod || s1 - s0 < 0.3) return;
  const mod = k.m.module(`fins${every}`, (q) => {
    q.use(FINS);
    for (let i = 0; i < 12; i += every) { const s = (i + 0.5) * PITCH; q.box(LOCAL, s - 0.025, 0, 0.1, s + 0.025, 5, 0.28, every > 2 ? FIN : 5); }
  });
  const c = Math.max(1, Math.round((s1 - s0) / 3)), w = (s1 - s0) / c;
  for (let i = 0; i < c; i++) k.m.place(mod, f, s0 + i * w, y0, d, { scale: [w / 3, (y1 - y0) / 5, 1] });
}

/** One upper storey: louvred spandrel behind close fins and reflective glazing behind continuous ones. */
function storey(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, seed: number, rooms: HeroRoom[] = ['cafe', 'restaurant', 'kopitiam'], plain = false) {
  const m = k.m, r = new Rng(seed), sp = y0 + 2.0, d = k.lod ? 0 : -0.3;
  const n = k.lod === 2 ? 1 : Math.max(1, Math.round((s1 - s0) / 5)), w = (s1 - s0) / n;
  if (k.lod === 2) { m.pane(f, s0, y0, s1, y1, 0, { room: rooms[0], lit: 0.35, kelvin: 3200, reflect: 0.6, seed, cell: [5, y1 - y0], litShare: 0.8, frame: [0.1, 0.38], frameColor: '#9a9ea2', bars: [4, 1] }); return; }
  for (let i = 0, c = Math.max(1, Math.round((s1 - s0) / 3)), cw = (s1 - s0) / c; i < c; i++) m.use(SPANDREL).rect(f, s0 + i * cw, y0, s0 + (i + 1) * cw, sp, d);
  const kv = r.pick([2900, 3200, 3600, 4000]);
  for (let i = 0; i < n; i++) m.pane(f, s0 + i * w, sp, s0 + (i + 1) * w, y1 - 0.3, d, { room: 'office-open', tint: '#56646c', lit: r.chance(0.8) ? r.pick([0.2, 0.26]) : 0.08, kelvin: kv, reflect: 1, depth: 8, seed: openSeed(seed * 10 + i), bars: [3, 1], frameColor: '#6a7076', photo: 'podium' });
  m.use(M.aluGrey).box(f, s0, y1 - 0.3, d, s1, y1, d + 0.15, k.lod ? 1 : LEDGE);
  if (plain) { finRun(k, f, s0, s1, y0, y1, 6); return; }
  // Every third fin runs the full height; the rest stop just over the sill, except in one dense cluster.
  finRun(k, f, s0, s1, y0 - 0.1, y1, 3);
  finRun(k, f, s0, s1, y0 - 0.1, sp + 0.25, 2, d - 0.01);
  const c = Math.max(1, Math.round((s1 - s0) / 3)), cw = (s1 - s0) / c, j = Math.floor(r.range(0.3, 0.7) * c);
  finRun(k, f, s0 + j * cw, s0 + (j + 1) * cw, sp + 0.25, y1, 1, d - 0.01);
}

/** Three-storey finned pavilion on a street edge, its fins rising past the roof. */
function pavilion(k: K, f: HeroFrame, s0: number, s1: number, seed: number, dep = 9) {
  const m = k.m, g = k.g, y2 = g + G2, y3 = g + G3;
  storey(k, f, s0, s1, g + G1, y2, seed);
  storey(k, f, s0, s1, y2, y3, seed + 50);
  m.use(M.roof).cap(rectRing(f, s0, -dep, s1, -0.3), y3);
  const sides = [frameOn(xz(f, s0, -dep), xz(f, s0, 0)), frameOn(xz(f, s1, 0), xz(f, s1, -dep)), frameOn(xz(f, s1, -dep), xz(f, s0, -dep))];
  sides.forEach((q, i) => storey(k, q, 0, q.len, y2, y3, seed + 60 + i, undefined, i === 2));
  for (const q of [frameOn(xz(f, s0, 0), xz(f, s1, 0)), sides[0], sides[1]]) crownFins(k, q, y3);
}
function crownFins(k: K, f: HeroFrame, y: number, h = 1.4) {
  if (k.lod === 2) return;
  if (k.lod) { k.m.use(FINS).rect(f, 0, y, f.len, y + h * 0.6, 0); return; }
  finRun(k, f, 0, f.len, y, y + h, 2);
  hedge(k, f, 0.5, f.len - 0.5, y, -1.2, 1.2, 1.3, 5);
}

/** Lower glazed link between pavilions: louvred parapet and a glass canopy. */
function link(k: K, f: HeroFrame, s0: number, s1: number, seed: number) {
  const m = k.m, y = k.g + G1, y2 = k.g + G2;
  m.use({ mat: 'louvre', tint: '#6f7278', wear: 0.4, metal: 0.15 }).rect(f, s0, y, s1, y + 1.8, 0);
  if (k.lod === 2) return;
  m.pane(f, s0, y + 1.8, s1, y2, -4, { room: 'restaurant', tint: '#4a5458', lit: 0.35, kelvin: 3000, reflect: 0.6, seed, bars: [3, 1], frameColor: '#5a5f66' });
  m.use(M.deck).box(f, s0, y + 1.5, -4, s1, y + 1.6, 0, 16);
  m.use(M.aluGrey).box(f, s0, y2 - 0.2, -4, s1, y2, 0.1, k.lod ? 33 : 49);
  m.use(k.lod ? M.aluGrey : M.clear).box(f, s0, y2 - 0.1, -4, s1, y2 - 0.08, 0, 48);
  if (!k.lod) {
    m.use(M.aluGrey);
    for (let s = s0 + 1.2; s < s1; s += 1.5) m.box(f, s - 0.05, y2 - 0.3, -4, s + 0.05, y2 - 0.1, 0, 44);
    hedge(k, f, s0 + 0.3, s1 - 0.3, y + 1.6, -0.6, 0.8, 0.8);
  }
  m.use(M.aluGrey).box(f, s0, y, -4, s1, y2, 0, 12);
}

function pier(k: K, f: HeroFrame, s: number, i: number) {
  const m = k.m, g = k.g;
  if (k.lod) { m.use(M.granite).box(f, s - 0.55, g, -1.0, s + 0.55, g + G1, -0.2, 13); return; }
  chamfer(m.use(M.graniteFoot), f, s - 0.55, g, -1.0, s + 0.55, g + 0.9, -0.2, 0.05, false);
  chamfer(m.use(vary(M.granite, i + Math.round(s))), f, s - 0.55, g + 0.9, -1.0, s + 0.55, g + G1, -0.2, 0.05, false);
}

/** Covered walkway along a street edge. */
function arcade(k: K, f: HeroFrame, piers: number[]) {
  const m = k.m, g = k.g;
  m.use(M.paving2).box(f, -0.5, g - 0.4, -ARC, f.len + 0.5, g + 0.12, 1.2, 17);
  if (k.lod === 2) { m.pane(f, 0, g, f.len, g + G1, -1, { room: 'restaurant', lit: 0.35, kelvin: 3000, seed: 3, cell: [6, G1], litShare: 0.7, frame: [0.2, 0], frameColor: '#a8a6a0' }); return; }
  m.use(M.soffitDark).box(f, -1, g + G1, -ARC - 0.5, f.len + 1, g + G1 + 0.1, 0, 32);
  if (k.lod) m.use(M.aluDark).box(f, 0, g + G1 - 0.25, -0.4, f.len, g + G1, 0.1, 49);
  else rail(m.use(M.aluDark), f, 0, g + G1 - 0.25, -0.4, f.len, g + G1, 0.1, 0.03);
  piers.forEach((s, i) => pier(k, f, s, i));
  if (!k.lod) {
    for (let s = 2; s < f.len; s += 3) downlight(k, at(f, s, g + G1, -1.9), M.lampOut, 0.14);
    grate(k, f, 0, f.len, g + 0.12, 0.6);
  }
}

function carpark(k: K, f: HeroFrame, s0: number, s1: number) {
  const m = k.m, g = k.g, d = -ARC, mid = (s0 + s1) / 2;
  const blk = surf('paint', '#1e2023', { rough: 0.55 }), sd = -1.2;
  if (k.lod) m.use(blk).rect(f, s0, g + 3.9, s1, g + 4.7, sd + 0.2); else rail(m.use(blk), f, s0, g + 3.9, sd, s1, g + 4.7, sd + 0.2, 0.03, 63);
  if (k.lod < 2) m.use(lit('carpark', 0.5, '#f0f0ff')).rect(f, s1 - 4.8, g + 3.95, s1, g + 4.65, sd + 0.22);
  if (k.lod) { m.use(M.shadow).rect(f, s0, g, s1, g + G1, d); return; }
  m.use(M.dark).rect(f, s0, g + 4.7, s1, g + G1, d);
  indoors(k, () => {
    shell(m, f, s0, s1, g + 0.12, g + 3.9, d - 12, d, surf('concrete', '#4a4a48'), surf('concrete', '#5a5854'), surf('concrete', '#4a4844'));
    bev(m.use(surf('concrete', '#5a5854')), f, mid - 0.4, g, d - 12, mid + 0.4, g + 0.3, d - 1, 0.04);
    for (const s of [s0 + 2.2, s1 - 2.2]) for (let dd = d - 2; dd > d - 12; dd -= 3) m.use(M.lamp).box(f, s - 0.6, g + 3.87, dd, s + 0.6, g + 3.9, dd + 0.12, 32);
    for (const [a, b] of [[s0 + 0.3, mid - 0.5], [mid + 0.5, s1 - 0.3]]) for (let x = a, i = 0; x < b - 0.1; x += 0.6, i++) m.use(surf('paint', i % 2 ? '#c8c4bc' : '#9a4c42')).box(f, x, g + 1, d - 4, Math.min(b, x + 0.6), g + 1.1, d - 3.92, 51);
    bev(m.use(M.aluGrey), f, mid - 0.25, g + 0.3, d - 4.2, mid + 0.25, g + 1.4, d - 3.8, 0.04);
    bev(m.use(M.dark), f, mid - 0.2, g + 0.3, d - 2.6, mid + 0.2, g + 1.5, d - 2.3, 0.03);
    // Sprinkler main and a painted dado.
    m.use(surf('paint', '#8a4a40')).box(f, s0 + 0.4, g + 3.6, d - 12, s0 + 0.5, g + 3.7, d, 41);
    m.use(surf('paint', '#5c6a70')).box(f, s0, g + 0.12, d - 12, s0 + 0.02, g + 1.3, d, 8); m.box(f, s1 - 0.02, g + 0.12, d - 12, s1, g + 1.3, d, 4);
  }, 0.8);
  for (let s = s0 + 0.2; s < s1 - 0.4; s += 0.8) m.use(surf('paint', (Math.round(s / 0.8) % 2) ? '#a89048' : '#2a2a2a', { wear: 0.6, rough: 0.8 })).box(f, s, g + 0.12, d - 0.4, s + 0.8, g + 0.16, d, 16);
  light(k, f, mid, g + 3.2, d - 5, 0.35, 10, '#f0f0ff');
  // Directory on the pier.
  bev(m.use(blk), f, s1 + 0.15, g + 1.4, -0.2, s1 + 1.05, g + 3.0, -0.12, 0.02, 61);
  m.use(lit('b1', 0.4, '#ffffff')).rect(f, s1 + 0.17, g + 1.42, s1 + 1.03, g + 2.98, -0.11);
  m.use(art('art')).rect(f, 30.65, g + 1.6, 31.35, g + 3.8, -0.18);
}

function loading(k: K, f: HeroFrame, s0: number, s1: number) {
  const m = k.m, g = k.g, d = -ARC;
  if (k.lod) { m.use(M.shadow).rect(f, s0, g, s1, g + G1, d); return; }
  m.use(M.concrete).rect(f, s0, g + 4.3, s1, g + G1, d);
  indoors(k, () => {
    shell(m, f, s0, s1, g + 0.12, g + 4.3, d - 10, d, surf('concrete', '#6a6a68'), surf('concrete', '#8a8884'), surf('concrete', '#77756f'));
    m.use(M.sheetPaint).rect(f, s0 + 0.6, g + 1, s1 - 0.6, g + 4, d - 9.95);
    rail(m.use(surf('concrete', '#8a8884')), f, s0, g, d - 10, s1, g + 1, d - 8.5, 0.04, 17);
    for (const s of [s0 + 1, s1 - 1.3]) m.use(M.dark).box(f, s, g + 0.5, d - 8.5, s + 0.3, g + 0.95, d - 8.35, 29);
    for (const dd of [-3, -7]) m.use(M.lamp).box(f, s0 + 2, g + 4.27, d + dd, s1 - 2, g + 4.3, d + dd + 0.12, 32);
    conduit(k, f, s0, s1, g + 4.05, d - 10);
    for (const s of [s0 + 2, s0 + 3]) { bev(m.use(surf('paint', '#3f5a48', { rough: 0.7 })), f, s, g + 0.2, d - 7, s + 0.7, g + 1.2, d - 6.2, 0.05, 31); m.use(M.dark).box(f, s - 0.03, g + 1.2, d - 7.03, s + 0.73, g + 1.26, d - 6.17, 63); }
    cone(k, f, s1 - 0.6, g + 0.12, d - 1.5);
  }, 0.35);
  light(k, f, (s0 + s1) / 2, g + 3.6, d - 4, 0.8, 9, '#f0f0ff');
  m.use(M.aluWorn);
  for (let i = 0; i < 5; i++) m.box(f, s0 + 0.1 + i * 0.16, g + 0.15, d - 1.2, s0 + 0.18 + i * 0.16, g + 4.2, d, 13);
}

function service(k: K, f: HeroFrame, s0: number, s1: number) {
  const m = k.m, g = k.g, d = -ARC;
  m.use(M.granite2).rect(f, s0, g, s1, g + G1, d);
  if (k.lod) return;
  m.use(M.graniteFoot).box(f, s0, g, d, s1, g + 0.8, d + 0.02, 17);
  serviceDoor(k, f, s0 + 1, g + 0.12, d + 0.02);
  cabinet(k, f, s0 + 4.2, g + 1.2, d);
  cabinet(k, f, s0 + 5.2, g + 1.3, d);
  louvres(k, f, s0 + 1, s1 - 1, g + 3.7, g + 4.6, d + 0.2, 0.2);
  conduit(k, f, s0 + 3.2, s1, g + 3.2, d);
}

const fascia = (c: string) => surf('paint', c, { rough: 0.6, wear: 0.3 });
// #01-01 keeps the lettering in the reference photo; the other units carry the current directory tenants.
const MUCHACHOS: Shop = { name: 'MUCHACHOS', color: '#cfc4a8', fascia: fascia('#6a3028'), seed: 41, low: true, plinth: 0.7, signAt: 28.8, font: 'condensed', art: lit('muchachos', 0.5, '#fff0d8') };
const TORISEI: Shop = { name: 'TORISEI', color: '#dcd0b8', wall: surf('plaster-rough', '#9a8e7e'), floor: M.timberDark, accent: surf('timber-painted', '#4a3a30'), fascia: surf('timber-painted', '#3a302a'), seed: 45, real: true, glass: M.smoke };
const PROX: Shop = { name: 'Prox Coffee', color: '#e2dccf', fascia: fascia('#4a4038'), seed: 42, room: 'cafe' };
const STARBUCKS: Shop = { name: 'STARBUCKS', color: '#e2e0da', fascia: surf('timber-painted', '#2f4a3c'), seed: 43, room: 'cafe' };
const SALT: Shop = { name: 'Salt & Soul', color: '#e2dccf', fascia: fascia('#3c3a38'), seed: 44, font: 'serif' };

/** Planted edge with a parapet along a frame. */
function edge(k: K, f: HeroFrame, y: number, green = true) {
  const m = k.m;
  if (k.lod) m.use(M.aluGrey).box(f, 0, y - 0.1, -0.3, f.len, y + 0.6, 0.05, k.lod === 2 ? 1 : 19);
  else rail(m.use(vary(M.aluGrey, Math.round(f.len * 10))), f, 0, y - 0.1, -0.3, f.len, y + 0.6, 0.05, 0.04, 19, M.dust);
  if (!green || k.lod === 2) return;
  m.use(M.concrete).box(f, 0.3, y, -1.8, f.len - 0.3, y + 0.8, -0.3, 19);
  hedge(k, f, 0.4, f.len - 0.4, y + 0.75, -1.05, 1.3, 0.9);
  railing(k, [xz(f, 0, -0.15), xz(f, f.len, -0.15)], y + 0.6, 0.6);
}

export function podium(k: K) {
  const m = k.m, g = k.g, y0 = g + 0.12, y1 = g + G1, d = -ARC;
  const [t1, t2, l1, l2, l3, l4, l5, , back] = [A, Bp, C, D, E, F, Gp, H, I].map((p, i, a) => frameOn(p, a[(i + 1) % a.length]));

  // Telok Ayer Street.
  arcade(k, t1, [0.6, 7, 13.5, 25.6, 31, 36.2]);
  arcade(k, t2, [6.5, 12.8, 18.4]);
  if (k.lod < 2) {
    loading(k, t1, 1.2, 6.4);
    m.use(M.granite2).rect(t1, 0, g, 1.2, y1, d); m.rect(t1, 6.4, g, 7, y1, d);
    service(k, t1, 7, 13.5);
    carpark(k, t1, 14.1, 25);
    m.use(M.granite2).rect(t1, 13.5, g, 14.1, y1, d); m.rect(t1, 25, g, 25.6, y1, d);
    shop(k, t1, 25.6, t1.len, y0, y1, d, 8, MUCHACHOS);
    shop(k, t2, 0, 12.8, y0, y1, d, 8, TORISEI);
    shop(k, t2, 12.8, t2.len, y0, y1, d, 6, PROX);
    light(k, t1, 31, g + 4.2, 0.8, 1.8, 14, '#ffd2a0', true);
    cctv(k, t1, 13.5, g + 4.4, -0.2); cctv(k, t2, 12.8, g + 4.4, -0.2);
  }
  // Three-storey pavilions along Telok Ayer Street, parted by louvred slots and lower links.
  pavilion(k, t1, 0.2, 9.5, 1);
  if (k.lod) m.use(M.louvre).rect(t1, 9.5, y1, 13.5, g + G3);
  else { m.use(M.aluDark).reveal(t1, 9.5, y1, 13.5, g + G3, -0.8, 0); louvres(k, t1, 9.5, 13.5, y1, g + G3, -0.6, 0.35); }
  m.use(M.roof).box(t1, 9.5, g + G3 - 0.1, -9, 13.5, g + G3, -0.6, 16);
  m.use(M.aluGrey).box(t1, 9.5, g + G2, -9, 13.5, g + G3, -8.9, 2);
  pavilion(k, t1, 13.5, 31.8, 2);
  link(k, t1, 31.8, t1.len, 7);
  link(k, t2, 0, 4, 8);
  pavilion(k, t2, 4, t2.len, 3, 8);

  // The rounded end toward the church.
  [l1, l2, l3, l4].forEach((f, i) => {
    const plinth = surf('granite', '#6a6e6e', { wear: 0.6, rough: 0.65 });
    if (k.lod) m.use(M.graniteFoot).rect(f, -0.2, g - 0.3, f.len + 0.2, g + 0.8, 0.05);
    else rail(m.use(vary(plinth, i)), f, -0.2, g - 0.3, -0.3, f.len + 0.2, g + 0.8, 0.05, 0.04, 17);
    glazing(k, f, 0, f.len, g + 0.8, y1, k.lod ? 0 : -0.25, { room: i % 2 ? 'cafe' : 'restaurant', lit: 0.4, kelvin: 3000, seed: 60 + i * 5, rows: [g + 3.4], mapped: true, reflect: 0.6 });
    if (k.lod === 1) m.use(M.granite).box(f, -0.4, g, -0.6, 0.4, y1, 0.1, 15);
    if (!k.lod) { chamfer(m.use(M.graniteFoot), f, -0.4, g, -0.6, 0.4, g + 1, 0.1, 0.05, false); chamfer(m.use(vary(M.granite, i)), f, -0.4, g + 1, -0.6, 0.4, y1, 0.1, 0.05, false); }
    storey(k, f, 0, f.len, y1, g + G2, 10 + i, ['restaurant', 'cafe']);
    storey(k, f, 0, f.len, g + G2, g + G3, 30 + i, ['restaurant', 'cafe']);
    crownFins(k, f, g + G3, i === 0 ? 2.6 : 1.4);
  });
  light(k, l2, l2.len / 2, g + 4, 1.2, 0.9, 9, '#ffd2a0');
  shop(k, l5, 0.5, l5.len - 0.5, y0, y1, k.lod ? 0 : -1.0, 6, STARBUCKS);
  if (k.lod < 2) m.sign(l2, 0.6, g + 1.0, l2.len - 0.6, g + 1.6, 0.05, { text: SALT.name, color: SALT.color!, glow: 0.4, font: 'serif', weight: 700 });
  for (const [a, b] of [[-0.3, 0.5], [l5.len - 0.5, l5.len]]) { if (k.lod) m.use(M.granite).box(l5, a, g, -1.1, b, y1, 0, 13); else chamfer(m.use(M.granite), l5, a, g, -1.1, b, y1, 0, 0.05, false); }
  if (!k.lod) {
    m.use(M.soffitDark).box(l5, 0, y1, -1.1, l5.len, y1 + 0.1, 0, 32); m.use(M.paving).box(l5, 0, g - 0.4, -1, l5.len + 3, y0, 6, 17);
    for (const s of [6.5, 9.5]) { const [x, z] = xz(l5, s, 2.2); table(k, x, y0, z, 3); }
    for (const s of [0.8, 11]) { const [x, z] = xz(l5, s, 0.6); pot(k, x, y0, z, 1.2); }
  }
  storey(k, l5, 0, l5.len, y1, g + G2, 15);
  storey(k, l5, 0, l5.len, g + G2, g + G3, 35);
  crownFins(k, l5, g + G3);

  // Rear wall.
  panels(k, back, 0, back.len, g - 0.3, g + G2, 0, M.board, 4.5, 4);
  m.use(M.graniteFoot).box(back, 0, g - 0.3, 0, back.len, g + 1, 0.1, k.lod ? 1 : 17);
  if (k.lod < 2) for (let s = 3; s < back.len - 6; s += 9) {
    m.use(M.louvre).rect(back, s, g + 6.5, s + 6, g + 9.5, 0.05);
    m.use(M.granite2).box(back, s - 2, g, 0, s - 1.2, g + G2, 0.4, 13);
  }
  if (k.lod < 2) m.use(M.aluWorn).box(back, 0, g + G1 - 0.2, 0, back.len, g + G1 + 0.2, 0.5, LEDGE);

  // Roof of the rounded end, closed on its inner side.
  const END = ringOf([[-20.6, -0.6], [-16.6, 4.2], [-11.6, 3.8], [-10.2, -1.5], [-10.6, -12.8], [-18, -8]]);
  m.use(M.roof).cap(END, g + G3);
  for (const q of [frameOn(Gp, W(-18, -8)), frameOn(W(-18, -8), C)]) { storey(k, q, 0, q.len, g + G2, g + G3, 38 + Math.round(q.len), undefined, true); }
  // Landscaped deck between the pavilions.
  m.use(M.deck).cap(PODIUM, g + G2);
  edge(k, back, g + G2, false);
  if (k.lod < 2) {
    for (const [u, v] of [[-14, -16], [-19, -14], [-6, -15.5]]) { const [x, z] = W(u, v); tree(k, x, g + G2, z, 4.5, true); }
    for (const [u, v] of [[-12, -14.5], [-16.5, -12]]) { const [x, z] = W(u, v); table(k, x, g + G2, z, 3); }
  }

  // Set-back third storey and its roof garden.
  const up = UPPER.map((p, i) => frameOn(p, UPPER[(i + 1) % UPPER.length]));
  up.forEach((f, i) => {
    const toTower = f.n[0] * 0.861 + f.n[1] * 0.508 > 0.95;
    if (toTower) return;
    if (f.n[0] * 0.508 - f.n[1] * 0.861 > 0.9) { m.use(M.board).rect(f, 0, g + G2, f.len, g + G3); edge(k, f, g + G3, false); return; }
    storey(k, f, 0, f.len, g + G2, g + G3, 20 + i, undefined, true);
    edge(k, f, g + G3);
  });
  m.use(M.lawn).cap(UPPER, g + G3);
  if (k.lod < 2) {
    const pf = frameOn(W(-19, -30), W(-1, -30));
    m.use(M.paving).box(pf, 0, g + G3, -3, 18, g + G3 + 0.08, 0, 16);
    m.use(M.concrete).box(pf, 8, g + G3, -20, 16, g + G3 + 3, -13, 31);
    louvres(k, pf, 9, 15, g + G3 + 0.8, g + G3 + 2.6, -12.8, 0.35);
    for (const [u, v] of [[-15, -27], [-12, -30], [-4, -24], [-18, -40], [-20, -50]]) { const [x, z] = W(u, v); tree(k, x, g + G3, z, 4.2, true); }
    if (!k.lod) for (let i = 0; i < 5; i++) { const [x, z] = xz(pf, 1 + i * 2.2, -6 - (i % 2) * 2); shrub(k, x, g + G3, z, 1.1); }
  }
}
