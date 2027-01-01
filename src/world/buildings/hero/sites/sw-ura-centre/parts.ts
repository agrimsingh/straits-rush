// Shared pieces: sun blades, downlights and the pattern of lit offices.
import { Rng } from '../../../core/geom';
import type { Vec3 } from '../../../core/types';
import type { HeroFrame, HeroRoom } from '../../api';
import { nrm } from './kit';
import type { Kit } from './kit';
import { lamp } from './look';
import type { Mats } from './look';
import { NIGHT } from './tune';

/** Deep aluminium sun blades on paired uprights in front of glazing at depth `d`. `e0`, `e1` run the blades past the ends. */
export function blades(k: Kit, M: Mats, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, n: number, d: number, bays: number, e0 = 0, e1 = 0, deep = 0.6, split = true) {
  const a = s0 - e0, b = s1 + e1, o = d + deep, i0 = Math.max(d + 0.1, o - 0.55), p = (s1 - s0) / bays, pitch = (h1 - h0) / n, t = Math.min(0.075, pitch * 0.14);
  const up: Vec3 = nrm([f.n[0] * 0.9, 0.45, f.n[1] * 0.9]), dn: Vec3 = nrm([f.n[0] * 0.85, -0.5, f.n[1] * 0.85]);
  const X = (i: number) => Math.min(s1 - 0.22 + e1, Math.max(s0 + 0.22 - e0, s0 + p * i));
  const q = (y0: number, d0: number, y1: number, d1: number, nn: Vec3) =>
    k.m.raw([k.p(f, a, y0, d0), k.p(f, b, y0, d0), k.p(f, b, y1, d1), k.p(f, a, y1, d1)], [nn, nn, nn, nn], [[a, 0], [b, 0], [b, 0.3], [a, 0.3]], [0, 1, 2, 0, 2, 3]);
  k.use(M.blade);
  for (let i = 0; i < n; i++) {
    const y = h0 + (i + 0.5) * pitch;
    if (split) { q(y - t, o, y + 0.01, o + 0.02, up); q(y + 0.01, o + 0.02, y + t, i0, up); }
    else q(y - t, o, y + t + 0.03, i0 + 0.1, up);
  }
  k.use(M.bladeU);
  for (let i = 0; i < n; i++) { const y = h0 + (i + 0.5) * pitch; q(y + t - 0.02, i0, y - t, o, dn); }
  for (let i = 0; i <= bays; i++) {
    const x = X(i);
    for (const c of [-0.15, 0.15]) {
      k.use(M.post).rect(f, x + c - 0.065, h0, x + c + 0.065, h1, o - 0.03);
      k.use(M.postS).box(f, x + c - 0.065, h0, o - 0.27, x + c + 0.065, h1, o - 0.03, split ? 12 : 4);
    }
    if (!split) continue;
    // darker spine between each pair, and brackets tying the blades to it
    k.use(M.spine).box(f, x - 0.09, h0, d, x + 0.09, h1, o - 0.27, 5);
    k.use(M.postS);
    for (let j = 0; j < n; j += 2) { const y = h0 + (j + 0.5) * pitch; k.box(f, x - 0.24, y - 0.05, o - 0.2, x + 0.24, y + 0.05, o + 0.03, 33); }
  }
}

/** Pair of recessed downlights. */
export function pair(k: Kit, f: HeroFrame, s: number, d: number, h: number, glow = 1.3) {
  k.use(lamp(glow));
  for (const o of [-0.28, 0.28]) k.flat(f, s + o - 0.11, s + o + 0.11, d - 0.11, d + 0.11, h - 0.02, true);
}

export interface Office { lit: number; kelvin: number; blind: number; room: HeroRoom; seed: number }

/**
 * Occupancy of one floor: departments switch on in runs of several windows and share a colour temperature.
 * `bias` raises or lowers the share on this floor.
 */
export function floorPlan(seed: number, cols: number, bias = 0): Office[] {
  const r = new Rng(seed), out: Office[] = [];
  const share = Math.min(0.9, Math.max(0.04, NIGHT.share + bias + r.range(-0.1, 0.1)));
  const floorK = r.pick([4800, 5200, 5600, 6000]);
  let c = 0;
  while (c < cols) {
    const on = r.chance(share), len = on ? r.int(1, Math.max(2, Math.round(cols * 0.25))) : r.int(1, Math.max(2, Math.round(cols * 0.25)));
    const lvl = NIGHT.win * r.range(0.8, 1.05), kelvin = r.chance(0.75) ? floorK : r.pick([4400, 5200, 6000]);
    const room: HeroRoom = r.pick(['office', 'office-open', 'office-open', 'meeting'] as HeroRoom[]);
    const blind = r.chance(0.3) ? r.pick([0.33, 0.33, 0.66]) : 0, grp = seed * 37 + c;
    for (let i = 0; i < len && c < cols; i++, c++) {
      const gap = on && i > 0 && r.chance(0.1);
      out.push({
        lit: on && !gap ? +(lvl * r.range(0.85, 1.05)).toFixed(2) : r.chance(0.15) ? 0.08 : 0,
        kelvin, room, seed: grp, blind: r.chance(0.8) ? blind : 0,
      });
    }
  }
  return out;
}
