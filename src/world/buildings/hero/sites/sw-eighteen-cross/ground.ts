// Ground floor behind the piers: shopfronts, the through-block lobby, drives and the tall undercroft.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroRoom } from '../../api';
import { PIER } from './clad';
import type { Kit } from './kit';
import * as L from './look';
import { fascia, lit, room, trect, uvMap } from './skin';
import { TUNE } from './tune';

export const FL = 0.2;
const CLEAR = L.CLEAR;

export interface Shop { deep?: number; name?: string; look?: string; room: HeroRoom; ink?: Hex; board?: Hex; lit?: number; kelvin?: number }

function mullions(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, pitch = 1.6, transom = 3.0) {
  const n = Math.max(1, Math.round((s1 - s0) / pitch));
  k.use(L.FRAME);
  for (let i = 0; i <= n; i++) { const x = s0 + ((s1 - s0) * i) / n; k.box(f, x - 0.04, h0, d - 0.05, x + 0.04, h1, d + 0.06, 13); }
  if (transom < h1 - 0.3) k.box(f, s0, transom, d - 0.05, s1, transom + 0.08, d + 0.06, 49);
  k.box(f, s0, h0, d - 0.05, s1, h0 + 0.1, d + 0.06, 17);
}

/** Glazed unit set back `d` behind the cladding. */
export function shop(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, d: number, o: Shop, seed: number) {
  const w = L.shopGlass(seed, o.lit ?? 0.45, { room: o.room, kelvin: o.kelvin ?? 3000 });
  const head = o.name ? top - 0.75 : top;
  if (!k.near) { k.pane(f, s0, 0, s1, top, k.far ? -0.5 : d, { ...w, bars: [4, 1], frameColor: '#2f3233' }); return; }
  k.pane(f, s0, FL, s1, head, d, w);
  mullions(k, f, s0, s1, FL, head, d, 1.7, 2.9);
  const c = (s0 + s1) / 2;
  k.use(L.STEEL); for (const x of [c - 0.15, c + 0.15]) k.box(f, x - 0.02, 0.9, d + 0.06, x + 0.02, 1.9, d + 0.12, 13);
  if (o.name) {
    k.use(L.paint(o.board ?? '#2b2a28', { rough: 0.5 })).box(f, s0, head, d, s1, top, d + 0.12, 33);
    const sw = Math.min(s1 - s0 - 1, 0.42 * o.name.length + 0.6);
    k.sign(f, c - sw / 2, head + 0.14, c + sw / 2, top - 0.14, d + 0.14, o.name, o.ink ?? '#efe6d6', 0.7);
  }
}

/** Stone column on a grid line inside the walkway. */
export function column(k: Kit, f: HeroFrame, s: number, d: number, top: number, hw = 0.7) {
  if (k.far) return;
  if (!k.near) { k.use(L.STONE).box(f, s - hw, 0, d - hw, s + hw, top, d + hw, 15); return; }
  k.use(L.STONE).bevel(f, s - hw, 0, d - hw, s + hw, top, d + hw, 0.1, 13);
  k.box(f, s - hw, 0, d - hw, s + hw, top, d + hw, 2);
  k.contact(f, s, d, FL, hw + 0.7, hw + 0.7, 0.5);
}

/** Shell of a modelled room opening at depth d. */
function shell(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, d: number, depth: number, wall: Hex, floor: Hex, ceil: Hex) {
  const b = d - depth;
  k.use(L.inside('marble', floor, { rough: 0.3 })).flat(f, s0, s1, b, d, FL);
  k.use(L.inside('timber', ceil)).flat(f, s0, s1, b, d, top, true);
  k.use(L.inside('plaster', wall)).rect(f, s0, FL, s1, top, b);
  k.jamb(f, s0, FL, top, b, d, 1); k.jamb(f, s1, FL, top, b, d, -1);
}

function glazing(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, d: number) {
  k.use(CLEAR).rect(f, s0, FL, s1, top, d);
  mullions(k, f, s0, s1, FL, top, d, 1.8, 3.1);
}

/** Through-block lobby under the west tower block. */
export function lobby(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, d: number) {
  if (!k.near) { shop(k, f, s0, s1, top, d, { room: 'lobby', lit: 0.6 }, 5); return; }
  const D = 10, b = d - D, c = (s0 + s1) / 2;
  shell(k, f, s0, s1, top, d, D, '#8f7f6c', '#b3aa9c', '#8c7054');
  k.use(lit('ceil', 0.25, '#ffd0a0', { indoor: 0.5 })).flat(f, s0, s1, b, d, top - 0.02, true);
  // far end: the passage carries on toward the lane
  k.use(room('passage', 1.0)); trect(k, f, c - 3.2, FL, c + 3.2, top, b + 0.05);
  k.use(room('lobby2', 0.9)); trect(k, f, c + 3.2, FL, s1, top, b + 0.05);
  k.use(room('tea3', 1.0)); trect(k, f, s0, FL, c - 3.2, top, b + 0.05);
  // the side wall that faces arriving traffic: the cafe in front, the lobby beyond
  const S = k.side(f, s0 + 0.05, b, d, 1), m = S.len * 0.45;
  k.use(room('lobby2', 0.95)); trect(k, S, 0, FL, m, top, 0, uvMap(0, FL, m, top, [0.15, 0, 0.85, 1]));
  k.use(room('cafe', 1.0, '#fff0dc')); trect(k, S, m, FL, S.len, top, 0, uvMap(m, FL, S.len, top, [0.05, 0, 0.95, 1]));
  k.use(L.inside('timber', '#8a6c50', { glow: 0.1, glowColor: '#ffd0a0' }));
  k.box(S, m - 0.3, FL, 0, m + 0.3, top, 0.5, 13);
  for (const x of [c - 3.4, c + 3.4]) k.box(f, x - 0.35, FL, d - 5.5, x + 0.35, top, d - 4.8, 15);
  k.use({ mat: 'emissive', tint: '#f0e8da', glow: 1.1, glowColor: '#ffd6a8', indoor: 1 });
  for (let x = s0 + 1.5; x < s1 - 1; x += 2.6) for (let q = d - 1.5; q > b + 1.5; q -= 3) k.flat(f, x - 0.05, x + 0.05, q - 1.6, q, top - 0.05, true);
  // cafe tables and pendant lamps
  const r = new Rng(7);
  for (let i = 0; i < 4; i++) {
    const q = k.p(f, s0 + 1.6 + (i % 2) * 2.0, 0, d - 1.6 - (i >> 1) * 2.0 - r.range(0, 0.3));
    k.use(L.inside('timber', '#8a6a4c', { glow: 0.25, glowColor: '#ffd0a0' })).cyl(q[0], q[2], 0.4, 0.92, 0.96, 10);
    k.use(L.inside('steel-dark', '#2a2826')).cyl(q[0], q[2], 0.04, FL, 0.92, 5, 0.04, false);
    k.use(L.inside('paint', '#222222')).cyl(q[0], q[2], 0.01, 2.6, top, 4, 0.01, false);
    k.use({ mat: 'emissive', tint: '#f0e0c8', glow: 1.0, glowColor: '#ffc890', indoor: 1 }).cyl(q[0], q[2], 0.16, 2.4, 2.6, 8, 0.07);
  }
  // security gates
  k.use(L.inside('steel-brushed', '#a0a4a6'));
  for (let i = 0; i < 4; i++) k.box(f, c - 2.4 + i * 1.5, FL, d - 7, c - 2.2 + i * 1.5, 1.2, d - 5.6, 31);
  k.light(k.p(f, s0 + 2.5, 2.4, d - 2.2), '#ffc890', 1.4, 6);
  for (const x of [c, s1 - 5]) k.light(k.p(f, x, top - 0.6, d - 5), '#ffd2a0', 1.5, 10);
  k.use(CLEAR).rect(f, s0, FL, s1, top, d);
  mullions(k, f, s0, s1, FL, top, d, 1.8, 2.9);
  k.use(L.paint('#243028')).box(f, c - 3.4, 3.0, d, c + 3.4, 3.5, d + 0.14, 61);
  k.use(lit('circ', 0.6, '#fff0dc', { tint: '#243028' })); trect(k, f, c - 3.2, 3.05, c + 3.2, 3.45, d + 0.16);
  fascia(k, f, 'MORNING GRIND', s0 + 2.6, 2.4, 2.85, d + 0.14, 3.6);
  // bollards along the drop-off
  k.use(L.STEEL);
  for (let x = s0 + 1; x < s1 - 0.5; x += 1.8) { const q = k.p(f, x, 0, d + 2.2); k.cyl(q[0], q[2], 0.08, FL, 1.05, 8); }
}

/** A low car body for the showroom. */
function car(k: Kit, f: HeroFrame, s: number, d: number, col: Hex) {
  const body = L.inside('paint', col, { rough: 0.25, metal: 0.5, detail: 0 });
  k.use(body).slab(f, [[s - 2.3, 0.5], [s + 2.3, 0.5], [s + 2.35, 0.95], [s + 1.4, 1.15], [s - 2.2, 1.15], [s - 2.35, 0.9]], d - 0.9, d + 0.9);
  k.use(L.inside('paint', '#1c2024', { rough: 0.15, metal: 0.4, detail: 0 })).slab(f, [[s - 1.8, 1.15], [s + 1.2, 1.15], [s + 0.5, 1.65], [s - 1.3, 1.65]], d - 0.75, d + 0.75);
  k.use(L.inside('paint', '#151515', { rough: 0.8 }));
  for (const x of [s - 1.45, s + 1.45]) for (const q of [d + 0.92, d - 0.92]) k.polyT(Array.from({ length: 10 }, (_, i) => k.p(f, x + Math.cos(i * 0.6283) * 0.36, FL + 0.36 + Math.sin(i * 0.6283) * 0.36, q)), [f.n[0] * Math.sign(q - d), 0, f.n[1] * Math.sign(q - d)]);
}

export function showroom(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, d: number, seed: number) {
  if (!k.near) { shop(k, f, s0, s1, top, d, { room: 'shop', lit: 0.6, kelvin: 4000 }, seed); return; }
  const D = 8, b = d - D, r = new Rng(seed), c = (s0 + s1) / 2;
  shell(k, f, s0, s1, top, d, D, '#3a3b3e', '#8e8c88', '#2a2b2d');
  k.use({ mat: 'emissive', tint: '#f0f0f0', glow: 1.2, glowColor: '#fff0dc', indoor: 1 });
  for (let q = d - 1.5; q > b; q -= 2.2) k.flat(f, s0 + 1, s1 - 1, q - 0.08, q + 0.08, top - 0.03, true);
  k.use(room('showroom', 1.0, '#eef2ff')); trect(k, f, s0, FL, s1, top, b + 0.05);
  car(k, f, c + r.range(-0.6, 0.6), d - 3.2, r.pick<Hex>(['#3a3d42', '#b9a24a', '#8a8e92', '#6e2a2a']));
  k.light(k.p(f, c, top - 0.5, d - 3), '#fff0dc', 1.8, 10);
  glazing(k, f, s0, s1, top, d);
}

export function rings(k: Kit, f: HeroFrame, c: number, h: number, d: number) {
  if (k.far) return;
  const r = 0.55, step = 0.76;
  k.use({ mat: 'paint', tint: '#f0f0f0', rough: 0.3, metal: 0.3, glow: 1.1, glowColor: '#f4f8ff', bounce: 0.5 });
  for (let i = 0; i < 4; i++) k.arc(f, c + (i - 1.5) * step, h, r - 0.12, r, 0, Math.PI * 2, d - 0.08, d + i * 0.004, k.near ? 20 : 10);
}

/** Covered drive running back into the block. */
export function drive(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, d: number, depth = 12) {
  const b = d - depth, c = (s0 + s1) / 2;
  if (k.far) { k.use(L.SHADE).rect(f, s0, 0, s1, top, -0.5); return; }
  k.use(L.ASPHALT).flat(f, s0, s1, b, 0.2, 0.1);
  k.use(L.CEIL).flat(f, s0, s1, b, d, top, true);
  k.use(L.STONE_B).jamb(f, s0, 0, top, b, d, 1); k.jamb(f, s1, 0, top, b, d, -1);
  k.use(L.SHADE).rect(f, s0, 0, s1, top, b);
  if (!k.near) return;
  // a lit lobby door and stone piers at the far end keep the drive from reading as a black hole
  k.pane(f, c - 1.6, 0.1, c + 1.6, Math.min(top - 0.6, 3.2), b + 0.05, L.shopGlass(Math.round(s0) + 400, 0.5, { room: 'lobby', bars: [3, 1], frameColor: '#2f3233' }));
  k.use(L.STONE_B); k.rect(f, s0, 0, c - 1.6, top, b + 0.04); k.rect(f, c + 1.6, 0, s1, top, b + 0.04);
  for (let q = d - 4; q > b + 1; q -= 4) { k.box(f, s0, 0, q, s0 + 0.4, top, q + 0.8, 27); k.box(f, s1 - 0.4, 0, q, s1, top, q + 0.8, 23); }
  k.use(L.PAVE).box(f, s1 - 1.2, 0, b, s1, FL, d, 21);
  k.use(L.paint('#d8d6cc'));
  for (const x of [c - 1.5, c + 1.5]) { k.flat(f, x - 0.08, x + 0.08, d - 3, d - 1, 0.12); k.polyT([k.p(f, x - 0.35, 0.12, d - 3), k.p(f, x + 0.35, 0.12, d - 3), k.p(f, x, 0.12, d - 3.8)], [0, 1, 0]); }
  k.use(L.LAMP); for (let q = d - 2; q > b; q -= 4) k.flat(f, c - 1, c + 1, q - 0.08, q + 0.08, top - 0.03, true);
  k.use(L.paint('#c8c8c4')).box(f, s0 + 0.6, 0.1, d - 6, s0 + 0.9, 1.1, d - 5.7, 31);
  k.use(L.paint('#b03a30')).box(f, s0 + 0.9, 1.0, d - 5.9, c - 0.3, 1.08, d - 5.82, 63);
  k.light(k.p(f, c, top - 0.6, d - 4), L.LAMPW, 1.0, 9); k.light(k.p(f, c, top - 0.6, b + 3), L.LAMPW, 1.0, 9);
}

/** Upper level of the tall undercroft: a stone beam under a recessed, dimly lit mezzanine with a planted ledge. */
export function gallery(k: Kit, f: HeroFrame, s0: number, s1: number, low: number, top: number, d: number, seed: number) {
  if (k.far) { k.use(L.STONE_B).rect(f, s0, low, s1, top, -0.5); return; }
  const beam = low + 1.0, w = s1 - s0, b = d - 0.8;
  k.use(L.STONE).box(f, s0, low, d - 0.6, s1, beam, d + 0.5, 49);
  if (!k.near) { k.pane(f, s0, beam, s1, top, b, L.glass(500 + seed, 0.1, { bars: [4, 1], frameColor: '#2f3233' })); return; }
  k.use(L.CEIL).flat(f, s0, s1, b, d, top + 0.05, true);
  k.use(L.STONE).flat(f, s0, s1, b, d - 0.6, beam);
  k.ledge(f, s0, low, d + 0.5, s1, low + 0.25, d + 0.65); k.ledge(f, s0, beam - 0.2, d + 0.5, s1, beam, d + 0.65);
  k.use(L.LAMP); for (let x = s0 + 1.2; x < s1 - 0.5; x += 2.6) k.flat(f, x - 0.3, x + 0.3, d + 0.15, d + 0.25, low - 0.02, true);
  const look = ['office', 'office', 'lobby2', 'office'][seed % 4], n = Math.max(1, Math.round(w / 7));
  k.use(room(look, TUNE.mezz * (seed % 2 ? 1.1 : 0.9), '#ffecd6'));
  for (let i = 0; i < n; i++) {
    const a = s0 + (w * i) / n, e = a + w / n, u = Math.min(1, (e - a) / ((top - beam) * 1.78));
    trect(k, f, a, beam, e, top, b, uvMap(a, beam, e, top, [0.5 - u / 2, 0.05, 0.5 + u / 2, 0.95]));
  }
  k.use(L.CLEAR).rect(f, s0, beam, s1, top, b + 0.05);
  k.use(L.FRAME);
  const m = Math.max(1, Math.round(w / 1.8));
  for (let i = 0; i <= m; i++) { const x = s0 + (w * i) / m; k.box(f, x - 0.04, beam, b, x + 0.04, top, b + 0.15, 13); }
  // stone pilaster on the column line closes the recess
  k.use(L.STONE).box(f, s0, beam, b, s0 + Math.min(0.6, w / 4), top, d + 0.3, 13);
  if (w < 5) return;
  k.box(f, s0 + 0.8, beam, d - 0.4, s1 - 0.6, beam + 0.4, d + 0.4, 29);
  k.use(L.tile('leafwall', { bounce: 0.5, glow: 0.12, glowColor: '#ffe0b0' })).box(f, s0 + 0.9, beam + 0.4, d - 0.3, s1 - 0.7, beam + 0.75, d + 0.3, 29);
}

export function walk(k: Kit, f: HeroFrame, s0: number, s1: number, d: number) {
  if (k.far) return;
  k.use(L.PAVE).flat(f, s0, s1, d, 0.3, FL);
  k.use(L.STONE_B).rect(f, s0, -0.3, s1, FL, 0.3);
}
export const inner = (s: number, w: number): [number, number] => [s + PIER, s + w - PIER];
