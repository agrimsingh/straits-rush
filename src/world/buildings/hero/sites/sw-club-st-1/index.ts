// 1–7 Club Street: three tall shophouses and the lower Merci Marcel house at the Cross Street corner.
import { defineHero } from '../../api';
import type { HeroBuilding, HeroWindow } from '../../api';
import { archivolt, course, downpipe, FASCIA, FRAME, louvreHead, quoins, room, rough, SHUTTER, shutters, spandrel, uplight, wall, WHITE, window1 } from './facade';
import type { Win } from './facade';
import { canopies, FL, ground, HEAD, WAY } from './ground';
import { ALL, arc, art, CLAY_TILE, glowSign, joinery, lamp, M, paint, Pen, ROW, S, shadeHex, wood } from './kit';
import type { HeroSurface, Vec2 } from './kit';
import { acUnit, clump, meter, plate } from './props';

const IDS = ['w172904285', 'w172904447', 'w172904470', 'w172904504'];
/** Party lines along the front. */
const X1 = 5.5, X3 = 8.6, X5 = 13.7, X7 = 18.7;
/** Eaves, ridge and depth of the tall block; the same for no. 7. */
const EAVE = 11.5, RIDGE = 13.5, SPAN = 8.6, EAVE7 = 8.3, RIDGE7 = 10.1, SPAN7 = 8.0, BACK7 = 14.0;
const TILE: HeroSurface = { ...CLAY_TILE, tint: '#a8604a', fill: 0.12, rough: 0.85 };
const GUTTER = paint(FASCIA, { rough: 0.65, wear: 0.3, fill: 0.08 });

const W = (c: number, h: number, seed: number, a: number, b: number, o: Partial<Win> = {}): Win => ({ o: [c - 0.6, h, c + 0.6, h + 2.0], seed, a, b, ...o });
const WINS: Win[] = [
  W(1.75, 5.2, 11, 0, 1.7), W(3.95, 5.2, 12, 1.5, 0), W(1.75, 8.8, 13, 0, 1.6), W(3.95, 8.8, 14, 0, 1.4),
  W(10.05, 5.2, 51, 0, 0, { col: '#a0a9a3' }), W(12.25, 5.2, 52, 1.6, 1.6, { col: '#a0a9a3' }), W(10.05, 8.8, 53, 0, 1.4, { col: '#a0a9a3' }), W(12.25, 8.8, 54, 0, 0, { col: '#a0a9a3' }),
];
/** Arched French window and fanlight of no. 3. */
const C3 = 7.05, AR = 0.62, A0 = 4.9, AS = 7.35, FR = 0.6, F0 = 3.6, FS = 3.95, FRY = 0.22;

/** Pitched roof between s0 and s1 with its eave overhanging by e. */
function roof(k: Pen, s0: number, s1: number, eave: number, ridge: number, span: number, e = 0.6) {
  const p = (ridge - eave) / (span / 2), te = eave - e * p, c = -span / 2;
  k.use(TILE);
  k.m.quad(k.p(s0, te, e), k.p(s1, te, e), k.p(s1, ridge, c), k.p(s0, ridge, c), [s0, 0]);
  k.m.quad(k.p(s1, te, -span - e), k.p(s0, te, -span - e), k.p(s0, ridge, c), k.p(s1, ridge, c), [s0, 0]);
  if (k.lod === 2) return;
  k.use(wood('#6a5e54', { fill: 0.25, wear: 0.3 }));
  k.q([s0, te - 0.1, e], [s1, te - 0.1, e], [s1, eave - 0.1, 0], [s0, eave - 0.1, 0], [0, -1, 0]);
  k.q([s0, te - 0.1, -span - e], [s1, te - 0.1, -span - e], [s1, eave - 0.1, -span], [s0, eave - 0.1, -span], [0, -1, 0]);
  k.use(GUTTER);
  k.box(s0, te - 0.2, e - 0.05, s1, te + 0.02, e + 0.12, 61); k.box(s0, te - 0.2, -span - e - 0.12, s1, te + 0.02, -span - e + 0.05, 62);
  if (k.lod) return;
  for (let x = s0 + 0.3; x < s1 - 0.1; x += 0.6) k.q([x, te - 0.18, e], [x + 0.08, te - 0.18, e], [x + 0.08, eave - 0.18, 0], [x, eave - 0.18, 0], [0, -1, 0]);
  k.use(rough('#8a6a5c', { wear: 0.4 })); k.mould(s0, s1, [[c + 0.18, ridge - 0.1], [c + 0.1, ridge + 0.12], [c - 0.1, ridge + 0.12], [c - 0.18, ridge - 0.1]], false);
}

/** Gable outline in (d, h) with a small upstand at the front corner. */
const gable = (eave: number, ridge: number, span: number, lo: number, up = 0.25): Vec2[] =>
  [[0.14, lo], [0.14, eave + up + 0.3], [-0.25, eave + up + 0.3], [-0.25, eave + up + 0.1], [-span / 2, ridge + up], [-span, eave + up], [-span, lo]];

/** Party wall standing proud of the roof. */
function partyWall(k: Pen, s: number, eave: number, ridge: number, span: number, lo: number, surf: HeroSurface) {
  const g = gable(eave, ridge, span, lo);
  k.use(surf); k.profile(g, s - 0.15, -1); k.profile(g, s + 0.15, 1);
  for (let i = 1; i < g.length - 2; i++) {
    const [a, b] = [g[i], g[i + 1]];
    k.q([s - 0.15, a[1], a[0]], [s + 0.15, a[1], a[0]], [s + 0.15, b[1], b[0]], [s - 0.15, b[1], b[0]], [0, a[0] - b[0], b[1] - a[1]]);
  }
}

/** Blank NE gable wall with the outline of the older house and its buttress. */
function gableWall(k: Pen) {
  const F = k.sub(0, -SPAN, 0, 0), L = SPAN, map = [0, -0.5, 8.8, 14];
  const edge = rough('#e2e2de', { age: 0.08 });
  const skin = (tile: string, c: '#e4e4e0' | '#e6e6e2'): HeroSurface => ({ mat: 'plaster', tint: c, sculpt: tile, age: 0.1, bounce: 0.25, weather: 0.15 });
  const outer: Vec2[] = [[0, -0.5], [L + 0.14, -0.5], [L + 0.14, EAVE + 0.55], [L - 0.25, EAVE + 0.55], [L - 0.25, EAVE + 0.35], [L / 2, RIDGE + 0.25], [0, EAVE + 0.25]];
  // raised outline of the older, lower gable
  const old: Vec2[] = [[0, -0.5], [8.2, -0.5], [8.2, 9.15], [7.75, 9.5], [3.2, 9.5], [0, 7.4]];
  const face = (pts: Vec2[], d0: number, d1: number, surf: HeroSurface, back: boolean) => {
    F.use(edge);
    if (F.lod === 2) { F.slab(pts, d0, d1, back); return; }
    if (back) F.shape(pts, d0, true);
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; F.m.quad(F.p(a[0], a[1], d0), F.p(b[0], b[1], d0), F.p(b[0], b[1], d1), F.p(a[0], a[1], d1)); }
    F.use(surf); F.mapped(pts, d1, map);
  };
  face(outer, -0.3, 0, skin('gable', '#e4e4e0'), true);
  face(old, 0, 0.1, skin('gableold', '#e6e6e2'), false);
  // buttress
  F.use(rough('#e4e4e0', { age: 0.2, wear: 0.15 }));
  const bx = 2.2, bw = 0.55, prof: Vec2[] = [[1.5, -0.5], [1.5, 2.8], [0.65, 3.7], [0.5, 5.8], [0.05, 6.6]];
  F.mould(bx, bx + bw, [[0.05, -0.5], ...prof]);
  if (F.lod === 2) return;
  // quoin strip wrapping the corner
  if (F.lod) { F.use(wall()); F.box(8.2, 0, 0, L + 0.14, EAVE + 0.25, 0.1, 13); return; }
  quoins(F, 8.2, L + 0.14, 0.5, EAVE + 0.2, wall(), 0.12);
  F.use(wall('#d6d5d0', { age: 0.3 })); F.box(8.15, -0.4, 0, L + 0.2, 0.5, 0.17, 29);
  plate(F, 6.3, 1.7, 7.1, 2.4, 0.1, 'lease', '#2c3036', 0.1, 0.03);
  // floodlight on the ledge
  F.use(M.iron); F.box(3.9, 9.5, 0.0, 4.1, 9.62, 0.12, ALL);
  F.use(lamp('#ffd8a0', 0.8)); F.flat(3.92, 4.08, 0.02, 0.1, 9.63);
  F.light(4.0, 9.9, 1.2, '#ffd8b0', 0.35, 5, { dir: [0, 1, -0.6], cone: 0.9, spill: false });
  F.light(L - 2.0, 0.5, 3.0, '#ffe8d0', 0.25, 9, { live: true, dir: [0, 1, -0.6], cone: 0.8 });
}

/** Central bay: arched window over a balcony, fanlight over the door. */
function centre(k: Pen, surf: HeroSurface) {
  const trim = wall('#e6e5e0');
  const cool = glowSign('archglow', 2.2, '#78b8ff'), warm = glowSign('fanglow', 1.2, '#ffc880');
  if (k.lod) {
    if (k.lod === 2) { k.use(S('paint', '#4a5058', { glow: 0.7, glowColor: '#8cc4ff' })); k.rect(C3 - AR, A0, C3 + AR, AS + AR * 0.8, 0.04); return; }
    k.use(surf); k.reveal(C3 - AR, A0, C3 + AR, AS + AR, -0.29, 0); k.reveal(C3 - FR, F0, C3 + FR, FS + FRY, -0.18, 0);
    k.use(cool); k.rect(C3 - AR, A0, C3 + AR, AS + AR, -0.29);
    k.use(warm); k.rect(C3 - FR, F0, C3 + FR, FS + FRY, -0.18);
    k.use(trim); k.box(C3 - 1.1, A0 - 0.25, 0, C3 + 1.1, A0, 0.75, 61);
    k.use(M.iron); k.rect(C3 - 1.1, A0 + 0.9, C3 + 1.1, A0 + 1.0, 0.72);
    return;
  }
  const g = -0.25, rev = { ...surf, ao: 0.85 };
  k.use(rev); k.side(C3 - AR, A0, AS, g, 0, 1); k.side(C3 + AR, A0, AS, g, 0, -1); k.flat(C3 - AR, C3 + AR, g, 0, A0);
  k.use(surf); spandrel(k, C3, AS, AR, AR, AS + AR, g);
  k.use(cool); k.rect(C3 - AR, A0, C3 + AR, AS + AR, g - 0.04);
  k.use(M.glass); k.rect(C3 - AR, A0, C3 + AR, AS + AR, g);
  k.use(trim); archivolt(k, C3, AS, AR, AR, 0.16, 0.06);
  k.slab([[C3 - 0.1, AS + AR - 0.02], [C3 + 0.1, AS + AR - 0.02], [C3 + 0.14, AS + AR + 0.26], [C3 - 0.14, AS + AR + 0.26]], 0, 0.1);
  for (const s of [-1, 1]) k.box(C3 + s * (AR + 0.08) - 0.08, A0, 0, C3 + s * (AR + 0.08) + 0.08, AS, 0.06, 13);
  k.use(joinery('#4a4642', { fill: 0.1 }));
  k.box(C3 - 0.04, A0, g, C3 + 0.04, AS + AR, g + 0.07, 13); k.box(C3 - AR, AS - 0.04, g, C3 + AR, AS + 0.04, g + 0.07, 49);
  for (const s of [-1, 1]) { k.box(C3 + s * 0.31 - 0.02, A0, g, C3 + s * 0.31 + 0.02, AS, g + 0.04, 13); k.box(C3 + s * (AR - 0.03) - 0.03, A0, g, C3 + s * (AR - 0.03) + 0.03, AS, g + 0.07, 13); }
  for (let y = A0 + 0.49; y < AS - 0.1; y += 0.49) k.box(C3 - AR, y - 0.02, g, C3 + AR, y + 0.02, g + 0.04, 49);
  for (const t of [0.8, 2.34]) k.tube([C3, AS, g + 0.03], [C3 + Math.cos(t) * AR, AS + Math.sin(t) * AR, g + 0.03], 0.02, 4);
  // balcony
  const b0 = C3 - 1.1, b1 = C3 + 1.1, bd = 0.75;
  k.use(trim); k.mould(b0, b1, [[0, A0 - 0.28], [bd - 0.12, A0 - 0.28], [bd - 0.05, A0 - 0.2], [bd, A0 - 0.18], [bd, A0], [0, A0]]);
  for (const x of [b0 + 0.3, b1 - 0.3]) k.mould(x - 0.1, x + 0.1, [[0, A0 - 0.62], [0.12, A0 - 0.6], [0.25, A0 - 0.44], [0.55, A0 - 0.35], [0.58, A0 - 0.28], [0, A0 - 0.28]]);
  k.use(M.iron);
  const r0 = b0 + 0.05, r1 = b1 - 0.05, rd = bd - 0.05;
  for (const y of [A0 + 0.1, A0 + 0.95]) { k.box(r0, y, rd - 0.025, r1, y + 0.05, rd + 0.025, 51); for (const x of [r0, r1]) k.box(x - 0.025, y, 0, x + 0.025, y + 0.05, rd, 60); }
  for (let x = r0; x <= r1 + 0.01; x += (r1 - r0) / 16) k.box(x - 0.012, A0, rd - 0.012, x + 0.012, A0 + 0.95, rd + 0.012, 13);
  for (const x of [r0, r1]) for (let z = 0.12; z < rd - 0.05; z += 0.13) k.box(x - 0.012, A0, z - 0.012, x + 0.012, A0 + 0.95, z + 0.012, 14);
  // segmental fanlight
  const top = FS + FRY, fg = -0.15;
  k.use(rev); k.side(C3 - FR, F0, FS, fg, 0, 1); k.side(C3 + FR, F0, FS, fg, 0, -1); k.flat(C3 - FR, C3 + FR, fg, 0, F0);
  k.use(surf); spandrel(k, C3, FS, FR, FRY, top, fg);
  k.use(warm); k.rect(C3 - FR, F0, C3 + FR, top, fg - 0.03);
  k.use(M.glass); k.rect(C3 - FR, F0, C3 + FR, top, fg);
  k.use(joinery('#b8b6ae'));
  for (let i = 0; i <= 6; i++) { const x = C3 - FR + 0.03 + (i * (FR - 0.03)) / 3; k.box(x - 0.018, F0, fg, x + 0.018, top, fg + 0.05, 13); }
  for (const y of [F0 + 0.02, F0 + 0.2, FS]) k.box(C3 - FR, y - 0.02, fg, C3 + FR, y + 0.02, fg + 0.045, 49);
  // rusticated courses either side of the door and fanlight, with radiating voussoirs
  const l = X1 + 0.25, r = X3 - 0.25, door = FL + 2.5, e = 0.05;
  k.use(trim);
  const band = (a: number, b: number, y0: number, y1: number) => k.panel(a, y0 + 0.02, b, y1 - 0.02, 0, e, 0.02);
  for (let i = 0; i < 6; i++) { const y = FL + (i * 2.5) / 6; band(l, 6.45, y, y + 2.5 / 6); band(7.65, r, y, y + 2.5 / 6); }
  band(l, r, door, door + 0.1); band(l, r, F0 - 0.1, F0);
  band(l, C3 - 0.85, door + 0.1, F0 - 0.1); band(C3 + 0.85, r, door + 0.1, F0 - 0.1);
  k.border(C3 - 0.7, door + 0.2, C3 + 0.7, F0 - 0.2, 0.07, 0, e + 0.02);
  for (const [y0, y1] of [[F0, F0 + 0.3], [F0 + 0.3, A0 - 0.3]]) { band(l, C3 - FR - 0.12, y0, y1); band(C3 + FR + 0.12, r, y0, y1); }
  const A = arc(C3, FS, FR, 0, Math.PI, 7, FRY), vt = A0 - 0.3;
  for (let i = 0; i < 7; i++) {
    const o0 = C3 + (A[i][0] - C3) * 1.2, o1 = C3 + (A[i + 1][0] - C3) * 1.2;
    k.slab([[A[i][0] - 0.015, A[i][1]], [o0 - 0.02, vt - 0.02], [o1 + 0.02, vt - 0.02], [A[i + 1][0] + 0.015, A[i + 1][1]]], 0, e + (i === 3 ? 0.03 : 0));
  }
  for (const s of [-1, 1]) k.box(Math.min(C3 + s * FR, C3 + s * (FR + 0.12)), F0, 0, Math.max(C3 + s * FR, C3 + s * (FR + 0.12)), FS, e, 13);
  k.box(C3 - FR - 0.12, vt, 0, C3 + FR + 0.12, A0 - 0.28, e, 1);
  // shallow panel on the top storey
  k.border(C3 - 0.6, 9.0, C3 + 0.6, 10.7, 0.1, 0, 0.04);
}

/** Upper storey of no. 7. */
function seven(k: Pen, surf: HeroSurface) {
  const o = [15.1, 5.05, 17.4, 7.35], col = '#98a29c' as const, tr = 6.85;
  const vents = [15.35, 15.85, 16.35, 16.85].map((x) => [x, 4.3, x + 0.3, 4.6]);
  const trim = wall('#e6e5e0');
  if (k.lod) {
    k.use(surf);
    if (k.lod === 2) k.rect(X5, 3.4, X7, EAVE7); else { k.wall(X5, 3.4, X7, EAVE7, [o]); k.reveal(o[0], o[1], o[2], o[3], -0.12, 0); }
    k.use(S('paint', k.lod === 2 ? '#8a908c' : '#9aa39e')); k.rect(o[0], o[1], o[2], o[3], k.lod === 2 ? 0.06 : -0.12);
    if (k.lod === 1) { k.use(trim); for (const x of [X5 + 0.1, X7 - 0.6]) k.box(x, 3.4, 0, x + 0.5, EAVE7, 0.14, 13); }
    return;
  }
  k.use(surf); k.wall(X5, 3.4, X7, EAVE7, [o, ...vents]);
  k.wall(X5, -0.4, X7, 3.4, [[14.2, -0.4, 18.35, 3.4]]);
  k.use({ ...surf, ao: 0.8 }); k.reveal(o[0], o[1], o[2], o[3], -0.2, 0);
  k.pane(o[0], o[1], o[2], o[3], -0.2, room(71, 0, 'office', 3000, 0));
  louvreHead(k, o[0], tr, o[2], o[3], -0.1, 4, col);
  shutters(k, o[0], o[1], 16.25, tr, -0.1, false, col, 0); shutters(k, 16.25, o[1], o[2], tr, -0.1, false, col, 0);
  k.use(trim); k.mould(o[0] - 0.08, o[2] + 0.08, [[0, o[1] - 0.1], [0.07, o[1] - 0.1], [0.07, o[1]], [0, o[1] + 0.01]]);
  for (const v of vents) { k.use({ ...surf, ao: 0.8 }); k.reveal(v[0], v[1], v[2], v[3], -0.12, 0); k.use(art('vent', { wear: 0.2 })); k.rect(v[0], v[1], v[2], v[3], -0.1); }
  for (const x of [X5 + 0.1, X7 - 0.6]) {
    k.use(trim); k.box(x, -0.4, 0, x + 0.5, EAVE7 - 0.1, 0.1, 12); k.bevel(x, -0.4, x + 0.5, EAVE7 - 0.1, 0.1, 0.14, 0.04);
    course(k, x - 0.06, x + 0.56, EAVE7 - 0.5, 0.24, 0.3, trim); course(k, x - 0.04, x + 0.54, 3.4, 0.2, 0.2, trim);
    k.use(wall('#cfcec8', { age: 0.4 })); k.box(x - 0.04, -0.4, 0, x + 0.54, 0.7, 0.18, 29);
  }
  course(k, X5, X7, EAVE7 - 0.15, 0.1, 0.2, wall(shadeHex(WHITE, 0.8)));
  uplight(k, 14.75, 4.1, 0); uplight(k, 17.7, 4.1, 0);
}

function front(k: Pen) {
  const surf = wall(), trim = wall('#e6e5e0');
  if (k.lod === 2) {
    k.use(S('plaster', '#ecebe6')); k.rect(0, HEAD, X5, EAVE);
    k.pane(0, 0, X5, HEAD, 0, { room: 'cafe', lit: 0.6, litShare: 0.67, kelvin: 3200, cell: [X5 / 3, HEAD], frame: [0.2, 0.15], frameColor: '#ecebe6', tint: '#404448', seed: 3 });
    k.pane(X5, 0, X7, 3.4, 0, { room: 'restaurant', lit: 0.6, kelvin: 2700, frame: [0.15, 0.15], frameColor: '#ecebe6', tint: '#404448', seed: 7 });
  } else if (k.lod === 1) {
    k.use(surf); k.wall(0, -0.4, X5, EAVE, [[0.55, -0.4, 5.2, HEAD], [8.9, -0.4, 13.4, HEAD], [6.45, FL, 7.65, FL + 2.5], [C3 - AR, A0, C3 + AR, AS + AR], [C3 - FR, F0, C3 + FR, FS + FRY], ...WINS.map((w) => w.o)]);
    k.wall(X5, -0.4, X7, 3.4, [[14.2, -0.4, 18.35, 3.4]]);
    for (const [a, b, h, w] of [[0.55, 5.2, HEAD, WAY], [8.9, 13.4, HEAD, WAY], [14.2, 18.35, 3.4, 1.6]]) {
      k.use(surf); k.reveal(a, -0.4, b, h, -w, 0); k.use(S('granite', '#4e4c4a')); k.box(a, -0.3, -w, b, FL, -0.3, 17);
    }
    k.pane(0.55, FL, 5.2, HEAD, -WAY, { room: 'cafe', lit: 0.8, kelvin: 3400, depth: 6, bars: [4, 1], frameColor: '#b07c50', seed: 1 });
    k.use(S('paint', '#a8a6a0')); k.rect(8.9, FL, 13.4, HEAD, -WAY);
    k.pane(14.2, FL, 18.35, 3.4, -1.6, { room: 'restaurant', lit: 0.8, kelvin: 2700, depth: 7, bars: [5, 1], frameColor: '#34302e', seed: 7 });
    k.use(surf); k.reveal(6.45, FL, 7.65, FL + 2.5, -1.2, 0);
    k.use(M.void); k.rect(6.45, FL, 7.65, FL + 2.5, -1.2);
  } else {
    const holes = [[0.55, -0.4, 5.2, HEAD], [8.9, -0.4, 13.4, HEAD], [6.45, FL, 7.65, FL + 2.5], [C3 - AR, A0, C3 + AR, AS + AR], [C3 - FR, F0, C3 + FR, FS + FRY], ...WINS.map((w) => w.o)];
    k.use(surf); k.wall(0, -0.4, X1, EAVE, holes); k.wall(X1, -0.4, X3, EAVE, holes);
    k.use(wall('#e0ded8', { age: 0.2 })); k.wall(X3, -0.4, X5, EAVE, holes);
    ground(k, surf);
    for (const x of [1.75, 3.95, 10.05, 12.25]) uplight(k, x, 4.3);
  }
  for (const w of WINS) window1(k, w, surf);
  centre(k, surf); seven(k, surf);
  for (const [a, b] of [[0, 0.5], [X1 - 0.25, X1 + 0.25], [X3 - 0.25, X3 + 0.25], [X5 - 0.3, X5 + 0.1]]) {
    quoins(k, a, b, 0.5, EAVE - 0.1, trim);
    if (!k.lod) { k.use(wall('#d6d5d0', { age: 0.4 })); k.box(a - 0.04, -0.4, 0, b + 0.04, 0.5, 0.2, 29); course(k, a - 0.05, b + 0.05, EAVE, 0.24, 0.3, trim); }
  }
  downpipe(k, 0.58, 0, EAVE - 0.4, 0.68, 0.22); downpipe(k, X1 + 0.34, 0, EAVE - 0.4, 0.68, 0.13); downpipe(k, X3 - 0.34, 0, EAVE - 0.4, 0.68, 0.13);
  downpipe(k, X5 + 0.72, 0, EAVE7 - 0.4, 0.68, 0.1);
  canopies(k);
}

/** Service opening on the rear: recessed frame, sill and a short concrete hood. */
function backWindow(B: Pen, o: number[], surf: HeroSurface, win: HeroWindow, n = 2, fr: HeroSurface = joinery(SHUTTER, { wear: 0.3 })) {
  const [s0, h0, s1, h1] = o, g = -0.18;
  if (B.lod) {
    B.use(surf); B.reveal(s0, h0, s1, h1, g, 0);
    B.both([s0 - 0.15, h1 + 0.16, 0], [s1 + 0.15, h1 + 0.16, 0], [s1 + 0.15, h1 + 0.16, 0.3], [s0 - 0.15, h1 + 0.16, 0.3], [0, 1, 0]);
    B.pane(s0, h0, s1, h1, g, { ...win, bars: [n, 1], frameColor: fr.tint });
    return;
  }
  B.use({ ...surf, ao: 0.8 }); B.reveal(s0, h0, s1, h1, g, 0);
  B.pane(s0, h0, s1, h1, g, win);
  B.use(fr);
  for (let i = 1; i < n; i++) { const x = s0 + ((s1 - s0) * i) / n; B.box(x - 0.035, h0, g, x + 0.035, h1, g + 0.06, 13); }
  B.box(s0, h1 - 0.5, g, s1, h1 - 0.44, g + 0.06, 49);
  B.box(s0, h0, g, s1, h0 + 0.06, g + 0.06, 17);
  B.use(surf); B.mould(s0 - 0.1, s1 + 0.1, [[0, h0 - 0.1], [0.1, h0 - 0.1], [0.1, h0 - 0.01], [0, h0 + 0.01]]);
  B.mould(s0 - 0.15, s1 + 0.15, [[0, h1 + 0.12], [0.3, h1 + 0.12], [0.3, h1 + 0.19], [0, h1 + 0.24]]);
}

/** Low rear extension behind no. 1 and the service backs of the row. */
function rear(k: Pen) {
  const surf = rough('#dedcd6', { age: 0.35, wear: 0.3, detail: 0.8 });
  const trim = rough('#dcdbd6', { age: 0.3, wear: 0.25 }), B = k.sub(X5, -SPAN, 0, -SPAN), EXT = 3.8, ED = 12.2;
  const wins = [1.6, 3.8, 6.6, 9.6, 11.9].flatMap((x, i) => (i === 2 ? [[x - 0.5, 6.0, x + 0.5, 7.4]] : [[x - 0.55, 5.4, x + 0.55, 7.1], [x - 0.55, 9.0, x + 0.55, 10.7]]));
  const E = k.sub(X5, -ED, 0, -ED), N = k.sub(0, -ED, 0, -SPAN);
  const kitchen = [9.2, 1.0, 12.6, 3.0], doors = [[2.0, 0, 3.1, 2.3], [6.0, 0, 7.1, 2.3]], louv = [4.0, 1.6, 5.2, 2.8];
  const kw: HeroWindow = { ...room(95, 0.6, 'plant', 4500, 0), grade: { gain: 0.8 } };
  const fittings = () => {
    wins.forEach((o, i) => backWindow(B, o, trim, room(90 + i, i === 5 ? 0.4 : 0, 'office', 3500)));
    acUnit(B, 2.7, 4.6); acUnit(B, 10.75, 8.0); acUnit(B, 5.4, 7.8); acUnit(B, 2.7, 8.2);
    backWindow(E, kitchen, trim, kw, 3, joinery('#b07c50'));
    acUnit(E, 0.9, 2.6); acUnit(E, 4.6, 0.4);
    k.use(M.ac); k.box(3, EXT, -11, 4.2, EXT + 0.9, -10.4, 31); k.box(7, EXT, -11.2, 8.2, EXT + 0.9, -10.6, 31);
  };
  B.use(surf);
  if (k.lod === 2) {
    B.rect(0, -0.5, X5, EAVE);
    k.use(surf); k.box(0, -0.5, -ED, X5, EXT + 0.4, -SPAN, 14);
  } else if (k.lod === 1) {
    B.wall(0, EXT, X5, EAVE, wins);
    k.use(surf); k.box(0, -0.5, -ED, X5, EXT + 0.5, -SPAN, 12);
    E.use(surf); E.wall(0, -0.5, X5, EXT + 0.5, [kitchen, louv, ...doors]);
    for (const [s0, h0, s1, h1] of [louv, ...doors]) {
      E.use(surf); E.reveal(s0, h0, s1, h1, -0.15, 0);
      if (!h0) E.both([s0 - 0.2, h1 + 0.24, 0], [s1 + 0.2, h1 + 0.24, 0], [s1 + 0.2, h1 + 0.24, 0.45], [s0 - 0.2, h1 + 0.24, 0.45], [0, 1, 0]);
      E.use(joinery('#6a6864', { wear: 0.35 })); E.rect(s0, h0, s1, h1, -0.15);
    }
    fittings();
  } else {
    B.wall(0, EXT, X5, EAVE, wins);
    fittings();
    B.use(paint('#cfcfcb', { wear: 0.35 }));
    for (const x of [5.0, 8.3, 13.3]) B.pipe([[x, EAVE - 0.3, 0.6], [x, EAVE - 0.8, 0.1], [x, EXT, 0.1]], 0.05, 6, 0.15);
    // flat-roofed extension with recessed openings
    E.use(surf); E.wall(0, -0.5, X5, EXT, [kitchen, louv, ...doors]);
    for (const [s0, h0, s1, h1] of doors) {
      E.use({ ...trim, ao: 0.8 }); E.reveal(s0, h0, s1, h1, -0.15, 0);
      E.use(joinery('#6e6c68', { wear: 0.4, bounce: 0.2 })); E.rect(s0, h0, s1, h1, -0.15);
      E.panel(s0 + 0.15, 0.25, s1 - 0.15, 1.0, -0.15, -0.12); E.panel(s0 + 0.15, 1.2, s1 - 0.15, 2.1, -0.15, -0.12);
      E.use(M.steel); E.box(s1 - 0.14, 1.0, -0.15, s1 - 0.1, 1.15, -0.08);
      E.use(M.concrete); E.box(s0 - 0.2, -0.4, -0.15, s1 + 0.2, 0.12, 0.45, 29);
      E.use(trim); E.mould(s0 - 0.2, s1 + 0.2, [[0, h1 + 0.2], [0.45, h1 + 0.2], [0.45, h1 + 0.28], [0, h1 + 0.34]]);
      E.use(M.iron); E.box(s0 + 0.45, h1 + 0.08, 0.15, s0 + 0.65, h1 + 0.2, 0.35, 47); E.use(lamp('#ffd0a0', 1.2)); E.flat(s0 + 0.47, s0 + 0.63, 0.17, 0.33, h1 + 0.07, true);
    }
    E.use({ ...trim, ao: 0.8 }); E.reveal(louv[0], louv[1], louv[2], louv[3], -0.12, 0);
    E.use(M.void); E.rect(louv[0], louv[1], louv[2], louv[3], -0.12);
    louvreHead(E, louv[0], louv[1], louv[2], louv[1] + 0.6, -0.05, 1, '#9a9c98'); louvreHead(E, louv[0], louv[1] + 0.6, louv[2], louv[3], -0.05, 1, '#9a9c98');
    meter(E, 8.2, 1.2, EXT);
    E.use(paint('#cfcfcb', { wear: 0.35 })); E.tube([3.6, 0, 0.1], [3.6, EXT + 0.4, 0.1], 0.05, 6);
    // plinth and the plain side toward the verge
    const plinth = rough('#c4c2bc', { age: 0.5, wear: 0.4 });
    E.use(plinth); for (const [a, b] of [[0, 2.0], [3.1, 6.0], [7.1, X5]]) E.box(a, -0.5, 0, b, 0.35, 0.04, 29);
    N.use(surf); N.wall(0, -0.5, ED - SPAN, EXT, []);
    N.use(plinth); N.box(0, -0.5, 0, ED - SPAN, 0.35, 0.04, 29);
    k.use(surf); k.side(X5, -0.5, EXT, -ED, -SPAN, 1);
    for (const [s, d, v, z] of [[-1.5, -8.2, 0, 1.1], [-1.4, -10.2, 1, 1.0], [-2.2, -11.8, 2, 1.15], [-1.3, -7.2, 3, 0.9]]) clump(k, s, d, v, z);
  }
  k.use(M.deck); k.flat(0, X5, -ED, -SPAN, k.lod === 2 ? EXT + 0.4 : k.lod ? EXT + 0.5 : EXT);
  if (!k.lod) {
    k.use(surf);
    k.box(0, EXT, -ED, X5, EXT + 0.5, -ED + 0.2, 19); k.box(0, EXT, -ED, 0.2, EXT + 0.5, -SPAN, 28); k.box(X5 - 0.2, EXT, -ED, X5, EXT + 0.5, -SPAN, 28);
    k.use(trim); k.box(-0.05, EXT + 0.5, -ED - 0.05, X5 + 0.05, EXT + 0.58, -ED + 0.25, 63); k.box(-0.05, EXT + 0.5, -ED + 0.25, 0.25, EXT + 0.58, -SPAN, 61);
  }
  // back of no. 7
  const R7 = k.sub(X7, -BACK7, X5, -BACK7), vents = [1.4, 1.9, 2.4, 2.9].map((x) => [x, 5.3, x + 0.22, 5.65]), low = [1.0, 0.9, 3.0, 2.6];
  k.use(surf); k.back(X5, -0.5, X7, EAVE7, -SPAN7); k.box(X5, -0.5, -BACK7, X7, 6.6, -SPAN7, 12);
  k.use(M.deck); k.flat(X5, X7, -BACK7, -SPAN7, 6.6);
  R7.use(surf);
  if (k.lod === 2) R7.rect(0, -0.5, X7 - X5, 6.6);
  else {
    R7.wall(0, -0.5, X7 - X5, 6.6, k.lod ? [low] : [low, ...vents]);
    if (!k.lod) for (const v of vents) { R7.use({ ...trim, ao: 0.8 }); R7.reveal(v[0], v[1], v[2], v[3], -0.15, 0); R7.use(M.void); R7.rect(v[0], v[1], v[2], v[3], -0.15); }
    backWindow(R7, low, trim, room(97, 0.4, 'restaurant', 2800), 2, joinery('#4a4642'));
    acUnit(R7, 3.9, 3.8); acUnit(R7, 3.9, 3.0);
  }
  if (k.lod < 2) {
    k.use(S('aluminium', '#c8c8c4', { wear: 0.3, rough: 0.6 })); k.box(15.5, 6.6, -11.5, 16.3, 9.6, -10.7, 31); k.box(15.3, 9.8, -11.7, 16.5, 9.95, -10.5, ALL);
    if (!k.lod) { k.use(M.iron); for (const [x, z] of [[15.55, -11.45], [16.25, -11.45], [15.55, -10.75], [16.25, -10.75]]) k.box(x - 0.02, 9.6, z - 0.02, x + 0.02, 9.8, z + 0.02, 15); }
  }
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-club-st-1',
  replaces: IDS,
  relief: false,
  // LOD1 repeats the recesses and main projections, so the proxy can sit close to the walls
  shadowInset: 0.1,
  sculpt: 'sculpt.json',
  atlas: { fallback: '#b8b4ae' },
  finish: { preset: 'kept', probes: [], glass: { gain: 0.9, distort: 0.4, grime: 0.25, blinds: 0.1, see: 0.9, falloff: 0.7 }, clear: 1.6, weather: 0.25 },
  build({ lod, m, b }) {
    const R = new Pen(m, ROW, b[0]?.groundY ?? 4.0, lod), pw = rough('#dedcd6', { age: 0.25 });
    front(R); gableWall(R); rear(R);
    roof(R, 0.3, X5 - 0.15, EAVE, RIDGE, SPAN);
    roof(R, X5 + 0.15, X7 - 0.1, EAVE7, RIDGE7, SPAN7);
    partyWall(R, X5, EAVE, RIDGE, SPAN, -0.5, pw);
    if (lod < 2) { partyWall(R, X1, EAVE, RIDGE, SPAN, EAVE - 0.5, pw); partyWall(R, X3, EAVE, RIDGE, SPAN, EAVE - 0.5, pw); }
    partyWall(R, X7 - 0.1, EAVE7, RIDGE7, SPAN7, -0.5, pw);
    if (lod < 2) {
      // clerestory over the attic of no. 5
      const c = -SPAN / 2, a = 9.8, e = 12.6;
      R.use(pw); R.box(a, RIDGE - 0.6, c - 1, e, RIDGE + 0.5, c + 1, 15);
      R.use(M.darkGlass); R.rect(a + 0.3, RIDGE - 0.3, e - 0.3, RIDGE + 0.35, c + 1.02);
      R.use(TILE);
      R.m.quad(R.p(a - 0.2, RIDGE + 0.4, c + 1.25), R.p(e + 0.2, RIDGE + 0.4, c + 1.25), R.p(e + 0.2, RIDGE + 1.0, c), R.p(a - 0.2, RIDGE + 1.0, c));
      R.m.quad(R.p(e + 0.2, RIDGE + 0.4, c - 1.25), R.p(a - 0.2, RIDGE + 0.4, c - 1.25), R.p(a - 0.2, RIDGE + 1.0, c), R.p(e + 0.2, RIDGE + 1.0, c));
      R.use(pw); for (const [x, d] of [[a, -1], [e, 1]] as const) R.profile([[c + 1, RIDGE + 0.5], [c, RIDGE + 0.98], [c - 1, RIDGE + 0.5]], x, d);
    }
  },
})];
