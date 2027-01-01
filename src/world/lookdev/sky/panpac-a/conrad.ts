// Conrad Centennial (John Portman, 1996): a beige stone slab whose paired windows wrap two fields of
// blue-green curtain wall, with a rotated glass core rising through the roof.
import type { HeroFrame } from '../../../buildings/hero/api';
import { orient, shadeHex } from '../../../buildings/core/geom';
import type { Building, Vec2 } from '../../../buildings/core/types';
import { Plan, S, SIDES, edges, hash, lin, mix3, occupancy } from './kit';
import type { Kit, Surf, Wash, Win } from './kit';
import { look } from './look';

const PL = new Plan([617.7, -1163.1], [59, 34.6]);
const LEN = 68.4, DEP = 17.3, COLS = 12, CW = LEN / COLS, FH = 3.3, B0 = 18, ROWS = 14;
const TOP = B0 + ROWS * 2 * FH, CROWN = TOP + 6.4, CORE = 119;

/** Stone (S) and glass (.) per two-storey row, top row first, left to right seen from outside. */
const SOUTH = [
  'SS.SSSSSSSSS', 'SS.SSSSSSSSS', 'SS.SSSSSSSSS',
  'SS.......SSS', 'SS.......SSS', 'SS.......SSS', 'SS.......SSS',
  'SS.SSSSSSSSS', 'SS.SSSSSSSSS',
  'SS........SS', 'SS........SS', 'SS........SS', 'SS........SS', 'SS........SS',
];
const NORTH = [
  'SSSSSSSSSSSS', 'SSSSSSSSSSSS',
  'SSSS.....SSS', 'SSSS.....SSS', 'SSSS.....SSS', 'SSSS.....SSS',
  'SSSSSSSSSSSS',
  'SSS......SSS', 'SSS......SSS',
  'SSSSSSSSSSSS',
  'SS.......SSS', 'SS.......SSS', 'SS.......SSS', 'SS.......SSS',
];

export function conrad(k: Kit, b: Building) {
  const AMBER = look.amber, g = look.wash * look.cc, WARM = lin('#ffd8b0'), AMB = lin(look.ccWash);
  const wash = (m: number): Wash => (_x, h, _z, _nx, ny) => mix3(AMB, g * m * (ny > 0.5 ? 0.4 : 1) * 0.03, WARM, g * m * 0.03 * Math.exp(-Math.max(0, h - B0) / 30));
  const st = look.stone, w1 = wash(1), w2 = wash(0.75);
  const M = {
    stone: S('limestone', st, { wear: 0.12, rough: 0.7, detail: 0.5, flood: w1 }),
    wall: S('limestone', st, { wear: 0.12, rough: 0.7, detail: 0.5, flood: w1, split: 14 }),
    rev: S('limestone', shadeHex(st, 0.92), { wear: 0.1, rough: 0.7, detail: 0.4, flood: w2 }),
    roof: S('roof', '#7c7c7a', { wear: 0.3 }),
    mull: S('aluminium', '#8c9aa4', { rough: 0.4, metal: 0.4, flood: w2 }),
    granite: S('granite', '#947a72', { wear: 0.2, rough: 0.6, flood: wash(0.8), split: 12 }),
  };
  const win = look.win * look.ccWin;
  const curtain = (o: Partial<Win> = {}): Win => ({ room: 'hotel', tint: look.curtain, reflect: 0.95, light: look.amberG, lit: 2.2 * win, cell: [CW, FH], litShare: look.ccLit * 0.85, bars: [4, 1], frame: [0.08, 0.35], frameColor: '#3e505c', ...o });
  const punched = (o: Partial<Win> = {}): Win => ({ room: 'hotel', tint: '#3e4a56', reflect: 0.5, light: AMBER, lit: 2.4 * win, cell: [CW / 2, FH], litShare: look.ccLit, ...o });
  let lit: (c: number, f: number) => boolean = () => false;
  // both windows of a room switch together; the far LOD leaves the rear face to the shader to save triangles
  let plain = false;
  const rooms = (f: HeroFrame, c0: number, c1: number, r0: number, r1: number, lift: number, d: number, w: Win) => {
    const q = [c0 * CW, B0 + r0 * 2 * FH + lift, c1 * CW, B0 + r1 * 2 * FH + lift, d] as const;
    if (plain) k.pane(f, ...q, w);
    else k.rooms(f, ...q, w, c1 - c0, (r1 - r0) * 2, (i, j) => lit(c0 + i, r0 * 2 + j));
  };

  /** One rectangular field of paired windows. */
  const field = (f: HeroFrame, c0: number, c1: number, r0: number, r1: number, id: number) => {
    const s0 = c0 * CW, s1 = c1 * CW, h0 = B0 + r0 * 2 * FH, h1 = B0 + r1 * 2 * FH;
    // the shader frame sits at the foot of each cell, so the glazing is lifted to centre it in the stone
    const lift = 0.35, sill = lift + 0.2 * FH, d = k.far ? 0 : k.near ? -0.35 : -0.25;
    rooms(f, c0, c1, r0, r1, lift, d, punched({ seed: id + c0 * 7 + r0, frame: [0.22, 0.2], frameColor: st }));
    k.use(M.stone);
    if (k.far) {
      // the shader's frame takes no night light, so carry it on geometry
      for (let y = h0; y < h1 - 0.1; y += FH) k.rect(f, s0, y, s1, y + sill, 0.15);
      for (let c = c0; c <= c1; c++) k.rect(f, Math.max(s0, c * CW - 0.5), h0, Math.min(s1, c * CW + 0.5), h1, 0.2);
      return;
    }
    const sides = k.near ? SIDES.front | SIDES.bottom | SIDES.top : SIDES.front | SIDES.bottom;
    for (let y = h0; y < h1 - 0.1; y += FH) k.box(f, s0, y, d, s1, y + sill, 0, sides);
    for (let c = c0; c < c1; c++) {
      const s = c * CW, vs = k.near ? SIDES.front | SIDES.left | SIDES.right : SIDES.front;
      k.box(f, s, h0, d, s + 0.5, h1, 0.03, vs); k.box(f, s + CW - 0.5, h0, d, s + CW, h1, 0.03, vs);
      k.rect(f, s + CW / 2 - 0.32, h0, s + CW / 2 + 0.32, h1, -0.03);
    }
  };
  const glass = (f: HeroFrame, c0: number, c1: number, r0: number, r1: number, id: number) => {
    const s0 = c0 * CW, s1 = c1 * CW, h0 = B0 + r0 * 2 * FH, h1 = B0 + r1 * 2 * FH, d = k.far ? 0 : -0.6;
    rooms(f, c0, c1, r0, r1, 0, d, curtain({ seed: id + c0 * 5 + r0 * 3 }));
    if (!k.far) k.use(M.rev).reveal(f, s0, h0, s1, h1, d, 0);
    if (k.near) { k.use(M.mull); for (let s = s0 + CW / 4; s < s1 - 0.1; s += CW / 4) k.rect(f, s - 0.05, h0, s + 0.05, h1, d + 0.06); }
  };
  const face = (f: HeroFrame, rows: string[], id: number) => {
    // each zone of the face gets its own share, so no part is left empty or crowded
    const zones = new Map<number, Vec2[]>();
    rows.forEach((r, i) => [...r].forEach((ch, c) => {
      const z = (ch === 'S' ? 0 : 50) + Math.floor(i / 5) * 3 + Math.min(2, Math.floor(c / 4.5));
      for (let j = 0; j < 2; j++) (zones.get(z) ?? zones.set(z, []).get(z)!).push([c, (ROWS - 1 - i) * 2 + j]);
    }));
    const picks = [...zones].map(([z, r]) => occupancy(r, z < 50 ? look.ccLit : look.ccLit * 0.85, id + z, 2, 2, 1, z < 50 ? 0.35 : 0.25));
    lit = (c, y) => picks.some((p) => p(c, y));
    // merge equal runs downward into rectangles
    const done = rows.map((r) => Array(r.length).fill(false));
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      if (done[r][c]) continue;
      const ch = rows[r][c]; let e = c; while (e < COLS && rows[r][e] === ch && !done[r][e]) e++;
      let q = r + 1;
      while (q < ROWS && rows[q].slice(c, e) === ch.repeat(e - c) && rows[q][c - 1] !== ch && rows[q][e] !== ch) q++;
      for (let i = r; i < q; i++) for (let j = c; j < e; j++) done[i][j] = true;
      (ch === 'S' ? field : glass)(f, c, e, ROWS - q, ROWS - r, id);
    }
    k.use(M.wall).rect(f, 0, TOP, LEN, TOP + 2.6, 0.05);
    k.use(M.wall).rect(f, 0, 0, LEN, B0);
  };
  const sf = PL.f([0, 0], [LEN, 0]), nf = PL.f([LEN, -DEP], [0, -DEP]);
  face(sf, SOUTH, 100); plain = k.far; face(nf, NORTH, 300);
  k.label(sf, LEN - 12, TOP + 2.8, 20, 3.4, 0.1, { text: 'CONRAD', color: '#d8402e', glow: 1.6 * look.sign, font: 'sans', weight: 700 });
  k.label(nf, 12, TOP + 2.8, 20, 3.4, 0.1, { text: 'CONRAD', color: '#d8402e', glow: 1.6 * look.sign, font: 'sans', weight: 700 });

  // ends: stone cheeks around a projecting glass bay
  for (const [f, id] of [[PL.f([LEN, 0], [LEN, -DEP]), 1], [PL.f([0, -DEP], [0, 0]), 2]] as [HeroFrame, number][]) {
    const a = 5.2, c = DEP - 5.2;
    k.use(M.wall).rect(f, 0, 0, a, TOP + 2.6); k.rect(f, c, 0, f.len, TOP + 2.6);
    if (!k.far) for (let r = 0; r < ROWS * 2; r++) for (const s of [a - 1.6, c + 0.8]) k.pane(f, s, B0 + r * FH + 1.2, s + 0.8, B0 + r * FH + 2.4, 0.05, { room: 'hotel', tint: '#3e4a56', lit: hash(r, s, id) < 0.25 ? 1.5 * win : 0, light: AMBER, seed: r % 9 });
    const o = (s: number, d: number): Vec2 => [f.o[0] + f.t[0] * s + f.n[0] * d, f.o[1] + f.t[1] * s + f.n[1] * d];
    const bayR = orient([o(a, 0), o(a + 1.8, 2.6), o(c - 1.8, 2.6), o(c, 0)]);
    for (const e of edges(bayR)) if (e.n[0] * f.n[0] + e.n[1] * f.n[1] > -0.5) k.pane(e, 0, 0, e.len, TOP + 2.6, 0, curtain({ cell: [2.4, FH], litShare: 0.2, lit: 1.4 * win, frame: [0.2, 0.4], seed: id * 10 }));
    k.use(M.roof).cap(bayR, TOP + 2.6);
  }
  // set-back glass crown
  const cr = PL.box(1.5, -DEP + 1.5, LEN - 1.5, -1.5);
  for (const e of edges(cr)) k.pane(e, 0, TOP, e.len, CROWN, 0, curtain({ litShare: 0.12, cell: [4, 6.4] }));
  k.use(M.roof).cap(cr, CROWN); k.cap(PL.box(0, -DEP, LEN, 0), TOP + 2.6);
  // rotated glass core
  const core = orient(b.src.parts.find((p) => p.id === 'w460264270')!.poly);
  for (const e of edges(core)) {
    k.pane(e, 0, 0, e.len, CORE, 0, curtain({ cell: [3.5, FH], litShare: 0.1, tint: shadeHex(look.curtain, 0.9), seed: 77 }));
    if (k.near) { k.use(M.mull); for (let s = 0; s <= e.len; s += e.len / 8) k.box(e, s - 0.06, B0, 0, s + 0.06, CORE, 0.12, SIDES.front); }
  }
  k.use(M.roof).cap(core, CORE);

  // granite podium
  const base = orient(b.src.poly), PH = 17;
  for (const e of edges(base)) {
    if (e.len < 6) { k.use(M.granite).rect(e, 0, -3, e.len, PH); continue; }
    k.use(M.granite).rect(e, 0, -3, e.len, PH);
    k.pane(e, 1, 0.5, e.len - 1, 5.5, 0.06, { room: 'lobby', lit: 0.4 * look.win, kelvin: 2900, cell: [5, 5], litShare: 0.9, frame: [0.25, 0], frameColor: '#947a72', bars: [2, 2] });
    k.pane(e, 1.5, 8, e.len - 1.5, 14.5, 0.06, { room: 'restaurant', lit: 0.35 * look.win, kelvin: 2900, cell: [5, 6.5], litShare: 0.7, frame: [0.55, 0.1], frameColor: '#8a7068', bars: [1, 2] });
  }
  k.use(M.roof).cap(base, PH);
  // entrance canopy on the north-west
  const cf = PL.f([40, -40], [0, -22]);
  k.use(S('steel-brushed', '#b8b8b4', { flood: () => mix3(WARM, 0.12 * g) })).box(cf, 10, 7, -2, 34, 9, 8, SIDES.all);
}
