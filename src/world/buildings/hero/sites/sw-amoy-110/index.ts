// 110-116 Amoy Street, white three-storey shophouses with black joinery over a raised five-foot way, and the plain
// white block at 5 Gemmill Lane.
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { defineHero, frameOn } from '../../api';
import type { HeroBuilding, HeroFrame, HeroSurface } from '../../api';
import { across, blade, edges, fr, hash, Kit, lamp, paint, photo, S, shop, washed, xz } from '../sw-mercure-icon/street';
import type { R4 } from '../sw-mercure-icon/street';

const WHITE: Hex = '#e8e8e4', GLOW: Hex = '#eef0f4', WARM: Hex = '#ffdcb8';
const AMB = 0.045, SHOP = 1;
const FL = 0.45, WAY = 2.4, G0 = 4.4, ST = 3.5, EAVE = G0 + ST * 2;

const M = {
  wall: washed('wall', WHITE, AMB, GLOW, { mat: 'plaster', age: 0.2, weather: 0.3 }),
  mural: washed('mural', '#e4e4e0', AMB * 1.6, GLOW, { mat: 'paint', age: 0, weather: 0, wear: 0, detail: 0 }),
  lit: washed('wall', WHITE, AMB * 1.5, WARM, { mat: 'plaster', age: 0.2, weather: 0.3 }),
  trim: S('plaster', '#dcdad4', { bounce: 0.25, wear: 0.1, glow: AMB * 0.4, glowColor: GLOW }),
  trimL: S('plaster', '#dcdad4', { bounce: 0.25, wear: 0.1, glow: AMB * 0.75, glowColor: WARM }),
  black: paint('#1c1c1e', { rough: 0.5, glow: 0.01, glowColor: WARM }),
  shut: washed('shut', '#26282a', 0.05, GLOW, { mat: 'paint' }),
  step: S('granite', '#6a6a6a', { rough: 0.6, glow: 0.04, glowColor: WARM }),
  roof: S('clay-roof', '#8a4a36', { wear: 0.4, age: 0.4, glow: 0.01, glowColor: '#c8d0e8' }),
  louv: S('paint', '#4a4e54', { sculpt: 'louv', wear: 0, bounce: 0.4, glow: 0.03, glowColor: '#e4e8f4' }),
  door: S('paint', '#cfc2a8', { sculpt: 'door', wear: 0, glow: AMB, glowColor: '#ffffff' }),
};

const wall = (k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, holes: R4[] = [], m: HeroSurface = M.wall, d = 0) =>
  k.use(m).wall(f, s0, h0, s1, h1, holes, d, (a, b, c, e) => k.run(f, a, b, c, e, d, 0, 14));

function win(k: Kit, f: HeroFrame, o: R4, seed: number, share = 0.3, shutters = true) {
  const [a, b, c, e] = o, q = hash(seed, 7), on = q < share, tile = on ? `win${1 + Math.floor(hash(seed, 9) * 3)}` : 'win0';
  if (k.far) { k.pane(f, a, b, c, e, 0.03, { room: 'home', tint: '#2a2c30', lit: on ? 0.25 : 0, kelvin: 3200, seed }); return; }
  const r = k.near ? 0.2 : -0.03;
  k.use(photo(tile, 1, '#2a2c30')).pic(f, a, b, c, e, -r);
  if (!k.near) return;
  k.use(M.trim).reveal(f, a, b, c, e, -r, 0).box(f, a - 0.12, b - 0.12, 0, c + 0.12, b, 0.12, 61).box(f, a - 0.12, e, 0, c + 0.12, e + 0.18, 0.1, 61);
  if (shutters) for (const x of [a - 0.55, c + 0.05]) { k.use(M.shut).pic(f, x, b, x + 0.5, e, 0.06); k.use(M.black).box(f, x, b, 0, x + 0.5, e, 0.06, 28); }
}

interface House { a: Vec2; b: Vec2; len: number; tile: string; name?: string; blade?: string; gain: number }

function house(k: Kit, h: House, i: number) {
  const f = frameOn(h.a, h.b), W = f.len, c = W / 2;
  // Upper storeys.
  const holes: R4[] = [];
  for (let j = 0; j < 2; j++) for (const o of [-1.15, 1.15]) holes.push([c + o - 0.6, G0 + j * ST + 0.7, c + o + 0.6, G0 + j * ST + 3.0]);
  wall(k, f, 0, G0, W, EAVE, k.near ? holes : [], M.lit);
  holes.forEach((o, n) => win(k, f, o, i * 10 + n, 0.35));
  if (!k.far) {
    k.use(M.trimL).box(f, 0, G0 - 0.1, 0, W, G0 + 0.3, 0.2, 49);
    k.use(M.trim).box(f, 0, G0 + ST - 0.1, 0, W, G0 + ST + 0.15, 0.15, 49).box(f, 0, EAVE - 0.35, 0, W, EAVE, 0.35, 49);
    for (const x of [0, W - 0.4]) k.use(M.trim).box(f, x, G0, 0, x + 0.4, EAVE, 0.12, 13);
  }
  // Five-foot way.
  const way = k.far ? 0 : WAY;
  shop(k, f, 0.45, W - 0.45, FL, G0 - 0.3, -way, { tile: h.tile, name: h.name, gain: h.gain * SHOP, recess: 0.15, depth: 1.6, frame: M.black, board: '#1c1c1e', font: 'serif', door: 0.5, bay: 1.3, seed: i + 1, approach: 1, furnish: true });
  if (!k.far) {
    wall(k, f, 0, FL, 0.45, G0, [], M.lit, -way); wall(k, f, W - 0.45, FL, W, G0, [], M.lit, -way); wall(k, f, 0.45, G0 - 0.3, W - 0.45, G0, [], M.lit, -way);
    k.use(M.trimL).floor(f, 0, -way, W, 0, G0, true).rect(f, 0, G0 - 0.5, W, G0, 0);
    k.use(photo('spill', h.gain * SHOP, '#6a5a50')).strip(f, 0, W, -way, 0, FL);
    k.use(M.step).box(f, 0, -0.4, 0, W, FL, 0.01, 13).box(f, 0.5, -0.4, 0, W - 0.5, FL * 0.5, 0.4, 29);
    for (const x of [0, W - 0.5]) { wall(k, f, x, 0, x + 0.5, G0, [], M.lit); k.use(M.trimL).box(f, x, 0, -0.5, x + 0.5, G0, 0, 14); }
    if (k.near) {
      k.use(M.black);
      for (let x = 0.9; x < W - 0.6; x += 0.9) k.box(f, x - 0.08, G0 - 0.25, -way, x + 0.08, G0, -0.3, 44);
      k.use(lamp(WARM, 1)).floor(f, c - 0.15, -1.4, c + 0.15, -1.1, G0 - 0.27, true);
      // Balustrade along the raised walkway.
      k.use(M.black).box(f, 0.5, FL + 0.95, -0.25, c - 0.8, FL + 1.02, -0.15, 49).box(f, c + 0.8, FL + 0.95, -0.25, W - 0.5, FL + 1.02, -0.15, 49);
      for (let x = 0.6; x < W - 0.5; x += 0.25) if (Math.abs(x - c) > 0.8) k.rect(f, x - 0.02, FL, x + 0.02, FL + 0.95, -0.2);
    }
    if (h.blade) blade(k, f, W - 0.25, G0 + 0.5, G0 + 3.1, 0.1, 0.6, h.blade);
  }
  // Party walls and pitched roofs over an air well.
  const len = h.len;
  for (const [s, dir] of [[0, -1], [W, 1]] as [number, 1 | -1][]) {
    if (i === 0 && s === W) continue;
    const g = across(f, s, dir > 0 ? 0 : -len, len, dir);
    wall(k, g, 0, -0.4, len, EAVE);
  }
  const segs: [number, number][] = i === 0 ? [[0, 15]] : [[0, 14], [20, len]];
  if (i === 0) k.use(S('roof', '#7e7e7c', { wear: 0.4 })).floor(f, 0, -len, W, -15, EAVE);
  for (const [p, q] of segs) {
    const m = (p + q) / 2, R = EAVE + 2.4;
    k.use(M.roof).q(f, [[0, EAVE, -p + 0.5], [W, EAVE, -p + 0.5], [W, R, -m], [0, R, -m]], [0, 1, 1]).q(f, [[0, EAVE, -q], [W, EAVE, -q], [W, R, -m], [0, R, -m]], [0, 1, -1]);
    k.use(M.trim);
    for (const [s, dir] of [[0, -1], [W, 1]]) if (i > 0 || s === 0 || k.far) k.q(f, [[s, EAVE, -p], [s, EAVE, -q], [s, R, -m]], [dir, 0, 0]);
  }
  if (i > 0) k.use(M.trim).floor(f, 0, -20, W, -14, G0 + ST);
  if (i > 0 && !k.far) { k.rect(f, 0, G0 + ST, W, EAVE, -20); k.back(f, 0, G0 + ST, W, EAVE, -14); }
  // Rear on Gemmill Lane.
  const B = fr(f, W, -len, 0, -len);
  const rh: R4[] = [[c - 1.7, G0 + 0.8, c - 0.5, G0 + 3.0], [c + 0.5, G0 + ST + 0.8, c + 1.7, G0 + ST + 3.0]];
  wall(k, B, 0, -0.4, W, EAVE, k.near ? rh : []);
  rh.forEach((o, n) => win(k, B, o, i * 10 + n + 5, 0.3, false));
  if (!k.far) k.use(M.door).pic(B, c - 0.9, 0, c + 0.9, 2.4, 0.03);
}

/** Long white gabled flank of 116 Amoy Street, painted with a black-and-white mural. */
function flank(k: Kit, h: House) {
  const f = frameOn(h.a, h.b), len = h.len, g = across(f, f.len, 0, len, 1);
  const uv = (s: number, y: number): Vec2 => [s / 35.1, Math.min(1, Math.max(0, y / 14))];
  const wins: R4[] = [[8.0, 6.6, 9.2, 8.6], [16.0, 6.8, 17.2, 8.8], [25.0, 6.8, 26.2, 8.8], [29.5, 6.8, 30.7, 8.8]];
  const doors: R4[] = [[11.2, 0.3, 12.8, 2.9], [20.4, 0.3, 22.0, 2.9]];
  k.use(M.mural).wall(g, 0, -0.4, len, EAVE, k.near ? [...wins, ...doors] : [], 0, (a, b, c, e) => k.pic(g, a, b, c, e, 0, [...uv(a, b), ...uv(c, e)]));
  if (!k.far) {
    const n: Vec3 = [g.n[0], 0, g.n[1]], q: Vec2[] = [[0, EAVE], [15, EAVE], [7.5, EAVE + 2.4]];
    k.m.raw(q.map(([s, y]) => k.p(g, s, y)), [n, n, n], q.map(([s, y]) => uv(s, y)), [0, 1, 2]);
  }
  wins.forEach((o, i) => win(k, g, o, i === 1 || i === 3 ? 7 : 100 + i * 3, i === 1 || i === 3 ? 1 : 0, false));
  if (k.far) return;
  for (const [a, b, c, e] of doors) {
    const r = k.near ? 0.25 : -0.03, m = (a + c) / 2;
    k.use(M.black).rect(g, a, b, c, e, -r);
    k.use(M.step).box(g, a - 0.2, -0.3, 0, c + 0.2, b, 0.6, 29);
    if (k.near) { k.use(M.trimL).reveal(g, a, b, c, e, -r, 0); k.use(lamp(WARM, 1.2)).box(g, m - 0.12, 3.3, 0, m + 0.12, 3.45, 0.15, 61); }
  }
  k.use(M.trim).box(g, 0.5, -0.3, 0, 10.8, 0.6, 0.35, 29).box(g, 22.4, -0.3, 0, 31, 0.6, 0.35, 29).box(g, 15, EAVE - 0.2, 0, len, EAVE + 0.1, 0.15, 61);
  k.light(g, 16, 4, 3, WARM, 0.5, 14, true);
}

const GEM: Vec2[] = [[-649.4, 58.1], [-635.2, 77.1], [-626.8, 76.7], [-617.7, 61.8], [-636.5, 50.4], [-641.9, 50.9]];

function gemmill(k: Kit) {
  const H = 15.5, G = 4.2, S3 = 3.6;
  edges(GEM).forEach((f, e) => {
    const L = f.len, north = f.n[1] < -0.3 || f.n[0] > 0.5, holes: R4[] = [];
    const n = Math.max(1, Math.floor(L / 6)), bw = L / n;
    const rows: R4[] = [];
    for (let j = 0; j < 3; j++) if (L > 8) rows.push([1.5, G + j * S3 + 1.0, L - 1.5, G + j * S3 + 2.8]);
    const ground: R4[] = [];
    for (let i = 0; i < n; i++) ground.push([i * bw + 1.2, 0.1, (i + 1) * bw - 1.2, 3.6]);
    if (k.near) holes.push(...rows, ...ground);
    wall(k, f, 0, -0.4, L, H, holes);
    rows.forEach(([a, b, c, d], j) => {
      if (k.far) { k.pane(f, a, b, c, d, 0.03, { room: 'office', tint: '#2e343c', lit: 0.25, litShare: 0.25, cell: [1.6, 1.8], seed: e * 3 + j }); return; }
      const r = k.near ? 0.3 : -0.03;
      k.use(photo('office', 1, '#2e343c')).run(f, a, b, c, d, -r, b, d, e * 5.3 + j * 6.1);
      if (k.near) k.use(M.trim).reveal(f, a, b, c, d, -r, 0).box(f, a - 0.2, d, 0, c + 0.2, d + 0.2, 0.6, 61);
    });
    ground.forEach(([a, b, c, d], i) => {
      const kind = (i + e) % 3;
      if (kind === 0 && L > 8) shop(k, f, a, c, b, d, k.near ? 0 : 0.03, { tile: north ? 'iBar' : 'iCafe', name: north ? 'CLUB STREET SOCIAL' : 'CENDRA', gain: SHOP, recess: 0.8, depth: 1.2, frame: M.black, board: '#1c1c1e', jamb: M.trimL, door: 0.5, seed: e * 7 + i });
      else if (!k.far) {
        const r = k.near ? 0.6 : -0.03;
        if (kind === 1) k.use(M.louv).pic(f, a, b, c, d, -r);
        else { wall(k, f, a, b, c, d, [], M.lit, -r); k.use(M.door).pic(f, (a + c) / 2 - 0.9, b, (a + c) / 2 + 0.9, b + 2.4, -r + 0.03); }
        if (k.near) k.use(M.trimL).reveal(f, a, b, c, d, -r, 0);
      }
    });
    if (!k.far) {
      k.use(M.trim).box(f, 0, G - 0.1, 0, L, G + 0.3, 0.3, 49).box(f, 0, H - 0.3, 0, L, H, 0.15, 49);
      k.use(M.step).rect(f, 0, -0.4, L, 0.1, 0.04);
      for (let i = 1; i < n; i++) k.use(M.trimL).box(f, i * bw - 0.4, 0, 0, i * bw + 0.4, G, 0.25, 13);
    }
  });
  k.use(S('roof', '#8a8882', { wear: 0.3 })).cap(GEM, H);
}

const HOUSES: House[] = [
  { a: [-578.1, 90.6], b: [-575.2, 85.9], len: 36.5, tile: 'iIza', name: 'LE BINCHOTAN', blade: 'BINCHOTAN', gain: 1 },
  { a: [-584.1, 100.2], b: [-580.9, 95.2], len: 37.5, tile: 'iBistro', gain: 0.8 },
  { a: [-589.6, 109.3], b: [-587, 105], len: 37, tile: 'iBar', name: 'EMPLOYEES ONLY', blade: 'BAR', gain: 1 },
  { a: [-595.4, 118.7], b: [-592.5, 114], len: 36.3, tile: 'iCafe', gain: 0.85 },
];

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-amoy-110',
  replaces: ['w172904350', 'w172904341', 'w172904335', 'w172904327', 'w172270419'],
  sculpt: 'st-cross-b-r2/sculpt.json',
  atlas: { fallback: '#d8d6d0' },
  finish: { preset: 'kept', combine: true, weather: 0.5 },
  shadowInset: 0.3,
  collision: (b) => {
    const y = b[0]?.groundY ?? 4;
    return [...HOUSES.map((h) => { const f = frameOn(h.a, h.b); return { ring: [xz(f, 0, 0), xz(f, f.len, 0), xz(f, f.len, -h.len), xz(f, 0, -h.len)], y0: y - 3, y1: y + EAVE }; }), { ring: GEM, y0: y - 3, y1: y + 15.5 }];
  },
  build(c) { const k = new Kit(c); HOUSES.forEach((h, i) => house(k, h, i)); flank(k, HOUSES[0]); gemmill(k); },
})];
