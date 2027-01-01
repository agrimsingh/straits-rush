// The north end of the first drum, facing South Canal Road: flat glass panels between deep mullions,
// recessed entrances with framed doors, and a modelled lobby behind clear glass.
import { frameOn } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { Batch, W, arc, facing, hash } from './kit';
import type { K } from './kit';
import { M, N, S, SOF, WALK, drumSkin } from './look';

interface Shape { cu: number; ce: number; ru: number; re: number; a0: number; a1: number; h: number; sq: number }

const PANELS = 19, TILE = 28.5;
/** Height of the clear glazing, of the door leaves and of the lobby ceiling. */
const CLEAR = 4.4, DOOR = 3.2, CEIL = 4.8;
/** First panel of each two-panel entrance. */
const DOORS = [3, 9];
const RECESS = 0.7;
/** The stretch of the curtain wall behind the drum that the modelled hall replaces. */
export const OPEN = { u: 23.5, e: 17.5 };

const inside = (tint: Hex, o: Partial<HeroSurface> = {}) => S('paint', tint, { rough: 0.6, detail: 0, wear: 0, weather: 0, fill: N.inside, glow: 0.12, glowColor: '#f0ece4', ...o });
const IN = {
  floor: inside('#6e6c68', { rough: 0.3 }),
  ceil: inside('#8e9290'),
  beam: inside('#6a6c6a'),
  post: inside('#a8aca8'),
  wood: inside('#6e5a48'),
  stone: inside('#b4b2ac'),
  seat: inside('#4a5250'),
  shade: inside('#2c3232'),
  wall: { mat: 'paint', tint: '#8a8a86', sculpt: 'hall', wear: 0, weather: 0, fill: N.inside, glow: 0.4, glowColor: '#f4f0e8' } as HeroSurface,
  lamp: { mat: 'emissive', tint: '#f4f0e8', indoor: 0.8, glow: 0.8, glowColor: '#f4ece0' } as HeroSurface,
};
const GLASS: HeroSurface = { mat: 'glass-clear', tint: '#4e6a6a', rough: 0.05, transmit: N.transmit };
const FRAME = S('paint', N.frame, { rough: 0.4, metal: 0.2, detail: 0, bounce: 0.5, weather: 0 });
const MULLION = S('paint', '#34403f', { rough: 0.4, metal: 0.2, detail: 0, bounce: 0.6, weather: 0 });

/** Evenly spaced points along the curve. */
function stations(d: Shape, n: number): Vec2[] {
  const fine = arc(d.cu, d.ce, d.ru, d.re, d.a0, d.a1, 800, d.sq), acc = [0];
  for (let i = 1; i < fine.length; i++) acc.push(acc[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const out: Vec2[] = [];
  for (let i = 0, j = 0; i <= n; i++) {
    const s = (acc[acc.length - 1] * i) / n;
    while (j < fine.length - 2 && acc[j + 1] < s) j++;
    const t = Math.min(1, (s - acc[j]) / (acc[j + 1] - acc[j] || 1));
    out.push([fine[j][0] + (fine[j + 1][0] - fine[j][0]) * t, fine[j][1] + (fine[j + 1][1] - fine[j][1]) * t]);
  }
  return out;
}

const seg = (a: Vec2, b: Vec2) => frameOn(W(a[0], a[1]), W(b[0], b[1]));

/** Collects box faces into one batch. */
function member(k: K, b: Batch, f: HeroFrame, s0: number, h0: number, d0: number, s1: number, h1: number, d1: number, sides = 13) {
  const P = (s: number, h: number, d: number) => k.A(f, s, h, d);
  const n: Vec3 = [f.n[0], 0, f.n[1]], t: Vec3 = [f.t[0], 0, f.t[1]];
  if (sides & 1) b.q(P(s0, h0, d1), P(s1, h0, d1), P(s1, h1, d1), P(s0, h1, d1), n);
  if (sides & 4) b.q(P(s0, h0, d0), P(s0, h0, d1), P(s0, h1, d1), P(s0, h1, d0), [-t[0], 0, -t[2]]);
  if (sides & 8) b.q(P(s1, h0, d1), P(s1, h0, d0), P(s1, h1, d0), P(s1, h1, d1), t);
  if (sides & 16) b.q(P(s0, h1, d1), P(s1, h1, d1), P(s1, h1, d0), P(s0, h1, d0), [0, 1, 0]);
  if (sides & 32) b.q(P(s0, h0, d0), P(s1, h0, d0), P(s1, h0, d1), P(s0, h0, d1), [0, -1, 0]);
}

/** A recessed entrance across two panels: side reveals, a heavy portal and a pair of framed glass leaves. */
function entrance(k: K, f: HeroFrame, fr: Batch, pull: Batch) {
  const y = WALK, L = f.len, c = L / 2, w = 1.15, d = -RECESS, top = y + DOOR;
  // reveals and soffit of the recess
  member(k, fr, f, 0, y, d, 0.1, y + CLEAR, 0.1, 9);
  member(k, fr, f, L - 0.1, y, d, L, y + CLEAR, 0.1, 5);
  member(k, fr, f, 0, y + CLEAR - 0.12, d, L, y + CLEAR + 0.06, 0.12, 33);
  // portal
  for (const s of [c - w, c + w]) member(k, fr, f, s - 0.07, y, d - 0.06, s + 0.07, top, d + 0.08);
  member(k, fr, f, c - w - 0.07, top, d - 0.08, c + w + 0.07, top + 0.2, d + 0.1, 33);
  // leaves: stiles, head rail and kick rail
  for (const s of [c - w + 0.13, c - 0.05, c + 0.05, c + w - 0.13]) member(k, fr, f, s - 0.045, y, d - 0.03, s + 0.045, top, d + 0.04, 1);
  member(k, fr, f, c - w, top - 0.12, d - 0.03, c + w, top, d + 0.04, 1);
  member(k, fr, f, c - w, y, d - 0.03, c + w, y + 0.28, d + 0.04, 1);
  for (const s of [c - 0.22, c + 0.22]) member(k, pull, f, s - 0.025, y + 0.8, d + 0.04, s + 0.025, y + 2.3, d + 0.12);
  k.use(GLASS).rect(f, 0, y, L, y + CLEAR, d);
  // mat in the recess
  k.use(M.dark).m.quad(k.A(f, 0, y + 0.02, 0.3), k.A(f, L, y + 0.02, 0.3), k.A(f, L, y + 0.02, d), k.A(f, 0, y + 0.02, d));
}

export function northEnd(k: K, d: Shape) {
  const y = WALK, top = y + d.h, skin = drumSkin('drumN');
  if (k.far) {
    const p = stations(d, 6);
    for (let i = 0; i < 6; i++) { const f = seg(p[i], p[i + 1]); k.pane(f, 0, y, f.len, top, 0, { room: 'lobby', tint: '#3e5a58', lit: 0.5, kelvin: 5000, reflect: 0.4 }); }
    return;
  }
  const p = stations(d, PANELS);
  if (!k.near) {
    const b = new Batch();
    for (let i = 0; i < PANELS; i++) {
      const f = seg(p[i], p[i + 1]);
      b.q(k.A(f, 0, y), k.A(f, f.len, y), k.A(f, f.len, top), k.A(f, 0, top), [f.n[0], 0, f.n[1]], [(i * TILE) / PANELS, 0, ((i + 1) * TILE) / PANELS, 1]);
    }
    k.use(skin); b.out(k.m);
    return;
  }
  const upper = new Batch(), fr = new Batch(), portal = new Batch(), pull = new Batch(), v0 = CLEAR / d.h;
  for (let i = 0; i < PANELS; i++) {
    const door = DOORS.includes(i), n = door ? 2 : 1, f = seg(p[i], p[i + n]);
    upper.q(k.A(f, 0, y + CLEAR), k.A(f, f.len, y + CLEAR), k.A(f, f.len, top), k.A(f, 0, top), [f.n[0], 0, f.n[1]],
      [(i * TILE) / PANELS, v0, ((i + n) * TILE) / PANELS, 1]);
    member(k, fr, f, -0.04, y, -0.16, 0.04, top, 0.08);
    member(k, fr, f, 0, top - 0.2, -0.1, f.len, SOF, 0.1, 33);
    if (door) {
      member(k, fr, f, f.len / 2 - 0.04, y + CLEAR, -0.1, f.len / 2 + 0.04, top, 0.08);
      entrance(k, f, portal, pull);
      i++;
      continue;
    }
    k.use(GLASS).rect(f, 0, y, f.len, y + CLEAR, 0);
    member(k, fr, f, 0, y + CLEAR - 0.07, -0.1, f.len, y + CLEAR + 0.07, 0.1, 33);
    member(k, fr, f, 0, y + DOOR + 0.06, -0.08, f.len, y + DOOR + 0.14, 0.06, 33);
    member(k, fr, f, 0, y, -0.1, f.len, y + 0.16, 0.08, 17);
  }
  const last = seg(p[PANELS - 1], p[PANELS]);
  member(k, fr, last, last.len - 0.06, y, -0.18, last.len + 0.06, top, 0.1);
  k.use(skin); upper.out(k.m);
  k.use(MULLION); fr.out(k.m);
  k.use(FRAME); portal.out(k.m);
  k.use(M.steel); pull.out(k.m);
  hall(k, p);
}

/** The lobby behind the glass: floor, beamed ceiling with downlights, columns, a counter and a back wall. */
function hall(k: K, p: Vec2[]) {
  const y = WALK, c = y + CEIL;
  const back: Vec2[] = [p[0], [OPEN.u, OPEN.e], [OPEN.u, 8.1], [20, 5.2], [p[PANELS][0] + 2.5, 4.2], p[PANELS]];
  const plan = [...p.filter((_, i) => i % 2 === 0 || i === PANELS), ...back.slice(1, -1).reverse()];
  k.use(IN.floor).cap(plan, y + 0.03);
  k.use(IN.ceil).cap(plan, c, true);
  // back wall, facing the glass
  let s = 0;
  const b = new Batch();
  for (let i = 0; i < back.length - 1; i++) {
    const f = seg(back[i], back[i + 1]);
    b.q(k.A(f, 0, y), k.A(f, f.len, y), k.A(f, f.len, c), k.A(f, 0, c), [f.n[0], 0, f.n[1]], [s, 0, s + f.len, 1]);
    s += f.len;
  }
  k.use(IN.wall); b.out(k.m);

  // ceiling beams and strips of light running back from the glass
  k.use(IN.beam);
  for (const e of [6.5, 9.5, 12.5]) k.gbox(10.4, e - 0.15, c - 0.35, OPEN.u, e + 0.15, c, 4 | 8 | 32);
  k.use(IN.lamp);
  for (let e = 5; e < 16; e += 1.5) {
    const u0 = e > 14 ? 15 : e > 13 ? 13.5 : 12.5;
    for (let u = u0; u < OPEN.u - 1.5; u += 2.4) k.flat(u, e - 0.08, u + 1.8, e + 0.08, c - 0.03, true);
  }
  // columns inside the hall
  k.use(IN.post);
  for (const [u, e] of [[13.2, 8], [13.2, 11], [17.5, 6.5], [17.5, 14]]) k.gbox(u - 0.28, e - 0.28, y, u + 0.28, e + 0.28, c, 15);
  // a lit feature wall facing the main entrance, with the reception counter in front
  const f = facing(17.5, 12.2, -1, 0.45);
  k.use(IN.wall).tile(f, -3.5, y, 3.5, c, -1.6, [0.5, 0, 7.5, 1]);
  k.use(IN.shade).box(f, -3.5, y, -2.0, 3.5, c, -1.62, 12);
  k.use(IN.wood).box(f, -2, y, -0.7, 2, y + 1.05, 0, 13);
  k.use(IN.stone).box(f, -2.1, y + 1.05, -0.8, 2.1, y + 1.12, 0.08, 29);
  k.use(IN.lamp);
  k.rect(f, -3.3, c - 0.5, 3.3, c - 0.42, -1.55);
  for (const q of [-1.4, 0, 1.4]) k.box(f, q - 0.05, y + 3.2, -0.4, q + 0.05, y + 3.7, -0.3, 47);
  // a second feature wall behind the side entrance
  const g2 = facing(21, 15.2, -0.5, 1);
  k.use(IN.wall).tile(g2, -2.5, y, 2.5, c, 0, [9, 0, 14, 1]);
  // lounge seating near the glass
  for (const [u, e, a] of [[12.2, 6.6, 0.4], [15.5, 5.2, 1], [18.5, 14.6, -1]] as const) {
    const g = facing(u, e, -Math.cos(a), Math.sin(a));
    k.use(IN.seat).box(g, -1.1, y, -0.4, 1.1, y + 0.45, 0.4, 31);
    k.box(g, -1.1, y + 0.45, -0.4, 1.1, y + 0.85, -0.2, 31);
  }
  // potted plants
  const leaves = new Batch();
  for (const [u, e] of [[11.3, 9.6], [14.6, 14.6], [12.4, 5.4]]) {
    k.use(IN.shade).cyl(u, e, 0.3, y, y + 0.7, 6, 0.38);
    k.blob(leaves, k.P(u, y + 1.6, e), 0.6, 0.9 + hash(u) * 0.3, 0.6, 6, 0.35, u);
  }
  k.use(inside('#3a4a34')); leaves.out(k.m);
}
