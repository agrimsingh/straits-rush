// Shenton House podium (w611285861.base), from February 2026 photos: white cladding over a covered walkway on
// Shenton Way, and a white-painted brick end wall in a concrete grid with a red pipe round the corner opening.
import { downpipe, railing } from '../../../core/detail';
import type { BuildCtx } from '../../../core/kit';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, frameBetween } from '../../../core/sink';
import type { Frame } from '../../../core/sink';
import type { Hex, Part, Vec2 } from '../../../core/types';
import type { RoomId } from '../../../rooms/catalog';
import { BOX, O, POST, Pen, S, TH, TV, plan2, ringIn } from './pen';

// s runs south-west along Shenton Way from the north corner; d points out to the road.
const LEN = 85.9, DEP = 34.6, OUT = 0.7;
const FLOOR = 0.12, SOFFIT = 4.6, PORCH = 5.7, SLOT0 = 11.3, SLOT1 = 12.1, DECK = 12.8, TOP = 14;
const WALK = -4.2, E0 = 21, E1 = 48, CH = 0.55;

const WHITE = '#f2f2ee', BRICK = '#e2e2de', GRID = '#d2d2ce';
const clad = S('paint', WHITE, 'paint', { rough: 0.1 });
const brick = S('brick', BRICK, 'concrete', { rough: 0.3 });
const grid = S('concrete', GRID, 'concrete', { rough: 0.3 });
const render = S('plaster', '#b8b6ae', 'plaster');
const stone = S('stone', '#b3a78c', 'limestone');
const dark = S('paint', '#24262a', 'paint');
const red = S('paint', '#a8322c', 'paint', { rough: -0.1 });

export function buildShentonHouse(ctx: BuildCtx, part: Part) {
  const P = new Pen(ctx, part, 0.35);
  const G = frameBetween([-316.4, 443.7], [-360.4, 517.4], P.y);
  const C: Vec2[] = [[0, OUT], [LEN, OUT], [LEN, -DEP], [0, -DEP]];
  const [NW, SW, SE, NE] = C.map((c, i) => P.sub(G, c, C[(i + 1) % 4]));
  front(P, NW); endWall(P, SW); rear(P, SE); northEnd(P, NE); deck(P, G);
  if (P.far) { P.use(S('concrete', '#5a5a58')); P.rect(NW, 0, -3, LEN, SOFFIT, WALK - OUT); return; }
  walkway(P, G);
}

function front(P: Pen, f: Frame) {
  const g = P.g, top = SOFFIT, ch = SLOT0 - CH, slotD = -1.2;
  const face = (a: number, b: number, h0: number, h1: number) => {
    // the real cladding is nearly seamless; keep only the bay joints
    P.use(clad); P.rect(f, a, h0, b, h1);
    if (P.near) { P.use(S('paint', '#c4c4c0')); for (let s = Math.ceil(a / 5.37) * 5.37; s < b - 0.1; s += 5.37) if (s > a + 0.1) P.rect(f, s - 0.02, h0, s + 0.02, h1, 0.01); }
  };
  face(0, E0, top, ch); face(E0, E1, PORCH, ch); face(E1, LEN, top, ch);
  P.use(clad);
  P.quad(f, [0, ch, 0], [LEN, ch, 0], [LEN, SLOT0, -CH], [0, SLOT0, -CH]);
  P.floor(f, 0, slotD, LEN, -CH, SLOT0, 0.6, 1);
  P.ceil(f, 0, slotD, LEN, 0, SLOT1);
  P.use(S('concrete', '#3c3e40', 'concrete', { glow: 0.15 })); P.rect(f, 0, SLOT0, LEN, SLOT1, slotD, 0.7, 0.5);
  face(0, LEN, SLOT1, TOP);
  // returns of the raised porch
  P.use(clad);
  P.quad(f, [E0, top, 0], [E0, top, WALK - OUT - 0.6], [E0, PORCH, WALK - OUT - 0.6], [E0, PORCH, 0], [0.9, 0.6, 0.6, 0.9]);
  P.quad(f, [E1, top, WALK - OUT - 0.6], [E1, top, 0], [E1, PORCH, 0], [E1, PORCH, WALK - OUT - 0.6], [0.6, 0.9, 0.9, 0.6]);
  if (P.far) return;
  for (let i = 0; i <= 8; i++) {
    const s = Math.min(LEN - 0.3, Math.max(0.3, (i * LEN) / 8));
    P.use(clad); P.box(f, s - 0.25, ch - 0.4, slotD, s + 0.25, SLOT1 + 0.9, 0.12, P.near ? BOX : F_FRONT);
    if (i < 8 && P.near) { g.light('#dce8ff', 1.4); P.rect(f, s + 1, SLOT1 - 0.3, s + LEN / 8 - 1, SLOT1 - 0.18, slotD + 0.2); }
  }
  // name over the entrance
  const ink = '#565c84';
  P.use(S('paint', ink, 'paint', { glow: 0.3 }));
  // a plain mark stands in for the building's emblem
  const bars: [number, number, number, number][] = [[0, 0, 0.3, 1], [0.7, 0, 1, 1], [0.4, 0.42, 0.6, 0.58]];
  for (const [a, b, c, e] of bars) P.trim(f, 22.6 + a * 2.1, 6.3 + b * 3.5, 0, 22.6 + c * 2.1, 6.3 + e * 3.5, 0.12, P.near ? BOX : F_FRONT);
  P.text(f, 35.2, 7.15, 19, 1.9, 0.1, 'SHENTON HOUSE', ink, { glow: 0.5 });
  P.text(f, 38.6, 9.2, 12, 2.1, 0.1, '珊 顿 大 厦', ink, { glow: 0.5 });
  if (P.near) {
    P.use(S('metal', '#b8b8b4', 'aluminium'));
    P.trim(f, 0, top - 0.06, -0.12, E0, top + 0.03, 0.04, TH); P.trim(f, E1, top - 0.06, -0.12, LEN, top + 0.03, 0.04, TH);
    P.trim(f, 0, TOP - 0.05, -0.4, LEN, TOP + 0.06, 0.05, TH);
  }
}

/** South-west end wall on Park Street. The `shenton-house` hero draws the painted brickwork over this backing. */
function endWall(P: Pen, f: Frame) {
  const g = P.g, L = f.len, e = OUT - WALK;
  P.use(brick); P.rect(f, 0, SOFFIT, e, TOP, 0); P.rect(f, e, -3, L, TOP, 0);
  const s0 = L - 10.5, s1 = L - 4.2;
  P.box(f, s0 + 0.05, DECK, -4.95, s1 - 0.05, 16.6, 0, POST, 0.03, 0.9);
  if (P.far) return;
  P.use(S('paint', '#d4d4d0'));
  for (const [a, b] of [[e + 1, s0 - 0.2], [s1 + 0.2, L - 0.2]]) {
    if (P.near) railing(g, f, a, b, TOP, -0.2, { height: 1, post: 2, gap: 0.3, oneSided: false });
    else P.rect(f, a, TOP + 0.9, b, TOP + 1, -0.2);
  }
  for (const s of [10.6, 22, 29.6]) P.spill(f, s, 5.5, 1.5, '#fff0d8', 10, 11);
}

/** Rear lane: blockwork below and breeze-block screens above. */
function rear(P: Pen, f: Frame) {
  const g = P.g, n = 12, w = f.len / n, rows = [4.6, 7.7, 10.8, TOP];
  P.use({ ...brick, color: '#c6c4bc' }); P.rect(f, 0, -3, f.len, rows[0], 0, 0.7, 1);
  const screen = P.spec({ pattern: 'grid', mat: 'concrete', wall: '#c8c6be', trim: '#c8c6be', glass: '#3a3a38', frame: '#b8b6ae', bay: 1.2, floor: 1.2, win: [0.62, 0.5], sill: 0.25, open: true, interior: 'carpark', lit: 0.25, emit: 0.4, warm: 0.3, depth: 8 });
  g.facade(screen); g.rect(f, 0, rows[0], f.len, TOP, 0, [0, 0]);
  if (P.far) return;
  P.use(grid);
  for (let i = 0; i <= n; i++) { const x = Math.min(f.len - 0.25, Math.max(0.25, i * w)); P.trim(f, x - 0.25, -1, 0, x + 0.25, TOP, 0.2, P.near ? TV : F_FRONT); }
  for (const y of rows) P.trim(f, 0, y - 0.4, 0, f.len, y, 0.18, P.near ? TH : F_FRONT);
  if (!P.near) return;
  for (const x of [10, 38.5, 60]) {
    P.use(S('metal', '#6a6c6a')); P.trim(f, x, 0, 0, x + 2, 2.4, 0.06);
    g.light('#e4eeff', 2); P.trim(f, x + 2.6, 2.7, 0, x + 3, 2.85, 0.2, TV | F_BOTTOM);
  }
  for (const x of [21.8, 50.5, 79.2]) downpipe(g, f, x, 0, TOP, 0.2, '#8a8a86');
}

function northEnd(P: Pen, f: Frame) {
  P.use({ ...render, color: '#c4c2ba' }); P.rect(f, 0, -3, f.len - (OUT - WALK), TOP, 0, 0.7, 1);
  P.use(clad); P.rect(f, f.len - (OUT - WALK), SOFFIT, f.len, TOP);
}

function deck(P: Pen, G: Frame) {
  const g = P.g, ring = ringIn(G, 0, -DEP, LEN, OUT);
  P.use(S('concrete', '#6e6c68', 'concrete')); g.cap(ring, P.y + DECK);
  if (P.far) { g.cap(ring, P.y + TOP - 0.05); return; }
  P.use({ ...grid, color: '#b8b6b0' }); g.sweep(ring, P.y + DECK, [[0, TOP - DECK], [-0.35, TOP - DECK], [-0.35, 0]]);
  // plant enclosure on stilts south of the tower
  const a = 64, b = 76, d0 = -29, d1 = -14, y0 = DECK + 2, H = 8;
  P.use(S('concrete', '#4a4a48')); g.prism(ringIn(G, a + 1, d0 + 1, b - 1, d1 - 1), P.y + y0, P.y + y0 + 6.5, [], true);
  const C: Vec2[] = [[a, d1], [b, d1], [b, d0], [a, d0]];
  C.forEach((c, i) => {
    const f = P.sub(G, c, C[(i + 1) % 4]), n = 4, w = f.len / n;
    P.use(S('paint', '#d2cec2', 'panel'));
    for (const [h0, h1] of [[0, 0.8], [3.2, 4], [7, H]]) g.box(f, 0, y0 + h0, -0.3, f.len, y0 + h1, 0, BOX | F_BACK);
    for (let k = 0; k <= n; k++) { const x = Math.min(f.len - 0.3, Math.max(0.3, k * w)); P.trim(f, x - 0.3, y0, -0.4, x + 0.3, y0 + H, 0.08); }
    P.use(S('louvre', '#a8a69e', 'louvre')); P.rect(f, 0, y0 + 0.8, f.len, y0 + 2.6, -0.15); P.rect(f, 0, y0 + 4.6, f.len, y0 + 7, -0.15);
  });
  P.use(grid); for (const s of [a + 1.5, b - 1.5]) for (const d of [d0 + 2, d1 - 2]) g.box(G, s - 0.3, DECK, d - 0.3, s + 0.3, y0, d + 0.3, POST);
}

// ---------- ground floor ----------
function shop(P: Pen, G: Frame, a: number, b: number, pin: RoomId, fascia: Hex, name: string, ink: Hex, seed: number, h = 3) {
  const y = FLOOR, top = y + h;
  P.room(G, pin, a, y, b, top, WALK - 0.15, seed);
  P.frame(G, a, y, b, top, WALK - 0.15, '#3a3c3e', 1.6);
  P.use(S('paint', fascia, 'paint', { glow: 0.15 })); P.box(G, a, top, WALK - 0.2, b, top + 0.8, WALK + 0.15, TH);
  P.use({ ...render, ao: 0.7 }); P.rect(G, a, top + 0.8, b, SOFFIT, WALK);
  P.text(G, (a + b) / 2, top + 0.4, b - a - 1, 0.55, WALK + 0.18, name, ink);
}

function walkway(P: Pen, G: Frame) {
  const g = P.g, y = FLOOR, IN = WALK - 0.6;
  P.use(S('plaster', '#b4b2ac', 'plaster', { glow: 0.3 }));
  P.ceil(G, 0, WALK - 0.3, E0, OUT, SOFFIT); P.ceil(G, E1, WALK - 0.3, LEN, OUT, SOFFIT); P.ceil(G, E0, IN - 0.3, E1, OUT, PORCH);
  P.use(S('paving', '#8e8c88', 'paving')); P.floor(G, 0, IN - 0.3, LEN, OUT, y);
  P.use(grid); P.rect(G, 0, -3, LEN, y, OUT, 0.7);
  P.lamps(G, 0.5, E0, -1.8, SOFFIT); P.lamps(G, E1, 76, -1.8, SOFFIT); P.lamps(G, E0, E1, -2, PORCH);

  // north shops
  shop(P, G, 0, 7.5, 'chinese-formal', '#8a2e2a', 'Lucky Garden', '#e8cc90', 11);
  shop(P, G, 7.5, 13.5, 'lobby-cream', '#8a8478', '', '#e8e8e8', 13);
  shop(P, G, 13.5, E0, 'kopi-toast', '#5e5e5c', 'Harbour Kitchen', '#f0f0f0', 15, 2.8);

  // entrance between stone piers
  const pier = (a: number, b: number) => { P.use(stone); P.box(G, a, y, IN - 0.3, b, PORCH, IN + 0.8, TV, 0.05, 0.6); };
  const c0 = E0 + 1.2, c1 = 27.4, l0 = 28.8, l1 = 39.6, s0 = 41, s1 = 46.4;
  pier(E0 - 0.2, c0); pier(c1, l0); pier(l1, s0); pier(s1, E1 + 0.2);
  const transom = (a: number, b: number, h: number) => { P.use(S('glass', '#262a2c')); P.rect(G, a, h, b, PORCH, IN); P.frame(G, a, h, b, PORCH, IN, '#222326', 1.5); };
  P.use(stone); P.box(G, c0, y + 2.5, IN - 0.2, c1, y + 3.5, IN + 0.3, TH); P.box(G, s0, y + 2.7, IN - 0.2, s1, y + 3.6, IN + 0.3, TH);
  transom(c0, c1, y + 3.5); transom(s0, s1, y + 3.6);
  P.text(G, (c0 + c1) / 2, y + 3, 4, 0.45, IN + 0.33, 'IN    OUT', '#e8e8e4', { glow: 0.8 });
  P.use(S('concrete', '#6e6c68', 'concrete', { glow: 0.2 })); P.reveal(G, O(c0, y, c1, y + 2.5), IN, 8, 0.4, false);
  P.use(S('concrete', '#2e2e2e', 'concrete', { glow: 0.2 })); P.rect(G, c0, y, c1, y + 2.5, IN - 8, 0.6);
  P.use(S('concrete', '#55544f')); P.floor(G, c0, IN - 8, c1, IN, y);
  if (P.near) { g.light('#e4eeff', 1.6, true); P.ceil(G, c0 + 1, IN - 5, c1 - 1, IN - 4.8, y + 2.47, 1, 1); P.use(S('paint', '#d0d0cc')); P.trim(G, c0 + 0.3, y + 0.95, IN - 3, c1 - 0.3, y + 1.04, IN - 2.9, TH); }
  P.room(G, 'lobby-gates', l0, y, l1, PORCH, IN, 21, { emit: 1 });
  P.frame(G, l0, y, l1, PORCH, IN, '#8a8c8c', 1.8, 2);
  P.use(dark); P.box(G, l0, y + 3.1, IN, l1, y + 3.8, IN + 0.2, TH);
  P.text(G, (l0 + l1) / 2, y + 3.45, 7, 0.5, IN + 0.23, 'SHENTON HOUSE', '#e8e8e4');
  P.room(G, 'lobby-concierge', s0, y, s1, y + 2.7, IN, 22); P.frame(G, s0, y, s1, y + 2.7, IN, '#8a8c8c', 1.4);

  // food hall behind part-closed shutters
  const a = E1 + 0.2, b = 66, fh = y + 2.9;
  P.use(S('tile', '#a8a898', 'tile')); P.box(G, a, fh, WALK - 0.2, b, SOFFIT, WALK + 0.25, TH);
  P.text(G, (a + b) / 2, (fh + SOFFIT) / 2, 12, 0.7, WALK + 0.28, 'SHENTON FOOD HALL', '#3a3a36', { glow: 0.6 });
  const drop = [1.6, 2.9, 0.5, 2.9, 1.4], w = (b - a) / 5;
  drop.forEach((k, i) => {
    const x = a + i * w;
    if (k < 2.8) P.room(G, 'kopi-hawker', x, y, x + w, fh - k, WALK - 0.2, 31 + i * 7);
    P.use(S('shutter', '#b0b2b2')); P.rect(G, x, fh - k, x + w, fh, WALK - 0.05, 0.85, 0.7);
    P.use(dark); P.trim(G, x - 0.12, y, WALK - 0.25, x + 0.12, fh, WALK + 0.15);
  });
  shop(P, G, 66, 71, 'minimart', '#dcdcd8', 'Corner Mart', '#2e7a50', 33);

  // dark fronts of the karaoke bar and the live-music bistro at the corner
  P.use(dark); P.rect(G, 71, y, LEN - 0.5, SOFFIT, WALK);
  P.use(brick); P.box(G, LEN - 0.5, y, WALK, LEN, SOFFIT, WALK + 0.3, TV);
  P.use(dark); P.box(G, 71, y + 2.8, WALK, 76.5, SOFFIT, WALK + 0.2, TH | F_LEFT);
  P.text(G, 73.8, y + 3.5, 4.5, 0.45, WALK + 0.23, 'CLUB & KARAOKE', '#c8b080', { glow: 1 });
  P.room(G, 'lounge-heritage', 73.2, y, 74.6, y + 2.5, WALK + 0.03, 41, { gain: 0.7 });
  const navy = S('paint', '#262c44', 'paint', { glow: 0.25 });
  P.use(navy); P.box(G, 76.5, y + 2.9, WALK, LEN - 0.5, SOFFIT, WALK + 0.25, TH | F_LEFT | F_RIGHT);
  P.text(G, 81.2, y + 3.85, 8.6, 0.8, WALK + 0.28, 'MOONRISE & SIP', '#dcdce6', { glow: 1.6 });
  P.text(G, 81.2, y + 3.2, 7, 0.32, WALK + 0.28, 'LIVE MUSIC · BISTRO', '#b8b8d0', { face: 'sans', glow: 1 });
  P.room(G, 'bar', 76.8, y, 78.4, y + 2.6, WALK + 0.03, 42);
  P.use(S('paint', '#b4b4b8', 'paint', { glow: 0.4 })); P.disc(G, 80, y + 1.7, 0.75, WALK + 0.04);
  P.use(S('paint', '#8a5a3a', 'paint', { glow: 0.2 })); P.rect(G, 81.2, y + 1.2, 82.2, y + 2.4, WALK + 0.04);
  P.use(S('shutter', '#6e7074', undefined, { glow: 0.1 })); P.rect(G, 82.6, y, LEN - 0.6, y + 2.6, WALK + 0.04, 0.9, 0.7);
  if (!P.near) return;
  for (const s of [7.5, 13.5, 66, 71]) { P.use(s > 70 ? dark : stone); P.box(G, s - 0.25, y, WALK - 0.3, s + 0.25, SOFFIT, WALK + 0.3, TV); }
  g.light('#7a68ff', 1.6); P.ceil(G, 76.6, WALK + 0.05, LEN - 0.7, WALK + 0.2, y + 2.88, 1, 1);
  P.use(S('timber', '#a88a64'));
  for (const s of [80.5, 83.5]) { const [x, z] = plan2(G, s, WALK + 1.5); g.cyl(x, P.y + y, z, 0.05, 1, 6); g.cyl(x, P.y + y + 1, z, 0.35, 0.05, 10); }
  for (const s of [5, 16, 34, 57, 68]) P.spill(G, s, 3.6, -1.5);
  P.spill(G, 81, 3, -1.5, '#8a78ff', 14, 11);
}
