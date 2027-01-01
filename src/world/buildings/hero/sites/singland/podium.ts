import { Rng, clipRing, orient } from '../../../core/geom';
import type { Vec2 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroCtx, HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { FIN, GLASS, H, LEDGE, M, TOWER, beam, cell, chamfer, coated, corrugated, door, facing, frames, indoors, kit, louvres, railing, rectRing, shell, shrub, smoothWall, table, tenants, tree, wall, xz } from './kit';
import type { K } from './kit';

const RING: Vec2[] = [[-142.5, -159.6], [-83.5, -149.6], [-80.8, -166.9], [-73.5, -167.2], [-68.9, -215.2], [-105.7, -217.5], [-137.3, -192.7], [-139.5, -192.9]];
const GF = 4.6, REC = -2.6;
const FASCIA: HeroSurface = { mat: 'paint', tint: '#a3a8ae', wear: 0, ao: 1.4 };
const WARM: HeroSurface = { mat: 'plaster', tint: '#b8ab98' };

interface Shop { s0: number; s1: number; depth: number; name: string; room: HeroRoom; color: string; kelvin: number; kind: 'bank' | 'food' | 'cafe' }
const SHOPS: Shop[] = [
  { s0: 8, s1: 16, depth: 5, name: 'HSBC', room: 'lobby', color: '#c8102e', kelvin: 4500, kind: 'bank' },
  { s0: 16.6, s1: 24.4, depth: 7, name: 'Aussie Roll', room: 'restaurant', color: '#2b2b2b', kelvin: 3200, kind: 'food' },
  { s0: 25, s1: 32.8, depth: 8, name: 'Starbucks', room: 'cafe', color: '#0b6b4a', kelvin: 2800, kind: 'cafe' },
];

function shop(k: K, f: HeroFrame, sh: Shop, i: number) {
  const m = k.m, y0 = k.g + 0.15, y1 = k.g + GF - 0.9, { s0, s1 } = sh, mid = (s0 + s1) / 2;
  m.use({ mat: 'paint', tint: sh.color, wear: 0.1 }).box(f, s0, y1, REC, s1, k.g + GF, REC + 0.25, 49);
  m.sign(f, mid - 2.6, y1 + 0.15, mid + 2.6, k.g + GF - 0.15, REC + 0.28, { text: sh.name, color: '#ffffff', glow: 1.2, font: 'sans', weight: 600 });
  m.light({ pos: at(f, mid, y1 - 0.3, REC + 1.2), color: sh.kelvin > 4000 ? '#eef2ff' : '#ffd6a0', intensity: 1.2, range: 12, live: i !== 1 && !k.lod });
  if (k.lod) { m.pane(f, s0, y0, s1, y1, REC, { room: sh.room, tint: '#8090a0', lit: 0.9, kelvin: sh.kelvin, reflect: 0.3, depth: sh.depth, seed: 60 + i }); return; }
  const back = REC - sh.depth, cool = sh.kind === 'bank';
  const wl: HeroSurface = cool ? { mat: 'plaster', tint: '#c2c4c6' } : WARM;
  indoors(k, () => shell(m, f, s0, s1, y0, y1, back, REC, cool ? M.marbleFloor : { mat: 'timber', tint: '#8a6a4c' }, wl, M.soffit));
  m.use(M.clear).rect(f, s0, y0, s1, y1, REC);
  m.use(M.dark);
  for (let j = 0; j <= 5; j++) { const s = s0 + ((s1 - s0) * j) / 5; m.box(f, s - 0.04, y0, REC - 0.06, s + 0.04, y1, REC + 0.06, 15); }
  m.box(f, s0, y0 + 2.85, REC - 0.06, s1, y0 + 2.93, REC + 0.06, LEDGE);
  m.box(f, s0, y0, REC - 0.06, s1, y0 + 0.12, REC + 0.06, 17);
  door(k, f, mid, y0, REC + 0.03, 2, 2.7);
  m.use(cool ? M.lampCool : M.lamp);
  for (let d = REC - 1.2; d > back + 0.5; d -= 2) for (let s = s0 + 1.5; s < s1 - 1; s += 2.4) m.box(f, s, y1 - 0.03, d, s + 1, y1, d + 0.3, 32);
  m.light({ pos: at(f, mid, y1 - 0.5, REC - sh.depth / 2), color: cool ? '#eef2ff' : '#ffd6a0', intensity: 0.9, range: 9 });
  indoors(k, () => furnish(k, f, sh, y0, y1, back));
}

function furnish(k: K, f: HeroFrame, sh: Shop, y0: number, y1: number, back: number) {
  const m = k.m, { s0, s1 } = sh;
  if (sh.kind === 'bank') {
    m.use({ mat: 'paint', tint: '#c8102e', glow: 0.8, glowColor: '#ff5040' }).rect(f, s0 + 1, y0 + 2.3, s1 - 1, y0 + 3, back + 0.03);
    for (let j = 0; j < 4; j++) {
      const s = s0 + 1 + j * 1.6;
      m.use(M.aluGrey).box(f, s, y0, back, s + 0.9, y0 + 1.9, back + 0.5, 29);
      m.use({ mat: 'emissive', tint: '#8098b0', glow: 1, glowColor: '#b8d4ff' }).rect(f, s + 0.2, y0 + 1.2, s + 0.7, y0 + 1.6, back + 0.52);
    }
    m.use(M.marble).box(f, s0 + 0.6, y0, REC - 2.4, s0 + 2.8, y0 + 1, REC - 1.8, 31);
    for (const s of [s0 + 0.5, s1 - 1.3]) {
      m.use(M.dark).box(f, s, y0, REC - 0.6, s + 0.8, y0 + 2, REC - 0.5, 31);
      m.use({ mat: 'emissive', tint: '#c9ced6', glow: 0.7, glowColor: '#e8eeff' }).rect(f, s + 0.06, y0 + 0.5, s + 0.74, y0 + 1.94, REC - 0.49);
    }
    return;
  }
  // Counter, back shelving and seating.
  m.use({ mat: 'timber' }).box(f, s0 + 1, y0, back + 1.4, s1 - 1.5, y0 + 1, back + 2.1, 31);
  m.use(M.marble).box(f, s0 + 0.95, y0 + 1, back + 1.35, s1 - 1.45, y0 + 1.06, back + 2.15, 31);
  m.use(M.steel).box(f, s0 + 1.6, y0 + 1.06, back + 1.5, s0 + 2.4, y0 + 1.5, back + 2, 31);
  for (let j = 0; j < 3; j++) {
    m.use(M.timber).box(f, s0 + 1, y0 + 1.4 + j * 0.45, back, s1 - 1.5, y0 + 1.45 + j * 0.45, back + 0.35, 49);
    for (let s = s0 + 1.2; s < s1 - 1.8; s += 0.5) m.use({ mat: 'paint', tint: ['#a33b2b', '#d8c9a8', '#3f6b4a'][Math.round(s * 2 + j) % 3] }).box(f, s, y0 + 1.45 + j * 0.45, back + 0.05, s + 0.25, y0 + 1.75 + j * 0.45, back + 0.3, 29);
  }
  for (let j = 0; j < 3; j++) m.use({ mat: 'emissive', tint: '#3a3a3a', glow: 0.6, glowColor: j % 2 ? '#ffe9c4' : '#ffd9a0' }).rect(f, s0 + 2 + j * 1.3, y0 + 2.9, s0 + 3.1 + j * 1.3, y0 + 3.4, back + 0.05);
  // Timber slat wall and a pastry case.
  m.use({ mat: 'timber', tint: '#7a5638' });
  for (let d = back + 0.3; d < REC - 0.5; d += 0.3) m.box(f, s0, y0 + 1, d, s0 + 0.06, y1, d + 0.15, 11);
  m.use(M.clear).box(f, s1 - 3.4, y0 + 1.06, back + 1.45, s1 - 1.8, y0 + 1.5, back + 2.05, 13);
  m.use({ mat: 'paint', tint: '#c08a4a' });
  for (let s = s1 - 3.3; s < s1 - 2; s += 0.3) m.box(f, s, y0 + 1.06, back + 1.6, s + 0.2, y0 + 1.16, back + 1.9, 29);
  const pc = xz(f, s1 - 0.6, REC - 0.6); m.use(M.dark).cyl(pc[0], pc[1], 0.25, y0, y0 + 0.5, 8); shrub(k, pc[0], y0 + 0.5, pc[1], 0.45);
  for (let d = REC - 1.6; d > back + 3.4; d -= 2.2) for (const s of [s0 + 1.5, s1 - 1.5]) { const c = xz(f, s, d); table(k, c[0], y0, c[1], 2); }
  m.use(M.lamp);
  for (let s = s0 + 2; s < s1 - 1.5; s += 1.5) { const c = xz(f, s, back + 1.8); m.use(M.lamp).cyl(c[0], c[1], 0.15, y0 + 2.5, y0 + 2.7, 8, 0.05); beam(m.use(M.dark), [c[0], y0 + 2.7, c[1]], [c[0], y1, c[1]], 0.02, 3); }
}

function west(k: K, f: HeroFrame) {
  const m = k.m, g = k.g, L = f.len, top = g + H.podium, gf = g + GF;
  const a = 2.8, b = L - 2.8, h0 = gf + 1.3, h1 = top - 1.5, d = k.lod === 2 ? 0.03 : k.lod ? -0.5 : -0.4;
  if (k.lod === 2) m.use(M.alu).rect(f, 0, gf, L, top);
  else {
    corrugated(k, f, 0, a, gf, top); corrugated(k, f, b, L, gf, top);
    corrugated(k, f, a, b, gf, h0); corrugated(k, f, a, b, h1, top);
    m.use(M.aluGrey).reveal(f, a, h0, b, h1, d, 0);
    if (!k.lod) {
      m.use(M.alu).box(f, a - 0.1, h0 - 0.1, d, b + 0.1, h0, 0.12, LEDGE);
      for (const y of [gf + 3.8, gf + 7.6]) for (const [p, q] of [[0, a], [b, L]]) m.use(M.aluGrey).rect(f, p, y, q, y + 0.05, 0.01);
    }
  }
  const n = 18, w = (b - a) / n, fh = (h1 - h0) / 3, ts = tenants(3, 91, 0.6), r = new Rng(8);
  for (let i = 0; i < 3; i++) {
    const y = h0 + i * fh, sp = 0.6;
    if (k.lod === 2) { m.pane(f, a, y, b, y + fh, d, { room: 'office', tint: GLASS, lit: 0.7, kelvin: 4000, reflect: 0.7, cell: [w * 3, fh], litShare: 0.4, seed: i, frame: [0.02, 0.06], frameColor: '#6c7686', bars: [3, 1] }); continue; }
    m.pane(f, a, y, b, y + sp, d, coated(90 + i, GLASS, 0.75));
    for (let j = 0; j < n; j += 3) m.pane(f, a + j * w, y + sp, a + (j + 3) * w, y + fh, d, { ...cell({ ...ts[i], on: Math.max(ts[i].on, 0.35), level: 0.5, blind: 0.1 }, r, GLASS, 0.9), bars: [3, 1], frameColor: '#9aa0a8' });
    if (!k.lod) { m.use(M.mullion); for (const yy of [y, y + sp]) m.box(f, a, yy - 0.03, d, b, yy + 0.03, d + 0.1, LEDGE); }
  }
  if (!k.lod) { m.use(M.mullion); for (let j = 0; j <= n; j++) m.box(f, a + j * w - 0.04, h0, d, a + j * w + 0.04, h1, d + 0.16, FIN); }

  // Recessed ground floor.
  const g0 = 7.4;
  corrugated(k, f, 0, g0, g + 0.6, gf);
  m.use(M.granite).box(f, 0, g - 0.3, -0.2, g0, g + 0.6, 0.04, 25);
  if (!k.lod) {
    // Service door and a lit directory on the blank bay.
    m.use(M.aluGrey).box(f, 1.2, g, -0.05, 3.2, g + 2.6, 0.06, 29);
    m.use(M.dark).rect(f, 2.19, g, 2.21, g + 2.6, 0.07);
    m.use(M.steel).box(f, 2.05, g + 1, 0.06, 2.09, g + 1.4, 0.12, 29);
    m.use(M.dark).box(f, 4.4, g + 0.9, -0.05, 6.4, g + 3.2, 0.12, 29);
    m.use({ mat: 'emissive', tint: '#d8dce2', glow: 0.6, glowColor: '#eef2ff', indoor: 0.2 }).rect(f, 4.5, g + 1, 6.3, g + 3.1, 0.13);
    m.sign(f, 4.6, g + 2.6, 6.2, g + 2.95, 0.15, { text: '50 Raffles Place', color: '#2f55b8', glow: 0.2, font: 'sans', weight: 600 });
    for (let j = 0; j < 6; j++) m.use(M.aluGrey).rect(f, 4.7, g + 1.2 + j * 0.22, 5.6 + (j % 3) * 0.2, g + 1.26 + j * 0.22, 0.14);
  }
  m.use(M.aluGrey).box(f, g0, gf, REC, L, gf + 0.1, 0, 32);
  m.box(f, g0 - 0.1, g - 0.3, REC, g0, gf, 0, 8); m.box(f, L, g - 0.3, REC, L + 0.1, gf, 0, 4);
  m.use(M.paving).box(f, g0, g - 0.3, REC, L, g + 0.15, 0.6, 29);
  m.use(M.dark);
  let prev = g0;
  for (const sh of SHOPS) { m.rect(f, prev, g, sh.s0, gf, REC); prev = sh.s1; }
  m.rect(f, prev, g, L, gf, REC);
  SHOPS.forEach((sh, i) => shop(k, f, sh, i));
  for (const s of [g0 + 0.3, 16.3, 24.7, L - 0.4]) { m.use(M.granite); if (k.lod) m.box(f, s - 0.35, g, -0.9, s + 0.35, gf, -0.2, FIN); else chamfer(m, f, s - 0.35, g, -0.9, s + 0.35, gf, -0.2, 0.06, false); }
  if (!k.lod) {
    m.use(M.lamp); for (let s = g0 + 1.5; s < L - 1; s += 2.5) m.box(f, s, gf - 0.02, -1.5, s + 0.8, gf, -1.35, 32);
    // Bench and planters under the overhang.
    for (const s of [10, 27]) { m.use(M.timber).box(f, s, g + 0.55, -0.9, s + 2, g + 0.62, -0.45, 63); m.use(M.dark); for (const o of [0.2, 1.7]) m.box(f, s + o, g + 0.15, -0.85, s + o + 0.08, g + 0.55, -0.5, 15); }
    for (const s of [15.2, 23.6]) { m.use(M.dark).box(f, s, g + 0.15, -1.1, s + 0.7, g + 0.8, -0.4, 29); const c = xz(f, s + 0.35, -0.75); shrub(k, c[0], g + 0.8, c[1], 0.5); }
  }
}

/** Curved restaurant pavilion bowing out from the tower's SW face. */
function pavilion(k: K, sw: HeroFrame) {
  const m = k.m, y0 = k.g + H.podium, y1 = k.g + H.shaft - 0.2, yf = y1 - 1.5;
  const n = k.lod === 2 ? 6 : k.lod ? 14 : 20, s0 = 2.4, s1 = 33;
  const curve = (extra: number): Vec2[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return xz(sw, s0 + (s1 - s0) * t, 0.2 + (7.5 + extra) * Math.pow(Math.sin(Math.PI * (0.1 + 0.9 * t)), 0.8)); });
  const c = curve(k.lod === 1 ? -0.2 : 0), o = curve(k.lod === 1 ? 0.2 : 0.4);
  const root0 = xz(sw, s0, 0), root1 = xz(sw, s1, 0), plan = orient([root0, ...c, root1]), lid = orient([root0, ...o, root1]);
  wall(m.use(FASCIA), [root0, o[0]], yf, y1);
  smoothWall(m, o, yf, y1);
  m.use(M.aluGrey).cap(lid, y1); m.use(M.soffit).cap(lid, yf, true);
  wall(m.use(M.aluGrey), [root0, c[0]], y0, yf, k.lod ? 1 : 0);
  // Reflective glazing; the middle bays open onto a modelled dining room.
  const open = (i: number) => !k.lod && i >= 7 && i < 13;
  for (let i = 0; i < n; i++) {
    const f = frameOn(c[i], c[i + 1]), e = frameOn(o[i], o[i + 1]);
    if (open(i)) m.use(M.clear).rect(f, 0, y0, f.len, yf);
    else m.pane(f, 0, y0, f.len, yf, 0, { room: 'office-open', tint: GLASS, lit: 0.8, kelvin: 2900, reflect: 0.9, seed: 70 + (i >> 1), bars: [1, 2], frameColor: '#a0a4a8' });
    if (k.lod === 2) continue;
    if (k.lod) continue;
    m.use(M.mullion).box(f, -0.05, y0, -0.1, 0.05, yf, 0.12, 15);
    m.box(f, 0, y0 + 2.6, -0.05, f.len, y0 + 2.67, 0.06, LEDGE);
    m.use(M.aluDark).rect(e, -0.03, yf, 0.03, y1, 0.02);
    m.use(M.alu).box(e, 0, y1, -0.2, e.len, y1 + 0.1, 0.04, 49);
  }
  if (k.lod) return;
  indoors(k, () => {
    m.use({ mat: 'timber', tint: '#8a6a4c' }).cap(plan, y0 + 0.03);
    m.use(M.soffit).cap(plan, yf - 0.03, true);
    m.use({ mat: 'plaster', tint: '#8f867a' }).rect(sw, s0, y0, s1, yf, 0.15);
    wall(m.use(WARM), c.slice(0, 8), y0, yf, -1); wall(m, c.slice(13), y0, yf, -1);
    for (let s = s0 + 10; s < s0 + 21; s += 3.2) {
      const p = xz(sw, s, 4); table(k, p[0], y0, p[1], 3);
      m.use(M.lamp).cyl(p[0], p[1], 0.25, yf - 1.1, yf - 0.9, 8, 0.08);
      beam(m.use(M.dark), [p[0], yf - 0.9, p[1]], [p[0], yf, p[1]], 0.03, 3);
    }
    m.use(M.marble).box(sw, s0 + 9, y0, 1.2, s0 + 19, y0 + 1.05, 1.9, 29);
    m.use(M.lamp).rect(sw, s0 + 9, y0 + 2.6, s0 + 19, y0 + 2.7, 0.2);
  });
  for (const s of [15, 20]) m.light({ pos: at(sw, s, yf - 0.6, 4), color: '#ffd09a', intensity: 1, range: 10 });
}

function planter(k: K, f: HeroFrame, s0: number, s1: number, d0: number, d1: number) {
  const m = k.m, y = k.g + H.podium;
  m.use(M.concrete).box(f, s0, y, d0, s1, y + 0.6, d1, 15);
  m.use(k.lod ? M.leaf : 'soil').box(f, s0, y, d0, s1, y + 0.55, d1, 16);
  if (k.lod === 0) for (let s = s0 + 0.7; s < s1 - 0.4; s += 1.3) { const c = xz(f, s, (d0 + d1) / 2); shrub(k, c[0], y + 0.5, c[1], Math.min(0.8, (d1 - d0) * 0.55)); }
}

function plant(k: K, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number) {
  const m = k.m, y = k.g + H.podium, r = rectRing(f, s0, d0, s1, d1);
  m.use(M.roof).cap(r, y + 0.1);
  for (const e of frames(r)) {
    louvres(k, e, 0, e.len, y + 0.3, y + h, 0, 0.4);
    if (!k.lod) { wall(m.use(M.shadow), [e.o, xz(e, e.len)], y + 0.3, y + h, -1); m.use(M.dark); for (let s = 0; s <= e.len; s += e.len / Math.ceil(e.len / 3)) m.box(e, s - 0.06, y, -0.25, s + 0.06, y + h, 0.03, 15); }
  }
  if (k.lod === 2) return;
  for (let s = s0 + 2; s < s1 - 1.5; s += 3.5) {
    const c = xz(f, s, (d0 + d1) / 2);
    m.use(M.aluGrey).box(f, s - 1.3, y, d0 + 1, s + 1.3, y + h - 0.6, d1 - 1, 31);
    m.use(M.dark).cyl(c[0], c[1], 1.1, y + h - 0.6, y + h - 0.1, k.lod ? 6 : 14);
    if (!k.lod) m.use(M.steel).box(f, s - 0.3, y + 0.4, d0 - 3, s + 0.3, y + 1, d0, 29);
  }
}

export function buildPodium(c: HeroCtx) {
  const k = kit(c, 9396), m = k.m, g = k.g, y = g + H.podium;
  const E = RING.map((a, i) => frameOn(a, RING[(i + 1) % RING.length]));
  const tf = frames(TOWER), sw = facing(tf, 232), se = facing(tf, 142), ne = facing(tf, 52);
  west(k, E[7]);
  corrugated(k, E[6], 0, E[6].len, g - 0.3, y);
  // Party walls against CIMB Plaza and MYP Centre.
  m.use(M.concrete);
  for (const i of [0, 1, 3, 4]) m.rect(E[i], 0, g - 0.3, E[i].len, y);
  // Short exposed return on the south-east lane.
  const e2 = E[2];
  corrugated(k, e2, 0, e2.len, g + 5, y);
  m.use(M.concrete).rect(e2, 0, g - 0.3, e2.len, g + 5, k.lod ? 0 : -0.3);
  if (!k.lod) {
    m.reveal(e2, 0, g, e2.len, g + 5, -0.3, 0);
    m.use(M.dark).box(e2, 2, g, -0.3, 4.4, g + 2.6, -0.24, 29);
    louvres(k, e2, 1, 6.3, g + 3.2, g + 4.6, -0.08);
  }

  // Roof deck around the tower, split so no hole touches the outline.
  const ring = orient(RING);
  const cut = (r: Vec2[], f: HeroFrame, sgn: number) => clipRing(r, f.o[0], f.o[1], f.n[0] * sgn, f.n[1] * sgn);
  m.use(M.paving).cap(cut(ring, sw, 1), y);
  const rest = cut(ring, sw, -1);
  m.use(M.roof).cap(cut(rest, se, 1), y);
  m.cap(cut(cut(rest, se, -1), ne, 1), y);

  // Parapet and coping.
  for (const i of [0, 1, 2, 6, 7]) {
    const e = E[i];
    m.use(M.alu).box(e, 0, y, -0.3, e.len, y + 0.5, 0.06, k.lod === 2 ? 1 : 19);
    if (i >= 6) railing(k, [xz(e, 0, -0.15), xz(e, e.len, -0.15)], y + 0.5, 0.7);
  }
  pavilion(k, sw);
  // Terrace planting.
  planter(k, E[7], 8, 20, -3.2, -1.4); planter(k, E[7], 23, 31, -3.2, -1.4);
  planter(k, sw, 33.5, 38.5, 1, 2.6);
  if (k.lod < 2) for (const [s, d, h] of [[14, -5.5, 5], [21.5, -5, 5.5], [29, -6.5, 5.5], [31, -20, 4.5]] as const) {
    const p = xz(E[7], s, d); m.use(M.concrete).cyl(p[0], p[1], 1, y, y + 0.5, k.lod ? 6 : 12); tree(k, p[0], y + 0.5, p[1], h);
  }
  if (!k.lod) {
    m.use(M.timber).cap(orient([xz(sw, 8, 9), xz(sw, 20, 9), xz(sw, 20, 14.5), xz(sw, 14, 14.5)]), y + 0.06);
    for (const [s, d] of [[15.5, 10.8], [18.3, 11.2], [17, 13.2]]) { const p = xz(sw, s, d); table(k, p[0], y + 0.06, p[1], 3); }
    for (const [s, d] of [[11, 9.5], [22, 8], [30, 5]]) { const p = xz(sw, s, d); m.use(M.dark).cyl(p[0], p[1], 0.1, y, y + 0.8, 6, 0.1, false); m.use(M.lamp).cyl(p[0], p[1], 0.1, y + 0.8, y + 1, 6); }
    m.light({ pos: at(sw, 17, y + 2, 11), color: '#ffd09a', intensity: 1, range: 12 });
  }
  plant(k, se, 8, 22, 4, 11, 3.2);
  plant(k, ne, 8, 18, 5, 12, 3.2);
  if (k.lod < 2) {
    m.use(M.concrete).box(se, 26, y, 3, 31, y + 3.4, 8, 31);
    m.use(M.alu).box(se, 25.9, y + 3.4, 2.9, 31.1, y + 3.6, 8.1, 31);
    m.use(M.dark).rect(se, 27.5, y, 29, y + 2.3, 8.02);
  }
}
