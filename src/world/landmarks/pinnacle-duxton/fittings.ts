import type { MeshBuilder, Surf, Vec2, Vec3 } from '../_kit/kit';
import type { Flight } from './grounds';
import { M } from './palette';
import { along, blk, cube, front, quadUV } from './shapes';

// Repeating run of wide panels: [width, tone].
const PANELS: [number, number][] = [[1.1, 0], [0.3, 2], [1.2, 1], [0.6, 0], [0.8, 2], [0.5, 0], [1.3, 1], [0.9, 0], [0.35, 1], [0.7, 2], [1.2, 0], [0.8, 1]];
const PERIOD = PANELS.reduce((s, p) => s + p[0] + 0.06, 0);

/** Striped panel cladding in a wall frame. `top` may vary along x for raked walls. */
export function panels(b: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z = 0, seed = 0, y1b = y1) {
  if (x1 - x0 < 0.05) return;
  const top = (x: number) => y1 + ((y1b - y1) * (x - x0)) / (x1 - x0);
  const sheet = (s: Surf, zz: number) => quadUV(b, s, [[x0, y0, zz], [x1, y0, zz], [x1, y1b, zz], [x0, y1, zz]], [0, 0, 1], [[x0 + seed * 3, y0], [x1 + seed * 3, y0], [x1 + seed * 3, y1b], [x0 + seed * 3, y1]]);
  if (b.lod > 0) { sheet(M.stripes, z); return; }
  sheet(M.shade, z - 0.12);
  const tones = [M.finWhite, M.finGrey, M.finDark];
  let x = Math.floor((x0 + seed) / PERIOD) * PERIOD - seed, i = 0;
  while (x < x1) {
    const [w, t] = PANELS[i++ % PANELS.length];
    const a = Math.max(x0, x), e = Math.min(x1, x + w);
    if (e - a > 0.03) {
      const zz = z + (t === 0 ? 0.04 : 0), s = tones[t];
      if (y1 === y1b) cube(b, s, a, y0, z - 0.12, e, y1, zz, 'kbt');
      else {
        const ta = top(a), te = top(e);
        if (Math.max(ta, te) > y0 + 0.05) {
          quadUV(b, s, [[a, y0, zz], [e, y0, zz], [e, Math.max(y0, te), zz], [a, Math.max(y0, ta), zz]], [0, 0, 1], [[a, y0], [e, y0], [e, te], [a, ta]]);
          cube(b, s, a, y0, z - 0.12, e, Math.max(y0, Math.min(ta, te)), zz, 'fkbt');
        }
      }
    }
    x += w + 0.06;
  }
}

/** Railing in a wall frame along x, optionally sloped. */
export function rail(b: MeshBuilder, x0: number, x1: number, y0: number, z: number, y1 = y0, h = 1.1) {
  if (b.lod > 0 || x1 - x0 < 0.1) return;
  b.beam(M.post, [x0, y0 + h, z], [x1, y1 + h, z], 0.06);
  quadUV(b, M.barsDark, [[x0, y0, z], [x1, y1, z], [x1, y1 + h, z], [x0, y0 + h, z]], [0, 0, 1], [[0, 0], [x1 - x0, 0], [x1 - x0, h], [0, h]]);
  const n = Math.max(1, Math.round((x1 - x0) / 3));
  for (let i = 0; i <= n; i++) blk(b, M.post, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, z, 0.06, h, 0.06, 'bt');
}

/** Solid flight between two plan points, filled down to `foot`. */
export function run(b: MeshBuilder, f: Flight, o: { top?: Surf; side?: Surf; foot?: number; steps?: number; rails?: number[]; sides?: number[] } = {}) {
  const { top = M.slab, side = M.concrete, foot = Math.min(f.y0, f.y1) - 0.5, steps = 0, rails = [], sides = [-1, 1] } = o, h = f.w / 2;
  along(b, f.a, f.b, (l) => {
    const P = (x: number, y: number, z: number): Vec3 => [x, y, z];
    const sl = (f.y1 - f.y0) / l, n = Math.hypot(1, sl);
    for (const s of sides) quadUV(b, side, [P(0, foot, s * h), P(l, foot, s * h), P(l, f.y1, s * h), P(0, f.y0, s * h)], [0, 0, s], [[0, foot], [l, foot], [l, f.y1], [0, f.y0]]);
    if (f.y1 > foot + 0.6) quadUV(b, side, [P(l, foot, -h), P(l, foot, h), P(l, f.y1, h), P(l, f.y1, -h)], [1, 0, 0], [[0, foot], [f.w, foot], [f.w, f.y1], [0, f.y1]]);
    if (steps && b.lod === 0) {
      for (let i = 0; i < steps; i++) {
        const y = f.y0 + ((f.y1 - f.y0) * (i + 1)) / steps;
        cube(b, top, (l * i) / steps, y - Math.abs(f.y1 - f.y0) / steps - 0.02, -h, (l * (i + 1)) / steps, y, h, 'bfkr');
      }
    } else quadUV(b, top, [P(0, f.y0, h), P(l, f.y1, h), P(l, f.y1, -h), P(0, f.y0, -h)], [-sl / n, 1 / n, 0], [[0, f.w], [l, f.w], [l, 0], [0, 0]]);
    for (const z of rails) rail(b, 0, l, f.y0, z, f.y1);
  });
}

export function lampPost(b: MeshBuilder, p: Vec2, y: number, h = 4) {
  blk(b, M.post, p[0], y, p[1], 0.14, h, 0.14, 'bt');
  blk(b, M.lamp, p[0], y + h, p[1], 0.3, 0.5, 0.3, '');
  blk(b, M.post, p[0], y + h + 0.5, p[1], 0.4, 0.08, 0.4, '');
}

/** Folded bench: a zigzag of seat slabs. */
export function zigzag(b: MeshBuilder, s: Surf, n = 3) {
  for (let i = 0; i < n; i++) b.at((i - (n - 1) / 2) * 1.7, 0, 0, i % 2 ? 0.5 : -0.5, () => {
    blk(b, s, 0, 0.36, 0, 2.1, 0.12, 0.6, '');
    blk(b, s, 0, 0, 0, 1.6, 0.36, 0.4);
  });
}

/** Shelter on a caged plinth: a timber-slat back folds into a slatted ceiling under a raised glass roof. */
export function pavilion(b: MeshBuilder, w = 4) {
  const h = w / 2, y = 0.9, c0 = 3.2, c1 = 3.75, back = -h + 0.1;
  const C = (z: number) => c0 + ((z + h) / w) * (c1 - c0);
  const slope = (s: Surf, x0: number, x1: number, z0: number, z1: number, lift: number, down = false) =>
    quadUV(b, s, [[x0, C(z0) + lift, z0], [x1, C(z0) + lift, z0], [x1, C(z1) + lift, z1], [x0, C(z1) + lift, z1]], [0, down ? -1 : 1, 0], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
  blk(b, M.slabDark, 0, 0, 0, w, 0.15, w);
  blk(b, M.shade, 0, 0.15, 0, w - 0.3, y - 0.2, w - 0.3, 'bt');
  blk(b, M.timber, 0, y - 0.06, 0, w - 0.1, 0.08, w - 0.1, '');
  for (const x of [-h + 0.9, h - 0.5]) for (const z of [-h + 0.5, h - 0.4]) blk(b, M.steel, x, y, z, 0.12, C(z) - y + 0.3, 0.12, 'bt');
  if (b.lod > 0) {
    blk(b, M.timber, 0, y, back, w, c0 - y, 0.1, 'bt');
    slope(M.timber, -h, h, -h, h, 0, true); slope(M.canopy, -h, h, -h, h, 0.3);
    return;
  }
  // Cage around the plinth.
  for (let i = 0; i < 4; i++) b.at(0, 0, 0, (i * Math.PI) / 2, () => {
    front(b, M.barsDark, -h, h, 0.15, y, h, 0, w, 0, y);
    for (const k of [0.2, 0.55, y]) cube(b, M.steel, -h, k - 0.03, h - 0.03, h, k + 0.03, h + 0.03, 'lr');
    for (let x = -h; x <= h + 0.01; x += w / 4) blk(b, M.steel, x, 0.15, h, 0.06, y - 0.15, 0.06, 'bt');
  });
  for (let x = -h + 0.02; x < h - 0.1; x += 0.2) {
    cube(b, M.timber, x, y, back - 0.03, x + 0.14, c0 + 0.02, back + 0.03, 'bt');
    b.beam(M.timber, [x + 0.07, C(-h), -h], [x + 0.07, C(h), h], 0.14, 0.05);
  }
  for (const k of [1.6, 2.5]) cube(b, M.timberDark, -h, k, back - 0.1, h, k + 0.1, back - 0.03, '');
  // Upper layer: glass on a steel frame above the slats.
  for (let i = 0; i <= 4; i++) { const x = -h + (w * i) / 4; b.beam(M.steel, [x, C(-h) + 0.3, -h - 0.1], [x, C(h) + 0.3, h + 0.15], 0.07, 0.12, true); }
  for (const z of [-h + 0.5, h - 0.4]) cube(b, M.steel, -h, C(z) + 0.05, z - 0.06, h, C(z) + 0.24, z + 0.06, '');
  slope(M.roofGlass, -h - 0.1, h + 0.1, -h - 0.1, h + 0.15, 0.37);
  // Stepped seat.
  blk(b, M.timber, -0.5, y, back + 0.45, 2.2, 0.45, 0.7);
  blk(b, M.timber, 0.85, y, back + 0.45, 0.5, 0.3, 0.7);
  blk(b, M.timber, 1.3, y, back + 0.45, 0.4, 0.15, 0.7);
  b.cylinder(M.lamp, 0.2, C(0) - 0.12, 0, 0.15, 0.08, 8, { bottom: true });
}

/** Creeper on a wall: overlapping clumps of foliage that spill past the edges of the bed. */
export function creeperBed(b: MeshBuilder, x0: number, x1: number, y0: number, y1: number, z: number) {
  const nx = Math.max(2, Math.round((x1 - x0) / 0.45)), ny = Math.max(2, Math.round((y1 - y0) / 0.45));
  const h = (i: number, s: number) => { const v = Math.sin(i * 12.9898 + s * 78.233 + x0 * 3.1) * 43758.5453; return v - Math.floor(v); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const n = j * nx + i, cx = x0 + ((i + 0.2 + 0.6 * h(n, 1)) / nx) * (x1 - x0), cy = y0 + ((j + 0.2 + 0.6 * h(n, 2)) / ny) * (y1 - y0);
    const r = 0.3 + 0.16 * h(n, 3), d = 0.18 + 0.25 * h(n, 4), a0 = h(n, 5) * 6.28;
    b.begin(M.creeper);
    const c = b.vert(cx, cy, z + d, 0, 0.3, 0.95, cx, cy);
    for (let k = 0; k < 5; k++) {
      const a = a0 + (k / 5) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), rr = r * (0.8 + 0.4 * h(n, 6 + k));
      const l = Math.hypot(ca * 0.8, sa * 0.8 + 0.2, 0.55);
      b.vert(cx + ca * rr, cy + sa * rr, z, (ca * 0.8) / l, (sa * 0.8 + 0.2) / l, 0.55 / l, cx + ca * rr, cy + sa * rr);
    }
    for (let k = 0; k < 5; k++) b.tri(c, c + 1 + k, c + 1 + ((k + 1) % 5));
  }
}

/** Estate lettering fixed straight onto the cladding. */
export function estateSign(b: MeshBuilder, x: number, y: number, z: number, w: number) {
  cube(b, M.finDark, x - w / 2, y - 0.45, z - 0.4, x + w / 2, y + 0.45, z, 'k');
  for (const s of [-1, 1]) {
    const c = x + s * (w / 2 + 0.8);
    cube(b, M.greenWall, c - 0.6, y - 2.2, z - 0.4, c + 0.6, y + 2.2, z - 0.1, 'k');
    creeperBed(b, c - 0.6, c + 0.6, y - 2.2, y + 2.2, z - 0.12);
  }
}

