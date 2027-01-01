// Assembly of the podium: the rounded end on Upper Hokien Street, the New Bridge Road front, the lower wing and the rear lane.
import type { HeroFrame, HeroRoom } from '../../api';
import { END_BAYS, endBay, endPier } from './end';
import { forecourt } from './forecourt';
import { gate } from './gate';
import { bay, pergola, picture, pier } from './facade';
import type { Bay } from './facade';
import { BACK, drive, room, shop, walk } from './ground';
import type { Room, Taper } from './ground';
import { F, Q } from './kit';
import type { Hole, Kit } from './kit';
import * as L from './look';
import { ARC, BEAM, CLAD, DECK, FIN, FRONT, FRONT_D, FRONT_END, LOW, LOWER, REAR, SIDE, SOF, TALL, TOP, WEST, WEST_D, WING, WING_END, WING_D, between, corner, face, ring } from './plan';

type Ground = HeroRoom | Room | 'drive' | 'screen';

function ground(k: Kit, f: HeroFrame, a: number, b: number, g: Ground, seed: number, d = BACK, depth = 8, taper: Taper = [0, 0]) {
  if (g === 'screen') return; // built with the forecourt
  if (g === 'drive') { drive(k, f, a + 0.5, b - 0.5); return; }
  walk(k, f, a, b, d);
  if (g === 'food' || g === 'lobby' || g === 'store') room(k, f, a + 0.6, b - 0.6, d, depth, g, seed, undefined, taper);
  else shop(k, f, a, b, g, seed, d);
}

const ARCF = ARC.slice(1).map((p, i) => between(ARC[i], p));
/** Half the turn at each joint of the curve. */
const lean = (i: number) => (i <= 0 || i >= ARCF.length ? 0.1 : Math.tan(Math.acos(Math.min(1, ARCF[i - 1].t[0] * ARCF[i].t[0] + ARCF[i - 1].t[1] * ARCF[i].t[1])) / 2));
export const ENTRY = ARCF[4];

// The first five bays stand over the drum and the screened frontage.
const ARC_BAYS: [Bay, Ground][] = [
  // the first five bays are built by end.ts
  [{}, 'screen'], [{}, 'screen'], [{}, 'screen'], [{}, 'screen'], [{}, 'screen'],
  [{ kind: 'hidden', sign: 'kfc', lit: 0.5, room: 'restaurant', look: ['mix'] }, 'food'],
  [{ kind: 'hidden', sign: 'pet', lit: 0.4, room: 'shop', look: ['dark2'] }, 'store'],
  [{ kind: 'hidden', sign: 'hans', lit: 0.45, room: 'cafe', look: ['dark'] }, 'cafe'],
];

/** One billboard folded across the three shop bays on mitred corners. */
function billboard(k: Kit, fs: HeroFrame[]) {
  const h0 = CLAD + 0.5, h1 = BEAM + 0.8, d = 0.95, last = fs[fs.length - 1];
  const pts = [Q(fs[0], 0.7, d), ...fs.slice(1).map((f, i) => Q(corner(fs[i], f), 0, d * 1.05)), Q(last, last.len - 0.7, d)];
  const segs = pts.slice(1).map((p, i) => F(pts[i], p)), total = segs.reduce((t, f) => t + f.len, 0);
  let u = 0;
  for (const f of segs) {
    if (k.far) k.use(L.paint('#6a5c9c', { glow: 0.25, glowColor: '#8070c0' })).rect(f, 0, h0, f.len, h1, 0);
    else {
      k.use(L.paint('#9a8868', { metal: 0.3 })).box(f, -0.05, h0 - 0.3, -0.7, f.len + 0.05, h1 + 0.3, -0.03, 51);
      k.use(L.lit('board', 0.7)).mrect(f, 0, h0, f.len, h1, 0, [-u, h0, total - u, h1]);
      if (k.near) {
        k.use(L.paint('#b09c74', { metal: 0.3, rough: 0.4 }));
        k.box(f, -0.05, h1, -0.1, f.len + 0.05, h1 + 0.3, 0.08, 49); k.box(f, -0.05, h0 - 0.3, -0.1, f.len + 0.05, h0, 0.08, 49);
      }
    }
    u += f.len;
  }
  if (k.near) {
    k.use(L.paint('#b09c74', { metal: 0.3, rough: 0.4 }));
    k.box(segs[0], -0.25, h0 - 0.3, -0.7, 0, h1 + 0.3, 0.08, 63);
    const e = segs[segs.length - 1]; k.box(e, e.len, h0 - 0.3, -0.7, e.len + 0.25, h1 + 0.3, 0.08, 63);
  }
}

/** Free-standing "ChinaTown Point" lettering on the roof. */
function roofSign(k: Kit, f: HeroFrame, c: number, y: number, d: number, sc = 1) {
  if (k.far) return;
  const w = 15 * sc, h = 2.8 * sc;
  k.use(L.FRAME);
  k.box(f, c - w / 2, y - 0.3, d - 0.3, c + w / 2, y - 0.15, d - 0.15, 51);
  for (const x of [-0.4, -0.13, 0.13, 0.4]) k.box(f, c + x * w - 0.08, DECK - 0.5, d - 0.3, c + x * w + 0.08, y + h * 0.6, d - 0.15, 15);
  k.sign(f, c - w / 2, y, c + w / 2, y + h, d, 'ChinaTown', '#e0b060', 1.0);
  k.sign(f, c, y - h - 0.1, c + w / 2, y - 0.1, d + 0.02, 'Point', '#c83a34', 1.0);
}

function arc(k: Kit) {
  ARC_BAYS.forEach(([o, g], i) => {
    const f = ARCF[i];
    if (i < END_BAYS) endBay(k, i); else bay(k, f, 0, f.len, o, 10 + i);
    ground(k, f, 0, f.len, g, 10 + i, -1.6, 6.5, [lean(i), lean(i + 1)]);
    pergola(k, f, 0, f.len);
    if (i <= END_BAYS) endPier(k, i); else pier(k, corner(ARCF[i - 1], f), 0, false, CLAD + 0.2);
  });
  billboard(k, ARCF.slice(5));
  const sf = F(Q(ARCF[5], 2, -1.5), Q(ARCF[7], ARCF[7].len - 1, -1.5));
  roofSign(k, sf, sf.len / 2, FIN + 2.6, 0);
}

const FRONT_BAYS: [Bay, Ground][] = [
  [{ sign: 'fp', head: 'tongue', room: 'restaurant', lit: 0.45 }, 'shop'],
  [{ sign: 'hockhua', lit: 0.3 }, 'shop'],
  [{ sign: 'toast', lit: 0 }, 'cafe'],
  [{ sign: 'nanban', head: 'nanban2', lit: 0.35 }, 'drive'],
  [{ sign: 'fp', lit: 0.3 }, 'lobby'],
  [{ kind: 'glass', head: 'bk', lit: 0.5, room: 'restaurant' }, 'restaurant'],
  [{ kind: 'glass', head: 'sushiro', lit: 0.5, room: 'restaurant' }, 'restaurant'],
];

function run(k: Kit, f: HeroFrame, bays: [Bay, Ground][], seed: number, low = false, first = true) {
  const w = f.len / bays.length;
  bays.forEach(([o, g], i) => {
    const a = i * w;
    bay(k, f, a, a + w, low ? { ...o, kind: 'low' } : o, seed + i); ground(k, f, a, a + w, g, seed + i); pergola(k, f, a, a + w, low);
    if (i || first) pier(k, f, a, low);
  });
  pier(k, f, f.len, low);
  return w;
}

function front(k: Kit) {
  const w = run(k, FRONT, FRONT_BAYS, 30);
  const c = 4.5 * w, hw = w / 2 - 1.1, d = k.near ? -0.6 : 0.2;
  picture(k, FRONT, 'fp', '#283e80', c - hw, 23.2, c + hw, 25.0, d, 0.5);
  picture(k, FRONT, 'hawkers', '#be2c30', c - hw, 20.2, c + hw, 22.5, d, 0.5);
  picture(k, FRONT, 'library', '#eae8e4', c - hw, 17.4, c + hw, 19.5, d, 0.2);
  // return wall where the lower wing steps forward
  const ret = face(FRONT_END, FRONT_D, FRONT_END, WING_D);
  k.use(L.BEAM).rect(ret, 0, SOF, ret.len, LOW);
  k.use(L.DARKSTONE).rect(ret, 0, -0.3, ret.len, SOF, k.far ? 0 : -0.3);
  k.use(L.BEAM).rect(face(FRONT_END, -50, FRONT_END, FRONT_D), 0, LOW - 1, 5, TOP);
  k.use(L.BEAM).rect(face(FRONT_END, -50, 0, -50), 0, LOW - 1, FRONT_END, TOP);
  k.rect(face(0, -50, 0, -2.5), 0, LOW - 1, 47.5, TOP);
  run(k, WING, [
    [{ sign: 'wuwang', lit: 0.45, room: 'restaurant' }, 'restaurant'],
    [{ sign: 'dtf', lit: 0.45, room: 'restaurant' }, 'restaurant'],
    [{ lit: 0.2 }, 'lobby'],
    [{ sign: 'songfa', lit: 0.4, room: 'restaurant' }, 'restaurant'],
    [{ sign: 'mcd', lit: 0.3 }, 'cafe'],
  ], 50, true);
}

function side(k: Kit) {
  const f = { ...SIDE, len: 24 };
  run(k, f, [
    [{ sign: 'singtel', lit: 0.3 }, 'shop'],
    [{ head: 'travel', lit: 0.35 }, 'lobby'],
    [{ sign: 'icbc', lit: 0.2, room: 'office' }, 'office'],
  ], 70, true);
  // open undercroft at the lane end
  const a = 24, b = SIDE.len;
  k.use(L.BEAM).box(f, a, 12, -0.8, b, LOW, 0.1, 61);
  if (k.far) { k.use(L.SHADE).rect(f, a, 0, b, 12, -0.3); return; }
  k.use(L.CEIL).flat(f, a, b, -8, 0, 12, true);
  k.use(L.STONE_FOOT); k.jamb(f, a, 0, 12, -8, 0, 1); k.jamb(f, b, 0, 12, -8, 0, -1);
  k.rect(f, a, SOF, b, 12, -8);
  k.use(L.PAVE).flat(f, a, b, -8, 0.3, 0.12);
  shop(k, f, a, b, 'lobby', 79, -8);
  if (k.near) { k.use(L.CLEAR).rect(f, a, 5.4, b, 6.5, -3); k.use(L.BAND).box(f, a, SOF, -8, b, 5.4, -3, 49); }
}

/** Rear wall on the service lane: checker cladding with rows of narrow punched openings. */
function rear(k: Kit) {
  const rows = [8.6, 12.2, 15.8, 19.4, 23.0];
  for (let i = 0; i + 1 < REAR.length; i++) {
    const f = between(REAR[i], REAR[i + 1]), top = i === 0 ? LOW : TOP, rich = i >= 2, seen = i >= 3;
    const wall = k.far ? L.CLAD_FAR : L.tile('rear', { tint: L.CLADC, age: 0.3 });
    k.use(k.near ? L.pht('render', '#9c948c', { mat: 'concrete' }) : L.paint('#9c948c')).rect(f, 0, -0.3, f.len, 5.5);
    if (f.len < 10) { k.use(wall).rect(f, 0, 5.5, f.len, top); continue; }
    const ys = rows.filter((y) => y + 2.6 < top);
    if (!k.near && !(seen && !k.far)) {
      k.use(wall).rect(f, 0, 5.5, f.len, 8);
      k.pane(f, 0, 8, f.len, ys[ys.length - 1] + 3.4, 0, { room: 'dark', tint: '#2a2a2c', lit: 0.3, kelvin: 4000, cell: [2.4, 3.6], litShare: 0.15, frame: [0.65, 0.45], frameColor: L.CLADC, seed: i });
      k.use(wall).rect(f, 0, ys[ys.length - 1] + 3.4, f.len, top);
      continue;
    }
    // the stretch nearest the lane mouth is clad in long strips without openings
    const holes: Hole[] = [], groups = Math.round(f.len / 9.6), gw = f.len / groups, open = i === 4 ? groups - 1 : groups;
    const glazed: Hole | null = i === 4 ? [gw * 1 + 0.8, 6.2, gw * 2 - 0.8, 11.2] : null;
    for (let g = 0; g < open; g++) for (const y of ys) {
      if (glazed && g === 1 && y < 12) continue;
      for (let j = 0; j < 3; j++) { const x = g * gw + (gw * (j + 0.5)) / 3; holes.push([x - 0.45, y + 0.2, x + 0.45, y + 2.1]); }
    }
    k.use(wall).wall(f, 0, 5.5, f.len, top, 0, glazed ? [...holes, glazed] : holes);
    if (!k.near) {
      // one dark backing behind every opening keeps LOD1 light
      k.use(L.DARK).rect(f, 0, 8, open * gw, ys[ys.length - 1] + 3, -0.5);
      if (glazed) k.pane(f, glazed[0], glazed[1], glazed[2], glazed[3], -0.3, L.glass(88, 0.25, { room: 'office', bars: [5, 1], frameColor: '#3a3e42' }));
      continue;
    }
    holes.forEach(([x0, y0, x1, y1], n) => {
      k.use(L.CHEEK).reveal(f, x0, y0, x1, y1, -0.6, 0);
      k.use(L.TRIM).box(f, x0 - 0.05, y0 - 0.08, 0, x1 + 0.05, y0, 0.1, seen ? 29 : 17);
      if ((n * 7) % 9 === 0) k.pane(f, x0, y0, x1, y1, -0.6, { room: 'plant', tint: '#3a3a3a', lit: 0.3, kelvin: 4200, seed: n, depth: 4 });
      else k.use(L.DARK).rect(f, x0, y0, x1, y1, -0.6);
      k.use(L.FRAME).box(f, x0, y0 + 0.9, -0.3, x1, y0 + 0.96, -0.24, seen ? 49 : 1);
    });
    if (glazed) {
      const [x0, y0, x1, y1] = glazed;
      k.use(L.CHEEK).reveal(f, x0, y0, x1, y1, -0.4, 0);
      k.pane(f, x0, y0, x1, y1, -0.4, L.glass(88, 0.25, { room: 'office', tint: '#4e6a6a', bars: [5, 1], frameColor: '#3a3e42' }));
    }
    k.use(L.BAND);
    k.box(f, 0, top - 0.4, 0, f.len, top, 0.3, 61);
    if (!rich) continue;
    // service doors, roller shutters and a canopy
    for (let g = 0; g < groups; g++) {
      const x = g * gw + gw / 2;
      k.use(L.ph('service', '#8e8a84', { bounce: 0.35 })).rect(f, x - gw / 2 + 0.3, 0, x + gw / 2 - 0.3, 5.0, 0.03);
      k.use(L.LAMP).box(f, x - 0.3, 5.1, 0, x + 0.3, 5.2, 0.15, 61);
    }
    k.use(L.STEEL); for (let g = 1; g < groups; g += i === 4 ? 1 : 2) k.box(f, g * gw + 0.4, 0, 0.05, g * gw + 0.55, top - 0.4, 0.2, 13);
  }
}

function roofs(k: Kit) {
  k.use(L.ROOF).cap(ring(TALL), DECK); k.cap(ring([...LOWER.slice(0, 5), [WING_END + 1, WING_D + 2.5], [-27.5, -41.5], [WEST + 2.5, WEST_D + 1]]), LOW - 0.6);
  if (k.far) return;
  k.use(L.PLANT);
  for (const [s, d, w, l] of [[55, -30, 10, 8], [66, -18, 6, 6], [10, -40, 6, 5], [52, -42, 8, 5]]) k.prism(ring([[s, d + l], [s + w, d + l], [s + w, d], [s, d]]), DECK, DECK + 2.6);
  k.prism(ring([[-30, -20], [-15, -20], [-15, -35], [-30, -35]]), LOW - 0.6, LOW + 2);
}

export function podium(k: Kit) {
  arc(k); forecourt(k); front(k); gate(k); side(k); rear(k); roofs(k);
}
