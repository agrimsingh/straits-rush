// Ground floor: five-foot way, glazed tile canopy and furnished shop interiors.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { ALL, dir, turn, type Kit } from './kit';
import { board, BRASS, BRICK, CEIL, CLEAR, DARK, GLAZED_PAN, GLAZED_TILE, GRANITE, L2, LACQUER, lamp, paint, STEEL, STEP, surf, TEAK, TERRACOTTA_FLOOR, TIMBER_PAINTED, TRIM, WALL, WALL_HEX, WAY, worn } from './look';

export type Kind = 'fruit' | 'souvenir' | 'lobby' | 'snacks' | 'tailor' | 'lamps' | 'cafe' | 'mart' | 'tea' | 'tcm' | 'spa' | 'gifts' | 'entry';
export interface Shop { kind: Kind; name: string; sub?: string; board: Hex; ink: Hex; seed: number; depth?: number; awning?: Hex; serif?: boolean }

const ROOM: Record<Kind, HeroRoom> = { fruit: 'shop', souvenir: 'shop', lobby: 'lobby', snacks: 'kopitiam', tailor: 'shop', lamps: 'shop', cafe: 'cafe', mart: 'shop', tea: 'shop', tcm: 'shop', spa: 'lobby', gifts: 'shop', entry: 'lobby' };
const LIGHT: Record<Kind, Hex> = { fruit: '#fff0d8', souvenir: '#ffe2b8', lobby: '#ffb870', snacks: '#ffd6a0', tailor: '#ffe8cc', lamps: '#ffc890', cafe: '#fff1e0', mart: '#eef4ff', tea: '#ffc98a', tcm: '#ffe6c4', spa: '#ffae70', gifts: '#ffd9a8', entry: '#ffc080' };
const KELVIN: Record<Kind, number> = { fruit: 4500, souvenir: 3800, lobby: 2800, snacks: 3400, tailor: 4000, lamps: 3000, cafe: 4200, mart: 5500, tea: 3000, tcm: 3800, spa: 2600, gifts: 3400, entry: 2900 };
const GOODS: Hex[] = ['#9a443c', '#c09a52', '#46627c', '#d8d2c4', '#52745c', '#b06e48', '#73566c', '#2a2a2c', '#b9848a', '#c8b46a'];

const OPEN = 3.0, BEAM = CEIL - 0.25, IN = 0.6;
const FRUITS: Hex[] = ['#c4843a', '#b89a48', '#7c8444', '#96403a', '#c0ac58'];

/** Green glazed barrel-tile canopy over the five-foot way. */
export function canopy(k: Kit, f: HeroFrame, s0: number, s1: number, wrap0 = false, wrap1 = false) {
  const D = 0.9, hi = 4.3, lo = 3.88;
  const a = wrap0 ? s0 - D : s0, b = wrap1 ? s1 + D : s1;
  k.use(GLAZED_PAN);
  k.slope(k.p(f, a, lo, D), k.p(f, b, lo, D), k.p(f, s1, hi, 0), k.p(f, s0, hi, 0));
  k.use(TIMBER_PAINTED);
  k.quadT(k.p(f, a, lo - 0.08, D), k.p(f, b, lo - 0.08, D), k.p(f, s1, hi - 0.12, 0), k.p(f, s0, hi - 0.12, 0), [0, -1, 0]);
  k.use(GLAZED_PAN); k.rect(f, a, lo - 0.1, b, lo, D);
  if (k.far) return;
  k.use(GLAZED_TILE); k.box(f, s0, hi - 0.05, 0, s1, hi + 0.12, 0.16, 17);
  for (const [on, s, sg] of [[wrap0, s0, -1], [wrap1, s1, 1]] as const) if (!on) k.polyT([k.p(f, s, lo - 0.08, D), k.p(f, s, hi, 0), k.p(f, s, hi - 0.14, 0)], dir(f, sg, 0, 0));
  if (!k.near) return;
  // One roll of barrel tiles with a round end cap and a scalloped drip tile.
  const roll = k.mod('roll', (q, g) => {
    q.use(GLAZED_TILE);
    const r = 0.075, sec: [number, number][] = [[-r, 0], [-r * 0.6, r * 0.8], [r * 0.6, r * 0.8], [r, 0]];
    for (let i = 0; i < 3; i++) {
      const [x0, y0] = sec[i], [x1, y1] = sec[i + 1];
      q.quad(q.p(g, x0, lo + y0, D + 0.04), q.p(g, x1, lo + y1, D + 0.04), q.p(g, x1, hi + y1, 0.1), q.p(g, x0, hi + y0, 0.1));
    }
    q.shape(g, [[-r, lo - 0.02], [0, lo - 0.08], [r, lo - 0.02], [0, lo + r * 0.8]], D + 0.04);
    q.use(GLAZED_PAN); q.shape(g, [[r, lo], [0.26 - r, lo], [0.13, lo - 0.16]], D + 0.01);
  });
  for (let s = s0 + 0.13; s < s1 - 0.05; s += 0.26) k.put(roll, f, s, 0, 0);
  for (const [on, s, sg] of [[wrap0, s0, -1], [wrap1, s1, 1]] as const) if (on) { k.use(GLAZED_TILE); k.beam(k.p(f, s, hi + 0.06, 0), k.p(f, s + sg * D, lo + 0.06, D), 0.16, 0.14); }
}

/** Piers, floor and ceiling of the five-foot way. `through0/1` leave that end open into the next frontage. */
export function arcade(k: Kit, f: HeroFrame, n: number, o: { corner0?: boolean; corner1?: boolean; through0?: boolean; through1?: boolean; wall?: HeroSurface } = {}) {
  const len = f.len, gw = len / n, wall = o.wall ?? WALL;
  if (k.far) { k.use(wall); k.rect(f, 0, OPEN, len, L2); return; }
  k.use(TERRACOTTA_FLOOR); k.flat(f, o.corner0 ? WAY : 0, -WAY, len, 0, STEP);
  k.use(GRANITE); k.rect(f, 0, -0.6, len, STEP, 0);
  k.use(surf('plaster', '#d2cdc2', { wear: 0.3 })); k.flat(f, o.corner0 ? WAY : 0, -WAY, len, 0, CEIL, true);
  k.use(worn(wall, 0.4)); k.rect(f, 0, BEAM, len, L2, 0);
  k.box(f, 0, BEAM, -0.35, len, CEIL, 0, 34);
  if (!k.near) return;
  k.use(TRIM); k.mould(f, 0, len, [[0, BEAM], [0.04, BEAM + 0.03], [0.04, BEAM + 0.1], [0, BEAM + 0.12]], o.corner0 ? 1 : 0, o.corner1 ? 1 : 0);
  for (let i = 0; i <= n; i++) {
    if ((i === 0 && (o.corner0 || o.through0))) continue;
    const edge = i === 0 || (i === n && !o.through1), c = i === 0 ? 0.26 : edge ? len - 0.26 : i * gw, w = 0.26;
    k.use(worn(wall, 0.75)); k.bevel(f, c - w, STEP, -0.48, c + w, STEP + 1.2, 0, 0.04, 13); k.box(f, c - w, STEP, -0.48, c + w, STEP + 1.2, 0, 2);
    k.use(wall); k.bevel(f, c - w, STEP + 1.2, -0.48, c + w, CEIL, 0, 0.04, 13); k.box(f, c - w, STEP + 1.2, -0.48, c + w, CEIL, 0, 2);
    k.use(GRANITE); k.box(f, c - w - 0.03, STEP, -0.51, c + w + 0.03, STEP + 0.35, 0.02, 31);
    k.use(TRIM); k.box(f, c - w - 0.05, BEAM - 0.18, -0.53, c + w + 0.05, BEAM, 0.03, 47);
    k.box(f, c - w - 0.02, BEAM - 0.4, -0.5, c + w + 0.02, BEAM - 0.34, 0.02, 63);
    // Cross beam.
    if (!edge) { k.use(wall); k.box(f, c - 0.15, CEIL - 0.25, -WAY, c + 0.15, CEIL, -0.48, 44); }
  }
  // Close the ends of the way.
  k.use(worn(wall, 0.5));
  if (!o.corner0 && !o.through0) k.side(f, 0.02, STEP, CEIL, -WAY, -0.48, 1);
  if (!o.corner1 && !o.through1) k.side(f, len - 0.02, STEP, CEIL, -WAY, -0.48, -1);
}

// ---------- furniture ----------
function shelves(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, rows: number, r: Rng, pal: Hex[] = GOODS, frame: HeroSurface = TEAK, gap = 0.45) {
  k.use(frame); k.rect(f, s0, h, s1, h + rows * gap + 0.1, d + 0.02);
  for (let i = 0; i < rows; i++) {
    const y = h + 0.1 + i * gap;
    k.use(frame); k.box(f, s0, y - 0.04, d, s1, y, d + 0.4, 17);
    let s = s0 + 0.05;
    while (s < s1 - 0.2) {
      const w = Math.min(r.range(0.16, 0.55), s1 - s - 0.03), hh = r.range(0.14, gap - 0.1), q = d + r.range(0.28, 0.38);
      k.use(paint(r.pick(pal))); k.box(f, s, y, d + 0.1, s + w, y + hh, q, 25); s += w + r.range(0.01, 0.08);
    }
  }
  k.use(frame); for (const s of [s0, s1 - 0.05]) k.box(f, s, h, d, s + 0.05, h + rows * gap + 0.1, d + 0.42, 13);
}
function counter(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, body: HeroSurface, top: HeroSurface, h = 1.0) {
  k.use(body); k.box(f, s0, STEP, d - 0.6, s1, STEP + h, d, 15);
  k.use(top); k.box(f, s0 - 0.04, STEP + h, d - 0.64, s1 + 0.04, STEP + h + 0.05, d + 0.05, 31);
}
function table(k: Kit, f: HeroFrame, s: number, d: number, top: HeroSurface, seat: HeroSurface, leg: HeroSurface = DARK) {
  k.use(top); k.box(f, s - 0.4, STEP + 0.72, d - 0.4, s + 0.4, STEP + 0.77, d + 0.4, 61);
  k.use(leg); k.box(f, s - 0.04, STEP, d - 0.04, s + 0.04, STEP + 0.72, d + 0.04, 13);
  k.use(seat);
  for (const o of [-0.68, 0.68]) {
    k.box(f, s + o - 0.2, STEP + 0.42, d - 0.2, s + o + 0.2, STEP + 0.47, d + 0.2, 29);
    const b = s + o + Math.sign(o) * 0.18; k.box(f, b - 0.03, STEP + 0.47, d - 0.2, b + 0.03, STEP + 0.88, d + 0.2, 31);
    k.box(f, s + o - 0.17, STEP, d - 0.17, s + o - 0.13, STEP + 0.42, d + 0.17, 13); k.box(f, s + o + 0.13, STEP, d - 0.17, s + o + 0.17, STEP + 0.42, d + 0.17, 13);
  }
}
function pendant(k: Kit, f: HeroFrame, s: number, d: number, top: number, drop: number, col: Hex, shade: HeroSurface = DARK) {
  k.use(DARK); k.box(f, s - 0.01, top - drop, d - 0.01, s + 0.01, top, d + 0.01, 5);
  k.use(shade); k.post(f, s, d, 0.2, top - drop - 0.15, top - drop, 8, 0.06, false);
  k.use(lamp(col, 1.1)); k.post(f, s, d, 0.08, top - drop - 0.22, top - drop - 0.1, 6, 0.08, false);
}
export function lantern(k: Kit, f: HeroFrame, s: number, h: number, d: number, r = 0.24) {
  const m = k.mod(`lantern${k.indoor}`, (q, g) => {
    q.use(DARK); q.box(g, -0.01, 1, -0.01, 0.01, 2.2, 0.01, 5);
    q.use({ mat: 'fabric', tint: '#a83a2c', glow: 0.8, glowColor: '#ff5a34', detail: 0.4 });
    q.turnery(g, 0, 0, [[0.45, -0.95], [0.9, -0.5], [1, 0], [0.9, 0.5], [0.45, 0.95]], 8);
    q.use(BRASS); q.post(g, 0, 0, 0.48, 0.9, 1.1, 8); q.post(g, 0, 0, 0.48, -1.1, -0.9, 8, 0.48, false);
    q.use(paint('#b8924a')); q.post(g, 0, 0, 0.08, -2.2, -1.1, 4, 0.05, false);
  });
  k.put(m, f, s, h, d, { scale: [r, r, r] });
}
export function plant(k: Kit, f: HeroFrame, s: number, d: number, size = 1, pot: HeroSurface = paint('#3a3a3a')) {
  k.use(pot); k.post(f, s, d, 0.22 * size, STEP, STEP + 0.5 * size, 8, 0.28 * size);
  k.use(TEAK); k.post(f, s, d, 0.03, STEP + 0.5 * size, STEP + 1.2 * size, 4, 0.03, false);
  k.use({ mat: 'foliage', tint: '#46633a' }); k.leaves(k.p(f, s, STEP + 1.35 * size, d), 0.42 * size, 0.55 * size, 0.42 * size, 46, 0.16 * size);
  k.use({ mat: 'foliage', tint: '#5a7444' }); k.leaves(k.p(f, s, STEP + 1.5 * size, d), 0.36 * size, 0.4 * size, 0.36 * size, 20, 0.14 * size);
}
function glazing(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, frame: HeroSurface, door: number, w = 0.06, kick = 0.12) {
  k.use(CLEAR); k.rect(f, s0, STEP, s1, OPEN, d);
  k.use(frame);
  const xs = [s0 + w, door - 0.95, door, door + 0.95, s1 - w];
  if (door - 0.95 - s0 > 2) xs.push((s0 + door - 0.95) / 2);
  if (s1 - door - 0.95 > 2) xs.push((s1 + door + 0.95) / 2);
  for (const x of xs) k.box(f, x - w, STEP, d - 0.05, x + w, OPEN, d + 0.05, 13);
  k.box(f, s0, STEP + 2.4, d - 0.05, s1, STEP + 2.5, d + 0.05, 49);
  k.box(f, s0, STEP, d - 0.05, door - 0.95, STEP + kick, d + 0.05, 17); k.box(f, door + 0.95, STEP, d - 0.05, s1, STEP + kick, d + 0.05, 17);
  k.use(STEEL); for (const o of [-0.15, 0.15]) k.box(f, door + o - 0.02, STEP + 0.8, d + 0.08, door + o + 0.02, STEP + 1.6, d + 0.12, 13);
}
function awning(k: Kit, f: HeroFrame, s0: number, s1: number, col: Hex, text?: string) {
  const D = 0.45, y0 = BEAM, y1 = 3.15, ink: Hex = '#e8e4da';
  k.use(surf('fabric', col, { scale: 2, wear: 0.35 }));
  for (const sg of [1, -1]) {
    k.quadT(k.p(f, s0, y1, D), k.p(f, s1, y1, D), k.p(f, s1, y0, -0.3), k.p(f, s0, y0, -0.3), dir(f, 0, sg, sg));
    k.box(f, s0, y1 - 0.32, D - 0.02, s1, y1, D, sg > 0 ? 1 : 2);
  }
  k.use(STEEL); for (const s of [s0 + 0.05, s1 - 0.05]) k.beam(k.p(f, s, y1 - 0.5, -0.3), k.p(f, s, y1, D), 0.03);
  if (text) k.sign(f, s0 + 0.3, y1 - 0.29, s1 - 0.3, y1 - 0.03, D + 0.01, text, ink, 0.25, 'condensed');
}
/** Projecting sign perpendicular to the facade, lettered on both faces. */
export function blade(k: Kit, f: HeroFrame, s: number, h0: number, h1: number, w: number, bg: Hex, ink: Hex, text: string, d0 = 0.3, hang = false) {
  k.use(board(bg)); k.box(f, s - 0.06, h0, d0, s + 0.06, h1, d0 + w, ALL);
  k.use(DARK);
  if (hang) for (const q of [d0 + 0.15, d0 + w - 0.15]) k.box(f, s - 0.015, h1, q - 0.015, s + 0.015, CEIL, q + 0.015, 13);
  else for (const h of [h0 + 0.2, h1 - 0.2]) k.box(f, s - 0.02, h - 0.02, 0, s + 0.02, h + 0.02, d0, 60);
  const vertical = h1 - h0 > w * 1.6, cjk = /[\u3400-\u9fff]/.test(text);
  for (const sg of [1, -1]) {
    const g = turn(f, s + sg * 0.07, sg > 0 ? d0 + w : d0, sg * 90, w);
    k.sign(g, 0.07, h0 + 0.08, w - 0.07, h1 - 0.08, 0, text, ink, 0.5, cjk ? 'serif' : 'sans', 700, vertical);
  }
}

function rack(k: Kit, f: HeroFrame, s: number, r: Rng) {
  k.use(STEEL); k.box(f, s, STEP + 1.6, -1.62, s + 1.6, STEP + 1.63, -1.58, 49); for (const x of [s, s + 1.57]) k.box(f, x, STEP, -1.62, x + 0.03, STEP + 1.6, -1.58, 13);
  for (let i = 0; i < 9; i++) { k.use(surf('fabric', r.pick(GOODS))); k.box(f, s + 0.1 + i * 0.16, STEP + r.range(0.6, 0.95), -1.85, s + 0.17 + i * 0.16, STEP + 1.55, -1.35, 29); }
}
/** Stepped fruit stall: crates of produce rising toward the back. */
function stall(k: Kit, f: HeroFrame, s: number, q: number, w: number, r: Rng) {
  k.use(paint('#2c2c2c')); k.box(f, s - w / 2, STEP + 0.25, q - 0.45, s + w / 2, STEP + 0.65, q + 0.45, 47);
  for (const x of [s - w / 2 + 0.05, s + w / 2 - 0.1]) k.box(f, x, STEP, q - 0.4, x + 0.05, STEP + 0.25, q + 0.4, 13);
  const n = Math.max(2, Math.round(w / 0.55)), cw = w / n;
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) {
    const x = s - w / 2 + i * cw, y = STEP + 0.65 + j * 0.2, z = q + 0.43 - j * 0.45, c = r.pick(FRUITS);
    k.use(paint(j ? '#5a5046' : '#3a3a3a')); k.box(f, x + 0.02, STEP + 0.65, z - 0.42, x + cw - 0.02, y + 0.12, z, 13);
    k.use(paint(c, 0.45)); k.flat(f, x + 0.02, z - 0.42, x + cw - 0.02, z, y + 0.08);
    const pts = [];
    for (let u = 0; u < 3; u++) for (let v = 0; v < 2; v++) pts.push(k.p(f, x + 0.1 + (u * (cw - 0.2)) / 2 + r.range(-0.02, 0.02), y + 0.13, z - 0.12 - v * 0.18));
    pts.push(k.p(f, x + cw / 2, y + 0.22, z - 0.21));
    k.heap(pts, 0.085);
  }
}
function crates(k: Kit, f: HeroFrame, s: number, q: number, n: number, r: Rng) {
  for (let i = 0; i < n; i++) {
    k.use(paint(r.pick<Hex>(['#262626', '#3c5a48', '#8a4a40'])));
    const o = r.range(-0.04, 0.04); k.box(f, s + o, STEP + i * 0.3, q, s + o + 0.55, STEP + i * 0.3 + 0.28, q + 0.4, 31);
  }
}
function cards(k: Kit, f: HeroFrame, s: number, q: number, r: Rng) {
  k.use(DARK); k.box(f, s, STEP, q, s + 0.5, STEP + 1.7, q + 0.4, 31);
  const side = turn(f, s + 0.5, q + 0.4, 90, 0.4);
  for (let i = 0; i < 12; i++) { k.use(paint(r.pick(GOODS))); const x = s + 0.03 + (i % 3) * 0.16, y = STEP + 0.4 + Math.floor(i / 3) * 0.3; k.rect(f, x, y, x + 0.13, y + 0.22, q + 0.41); }
  for (let i = 0; i < 8; i++) { k.use(paint(r.pick(GOODS))); const x = 0.04 + (i % 2) * 0.18, y = STEP + 0.4 + Math.floor(i / 2) * 0.3; k.rect(side, x, y, x + 0.14, y + 0.22, 0.01); }
}

// ---------- shops ----------
const LOOK: Record<Kind, [Hex, Hex, Hex]> = {
  fruit: ['#b8ae84', '#8a8078', '#cfcabd'], souvenir: ['#c8bfb0', '#94887a', '#cfcabd'], lobby: ['#5c3028', '#c8c0b2', '#b8965c'],
  snacks: ['#c8bca4', '#8a5a48', '#c8bca8'], cafe: ['#dcdcd8', '#d4d4d0', '#dcdcd8'], mart: ['#d4d4d0', '#bdbdb6', '#d6d6d2'],
  tea: ['#8a6c50', '#7a5a40', '#bfa98c'], tcm: ['#c8ccbc', '#a8a090', '#d4d4cc'], spa: ['#ae9480', '#6a5040', '#cbbca8'],
  gifts: ['#cfc4b2', '#8a6a50', '#cbc3b4'], entry: ['#d6d4ce', '#ccc8c0', '#d6d4ce'], tailor: ['#b8b4a8', '#7a6a58', '#ccc8bc'],
  lamps: ['#6a4a3a', '#7a5a44', '#4a3a30'],
};
/** Rear opening onto a deeper room, for kinds where it reads well. */
const REAR: Partial<Record<Kind, [HeroRoom, number]>> = { snacks: ['kopitiam', 2], souvenir: ['shop', 5], gifts: ['shop', 4], tailor: ['shop', 1], lobby: ['lobby', 5], tea: ['kopitiam', 5] };

export function shop(k: Kit, f: HeroFrame, s0: number, s1: number, u: Shop, o: { left?: number; right?: number; join?: boolean; openLeft?: number } = {}) {
  const col = LIGHT[u.kind], c = (s0 + s1) / 2, rear = REAR[u.kind];
  const far = { room: ROOM[u.kind], lit: 0.55, kelvin: KELVIN[u.kind], seed: rear?.[1] ?? u.seed, reflect: 0.15, frameColor: WALL_HEX };
  if (k.far) { k.pane(f, s0, 0, s1, OPEN, 0, { ...far, frame: [0.1, 0.05] }); return; }
  const d = -WAY;
  if (!k.near) {
    k.pane(f, s0, STEP, s1, OPEN, d, { ...far, bars: [3, 1], frame: [0.08, 0.04], depth: 6 });
    k.use(board(u.board)); k.rect(f, s0, OPEN, s1, CEIL, d);
    return;
  }
  const r = new Rng(u.seed * 977), depth = u.depth ?? 7, e = d - depth, H = 3.6;
  const a = s0 + (o.left ?? 0.15), b = s1 - (o.right ?? 0.15), m = (a + b) / 2, iw = b - a;
  // Surround and fascia.
  k.use(worn(WALL, 0.5));
  if (!o.openLeft) k.rect(f, s0, STEP, a, CEIL, d);
  if (!o.join) k.rect(f, b, STEP, s1, CEIL, d);
  k.rect(f, a, OPEN, b, CEIL, d);
  if (!o.openLeft) k.side(f, a, STEP, OPEN, d - 0.25, d, 1);
  if (!o.join) k.side(f, b, STEP, OPEN, d - 0.25, d, -1);
  k.flat(f, a, d - 0.25, b, d, OPEN, true);
  const ta = a + 0.2, tb = b - 0.2, top = BEAM - 0.02;
  const font = u.serif ? 'serif' : 'sans';
  if (u.awning) awning(k, f, s0 + 0.35, s1 - 0.35, u.awning, u.name);
  else {
    k.use(board(u.board)); k.box(f, ta - 0.1, OPEN + 0.04, d, tb + 0.1, CEIL - 0.08, d + 0.1, 45);
    if (u.sub) { k.sign(f, ta + 0.1, OPEN + 0.26, tb - 0.1, top, d + 0.11, u.name, u.ink, 0.55, font); k.sign(f, ta + iw * 0.1, OPEN + 0.08, tb - iw * 0.1, OPEN + 0.24, d + 0.11, u.sub, u.ink, 0.4); }
    else k.sign(f, ta + 0.2, OPEN + 0.12, tb - 0.2, top - 0.06, d + 0.11, u.name, u.ink, 0.55, font);
  }
  // Arcade downlight.
  k.use(lamp(col, 1)); k.flat(f, c - 0.12, -1.3, c + 0.12, -1.06, CEIL - 0.01, true);
  k.light(k.p(f, c, CEIL - 0.5, -1.1), col, 0.4 + 0.1 * (u.seed % 3), 5);

  const [wc, fc, cc] = LOOK[u.kind];
  const g0 = d - 0.25;
  const floor = u.kind === 'lobby' || u.kind === 'entry' ? surf('marble', fc, { rough: 0.18 }) : u.kind === 'snacks' || u.kind === 'tea' ? surf('terracotta-floor', fc)
    : u.kind === 'spa' || u.kind === 'gifts' || u.kind === 'lamps' ? surf('timber', fc) : surf('paving', fc, { scale: 0.8, rough: 0.45 });
  k.indoor = IN;
  if (o.join) {
    // Second front of the corner shop: the room behind belongs to the other facade.
    k.use(floor); k.flat(f, a, g0 - 0.3, b, g0, STEP);
    k.use(surf('plaster', wc)); k.box(f, a, OPEN, g0 - 0.01, b, H, g0, 2);
    k.indoor = 0;
    stall(k, f, a + 1.5, -1.5, 2.2, r); crates(k, f, b - 1.2, -1.9, 3, r); crates(k, f, b - 1.9, -1.8, 2, r);
    return;
  }
  k.use(floor); k.flat(f, a, e, b, g0, STEP);
  k.use(surf('plaster', cc)); k.flat(f, a, e, b, g0, H, true);
  k.use(u.kind === 'snacks' ? BRICK : surf('plaster', wc));
  k.side(f, a, STEP, H, e, o.openLeft ? -o.openLeft : g0, 1); k.side(f, b, STEP, H, e, g0, -1);
  k.use(surf('plaster', wc)); k.rect(f, a, STEP, b, H, e);
  k.box(f, a, OPEN, g0 - 0.01, b, H, g0, 2);
  // Frames on the side walls, facing inward.
  const Lw = turn(f, a, g0, 90, depth), Rw = turn(f, b, e, -90, depth);
  const strips = (n: number) => { k.use(lamp(col, 0.9)); for (let i = 0; i < n; i++) { const q = g0 - 1.2 - (i * (depth - 2)) / Math.max(1, n - 1); k.flat(f, a + 1, q - 0.06, b - 1, q + 0.06, H - 0.02, true); } };
  /** Doorway in the back wall looking into a further room. */
  const beyond = (x0: number, x1: number, frame: HeroSurface = TEAK) => {
    if (!rear) return;
    k.pane(f, x0, STEP, x1, STEP + 2.7, e + 0.02, { room: rear[0], seed: rear[1], lit: 0.5, kelvin: KELVIN[u.kind], reflect: 0, depth: 6 });
    k.use(frame); k.box(f, x0 - 0.12, STEP, e, x0, STEP + 2.82, e + 0.2, 13); k.box(f, x1, STEP, e, x1 + 0.12, STEP + 2.82, e + 0.2, 13); k.box(f, x0, STEP + 2.7, e, x1, STEP + 2.82, e + 0.2, 33);
  };

  switch (u.kind) {
    case 'fruit': {
      strips(3);
      shelves(k, f, a + 0.3, b - 0.3, STEP + 0.3, e, 4, r, FRUITS, paint('#cfcabd'));
      shelves(k, Rw, 0.6, depth - 0.6, STEP + 0.3, 0, 4, r, FRUITS, paint('#cfcabd'));
      k.use(board('#3e5a44')); k.rect(Rw, 1.2, STEP + 2.5, depth - 1.2, STEP + 3.1, 0.03);
      k.sign(Rw, 1.4, STEP + 2.58, depth - 1.4, STEP + 3.02, 0.04, u.name, '#e8dcb8', 0.4);
      stall(k, f, m - 0.7, g0 - 1.6, 2.0, r); stall(k, f, m + 0.3, g0 - 3.1, 1.6, r);
      // Hanging bulbs over the stalls.
      k.use(lamp(col, 1)); k.heap([0, 1, 2, 3].map((i) => k.p(f, a + 0.5 + i * 0.9, OPEN - 0.3, g0 - 0.3)), 0.07, 1.2);
      k.indoor = 0; stall(k, f, a + 1.3, -1.5, 2.0, r); crates(k, f, b - 0.8, -1.9, 3, r);
      break;
    }
    case 'souvenir': case 'gifts': {
      strips(3);
      const pal: Hex[] = u.kind === 'gifts' ? ['#84403a', '#b8965a', '#3e5468', '#d8d0c0', '#3a2e26'] : GOODS;
      beyond(m - 1.3, m + 1.3);
      shelves(k, f, a + 0.5, m - 1.5, STEP + 0.2, e, 5, r, pal); shelves(k, f, m + 1.5, b - 0.5, STEP + 0.2, e, 5, r, pal);
      shelves(k, Lw, 0.6, depth - 1, STEP + 0.2, 0, 4, r, pal);
      shelves(k, Rw, 1, depth - 0.8, STEP + 0.2, 0, 4, r, pal);
      counter(k, f, m - 0.9, m + 0.9, g0 - 2.6, TEAK, paint('#d8d0c0'), 0.8);
      for (let i = 0; i < 8; i++) { k.use(paint(r.pick(pal))); const x = m - 0.8 + (i % 4) * 0.42, q = g0 - 3.1 + Math.floor(i / 4) * 0.28; k.box(f, x, STEP + 0.85, q, x + 0.3, STEP + 0.85 + r.range(0.1, 0.3), q + 0.2, 29); }
      if (u.kind === 'souvenir') {
        for (let i = 0; i < 3; i++) lantern(k, f, a + 1 + i * ((iw - 2) / 2), OPEN - 0.4, g0 - 0.8 - (i % 2) * 1.2, 0.2);
        k.indoor = 0;
        rack(k, f, a + 0.3, r); cards(k, f, b - 1, -1.8, r);
      } else { k.indoor = 0; glazing(k, f, a, b, d - 0.12, TEAK, m, 0.06, 0.5); }
      break;
    }
    case 'tailor': {
      strips(3);
      beyond(b - 2.6, b - 0.6);
      // Bolts of cloth.
      const cloth: Hex[] = ['#3a4452', '#5a5650', '#7a3a3a', '#a89878', '#2e2e32', '#4e6a5a', '#8a6a7a'];
      k.use(TEAK); k.rect(f, a + 0.5, STEP, b - 2.9, STEP + 2.6, e + 0.02);
      for (let j = 0; j < 4; j++) {
        const y = STEP + 0.4 + j * 0.55; k.use(TEAK); k.box(f, a + 0.5, y - 0.04, e, b - 2.9, y, e + 0.4, 17);
        for (let x = a + 0.6; x < b - 3.1; x += 0.16) { k.use(surf('fabric', r.pick(cloth))); k.box(f, x, y, e + 0.1, x + 0.13, y + 0.45, e + 0.35, 9); }
      }
      for (let i = 0; i < 10; i++) { k.use(surf('fabric', r.pick(cloth))); k.box(Lw, 1 + i * 0.3, STEP + 0.8, 0.2, 1.1 + i * 0.3, STEP + 1.8, 0.7, 29); }
      k.use(STEEL); k.box(Lw, 0.9, STEP + 1.85, 0.43, 4.1, STEP + 1.88, 0.47, 49);
      counter(k, f, m - 0.5, m + 1.5, g0 - 3, TEAK, surf('timber', '#a88a68'), 0.9);
      for (const x of [a + 1.6, b - 1.2]) {
        k.use(DARK); k.post(f, x, g0 - 1, 0.02, STEP, STEP + 0.9, 4, 0.02, false);
        k.use(surf('fabric', r.pick(cloth))); k.turnery(f, x, g0 - 1, [[0.16, STEP + 0.9], [0.13, STEP + 1.2], [0.2, STEP + 1.5], [0.06, STEP + 1.62]], 8);
      }
      k.indoor = 0; glazing(k, f, a, b, d - 0.12, STEEL, m);
      break;
    }
    case 'lamps': {
      const glow: Hex[] = ['#e0a050', '#5a9ab0', '#c86a58', '#7aa878', '#d8c090'];
      const orb = k.mod('mosaic', (q, g) => { q.use(DARK); q.box(g, -0.01, 0.15, -0.01, 0.01, 1.6, 0.01, 5); q.use(lamp('#ffffff', 0.7, '#c8b8a0')); q.blob(q.p(g, 0, 0, 0), 0.16, 0.15, 0.16, 6); });
      for (let i = 0; i < 22; i++) {
        const cc2 = r.pick(glow);
        k.put(orb, f, r.range(a + 0.5, b - 0.5), r.range(2.2, 2.9), r.range(e + 1, g0 - 0.5), { surf: (s) => (s.mat === 'emissive' ? { glowColor: cc2, tint: cc2 } : undefined) });
      }
      shelves(k, f, a + 0.5, b - 0.5, STEP + 0.2, e, 3, r, glow);
      shelves(k, Lw, 0.8, depth - 1, STEP + 0.2, 0, 3, r, glow);
      shelves(k, Rw, 1, depth - 0.8, STEP + 0.2, 0, 3, r, glow);
      table(k, f, m, g0 - 2.4, TEAK, TEAK, TEAK);
      k.indoor = 0;
      break;
    }
    case 'lobby': {
      // Timber coffers, reception desk, name panel and the escalator to the rooms.
      k.use(surf('timber', '#a08050')); for (let q = g0 - 1; q > e + 0.5; q -= 2) k.box(f, a, H - 0.35, q - 0.2, b, H, q + 0.2, 35);
      k.use(LACQUER); for (const q of [g0 - 3, g0 - 6]) for (const x of [a, b - 0.35]) k.box(f, x, STEP, q - 0.2, x + 0.35, H, q + 0.2, 31);
      beyond(a + 0.5, m + 0.3, LACQUER);
      counter(k, f, m - 1.9, m + 0.6, e + 2.2, LACQUER, surf('marble', '#dcd4c8', { rough: 0.15 }), 1.05);
      k.use(BRASS); k.rect(f, m - 1.9, STEP + 0.1, m + 0.6, STEP + 0.16, e + 2.22);
      k.use(board('#1e1a18')); k.box(f, m - 1.7, STEP + 2.75, e + 1.9, m + 0.4, STEP + 3.3, e + 2.0, 33);
      k.sign(f, m - 1.6, STEP + 2.8, m + 0.3, STEP + 3.25, e + 2.01, '梨春園', '#d8b060', 0.5, 'serif');
      for (let i = 0; i < 2; i++) lantern(k, f, m - 1.2 + i * 1.6, H - 0.85, g0 - 2, 0.26);
      // Escalator.
      const x0 = b - 1.6, x1 = b - 0.5;
      k.use(STEEL); for (let i = 0; i < 10; i++) k.box(f, x0, STEP, g0 - 4 - i * 0.4, x1, STEP + 0.25 * (i + 1), g0 - 3.6 - i * 0.4, 21);
      k.use(DARK); for (const x of [x0, x1]) k.beam(k.p(f, x, STEP + 1, g0 - 3.6), k.p(f, x, STEP + 3.3, g0 - 7.4), 0.08);
      k.use(CLEAR); for (const x of [x0, x1]) for (const sg of [1, -1]) k.quadT(k.p(f, x, STEP, g0 - 3.6), k.p(f, x, STEP + 2.4, g0 - 7.4), k.p(f, x, STEP + 3.3, g0 - 7.4), k.p(f, x, STEP + 1, g0 - 3.6), dir(f, sg, 0, 0));
      k.use(surf('fabric', '#7a3a32')); k.box(f, a + 0.4, STEP, g0 - 4.8, a + 1.2, STEP + 0.45, g0 - 2.8, 29); k.box(f, a + 0.4, STEP + 0.45, g0 - 4.8, a + 0.6, STEP + 0.9, g0 - 2.8, 29);
      plant(k, f, a + 0.7, g0 - 1.2, 1.1, paint('#d8d4cc'));
      k.indoor = 0;
      // Recessed portal with lacquered doors.
      k.use(surf('granite-polished', '#3a2c28', { rough: 0.15 })); k.rect(f, a, STEP, a + 0.9, OPEN, d - 0.02); k.rect(f, b - 0.9, STEP, b, OPEN, d - 0.02);
      k.use(board('#2a2a2a')); k.box(f, b - 0.82, STEP + 1.1, d - 0.02, b - 0.08, STEP + 2.0, d + 0.03, 29);
      k.sign(f, b - 0.78, STEP + 1.55, b - 0.12, STEP + 1.85, d + 0.04, 'AURA', '#e6dcc8', 0.5, 'serif');
      k.sign(f, b - 0.78, STEP + 1.3, b - 0.12, STEP + 1.48, d + 0.04, 'OPERA HOUSE', '#e6dcc8', 0.4);
      glazing(k, f, a + 0.9, b - 0.9, d - 0.2, LACQUER, m, 0.09);
      lantern(k, f, a + 0.45, CEIL - 0.8, -1.6, 0.28);
      lantern(k, f, b - 0.45, CEIL - 0.8, -1.6, 0.28);
      break;
    }
    case 'snacks': {
      // Coffee-shop front room with a snack counter, opening into the hall behind.
      beyond(a + 0.6, b - 0.6);
      const marble = surf('marble', '#d8d4cc', { rough: 0.2 });
      for (const [x, q] of [[a + 1.3, g0 - 1.4], [b - 1.3, g0 - 1.8], [a + 1.5, g0 - 3.6]]) {
        k.use(marble); k.post(f, x, q, 0.45, STEP + 0.72, STEP + 0.77, 10);
        k.use(DARK); k.post(f, x, q, 0.05, STEP, STEP + 0.72, 6, 0.05, false);
        k.use(TEAK);
        for (const [i, j] of [[-0.7, 0], [0.7, 0], [0, 0.7], [0, -0.7]]) {
          k.post(f, x + i, q + j, 0.17, STEP + 0.4, STEP + 0.45, 8);
          k.box(f, x + i - 0.11, STEP, q + j - 0.02, x + i - 0.07, STEP + 0.4, q + j + 0.02, 13); k.box(f, x + i + 0.07, STEP, q + j - 0.02, x + i + 0.11, STEP + 0.4, q + j + 0.02, 13);
        }
        pendant(k, f, x, q, H, 0.8, col, paint('#3e5a4a'));
      }
      k.use(TEAK); for (let q = g0 - 0.8; q > e; q -= 1.2) k.box(f, a, H - 0.18, q - 0.07, b, H, q + 0.07, 35);
      k.use(surf('timber-painted', '#4e6456')); k.box(Lw, 0, STEP, 0, depth - 0.3, STEP + 0.9, 0.04, 17);
      for (let i = 0; i < 3; i++) {
        const x = 0.9 + i * 1.9;
        k.use(TEAK); k.box(Lw, x, STEP + 1.4, 0, x + 1.2, STEP + 2.4, 0.05, 29);
        k.use(board(i === 1 ? '#2c302c' : '#d8ccb0')); k.rect(Lw, x + 0.08, STEP + 1.48, x + 1.12, STEP + 2.32, 0.06);
        k.sign(Lw, x + 0.2, STEP + 1.7, x + 1.0, STEP + 2.1, 0.07, ['咖啡', '花生', '茶'][i], i === 1 ? '#e0d8c8' : '#7a3a30', 0.2, 'serif');
      }
      shelves(k, Lw, 0.6, depth - 1.2, STEP + 0.9, 0.04, 1, r, ['#b8945a', '#9a5a40', '#c8b080'], TEAK, 0.4);
      counter(k, f, b - 2.2, b - 0.3, g0 - 3.8, surf('timber-painted', '#5a6e60'), marble, 0.95);
      for (let i = 0; i < 5; i++) { k.use(paint(r.pick<Hex>(['#b8945a', '#9a5a40', '#c8b080']))); k.post(f, b - 2 + i * 0.38, g0 - 4.05, 0.13, STEP + 1, STEP + 1.3, 6); }
      k.indoor = 0;
      // Folding timber doors stacked at the jambs.
      k.use(surf('timber-painted', '#4e6456')); for (const x of [a, b - 0.5]) k.box(f, x, STEP, d - 0.25, x + 0.5, OPEN, d - 0.05, 13);
      k.box(f, a, STEP + 2.5, d - 0.2, b, STEP + 2.6, d - 0.08, 49);
      k.use(CLEAR); k.rect(f, a + 0.5, STEP + 2.6, b - 0.5, OPEN, d - 0.14);
      k.use(DARK); k.box(f, a + 0.4, STEP, -1.7, a + 1.0, STEP + 1.1, -1.6, 31); k.use(paint('#d8ccb0')); k.rect(f, a + 0.46, STEP + 0.4, a + 0.94, STEP + 1.02, -1.59);
      break;
    }
    case 'cafe': {
      const white = paint('#e0e0dc'), ink = paint('#1c1c1c');
      for (let i = 0; i < 2; i++) for (const x of [a + 1.3, b - 1.3]) { table(k, f, x, g0 - 1.5 - i * 2.1, white, white, ink); pendant(k, f, x, g0 - 1.5 - i * 2.1, H, 0.9, col, ink); }
      counter(k, f, a + 0.8, b - 0.8, e + 1.8, white, ink);
      // Hand-drawn black outlines on every surface.
      k.use(ink);
      const frame = (g: HeroFrame, x: number, y: number, w: number, h: number, q: number) => { k.rect(g, x, y, x + w, y + 0.05, q); k.rect(g, x, y + h - 0.05, x + w, y + h, q); k.rect(g, x, y, x + 0.05, y + h, q); k.rect(g, x + w - 0.05, y, x + w, y + h, q); };
      for (let i = 0; i < 5; i++) frame(f, a + 0.5 + i * ((iw - 1) / 5), STEP + 1.5 + (i % 2) * 0.2, 0.75, 1.0, e + 0.02);
      for (const g of [Lw, Rw]) { for (let i = 0; i < 3; i++) frame(g, 0.8 + i * 2, STEP + 1.3, 1.2, 1.0, 0.02); k.rect(g, 0, STEP + 0.9, depth - 0.3, STEP + 0.95, 0.02); }
      frame(f, a + 1, STEP + 0.15, iw - 2, 0.7, e + 1.81);
      k.sign(f, m - 1.5, STEP + 2.85, m + 1.5, STEP + 3.25, e + 0.03, 'MONOCHROME', '#1c1c1c', 0.1);
      k.indoor = 0; glazing(k, f, a, b, d - 0.12, ink, m, 0.06, 0.4);
      break;
    }
    case 'mart': {
      strips(4);
      const white = paint('#d8d8d4');
      k.use(lamp('#e4ecf4', 0.55, '#b8c2c8')); k.rect(f, a + 0.3, STEP + 0.3, b - 0.3, STEP + 2.3, e + 0.05);
      k.use(DARK); for (let x = a + 0.3; x <= b - 0.25; x += (iw - 0.6) / 6) k.box(f, x - 0.03, STEP + 0.3, e, x + 0.03, STEP + 2.3, e + 0.15, 13);
      for (let i = 0; i < 36; i++) { k.use(paint(r.pick(GOODS))); const x = a + 0.4 + (i % 12) * ((iw - 0.9) / 12), y = STEP + 0.45 + Math.floor(i / 12) * 0.6; k.rect(f, x, y, x + 0.3, y + 0.35, e + 0.08); }
      shelves(k, Lw, 0.8, depth - 1, STEP + 0.1, 0, 4, r, GOODS, white);
      k.use(white); k.box(f, m - 1.2, STEP, g0 - 3.6, m + 1.0, STEP + 1.4, g0 - 3.0, 29);
      shelves(k, f, m - 1.2, m + 1.0, STEP + 0.1, g0 - 3.0, 3, r, GOODS, white, 0.42);
      counter(k, f, b - 1.6, b - 0.2, g0 - 1.4, white, paint('#3a7050'));
      k.indoor = 0; glazing(k, f, a, b, d - 0.12, STEEL, m - 0.6);
      (['#d07a3a', '#3a7a54', '#b84a44'] as Hex[]).forEach((cc2, i) => { k.use({ ...paint(cc2), glow: 0.4, glowColor: cc2 }); k.rect(f, ta - 0.1, OPEN + 0.15 + i * 0.1, ta + 0.8, OPEN + 0.23 + i * 0.1, d + 0.115); k.rect(f, tb - 0.8, OPEN + 0.15 + i * 0.1, tb + 0.1, OPEN + 0.23 + i * 0.1, d + 0.115); });
      break;
    }
    case 'tea': case 'tcm': {
      const wood = u.kind === 'tea' ? surf('timber', '#5a3a24') : surf('timber', '#7a5232');
      // Apothecary drawers.
      const x1 = rear ? m + 0.4 : b - 0.3, cw = x1 - a - 0.5, nx = Math.round(cw / 0.7);
      if (rear) beyond(m + 0.8, b - 0.5, wood);
      k.use(wood); k.box(f, a + 0.3, STEP, e, x1, STEP + 2.6, e + 0.4, 29);
      for (let i = 0; i < nx; i++) for (let j = 0; j < 5; j++) {
        const x = a + 0.4 + (i * cw) / nx, y = STEP + 0.5 + j * 0.4;
        k.use(surf('timber', '#9a6a40')); k.rect(f, x + 0.03, y, x + cw / nx - 0.03, y + 0.34, e + 0.41);
        k.use(u.kind === 'tcm' ? paint('#d8d0b8') : BRASS); k.rect(f, x + cw / nx / 2 - 0.08, y + 0.12, x + cw / nx / 2 + 0.08, y + 0.22, e + 0.42);
      }
      shelves(k, Lw, 0.8, depth - 1.2, STEP + 0.2, 0, 4, r, u.kind === 'tea' ? ['#84403a', '#3a5446', '#b8965a', '#d4ccbc'] : ['#b8a480', '#7a8458', '#94603e', '#d8d0c0'], wood);
      counter(k, f, a + 1, m + 0.4, e + 2.0, wood, surf('granite-polished', '#3a3430', { rough: 0.12 }));
      table(k, f, m + 0.8, g0 - 2.2, wood, wood, wood);
      for (const x of [m - 1, m + 1]) pendant(k, f, x, g0 - 2.4, H, 0.7, col, u.kind === 'tea' ? LACQUER : DARK);
      k.indoor = 0; glazing(k, f, a, b, d - 0.12, wood, m - 0.8, 0.06, 0.6);
      if (u.kind === 'tcm') { plant(k, f, a + 0.6, -1.8, 1.2); plant(k, f, b - 0.6, -1.8, 1.0); }
      break;
    }
    case 'spa': {
      for (let i = 0; i < 3; i++) {
        const q = g0 - 1.8 - i * 1.6;
        k.use(surf('fabric', '#6a4650')); k.box(f, a + 0.3, STEP, q - 0.4, a + 1.5, STEP + 0.45, q + 0.4, 29); k.box(f, a + 0.2, STEP + 0.45, q - 0.4, a + 0.45, STEP + 1.15, q + 0.4, 29);
        k.use(TEAK); k.box(f, a + 1.7, STEP, q - 0.25, a + 2.1, STEP + 0.35, q + 0.25, 29);
        pendant(k, f, a + 1.2, q, H, 0.8, col, surf('fabric', '#d0b890'));
      }
      counter(k, f, b - 2, b - 0.4, g0 - 3, TEAK, surf('marble', '#d4ccc0', { rough: 0.15 }));
      k.use(lamp('#ffb070', 0.35, '#b89878')); k.rect(f, a + 1, STEP + 1, b - 1, STEP + 2.6, e + 0.02);
      k.use(TEAK); for (let x = a + 1; x < b - 1; x += 0.3) k.box(f, x, STEP + 0.8, e, x + 0.08, STEP + 2.8, e + 0.1, 13);
      k.indoor = 0; glazing(k, f, a, b, d - 0.12, TEAK, m + 0.8);
      k.use({ ...CLEAR, frost: 0.8 }); k.rect(f, a, STEP + 0.12, m - 0.15, STEP + 1.1, d - 0.1);
      plant(k, f, a + 0.6, -1.8, 1.1);
      break;
    }
    case 'entry': {
      // Raised side entrance with black-and-white tiles and a louvred screen.
      strips(2);
      const wide = iw > 4;
      if (wide) {
        k.use(paint('#222222', 0.3));
        const nt = Math.round(iw / 0.55), w = iw / nt;
        for (let i = 0; i < nt; i++) for (let j = 0; j < 7; j++) if ((i + j) % 2) k.flat(f, a + i * w, g0 - (j + 1) * w, a + (i + 1) * w, g0 - j * w, STEP + 0.01);
        k.use(DARK); k.rect(f, m - 0.9, STEP, m + 0.9, STEP + 2.5, e + 0.02);
        k.pane(f, m - 0.75, STEP, m + 0.75, STEP + 2.35, e + 0.03, { room: 'lobby', lit: 0.5, kelvin: 3000, reflect: 0.1, seed: 4, bars: [2, 1], frameColor: '#2a2a2a' });
        plant(k, f, b - 0.8, e + 1.5, 1.2, paint('#d8d8d8'));
      } else { k.use(TEAK); for (let i = 0; i < 10; i++) k.box(f, a, STEP, e + 2.6 - i * 0.28, b, STEP + 0.22 * (i + 1), e + 2.88 - i * 0.28, 17); }
      k.indoor = 0;
      const sc = wide ? 2.2 : 0.4;
      k.use(paint('#dcdad4')); k.box(f, a, STEP, d - 0.2, a + sc, OPEN, d - 0.05, 9);
      if (wide) { k.use({ mat: 'louvre', tint: '#d8d6d0', metal: 0 }); k.rect(f, a + 0.5, STEP + 0.3, a + 1.4, OPEN - 0.2, d - 0.04); }
      k.use(DARK); k.box(f, a + sc, STEP, d - 0.2, a + sc + 0.15, OPEN, d, 13); k.box(f, b - 0.15, STEP, d - 0.2, b, OPEN, d, 13);
      if (wide) {
        k.use(paint('#dcdad4')); k.box(f, a, STEP, d, b, STEP + 0.2, d + 0.5, 29);
        k.use(paint('#222222')); for (let x = a + 0.1; x < b - 0.3; x += 0.5) k.rect(f, x, STEP + 0.05, x + 0.3, STEP + 0.15, d + 0.51);
      }
      break;
    }
  }
  k.indoor = 0;
  const lvl = u.kind === 'mart' || u.kind === 'cafe' ? 0.8 : 1;
  k.light(k.p(f, m, H - 0.6, g0 - 1.8), col, lvl, 7);
  k.light(k.p(f, m, H - 0.6, e + 2.2), col, lvl * 0.8, 6);
}
