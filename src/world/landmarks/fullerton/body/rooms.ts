// Modelled ground-floor rooms seen through clear glass.
import type { Surface, Vec3 } from '../../_kit/kit';
import { hash } from './layout';
import { Bk, F, Hz, Sd, b, box, cbox, globe, q4, rod, soft, turn, with_ } from './model';
import { K } from './palette';

export type RoomKind = 'dine' | 'lounge' | 'bar' | 'lobby' | 'entry' | 'dim';

/** Tessellated interior surface so per-vertex light shows. */
export function sheet(s: Surface, o: Vec3, u: Vec3, w: Vec3, n: Vec3, nu: number, nw: number) {
  b.begin(s);
  const lu = Math.hypot(...u), lw = Math.hypot(...w);
  const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const flip = c[0] * n[0] + c[1] * n[1] + c[2] * n[2] < 0;
  const id: number[] = [];
  for (let j = 0; j <= nw; j++) for (let i = 0; i <= nu; i++) {
    const s1 = i / nu, t = j / nw;
    id.push(b.vert(o[0] + u[0] * s1 + w[0] * t, o[1] + u[1] * s1 + w[1] * t, o[2] + u[2] * s1 + w[2] * t, n[0], n[1], n[2], s1 * lu, t * lw));
    if (i && j) {
      const k = j * (nu + 1) + i, A = id[k - nu - 2], B = id[k - nu - 1], C = id[k], D = id[k - 1];
      if (flip) q4(B, A, D, C); else q4(A, B, C, D);
    }
  }
}
/** Light of the room being furnished, in room space. */
let lightAt: (x: number, y: number, z: number) => number = () => 1;
let dayAt: (z: number) => number = () => 1;
/** Place a piece of furniture; its light is sampled once at its centre. */
function piece(x: number, y: number, z: number, a: number, fn: () => void) {
  const L = lightAt(x, y + 0.6, z);
  with_({ glow: (_x, yy) => L * (0.55 + 0.6 * Math.min(1, Math.max(0, (yy - y) / 1.0))), ao: dayAt(z) }, () => turn(x, z, a, fn));
}

function leg(x: number, y: number, z: number, h: number, s: Surface = K.joinery) {
  F(s, x - 0.02, x + 0.02, y, y + h, z); Sd(s, x, y, y + h, z - 0.02, z + 0.02, 1); Sd(s, x, y, y + h, z - 0.02, z + 0.02, -1);
}

/** Dining chair: rounded seat and a curved, leaning back. */
function chair(s: Surface, x: number, y: number, z: number, a: number) {
  piece(x, y, z, a, () => {
    soft(s, 0, y + 0.4, 0, 0.46, 0.1, 0.46, 0.1, 1);
    const back = (u: number, v: number, o: number): Vec3 => {
      const t = (u - 0.5) * 2.3, r = 0.27 + o;
      return [Math.sin(t) * r, y + 0.48 + v * (0.46 - 0.08 * Math.abs(u - 0.5) * 2), 0.06 - Math.cos(t) * r - v * 0.07];
    };
    b.grid(s, 3, 1, (u, v) => back(u, v, 0));
    b.grid(s, 3, 1, (u, v) => back(u, v, 0.05), { flip: true });
    for (const i of [-0.17, 0.17]) for (const j of [-0.17, 0.17]) leg(i, y, j, 0.4);
  });
}
/** Club sofa or armchair with rolled arms and loose cushions. */
function sofa(s: Surface, x: number, y: number, z: number, a: number, w = 2, cush: Surface = K.linen) {
  piece(x, y, z, a, () => {
    soft(s, 0, y + 0.06, 0, w, 0.3, 0.86, 0.08, 1);
    soft(s, 0, y + 0.3, -0.32, w, 0.62, 0.24, 0.11, 1, -0.06);
    for (const k of [-1, 1]) soft(s, k * (w / 2 - 0.11), y + 0.3, 0.08, 0.22, 0.38, 0.72, 0.1, 1);
    const n = w > 1.4 ? 2 : 1, cw = (w - 0.44) / n;
    for (let i = 0; i < n; i++) {
      const cx = -w / 2 + 0.22 + (i + 0.5) * cw;
      soft(s, cx, y + 0.36, 0.1, cw - 0.02, 0.14, 0.64, 0.07, 1);
      if (n > 1) soft(cush, cx + (i ? 0.25 : -0.25), y + 0.48, -0.14, 0.4, 0.38, 0.14, 0.06, 1, -0.06);
    }
  });
}
function roundTable(top: Surface, x: number, y: number, z: number, r: number, h: number, seg = 12) {
  b.lathe(top, [[0, h - 0.05], [r - 0.02, h - 0.05], [r, h - 0.025], [r - 0.02, h], [0, h]], x, y, z, seg);
  b.lathe(K.brass, [[r * 0.5, 0], [0.06, 0.08], [0.04, h - 0.05]], x, y, z, 6);
}
/** Table or floor lamp with a lit shade. */
export function tableLamp(x: number, y: number, z: number, h = 0.45, k = 1) {
  b.lathe(K.brass, [[0.1 * k, 0], [0.04 * k, 0.06], [0.015, h]], x, y, z, 6);
  b.cylinder(K.shadeIn, x, y + h - 0.04, z, 0.2 * k, 0.26 * k, 8, { rTop: 0.13 * k, top: false });
}

/** Painting in a moulded gilt frame. The canvas is painted in the shader; its seed rides in u. */
function painting(x: number, y: number, z: number, w: number, h: number, seed: number) {
  const t = 0.09;
  box(K.brass, x - w / 2 - t, x + w / 2 + t, y - t, y, z, z + 0.07, 'flrt');
  box(K.brass, x - w / 2 - t, x + w / 2 + t, y + h, y + h + t, z, z + 0.07, 'flrb');
  box(K.brass, x - w / 2 - t, x - w / 2, y, y + h, z, z + 0.07, 'fr');
  box(K.brass, x + w / 2, x + w / 2 + t, y, y + h, z, z + 0.07, 'fl');
  const u = 2 * (Math.floor(seed * 97) % 97);
  b.begin(K.art);
  const v = (i: number, j: number) => b.vert(x - w / 2 + i * w, y + j * h, z + 0.03, 0, 0, 1, u + i * 0.999, j * 0.999);
  q4(v(0, 0), v(1, 0), v(1, 1), v(0, 1));
}

/** Arching leaf from a root. */
function frond(x: number, y: number, z: number, a: number, len: number, rise: number, w: number) {
  const dx = Math.cos(a), dz = Math.sin(a);
  const f = (u: number, v: number): Vec3 => {
    const out = len * v * (1.1 - rise * 0.6), up = len * (rise * 1.5 * v - 0.75 * v * v);
    const s = (u - 0.5) * w * Math.sin(Math.PI * Math.min(0.97, 0.08 + v * 0.95));
    return [x + dx * out - dz * s, y + up - Math.abs(s) * 0.4, z + dz * out + dx * s];
  };
  b.grid(K.plant, 1, 3, f); b.grid(K.plant, 1, 3, f, { flip: true });
}
/** Kentia palm in a glazed pot. */
export function palm(x: number, y: number, z: number, k: number, seed: number) {
  b.lathe(K.pot, [[0.2, 0], [0.31, 0.3], [0.34, 0.58], [0, 0.54]].map(([r, h]) => [r * k, h * k] as [number, number]), x, y, z, 8);
  const y1 = y + 0.5 * k;
  for (let i = 0; i < 3; i++) b.strut(K.plant, [x, y1, z], [x + Math.cos(i * 2.1) * 0.08, y1 + 0.6 * k, z + Math.sin(i * 2.1) * 0.08], 0.02, 3);
  for (let i = 0; i < 9; i++) {
    const r = hash(seed + i * 1.7), a = i * 2.4 + seed;
    frond(x, y1 + (0.25 + 0.4 * r) * k, z, a, (0.9 + 0.4 * r) * k, 0.55 + 0.4 * hash(seed + i), 0.26 * k);
  }
}
/** Flowers in a vase. */
export function bouquet(x: number, y: number, z: number, k = 1) {
  b.lathe(K.pot, [[0.08 * k, 0], [0.14 * k, 0.15 * k], [0.1 * k, 0.32 * k], [0.13 * k, 0.36 * k]], x, y, z, 8);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = i ? 0.17 * k : 0;
    b.ellipsoid(i % 3 ? K.bloom : K.linen, [x + Math.cos(a) * r, y + (0.52 - (i ? 0.08 : 0) + 0.04 * (i % 2)) * k, z + Math.sin(a) * r], 0.1 * k, 5, 3);
  }
  for (let i = 0; i < 5; i++) frond(x, y + 0.33 * k, z, i * 1.26, 0.4 * k, 0.7, 0.12 * k);
}
/** Rug with a border, drawn in the shader. */
function rug(x: number, y: number, z: number, w: number, d: number) {
  b.begin(K.rug);
  const v = (i: number, j: number) => b.vert(x + (i - 0.5) * w, y, z + (0.5 - j) * d, 0, 1, 0, i, j);
  q4(v(0, 0), v(1, 0), v(1, 1), v(0, 1));
}

/** One room behind the openings centred on `xs`. z0 is the glass line. */
export function room(kind: RoomKind, x0: number, x1: number, y0: number, z0: number, xs: readonly number[], seed: number, depth = 7) {
  const z1 = z0 - depth, H = 5.4, y1 = y0 + H, cx = (x0 + x1) / 2, W = x1 - x0;
  const lamps: Vec3[] = xs.map((x, i) => [x, y0 + 3.3, z0 - 2.2 - (i % 2) * 1.6]);
  lamps.push([cx, y0 + 3.0, z1 + 1.2]);
  const level = kind === 'dim' ? 0.12 : 0.7 + 0.4 * hash(seed);
  const light = (x: number, y: number, z: number) => {
    let L = 0.14;
    for (const l of lamps) { const d = (x - l[0]) ** 2 + (y - l[1]) ** 2 + (z - l[2]) ** 2; L += 1.4 / (1 + d / 1.8); }
    return Math.min(2.0, L) * level;
  };
  const day = (_x: number, _y: number, z: number) => Math.max(0.15, 1 - (z0 - z) / depth);
  lightAt = light; dayAt = (z) => day(0, 0, z);
  const wallS = kind === 'bar' ? K.wallG : kind === 'lounge' ? K.wallR : kind === 'lobby' ? K.limestone : K.wall;
  const nu = Math.max(2, Math.round(W / 1.6));
  with_({ glow: light, ao: day }, () => {
    sheet(kind === 'lobby' || kind === 'dine' ? K.floor : K.boards, [x0, y0, z0], [W, 0, 0], [0, 0, -depth], [0, 1, 0], nu, 4);
    sheet(K.ceil, [x0, y1, z0], [W, 0, 0], [0, 0, -depth], [0, -1, 0], nu, 4);
    sheet(wallS, [x0, y0, z1], [W, 0, 0], [0, H, 0], [0, 0, 1], nu, 3);
    sheet(wallS, [x0, y0, z0], [0, 0, -depth], [0, H, 0], [1, 0, 0], 4, 2);
    sheet(wallS, [x1, y0, z0], [0, 0, -depth], [0, H, 0], [-1, 0, 0], 4, 2);
    Bk(wallS, x0, x1, y0, y1, z0 - 0.02);
    // Pilasters and cornice.
    for (let x = x0 + 0.2; x < x1; x += Math.max(2.5, W / Math.max(1, Math.round(W / 5.7)))) cbox(K.ceil, x, y0, z1 + 0.15, 0.5, H, 0.3, 'flr');
    Hz(K.ceil, x0, x1, z1, z1 + 0.4, y1 - 0.4, false); F(K.ceil, x0, x1, y1 - 0.4, y1, z1 + 0.4);
    if (kind === 'dim') { cbox(K.joinery, cx, y0, z1 + 0.6, Math.min(3, W - 1), 2.2, 0.6, 'flrt'); return; }

    xs.forEach((x, i) => {
      const r = hash(seed * 7 + i);
      if (kind === 'dine' || (kind === 'bar' && i % 2)) {
        for (const dz of [1.8, 4.2]) {
          const z = z0 - dz, tx = x + (r - 0.5) * 0.6;
          // Cloth falling in soft folds over a round table.
          b.lathe(K.linen, [[0.68, 0.4], [0.62, 0.74], [0.58, 0.78], [0, 0.78]], tx, y0, z, 10);
          b.lathe(K.joinery, [[0.3, 0], [0.08, 0.08], [0.07, 0.5]], tx, y0, z, 6);
          b.cylinder(K.shadeIn, tx, y0 + 0.78, z, 0.05, 0.12, 5);
          for (let k = 0; k < (dz < 2 ? 3 : 2); k++) {
            const a = r * 6 + k * (dz < 2 ? 2.1 : 3.14);
            chair(kind === 'bar' ? K.velvetG : K.velvet, tx + Math.sin(a) * 0.95, y0, z + Math.cos(a) * 0.95, a + Math.PI);
            if (dz < 2) b.cylinder(K.pot, tx + Math.sin(a) * 0.4, y0 + 0.78, z + Math.cos(a) * 0.4, 0.13, 0.015, 6);
          }
        }
      } else if (kind === 'lounge') {
        const z = z0 - Math.min(2.8, depth - 2.2);
        rug(x, y0 + 0.02, z, 3.4, 2.8);
        roundTable(K.floor, x, y0, z, 0.55, 0.42);
        b.cylinder(K.velvet, x + 0.15, y0 + 0.42, z, 0.14, 0.08, 4);
        sofa(K.linen, x, y0, z - 1.2, 0, 2, K.velvet);
        sofa(K.velvetG, x - 1.5, y0, z, Math.PI / 2, 0.95); sofa(K.velvetG, x + 1.5, y0, z, -Math.PI / 2, 0.95);
        tableLamp(x + 1.35, y0, z - 1.35, 1.35, 1.2);
      } else if (kind === 'lobby') {
        // Plain vestibule: a flight up to a bronze-framed doorway, after the hotel's stepped side entrances.
        const w = Math.min(2.2, Math.min(x - x0, x1 - x) - 0.1), rise = 0.9, zs = z0 - 3.2;
        for (let s = 0; s < 6; s++) {
          const z = zs - s * 0.34, y = y0 + ((s + 1) * rise) / 6;
          F(K.marble, x - w, x + w, y - rise / 6, y, z); Hz(K.marble, x - w, x + w, s === 5 ? z1 : z - 0.34, z, y);
        }
        for (const k of [-1, 1]) {
          Sd(K.marble, x + k * w, y0, y0 + rise, z1, zs - 1.7, k as 1 | -1);
          b.strut(K.brass, [x + k * (w - 0.15), y0 + 0.95, zs], [x + k * (w - 0.15), y0 + rise + 0.95, zs - 2.0], 0.03, 4);
          rod(K.brass, x + k * (w - 0.15), y0, y0 + 0.95, zs); rod(K.brass, x + k * (w - 0.15), y0 + rise, y0 + rise + 0.95, zs - 2.0);
        }
        for (let s = 0; s < 3; s++) F(s % 2 ? K.brass : K.nero, x - 1.5 + s * 0.22, x + 1.5 - s * 0.22, y0 + rise, y0 + 4.6 - s * 0.22, z1 + 0.35 + s * 0.04);
        F(K.shadeIn, x - 0.85, x + 0.85, y0 + rise, y0 + 3.95, z1 + 0.48);
        F(K.brass, x - 0.03, x + 0.03, y0 + rise, y0 + 3.95, z1 + 0.5);
      }
      if (kind !== 'bar' && kind !== 'lobby') {
        painting(x, y0 + 1.75, z1 + 0.32, 1.6, 1.15, r);
        if (kind === 'lounge') {
          cbox(K.joinery, x, y0, z1 + 0.55, 1.8, 0.85, 0.45, 'flrt');
          for (const s of [-0.6, 0.6]) tableLamp(x + s, y0 + 0.85, z1 + 0.55);
        }
      }
      // Potted palm in the corner of alternate bays.
      if (r > 0.5 && kind !== 'lobby' && x + 1.9 < x1 - 0.5) palm(x + 1.9, y0, z0 - 0.9, 1.15, seed + i);
    });
    if (kind === 'bar') {
      const a = x0 + 1, c = x1 - 1;
      soft(K.joinery, cx, y0, z1 + 1.6, c - a, 1.05, 0.6, 0.25, 2);
      soft(K.floor, cx, y0 + 1.05, z1 + 1.6, c - a + 0.12, 0.06, 0.75, 0.3, 1);
      F(K.shelf, a, c, y0 + 1.2, y0 + 3.4, z1 + 0.35);
      for (let y = 1.2; y < 3.5; y += 0.42) cbox(K.brass, cx, y0 + y, z1 + 0.45, c - a, 0.03, 0.2, 'ftb');
      for (let x = a + 0.6; x < c - 0.3; x += 1.1) {
        b.lathe(K.brass, [[0.12, 0], [0.035, 0.72]], x, y0, z1 + 2.4, 4);
        b.lathe(K.velvet, [[0.2, 0.7], [0.21, 0.8], [0, 0.83]], x, y0, z1 + 2.4, 7);
      }
    }
    if (kind === 'dine') { Sd(K.shelf, x0 + 0.05, y0 + 1.2, y0 + 3.2, z1 + 1, z1 + 4, 1); }
  });
  if (kind === 'dim') return;
  with_({ glow: light, ao: day }, () => { for (const [x, y, z] of lamps) { rod(K.brass, x, y, y1, z); b.cylinder(K.brass, x, y + 0.2, z, 0.5, 0.05, 8, { bottom: true }); } });
  with_({ glow: level }, () => {
    for (const [x, y, z] of lamps) for (let k = 0; k < 4; k++) globe(K.inLamp, x + Math.cos(k * 1.571) * 0.45, y + 0.1, z + Math.sin(k * 1.571) * 0.45, 0.14, 5);
  });
}
