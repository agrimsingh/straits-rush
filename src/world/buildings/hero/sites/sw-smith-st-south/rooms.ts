// Shop interiors. A generated photograph of each tenant's room stands across the shop, turned toward approaching
// drivers and framed on the part of the opening they see, with modelled furniture and lamps in front of it.
import { arc, glow, hash, lamp, mixHex, TUNE } from './kit';
import type { Hex, HeroSurface, Pen } from './kit';
import { chair, IN, lit } from './props';
import type { Fit, Shop } from './ground';

interface Look { tile: string; floor: string; ceil: string; side: Hex; top: Hex; seat: Hex; body: Hex; g: number; kind: 'eat' | 'case' | 'shop'; goods?: string; focus?: number }
const LOOK: Record<Fit, Look> = {
  dining: { tile: 'r_dining', floor: 'f_tile', ceil: 'c_pale', side: '#8a7058', top: '#b08a62', seat: '#5a3a28', body: '#5a3a28', g: 0.9, kind: 'eat' },
  cafe: { tile: 'r_cafe', floor: 'f_tile', ceil: 'c_dark', side: '#3a4470', top: '#b8946a', seat: '#3a62c8', body: '#24305e', g: 0.85, kind: 'case', goods: 'bakery', focus: 0.42 },
  durian: { tile: 'r_durian', floor: 'f_tile', ceil: 'c_dark', side: '#6a5c48', top: '#d8d4cc', seat: '#a8a49c', body: '#3a3430', g: 0.95, kind: 'case', goods: 'dcase', focus: 0.45 },
  gelato: { tile: 'r_gelato', floor: 'f_wood', ceil: 'c_dark', side: '#6a6660', top: '#c08048', seat: '#8a5a40', body: '#8a8a88', g: 0.95, kind: 'case', goods: 'tubs2', focus: 0.6 },
  toys: { tile: 'r_toys', floor: 'f_tile', ceil: 'c_pale', side: '#b8a0a0', top: '#d0c8c8', seat: '#e890a8', body: '#c8b8b8', g: 0.8, kind: 'shop', goods: 'toys' },
  gift: { tile: 'r_gift', floor: 'f_wood', ceil: 'c_pale', side: '#8a7058', top: '#b08a60', seat: '#6a4a38', body: '#6a4a38', g: 0.95, kind: 'shop', goods: 'rail' },
  bistro: { tile: 'r_bistro', floor: 'f_tile', ceil: 'c_dark', side: '#2a3a58', top: '#8a8c90', seat: '#2e4a68', body: '#1e2a3a', g: 1.0, kind: 'case', goods: 'tank', focus: 0.6 },
  kopi: { tile: 'r_kopi', floor: 'f_terra', ceil: 'c_beam', side: '#8a7058', top: '#dcd8d0', seat: '#8a5a3a', body: '#5e4434', g: 1.0, kind: 'eat' },
  tea: { tile: 'r_tea', floor: 'f_terra', ceil: 'c_beam', side: '#6a4a38', top: '#5a3424', seat: '#7a2a24', body: '#4a2a20', g: 0.95, kind: 'eat' },
  hall: { tile: 'r_hall', floor: 'f_terra', ceil: 'c_beam', side: '#8a7058', top: '#5a3424', seat: '#5a3424', body: '#4a2a20', g: 0.95, kind: 'eat' },
  opera: { tile: 'r_opera', floor: 'f_terra', ceil: 'c_beam', side: '#6a3a28', top: '#6a3a28', seat: '#7a2a24', body: '#4a2a20', g: 0.85, kind: 'eat', focus: 0.52 },
};
export const lookTile = (fit: Fit) => LOOK[fit].tile;

/** Cheap hanging lamp: cord and a glowing shade. */
export function drop(k: Pen, x: number, c: number, z: number, len: number, col: Hex, r = 0.14) {
  k.use(IN('steel-dark', '#222222', 0.2)); k.box(x - 0.012, c - len, z - 0.012, x + 0.012, c, z + 0.012, 5);
  k.use(lamp(col, 0.9, { indoor: 0.8 })); k.lathe(x, c - len - r * 1.6, z, [[0.01, 0], [r * 0.7, r * 0.2], [r, r * 0.7], [r * 0.75, r * 1.2], [0.03, r * 1.6]], 8);
}

/** Where each shop is usually seen from on the approach, as (s, d) in its own frame. */
const EYE: Record<number, [number, number]> = {
  5: [-4.2, 5.3], 7: [-3.4, 5.7], 9: [-5.5, 5.8], 11: [-7.5, 6], 13: [-7.9, 6.1], 15: [-5.1, 6.1], 17: [-6, 6], 19: [-9.2, 6],
  21: [-6.35, 5.9], 23: [-11.3, 5.9], 25: [-6.4, 5.8], 27: [-11.4, 5.8], 29: [-12, 5.8],
};
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** One shop interior behind the opening s0..s1 at depth d0. Drivers approach from -s. */
export function interior(k: Pen, sh: Shop, s0: number, s1: number, d0: number, y: number, head: number, seed = 0) {
  const L = LOOK[sh.fit!];
  // the room runs on behind a closed stair door, where the grazing view from the street lands
  const a = Math.max(0.12, s0 - 0.1), b = k.w - (sh.stair === 'open' ? 1.1 : 0.12), W = b - a;
  const near = 0.25, D = near + Math.min(2.6, W * 0.62), H = Math.max(2.95, head - y + 0.12), c = y + H, PH = Math.min(H, 3.0);
  const g = L.g * sh.power * TUNE.room, col = mixHex(sh.light, '#ffffff', 0.45);
  const z = (t: number) => d0 - t, depthAt = (x: number) => D - ((D - near) * (x - a)) / W;
  k.use(glow(L.floor, g * 0.75, col)); k.uvq([a, y, d0], [b, y, d0], [b, y, z(near)], [a, y, z(D)], [0, 0, 1, 0.7]);
  k.use(glow(L.ceil, g * 0.65, col)); k.uvq([a, c, z(D)], [b, c, z(near)], [b, c, d0], [a, c, d0], [0, 0.7, 1, 0]);

  // share of the backdrop seen through the opening and past the piers from the usual approach
  const [cs, cd] = EYE[seed] ?? [-6, 6];
  const at = (f: number): [number, number] => [a + W * f, z(D + (near - D) * f)];
  const cross = (f: number, depth: number) => { const [x, zz] = at(f); return cs + ((x - cs) * (cd - depth)) / (cd - zz); };
  let f0 = 1, f1 = 0;
  for (let i = 0; i <= 100; i++) {
    const f = i / 100, x = cross(f, d0), e = cross(f, -0.4);
    if (x > s0 && x < s1 && e > 0.55 && e < k.w - 0.55 && (x - cs) / (cd - d0) > 0.62) { f0 = Math.min(f0, f); f1 = Math.max(f1, f); }
  }
  if (f1 - f0 < 0.1) { f1 = Math.max(f1, 0.9); f0 = f1 - 0.2; }
  const seen0 = clamp(cross(f0, d0), s0, s1 - 0.8), m = (seen0 - cs) / (cd - d0);
  const len = Math.hypot(W, D - near);
  // the photograph is squeezed a little so that more of the room fits the seen span
  const span = clamp((f1 - f0) * len * 1.25, PH * 1.1, PH * 1.7) / len;
  const start = (f0 + f1) / 2 - (L.focus ?? 0.5) * span;
  const flip = seed === 13 || seed === 17;
  const U = (f: number) => { const u = (f - start) / span; return flip ? 1 - u : u; };
  const seg = (p: number, q: number, u0: number, u1: number, gg = g) => {
    if (q - p < 0.005) return;
    const [x0, z0] = at(p), [x1, z1] = at(q);
    k.use(glow(L.tile, gg, col)); k.wallq(x0, z0, x1, z1, y, y + PH, [u0, 0.03, u1, 0.97]);
    if (H > PH) k.wallq(x0, z0, x1, z1, y + PH, c, [u0, 0.97, u1, 0.9]);
  };
  const p = clamp(start, 0, 1), q = clamp(start + span, 0, 1);
  seg(p, q, U(p), U(q));
  // beyond the photograph the side walls of the room carry on, mirrored
  const eL = flip ? 1 : 0, eR = 1 - eL, dirL = flip ? -1 : 1;
  seg(0, p, eL + dirL * Math.min(0.45, (p / span) * 0.6), eL, g * 0.85);
  seg(q, 1, eR, eR - dirL * Math.min(0.45, ((1 - q) / span) * 0.6), g * 0.85);
  k.use(glow(L.tile, g * 0.8, col)); k.wallq(b, z(near), b, d0, y, c, [eR, 0.1, eR - dirL * 0.05, 0.95]);

  const F = (mat: HeroSurface['mat'], t: Hex, qq = 0.45, o: Partial<HeroSurface> = {}) => IN(mat, t, qq, { glowColor: col, ...o });
  k.use(F('plaster', L.side, 0.35)); k.side(a, y, c, z(D), d0, 1);
  k.use(F('plaster', sh.wall, 0.35));
  k.back(a, y, s0, c, d0 - 0.01); k.back(s1, y, b, c, d0 - 0.01); k.back(s0, head, s1, c, d0 - 0.01);

  const bulb = mixHex(sh.light, '#ffc080', 0.3), mid = (s0 + s1) / 2;
  const table = (x: number, t: number, w = 0.7, cloth = false) => {
    if (cloth) { k.use(lit('check', 0.8)); k.box(x - w / 2, y + 0.5, z(t) - w / 2, x + w / 2, y + 0.76, z(t) + w / 2, 29); }
    else { k.use(F('timber', L.top)); k.box(x - w / 2, y + 0.71, z(t) - w / 2, x + w / 2, y + 0.76, z(t) + w / 2, 61); }
    k.use(F('steel-dark', '#2a2a2a')); k.box(x - 0.04, y, z(t) - 0.04, x + 0.04, y + 0.71, z(t) + 0.04, 13);
    k.use(F('paint', '#f0ece4')); k.cyl(x + 0.1, z(t) + 0.1, 0.05, y + 0.76, y + 0.87, 5); k.cyl(x - 0.12, z(t) - 0.12, 0.11, y + 0.76, y + 0.78, 6);
  };
  const seat = (x: number, t: number, ang: number) => chair(k, x, y, z(t), ang, L.seat, sh.fit === 'kopi' || sh.fit === 'durian' ? 'stool' : 'wood');
  /** Block whose photographed face looks toward oncoming drivers. */
  const show = (x: number, t0: number, t1: number, h0: number, h1: number, dep: number, tile: string) => {
    k.use(F('paint', L.body)); k.box(x, y + h0, z(t1), x + dep, y + h1, z(t0), 25);
    k.use(glow(tile, g * 1.05, col)); k.wallq(x - 0.005, z(t1), x - 0.005, z(t0), y + h0, y + h1);
  };
  // furniture stands at the near edge of the seen span so the middle of the room stays open
  const fx = clamp(seen0 + 0.2, a + 0.6, b - 1.6), ft = clamp(depthAt(fx + 0.5) - 0.5, 0.5, 1.1);
  const gx = a + 0.8, gt = Math.min(1.6, depthAt(gx + 0.4) - 0.5);
  switch (L.kind) {
    case 'eat': {
      const cloth = sh.fit === 'dining';
      table(fx, ft, 0.65, cloth); seat(fx - 0.58, ft, 1.5708);
      if (fx - gx > 1.4) { table(gx, gt, 0.7, cloth); seat(gx + 0.6, gt, -1.5708); drop(k, gx, c, z(gt), 0.6, bulb); }
      break;
    }
    case 'case': {
      const cx = fx - 0.2, e = Math.min(1.6, depthAt(cx + 0.5) - 0.1);
      if (e > 0.9) {
        k.use(F('paint', L.body)); k.box(cx, y, z(e), cx + 0.5, y + 0.85, z(0.3), 29);
        k.use(lamp(bulb, 0.7, { indoor: 0.7 })); k.box(cx - 0.02, y + 0.77, z(e), cx, y + 0.81, z(0.3), 4);
        show(cx + 0.03, 0.35, e - 0.05, 0.85, 1.3, 0.45, L.goods!);
      }
      break;
    }
    case 'shop': {
      const cx = fx - 0.2, e = Math.min(1.4, depthAt(cx + 0.45) - 0.1);
      if (e > 0.9) show(cx, 0.35, e, 0, sh.fit === 'gift' ? 1.5 : 1.0, 0.45, L.goods!);
      break;
    }
    default: { const never: never = L.kind; return never; }
  }
  for (const f of [0.3, 0.7]) {
    const x = clamp(seen0 + (s1 - seen0) * f + m * 0.5, a + 0.3, b - 0.9);
    drop(k, x, c, z(0.5), 0.3, bulb, 0.11);
  }
  // warm strip inside the head of the opening
  k.use(lamp(bulb, 0.8, { indoor: 0.8 })); k.box(s0 + 0.1, Math.min(c, head) - 0.12, z(0.2), s1 - 0.1, Math.min(c, head) - 0.08, z(0.14), 37);
  if (sh.fit === 'durian') {
    for (let i = 0; i < 11; i++) {
      const x = s0 + 0.15 + ((s1 - s0 - 0.3) * i) / 10, h = head - 0.5 - hash(i, 4) * 0.15;
      k.use(IN('paint', i % 3 === 2 ? '#e0b040' : '#d02a24', 1.0)); k.lathe(x, h, z(0.2), [[0, 0], [0.07, 0.06], [0.07, 0.12], [0, 0.18]], 6);
    }
    k.use(F('fabric', '#3e6a34')); k.box(s0, head - 0.24, z(0.25), s1, head - 0.16, z(0.15), 51);
  }
  if (sh.fit === 'dining' && sh.front === 'door') {
    const ex = (mid + 0.55 + s1) / 2;
    k.use(lit('oval', 0.6)); k.pic(arc(ex, y + 1.5, 0.26, 0, 6.2832, 16, 0.48).slice(0, 16), d0 + 0.06);
  }
}
