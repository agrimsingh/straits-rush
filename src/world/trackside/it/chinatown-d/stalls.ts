// Market stalls, lantern frames and rails. Each is drawn in a frame on the front edge of its footprint:
// +z faces the road, the body runs back to -z and `near` is the end that faces approaching drivers.
import { M, S, TUBE, WARM, bulb, canopy, cloth, face, inox, lantern, mix, mixHex, scaleHex, sheet, steel, wood, type G, type Pen, type Rect, type V } from './pen';

export interface Slot {
  w: number; d: number;
  /** Highest point allowed. */
  top: number;
  /** How far the roof may reach in front of the footprint. */
  reach: number;
  near: number;
  i: number;
  /** Stands inside a five-foot way. */
  bay?: boolean;
  /** Drop from the floor of the stall to the street in front. */
  step?: number;
  /** Sells food. */
  food?: boolean;
  /** Pitched tent roof. */
  tent?: boolean;
}

type Hang = 'knot' | 'shirt' | 'bag' | 'lamp' | 'fan' | 'none';
interface Trade { wall: number; peg: number; rows: string[]; hang: Hang; /** Trays or round goods in front of the rows. */ front: 'dry' | 'jar' | 'tin' | 'roll' | 'none' }
/** One trade per goods sign. */
export const GOODS: Trade[] = [
  { wall: 3, peg: 0, rows: ['rGift', 'rFest'], hang: 'fan', front: 'none' },
  { wall: 1, peg: 3, rows: ['rCloth'], hang: 'shirt', front: 'roll' },
  { wall: 6, peg: 4, rows: ['rGift'], hang: 'none', front: 'jar' },
  { wall: 0, peg: 2, rows: ['rFest'], hang: 'knot', front: 'none' },
  { wall: 4, peg: 1, rows: ['rToy'], hang: 'bag', front: 'none' },
  { wall: 5, peg: 6, rows: ['rCloth'], hang: 'shirt', front: 'roll' },
  { wall: 0, peg: 2, rows: ['rFest'], hang: 'lamp', front: 'none' },
  { wall: 6, peg: 4, rows: ['rGift', 'rFest'], hang: 'none', front: 'tin' },
  { wall: 2, peg: 4, rows: ['rGift'], hang: 'none', front: 'dry' },
  { wall: 7, peg: 5, rows: ['rFest'], hang: 'bag', front: 'dry' },
];
/** Per food sign: kitchen wall and trays on the counter. */
export const FOOD: [number, number[]][] = [[0, [1, 13, 1, 11]], [3, [4, 4, 8, 7]], [1, [0, 2, 3, 10]], [1, [9, 6, 5, 3]], [2, [9, 5, 6, 2]]];
const CANVAS = [0x9a342c, 0x34604e, 0xc4b698, 0x34507a, 0xa86a36, 0x7e2c2c, 0x3e6466];
const REDS = [0xc82a16, 0xc82a16, 0xc82a16, 0xc8601e, 0xc82a16];
const BENCH = 0x6e4e34;

/** Frame on one end of a stall, +z outward. */
const end = (g: G, s: number, x: number, z: number) => g.f.at(s * x, 0, z, (s * Math.PI) / 2);

function steamer(P: Pen, x: number, y: number, z: number, n: number) {
  P.drum(P.img('steamw'), x, y, z, 0.17, 0.09 * n, 0xb08a58);
  wood(P.g, 0xa88458).lathe(x, y + 0.09 * n, z, [[0.17, 0], [0.1, 0.04], [0, 0.05]], 10);
}
function pot(P: Pen, x: number, y: number, z: number, r = 0.17, h = 0.26) {
  P.drum(P.img('pot'), x, y, z, r, h, 0x6a5040);
  inox(P.g).lathe(x, y + h, z, [[r * 1.04, -0.01], [r * 1.04, 0.01], [r * 0.5, 0.05], [0.03, 0.06]], 10);
}
function tray(P: Pen, r: Rect, x: number, y: number, z: number, w: number, d: number, rim = 0xa8aaaa) {
  P.g.flat(rim, 0.4).box(x, y, z, w + 0.04, 0.05, d + 0.04, 12);
  P.heap(r, x, y + 0.04, z, w, d, 0.05);
}
/** Tilted bin of loose goods, so drivers see into it. */
function bin(P: Pen, r: Rect, x: number, y: number, z: number, w: number, d: number) {
  const g = P.g;
  wood(g, 0x5e4230).box(x, y, z - d * 0.3, w - 0.04, 0.14, 0.08, 12);
  g.in(g.f.tilt(x, y + 0.08, z, 0.42), () => {
    wood(g, 0x8a6644).box(0, -0.04, 0, w, 0.08, d, 4 | 8);
    P.heap(r, 0, 0.02, 0, w - 0.04, d - 0.04, 0.06);
  });
}
function basket(P: Pen, r: Rect, x: number, y: number, z: number, rad = 0.17) {
  const g = P.g;
  g.img(P.img('wicker')).lathe(x, y, z, [[rad * 0.75, 0], [rad, 0.14]], 10);
  g.in(g.f.tilt(x, y + 0.13, z, -Math.PI / 2), () => g.img(r).disc(0, 0, 0, rad * 0.95, 10));
  g.img(r).lathe(x, y + 0.13, z, [[rad * 0.9, 0], [rad * 0.5, 0.05], [0, 0.07]], 8);
}
function jar(P: Pen, x: number, y: number, z: number, h: number, i: number) {
  const g = P.g, r = h * 0.36;
  g.img(P.img('glaze', i));
  if (i % 3 === 2) g.lathe(x, y, z, [[r * 0.5, 0], [r, h * 0.55], [r * 0.35, h * 0.82], [r * 0.45, h]], 10, { ao: (t) => 0.7 + 0.3 * t });
  else {
    g.lathe(x, y, z, [[r * 0.6, 0], [r, h * 0.4], [r * 0.9, h * 0.65], [r * 0.5, h * 0.8]], 10, { ao: (t) => 0.7 + 0.3 * t });
    g.gloss(i % 2 ? 0x8aa088 : 0xc8c8c0).lathe(x, y + h * 0.8, z, [[r * 0.58, 0], [r * 0.4, h * 0.12], [0, h * 0.2]], 10);
  }
}
function bowls(P: Pen, x: number, y: number, z: number, n: number, i: number) {
  const g = P.g;
  g.img(P.img('glaze', i)).lathe(x, y, z, [[0.05, 0], [0.1, 0.05 * n]], 10, { ao: (t) => 0.7 + 0.3 * t });
  g.gloss(0xc8c6be).lathe(x, y + 0.05 * n, z, [[0.1, 0], [0.04, -0.03]], 10);
}
function tins(P: Pen, x: number, y: number, z: number, i: number) {
  const g = P.g, one = (a: number, b: number, c: number, k: number) => {
    g.img(P.img('tin', k)).lathe(a, b, c, [[0.055, 0], [0.055, 0.13]], 8);
    g.metal(0xa08a58, 0.4).lathe(a, b + 0.13, c, [[0.055, 0], [0, 0.005]], 8);
  };
  one(x - 0.065, y, z + 0.04, i); one(x + 0.065, y, z + 0.04, i); one(x, y + 0.13, z + 0.04, i + 1);
}
/** Bolts of cloth lying in a pile, ends toward the road. */
function bolts(P: Pen, x: number, y: number, z: number, d: number, i: number) {
  const g = P.g, r = 0.055;
  for (const [a, b, k] of [[-0.11, 0, 0], [0, 0, 1], [0.11, 0, 2], [-0.055, 1, 3], [0.055, 1, 4]] as const) {
    const c = P.img('cloth', i + k);
    g.in(g.f.tilt(x + a, y + r + b * 0.095, z - d / 2, Math.PI / 2), () => {
      g.img(c).lathe(0, 0, 0, [[r, 0], [r, d]], 8);
      g.img(c, 0, S.atlas, 0xb0a8a0).lathe(0, d, 0, [[r, 0], [0, 0.004]], 8);
    });
  }
}
export function crates(P: Pen, x: number, z: number, n: number, k: number) {
  for (let i = 0; i < n; i++) P.g.in(P.g.f.at(x, i * 0.3, z, P.rng.r(-0.12, 0.12)), () => P.clad(P.img('crate', k + (i === 2 ? 1 : 0)), 0, 0, 0, 0.5, 0.3, 0.36));
}
function stool(g: G, x: number, z: number, hex = 0x8e3028) { g.gloss(hex).lathe(x, 0, z, [[0.18, 0], [0.14, 0.4], [0.15, 0.44], [0, 0.45]], 8, { ao: (t) => 0.6 + 0.4 * t }); }

/** Food on a counter from x0 to x1. */
export function serve(P: Pen, k: number, x0: number, x1: number, y: number, z: number, d: number) {
  const g = P.g, r = P.rng, foods = FOOD[k]![1], L = x1 - x0, n = Math.max(2, Math.floor(L / 0.46)), w = L / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * w, f = P.img('food', foods[i % foods.length]!);
    if (k === 1 && i % 2 === 0) steamer(P, x, y, z, 2 + r.i(3));
    else if (k === 3 && i === 0) pot(P, x, y, z);
    else if (k === 4 && i % 2) { P.drum(P.img('rims'), x - 0.08, y, z, 0.08, 0.16, 0xd0ccc4, 8); P.drum(P.img('cups'), x + 0.1, y, z + 0.05, 0.045, 0.26, 0xc8b8a0, 8); }
    else if (k === 0 && i < 2) {
      // Charcoal grill with skewers.
      steel(g, 0x303030).box(x, y, z, w - 0.02, 0.14, d - 0.12, 12);
      g.glow(0xff5a20, 1.0).top(x - w / 2 + 0.04, z - d / 2 + 0.09, x + w / 2 - 0.04, z + d / 2 - 0.09, y + 0.1);
      P.heap(f, x, y + 0.15, z, w - 0.1, d - 0.2, 0.02);
    } else tray(P, f, x, y, z, w - 0.08, d - 0.1, k === 2 ? 0x8a6644 : 0x9a9c9c);
  }
  if (L > 1.4) P.card(P.img('sauces'), x1 - 0.2, y + 0.18, z - d / 2 + 0.04, 0.18, 0.3);
}

/** Canvas awning from a high back edge to a low front edge, with a valance. */
function awning(P: Pen, x0: number, x1: number, zb: number, yb: number, zf: number, yf: number, hex: number, striped: boolean, val = 0.22) {
  const g = P.g, w = x1 - x0, d = zf - zb, nu = Math.max(2, Math.round(w / (P.hi ? 0.5 : 0.75))), bays = Math.max(1, Math.round(w / 1.5));
  const skin = () => (striped ? g.m(S.stripe, hex) : g.img(P.img('canvas'), 0, S.atlas, mixHex(hex, 0xffffff, 0.08)));
  skin();
  canopy(g, nu, 2, (u, v) => [x0 + u * w, mix(yf, yb, v) - 0.05 * Math.sin(v * Math.PI) - 0.035 * Math.sin(((u * bays) % 1) * Math.PI), mix(zf, zb, v)], w, d, [0.36, 0.29, 0.22]);
  valance(P, x0, x1, zf, yf, val, hex, striped);
  // Side cheeks.
  cloth(g, hex);
  for (const x of [x0, x1]) {
    const a: V = [x, yf - val * 0.8, zf], b: V = [x, yf, zf], c: V = [x, yb, zb], e: V = [x, yb - val * 0.6, zb];
    face(g, a, e, c, b, [1, 0, 0]); face(g, a, e, c, b, [-1, 0, 0]);
  }
  steel(g, 0x6a6c6c).bar([x0, yf - 0.02, zf - 0.03], [x1, yf - 0.02, zf - 0.03], 0.035);
}

/** Hanging hem along x. */
export function valance(P: Pen, x0: number, x1: number, z: number, y: number, val: number, hex: number, striped: boolean) {
  const g = P.g, w = x1 - x0, n = Math.max(3, Math.round(w / 0.3)), f = g.f;
  if (striped) g.m(S.stripe, hex); else cloth(g, hex);
  const q = (p: V, r: V, s: V, t: V) => g.quadW(f.p(...p), f.p(...r), f.p(...s), f.p(...t), 0.9, 1, [p[0] - x0, p[1], r[0] - x0, r[1], s[0] - x0, s[1], t[0] - x0, t[1]]);
  for (const side of [1, -1]) {
    const draw = () => {
      const zz = z + (side > 0 ? 0 : -0.005), lo = y - val;
      for (let i = 0; i < n; i++) {
        let a = x0 + (w * i) / n, b = a + w / n;
        if (side < 0) [a, b] = [b, a];
        const m = (a + b) / 2, k = (b - a) * 0.28;
        if (striped) { q([a, lo + 0.05, zz], [b, lo + 0.05, zz], [b, y, zz], [a, y, zz]); q([m - k, lo, zz], [m + k, lo, zz], [b, lo + 0.05, zz], [a, lo + 0.05, zz]); }
        else { const sag = (u: number) => lo - 0.02 * Math.sin(u * 5); q([a, sag(a), zz], [b, sag(b), zz], [b, y, zz], [a, y, zz]); }
      }
    };
    if (side > 0) draw(); else P.lit(0.28, draw);
  }
}

/** Pitched gazebo roof over a rectangle. */
function tent(P: Pen, x0: number, x1: number, z0: number, z1: number, y: number, rise: number, hex: number) {
  const g = P.g, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, half = Math.max(0, (x1 - x0 - (z1 - z0)) / 2);
  const C: V[] = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
  const R: V[] = [[cx - half, y + rise, cz], [cx + half, y + rise, cz], [cx + half, y + rise, cz], [cx - half, y + rise, cz]];
  for (let i = 0; i < 4; i++) {
    const a = C[i]!, b = C[(i + 1) % 4]!, ra = R[i]!, rb = R[(i + 1) % 4]!;
    g.img(P.img('canvas'), 0, S.atlas, mixHex(hex, 0xffffff, 0.08));
    canopy(g, 3, 2, (u, v) => {
      const e: V = [mix(a[0], b[0], u), y, mix(a[2], b[2], u)], t: V = [mix(ra[0], rb[0], u), y + rise, cz];
      return [mix(e[0], t[0], v), mix(e[1], t[1], v) - 0.06 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI), mix(e[2], t[2], v)];
    }, 2, 1, [0.36, 0.29, 0.22]);
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), yaw = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
    g.in(g.f.at(a[0], 0, a[2], yaw), () => valance(P, 0, L, 0, y, 0.22, hex, false));
  }
}

/** Lit sign in a slim frame, facing +z. */
export function fascia(P: Pen, r: Rect, x: number, y: number, z: number, w: number, frame: number, em = 0.16, two = false) {
  const g = P.g, h = w / P.aspect(r);
  wood(g, frame).bx(x - w / 2 - 0.04, y - 0.04, z - 0.06, x + w / 2 + 0.04, y + h + 0.04, z);
  g.board(r, em, 0xd8d0c8).panel(x - w / 2, y, x + w / 2, y + h, z + 0.005);
  if (two) g.back(x - w / 2, y, x + w / 2, y + h, z - 0.065);
  return h;
}

/** Sign carried on the front edge of a roof, above it where there is headroom. */
function mount(P: Pen, r: Rect, y: number, z: number, w: number, frame: number, room: number) {
  const g = P.g, up = room > (w / P.aspect(r)) * 0.8;
  w = up ? Math.min(w, (room + 0.1) * P.aspect(r)) : w * 0.8;
  const h = w / P.aspect(r), y0 = up ? y - 0.1 : y - h + 0.04;
  fascia(P, r, 0, y0, z + 0.08, w, frame);
  steel(g);
  for (const s of [-0.35, 0.35]) {
    g.bar([s * w, y - 0.05, z - 0.1], [s * w, y0 + h * 0.5, z + 0.03], 0.035);
    if (up) g.bar([s * w, y0 + h * 0.8, z + 0.03], [s * w, y + 0.12, z - 0.6], 0.03);
  }
}

/** Upright blade sign reaching toward the road from (x, z). */
function blade(P: Pen, r: Rect, x: number, y: number, z: number, h: number, frame: number) {
  const g = P.g, w = h * P.aspect(r);
  steel(g).bar([x, y + h + 0.06, z - 0.15], [x, y + h + 0.06, z + w + 0.2], 0.035);
  g.bar([x, y - 0.3, z - 0.13], [x, y + h + 0.1, z - 0.13], 0.05);
  g.in(g.f.at(x, y, z + 0.12 + w / 2, Math.PI / 2), () => {
    wood(g, frame).bx(-w / 2 - 0.03, -0.03, -0.025, w / 2 + 0.03, h + 0.03, 0.025);
    g.board(r, 0.2, 0xd8d0c8).panel(-w / 2, 0, w / 2, h, 0.03); g.back(-w / 2, 0, w / 2, h, -0.03);
  });
}

// ------------------------------------------------------------------ goods

/** A run of photographed goods standing between x0 and x1, each panel turned a little toward drivers. */
export function rowOf(P: Pen, groups: string[], x0: number, x1: number, y: number, z: number, h: number, near: number, seed: number) {
  const L = x1 - x0, n = Math.max(1, Math.round(L / (h * 3.4))), w = L / n;
  for (let i = 0; i < n; i++) {
    const grp = groups[(i + seed) % groups.length]!, src = P.img(grp, seed * 3 + i * 2 + 1);
    const hh = Math.min(h * 1.15, Math.max(h * 0.8, w / P.aspect(src)));
    const a = P.aspect(src), want = w / hh;
    const r = a > want ? P.crop(src, want, P.rng.next()) : src;
    const ww = Math.min(w, hh * a);
    P.stand(r, x0 + (i + 0.5) * w, y, z, ww, near * 0.12, 0.04, 0xe8e2da, hh);
  }
}

/** Goods on a counter from x0 to x1, stepping up toward the back. */
export function wares(P: Pen, k: number, x0: number, x1: number, y: number, z: number, d: number, near: number, seed: number) {
  const g = P.g, r = P.rng, t = GOODS[k]!, L = x1 - x0, zf = z + d / 2, zb = z - d / 2;
  const riser = (zz: number, h: number) => cloth(g, k % 2 ? 0x4a3430 : 0x3a3436).bx(x0, y, zb, x1, y + h, zz, 8 | 32, 0.7);
  if (t.front === 'none') {
    riser(z - d * 0.05, 0.14);
    rowOf(P, t.rows, x0, x1, y + 0.14, z - d * 0.12, 0.3, near, seed + 1);
    rowOf(P, t.rows, x0 + 0.05, x1 - 0.05, y, zf - 0.1, 0.24, near, seed);
  } else {
    const back = z - d * 0.15;
    riser(back, 0.18);
    rowOf(P, t.rows, x0, x1, y + 0.18, back - 0.06, 0.28, near, seed);
    const n = Math.max(2, Math.floor(L / 0.38)), w = L / n, zz = (zf + back) / 2, dd = Math.min(0.3, zf - back - 0.04);
    for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * w, j = i + seed;
      if (t.front === 'dry') {
        const c = P.img('dry', k === 9 ? 3 : [0, 1, 2, 4, 5, 6, 7][j % 7]!);
        if (k !== 9 && i % 3 === 2) basket(P, c, x, y, zz, Math.min(0.17, dd / 2)); else bin(P, c, x, y, zz, w - 0.05, dd);
      } else if (t.front === 'jar') {
        if (i % 3 === 1) { bowls(P, x - 0.08, y, zz, 3, j); bowls(P, x + 0.1, y, zz + 0.03, 2, j + 1); }
        else { jar(P, x - 0.07, y, zz - 0.03, r.r(0.2, 0.28), j); jar(P, x + 0.1, y, zz + 0.05, r.r(0.13, 0.18), j + 1); }
      } else if (t.front === 'tin') {
        if (i % 3 === 2) jar(P, x, y, zz, 0.22, j + 1); else tins(P, x, y, zz, j);
      } else bolts(P, x, y, zz, dd, j);
    }
  }
  // Price card on a stick.
  const px = x0 + L * r.r(0.25, 0.75);
  steel(g, 0x6a5a48).bx(px - 0.006, y, zf - 0.03, px + 0.006, y + 0.36, zf - 0.018, 12);
  P.card(P.img('price', seed), px, y + 0.46, zf - 0.01, 0.13, near * 0.4, 0, 0xd8d0c8);
}

/** Clothes on a rail between x0 and x1. */
function clothes(P: Pen, x0: number, x1: number, y: number, z: number, h: number, seed: number, yaw = 0) {
  const L = x1 - x0, src = P.img('rack', seed), n = Math.max(1, Math.round(L / (h * P.aspect(src)))), w = L / n;
  for (let i = 0; i < n; i++) {
    const c = P.img('rack', seed + i), r = P.crop(c, w / h, (i * 0.37) % 1);
    P.stand(r, x0 + (i + 0.5) * w, y - h, z, w, yaw, 0, 0xe0dad2, h);
  }
}

export function hanging(P: Pen, what: Hang, k: number, x0: number, x1: number, y: number, z: number, near: number) {
  const g = P.g, r = P.rng;
  if (what === 'none') return;
  steel(g, 0x8a8c8c).bar([x0, y, z], [x1, y, z], 0.025);
  if (what === 'shirt') { clothes(P, x0 + 0.05, x1 - 0.05, y, z, 0.72, k); return; }
  const gap = what === 'lamp' ? 0.42 : what === 'bag' ? 0.4 : 0.42;
  for (let x = x0 + 0.22, i = 0; x < x1 - 0.18; x += gap, i++) {
    const yaw = near * r.r(0.5, 1.0);
    if (what === 'knot') P.card(P.img(i % 3 === 2 ? 'crackers' : 'knot', i), x, y, z, 0.62, yaw, 0.04);
    else if (what === 'bag') P.card(P.img('bag', i + k), x, y - 0.03, z, 0.42, yaw);
    else if (what === 'fan') {
      steel(g, 0x3a3028).bx(x - 0.006, y - 0.5, z - 0.006, x + 0.006, y, z + 0.006, 12);
      for (let j = 0; j < 2; j++) P.card(P.img('fan', i + j), x, y - 0.05 - j * 0.28, z, 0.22, yaw);
    } else lantern(P, x, y, z, 0.16, REDS[i % 5]!, i % 2 === 0, 1.2, 0.06 + (i % 2) * 0.12);
  }
}

/** Picture laid along a low front in panels near its true scale. */
export function band(P: Pen, src: Rect, x0: number, x1: number, y0: number, y1: number, z: number, seed: number, hex = 0xd0c8c0) {
  const L = x1 - x0, h = y1 - y0, n = Math.max(1, Math.round(L / (h * P.aspect(src)))), w = L / n;
  for (let i = 0; i < n; i++) {
    let r = P.crop(src, w / h, ((seed + i) * 0.41) % 1);
    if ((seed + i) % 2) r = [r[2], r[1], r[0], r[3]];
    P.g.img(r, 0, S.atlas, hex).panel(x0 + i * w, y0, x0 + (i + 1) * w, y1, z, 0.7, 0.95);
  }
}

/** Counter from x0 to x1 whose front is at z. */
export function counter(P: Pen, k: number, x0: number, x1: number, top: number, z: number, d: number, style: number, seed: number, light: number) {
  const g = P.g, L = x1 - x0, t = GOODS[k]!;
  if (style === 1) {
    // Pleated skirt with cloths hung over it.
    const src = P.img('skirt', seed), n = Math.max(4, Math.round(L / 0.2));
    cloth(g, 0x3a2a28).bx(x0, 0.04, z - d, x1, top, z - 0.06, 8 | 16, 0.55);
    P.lit(0.12, () => {
      g.img(src, 0, S.atlas, 0xe0d8d0).grid(n, 1, (u, v) => [mix(x0, x1, u), mix(0.04, top, v), z - 0.05 + (Math.round(u * n) % 2) * 0.035 * (1 - v * 0.7)]);
      const m = Math.max(2, Math.floor(L / 0.6));
      for (let i = 0; i < m; i++) {
        const x = mix(x0, x1, (i + 0.5) / m);
        if ((i + seed) % 3 === 1) P.card(P.img('price', seed + i), x, top - 0.22, z, 0.18, 0, 0, 0xd8d0c8);
        else if (t.hang === 'bag') P.card(P.img('bag', i + seed), x, top - 0.08, z + 0.005, 0.4);
        else if (t.hang === 'shirt') P.card(P.img('shirt', i + seed), x, top - 0.04, z + 0.005, 0.56);
        else P.pic(P.img('cloth', seed + i), x - 0.16, 0.14 + (i % 2) * 0.08, x + 0.16, top - 0.02, z, 0, 0xc8c0b8);
      }
    }, light);
    cloth(g, [0x6a2422, 0x2c3450, 0x5a4030, 0x5e2a34][seed % 4]!).bx(x0 - 0.01, top - 0.03, z - d, x1 + 0.01, top, z - 0.02, 8);
    return;
  }
  wood(g, BENCH).bx(x0 - 0.03, top - 0.05, z - d - 0.02, x1 + 0.03, top, z, 0);
  const zb = z - Math.min(0.32, d - 0.05);
  g.flat(0x241e1a).bx(x0, 0.04, z - d, x1, top - 0.05, zb - 0.01, 8 | 4, 0.6);
  wood(g, BENCH);
  for (const x of [x0 + 0.03, x1 - 0.03, ...(L > 2 ? [(x0 + x1) / 2] : [])]) g.box(x, 0, z - 0.07, 0.05, top - 0.05, 0.05, 12);
  g.bx(x0, 0.06, z - d, x1, 0.1, z - 0.06, 8);
  if (style === 0) {
    // Two shelves of stock.
    g.bx(x0, 0.4, zb, x1, 0.43, z - 0.06, 32);
    g.flat(0x1e1a18).panel(x0, 0.1, x1, top - 0.05, zb);
    P.lit(0.2, () => {
      rowOf(P, t.rows, x0 + 0.06, x1 - 0.06, 0.43, z - 0.14, 0.27, 0, seed + 2);
      rowOf(P, t.rows, x0 + 0.06, x1 - 0.06, 0.1, z - 0.16, 0.26, 0, seed + 4);
    }, light);
  } else {
    // Stock stored underneath.
    P.lit(0.22, () => band(P, P.img('under', k === 9 ? 2 : seed % 2), x0 + 0.03, x1 - 0.03, 0.1, top - 0.05, zb, seed), light);
    const x = mix(x0, x1, seed % 2 ? 0.25 : 0.75);
    P.lit(0.15, () => P.stand(P.img('sack'), x, 0.1, z - 0.1, 0.34, 0.2, 0, 0xb8b0a8), light);
  }
}

// ------------------------------------------------------------------ steel-framed market stall

export function stall(P: Pen, o: Slot) {
  const g = P.g, r = P.rng, hw = o.w / 2, D = o.d, near = o.near, zb = -D, food = !!o.food;
  const k = o.i % (food ? FOOD.length : GOODS.length), t = GOODS[k]!;
  const hex = CANVAS[(o.i * 3 + (o.i / 10 | 0)) % CANVAS.length]!, frame = o.i % 3 === 2 ? 0x74787a : 0x2c2e30;
  const td = Math.min(0.72, D * 0.45), top = food ? 0.88 : 0.78, deep = D - td > 0.68;
  const H = Math.min(2.55, o.top - 0.5), rise = Math.min(o.tent ? 0.8 : 0.6, o.top - H - 0.05), zf = Math.min(o.reach, o.tent ? 0.5 : o.bay ? 1.1 : 0.9);
  const light = o.i % 3 === 1 ? TUBE : WARM;

  P.lamp(0, H - 0.2, -D * 0.4, 1.4, 3.2, light);
  P.lamp(0, 2.0, 0.8, 0.45, 2.6, light);
  P.lamp(near * (hw + 0.7), 1.8, -D * 0.4, 0.4, 2.2, light);

  if (o.step) g.m(M.concrete, 0x6a645c).bx(-hw, -o.step - 0.05, Math.max(zb, -1.2), hw, 0.02, 0, 8 | 32, 0.6);

  // Steel frame.
  steel(g, frame);
  const yAt = (z: number) => (o.tent ? H : mix(H - 0.1, H + rise, (zf - z) / (zf - zb)));
  for (const sx of [-1, 1]) for (const z of [-0.05, zb + 0.04]) {
    g.box(sx * (hw - 0.03), 0, z, 0.05, yAt(z), 0.05, 12);
    if (!o.bay) g.box(sx * (hw - 0.03), 0, z, 0.16, 0.02, 0.16);
  }
  for (const z of [-0.05, zb + 0.04]) g.bar([-hw, yAt(z) - 0.05, z], [hw, yAt(z) - 0.05, z], 0.04);
  for (const sx of [-1, 1]) g.bar([sx * (hw - 0.03), yAt(zf) - 0.04, zf], [sx * (hw - 0.03), yAt(zb) - 0.04, zb], 0.04);

  // Counter and what it carries.
  const L0 = -hw + 0.08, L1 = hw - 0.08;
  if (food) {
    P.lit(0.2, () => g.m(S.planks, [0x7a3a2c, 0x8a6444, 0x3e5e58, 0x6a3a4a, 0x6a4a32][k]!).bx(L0, 0.08, -td, L1, top - 0.04, -0.06, 8 | 4, 0.6), light);
    g.flat(0xa8aaaa, 0.4).bx(L0 - 0.03, top - 0.04, -td - 0.02, L1 + 0.03, top, 0, 0);
    g.flat(0x2a2a2a).bx(L0 + 0.04, 0, -td, L1 - 0.04, 0.08, -0.1, 12);
    const m = P.img('menu', k), mh = 0.4, mw = Math.min(o.w - 0.5, mh * P.aspect(m));
    g.flat(0x2a2624).bx(-mw / 2 - 0.03, 0.33, -0.06, mw / 2 + 0.03, 0.39 + mh, -0.04);
    g.board(P.crop(m, mw / mh), 0.12, 0xd8d0c8).panel(-mw / 2, 0.36, mw / 2, 0.36 + mh, -0.035);
    P.lit(0.3, () => serve(P, k, -hw + 0.15, hw - 0.15, top, -td / 2 - 0.02, td - 0.08), light);
  } else {
    const style = t.hang === 'shirt' ? (o.i % 2 ? 1 : 0) : [0, 1, 2, 0][(o.i + (o.i / 10 | 0)) % 4]!;
    counter(P, k, L0, L1, top, 0, td, style, o.i, light);
    P.lit(0.3, () => wares(P, k, -hw + 0.12, hw - 0.12, top, -td / 2 - 0.02, td - 0.08, near, o.i), light);
  }

  // Back wall.
  const wh = o.tent ? H - 0.05 : H + rise - 0.1;
  g.img(P.img('canvas'), 0, S.atlas, scaleHex(hex, 0.8)).bx(-hw, 0, zb - 0.02, hw, wh, zb + 0.02, 8 | 4, 0.6);
  const src = food ? P.img('kitchen', FOOD[k]![0]) : P.img('wall', t.wall);
  const pic = P.crop(src, (o.w - 0.16) / (wh - 0.75), r.next());
  P.lit(0.32, () => { g.img(pic, 0, S.atlas, 0xece6de); sheet(g, -hw + 0.08, 0.7, hw - 0.08, wh - 0.05, zb + 0.03, 0.9, 0.85); }, light);
  const hang: Hang = food ? 'none' : t.hang;
  if (deep && D > 1.5) {
    wood(g, 0x7a5a3c).bx(-hw + 0.08, 0.68, zb, hw - 0.08, 0.72, zb + 0.3, 32);
    P.lit(0.25, () => {
      if (food) { pot(P, -near * (hw - 0.45), 0.72, zb + 0.2, 0.15, 0.24); P.drum(P.img('rimsRed'), near * (hw - 0.4), 0.72, zb + 0.15, 0.1, 0.25, 0x9a3a30, 8); }
      else if (hang === 'none') rowOf(P, t.rows, -hw + 0.12, hw - 0.12, 0.72, zb + 0.22, 0.3, near, o.i + 3);
      else hanging(P, hang, k + o.i, -hw + 0.1, hw - 0.1, H - 0.15, zb + 0.35, near);
    }, light);
  }

  // The end that faces drivers.
  g.in(end(g, near, hw, -D / 2), () => {
    const e = D / 2 - 0.1;
    if (food) {
      const bw = Math.min(0.62, D * 0.45), bh = bw * 1.5, c = near * (e - bw / 2 - 0.05), yb = top + 0.12;
      steel(g, frame).bx(c - bw / 2 - 0.03, yb - 0.03, -0.02, c + bw / 2 + 0.03, yb + bh + 0.03, 0.03);
      g.board(P.img('board', k), 0.14, 0xd8d0c8).panel(c - bw / 2, yb, c + bw / 2, yb + bh, 0.035);
      P.card(P.img('carriers', o.i), -near * (e - 0.3), H - 0.3, 0.05, 0.34, 0.2);
      steel(g, 0x8a8c8c).bar([-e - 0.08, H - 0.3, 0.04], [e + 0.08, H - 0.3, 0.04], 0.025);
      g.bar([c, yb + bh, 0], [c, H - 0.3, 0.04], 0.02);
    } else if (hang === 'shirt') {
      steel(g, 0x8a8c8c).bar([-e - 0.08, H - 0.25, 0.06], [e + 0.08, H - 0.25, 0.06], 0.025);
      P.lit(0.25, () => clothes(P, -e, e, H - 0.25, 0.07, 0.8, o.i), light);
    } else if (hang === 'lamp') {
      steel(g, 0x8a8c8c).bar([-e - 0.08, H - 0.2, 0.04], [e + 0.08, H - 0.2, 0.04], 0.025);
      for (let x = -e + 0.2, i = 0; x < e - 0.15; x += 0.4, i++) lantern(P, x, H - 0.2, 0.1, 0.17, REDS[i % 5]!, i % 2 === 1, 1.2, 0.08 + (i % 2) * 0.25);
    } else {
      // A rack of goods kept near its true scale.
      const s = P.img('peg', t.peg), ph = Math.min(H - 1.25, (e * 2) / P.aspect(s)), pw = ph * P.aspect(s);
      const c = near * (e - pw / 2), y1 = H - 0.22;
      g.flat(0x3e3630).bx(c - pw / 2, y1 - ph, -0.03, c + pw / 2, y1, 0);
      steel(g, frame); for (const q of [-0.3, 0.3]) g.bx(c + q * pw - 0.01, y1, -0.02, c + q * pw + 0.01, H + (o.tent ? 0 : 0.2), 0, 12);
      P.lit(0.3, () => P.pic(s, c - pw / 2 + 0.03, y1 - ph + 0.03, c + pw / 2 - 0.03, y1 - 0.03, 0.005, 0, 0xece6de), light);
      // Goods on a ledge below the rack.
      wood(g, BENCH).bx(c - pw / 2, y1 - ph - 0.03, -0.03, c + pw / 2, y1 - ph, 0.16, 0);
      P.lit(0.25, () => rowOf(P, t.rows, c - pw / 2, c + pw / 2, y1 - ph, 0.1, 0.2, 0, o.i + 5), light);
    }
    // Stock under the end of the counter.
    const a = -near * (D / 2 - 0.06), b = -near * (D / 2 - td);
    if (!food) P.lit(0.15, () => band(P, P.img('under', o.i % 2), Math.min(a, b), Math.max(a, b), 0.1, top - 0.06, -0.075, o.i), light);
  });
  if (hang !== 'none') P.lit(0.2, () => {
    if (!deep || D <= 1.5) hanging(P, hang, k, -hw + 0.1, hw - 0.1, H - 0.22, -0.15, near);
    else hanging(P, hang, k + 1, near > 0 ? hw - 1.2 : -hw + 0.1, near > 0 ? hw - 0.1 : -hw + 1.2, H - 0.22, -0.12, near);
  }, light);
  if (food) {
    const m = P.img('menu', k), mw = Math.min(o.w - 0.6, 1.5), mh = mw / P.aspect(m);
    g.flat(0x2a2624).bx(-mw / 2 - 0.03, H - 0.33 - mh, -0.2, mw / 2 + 0.03, H - 0.27, -0.17);
    g.board(m, 0.14, 0xd8d0c8).panel(-mw / 2, H - 0.3 - mh, mw / 2, H - 0.3, -0.165);
    steel(g); for (const s of [-0.4, 0.4]) g.bx(s * mw - 0.01, H - 0.3, -0.19, s * mw + 0.01, yAt(-0.18), -0.17, 12);
  }

  // Roof, sign and lights.
  const sign = P.img(food ? 'fsign' : 'gsign', k);
  if (o.tent) {
    tent(P, -hw - 0.12, hw + 0.12, zb - 0.12, zf, H, rise, hex);
    const sw = Math.min(1.5, o.w - 0.8);
    fascia(P, sign, 0, H - 0.26, zf + 0.07, sw, 0x3a2c22);
  } else {
    awning(P, -hw - 0.1, hw + 0.1, zb - 0.05, H + rise, zf, H - 0.1, hex, o.i % 3 !== 1);
    mount(P, sign, H - 0.12, zf, Math.min(1.6, o.w - 0.7), 0x3a2c22, o.top - H + 0.1);
  }
  g.glow(light, 2.4).bx(-hw * 0.5, H - 0.12, -D * 0.4 - 0.03, hw * 0.5, H - 0.08, -D * 0.4 + 0.03, 4);
  if (!o.tent) for (let x = -hw + 0.25; x < hw - 0.1; x += 0.5) bulb(g, x, H - 0.38 - 0.04 * Math.sin(x * 3), zf - 0.08, 0xffc070, 3, 0.035);
  for (const s of o.i % 2 ? [near] : [-1, 1]) lantern(P, s * (hw - 0.05), H - (o.tent ? 0.2 : 0.3), zf - 0.05, 0.18, REDS[o.i % 5]!, false, 1.3, 0.05);
  if (!food && !o.tent && o.reach > 0.6 && o.i % 2 === 1 && !o.bay && o.top > 3.4) blade(P, P.img('gblade', o.i), -near * (hw - 0.03), H, 0.1, 0.95, 0x3a2c22);

  if (deep) P.person(r.r(-0.4, 0.4) * (o.w / 2.5), -td - Math.min(0.42, (D - td) / 2), near * r.r(0.1, 0.6));
  P.shade(0, -D / 2, o.w, D, 0.5);
  P.tally(food ? 'food' : 'stalls');
}

// ------------------------------------------------------------------ smaller pieces

/** Shallow trestle of goods where no full stall fits. */
export function trestle(P: Pen, o: Slot) {
  const g = P.g, hw = o.w / 2, d = Math.min(0.6, o.d), top = 0.8, k = [0, 1, 3, 5][o.i % 4]!, t = GOODS[k]!;
  P.lamp(0, 2.1, 0.5, 0.9, 2.8);
  if (o.step) g.m(M.concrete, 0x6a645c).bx(-hw, -o.step - 0.05, -d, hw, 0.02, 0, 8 | 32, 0.6);
  counter(P, k, -hw, hw, top, 0, d, 0, o.i, WARM);
  P.lit(0.25, () => wares(P, k, -hw + 0.08, hw - 0.08, top, -d / 2, d - 0.06, o.near, o.i));
  // A frame over the back carrying a sign and goods.
  const H = Math.min(2.5, o.top - 0.5);
  steel(g, 0x2c2e30);
  for (const s of [-1, 1]) g.box(s * (hw - 0.04), top, -d + 0.05, 0.05, H - top, 0.05, 12);
  g.bx(-hw - 0.05, H - 0.05, -d + 0.02, hw + 0.05, H, -d + 0.08);
  fascia(P, P.img('gsign', k), 0, H + 0.02, -d + 0.1, Math.min(1.4, o.w - 0.2), 0x3a2c22, 0.16, true);
  P.lit(0.2, () => hanging(P, t.hang, k, -hw + 0.1, hw - 0.1, H - 0.08, -d + 0.1, o.near));
  P.shade(0, -d / 2, o.w, d, 0.45);
  P.tally('trestles');
}

/** Display rack on two feet, turned toward drivers. */
export function menuStand(P: Pen, i: number, food: boolean) {
  const g = P.g;
  steel(g); for (const s of [-0.3, 0.3]) { g.box(s, 0, 0, 0.05, 0.05, 0.5); g.box(s, 0, -0.02, 0.04, 0.6, 0.04, 12); }
  steel(g, 0x3a3632).bx(-0.4, 0.55, -0.04, 0.4, 1.75, 0.03);
  P.lit(0.45, () => P.pic(P.crop(food ? P.img('chalk', i) : P.img('peg', i), 0.65), -0.35, 0.62, 0.35, 1.7, 0.035, 0, 0xe0d8d0));
  P.blob(0, 0, 0.6, 0.35);
}

/** Clutter beside a stall. */
export function clutter(P: Pen, i: number) {
  const g = P.g;
  P.lamp(0, 2.2, 0.8, 0.6, 3);
  switch (i % 4) {
    case 0: crates(P, 0, 0, 3, i); crates(P, 0.55, -0.05, 2, i + 1); break;
    case 1: P.clad(P.img('carton'), 0, 0, 0, 0.55, 0.4, 0.42, 0xd0c8c0); g.in(g.f.at(0.03, 0.4, 0, 0.3), () => P.clad(P.img('carton', 1), 0, 0, 0, 0.45, 0.34, 0.36, 0xd0c8c0)); crates(P, 0.6, 0, 1, i); break;
    case 2: stool(g, 0, 0); stool(g, 0.05, -0.45, 0x34507a); crates(P, 0.55, 0, 2, i); break;
    default: P.drum(P.img('pot'), 0, 0, 0, 0.22, 0.5, 0x707070); crates(P, 0.55, 0, 2, i + 2);
  }
  P.shade(0.25, 0, 1.1, 0.5, 0.4);
}

/** One bay of the low rail in front of spectators, `L` long. */
export function rail(P: Pen, L: number, i: number, board: boolean) {
  const g = P.g, h = L / 2, H = 0.95;
  // Low kerb.
  g.m(M.granite, 0x8a847c).bx(-h, -0.15, -0.16, h, 0.14, 0.16, 8 | 3, 0.7);
  steel(g, 0x2e3234).box(-h + 0.05, 0.14, 0, 0.1, H - 0.14, 0.1, 12, 0.7);
  g.box(-h + 0.05, H, 0, 0.13, 0.04, 0.13, 0);
  g.bx(-h, 0.26, -0.03, h, 0.31, 0.03, 3);
  wood(g, 0x74543a).bx(-h, H - 0.08, -0.06, h, H - 0.02, 0.06, 3);
  if (board) {
    g.flat(0x2a2420).bx(-h + 0.16, 0.36, -0.02, h - 0.06, H - 0.14, 0.02);
    const r = P.img('race', i), bh = H - 0.54, bw = Math.min(L - 0.3, bh * P.aspect(r));
    P.lit(0.25, () => P.pic(P.crop(r, bw / bh), 0.05 - bw / 2, 0.38, 0.05 + bw / 2, 0.38 + bh, 0.025));
  } else {
    steel(g, 0x3a3e40);
    const n = Math.round(L / (P.hi ? 0.14 : 0.28));
    for (let j = 0; j < n; j++) { const x = -h + 0.2 + (j * (L - 0.3)) / Math.max(1, n - 1); g.bx(x - 0.012, 0.31, -0.012, x + 0.012, H - 0.08, 0.012, 12); }
  }
  if (i % 4 === 1) g.glow(0xffa040, 2.5).box(-h + 0.05, H + 0.04, 0, 0.07, 0.06, 0.07);
}

/** Post with a bracket arm that carries lanterns out over the edge. `reach` runs along +z. */
export function lanternPost(P: Pen, i: number, reach = 1.3, H = 4.3, banner = false) {
  const g = P.g, set = () => steel(g, 0x2c2e30);
  P.lamp(0, H - 0.8, reach * 0.6, 1.2, 3.5, 0xffa060);
  g.m(M.concrete, 0x7a7670).box(0, -0.1, 0, 0.42, 0.45, 0.42, 8, 0.7);
  set().box(0, 0.35, 0, 0.1, H - 0.35, 0.1, 12, 0.7);
  g.box(0, H, 0, 0.2, 0.06, 0.2, 0);
  g.bar([0, H - 0.15, -0.3], [0, H - 0.15, reach], 0.08, 0.1);
  g.bar([0, H - 0.85, 0], [0, H - 0.18, 0.7], 0.05);
  const n = reach > 1 ? 2 : 1;
  for (let j = 0; j < n; j++) lantern(P, 0, H - 0.2, reach - 0.2 - j * 0.55, j ? 0.2 : 0.24, REDS[(i + j * 2) % 5]!, i % 2 === 1, 1.4, 0.1 + j * 0.15);
  if (banner) {
    const r = P.img('banner', i), bh = 1.4, bw = bh / 3;
    set().bar([0, H - 1.2, 0], [0, H - 1.2, bw + 0.2], 0.04);
    g.in(g.f.at(0, H - 1.25 - bh, 0.15 + bw / 2, Math.PI / 2), () => P.lit(0.3, () => { g.img(r).panel(-bw / 2, 0, bw / 2, bh, 0.005); g.back(-bw / 2, 0, bw / 2, bh, -0.005); }, 0xffc8a0));
  }
  P.blob(0, 0, 0.6);
  P.tally('posts');
}

/** Frame over a gap in the stalls, hung with lanterns and a banner. Spans x from -L/2 to L/2. */
export function lanternFrame(P: Pen, L: number, i: number, H = 3.9, reach = 0.9) {
  const g = P.g, h = L / 2, set = () => steel(g, 0x2c2e30);
  P.lamp(0, H - 0.7, reach * 0.5, 1.6, 4.5, 0xffa868);
  for (const s of [-1, 1]) {
    g.m(M.concrete, 0x7a7670).box(s * h, -0.1, 0, 0.36, 0.4, 0.36, 8, 0.7);
    set().box(s * h, 0.3, 0, 0.12, H - 0.3, 0.12, 12, 0.7);
    g.bar([s * h, H - 0.7, 0], [s * (h - 0.6), H - 0.1, 0], 0.06);
    g.bar([s * h, H - 0.1, -0.2], [s * h, H - 0.1, reach + 0.1], 0.07, 0.09);
    g.bar([s * h, H - 0.8, 0], [s * h, H - 0.12, reach * 0.8], 0.05);
    P.blob(s * h, 0, 0.5);
  }
  set();
  g.bx(-h - 0.25, H - 0.16, -0.06, h + 0.25, H, 0.06);
  g.bx(-h - 0.1, H - 0.14, reach - 0.04, h + 0.1, H - 0.06, reach + 0.04);
  const n = Math.max(2, Math.round(L / 0.7));
  for (let j = 0; j < n; j++) {
    const x = -h + ((j + 0.5) * L) / n;
    lantern(P, x, H - 0.14, reach, 0.2, REDS[(i + j) % 5]!, (i + j) % 2 === 0, 1.4, 0.1 + (j % 2) * 0.18);
  }
  const r = P.img('race', (i / 3) | 0), bw = Math.min(L - 1.6, 2.2);
  if (bw > 1.2 && i % 2) fascia(P, r, 0, H + 0.04, 0.04, bw, 0x4a2a1c, 0.16, true);
  else for (const s of [-1, 1]) P.card(P.img('knot', i), s * (h - 0.35), H - 0.16, 0.02, 0.8, 0.8, 0.05);
  P.tally('frames');
}

/** Awning fixed to a facade over a bay. Frame on the facade line. */
export function bayAwning(P: Pen, w: number, y: number, reach: number, i: number) {
  const g = P.g, hw = w / 2, drop = Math.min(0.5, reach * 0.32), yf = y - drop;
  P.lamp(0, yf - 0.5, reach * 0.5, 1.0, 3.2);
  awning(P, -hw, hw, 0.08, y, reach, yf, CANVAS[(i * 3 + 1) % CANVAS.length]!, i % 2 === 0, 0.24);
  steel(g, 0x55585a).bx(-hw, y - 0.06, 0, hw, y + 0.06, 0.12, 32);
  for (const s of [-1, 1]) g.bar([s * (hw - 0.15), y - 0.8, 0.05], [s * (hw - 0.15), yf - 0.03, reach - 0.05], 0.03);
  for (let x = -hw + 0.25; x < hw; x += 0.5) bulb(g, x, yf - 0.3, reach - 0.1, 0xffc070, 3, 0.035);
  for (const s of [-1, 1]) lantern(P, s * (hw - 0.3), yf - 0.2, reach - 0.1, 0.18, REDS[i % 5]!, i % 2 === 1, 1.3, 0.1);
  P.tally('awnings');
}

/** Chevron board on a braced frame; +z faces drivers. */
export function cue(P: Pen, y = 2.1, w = 2.0) {
  const g = P.g, h = w / 2.5, hw = w / 2;
  P.lamp(0, y + h + 0.4, 0.8, 0.8, 3);
  for (const s of [-1, 1]) {
    const x = s * (hw - 0.35);
    g.m(M.concrete, 0x7a7670).box(x, -0.1, -0.1, 0.4, 0.4, 0.5, 8, 0.7);
    steel(g, 0x55585a).box(x, 0.3, -0.1, 0.1, y + h - 0.3, 0.1, 12, 0.7);
    g.bar([x, 0.2, -0.7], [x, y, -0.12], 0.06);
    g.bar([x, 0.2, -0.75], [x, 0.2, -0.1], 0.08);
    g.glow(0xffa020, 4).ball(x, y + h + 0.14, -0.05, 0.08, 8);
  }
  steel(g, 0x2c2e30).bx(-hw - 0.06, y - 0.06, -0.06, hw + 0.06, y + h + 0.06, 0);
  P.box(P.img('chevL'), -hw, y, hw, y + h, 0.006, 0.16);
  P.blob(0, -0.3, 1.2, 0.35);
  P.tally('cues');
}
