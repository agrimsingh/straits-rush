// Free-standing rigs: gantries, camera towers, marshal posts, lighting trusses and signal masts.
import { Frame, UP, add, lerp, lerp3, shade, type V3 } from '../../geo';
import type { Cell } from '../../textures';
import { K, type B, type Yard } from './kit';

export interface GantryOpts {
  /** Half span to each leg centre. */
  xl: number; xr: number;
  /** Clear height under the span. */
  h: number;
  cell?: Cell;
  signal?: number;
  /** Drop of each foot below the frame origin. */
  dl?: number; dr?: number;
  leg?: number;
  /** Two-tier portal with no banner. */
  twin?: boolean;
  cladLegs?: boolean;
  wide?: number;
  side?: Cell;
}

/** Portal over the track. Frame +z faces oncoming karts; -x is the left of travel. */
export function gantry(b: B, f: Frame, o: GantryOpts) {
  const k = b.k, H = o.h, w = o.leg ?? 0.6, D = o.twin ? 0.5 : Math.max(0.7, w * 1.3);
  const xl = -o.xl, xr = o.xr, span = xr - xl, cx = (xl + xr) / 2;
  const cladLegs = o.cladLegs ?? k.clad;
  for (const [x, drop, sg] of [[xl, o.dl ?? 0, 1], [xr, o.dr ?? 0, -1]] as const) {
    b.ballast(f, x, -drop - 0.1, 0, w + 0.7, 0.6, w + 1.1);
    b.shadow(f.p(x, -drop, 0), w + 0.8);
    const top = H + D + (o.twin ? 2.2 : 0.2);
    if (k.clad) {
      b.girder(f.p(x, -drop + 0.5, 0), f.p(x, top, 0), 0.4, w, k.main, f.z);
      b.girder(f.p(x, -drop + 0.5, -0.9), f.p(x, H * 0.6, -0.1), 0.2, 0.25, k.second, f.x);
    } else b.truss(f.p(x, -drop + 0.5, 0), f.p(x, top, 0), w, k.alu, f.z);
    if (cladLegs) {
      const cw = w + 0.3, y0 = 0.3, y1 = Math.min(H - 1.2, 4.2);
      b.box(f, x, (y0 + y1) / 2, 0, cw, y1 - y0, cw, K.skin(k.accent), 0, true);
      b.box(f, x, y0 + 0.5, 0, cw + 0.04, 1.0, cw + 0.04, K.block(k.blockB), 0.04);
      b.box(f, x, y1, 0, cw + 0.06, 0.1, cw + 0.06, k.iron, 0, true);
      // Chevrons climbing the leg.
      const g = new Frame(f.p(x, (y0 + 1.1 + y1) / 2, cw / 2 + 0.01), f.y, [-f.x[0], 0, -f.x[2]], f.z);
      b.panel(g, 0, 0, 0, y1 - y0 - 1.3, cw - 0.16, K.chase(k.accent2, 0.5));
    } else {
      // Padded sleeve at bumper height.
      b.box(f, x, 0.75, 0, w + 0.25, 1.3, w + 0.25, K.block(k.blockB), 0.06);
      if (b.fine) for (const y of [0.45, 1.05]) b.box(f, x, y, 0, w + 0.27, 0.05, w + 0.27, K.rubber());
    }
    // Knee brace.
    b.t(f.p(x, H - 1.6, 0), f.p(x + sg * 1.6, H, 0), 0.05, k.clad ? k.main : k.alu, 5);
    if (b.fine) b.cabinet(f, x - sg * (w / 2 + 0.3), -drop + 0.5, 0, 0.3, 0.9, 0.5);
  }
  const y = H + D / 2;
  if (k.clad && !o.twin) {
    for (const z of [-0.35, 0.35]) b.girder(f.p(xl, y, z), f.p(xr, y, z), 0.25, D, k.main);
    if (b.fine) for (let x = xl + 1; x < xr; x += 1.5) b.t(f.p(x, y, -0.35), f.p(x, y, 0.35), 0.04, k.second, 4);
  } else b.truss(f.p(xl - w / 2, y, 0), f.p(xr + w / 2, y, 0), Math.max(0.5, w), k.alu, UP, D);
  if (o.twin) {
    b.truss(f.p(xl, H + 2.2 + D / 2, 0), f.p(xr, H + 2.2 + D / 2, 0), 0.45, k.alu);
    for (const x of [xl, xr]) for (const s of [-1, 1]) b.t(f.p(x, H + 2.4, 0), f.p(lerp(x, cx, 0.5), H + D, s * 0.2), 0.02, k.iron, 3);
  }
  // Lamps under the span.
  const nl = Math.floor(span / 3);
  for (let i = 1; i < nl; i++) {
    const x = lerp(xl, xr, i / nl);
    if (o.signal !== undefined && Math.abs(x - cx) < 2.4) continue;
    if (o.cell && Math.abs(x - cx) < span * 0.3) continue;
    b.t(f.p(x, H, 0), f.p(x, H - 0.3, 0), 0.03, k.iron, 3);
    b.flood(f, x, H - 0.45, 0.05, 0.8);
  }
  let low = H;
  if (o.twin && o.side) {
    // A short banner over one half of the span.
    const bw = span * 0.4, bh = 1.5, bx = cx + span * 0.24, by = H + 1.35 + D / 2;
    b.box(f, bx, by, 0, bw + 0.1, bh + 0.1, 0.1, k.iron, 0, true);
    b.print(f, bx, by, 0.065, bw, bh, o.side, 0.15, 0.3);
    b.print(f.child(bx, 0, 0, Math.PI), 0, by, 0.065, bw, bh, o.side, 0.15, 0.3);
  }
  if (o.cell) {
    const bw = Math.min(span - 3, o.wide ?? 13), bh = Math.min(2.1, bw / o.cell.aspect), by = y + 0.15, z = Math.max(0.45, w / 2 + 0.08);
    b.box(f, cx, by, 0, bw + 0.12, bh + 0.12, z * 2 - 0.02, k.iron, 0, true);
    b.print(f, cx, by, z, bw, bh, o.cell, 0.15, 0.3);
    b.print(f.child(cx, 0, 0, Math.PI), 0, by, z, bw, bh, o.cell, 0.15, 0.3);
    if (b.fine) for (const s of [-1, 1]) b.box(f, cx, by + s * (bh / 2 + 0.06), 0, bw + 0.2, 0.08, z * 2 + 0.08, k.alu, 0, true);
    low = by - bh / 2 - 0.1;
  }
  if (o.signal !== undefined) {
    for (const x of [-1.4, 1.4]) b.t(f.p(cx + x, low + 0.1, 0), f.p(cx + x, low - 0.3, 0), 0.04, k.iron, 4);
    b.signals(f, cx, low - 0.7, 0, 5, o.signal);
  }
}

/** Scaffold camera tower with a railed deck. +z faces the track. */
export function camTower(y: Yard, key: number, f: Frame, H: number, o: { w?: number; crew?: boolean; skirt?: number; roof?: boolean; yaw?: number; seed?: number } = {}) {
  const w = (o.w ?? 2.4) / 2;
  y.reserve(f, -w - 0.4, -w - 0.4, w + 0.4, w + 0.4, true);
  if (o.crew) y.person(f, 0.1, H, -0.25, 'watch', o.yaw ?? 0);
  y.draw(key, o.seed ?? 5, (b) => {
    const k = b.k;
    b.shadow(f.o, w + 1);
    b.scaffold(f, -w, w, -w, w, 0, H, 2.5, 2);
    b.box(f, 0, H + 0.02, 0, w * 2 + 0.2, 0.1, w * 2 + 0.2, k.clad ? K.ply(0x8a7458) : K.grate(), 0, true);
    const C: [number, number][] = [[-w, w], [w, w], [w, -w], [-w, -w]];
    for (let i = 0; i < 4; i++) {
      const [x0, z0] = C[i]!, [x1, z1] = C[(i + 1) % 4]!;
      b.rail(f.p(x0, H, z0), f.p(x1, H, z1));
      b.ballast(f, x0 * 0.8, 0, z0 * 0.8, 0.6, 0.5, 0.6);
    }
    b.ladder(f, 0.4, -w - 0.12, 0, H);
    // Skirt on the front and sides.
    const idx = (o.skirt ?? 0) % b.art.boards.length, sh = Math.min(1.3, H * 0.4);
    for (const [a, s] of [[0, 1], [Math.PI / 2, 0], [-Math.PI / 2, 0]] as const) {
      const g = f.child(0, 0, 0, a);
      b.panel(g, 0, H - sh / 2 - 0.05, w + 0.1, w * 2, sh, K.skin(b.art.tones[idx]!), false, true);
      if (s || k.clad) b.print(g, 0, H - sh / 2 - 0.05, w + 0.115, w * 2 - 0.1, Math.min(sh - 0.1, (w * 2) / 4.5 * 1.3), b.art.boards[idx]!);
    }
    if (k.clad && H > 4) for (const a of [0, Math.PI / 2, -Math.PI / 2]) b.panel(f.child(0, 0, 0, a), 0, (H - sh) / 2 + 0.3, w + 0.08, w * 2 - 0.1, H - sh - 1.0, K.skin(k.dark, 1), false, true);
    b.camera(f, 0.1, H + 0.07, 0.45, o.yaw ?? 0);
    b.crate(f, -w + 0.5, H + 0.07, -w + 0.45, 0.6, 0.5, 0.45);
    if (o.roof) {
      for (const [x, z] of C) b.t(f.p(x, H, z), f.p(x, H + 2.5, z), 0.03, k.galv, 4);
      b.box(f, 0, H + 2.55, 0, w * 2 + 0.5, 0.08, w * 2 + 0.5, K.rib(0xb8bab8, 0.15), 0, true);
    }
  });
}

/** Raised marshal post with a sheet roof, a stair and a signal panel. */
export function marshalPost(y: Yard, key: number, f: Frame, crew: boolean, seed = 3) {
  const H = 1.4, w = 1.0;
  y.reserve(f, -w - 0.3, -w - 0.3, w + 2.4, w + 0.3, true);
  if (crew) y.person(f, -0.2, H, 0.2, 'watch');
  y.draw(key, seed, (b) => {
    const k = b.k;
    b.shadow(f.o, 1.8);
    b.scaffold(f, -w, w, -w, w, 0, H, 2, 1.4);
    b.box(f, 0, H, 0, 2.1, 0.1, 2.1, K.grate(), 0, true);
    b.stair(f.p(w + 2.1, 0, -0.4), f.p(w, H, -0.4), 0.8);
    b.rail(f.p(-w, H, w), f.p(w, H, w), k.galv, 1.0);
    b.rail(f.p(-w, H, -w), f.p(-w, H, w), k.galv, 1.0);
    b.rail(f.p(-w, H, -w), f.p(w, H, -w), k.galv, 1.0);
    b.panel(f, 0, H + 0.5, w + 0.04, 2, 0.9, K.skin(0xd8681e), false, true);
    b.panel(f.child(0, 0, 0, -Math.PI / 2), 0, H + 0.5, w + 0.04, 2, 0.9, K.skin(0xd8681e), false, true);
    for (const [x, z] of [[-w, -w], [w, -w], [-w, w], [w, w]]) b.t(f.p(x!, H, z!), f.p(x!, H + 2.4 - (z! > 0 ? 0 : 0.2), z!), 0.03, k.galv, 4);
    b.box(f.child(0, H + 2.35, 0).pitch(-0.1), 0, 0, 0, 2.6, 0.06, 2.6, K.rib(0xc4c6c4, 0.15), 0, true);
    // Signal panel on its own post.
    b.t(f.p(-w - 0.3, 0, w), f.p(-w - 0.3, 3.2, w), 0.05, k.galv, 5);
    b.board(f.child(-w - 0.3, 0, w, 0.5), 0, 3.3, 0.08, 1.1, 0.55, b.art.signal, false, 0.12);
    b.extinguisher(f, 0.6, H + 0.05, -0.6); b.extinguisher(f, 0.8, H + 0.05, -0.6);
    if (b.fine) b.flag(f.p(0.7, H + 1.9, w), f.x, 0.6, 0.45, K.cloth(0x2f8a4a), 0, seed);
  });
}

/** Lighting truss on pylons following a line of foot points. `inward` gives the direction to the track at each. */
export function trussRun(b: B, feet: V3[], inward: V3[], H: number, drop: number[] = [], lamps = 4) {
  const k = b.k, tops = feet.map((p, i) => add(add(p, UP, H), inward[i]!, 0.6));
  feet.forEach((p, i) => {
    const n = inward[i]!, f = Frame.at(p, Math.atan2(n[0], n[2])), d = drop[i] ?? 0;
    b.ballast(f, 0, -d - 0.1, 0, 0.9, 0.5, 0.9);
    b.shadow(f.p(0, -d, 0), 0.9, 0.7);
    b.g.tube(f.p(0, -d + 0.4, 0), f.p(0, H + 0.4, 0), 0.16, 0.11, k.main, b.fine ? 8 : 5, true);
    b.bar(f.p(0, H - 0.3, 0), f.p(0, H - 0.3, 0.9), 0.12, 0.14, k.main);
    b.t(f.p(0, H - 1.6, 0), f.p(0, H - 0.3, 0.7), 0.04, k.main, 4);
    b.box(f, 0, 2.2, 0.16, 0.3, 0.5, 0.04, K.coat(0xc0282e, 0.5));
    if (b.fine) b.cabinet(f, 0, 1.0, -0.3, 0.5, 0.7, 0.3);
  });
  for (let i = 0; i < tops.length - 1; i++) {
    const a = tops[i]!, c = tops[i + 1]!, Ln = Math.hypot(c[0] - a[0], c[2] - a[2]);
    b.truss(a, c, 0.5, k.alu);
    if (b.fine) b.t(add(a, UP, -0.2), add(c, UP, -0.2), 0.05, K.rubber(), 4);
    const n = Math.max(1, Math.round(Ln / lamps));
    for (let j = 0; j < n; j++) {
      const p = lerp3(a, c, (j + 0.5) / n), d = inward[i]!, f = Frame.at(p, Math.atan2(d[0], d[2]));
      b.flood(f, 0, -0.6, 0.2, 0.9);
      if (b.fine) b.t(f.p(0, -0.25, 0.1), f.p(0, -0.4, 0.15), 0.03, k.iron, 3);
    }
  }
}

/** Slim truss mast carrying a distance or signal board. +z faces the viewer. */
export function mast(b: B, f: Frame, H: number, cell: Cell, w = 1.6, drop = 0) {
  const k = b.k, h = w / cell.aspect;
  b.ballast(f, 0, -drop - 0.05, 0, 0.8, 0.4, 0.8);
  b.shadow(f.p(0, -drop, 0), 0.8, 0.7);
  b.truss(f.p(0, -drop + 0.35, 0), f.p(0, H, 0), 0.3, k.alu, f.z);
  b.board(f, 0, H - h / 2 - 0.1, 0.24, w, h, cell, false, 0.1);
  b.box(f, 0, 0.9, 0, 0.55, 1.0, 0.55, shade(K.block(k.blockB), 0.95), 0.05);
}

/** Container cabin on blocks. +z is its front. */
export function cabin(y: Yard, key: number, f: Frame, len = 6, seed = 8) {
  y.reserve(f, -len / 2 - 0.5, -1.8, len / 2 + 0.5, 2.6, true);
  y.draw(key, seed, (b) => {
    const k = b.k, h = 2.6, d = 2.44, y0 = 0.3;
    b.shadow(f.p(-len / 4, 0, 0), 2.4); b.shadow(f.p(len / 4, 0, 0), 2.4);
    for (const x of [-len / 2 + 0.4, len / 2 - 0.4]) b.ballast(f, x, 0, 0, 0.6, y0, d);
    b.box(f, 0, y0 + h / 2, 0, len, h, d, K.rib(0xc8c8c2, 0.25), 0, true);
    for (const s of [-1, 1]) {
      b.box(f, 0, y0 + h, s * d / 2, len + 0.06, 0.14, 0.14, k.iron, 0, true);
      b.box(f, 0, y0 + 0.05, s * d / 2, len + 0.06, 0.14, 0.14, k.iron);
      for (const e of [-1, 1]) b.box(f, e * len / 2, y0 + h / 2, s * d / 2, 0.14, h, 0.14, k.iron);
    }
    b.box(f, -len * 0.15, y0 + 1.6, d / 2 + 0.02, len * 0.45, 0.9, 0.06, k.iron);
    b.quad(f.p(-len * 0.36, y0 + 1.22, d / 2 + 0.06), f.p(len * 0.06, y0 + 1.22, d / 2 + 0.06), f.p(len * 0.06, y0 + 1.98, d / 2 + 0.06), f.p(-len * 0.36, y0 + 1.98, d / 2 + 0.06), f.z, K.glass());
    b.box(f, len * 0.3, y0 + 1.05, d / 2 + 0.03, 0.95, 2.05, 0.06, K.coat(k.accent, 0.5));
    b.box(f, len * 0.3, 0.15, d / 2 + 0.4, 1.2, 0.3, 0.7, K.grate());
    b.box(f.child(-len * 0.15, y0 + 2.25, d / 2 + 0.4).pitch(0.25), 0, 0, 0, len * 0.5, 0.05, 0.9, K.coat(k.accent, 0.6), 0, true);
    b.cabinet(f, -len / 2 - 0.25, y0 + 1.2, 0, 0.4, 0.6, 0.8);
  });
}
