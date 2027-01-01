// Ground floor of the podium: deep openings between stone piers, shopfronts and the corner lobby.
import type { Vec3 } from '../../../core/types';
import { LOCAL } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { art, C, lamp, M, paint, shopGlass, sunk } from './look';
import { across, contact, down, rnd, sconce } from './parts';
import { OPEN } from './plan';

export const FLR = 0.15;

export interface Bay {
  s0: number; s1: number;
  kind?: 'shop' | 'room' | 'lobby' | 'hoard' | 'wall' | 'ramp';
  room?: HeroRoom; sign?: string; depth?: number; lit?: number; deep?: number;
}

const inside = (tint: `#${string}`, o: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'plaster', tint, rough: 0.8, detail: 0.3, indoor: 0.75, ...o });

/** Pier between openings, with a lantern. */
function pier(k: Kit, f: HeroFrame, s0: number, s1: number, dep: number, rich: boolean) {
  if (s1 - s0 < 0.05) return;
  k.use(M.foot);
  if (k.near && rich) {
    k.bevel(f, s0, -1, -dep, s1, OPEN, 0, 0.08, 1);
    // Pair of raised fillets beside each edge, after the grooves on the real piers.
    if (s1 - s0 > 1.2) for (const x of [s0 + 0.16, s0 + 0.3, s1 - 0.36, s1 - 0.22]) k.box(f, x, 0.5, 0, x + 0.06, OPEN, 0.05, 13);
    k.use({ mat: 'granite', tint: '#6e665e', rough: 0.5, wear: 0.4, bounce: 0.3 }); k.box(f, s0 - 0.04, -1, -dep, s1 + 0.04, 0.5, 0.04, 29);
  } else k.box(f, s0, -1, -dep, s1, OPEN, 0, 13);
  const c = (s0 + s1) / 2;
  if (!rich || s1 - s0 < 1) return;
  sconce(k, f, c, 3.55);
}

/** Glazed screen with slim mullions, a transom and a pair of doors. */
function screen(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, door = true, fr: HeroSurface = M.dark) {
  if (!k.near) return;
  const n = Math.max(2, Math.round((s1 - s0) / 1.8)), p = (s1 - s0) / n, c = (s0 + s1) / 2;
  k.use(fr);
  for (let i = 1; i < n; i++) { const x = s0 + i * p; if (door && Math.abs(x - c) < 1.3) continue; k.bar(f, x, FLR, x, OPEN, 0.08, d, d + 0.12); }
  k.box(f, s0, 2.9, d, s1, 3.0, d + 0.12, 49); k.box(f, s0, FLR, d, s1, FLR + 0.12, d + 0.08, 17);
  k.box(f, s0, FLR, d, s0 + 0.08, OPEN, d + 0.12, 9); k.box(f, s1 - 0.08, FLR, d, s1, OPEN, d + 0.12, 5); k.box(f, s0, OPEN - 0.1, d, s1, OPEN, d + 0.12, 33);
  if (!door) return;
  for (const x of [c - 1.1, c, c + 1.1]) k.bar(f, x, FLR, x, 2.9, 0.1, d, d + 0.14);
  k.use(M.alu); for (const x of [c - 0.15, c + 0.15]) k.box(f, x - 0.02, 0.9, d + 0.14, x + 0.02, 1.9, d + 0.2, 61);
}

function table(k: Kit, f: HeroFrame, s: number, d: number, rot: number) {
  const m = k.mod('table', (q) => {
    const wood = inside('#8a6444', { mat: 'timber', rough: 0.5 }), seat = inside('#3e3a36', { mat: 'fabric' });
    q.use(wood); q.cyl(0, 0, 0.4, 0.72, 0.76, 10);
    q.use(M.dark); q.cyl(0, 0, 0.03, 0, 0.72, 5, 0.03, false); q.cyl(0, 0, 0.22, 0, 0.03, 8);
    for (const sg of [-1, 1]) {
      q.use(seat); q.box(LOCAL, sg * 0.65 - 0.2, 0.42, -0.2, sg * 0.65 + 0.2, 0.47, 0.2, 63);
      q.box(LOCAL, sg * 0.85 - 0.025, 0.47, -0.2, sg * 0.85 + 0.025, 0.85, 0.2, 63);
      q.use(M.dark); for (const [x, z] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) q.box(LOCAL, sg * 0.65 + x - 0.015, 0, z - 0.015, sg * 0.65 + x + 0.015, 0.42, z + 0.015, 13);
    }
  });
  k.place(m, f, s, FLR, d, rot); contact(k, f, s, d, 1.1, FLR, 0.45);
}

/** Shell of a modelled room behind clear glass. */
function shell(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, deep: number, wall: HeroSurface, floor: HeroSurface, ceil = 3.7) {
  const b = d - deep;
  k.use(floor); k.fineFloor(f, s0, b, s1, d, FLR, false, 1.2);
  k.use(inside('#d8d0c4')); k.fineFloor(f, s0, b, s1, d, ceil, true, 1.2);
  k.use(wall); k.fine(f, s0, FLR, s1, ceil, b, 1.0);
  const l = across(f, s0, b, deep, 1), r = across(f, s1, b, deep, -1);
  k.fine(l, 0, FLR, deep, ceil, 0, 1.2); k.fine(r, 0, FLR, deep, ceil, 0, 1.2);
  k.use(M.dark); k.rect(f, s0, ceil, s1, OPEN, d - 0.02);
  return b;
}

function pendant(k: Kit, f: HeroFrame, x: number, y: number, z: number, ceil: number) {
  const m = k.mod('pend', (q) => {
    q.use(lamp('#ffc27a', 2.2, '#e8d2a8')); q.cyl(0, 0, 0.2, 0, 0.22, 8, 0.06);
    q.use(M.dark); q.box(LOCAL, -0.01, 0.22, -0.01, 0.01, 1.4, 0.01, 13);
  });
  k.put(m, f, x, Math.min(y, ceil - 0.3), z);
}

/** Timber slats on a wall. */
function slats(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, tone: `#${string}` = '#8a6446') {
  k.use(inside('#3a2c22', { mat: 'timber' })); k.rect(f, s0, h0, s1, h1, d + 0.01);
  k.use(inside(tone, { mat: 'timber', rough: 0.5 }));
  for (let x = s0; x < s1 - 0.08; x += 0.16) k.box(f, x, h0, d, x + 0.09, h1, d + 0.07, 13);
}

function cafe(k: Kit, f: HeroFrame, s0: number, s1: number, d: number, tone: `#${string}`, deep = 7) {
  const r = rnd(), ceil = 3.7, b = shell(k, f, s0, s1, d, deep, inside(tone), inside('#8c7a68', { mat: 'timber', rough: 0.4 }), ceil), c = (s0 + s1) / 2, W = s1 - s0;
  // Counter with a slatted front, a display case and back shelving.
  const c0 = s0 + 0.6, c1 = s1 - 1.5, cd = b + Math.min(1.3, deep * 0.2);
  k.use(inside('#5a4232', { mat: 'timber', rough: 0.5 })); k.box(f, c0, FLR, cd, c1, 1.1, cd + 0.7, 12);
  slats(k, f, c0, c1, FLR, 1.1, cd + 0.68);
  k.use(inside('#d8d2c8', { mat: 'marble', rough: 0.3 })); k.box(f, c0 - 0.05, 1.1, cd - 0.05, c1 + 0.05, 1.15, cd + 0.8, 61);
  k.use(lamp('#ffc890', 1.0)); k.rect(f, c0, 1.02, c1, 1.07, cd + 0.77);
  k.use(inside('#9aa0a2', { mat: 'steel-brushed' })); k.box(f, c0 + 0.3, 1.15, cd + 0.15, c0 + 1.1, 1.6, cd + 0.6, 29);
  k.use(inside('#e8dcc0', { glow: 0.25, glowColor: '#ffd8a0' })); k.box(f, c1 - 1.6, 1.15, cd + 0.1, c1 - 0.2, 1.2, cd + 0.7, 29);
  for (let j = 0; j < 2; j++) {
    k.use(M.alu); k.box(f, c1 - 1.6, 1.45 + j * 0.3, cd + 0.1, c1 - 0.2, 1.47 + j * 0.3, cd + 0.7, 49);
    for (let x = c1 - 1.5; x < c1 - 0.3; x += 0.25) { k.use(inside(r.pick(['#c89a60', '#8a5a3a', '#e0c8a0', '#b06a50'] as const))); k.box(f, x, 1.2 + j * 0.27, cd + 0.3, x + 0.15, 1.3 + j * 0.27, cd + 0.5, 29); }
  }
  k.use({ mat: 'glass-clear', tint: '#b8c0c0' }); k.rect(f, c1 - 1.6, 1.2, c1 - 0.2, 1.77, cd + 0.7);
  for (let j = 0; j < 2; j++) {
    const y = 1.55 + j * 0.45;
    k.use(inside('#6a4c36', { mat: 'timber' })); k.box(f, c0, y, b, c1, y + 0.04, b + 0.3, 61);
    k.use(lamp('#ffc890', 1.2)); k.floor(f, c0, b + 0.1, c1, b + 0.16, y - 0.01, true);
    for (let x = c0 + 0.1; x < c1 - 0.2; x += r.range(0.16, 0.3)) {
      k.use(inside(r.pick(['#b89a70', '#7a5a48', '#d8d0c0', '#6a7a60', '#a05848'] as const))); k.box(f, x, y + 0.04, b + 0.08, x + 0.12, y + r.range(0.18, 0.34), b + 0.22, 29);
    }
  }
  k.use(art('menu', { indoor: 0.8, glow: 0.6, glowColor: '#fff0d8', fill: 0.3 })); k.rect(f, (c0 + c1) / 2 - 1.5, 2.55, (c0 + c1) / 2 + 1.5, 3.3, b + 0.05);
  // Slatted side wall and a banquette along it.
  const side = across(f, s0, b, deep, 1);
  slats(k, side, 0.3, Math.min(deep - 0.3, 3.6), FLR, ceil, 0);
  k.use(inside(r.pick(['#7a4a3a', '#4a5e50', '#6a5a48'] as const), { mat: 'fabric' }));
  k.box(side, 0.4, FLR, 0.08, Math.min(deep - 0.4, 3.4), 0.6, 0.6, 29); k.box(side, 0.4, 0.6, 0.08, Math.min(deep - 0.4, 3.4), 1.2, 0.22, 29);
  // Ceiling baffles.
  k.use(inside('#7a5a40', { mat: 'timber' }));
  for (let z = d - 0.6; z > b + 0.3; z -= 0.9) k.box(f, s0 + 0.3, ceil - 0.25, z - 0.04, s1 - 0.3, ceil, z + 0.04, 35);
  for (let i = 0; i < 3; i++) {
    const x = c0 + 0.6 + ((c1 - c0 - 1.2) * i) / 2;
    pendant(k, f, x, 2.35, cd + 0.4, ceil);
    if (i !== 1) k.light(k.p(f, x, 2.2, cd + 0.8), '#ffc890', 1.5, 6);
  }
  const seats: [number, number][] = deep > 5 ? [[s0 + 1.5, d - 1.3], [s1 - 1.3, d - 1.5], [s0 + 1.5, d - 3.0], [s1 - 1.5, d - 3.4]] : [[s0 + 1.5, d - 1.0], [s1 - 1.3, d - 1.1]];
  seats.forEach(([x, z], i) => { table(k, f, x, z, r.range(-0.3, 0.3) + (i % 2 ? 0.2 : 1.57)); pendant(k, f, x, 2.5, z, ceil); });
  k.light(k.p(f, c - W * 0.2, 3.2, d - 1.6), '#ffd0a0', 1.3, 7, [0, -1, 0], 1.2);
  k.light(k.p(f, c + W * 0.2, 3.2, d - 1.6), '#ffd0a0', 1.3, 7, [0, -1, 0], 1.2);
}

function lobby(k: Kit, f: HeroFrame, s0: number, s1: number, d: number) {
  const ceil = 3.9, b = shell(k, f, s0, s1, d, 6.5, inside('#6e6a66', { mat: 'granite', rough: 0.5, indoor: 0.5 }), inside('#6a6864', { mat: 'granite-polished', rough: 0.25, indoor: 0.5 }), ceil), c = (s0 + s1) / 2;
  // Frosted lower glazing.
  k.use({ mat: 'glass-clear', tint: '#7f96a0', frost: 0.6 }); k.rect(f, s0, FLR, c - 1.4, 1.25, d - 0.03); k.rect(f, c + 1.4, FLR, s1, 1.25, d - 0.03);
  // Slatted feature wall with a small screen, a reception desk and lift doors.
  slats(k, f, c - 2.6, c + 2.6, FLR, ceil, b, '#6e5a48');
  k.use(art('screen', { indoor: 0.8, glow: 0.35, glowColor: '#b8c8ff', fill: 0.35 })); k.rect(f, c - 1.8, 1.7, c + 1.8, 3.1, b + 0.12);
  for (const x of [s0 + 1.2, s1 - 1.2]) {
    k.use(inside('#8a8c8e', { mat: 'steel-brushed', rough: 0.35 })); k.box(f, x - 0.7, FLR, b, x + 0.7, 2.7, b + 0.06, 29);
    k.use(M.dark); k.box(f, x - 0.015, FLR, b, x + 0.015, 2.7, b + 0.08, 13);
    k.use(lamp('#ffe0b8', 1.2)); k.rect(f, x - 0.15, 2.85, x + 0.15, 2.95, b + 0.03);
  }
  k.use(inside('#d0ccc4', { mat: 'marble', rough: 0.3 })); k.box(f, c - 1.6, FLR, b + 1.4, c + 1.6, 1.15, b + 2.1, 29);
  k.use(lamp('#ffd8a8', 1.0)); k.rect(f, c - 1.5, FLR + 0.05, c + 1.5, FLR + 0.1, b + 2.12);
  // Speed gates.
  for (const x of [c - 2.4, c - 1.2, c, c + 1.2, c + 2.4]) {
    k.use(inside('#a0a2a4', { mat: 'steel-brushed', rough: 0.35 })); k.box(f, x - 0.1, FLR, d - 3.2, x + 0.1, 1.15, d - 2.0, 31);
    k.use(lamp('#80e0a0', 1.0)); k.rect(f, x - 0.05, 0.95, x + 0.05, 1.05, d - 1.99);
  }
  // Two inner columns.
  for (const x of [s0 + 1.3, s1 - 1.3]) { k.use(inside('#9a948a', { mat: 'marble', rough: 0.3, indoor: 0.55 })); k.box(f, x - 0.3, FLR, d - 4.0, x + 0.3, ceil, d - 3.4, 15); }
  // Coffered ceiling with linear lights.
  k.use(inside('#a8a298', { indoor: 0.5 }));
  for (let z = d - 0.6; z > b + 0.5; z -= 2) k.box(f, s0, ceil - 0.3, z - 0.12, s1, ceil, z + 0.12, 35);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const x = s0 + ((s1 - s0) * (i + 0.5)) / 3, z = d - 1.6 - j * 2;
    k.use(lamp('#fff0dc', 1.8)); k.floor(f, x - 0.7, z - 0.07, x + 0.7, z + 0.07, ceil - 0.01, true);
    if ((i + j) % 2 === 0) k.light(k.p(f, x, 3.4, z), '#ffe8cc', 0.9, 6, [0, -1, 0], 1.1);
  }
  k.light(k.p(f, c, 3.4, b + 1.2), '#ffd8a8', 1.2, 6);
  // White portal around the doors.
  k.use(paint('#cfd0cc', { bounce: 0.6 }));
  k.box(f, c - 1.45, FLR, d - 0.1, c - 1.15, 2.8, d + 0.2, 29); k.box(f, c + 1.15, FLR, d - 0.1, c + 1.45, 2.8, d + 0.2, 29); k.box(f, c - 1.45, 2.6, d - 0.1, c + 1.45, 2.95, d + 0.21, 61);
}

function bay(k: Kit, f: HeroFrame, o: Bay, dep: number, i: number, rich: boolean) {
  const { s0, s1 } = o, kind = o.kind ?? 'shop', d = -(o.depth ?? dep), c = (s0 + s1) / 2, r = rnd();
  const room = o.room ?? r.pick(['cafe', 'shop', 'restaurant', 'shop'] as HeroRoom[]);
  const lit = o.lit ?? (kind === 'lobby' ? 0.5 : r.range(0.45, 0.75));
  const w = shopGlass(r.int(1, 9000), lit, { room: kind === 'lobby' || kind === 'hoard' ? 'lobby' : room, kelvin: kind === 'lobby' ? 4500 : r.pick([2800, 3000, 3400]) });
  if (k.far) { if (kind === 'wall' || kind === 'ramp') { k.use(M.void); k.rect(f, s0, 0, s1, OPEN, 0.05); } else k.pane(f, s0, 0, s1, OPEN, 0.05, w); return; }
  k.use(M.soffit); k.floor(f, s0, d, s1, 0, OPEN, true);
  k.use(M.pave); k.floor(f, s0, d, s1, 0, FLR);
  if (k.near && rich && d < -1.5) {
    // Downstand beam at the face of the arcade.
    k.use(sunk(M.trim, 0.8)); k.box(f, s0, OPEN - 0.3, -0.5, s1, OPEN, 0, 35);
  }
  if (d < -dep - 0.01) { k.use(M.inner); k.side(f, s0, d, -dep, FLR, OPEN, 1); k.side(f, s1, d, -dep, FLR, OPEN, -1); }
  if (kind === 'wall') {
    k.use(M.inner); k.rect(f, s0, FLR, s1, OPEN, d);
    if (k.near) { k.use(paint('#8a847c', { bounce: 0.5 })); k.rect(f, c - 0.9, FLR, c + 0.9, 2.6, d + 0.02); k.use(M.dark); k.box(f, c - 0.02, FLR, d, c + 0.02, 2.6, d + 0.04, 13); }
  } else if (kind === 'ramp') {
    k.use(M.void); k.rect(f, s0, -1, s1, OPEN, d);
    k.use(art('carpark', { glow: 0.5, glowColor: '#8098ff' })); k.rect(f, s0 + 0.3, OPEN - 0.75, s1 - 0.3, OPEN - 0.05, -0.3);
    k.use(art('hazard')); k.rect(f, s0 + 0.5, OPEN - 1.1, s1 - 0.5, OPEN - 0.8, -0.3);
  } else if (k.near && (kind === 'room' || kind === 'lobby' || kind === 'hoard')) {
    if (kind === 'room') cafe(k, f, s0, s1, d, r.pick(['#c8b49a', '#b8a890', '#a8b0a0'] as const), o.deep);
    else if (kind === 'lobby') lobby(k, f, s0, s1, d);
    else {
      const b = shell(k, f, s0, s1, d, 3, inside('#8a847c'), inside('#8c8074', { mat: 'tile' }), 3.9);
      k.use(art('hoard', { indoor: 0.7, glow: 0.35, glowColor: '#ffb0a0', fill: 0.3 })); k.rect(f, s0 + 0.2, 0.8, s1 - 0.2, 3.4, b + 0.05);
      k.light(k.p(f, c, 3.5, d - 1), '#ffe0c0', 1.0, 7, [0, -0.5, 0].map((v, j) => (j === 1 ? v : -f.n[j / 2])) as Vec3, 1.3);
    }
    k.use(M.glass); k.rect(f, s0, FLR, s1, OPEN, d);
  } else k.pane(f, s0, FLR, s1, OPEN, d, k.near ? w : { ...w, bars: [4, 1], frameColor: '#3a3a3a' });
  if (kind !== 'wall' && kind !== 'ramp') {
    screen(k, f, s0, s1, d, kind !== 'hoard', kind === 'lobby' ? M.alu : M.dark);
    if (o.sign) {
      if (k.near) { k.use(M.dark); k.box(f, c - 1.6, 3.12, d, c + 1.6, 3.72, d + 0.2, 60); }
      k.use(art(o.sign, { glow: 0.7, glowColor: '#fff0dc', fill: 0.2 })); k.rect(f, c - 1.6, 3.12, c + 1.6, 3.72, d + 0.2);
    }
  }
  if (k.near && rich) {
    const n = Math.max(2, Math.round((s1 - s0) / 2.2));
    for (let j = 0; j < n; j++) down(k, f, s0 + ((s1 - s0) * (j + 0.5)) / n, OPEN, d / 2);
    k.light(k.p(f, c, OPEN - 0.6, d / 2), C.warm, 0.5, 5, [0, -1, 0], 0.9);
    if (i % 2 === 0 && kind !== 'lobby') k.spill(k.p(f, c, 2.6, -0.6), C.warm, 0.8, 8, [f.n[0] * 0.6, -1, f.n[1] * 0.6], 0.9);
  }
}

/** Ground storey of one face. */
export function storey(k: Kit, f: HeroFrame, bays: Bay[], o: { dep?: number; rich?: boolean; apron?: number } = {}) {
  const dep = o.dep ?? 2.6, rich = o.rich ?? true;
  if (k.far) { k.use(M.foot); k.rect(f, 0, -1, f.len, OPEN); for (const b of bays) bay(k, f, b, dep, 0, false); return; }
  let x = 0;
  bays.forEach((b, i) => { pier(k, f, x, b.s0, dep, rich); bay(k, f, b, dep, i, rich); x = b.s1; });
  pier(k, f, x, f.len, dep, rich);
  const ap = o.apron ?? 1.2;
  if (ap > 0) { k.use(M.pave); k.box(f, 0, -1, 0, f.len, FLR, ap, 29); }
}
