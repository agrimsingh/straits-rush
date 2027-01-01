// Five-foot way, shopfronts, the two entrances and the rooms behind them.
import { Rng } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame, HeroMat, HeroModule, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { shift } from './kit';
import type { Kit } from './kit';
import { art, C, cloth, inner, lamp, M, paint, S, sunk, weathered } from './look';
import { across, plaque, xz } from './parts';
import { ANNEX, bayU, BEAM, CAN, E, east, FL, fr, LEN, NE, NF, NORTH, REC, RET, ring, SE, SF, SOFFIT, SOUTH } from './plan';
import { bell, bistro, bowl, dining, drum, rattan, setting, shrub, stool, topiary, tub } from './props';
import { ASPECT } from './regions';

const HEAD = FL + 2.8, CEIL = SOFFIT - 0.05, TOPO = SOFFIT - 0.5;
const GLOW: Hex = '#ffb478';
const I = (m: HeroMat, c: Hex, g = 0.05): HeroSurface => inner(m, c, g, C.warm);
const A = (name: string, g = 0.22) => art(name, g, { indoor: 1, glowColor: C.warm, rough: 0.7 });
const MAHOG = I('timber', '#6a3a2a', 0.05), GILT = I('bronze', '#a8844a', 0.08);
const floorMat = S('terracotta-floor', '#9c7468', { wear: 0.35, rough: 0.75, bounce: 0.2 });
const shade = (m: HeroSurface): HeroSurface => ({ ...m, bounce: 0.45 });
const pane = (room: HeroRoom, seed: number, lit = 0.8, blind = 0.1): HeroWindow => ({ room, lit, kelvin: 2800, seed, depth: 7, reflect: 0.3, blind });

/** Square white pier with plinth and capital. */
function pier(k: Kit, f: HeroFrame, s: number, w = 0.5, cheap = false) {
  const a = s - w / 2, b = s + w / 2;
  if (!k.near || cheap) { k.use(M.white); k.box(f, a, FL, -w, b, BEAM, 0, k.near ? 15 : 13); return; }
  k.use(shade(weathered(M.white, 0.1))); k.bevel(f, a, FL, -w, b, BEAM - 0.3, 0, 0.05, 13); k.box(f, a, FL, -w, b, BEAM - 0.3, 0, 2);
  k.use(shade(M.trim));
  k.box(f, a - 0.03, BEAM - 0.42, -w - 0.03, b + 0.03, BEAM - 0.35, 0.03, 63);
  k.box(f, a - 0.04, BEAM - 0.3, -w - 0.04, b + 0.04, BEAM - 0.14, 0.04, 47); k.box(f, a - 0.09, BEAM - 0.14, -w - 0.09, b + 0.09, BEAM, 0.09, 47);
  // Cross beam back to the wall.
  k.box(f, s - 0.15, BEAM, -REC, s + 0.15, SOFFIT, -0.4, 44);
}

/** Folded sheer curtain hanging behind the glass. */
function sheer(k: Kit, f: HeroFrame, s0: number, s1: number, d: number) {
  const n = Math.max(2, Math.round((s1 - s0) / 0.14)), G: Vec3[][] = [FL + 0.05, HEAD].map((h) => Array.from({ length: n + 1 }, (_, i) => k.p(f, s0 + ((s1 - s0) * i) / n, h, d - (i % 2) * 0.07)));
  k.use({ ...I('fabric', '#d8d0c0', 0.12), indoor: 0.5 }); k.grid(G, [f.n[0], 0, f.n[1]], false);
}

/** Black folding glazing under a louvred transom. `real` opens onto a modelled room. */
function front(k: Kit, f: HeroFrame, a: number, b: number, w: HeroWindow, real = false, curtain = 0, cheap = false) {
  const g = shift(f, 0, -REC), top = TOPO;
  if (!real) k.pane(g, a, FL, b, HEAD, cheap ? 0.02 : -0.12, cheap ? { ...w, bars: [8, 1], frameColor: C.dark } : w);
  if (cheap) {
    k.use(M.dark); k.rect(g, a, HEAD, b, top, 0.02);
    k.use(M.trim); k.box(g, a - 0.12, FL, 0, a, top, 0.1, 13); k.box(g, b, FL, 0, b + 0.12, top, 0.1, 13); k.box(g, a - 0.16, top, 0, b + 0.16, top + 0.16, 0.14, 61);
    return;
  }
  k.use(shade(sunk(M.white, 0.8))); k.reveal(g, a, FL, b, top, -0.15, 0);
  // Moulded surround.
  k.use(shade(M.trim));
  k.box(g, a - 0.14, FL, 0, a, top, 0.08, 13); k.box(g, b, FL, 0, b + 0.14, top, 0.08, 13); k.box(g, a - 0.18, top, 0, b + 0.18, top + 0.16, 0.12, 61);
  if (real) { k.use(M.glass); k.rect(g, a, FL + 0.2, b, HEAD, -0.1); }
  k.use(M.dark);
  k.box(g, a, FL, -0.14, b, FL + 0.2, -0.03, 17);
  k.box(g, a, HEAD, -0.14, b, HEAD + 0.1, 0, 49);
  k.box(g, a, top - 0.08, -0.14, b, top, 0, 33);
  const n = Math.max(2, Math.round((b - a) / 0.7));
  for (let i = 0; i <= n; i++) { const s = a + ((b - a) * i) / n; k.bar(g, s, FL + 0.2, s, HEAD, 0.07, -0.13, -0.02); if (i % 3 === 0) k.bar(g, s, HEAD + 0.1, s, top - 0.08, 0.08, -0.13, -0.01); }
  k.use(M.void); k.rect(g, a, HEAD + 0.1, b, top - 0.08, -0.13);
  k.use(shade(paint('#4a423c', { rough: 0.55 })));
  for (let i = 0; i < 4; i++) { const y = HEAD + 0.1 + i * ((top - HEAD - 0.18) / 4); k.quad(k.p(g, a, y, -0.04), k.p(g, b, y, -0.04), k.p(g, b, y + 0.08, -0.12), k.p(g, a, y + 0.08, -0.12)); }
  if (real && curtain) { const c = (b - a) * curtain; sheer(k, g, a, a + c, -0.3); sheer(k, g, b - c, b, -0.3); }
}

/** Wall of the arcade with one opening. */
function arcadeWall(k: Kit, f: HeroFrame, s0: number, s1: number, a: number, b: number, cheap = false) {
  k.use(shade(M.white));
  k.wall(f, s0, FL, s1, SOFFIT, -REC, cheap ? [] : [[a, FL, b, TOPO]], cheap ? 0 : 1.2);
}

function hang(k: Kit, f: HeroFrame, s: number, power = 1.0, red = false) {
  bell(k, f, s, 3.15, -1.15, SOFFIT, red);
  if (power) k.light(k.p(f, s, 2.85, -1.15), GLOW, power * 1.6, 4.8);
}

// ---------- interiors ----------

function pic(k: Kit, g: HeroFrame, name: string, u: number, y: number, ht: number, gl = 0.22, frame: HeroSurface = GILT) {
  const hw = (ht * ASPECT[name]) / 2;
  k.use(frame); k.box(g, u - hw - 0.06, y - 0.06, 0, u + hw + 0.06, y + ht + 0.06, 0.04, 61);
  k.use(A(name, gl)); k.rect(g, u - hw, y, u + hw, y + ht, 0.05);
}
/** Run of bookcases or cabinets set into joinery. */
function cases(k: Kit, g: HeroFrame, s0: number, s1: number, names: string[], y0: number, y1: number, gl = 0.3) {
  const n = Math.max(1, Math.round((s1 - s0) / ((y1 - y0) * ASPECT[names[0]]))), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) { k.use(A(names[i % names.length], gl)); k.rect(g, s0 + i * w, y0, s0 + (i + 1) * w, y1, 0.04); }
  k.use(MAHOG);
  for (let i = 0; i <= n; i++) k.box(g, s0 + i * w - 0.06, y0, 0, s0 + i * w + 0.06, y1, 0.3, 13);
  k.box(g, s0 - 0.1, y1, 0, s1 + 0.1, y1 + 0.15, 0.36, 61);
  if (y0 > FL + 0.05) k.box(g, s0 - 0.06, FL, 0, s1 + 0.06, y0, 0.34, 29);
  k.use({ ...lamp(C.warm, 0.9), indoor: 1 }); k.box(g, s0, y1 - 0.03, 0.18, s1, y1, 0.24, 33);
}
function pool(k: Kit, f: HeroFrame, s: number, d: number, p = 1.6, h = FL + 2.3) { k.light(k.p(f, s, h, d), C.warm, p * 1.4, 4.2, [0, -1, 0], 1.2); }
function sconce(k: Kit, g: HeroFrame, u: number, y = FL + 1.9) {
  k.use(GILT); k.box(g, u - 0.03, y - 0.2, 0, u + 0.03, y, 0.14, 13);
  k.use({ ...lamp(C.warm, 1.2), indoor: 1 }); k.post(g, u, 0.16, 0.1, y, y + 0.18, 6, 0.07);
}
function bench(k: Kit, g: HeroFrame, s0: number, s1: number, c: Hex) {
  k.use(I('fabric', c, 0.07)); k.box(g, s0, FL, 0, s1, FL + 0.46, 0.55, 29); k.box(g, s0, FL + 0.46, 0, s1, FL + 1.15, 0.16, 29);
}
function counter(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, body: HeroSurface, top: HeroSurface = I('marble', '#c8c0b4', 0.08)) {
  k.use(body); k.box(f, s0, FL, d - 0.6, s1, FL + 1.02, d, 13);
  k.use(top); k.box(f, s0 - 0.05, FL + 1.02, d - 0.65, s1 + 0.05, FL + 1.08, d + 0.1, 63);
  k.use({ ...lamp(C.warm, 0.7), indoor: 1 }); k.box(f, s0, FL + 0.97, d, s1, FL + 1.0, d + 0.03, 33);
}
function rug(k: Kit, f: HeroFrame, c: number, d: number, w: number) { const h = w / ASPECT.rug / 2; k.use(A('rug', 0.08)); k.floor(f, c - w / 2, d - h, c + w / 2, d + h, FL + 0.015); }

type Kind = 'library' | 'polo' | 'dining' | 'wine' | 'lounge';

/** Furnished room behind an arcade opening. */
function interior(k: Kit, f: HeroFrame, a: number, b: number, kind: Kind, seed: number) {
  const D = 6.5, d = -REC - 0.15, e = d - D, c = (a + b) / 2, r = new Rng(seed);
  const look: Record<Kind, [HeroMat, Hex, Hex, Hex]> = {
    library: ['timber', '#6a3e2e', '#5e4638', '#b0a090'], polo: ['timber', '#643a2a', '#584234', '#8a6c58'],
    dining: ['plaster', '#d4ccbc', '#6e5644', '#d0c8ba'], wine: ['timber', '#7a4030', '#6a5444', '#98806c'], lounge: ['plaster', '#c4b098', '#80685a', '#c8bcaa'],
  };
  const [wm, wc, fc, cc] = look[kind];
  k.use(I(wm, wc)); k.fine(f, a, FL, b, CEIL, e, 0.9); k.fineSide(f, a, e, d, FL, CEIL, 1, 0.9); k.fineSide(f, b, e, d, FL, CEIL, -1, 0.9);
  // Inside face of the wall over the opening.
  k.box(f, a, TOPO, d - 0.01, b, CEIL, d, 2);
  k.use(I('timber', fc, 0.04)); k.fineFloor(f, a, e, b, d, FL, false, 0.9);
  k.use(I('plaster', cc, 0.06)); k.fineFloor(f, a, e, b, d, CEIL, true, 1.1);
  const rear = shift(f, 0, e), left = across(f, a + 0.01, e, D, 1), right = across(f, b - 0.01, e, D, -1);
  const light = (s: number, q: number, p = 1.6) => {
    if (kind === 'dining' || kind === 'lounge') drum(k, f, s, FL + 2.5, q, CEIL); else bowl(k, f, s, FL + 2.75, q, CEIL, 0.8);
    pool(k, f, s, q, p);
  };
  const two = (s: number, q: number, top: HeroModule, seat: HeroModule, n = 2) => setting(k, f, s, FL, q, top, seat, n, n === 2 ? Math.PI / 2 : r.range(0, 1), 0.7);
  if (kind === 'library') {
    cases(k, rear, a + 0.2, b - 0.2, ['books', 'books2'], FL + 0.8, FL + 3.0, 0.2);
    cases(k, left, 1.4, 6.3, ['books2', 'books'], FL + 0.8, FL + 3.0, 0.2);
    sconce(k, left, 0.7);
    pic(k, right, 'land', 4.2, FL + 1.5, 1.1); sconce(k, right, 3.0); sconce(k, right, 5.4);
    rug(k, f, c, d - 3, 3.2);
    const seat = tub(k, '#56648a');
    two(c - 0.8, d - 1.6, dining(k, '#6a3e2a'), seat); two(c + 1.0, d - 3.3, dining(k, '#6a3e2a'), tub(k, '#a08c68')); two(c - 0.6, d - 4.9, dining(k, '#6a3e2a'), seat);
    light(c - 0.8, d - 1.6); light(c + 1.0, d - 3.3, 1.5); light(c - 0.6, d - 4.9, 1.3);
  } else if (kind === 'polo') {
    counter(k, f, a + 0.6, b - 0.6, e + 1.5, MAHOG, I('timber', '#3a2018', 0.06));
    cases(k, rear, a + 0.7, b - 0.7, ['bar'], FL + 1.25, FL + 2.6, 0.45);
    for (let s = a + 1.1; s < b - 0.9; s += 0.85) k.place(stool(k), f, s + r.range(-0.1, 0.1), FL, e + 1.95);
    pic(k, left, 'horse', 2.4, FL + 1.5, 1.1); pic(k, left, 'port2', 4.3, FL + 1.4, 1.1);
    pic(k, right, 'polo2', 4.0, FL + 1.6, 0.9); sconce(k, right, 2.8); sconce(k, right, 5.2);
    bench(k, right, 2.6, 5.6, '#5a2a20');
    for (const q of [d - 1.6, d - 3.0]) { k.place(dining(k, '#4a2a20'), f, b - 1.05, FL, q, Math.PI / 2); k.place(tub(k, '#6a4a30'), f, b - 1.8, FL, q, -Math.PI / 2 + r.range(-0.2, 0.2)); }
    two(a + 1.4, d - 2.0, dining(k, '#6a3e2a'), tub(k, '#7a5a3c'));
    light(b - 1.2, d - 2.3); light(a + 1.4, d - 2.0, 1.3); light(c, e + 1.4, 1.4);
  } else if (kind === 'dining') {
    bench(k, rear, a + 0.3, b - 0.3, '#8a2420');
    for (const [i, x] of [-1.6, 0, 1.6].entries()) pic(k, rear, i === 1 ? 'chino' : 'bloom', c + x, FL + 1.45, 1.6, 0.2, I('plaster', '#d8d0c2'));
    pic(k, left, 'bloom', 2.5, FL + 1.3, 1.8, 0.2, I('plaster', '#d8d0c2')); pic(k, right, 'bloom', 4.0, FL + 1.3, 1.8, 0.2, I('plaster', '#d8d0c2'));
    sconce(k, left, 3.5); sconce(k, right, 3.0);
    rug(k, f, c, e + 2.2, 3.6);
    const seat = tub(k, '#8a2420');
    for (const x of [-1.2, 1.2]) { k.place(dining(k, '#e0d8c8', 1), f, c + x, FL, e + 1.15); k.place(seat, f, c + x + 0.1, FL, e + 1.95, Math.PI + r.range(-0.2, 0.2)); }
    two(c - 0.4, d - 2.0, dining(k, '#e0d8c8', 1), seat, 3);
    light(c - 0.4, d - 2.0); light(c, e + 1.5, 1.3);
  } else if (kind === 'wine') {
    cases(k, rear, a + 0.3, b - 0.3, ['wine'], FL + 0.4, FL + 2.8, 0.5);
    cases(k, left, 3.0, 6.2, ['wine'], FL + 0.4, FL + 2.8, 0.45);
    pic(k, right, 'horse2', 4.0, FL + 1.4, 1.2); sconce(k, right, 3.0); sconce(k, right, 5.0);
    const seat = tub(k, '#7a3a2a');
    two(c + 0.5, d - 1.8, dining(k, '#5a3424'), seat); two(c - 0.3, d - 4.2, dining(k, '#5a3424'), seat);
    light(c + 0.5, d - 1.8); light(c - 0.3, d - 4.2, 1.3);
  } else {
    pic(k, rear, 'port', c, FL + 1.4, 1.3); pic(k, rear, 'polo', c - 1.5, FL + 1.6, 0.8);
    sconce(k, rear, c + 1.3);
    bench(k, left, 1.2, 4.2, '#6a3a4a');
    pic(k, right, 'polo2', 3.6, FL + 1.6, 0.8);
    rug(k, f, c, d - 2.8, 3.0);
    two(c + 0.3, d - 2.6, dining(k, '#5a3424'), tub(k, '#4a5a48'));
    k.place(tub(k, '#8a6a40'), f, a + 1.6, FL, e + 1.4, 0.6);
    light(c + 0.3, d - 2.6); light(c, e + 1.2, 1.1);
  }
  // A little fill so the depth of the room stays readable.
  k.light(k.p(f, c, CEIL - 0.7, d - 3), C.warm, 0.7, 6.5);
}

// ---------- north-east entrance ----------

const HU = bayU(1) - 0.15, HV = 4.9 + 10.15 - 0.15, HB = 10.5;
/** Point of the chamfer's diagonal at depth D where u or v is given. */
const NL = NE.len, TU = NORTH / NL, TV = 4.9 / NL;
const atU = (u: number, D: number) => (u - TV * D) / TU;
const atV = (v: number, D: number) => (v + TU * D) / TV;

const UJ = TV * REC + TU * atV(REC, REC), VJ = -TU * REC + TV * atU(NORTH + REC, REC);
const HALL_E = east(UJ, HU), HALL_N = fr(NORTH, VJ, NORTH, HV);
const HALL_EO: [number, number][] = [[0.4, 4.4], [5.0, HALL_E.len - 0.4]], HALL_NO: [number, number][] = [[0.4, 3.9], [4.5, HALL_N.len - 0.4]];

/** Glazed double door in mahogany. */
function door(k: Kit, g: HeroFrame, c: number, real: boolean) {
  const a = c - 1.0, b = c + 1.0, t = FL + 2.75, d = -0.45;
  k.use(M.mahogany); k.reveal(g, a, FL, b, t, d, 0);
  k.box(g, a - 0.16, FL, 0, a, t + 0.15, 0.1, 29); k.box(g, b, FL, 0, b + 0.16, t + 0.15, 0.1, 29); k.box(g, a, t, 0, b, t + 0.15, 0.1, 49); k.box(g, a - 0.22, t + 0.13, 0, b + 0.22, t + 0.21, 0.16, 61);
  if (real) { k.use(M.glass); k.rect(g, a, FL, b, t, d); } else k.pane(g, a, FL, b, t, d, pane('lobby', 77, 0.9, 0));
  k.use(M.mahogany);
  k.box(g, a, FL, d - 0.04, b, FL + 0.4, d + 0.04, 17); k.box(g, a, t - 0.35, d - 0.04, b, t, d + 0.04, 33);
  for (const [s, w] of [[a + 0.06, 0.12], [c, 0.2], [b - 0.06, 0.12], [c - 0.5, 0.04], [c + 0.5, 0.04]]) k.bar(g, s, FL + 0.4, s, t - 0.35, w, d - 0.03, d + 0.03);
  for (let i = 1; i < 5; i++) k.bar(g, a, FL + 0.4 + i * 0.4, b, FL + 0.4 + i * 0.4, 0.04, d - 0.02, d + 0.025);
  k.use(M.brass); for (const s of [c - 0.14, c + 0.14]) k.stick(g, [s, FL + 0.9, d + 0.1], [s, FL + 1.5, d + 0.1], 0.02, 5);
}

function entrance(k: Kit) {
  const g = shift(NE, 0, -REC), s0 = atV(REC, REC), s1 = atU(NORTH + REC, REC), c = (s0 + s1) / 2 + 0.3;
  k.use(shade(M.white));
  k.wall(g, s0, FL, s1, SOFFIT, 0, [[c - 1, FL, c + 1, FL + 2.75]], 1.0);
  door(k, g, c, true);
  k.sign(g, c - 1.3, FL + 2.98, c + 1.3, FL + 3.3, 0.03, 'MURRAY TERRACE', '#8a6430', 0.3, 'serif');
  // Brass directory and seal.
  const ph = 0.7 / ASPECT.plaques;
  k.use(M.brass); k.box(g, c - 2.05, FL + 1.3, 0, c - 1.35, FL + 1.3 + ph, 0.04, 60);
  k.use(art('plaques', 0.25, { rough: 0.4 })); k.rect(g, c - 2.05, FL + 1.3, c - 1.35, FL + 1.3 + ph, 0.04);
  plaque(k, g, c + 1.7, FL + 1.95, 0.36, 0.06, 'seal', 0.12);
  k.use(M.brass);
  for (let i = 0; i < 20; i++) { const p0 = (i / 20) * 6.2832, p1 = ((i + 1) / 20) * 6.2832, Q = (t: number, dd: number) => k.p(g, c + 1.7 + Math.cos(t) * 0.36, FL + 1.95 + Math.sin(t) * 0.36, dd); k.quad(Q(p0, 0.06), Q(p0, 0), Q(p1, 0), Q(p1, 0.06)); }
  k.use(paint('#2e2c2a')); k.box(g, c + 1.45, FL + 1.25, 0, c + 1.95, FL + 1.45, 0.03, 61);
  k.use(cloth('#7a2420', 0.2)); k.box(g, c - 0.9, FL, 0, c + 0.9, FL + 0.025, 1.3, 29);
  for (const s of [c - 1.6, c + 1.6]) bell(k, NE, s, 3.2, -1.0, SOFFIT, true);
  shrub(k, g, c - 1.85, FL, 0.45); shrub(k, g, c + 1.85, FL, 0.45);
  k.light(k.p(NE, c, 3.2, -0.9), GLOW, 2.4, 6);
  k.light(k.p(NE, c, 3.0, 1.0), GLOW, 2.8, 11, [NE.n[0] * 0.4, -1, NE.n[1] * 0.4], 1.1, true);
  lobby(k, c);
}

/** Lightbox under the canopy of the chamfer. */
function lightbox(k: Kit) {
  if (k.far) return;
  const c = NE.len / 2, hw = 2.4, h = (2 * hw) / ASPECT.bonvoy, y = BEAM + 0.08;
  k.use(paint('#cfcac0')); k.box(NE, c - hw - 0.03, y - 0.03, 0, c + hw + 0.03, y + h + 0.03, 0.14, 60);
  k.use(art('bonvoy', 0.65, { glowColor: '#fff0dc', rough: 0.4 })); k.rect(NE, c - hw, y, c + hw, y + h, 0.14);
}

/** Reception hall filling the corner behind the entrance. */
function lobby(k: Kit, c: number) {
  const sA = atV(REC, REC), sB = atU(NORTH + REC, REC), q0 = atU(HU, HB), q1 = atV(HV, HB);
  const P = (u: number, v: number) => ring([u, v])[0];
  const pts: Vec2[] = [xz(NE, sA, -REC), xz(NE, sB, -REC), P(NORTH + REC, HV), xz(NE, q1, -HB), xz(NE, q0, -HB), P(HU, REC)];
  k.use(I('limestone', '#a89880', 0.05)); k.cap(pts, FL);
  k.use(I('plaster', '#c8bcae', 0.06)); k.cap(pts, CEIL, true);
  const wall = I('timber', '#74442e', 0.08);
  // Inward faces of the three back walls.
  const W1 = frameOn(pts[3], pts[2]), W2 = frameOn(pts[4], pts[3]), W3 = frameOn(pts[5], pts[4]);
  for (const f of [W1, W2, W3]) { k.use(wall); k.fine(f, 0, FL, f.len, CEIL, 0, 1.0); }
  // Inside of the front walls.
  const back: HeroFrame = frameOn(pts[1], pts[0]), bc = back.len - (c - sA);
  k.use(wall); k.wall(back, 0, FL, back.len, CEIL, 0.46, [[bc - 1, FL, bc + 1, FL + 2.75]]);
  const lining = (f: HeroFrame, holes: [number, number][]) => {
    const b = frameOn(xz(f, f.len, -REC), xz(f, 0, -REC));
    k.use(wall); k.wall(b, 0, FL, f.len, CEIL, 0.16, holes.map(([p, q]) => [f.len - q, FL, f.len - p, TOPO]));
  };
  lining(HALL_E, HALL_EO); lining(HALL_N, HALL_NO);
  // Reception desk on the back wall, facing the door.
  const m = Math.min(Math.max(c - q0, 2.6), W2.len - 2.6);
  for (const x of [-1.25, 1.25]) {
    k.use(A('desk', 0.25)); k.rect(W2, m + x - 1.25, FL, m + x + 1.25, FL + 1.04, 1.8);
    pic(k, W2, 'chino', m + x, FL + 1.2, 2.0, 0.5, I('paint', '#2a2220'));
    bowl(k, W2, m + x, FL + 2.75, 1.6, CEIL); pool(k, W2, m + x, 2.0, 1.8);
  }
  k.use(MAHOG); k.box(W2, m - 2.5, FL, 1.2, m + 2.5, FL + 1.04, 1.8, 12); k.box(W2, m - 2.55, FL + 1.04, 1.15, m + 2.55, FL + 1.1, 1.88, 63);
  for (const x of [-2.75, 0, 2.75]) k.box(W2, m + x - 0.25, FL, 0, m + x + 0.25, CEIL, 1.0, 13);
  k.use(GILT); for (const x of [-2.75, 0, 2.75]) k.rect(W2, m + x - 0.12, FL + 1.6, m + x + 0.12, FL + 1.95, 1.01);
  // Seating in the wings.
  const wing = (f: HeroFrame, u: number, name: string, col: Hex) => {
    pic(k, f, name, u, FL + 1.5, 1.0); sconce(k, f, u - 1.1); sconce(k, f, u + 1.1);
    bench(k, f, u - 1.2, u + 1.2, col);
    k.place(dining(k, '#4a2a20'), f, u, FL, 1.3); k.place(tub(k, '#8a7a5a'), f, u + 0.2, FL, 2.1, Math.PI + 0.2);
    bowl(k, f, u, FL + 2.8, 1.6, CEIL, 0.8); pool(k, f, u, 1.6, 1.5);
  };
  wing(W1, W1.len / 2 + 0.6, 'land', '#6a2a2a');
  if (W3.len > 2.6) wing(W3, W3.len / 2 - 0.4, 'horse', '#3e4a6a');
  rug(k, NE, c, -6, 3.0);
  // Seating just inside the arcade windows.
  for (const [f, os] of [[HALL_E, HALL_EO], [HALL_N, HALL_NO]] as [HeroFrame, [number, number][]][]) os.forEach(([p, q], i) => {
    const u = (p + q) / 2, dd = -REC - 1.6;
    setting(k, f, u, FL, dd, dining(k, '#6a3e2a'), tub(k, i ? '#8a3a2c' : '#a08c68'), 2, Math.PI / 2, 0.7);
    bowl(k, f, u, FL + 2.8, dd - 0.6, CEIL, 0.8); pool(k, f, u, dd - 0.6, 2.0);
  });
  bowl(k, NE, c, FL + 2.8, -5.5, CEIL); pool(k, NE, c, -5.5, 1.6);
  k.light(k.p(NE, c, CEIL - 0.6, -6), C.warm, 1.4, 9);
}

// ---------- south-east entrance ----------

function southEntrance(k: Kit) {
  const f = SE, c = f.len / 2;
  if (k.near) {
    const g = shift(f, 0, -1.6);
    k.use(shade(M.white)); k.wall(g, -0.5, FL, f.len + 0.5, SOFFIT, 0, [[c - 1, FL, c + 1, FL + 2.75]]);
    door(k, g, c, false);
    k.use(cloth('#7a2420', 0.2)); k.floor(g, c - 0.9, 0, c + 0.9, 1.2, FL + 0.015);
    for (const s of [0.45, f.len - 0.45]) pier(k, f, s, 0.8, true);
    plaque(k, f, 0.45, FL + 2.3, 0.33, 0.03, 'oval', 0.1, 0.22);
    k.use(art('plaques', 0.15, { rough: 0.4 })); k.rect(f, 0.15, FL + 1.2, 0.75, FL + 1.2 + 0.6 / ASPECT.plaques, 0.02);
    k.light(k.p(f, c, 3.3, -0.8), C.warm, 1.4, 5, [0, -1, 0], 1.2);
  }
  if (k.far) return;
  // Red pyramidal canopy on brass poles.
  const a = c - 1.4, b = c + 1.4, y = 3.5, p = 1.4, apex = k.p(f, c, y + 0.7, 0.4);
  const Q = [k.p(f, a, y, 0), k.p(f, a, y, p), k.p(f, b, y, p), k.p(f, b, y, 0)];
  k.use(cloth('#a8322c', 0.2));
  for (let i = 0; i < 4; i++) {
    const A0 = Q[i], B0 = Q[(i + 1) % 4], o: Vec3 = [(A0[0] + B0[0]) / 2 - apex[0], 1, (A0[2] + B0[2]) / 2 - apex[2]];
    k.polyT([A0, B0, apex], o); k.polyT([A0, B0, apex], [-o[0], -1, -o[2]]);
  }
  k.box(f, a, y - 0.22, 0, b, y, p, 15);
  k.use(M.brass); for (const s of [a + 0.1, b - 0.1]) k.post(f, s, p - 0.1, 0.04, 0, y, 8, 0.04, false);
  if (k.near) plaque(k, f, c, y + 0.25, 0.25, p - 0.3, 'crest');
}

// ---------- assembly ----------

const EAST: (Kind | null)[] = [null, 'library', 'polo', 'dining', 'lounge'];
const NORTHB = [0, 5.15, 10.15, 15.3, 20.6];

const CONTACT: HeroSurface = { mat: 'glass-clear', contact: [0.5, 0.3] };
function cafe(k: Kit, f: HeroFrame, s: number, v: number) {
  k.use(CONTACT); k.floor(f, s - 1.1, -2.0, s + 1.1, -0.5, FL + 0.015);
  setting(k, f, s, FL, -1.25, bistro(k, v), rattan(k), 2, Math.PI / 2 + k.rng.range(-0.1, 0.1), 0.66);
}

export function ground(k: Kit) {
  const faces = [SF, SE, E, NE, NF];
  if (k.far) {
    for (const f of faces) k.pane(f, 0, -0.3, f.len, SOFFIT, 0, { ...pane('restaurant', 5, 0.7), cell: [5.86, 4.2], litShare: 0.7, frame: [0.2, 0.1], frameColor: C.white, bars: [6, 1] });
    return;
  }
  // Beam under the corner canopy.
  k.use(M.white);
  for (const [f, s0, s1] of [[east(0, RET), 0, RET], [NE, 0, NE.len], [NF, 0, 20.6]] as [HeroFrame, number, number][]) k.box(f, s0, BEAM, -0.4, s1, CAN - 0.3, 0, k.near ? 35 : 33);
  if (k.near) { k.use(M.trim); for (const f of [east(0, RET), NE, shift(NF, 0, 0, 20.6)]) k.mould(f, 0, f.len, [[0, CAN - 0.52], [0.08, CAN - 0.49], [0.08, CAN - 0.42], [0, CAN - 0.4]]); }
  lightbox(k);
  k.sign(NF, 5.6, BEAM + 0.06, 14.8, BEAM + 0.33, 0.03, 'HOTEL MAXWELL RESERVE   ·   AUTOGRAPH COLLECTION', '#6a5a48', 0.3, 'sans');
  southEntrance(k);

  // Floor and soffit of the whole arcade.
  const walk = ring([NORTH, 20.6 + 4.9], [NORTH, 4.9], [0, 0], [LEN, 0], [SOUTH, 3.1], [SOUTH, ANNEX], [SOUTH - REC, ANNEX], [SOUTH - REC, 3.1 + 1], [LEN - 1, REC], [UJ, REC], [NORTH + REC, VJ], [NORTH + REC, 25.5]);
  k.use(floorMat); k.cap(walk, FL);
  k.use(M.soffit); k.cap(walk, SOFFIT, true);
  k.use(S('granite', '#9a948a', { wear: 0.4 })); for (const f of faces) k.rect(f, 0, -0.5, f.len, FL);
  // Solid end of the north face.
  k.use(M.white); k.rect(NF, 20.6, -0.5, NF.len, CAN - 0.8, 0.15); k.side(NF, 20.6, -REC, 0.15, -0.5, SOFFIT, -1);
  k.side(SF, 0, -REC, 0, -0.5, SOFFIT, 1);

  const ebays: [HeroFrame, number][] = Array.from({ length: 13 }, (_, i) => [east(bayU(i), i === 12 ? LEN : bayU(i + 1)), i]);
  if (!k.near) {
    const run = (f: HeroFrame, s0: number, s1: number, cell: number) => k.pane(f, s0, FL, s1, SOFFIT, -REC, { ...pane('restaurant', 9, 0.8), cell: [cell, 3.7], litShare: 0.8, frame: [0.15, 0.05], frameColor: C.white, bars: [6, 1] });
    run(shift(E, 0, -0.1), 0.5, LEN - 1, 5.86); run(shift(NF, 0, -0.1), 1, 20.6, 5); run(SF, 0, SF.len - 1, 4.2);
    k.use(M.white); k.rect(NE, 0.9, FL, NE.len - 0.9, SOFFIT, -REC - 0.4); k.rect(SE, 0, FL, SE.len, SOFFIT, -2.0);
    k.pane(NE, NE.len / 2 - 1, FL, NE.len / 2 + 1, FL + 2.7, -REC - 0.38, pane('lobby', 3, 1));
    for (let i = 0; i <= 12; i++) pier(k, E, LEN - bayU(i));
    for (const s of NORTHB.slice(1)) pier(k, NF, s);
    for (const s of [0.4, NE.len - 0.4]) pier(k, NE, s, 0.8);
    for (const s of [4.2, 8.4]) pier(k, SF, s);
    return;
  }
  // Subdivided floor and soffit where the lamps pool.
  const lit = (f: HeroFrame, s0: number, s1: number) => {
    k.use(floorMat); k.fineFloor(f, s0, -REC, s1, 0, FL + 0.005, false, 1.1);
    k.use(M.soffit); k.fineFloor(f, s0, -REC, s1, -0.4, SOFFIT - 0.005, true, 1.1);
  };
  lit(E, LEN - bayU(6), LEN - 1); lit(NF, 1, 20.6); lit(NE, 0.3, NE.len - 0.3);

  entrance(k);
  for (const s of [0.45, NE.len - 0.45]) pier(k, NE, s, 0.85);

  // Hall fronts.
  HALL_EO.forEach(([a, b], i) => { arcadeWall(k, HALL_E, i ? 4.7 : 0, i ? HALL_E.len : 4.7, a, b); front(k, HALL_E, a, b, pane('lobby', 1), true, i ? 0 : 0.15); });
  HALL_NO.forEach(([a, b], i) => { arcadeWall(k, HALL_N, i ? 4.2 : 0, i ? HALL_N.len : 4.2, a, b); front(k, HALL_N, a, b, pane('lobby', 1), true); });
  hang(k, HALL_E, 2.4); hang(k, HALL_E, 6.2, 0.8); hang(k, HALL_N, 2.1, 1.2, true); hang(k, HALL_N, 6.6, 1.2, true);
  topiary(k, HALL_E, 4.7, FL, -1.7); cafe(k, HALL_N, 6.6, 0); shrub(k, HALL_N, 4.2, FL, -1.8);

  // Cook Street.
  for (let i = 0; i <= 12; i++) pier(k, E, LEN - bayU(i), 0.5, i > 5);
  pier(k, E, 0.3, 0.5, true);
  for (const [f, i] of ebays) {
    if (!i) continue;
    const w = f.len, kind = EAST[i] ?? null, cheap = i > 6, r = new Rng(200 + i), a = 0.55, b = w - 0.55;
    const s0 = i === 12 ? 1.0 : 0, s1 = i === 1 ? w + 0.15 : w;
    arcadeWall(k, f, s0, s1, i === 12 ? 1.3 : a, b, cheap);
    front(k, f, i === 12 ? 1.3 : a, b, pane(r.pick(['restaurant', 'cafe', 'lobby'] as HeroRoom[]), 300 + i, +r.range(0.5, 0.95).toFixed(2), i > 7 ? 0.5 : 0.15), !!kind, kind === 'lounge' ? 0.3 : kind === 'dining' ? 0.12 : 0, cheap);
    if (kind) interior(k, f, a, b, kind, 50 + i);
    if (i <= 6) {
      hang(k, f, w * 0.3, 1.0); hang(k, f, w * 0.7, i <= 4 ? 0.8 : 0);
      if (i % 2) { cafe(k, f, w * 0.32, i % 4 === 1 ? 0 : 1); if (i !== 3) cafe(k, f, w * 0.7, 1); else topiary(k, f, w - 0.7, FL, -1.7); }
      else { topiary(k, f, 0.75, FL, -1.7, 0.95); cafe(k, f, w * 0.6, 0); }
    } else {
      // Lighter dressing down the far end of the street.
      hang(k, f, w * r.range(0.35, 0.65), i % 2 ? 0.9 : 0);
      if (i === 7 || i === 10) cafe(k, f, w * r.range(0.3, 0.7), i % 2);
      if (i === 8 || i === 11) topiary(k, f, i === 8 ? 0.8 : w - 0.8, FL, -1.7, 0.95);
      k.use(M.dark); for (let j = 1; j < 4; j++) k.bar(f, a + ((b - a) * j) / 4, FL, a + ((b - a) * j) / 4, HEAD, 0.08, -REC, -REC + 0.08);
    }
    if (i === 1) k.light(k.p(f, w / 2, 3.0, 1.0), GLOW, 1.6, 9, [f.n[0] * 0.4, -1, f.n[1] * 0.4], 1.1, true);
    if (i === 3 || i === 6 || i === 9) k.spill(k.p(f, w / 2, 2.8, 0.5), GLOW, 1.0, 8, [f.n[0] * 0.5, -1, f.n[1] * 0.5], 0.9);
  }
  // North arcade.
  for (const s of NORTHB.slice(1, 4)) pier(k, NF, s);
  pier(k, NF, 20.35);
  for (const j of [2, 3]) {
    const s0 = NORTHB[j], s1 = NORTHB[j + 1], a = s0 + 0.55, b = s1 - 0.55;
    arcadeWall(k, NF, j === 2 ? s0 - 0.15 : s0, s1, a, b);
    front(k, NF, a, b, pane('restaurant', 400 + j, 0.8, 0.2), j === 2);
    if (j === 2) interior(k, NF, a, b, 'wine', 60);
    hang(k, NF, s0 + 1.5, 1.2, true); hang(k, NF, s1 - 1.5, 0.9, true);
    if (j === 2) { cafe(k, NF, s0 + 1.7, 1); topiary(k, NF, s1 - 0.8, FL, -1.7); k.light(k.p(NF, 7, 3.0, 1.0), GLOW, 2.0, 10, [NF.n[0] * 0.4, -1, NF.n[1] * 0.4], 1.1, true); k.spill(k.p(NF, s0 + 2.5, 2.8, 0.5), GLOW, 1.1, 8, [NF.n[0] * 0.5, -1, NF.n[1] * 0.5], 0.9); }
    else cafe(k, NF, s0 + 2.8, 0);
  }
  // South arcade.
  const sw = (SF.len - 1) / 3;
  for (let j = 0; j < 3; j++) {
    const f = shift(SF, j * sw, 0, sw);
    arcadeWall(k, f, 0, sw, 0.5, sw - 0.5, true); front(k, f, 0.5, sw - 0.5, pane('restaurant', 500 + j, 0.7, 0.2), false, 0, true);
    pier(k, SF, j * sw + 0.25, 0.5, true);
    if (j === 1) k.light(k.p(f, sw / 2, 3.0, -1.2), C.warm, 0.8, 4.5, [0, -1, 0], 1.2);
  }
}
