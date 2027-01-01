// Rooms behind the ground-floor glazing: one continuous bright band of tenant shopfronts.
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import type { Kit } from './kit';
import { GAIN, ind, lamp, M } from './look';
import { SHOP } from './night';
import { across, door, mapped } from './parts';
import { interior, rooms } from './skin';
import { FL, MEZ } from './plan';

const I = (mat: HeroSurface['mat'], tint: Hex, o: Partial<HeroSurface> = {}) => ind(mat, tint, { indoor: 0.7, ...o });
const WARM: Hex = '#ffcf98';
/** LOD1 has no mullions or recess in front of the interiors, so it dims them to match. */
const MID = 0.85;

/** Clear shopfront with slim mullions, a transom and a recessed sill. */
export function front(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, bay = 2.0, m: HeroSurface = M.mull, tr = 2.6, glass: HeroSurface = M.clear) {
  const n = Math.max(1, Math.round((s1 - s0) / bay));
  k.use(glass); for (let i = 0; i < n; i++) k.rect(f, s0 + ((s1 - s0) * i) / n, h0, s0 + ((s1 - s0) * (i + 1)) / n, h1, d);
  k.use(m);
  for (let i = 0; i <= n; i++) { const c = s0 + ((s1 - s0) * i) / n; k.box(f, c - 0.035, h0, d - 0.14, c + 0.035, h1, d + 0.06, 13); }
  k.box(f, s0, h0, d - 0.1, s1, h0 + 0.12, d + 0.08, 17);
  if (h0 + tr < h1 - 0.2) k.box(f, s0, h0 + tr, d - 0.1, s1, h0 + tr + 0.06, d + 0.05, 49);
  k.box(f, s0, h1 - 0.1, d - 0.1, s1, h1, d + 0.06, 33);
}
const glowIn = (k: Kit, f: HeroFrame, s0: number, s1: number, d: number, c: Hex, p = 1.3) => {
  const n = Math.max(1, Math.round((s1 - s0) / 6));
  for (let i = 0; i < n; i++) k.light(k.p(f, s0 + ((i + 0.5) * (s1 - s0)) / n, MEZ - 0.8, d), c, p, 7);
};
const stand = (k: Kit, f: HeroFrame, s0: number, s1: number, room: HeroWindow['room'], sd: number, kv = 3400) =>
  k.pane(f, s0, FL, s1, MEZ, 0, mapped(room, sd, SHOP, { kelvin: kv, tint: '#30363c', bars: [Math.round((s1 - s0) / 2), 1] }));

/** Shallow room lined with a photographic interior, so the light reads along the street. */
export function lined(k: Kit, tile: string, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, dep: number, gain: number, flip = false, open = false, light: Hex = WARM) {
  const b = d - dep, g = gain * GAIN.shop;
  rooms(k, tile, f, s0, h0, s1, h1, b, g, flip);
  interior(k, tile, across(f, s0, b, dep, 1), 0, h0, dep, h1, 0, g * 0.85, 0.4);
  if (!open) interior(k, tile, across(f, s1, d, dep, -1), 0, h0, dep, h1, 0, g * 0.85, 3);
  k.use(I('concrete', '#4a4642', { glow: 0.1 * gain, glowColor: light })); k.floor(f, s0, b, s1, d, h0 + 0.01);
  k.use(I('plaster', '#6a645e', { glow: 0.18 * gain, glowColor: light })); k.floor(f, s0, b, s1, d, h1, true);
  // Ceiling fittings give the room depth at a glancing angle.
  k.use({ ...lamp(light, 0.9 * gain), indoor: 0.7 });
  const n = Math.max(1, Math.round((s1 - s0) / 2.2));
  for (let i = 0; i < n; i++) { const c = s0 + ((i + 0.5) * (s1 - s0)) / n; k.floor(f, c - 0.4, d - dep / 2 - 0.06, c + 0.4, d - dep / 2 + 0.06, h1 - 0.02, true); }
}

/** Mullions and sill over a baked shopfront; the glass is carried in the tile. */
function frame(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, bay = 2.0) {
  const n = Math.max(1, Math.round((s1 - s0) / bay));
  k.use(M.mull);
  for (let i = 0; i <= n; i++) { const c = s0 + ((s1 - s0) * i) / n; k.box(f, c - 0.04, h0, d - 0.1, c + 0.04, h1, d + 0.06, 13); }
  k.box(f, s0, h0, d - 0.1, s1, h0 + 0.12, d + 0.08, 17);
  k.box(f, s0, h1 - 0.08, d - 0.1, s1, h1, d + 0.06, 33);
}

export interface Tenant { tile: string; room: HeroWindow['room']; gain?: number; flip?: boolean; light?: Hex }

/** A tenant's full-height shopfront. */
export function unit(k: Kit, f: HeroFrame, s0: number, s1: number, t: Tenant, sd: number) {
  const g = t.gain ?? 1, top = MEZ, light = t.light ?? WARM;
  if (k.far) { stand(k, f, s0, s1, t.room, sd); return; }
  if (!k.near) { rooms(k, t.tile, f, s0, FL, s1, top, 0, g * GAIN.shop * MID, t.flip); return; }
  lined(k, t.tile, f, s0, s1, FL, top, 0, 0.9, g, t.flip, false, light);
  glowIn(k, f, s0, s1, 0.8, light);
  frame(k, f, s0, s1, FL, top, 0); door(k, f, s0 + (s1 - s0) * (sd % 2 ? 0.3 : 0.7), FL, 0);
}

/** Entrance hall of the offices, set back behind a portal. */
export function hall(k: Kit, f: HeroFrame, s0: number, s1: number) {
  const r = 0.8, c = (s0 + s1) / 2;
  k.use(M.greyE); k.reveal(f, s0, FL, s1, MEZ, -r, 0);
  if (k.far) { k.pane(f, s0, FL, s1, MEZ, -r, mapped('lobby', 13, SHOP, { kelvin: 3800, tint: '#30363c' })); return; }
  if (!k.near) { rooms(k, 'iHall', f, s0, FL, s1, MEZ, -r, GAIN.shop * MID); return; }
  lined(k, 'iHall', f, s0, s1, FL, MEZ, -r, 0.8, 1);
  glowIn(k, f, s0, s1, 0.2, '#ffe8cc', 2);
  frame(k, f, s0, s1, FL, MEZ, -r); door(k, f, c, FL, -r);
  // Name board over the entrance and a directory on the reveal.
  k.use(M.mull); k.box(f, c - 2.1, FL + 2.8, -r, c + 2.1, FL + 3.4, -r + 0.14, 61); k.pic('fes', f, c - 2.0, FL + 2.85, c + 2.0, FL + 3.35, -r + 0.15, 0.6);
  const g = across(f, s0, -r, r, 1);
  k.use(M.mull); k.box(g, 0.1, FL + 0.9, 0, 0.7, FL + 2.1, 0.05, 61); k.pic('dir', g, 0.13, FL + 0.95, 0.67, FL + 2.05, 0.06, 0.3);
}

/** Training gym wrapping the corner. The right-hand side is glazed too. */
export function gym(k: Kit, f: HeroFrame, s0: number, s1: number, dep: number) {
  const c = (s0 + s1) / 2, e = across(f, s1, -dep, dep, 1);
  if (k.far) { stand(k, f, s0, s1, 'lobby', 31, 5600); stand(k, e, 0, dep, 'lobby', 32, 5600); return; }
  const top = MEZ, cool: Hex = '#e8eeff';
  if (!k.near) { rooms(k, 'iGym', f, s0, FL, s1, top, 0, GAIN.shop * MID); rooms(k, 'iGym', e, 0, FL, dep, top, 0, GAIN.shop * MID, true); return; }
  const r = 0.9;
  lined(k, 'iGym', f, s0, s1, FL, top, 0, r, 1, false, true, cool);
  lined(k, 'iGym', e, r, dep, FL, top, 0, r, 1, true, false, cool);
  glowIn(k, f, s0, s1, 0.8, cool); glowIn(k, e, 0, dep, 0.8, cool);
  frame(k, f, s0, s1, FL, top, 0); frame(k, e, 0, dep, FL, top, 0); door(k, e, 2.2, FL, 0);
  k.letters('evolve', f, c + 1.2, FL + 3.05, 0.07, 0.01, { mat: 'paint', tint: '#6a2828', rough: 0.6, glow: 0.16, glowColor: '#ff5040', detail: 0 }, 0.5);
}
