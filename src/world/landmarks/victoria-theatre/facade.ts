// Classical vocabulary shared by all four elevations.
import type { Surface, Vec2, Vec3 } from '../_kit/kit';
import { arc, band, bandedPair, blk, crest, dentils, face, fillFlat, fillPane, key, mould, pane, pilaster, rail, rake, rect, slab, swag, wall, type B, type Hole } from './geom';
import { CORNICE, FLOOR, ORDER, RAIL } from './layout';
import { S } from './look';

/** Run fn in the frame of the wall from a to c, which must run left to right seen from outside. */
export function run(b: B, a: Vec2, c: Vec2, fn: (L: number) => void) {
  const dx = c[0] - a[0], dz = c[1] - a[1];
  b.at((a[0] + c[0]) / 2, 0, (a[1] + c[1]) / 2, Math.atan2(-dz, dx), () => fn(Math.hypot(dx, dz)));
}
export const bays = (L: number, n: number) => Array.from({ length: n }, (_, i) => -L / 2 + ((i + 0.5) * L) / n);
export const posts = (L: number, n: number, inset = 0.45) => Array.from({ length: n + 1 }, (_, i) => Math.max(-L / 2 + inset, Math.min(L / 2 - inset, -L / 2 + (i * L) / n)));

export type Ends = [boolean, boolean];
const NONE: Ends = [false, false];

/** String course capping the ground floor. */
export function course(b: B, L: number, e: Ends = NONE) {
  if (b.lod === 2) return;
  mould(b, S.baseTrim, -L / 2, L / 2, b.near
    ? [[0, FLOOR - 0.5], [0.1, FLOOR - 0.45], [0.12, FLOOR - 0.32], [0.3, FLOOR - 0.2], [0.3, FLOOR - 0.04], [0.24, FLOOR], [0, FLOOR]]
    : [[0, FLOOR - 0.4], [0.28, FLOOR - 0.2], [0.28, FLOOR], [0, FLOOR]], e);
}

/** Main entablature and cornice. */
export function entablature(b: B, L: number, e: Ends = NONE, y0 = ORDER, y1 = CORNICE, z = 0) {
  const H = y1 - y0, k = Math.min(1, H / 2.5), x0 = -L / 2, x1 = L / 2, c = y1 - 0.75 * k;
  if (b.lod === 2) {
    mould(b, S.white, x0, x1, [[0.15, y0], [0.15, c], [0.7, y1]], [false, false], z);
    return;
  }
  const prof: Vec2[] = b.near
    ? [[-0.6, y0], [0.12, y0], [0.12, y0 + 0.25 * k], [0.18, y0 + 0.28 * k], [0.18, y0 + 0.55 * k], [0.26, y0 + 0.62 * k], [0.26, y0 + 0.7 * k], [0.16, y0 + 0.72 * k],
      [0.16, c - 0.3 * k], [0.26, c - 0.26 * k], [0.26, c - 0.12 * k], [0.34, c - 0.1 * k], [0.34, c + 0.1 * k], [0.85 * k, c + 0.14 * k], [0.85 * k, c + 0.42 * k], [1.0 * k, y1 - 0.12 * k], [1.0 * k, y1], [-0.6, y1]]
    : [[-0.6, y0], [0.18, y0], [0.18, c - 0.2], [0.3, c], [0.9 * k, c + 0.15], [0.95 * k, y1], [-0.6, y1]];
  mould(b, S.white, x0, x1, prof, e, z);
  dentils(b, x0, x1, c + 0.12 * k, z + 0.34, 0.62, 0.18, 0.16 * k, 0.4 * k);
  if (b.near) face(b, S.dentil, [[x0, c - 0.26 * k, z + 0.265], [x1, c - 0.26 * k, z + 0.265], [x1, c - 0.12 * k, z + 0.265], [x0, c - 0.12 * k, z + 0.265]], [0, 0, 1]);
}

/** Parapet balustrade with dies. */
export function parapet(b: B, L: number, n = Math.max(1, Math.round(L / 4.3)), y = CORNICE) {
  if (b.lod === 2) { rail(b, -L / 2, L / 2, y, RAIL, -0.05); return; }
  const w = L / n;
  for (let i = 0; i < n; i++) rail(b, -L / 2 + i * w + 0.25, -L / 2 + (i + 1) * w - 0.25, y, RAIL, -0.08);
  for (let i = 0; i <= n; i++) {
    const x = Math.max(-L / 2 + 0.3, Math.min(L / 2 - 0.3, -L / 2 + i * w));
    b.block(S.white, x, y, -0.23, 0.6, RAIL + 0.12, 0.5);
  }
}

/** Ground-floor window in a rusticated arch. */
export function lowWindow(b: B, cx: number, w = 1.6, shutters = false): Hole {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = 1.3, y1 = 5.3, rise = w / 2 + 0.25, sp = y1 - rise;
  const hole: Hole = { x0: x0 - 0.25, x1: x1 + 0.25, y0, y1, arch: rise, d: 0.22, reveal: S.white, fill: () => {} };
  hole.fill = (z) => {
    if (b.lod === 2) { rect(b, S.white, x0, y0, x1, sp + 0.4, z); return; }
    face(b, S.white, [[hole.x0, y0, z], ...arc(cx, sp, rise, b.pick(10, 4)).map(([x, y]): Vec3 => [x, y, z]), [hole.x1, y0, z]], [0, 0, 1]);
    if (shutters) rect(b, S.shutter, x0, y0, x1, sp - 0.25, z + 0.02);
    else pane(b, S.win, x0 + 0.1, y0 + 0.1, x1 - 0.1, sp - 0.3, z + 0.02);
    blk(b, S.white, x0 - 0.15, sp - 0.25, x1 + 0.15, sp - 0.05, z, z + 0.14);
    if (b.near) {
      for (const k of [-1, 1]) for (let i = 0; i < 4; i++) {
        const xa = cx + k * (w / 2 + 0.05), xb = cx + k * (w / 2 + (i % 2 ? 0.55 : 0.4));
        blk(b, S.small, Math.min(xa, xb), y0 + 0.2 + i * 0.62, Math.max(xa, xb), y0 + 0.55 + i * 0.62, -0.2, 0.06);
      }
      blk(b, S.small, x0 + 0.1, y0 + 0.1, x1 - 0.1, y0 + 0.2, z, z + 0.1, 'b');
      key(b, S.small, cx, sp - 0.05, sp + 0.4, 0.4, z, 0.14);
      blk(b, S.white, x0 - 0.3, y0 - 0.15, x1 + 0.3, y0, 0, 0.12);
    }
  };
  return hole;
}

/** Tall upper window with a pediment. */
export function highWindow(b: B, cx: number, o: { w?: number; y0?: number; y1?: number; s?: Surface; seg?: boolean } = {}): Hole {
  const w = o.w ?? 1.5, x0 = cx - w / 2, x1 = cx + w / 2, y0 = o.y0 ?? FLOOR + 1.2, y1 = o.y1 ?? FLOOR + 4.9, s = o.s ?? S.win;
  return {
    x0, x1, y0, y1, d: 0.28, reveal: S.white,
    fill: (z) => {
      pane(b, s, x0, y0, x1, y1, z);
      if (b.lod === 2) return;
      for (const k of [-1, 1]) {
        const a = cx + k * w / 2, c = cx + k * (w / 2 + 0.32);
        blk(b, S.white, Math.min(a, c), y0, Math.max(a, c), y1 + 0.3, 0, 0.1, 'b');
        if (b.near) for (let i = 0; i < 4; i++) {
          const d = cx + k * (w / 2 + 0.48);
          blk(b, S.small, Math.min(c, d), y0 + 0.3 + i * 0.85, Math.max(c, d), y0 + 0.7 + i * 0.85, 0, 0.07);
        }
      }
      blk(b, S.white, x0 - 0.45, y0 - 0.2, x1 + 0.45, y0, 0, 0.25, '!b');
      if (b.near) blk(b, S.white, x0 - 0.3, y0 - 0.5, x1 + 0.3, y0 - 0.2, 0, 0.08, 't');
      blk(b, S.white, x0, y1, x1, y1 + 0.3, 0, 0.1, 'lr');
      const hw = w / 2 + 0.55, py = y1 + 0.45;
      blk(b, S.white, cx - hw, y1 + 0.3, cx + hw, py, 0, 0.3);
      const top: Vec2[] = o.seg ? arc(cx, py, hw, b.pick(8, 4), Math.PI, 0, 0.75) : [[cx - hw, py], [cx, py + 0.8], [cx + hw, py]];
      slab(b, S.white, top, 0, 0.14);
      if (b.near) {
        rake(b, S.small, top, [[0.1, -0.12], [0.32, -0.08], [0.32, 0.06], [0, 0.08]]);
        blk(b, S.small, cx - 0.05, y0, cx + 0.05, y1, z, z + 0.08, 'tb');
        blk(b, S.small, x0, y0 + (y1 - y0) * 0.74 - 0.06, x1, y0 + (y1 - y0) * 0.74 + 0.06, z, z + 0.08, 'lr');
      }
    },
  };
}

/** Round window. */
export function oculus(b: B, cx: number, cy: number, r = 0.62, around: Surface = S.grey): Hole {
  const R = r + 0.3;
  return {
    x0: cx - R, x1: cx + R, y0: cy - R, y1: cy + R, d: 0.2, reveal: S.white,
    fill: (z) => {
      const n = b.pick(16, 8, 4), ring = arc(cx, cy, r, n, 0, Math.PI * 2).slice(0, n);
      pane(b, S.win, cx - r, cy - r, cx + r, cy + r, z + (b.lod === 2 ? 0.02 : 0), ring);
      if (b.lod === 2) return;
      // Square the round opening off inside its hole.
      const outer = ring.map(([x, y]): Vec2 => { const dx = x - cx, dy = y - cy, m = R / Math.max(Math.abs(dx), Math.abs(dy)); return [cx + dx * m, cy + dy * m]; });
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, P = (p: Vec2, zz: number): Vec3 => [p[0], p[1], zz];
        face(b, around, [P(ring[i], 0), P(outer[i], 0), P(outer[j], 0), P(ring[j], 0)], [0, 0, 1]);
        face(b, S.white, [P(ring[i], 0), P(ring[j], 0), P(ring[j], z), P(ring[i], z)], [cx - ring[i][0], cy - ring[i][1], 0]);
      }
      band(b, S.white, cx, cy, r, r + 0.38, 0, 0.12, n, Math.PI * 2, 0);
      if (b.near) {
        band(b, S.small, cx, cy, r + 0.1, r + 0.22, 0.12, 0.06, n, Math.PI * 2, 0);
        key(b, S.small, cx, cy + r - 0.05, cy + r + 0.6, 0.45, 0, 0.24);
        key(b, S.small, cx, cy - r - 0.55, cy - r + 0.05, 0.4, 0, 0.2);
      }
    },
  };
}

/** Arched opening with an iron gate. */
export function gateArch(b: B, cx: number, w: number, y1: number, low = true): Hole {
  const r = w / 2, y0 = low ? 1.1 : 0.05, sp = y1 - r;
  return {
    x0: cx - r, x1: cx + r, y0, y1, arch: r, d: 0.7, reveal: S.white,
    fill: (z, o) => {
      fillFlat(b, S.gate)(z, o);
      if (b.lod === 2) return;
      band(b, S.white, cx, sp, r, r + 0.32, 0, 0.1, b.pick(12, 6));
      for (const k of [-1, 1]) {
        const a = cx + k * r, c = cx + k * (r + 0.3);
        blk(b, S.white, Math.min(a, c), y0, Math.max(a, c), sp, 0, 0.1, 'tb');
        blk(b, S.white, Math.min(a, c) - 0.06, sp - 0.25, Math.max(a, c) + 0.06, sp, 0, 0.16);
      }
      key(b, S.white, cx, y1 - 0.05, y1 + 0.75, 0.55, 0, 0.22);
      if (low) rail(b, cx - r, cx + r, 0.15, y0 - 0.15, 0.02, 0.25);
      if (b.near) {
        blk(b, S.metal, cx - r, sp - 0.04, cx + r, sp + 0.04, z, z + 0.08, 'lr');
        blk(b, S.metal, cx - 0.04, y0, cx + 0.04, y1, z, z + 0.08, 'tb');
      }
    },
  };
}

/** Rusticated ground storey. */
export function base(b: B, L: number, holes: Hole[], e: Ends = NONE, top = FLOOR) {
  const plinth = 1.2, open = holes.filter((h) => h.y0 < plinth);
  wall(b, S.base, -L / 2, L / 2, -0.6, top - (b.lod === 2 ? 0 : 0.3), holes);
  if (b.lod < 2) {
    let x = -L / 2;
    for (const h of [...open].sort((p, q) => p.x0 - q.x0)) { blk(b, S.plinth, x, -0.6, h.x0, plinth, 0, 0.08, 'b'); x = h.x1; }
    blk(b, S.plinth, x, -0.6, L / 2, plinth, 0, 0.08, 'b');
  }
  if (top === FLOOR) course(b, L, e);
}

export function festoons(b: B, L: number, y = FLOOR - 0.75) {
  const n = Math.max(1, Math.round(L / 2.1)), w = L / n;
  for (let i = 0; i < n; i++) {
    const x = -L / 2 + i * w;
    swag(b, x + 0.15, x + w - 0.15, y, 0.35, 0);
    if (b.near && i) b.ellipsoid(S.smallBase, [x, y - 0.05, 0.06], [0.16, 0.24, 0.1], 5, 3);
  }
}

/** Grey front elevation: pedimented windows under oculi, between pilasters. */
export function frontRun(b: B, L: number, n: number, e: Ends = NONE) {
  const xs = bays(L, n);
  base(b, L, xs.map((x) => lowWindow(b, x)), e);
  const split = FLOOR + 6.2;
  wall(b, S.grey, -L / 2, L / 2, FLOOR, split, xs.map((x) => highWindow(b, x)));
  wall(b, S.grey, -L / 2, L / 2, split, ORDER, xs.map((x) => oculus(b, x, FLOOR + 7.6)));
  for (const x of posts(L, n)) pilaster(b, x, FLOOR, ORDER);
  entablature(b, L, e);
  parapet(b, L, n);
}

/** White side and rear elevation with paired banded columns. */
export function sideRun(b: B, L: number, n: number, e: Ends = NONE, top = CORNICE, withRail = true) {
  const xs = bays(L, n), ord = top - Math.min(2.5, (top - FLOOR) * 0.25);
  base(b, L, xs.map((x) => lowWindow(b, x, Math.min(1.8, L / n - 1.6), true)), e);
  const y1 = ord - 1.0, y0 = FLOOR + 1.0, w = Math.min(1.7, L / n - 1.8);
  wall(b, S.white, -L / 2, L / 2, FLOOR, ord, xs.map((x): Hole => ({
    x0: x - w / 2, x1: x + w / 2, y0, y1, d: 0.3,
    fill: (z) => {
      const m = y1 - (y1 - y0) * 0.28;
      pane(b, S.win, x - w / 2, y0, x + w / 2, m, z);
      if (b.lod < 2) rect(b, S.shutter, x - w / 2, m, x + w / 2, y1, z);
      if (b.near) {
        blk(b, S.white, x - w / 2 - 0.2, y0 - 0.18, x + w / 2 + 0.2, y0, 0, 0.2);
        blk(b, S.white, x - w / 2 - 0.25, y1 + 0.15, x + w / 2 + 0.25, y1 + 0.35, 0, 0.25);
        blk(b, S.small, x - w / 2, m - 0.06, x + w / 2, m + 0.06, z, z + 0.08, 'lr');
        key(b, S.small, x, y1 + 0.3, ord, 0.4, 0, 0.3);
      }
    },
  })));
  for (const x of posts(L, n, 0.7)) {
    if (b.lod < 2) bandedPair(b, x, y0 - 0.2, ord - 0.3, 0.22);
    if (b.lod < 2) {
      blk(b, S.white, x - 0.7, FLOOR, x + 0.7, y0 - 0.2, 0, 0.4, 'b');
      if (b.near) blk(b, S.white, x - 0.7, ord - 0.3, x + 0.7, ord, 0, 0.4, 't');
      if (b.near) blk(b, S.base, x - 0.55, 1.2, x + 0.55, FLOOR - 0.4, 0, 0.15, 'tb');
    }
  }
  entablature(b, L, e, ord, top);
  if (withRail) parapet(b, L, n, top);
  else if (b.lod < 2) b.box(S.white, [-L / 2, top, -0.4], [L / 2, top + 0.7, 0]);
}

/** Plain return wall. */
export function plainRun(b: B, L: number, s: Surface, e: Ends = NONE, top = CORNICE) {
  base(b, L, [], e);
  const ord = top === CORNICE ? ORDER : top - 1.8;
  rect(b, s, -L / 2, FLOOR, L / 2, ord);
  entablature(b, L, e, ord, top);
  parapet(b, L, 1, top);
}

/** Triangular pediment above the cornice. */
export function pediment(b: B, hw: number, rise: number, y = CORNICE, depth = 1.2, withCrest = true) {
  const tri: Vec2[] = [[-hw, y], [0, y + rise], [hw, y]];
  slab(b, S.white, tri, -depth, depth, true);
  const k = Math.min(1, hw / 7);
  const prof: Vec2[] = b.near
    ? [[-0.1, -0.25 * k], [0.3 * k, -0.25 * k], [0.3 * k, -0.05], [0.85 * k, 0], [0.85 * k, 0.3 * k], [1.0 * k, 0.5 * k], [1.0 * k, 0.62 * k], [-depth, 0.62 * k]]
    : [[0, -0.2 * k], [0.9 * k, 0], [0.9 * k, 0.6 * k], [-depth, 0.6 * k]];
  rake(b, S.white, tri, prof);
  if (b.near) {
    const n = Math.round(hw / 0.55);
    for (const d of [-1, 1]) for (let i = 1; i < n; i++) {
      const x = (d * i * hw) / n, yy = y + rise * (1 - i / n);
      blk(b, S.small, x - 0.08, yy - 0.16 * k, x + 0.08, yy + 0.05, 0.3 * k, 0.7 * k, 't');
    }
  }
  if (withCrest) crest(b, 0, y + rise * 0.4, rise * 0.3, 0);
}

/** Segmental pediment. */
export function segPediment(b: B, hw: number, rise: number, y = CORNICE, depth = 1.0, withCrest = true) {
  const n = b.pick(16, 8, 4), R = (hw * hw + rise * rise) / (2 * rise), a = Math.asin(hw / R), cy = y + rise - R;
  const path = arc(0, cy, R, n, Math.PI / 2 + a, Math.PI / 2 - a);
  slab(b, S.white, path, -depth, depth, true);
  const prof: Vec2[] = b.near
    ? [[-0.1, -0.1], [0.25, -0.1], [0.25, 0.15], [0.7, 0.2], [0.7, 0.45], [0.85, 0.65], [0.85, 0.75], [-depth, 0.75]]
    : [[0, 0], [0.75, 0.2], [0.75, 0.7], [-depth, 0.7]];
  rake(b, S.white, path, prof);
  if (b.near) for (let i = 1; i < 24; i++) {
    const t = Math.PI / 2 + a - (2 * a * i) / 24, x = Math.cos(t) * R, yy = cy + Math.sin(t) * R;
    blk(b, S.small, x - 0.08, yy + 0.02, x + 0.08, yy + 0.2, 0.25, 0.58, 't');
  }
  if (withCrest) {
    crest(b, 0, y + rise * 0.42, rise * 0.3, 0);
    if (b.near) for (const d of [-1, 1]) {
      const [p, q] = d < 0 ? [-hw * 0.7, -rise * 0.45] : [rise * 0.45, hw * 0.7];
      b.tube(S.small, [[p, y + rise * (d < 0 ? 0.25 : 0.5), 0.08], [(p + q) / 2, y + rise * 0.22, 0.1], [q, y + rise * (d < 0 ? 0.5 : 0.25), 0.08]], 0.1, { radial: 4 });
    }
  }
}
