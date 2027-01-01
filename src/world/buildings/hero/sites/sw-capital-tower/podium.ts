// Grey granite podium along Cecil Street and Robinson Road: shopfronts, car park entry, louvre drum and inset bays.
import type { Hex } from '../../../core/types';
import type { HeroRoom, HeroSurface } from '../../api';
import { ALL, DN, F, FR, LOOK, LT, M, OUT, P, P3, POD, RT, S_, UP, art, cub, face, hash, lit, seedOf, span, uvq, wall } from './kit';
import type { K, Wall } from './kit';
import { insetBay } from './parts';
import { GAIN, REGIONS } from './regions';

const FL = 0.12, PIER = 0.65, POST = 0.5, LAST = POD.n - 1;
type Side = 'e' | 'w';
interface Shop { img: string; sign?: string; room: HeroRoom; c: Hex; g?: number; k?: number }
type Bay = Shop | 'drive' | 'wall' | 'service' | 'dark';

const WARM: Hex = '#ffe6cc', NEUT: Hex = '#fff2e6', COOL: Hex = '#eef2f6';
const BAYS: Record<Side, Bay[]> = {
  w: ['drive', 'drive', 'wall', 'service',
    { img: 'shop', sign: 'sDent', room: 'shop', c: COOL, g: 0.9, k: 4800 },
    { img: 'cafe', sign: 'sBean', room: 'cafe', c: '#ffeccc', g: 1.1, k: 3800 },
    { img: 'cafe2', room: 'cafe', c: NEUT, g: 0.9, k: 4000 },
    { img: 'dine', sign: 'sHath', room: 'restaurant', c: WARM, k: 3000 },
    { img: 'dine2', room: 'restaurant', c: WARM, g: 0.7, k: 3000 }],
  e: ['dark', 'wall',
    { img: 'cafe2', sign: 'sSalad', room: 'cafe', c: NEUT, k: 4000 },
    { img: 'cafe', room: 'cafe', c: NEUT, k: 4000 },
    { img: 'shop', room: 'shop', c: NEUT, g: 0.8, k: 4000 },
    { img: 'dine2', sign: 'sClub', room: 'restaurant', c: WARM, k: 3000 },
    { img: 'cafe', sign: 'sHive', room: 'cafe', c: WARM, k: 3200 },
    { img: 'cafe2', sign: 'sCafe', room: 'cafe', c: WARM, k: 3400 },
    { img: 'dine', sign: 'sEn', room: 'restaurant', c: WARM, k: 3000 }],
};
const bz = (i: number) => POD.z0 + i * POD.bay;

/** Lit recess behind clear glass. */
export function recess(w: Wall, u0: number, u1: number, y0: number, y1: number, front: number, depth: number, img: string, g: number, c: Hex, glass: HeroSurface | null = M.clear, side = 'iwall') {
  const back = front - depth, ind = { indoor: 0.4 };
  w.q(lit(img, g, c, ind), u0, u1, y0, y1, back);
  const sw = lit(side, g * 0.85, c, ind);
  w.e(sw, u0, y0, y1, back, front, 1); w.e(sw, u1, y0, y1, back, front, -1);
  w.h(lit('ifloor', g * 0.7, c, ind), u0, u1, y0, back, front);
  w.h(lit('iceil', g, c, ind), u0, u1, y1, back, front, true);
  if (glass) w.q(glass, u0, u1, y0, y1, front);
}

function frame(w: Wall, u0: number, u1: number, y0: number, y1: number, o: number, door: number, s: HeroSurface = M.mullD) {
  const n = Math.max(2, Math.round((u1 - u0) / 1.7));
  for (let i = 0; i <= n; i++) { const u = u0 + ((u1 - u0) * i) / n; w.box(s, u - 0.04, u + 0.04, y0, y1, o - 0.06, o + 0.07, FR | LT | RT); }
  for (const y of [y0 + 0.06, y0 + 2.9, y1 - 0.05]) w.box(s, u0, u1, y - 0.05, y + 0.05, o - 0.05, o + 0.06, FR | UP | DN);
  for (const q of [-0.14, 0.14]) w.box(M.steel, door + q - 0.02, door + q + 0.02, y0 + 0.8, y0 + 1.7, o + 0.08, o + 0.12, FR | LT | RT);
}

/** Shopfront in an opening. */
export function shopfront(w: Wall, u0: number, u1: number, o: number, top: number, s: Shop, depth = 2.0) {
  const lod = w.k.lod, head = top - 0.5, m = (u0 + u1) / 2, g = LOOK.shop * (s.g ?? 1);
  const room = { room: s.room, tint: '#5a5e60' as Hex, lit: Math.min(1, 0.55 * g), kelvin: s.k ?? 3400, reflect: 0.3, photo: 'shop', depth: 6 };
  if (lod === 2) { w.pane(u0, u1, 0, top, o, room); return; }
  w.box(M.fascia, u0, u1, head, top, o - 0.2, o + 0.25, FR | DN);
  if (s.sign) { const hw = Math.min(1.0, (u1 - u0) / 2 - 0.3); w.q(lit(s.sign, s.sign === 'sDent' ? 0.45 : 0.9, '#fff4e8'), m - hw, m + hw, head + 0.06, top - 0.06, o + 0.28); }
  if (lod || LOOK.mapped || !depth) { w.pane(u0, u1, FL, head, o, room); if (!lod) frame(w, u0, u1, FL, head, o, m); }
  else {
    recess(w, u0, u1, FL, head, o, depth, s.img, g, s.c);
    frame(w, u0, u1, FL, head, o, m);
    // a few silhouettes in front of the backdrop give parallax
    const dk = S_('timber', '#3a2c24', { indoor: 0.5 });
    for (const q of [-1, 1]) {
      const u = m + q * (u1 - u0) * 0.3;
      w.box(dk, u - 0.45, u + 0.45, FL + 0.72, FL + 0.78, o - 0.9, o - 0.4, ALL);
      w.box(dk, u - 0.05, u + 0.05, FL, FL + 0.72, o - 0.7, o - 0.6, FR | LT | RT);
      w.box(M.lamp, u - 0.1, u + 0.1, head - 0.75, head - 0.6, o - 0.75, o - 0.55, FR | LT | RT | DN);
      w.box(M.mullD, u - 0.01, u + 0.01, head - 0.6, head, o - 0.66, o - 0.64, FR | LT);
    }
  }
  w.light(m, 2.4, o + 0.8, 0.7 * g, 8, s.c, true);
}

function soffit(w: Wall, u0: number, u1: number, y: number, d0: number, d1: number) {
  if (w.k.lod) { w.h(M.soffit, u0, u1, y, d0, d1, true); return; }
  const n = Math.max(1, Math.round((u1 - u0) / 3)), cw = (u1 - u0) / n;
  for (let i = 0; i < n; i++) w.h(lit('soffit', 0.55, '#ffe6cc'), u0 + i * cw, u0 + (i + 1) * cw, y, d0, d1, true);
}

function drive(w: Wall, u0: number, u1: number, o: number, top: number, D: number, car: boolean) {
  const lod = w.k.lod, m = (u0 + u1) / 2, g = car ? 0.9 : 0.45;
  if (lod) { w.q(lit('ramp', g * 0.8, COOL), u0, u1, 0, top, o); return; }
  const back = o - D, wallS = S_('concrete', '#8e8c88', { wear: 0.5, indoor: 0.3 });
  w.q(lit('ramp', g, COOL, { indoor: 0.3 }), u0, u1, FL, top, back);
  w.e(wallS, u0, FL, top, back, o, 1); w.e(wallS, u1, FL, top, back, o, -1);
  w.h(wallS, u0, u1, top, back, o, true); w.h(M.asphalt, u0, u1, FL, back, o);
  for (let d = o - 1.5; d > back + 0.5; d -= 2.5) {
    w.h(M.tube, m - 1.2, m + 1.2, top - 0.04, d, d + 0.14, true);
    w.light(m, top - 0.5, d, car ? 0.8 : 0.4, 7, '#e8eef4');
  }
  w.box('hazard', u0 + 0.4, u1 - 0.4, 2.9, 3.12, o - 0.6, o - 0.45, FR | DN, 3);
  w.box(M.mullD, u0 + 0.4, u1 - 0.4, 3.12, 3.16, o - 0.6, o - 0.45, FR | UP);
  if (car) {
    w.box(M.concrete, m - 0.35, m + 0.35, FL, FL + 0.18, back, o - 1.5, FR | UP | LT | RT);
    w.box(M.orange, m - 0.2, m + 0.2, FL, 1.3, o - 2.4, o - 2, OUT);
    w.box(M.barrier, m + 0.2, u1 - 0.4, 1.0, 1.1, o - 2.25, o - 2.15, ALL);
    w.box(M.barrier, u0 + 0.4, m - 0.2, 1.0, 1.1, o - 2.25, o - 2.15, ALL);
    w.q(lit('sPark', 0.7, '#f0f4ff'), m - 1.2, m + 1.2, top - 0.7, top - 0.15, o - 0.3);
    w.box(M.fascia, m - 1.25, m + 1.25, top - 0.75, top - 0.1, o - 0.4, o - 0.32, OUT | DN);
  }
}

function frontage(w: Wall, sd: Side, i: number, a: number, c: number, set: number) {
  const lod = w.k.lod, bay = BAYS[sd][i], u0 = a + (i === LAST && sd === 'e' ? 1.0 : POST), u1 = c - (i === LAST && sd === 'w' ? 1.0 : POST), m = (u0 + u1) / 2, top = POD.walk;
  const shop = typeof bay === 'object' ? bay : null;
  if (lod === 2) {
    if (shop) shopfront(w, a, c, 0, top, shop); else w.q(bay === 'wall' || bay === 'dark' ? 'grey' : M.void, a, c, -1, top);
    return;
  }
  for (const [p0, p1, sd2] of [[a, u0, RT], [u1, c, LT]]) {
    w.box('grey', p0, p1, -1.5, top, set, 0, FR | sd2);
    if (!lod) w.box(M.sill, p0 - (sd2 & LT ? 0.04 : 0), p1 + (sd2 & RT ? 0.04 : 0), -0.5, 0.4, -0.8, 0.04, FR | UP | sd2);
  }
  soffit(w, u0, u1, top, set, 0);
  w.h(bay === 'drive' ? M.asphalt : 'pave', u0, u1, FL, set, 0);
  w.light(m, top - 0.6, set / 2, 0.6, 7, '#ffe8d2');
  if (!lod && i > 0) {
    const k = (i + (sd === 'e' ? 2 : 0)) % 5, u = sd === 'w' ? a : c;
    w.box(M.mullD, u - 0.32, u + 0.32, 1.6, 3.6, 0, 0.06, LT | RT | UP | DN);
    w.q(art(`ban${k}`), u - 0.32, u + 0.32, 1.6, 3.6, 0.06);
  }
  if (shop) {
    shopfront(w, u0, u1, set, top, shop);
    if (!lod && shop.room !== 'shop') { w.box(M.fascia, u1 - 1.3, u1 - 0.7, FL, 1.1, set + 0.5, set + 0.7, OUT); w.q(art('menu'), u1 - 1.28, u1 - 0.72, 0.2, 1.08, set + 0.72); }
    return;
  }
  if (bay === 'drive') { drive(w, u0, u1, set, top, 7, true); return; }
  if (bay === 'service') {
    const cut = u0 + 2.5;
    w.q('grey', u0, cut, 0, top, set);
    drive(w, cut, u1, set, top, 5, false);
    if (!lod) {
      // orange and white kiosk
      w.box(M.paint, u0 + 0.4, u0 + 2.2, FL, 2.5, set, set + 1.1);
      w.box(M.orange, u0 + 0.35, u0 + 2.25, 2.1, 2.55, set, set + 1.2, OUT | DN);
      w.box(M.orange, u0 + 0.38, u0 + 2.22, FL, 0.9, set, set + 1.13, FR | LT | RT);
      w.q(lit('cafe2', 0.8, NEUT), u0 + 0.6, u0 + 2.0, 1.0, 2.0, set + 1.13);
      w.q(art('sParkG'), u0 + 0.3, u0 + 2.3, 2.9, 3.35, set + 0.03);
    }
    return;
  }
  w.q('grey', u0, u1, 0, top, set, 0, '#e4e4e6');
  if (!lod) {
    w.box(M.slatD, m - 0.7, m + 0.7, FL, 2.5, set, set + 0.08, FR | LT | RT | UP);
    w.q('louvreD', u0 + 0.4, m - 1.1, 1.2, 3.4, set + 0.03, 3); w.q('louvreD', m + 1.1, u1 - 0.4, 1.2, 3.4, set + 0.03, 3);
  }
}

/** Glazed second level: four lights, louvres in the upper corners and transoms between them. */
export function glassBay(w: Wall, u0: number, u1: number, y0: number, y1: number, key: number, o = 0) {
  const lod = w.k.lod, d = lod ? 0 : 0.4, m = (u0 + u1) / 2;
  const lv = +(LOOK.gym * (0.7 + 0.4 * hash(key, 4))).toFixed(2);
  const win = { room: 'office-open' as HeroRoom, tint: '#4a6076' as Hex, lit: hash(key, 8) < 0.15 ? 0.1 : lv, kelvin: hash(key, 2) < 0.5 ? 4200 : 4800, depth: 7, reflect: 0.6, photo: 'gym', seed: seedOf(key) };
  if (d) w.rev(M.grey, u0, u1, y0, y1, o - d, o);
  const n = 4, cw = (u1 - u0) / n, ly = y0 + (y1 - y0) * 0.5;
  if (lod) { w.pane(u0, u1, y0, y1, o, { ...win, bars: [n, 2], frameColor: '#8a9096' }); w.q('louvre', u0, u0 + cw, ly, y1, o + 0.05, 3); w.q('louvre', u1 - cw, u1, ly, y1, o + 0.05, 3); return; }
  w.pane(u0 + cw, u1 - cw, y0, y1, o - d, win);
  for (const [a, e] of [[u0, u0 + cw], [u1 - cw, u1]]) {
    w.pane(a, e, y0, ly, o - d, { ...win, crop: [0, 0, 1, 0.5] });
    w.q('louvre', a, e, ly, y1, o - d + 0.02);
    w.box(M.fin, a, e, ly - 0.05, ly + 0.05, o - d, o - d + 0.12, FR | UP | DN);
  }
  for (let i = 1; i < n; i++) { const u = u0 + i * cw; w.box(M.fin, u - 0.05, u + 0.05, y0, y1, o - d, o - d + 0.14, FR | LT | RT); }
  w.light(m, (y0 + y1) / 2, o + 0.6, 0.12, 4, '#fff0e0');
  for (let j = 0; j < 3; j++) { const y = ly + ((y1 - ly) * j) / 3; w.box(M.fin, u0 + cw, u1 - cw, y - 0.04, y + 0.04, o - d, o - d + 0.1, FR | UP | DN); }
  sill(w, u0, u1, y0, o, m);
}
function sill(w: Wall, u0: number, u1: number, y: number, o: number, m: number) {
  w.box(M.sill, u0 - 0.1, u1 + 0.1, y - 0.25, y, o - 0.4, o + 0.2, FR | UP | DN | LT | RT);
  w.box(M.red, m - 0.18, m + 0.18, y - 0.48, y - 0.05, o, o + 0.26, OUT | DN);
}

/** One column of patterned cladding between y0 and y1. */
export function column(w: Wall, a: number, c: number, y0: number, y1: number, key: number, pier = PIER, o = 0) {
  const u0 = a + pier, u1 = c - pier, holes: number[][] = [];
  if (y0 <= POD.g0 && y1 >= POD.g1) { holes.push([u0, u1, POD.g0, POD.g1]); glassBay(w, u0, u1, POD.g0, POD.g1, key, o); }
  for (let r = 0; r < POD.rows; r++) {
    const b = POD.r0 + r * F;
    if (b < y0 - 1e-3 || b + POD.rh > y1 + 1e-3) continue;
    holes.push([u0, u1, b, b + POD.rh]); insetBay(w, u0, u1, b, b + POD.rh, o);
  }
  // paler spandrels between the rows, grey piers running through
  let y = y0;
  for (const h of holes) {
    if (y > POD.g0) { w.q('pale', u0, u1, y, h[2], o); w.q('grey', a, u0, y, h[2], o); w.q('grey', u1, c, y, h[2], o); }
    else w.q('grey', a, c, y, h[2], o);
    w.q('grey', a, u0, h[2], h[3], o); w.q('grey', u1, c, h[2], h[3], o);
    y = h[3];
  }
  w.q('grey', a, c, y, y1, o);
}

/** Ribbed coping along the top of the podium. */
export function coping(w: Wall, u0: number, u1: number, o = 0, ends = 0) {
  w.box('coping', u0, u1, POD.c0, POD.top, o - 0.4, o + 0.12, FR | DN | ends, 2);
  w.h(M.grey, u0, u1, POD.top, o - 0.4, o + 0.12);
  if (!w.k.lod) for (const y of [POD.c0, POD.top - 0.2]) w.box(M.ledge, u0, u1, y, y + 0.2, o + 0.12, o + 0.24, FR | UP | DN);
}

const rowY = (r: number) => POD.r0 + r * F;

/** Curved louvre drum over the car park. Four decks fill the height; fewer leave two inset rows above. */
function drumAt() {
  const tall = LOOK.decks >= 4;
  return { z0: POD.z0 + 1.6, z1: bz(3) - 1.6, y0: 12.0, y1: tall ? POD.c0 - 0.3 : rowY(2) - 0.9, depth: 4.6, decks: tall ? 4 : 3 };
}

/** Lit decks behind the slats. */
function drum(k: K, s: number) {
  const D = drumAt(), zc = (D.z0 + D.z1) / 2, rz = (D.z1 - D.z0) / 2, rx = D.depth - 0.3, xc = POD.x - D.depth, { y0, y1, decks } = D;
  const n = [20, 8, 4][k.lod], lod = k.lod;
  const pt = (t: number, g = 0): [number, number] => { const th = t * Math.PI; return [s * (xc + Math.sin(th) * (rx + g)), zc + s * Math.cos(th) * (rz + g)]; };
  const band = (surf: HeroSurface, a: number, b: number, g: number, tile?: string, reps = 2) => {
    k.m.use(surf);
    for (let i = 0; i < n; i++) {
      const p = pt(i / n, g), q = pt((i + 1) / n, g);
      const A = P3(k, p[0], a, p[1]), B = P3(k, q[0], a, q[1]), C = P3(k, q[0], b, q[1]), E = P3(k, p[0], b, p[1]);
      if (tile) {
        const r = REGIONS[tile], seg = n / reps, f0 = (i % seg) / seg, f1 = f0 + 1 / seg, U = (f: number) => r[0] + (r[2] - r[0]) * f;
        uvq(k.m, A, B, C, E, U(f0), r[1], U(f1), r[3]);
      } else k.m.quad(A, B, C, E, [i, a]);
    }
  };
  const dh = (y1 - y0) / decks, slab = dh * 0.3;
  for (let j = 0; j < decks; j++) {
    const a = y0 + j * dh, g = LOOK.drum * [0.8, 1, 0.85, 1.05][j];
    const back: HeroSurface = { mat: 'paint', atlas: true, wear: 0, glow: +(g * GAIN).toFixed(2), glowColor: '#f4f0dc' };
    band(back, a, a + dh - slab, -0.5, 'drumLit');
    band(M.concrete, a + dh - slab, a + dh, -0.15);
    if (lod < 2) {
      const cnt = lod ? 2 : 4, st = (dh - slab) / cnt;
      for (let i = 0; i < cnt; i++) {
        const y = a + st * (i + 0.4);
        band(M.slatD, y, y + st * 0.2, 0);
        if (!lod) for (let q0 = 0; q0 < n; q0++) {
          const p = pt(q0 / n), q = pt((q0 + 1) / n), p2 = pt(q0 / n, -0.25), q2 = pt((q0 + 1) / n, -0.25);
          face(k, M.slatD, [P3(k, p[0], y, p[1]), P3(k, q[0], y, q[1]), P3(k, q2[0], y, q2[1]), P3(k, p2[0], y, p2[1])], [0, -1, 0]);
        }
      }
    }
  }
  const ring = Array.from({ length: n + 1 }, (_, i) => { const p = P3(k, pt(i / n)[0], 0, pt(i / n)[1]); return [p[0], p[2]] as [number, number]; });
  k.m.use(M.roof).cap(ring, k.g + y1);
}

function side(k: K, sd: Side) {
  const s = sd === 'e' ? 1 : -1, lod = k.lod, w = wall(k, sd, POD.x), wc = wall(k, sd, POD.cx), wu = wall(k, sd, POD.ux);
  const key0 = sd === 'e' ? 20 : 0, end = sd === 'w' ? RT : LT;
  for (let i = 0; i < POD.n; i++) {
    const corner = i === LAST, W = corner ? wc : w;
    const [a, c] = span(sd, bz(i), bz(i + 1));
    frontage(W, sd, i, a, c, -POD.set);
    if (lod === 2) { if (corner) W.q('grey', a, c, POD.walk, POD.low); else if (i >= 3) W.q(art('farPod'), a, c, POD.walk, POD.top); continue; }
    if (i >= 3) column(W, a, c, POD.walk, corner ? POD.low : POD.c0, key0 + i);
    if (!corner) coping(W, a, c);
  }
  if (sd === 'w') for (const z of [-26, -8, 10, 22]) { w.fill(z, 14, 12, 1, 34); w.fill(z, 26, 12, 0.7, 30); }
  // return of the projecting corner bay
  const [ca, cc] = span(sd, bz(LAST), bz(LAST + 1)), edge = sd === 'w' ? ca : cc, dir = sd === 'w' ? -1 : 1;
  wc.e('grey', edge, -1.5, POD.low, POD.x - POD.cx, 0, dir);
  // upper part of the corner bay steps back from the main plane
  const [ua, uc] = span(sd, bz(LAST), POD.zu);
  if (lod < 2) { column(wu, ua, uc, POD.low, POD.c0, key0 + LAST, 0.3); coping(wu, ua, uc, 0, end); }
  else wu.q('grey', ua, uc, POD.low, POD.top);
  w.e('grey', edge, POD.low, POD.top, POD.ux - POD.x, 0, -dir);
  cub(k, M.roof, Math.min(s * POD.ux, s * POD.cx), 0, bz(LAST), Math.max(s * POD.ux, s * POD.cx), POD.low, POD.zu, UP);

  // plain cladding under the drum
  const D = drumAt(), [a, c] = span(sd, POD.z0, bz(3)), yb = D.y0, back = -D.depth - 0.6;
  w.q('grey', a, c, POD.walk, yb, 0, 0, '#f0f0ee');
  if (lod === 2) {
    w.q('grey', a, c, yb, D.y1, back);
    if (D.decks < 4) w.q('grey', a, c, D.y1, POD.top); else w.q('grey', a, c, D.y1, POD.top, back);
    drum(k, s); return;
  }
  for (let i = 0; i < 3; i++) {
    const [p0, p1] = span(sd, bz(i), bz(i + 1)), m = (p0 + p1) / 2;
    if (!lod) { sill(w, p0 + 0.8, p1 - 0.8, POD.g0, 0, m); w.box(M.ledge, m - 0.06, m + 0.06, POD.g0, yb - 0.3, 0, 0.08, FR | LT | RT); }
    if (D.decks < 4) column(w, p0, p1, D.y1, POD.c0, key0 + i);
  }
  const [d0, d1] = span(sd, D.z0, D.z1);
  w.cut('grey', a, c, yb, D.decks < 4 ? D.y1 : POD.c0, [[d0, d1, yb, D.y1]]);
  w.rev(M.greyD, d0, d1, yb, D.y1, back, 0, LT | RT | DN | UP);
  w.q('louvreD', d0, d1, yb, D.y1, back, 3);
  w.box(M.sill, a, c, yb - 0.3, yb, 0, 0.2, FR | UP | DN);
  if (sd === 'w') w.light((d0 + d1) / 2, (yb + D.y1) / 2, 3, 0.25, 14, '#f0f0e0');
  drum(k, s);
}

/** Block behind the tower: five tall louvres over a row of windows, the last wrapping the corner. */
function annex(k: K, sd: Side) {
  const s = sd === 'e' ? 1 : -1, lod = k.lod, ax = P.hx + 0.3, w = wall(k, sd, ax), top = 51.5, z0 = POD.z0 + 0.5, z1 = sd === 'w' ? -11.5 : -P.hz + 3;
  const [a, c] = span(sd, z0, z1);
  const n = 5, cw = (c - a) / n, g0 = POD.top + 0.8, g1 = POD.top + 3.8, l0 = g1 + 0.9, l1 = top - 1.5;
  const open = sd === 'w' ? n - 1 : 0;
  const win = (u: number, i: number) => w.room(u, g0, 'ribbon', { lit: i % 2 === 1 ? 0.03 : LOOK.level * 0.7, kelvin: 6000, blind: 0 });
  if (lod === 2) {
    w.cells(a, c, POD.top, l0, 0, 'ribbon', [cw, 4.2], { frame: [0.2, 0.3], frameColor: '#c4c1bb', room: 'plant', litShare: 0.4, kelvin: 6000 });
    w.q('louvreD', a, c, l0, top, 0, 3);
  } else {
    w.q('white', a, c, POD.top - 0.2, g0); w.q('white', a, c, g1, l0); w.q('white', a, c, l1, top);
    for (let i = 0; i < n; i++) {
      const u = a + i * cw, d = lod ? 0 : 0.6;
      const p0 = u + (i === open && sd === 'e' ? 0 : 0.5), p1 = u + cw - (i === open && sd === 'w' ? 0 : 0.5);
      const cutS = i === open ? (sd === 'w' ? RT : LT) : 0;
      for (const [y0, y1] of [[g0, g1], [l0, l1]]) {
        w.q('white', u, p0, y0, y1); w.q('white', p1, u + cw, y0, y1);
        if (d) w.rev(M.white, p0, p1, y0, y1, -d, 0, (LT | RT | UP | DN) & ~cutS);
      }
      const e0 = p0 + (cutS & LT ? d : 0), e1 = p1 - (cutS & RT ? d : 0);
      w.pane(e0, e1, g0, g1, -d, win(u, i));
      w.q('louvreD', e0, e1, l0, l1, -d, 3);
      if (!lod) {
        for (let y = l0 + 3.6; y < l1 - 1; y += 3.6) w.box(M.slat, p0, p1, y, y + 0.25, -d, -0.3, FR | UP | DN);
      }
    }
  }
  const x0 = s > 0 ? P.bx - 4 : -ax, x1 = s > 0 ? ax : -P.bx + 4;
  cub(k, 'white', x0, POD.top - 0.2, z0, x1, top, z1, 2 | (s > 0 ? LT : RT));
  cub(k, M.roof, x0, 0, z0, x1, top, z1, UP);
  // return toward the plaza
  const r = wall(k, 's', z1), r0 = x0, r1 = x1, [q0, q1] = s > 0 ? [x1 - 3, x1] : [x0, x0 + 3];
  if (lod === 2) { r.q('white', r0, r1, POD.top - 0.2, top); return; }
  r.cut('white', r0, r1, POD.top - 0.2, top, [[q0, q1, g0, g1], [q0, q1, l0, l1]]);
  const d = lod ? 0 : 0.6, cutS = s > 0 ? RT : LT;
  if (d) for (const [y0, y1] of [[g0, g1], [l0, l1]]) r.rev(M.white, q0, q1, y0, y1, -d, 0, (LT | RT | UP | DN) & ~cutS);
  const e0 = s > 0 ? q0 : q0 + d, e1 = s > 0 ? q1 - d : q1;
  r.pane(e0, e1, g0, g1, -d, win(q0, 0));
  r.q('louvreD', e0, e1, l0, l1, -d, 3);
}

function rear(k: K) {
  const w = wall(k, 'n', -POD.z0);
  w.q('grey', -POD.x, POD.x, -1.5, POD.top);
  if (k.lod < 2) for (let u = -26; u < 26; u += 8) if (Math.abs(u + 3) > 15) w.q('louvreD', u, u + 6, 14, 27, 0.05, 3);
  cub(k, 'grey', -7.3, -1.5, -41, 10.5, POD.top, POD.z0, 2 | LT | RT);
  cub(k, M.roof, -7.3, 0, -41, 10.5, POD.top, POD.z0, UP);
  cub(k, M.roof, -POD.x, 0, POD.z0, POD.x, POD.top, bz(LAST), UP);
  cub(k, M.roof, -POD.ux, 0, bz(LAST), -P.bx, POD.top, POD.zu, UP); cub(k, M.roof, P.bx, 0, bz(LAST), POD.ux, POD.top, POD.zu, UP);
  if (!k.lod) for (const x of [-10, 0, 10]) cub(k, 'plant', x - 3, POD.top, -33, x + 3, POD.top + 2.5, -29, OUT, 3);
}

function ground(k: K) {
  if (k.lod === 2) return;
  const slab = (t: string | HeroSurface, x0: number, z0: number, x1: number, z1: number, y = FL) => cub(k, t, x0, -1, z0, x1, y, z1);
  slab('pave', -34, bz(2), -POD.x, POD.z1); slab(M.asphalt, -38, POD.z0, -POD.x, bz(2), 0.08);
  slab('pave', POD.x, POD.z0, 34, POD.z1);
  slab('paveR', -34, POD.z1, 34, 27.5);
  if (k.lod) return;
  for (const z of [bz(0.5), bz(1.5)]) cub(k, M.paint, -37, 0, z - 0.12, -33, 0.1, z + 0.12, UP);
  cub(k, M.paint, -37.5, 0, bz(1) - 0.1, -31, 0.1, bz(1) + 0.1, UP);
}

export function podium(k: K) {
  side(k, 'w'); side(k, 'e'); annex(k, 'w'); annex(k, 'e'); rear(k); ground(k);
}
