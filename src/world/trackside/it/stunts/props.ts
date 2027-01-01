// Shared fittings: buoys, beacons, flag masts and inflatable pylons.
import { Frame, UP, add, norm, shade, type V3 } from '../../geo';
import { hash } from '../../water/parts';
import type { Variant } from './flag';
import { M, type Pen } from './kit';

export const PAL = {
  timber: { wood: 0x9a7652, dark: 0x5c4432, pale: 0xb08c64, red: 0xa83a2c, amber: 0xd09a28, accent: 0x2c5a78, cream: 0xd8d2c2 },
  marine: { deck: 0x4c5056, grey: 0x8c9094, dark: 0x34383e, red: 0xc23a2a, amber: 0xe0a81c, accent: 0x1f5f9a, white: 0xdcdad2 },
};
export const WIND: V3 = norm([0.8, 0, -0.6]);

/** Navigation mark on a float. Returns the height of its lantern. */
export function buoy(p: Pen, c: V3, col: number, s: number, v: Variant, left: boolean): number {
  const r = hash(c[0], c[2]), f = Frame.at(c, r * 6.28, s).pitch((r - 0.5) * 0.05);
  const body = M.poly(col), dark = M.rubber(), steel = M.steel(0x70747a), white = M.mark(0xdcdad0, 0.15), lamp = M.lamp(col, 1.4);
  p.use(0, 0, r * 9);
  if (v === 'timber') {
    // Drum float carrying a banded timber spar.
    const fl = M.poly(0x34383c), w = M.beam(PAL.timber.dark), paint = M.coat(col, 0.65);
    p.turn(f, [[0.6, -0.3, 0.66, 0.22, fl], [0.66, 0.22, 0.6, 0.32, fl], [0.6, 0.32, 0.01, 0.32, M.wood(PAL.timber.wood)]], 10);
    p.turn(f, [[0.2, 0.3, 0.18, 0.9, w], [0.18, 0.9, 0.17, 1.5, paint], [0.17, 1.5, 0.165, 1.7, white], [0.165, 1.7, 0.16, 2.2, paint], [0.16, 2.2, 0.01, 2.22, w]], 8);
    if (p.fine) for (let i = 0; i < 4; i++) { const k = f.child(0, 0, 0, i * 1.571 + 0.4); p.bar(k.p(0.5, 0.3, 0), k.p(0.16, 0.85, 0), 0.08 * s, 0.08 * s, w); }
    p.rod(f.p(0, 2.2, 0), f.p(0, 2.5, 0), 0.04 * s, steel, 4);
    if (left) p.turn(f, [[0.01, 2.45, 0.26, 2.45, paint], [0.26, 2.45, 0.26, 2.95, paint], [0.26, 2.95, 0.01, 2.95, paint]], 8);
    else p.turn(f, [[0.01, 2.45, 0.32, 2.45, paint], [0.32, 2.45, 0.02, 3.0, paint]], 8);
    p.turn(f, [[0.1, 3.0, 0.09, 3.2, lamp], [0.12, 3.2, 0.01, 3.28, dark]], 6);
    return 3.1 * s;
  }
  // Moulded pillar buoy with fender, skirt, tower, solar collar and caged lantern.
  p.turn(f, [[0.7, -0.3, 0.74, 0.18, body], [0.8, 0.18, 0.82, 0.26, dark], [0.82, 0.26, 0.8, 0.34, dark], [0.74, 0.34, 0.7, 0.5, body], [0.7, 0.5, 0.42, 0.62, body],
    [0.42, 0.62, 0.34, 1.25, body], [0.35, 1.25, 0.33, 1.45, white], [0.32, 1.45, 0.27, 1.9, body], [0.27, 1.9, 0.36, 1.92, steel], [0.36, 1.92, 0.36, 1.97, steel], [0.36, 1.97, 0.01, 1.97, steel]], 12);
  if (p.fine) for (let i = 0; i < 4; i++) {
    const k = f.child(0, 0, 0, i * 1.571);
    p.bar(k.p(0.6, 0.52, 0), k.p(0.36, 1.05, 0), 0.07 * s, 0.1 * s, shade(body, 0.85), k.z);
    p.box(k, 0.33, 1.66, 0, 0.04, 0.3, 0.26, M.coat(0x1c2433, 0.3));
    p.rod(k.p(0.3, 1.97, 0), k.p(0.26, 2.4, 0), 0.025 * s, steel, 4);
  }
  p.turn(f, [[0.13, 1.97, 0.12, 2.25, lamp], [0.3, 2.4, 0.3, 2.44, steel], [0.3, 2.44, 0.01, 2.5, body], [0.01, 2.4, 0.3, 2.4, steel]], 10);
  return 2.1 * s;
}

/** Inflatable race pylon: a tall tapered cone with printed bands. */
export function pylon(p: Pen, c: V3, col: number, h: number, r: number) {
  const k = hash(c[0], c[2]), f = Frame.at(c, k * 6.28);
  const body = M.poly(col, 0.45), white = M.poly(PAL.marine.white, 0.45), dark = M.poly(0x2a2c30, 0.5);
  p.use(0, 0, k * 9);
  const R = (t: number) => r * (1 - 0.72 * t);
  const band = (a: number, b: number, m = body): [number, number, number, number, typeof m] => [R(a), a * h, R(b), b * h, m];
  p.turn(f, [[r * 0.95, -0.3, r * 1.04, 0.1, dark], [r * 1.04, 0.1, r, 0.35, dark]], 14);
  const g = f.child(0, 0.35, 0);
  p.turn(g, [band(0, 0.3), band(0.3, 0.4, white), band(0.4, 0.46, dark), band(0.46, 0.72), band(0.72, 0.8, white), band(0.8, 0.95), [R(0.95), 0.95 * h, R(1) * 0.5, h, body], [R(1) * 0.5, h, 0.01, h + 0.04, body]], 14);
  if (p.fine) for (let i = 0; i < 4; i++) { const q = f.child(0, 0, 0, i * 1.571); p.box(q, r * 1.02, 0.2, 0, 0.12, 0.12, 0.2, M.steel()); }
}

/** Mast with a long flag, standing at frame f. */
export function flagMast(p: Pen, f: Frame, h: number, col: number, timber: boolean, size = 1) {
  const pole = timber ? M.beam(PAL.timber.dark) : M.steel(0xb0b4b8, 0.5, 0.4);
  p.rod(f.p(0, 0, 0), f.p(0, h, 0), 0.06 * size, pole, 6, true, 0.035 * size);
  if (p.fine) p.box(f, 0, 0.06, 0, 0.3, 0.12, 0.3, M.coat(0x3a3d40));
  p.flag(add(f.p(0, h, 0), UP, -0.05), WIND, 1.8 * size, 1.0 * size, M.cloth(col), 0.35, hash(f.o[0], f.o[2]) * 6);
}

/** Feather banner on a bent pole. */
export function feather(p: Pen, f: Frame, h: number, col: number) {
  const pole = M.coat(0x2c2e30), w = 0.8, lo = h * 0.25;
  p.rod(f.p(0, 0, 0), f.p(0, h, 0), 0.03, pole, 4);
  const at = (u: number, v: number): V3 => {
    const ww = w * (v > 0.75 ? Math.sqrt(Math.max(0.02, 1 - ((v - 0.75) / 0.25) ** 2)) : 0.75 + v / 3);
    return f.p(u * ww, lo + v * (h - lo), Math.sin(v * 5 + u * 2) * 0.05 * u);
  };
  const was = p.g.ext;
  p.g.ext = [h - lo, w, was[2], was[3]];
  for (const k of [1, -1]) p.grid(1, p.fine ? 6 : 3, at, M.banner(col, 0), [f.z[0] * k, 0, f.z[2] * k], (u, v) => [v * (h - lo), u * w]);
  p.g.ext = was;
}

/** Beacon beside a ramp. `f` stands at its foot with +z facing the oncoming karts. */
export function tower(p: Pen, f: Frame, h: number, col: number, v: Variant, flip: boolean) {
  const lamp = M.lamp(col, 1.5), iron = M.coat(0x33363a), white = M.coat(0xd8d6cc, 0.6);
  if (v === 'timber') {
    // Braced timber beacon with a chevron board, a lantern and a pennant.
    const w = M.beam(PAL.timber.dark), b = M.beam(PAL.timber.wood), paint = M.coat(col, 0.65);
    p.box(f, 0, h / 2, 0, 0.34, h, 0.34, w, 0.03);
    for (let i = 0; i < 4; i++) { const k = f.child(0, 0, 0, i * 1.5708); p.bar(k.p(0.95, 0, 0), k.p(0.15, 1.3, 0), 0.14, 0.14, b, k.z); }
    for (let y = 1.5; y < h - 0.5; y += 1.0) p.box(f, 0, y, 0, 0.38, 0.5, 0.38, paint);
    p.box(f, 0, h - 1.3, 0.24, 1.7, 1.0, 0.1, w, 0.02, true);
    p.panel(f, 0, h - 1.3, 0.3, 1.56, 0.86, M.arrows(col, 0.5), flip);
    p.box(f, 0, h, 0, 0.6, 0.08, 0.6, iron, 0, true);
    p.turn(f, [[0.18, h + 0.04, 0.18, h + 0.44, lamp], [0.26, h + 0.44, 0.02, h + 0.7, iron]], 8);
    p.flag(f.p(0, h - 0.1, 0), WIND, 2.6, 0.9, M.cloth(PAL.timber.red), 0.8, 1);
    return;
  }
  // Steel beacon with a service platform, a chevron board and a caged lantern.
  const paint = M.coat(col, 0.5), alu = M.steel(0xb4b8bc, 0.5, 0.4);
  p.turn(f, [[0.5, 0, 0.5, 0.1, iron], [0.5, 0.1, 0.26, 0.3, iron], [0.26, 0.3, 0.24, h * 0.5, paint], [0.24, h * 0.5, 0.235, h * 0.6, white], [0.235, h * 0.6, 0.22, h, paint],
    [0.22, h, 0.55, h + 0.15, iron], [0.55, h + 0.15, 0.55, h + 0.22, iron], [0.55, h + 0.22, 0.01, h + 0.22, iron]], 10);
  p.box(f, 0, h - 1.2, 0.3, 1.8, 1.0, 0.1, iron, 0.02, true);
  p.panel(f, 0, h - 1.2, 0.36, 1.7, 0.9, M.arrows(PAL.marine.amber, 0.5), flip);
  if (p.fine) for (let i = 0; i < 6; i++) { const k = f.child(0, 0, 0, i * 1.047); p.rod(k.p(0.5, h + 0.2, 0), k.p(0.5, h + 0.9, 0), 0.025, alu, 4); }
  p.turn(f, [[0.18, h + 0.22, 0.18, h + 0.65, lamp], [0.24, h + 0.65, 0.02, h + 0.85, iron], [0.52, h + 0.88, 0.52, h + 0.93, alu]], 10);
}
