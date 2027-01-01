/** Concourse fittings. Wall-mounted items take a point on the wall and the direction they face. */
import { Build, M, lit, paper } from './build';
import { P, type Surf } from './mesh';
import { board, dirSign, notice, shopfront, type Row } from './signs';
import type { UV } from './atlas';

/** Solid matching a sub-frame rectangle [xa,xb]×[za,zb]. */
export function subSolid(B: Build, x: number, y: number, z: number, rot: number, xa: number, za: number, xb: number, zb: number, h = 2.2) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const X = (a: number, b: number) => x + a * c + b * s, Z = (a: number, b: number) => z - a * s + b * c;
  const x0 = Math.min(X(xa, za), X(xb, zb)), x1 = Math.max(X(xa, za), X(xb, zb)), z0 = Math.min(Z(xa, za), Z(xb, zb)), z1 = Math.max(Z(xa, za), Z(xb, zb));
  B.walk.solid(x0, y, z0, x1, y + h, z1); B.bakes.block(x0, y, z0, x1, y + h, z1);
}

export function terminals(B: Build, x: number, y: number, z: number, rot: number, n: number, kind: 'ticket' | 'atm' = 'ticket') {
  const p = 1.1, w = n * p;
  B.sub(x, y, z, rot, (o) => {
    o.box(M.darkMetal, -w / 2 - 0.15, 0, 0, w / 2 + 0.15, 2.5, 0.2, 'yz');
    for (let i = 0; i < n; i++) {
      const c = -w / 2 + (i + 0.5) * p;
      o.box({ c: 0x8e9398, p: P.brushed, r: 0.35, m: 0.6 }, c - 0.45, 0, 0.2, c + 0.45, 2.0, 0.65, 'yz');
      o.box(M.darkMetal, c - 0.47, 1.7, 0.2, c + 0.47, 2.05, 0.85, 'z');
      o.panel(lit(0.55), c, 1.0, 0.655, 0.82, kind === 'atm' ? 1.2 : 1.4, 0, board(B.atlas, kind));
      o.box(M.black, c - 0.3, 0.85, 0.65, c + 0.3, 0.9, 0.8);
    }
  });
  subSolid(B, x, y, z, rot, -w / 2, 0, w / 2, 0.65);
}

export function doors(B: Build, x: number, y: number, z: number, rot: number, exitLamp = true) {
  B.sub(x, y, z, rot, (o) => {
    o.box(M.darkMetal, -1, 0, 0, 1, 2.3, 0.04, 'yz'); o.box(M.steel, -0.92, 0, 0.04, -0.01, 2.22, 0.06, 'yz'); o.box(M.steel, 0.01, 0, 0.04, 0.92, 2.22, 0.06, 'yz');
    for (const s of [-0.12, 0.12]) o.box(M.chrome, s - 0.015, 0.9, 0.06, s + 0.015, 1.3, 0.11);
    if (exitLamp) o.panel({ c: 0x30d080, p: P.glow, e: 1.6 }, 0, 2.6, 0.02, 0.45, 0.18, 0);
  });
}

/** A backlit frontage set into a wall. */
export function frontage(B: Build, uv: UV, x: number, y: number, z: number, rot: number, w: number, h: number, label: string, glow = 0.6) {
  B.sub(x, y, z, rot, (o) => {
    for (const s of [-1, 1]) o.box(M.steel, s * w / 2 - 0.15, 0, 0, s * w / 2 + 0.15, h + 0.6, 0.35, 'y');
    o.box(M.darkMetal, -w / 2 - 0.15, h, 0, w / 2 + 0.15, h + 0.6, 0.35);
    o.panel(lit(glow), 0, h / 2, 0.03, w, h, 0, uv);
    if (label) o.panel(lit(), 0, h + 0.3, 0.355, Math.min(w - 0.4, 3.6), 0.43, 0, dirSign(B.atlas, [{ d: 'u', t: label }]));
    for (const k of [-0.25, 0.25]) o.box(M.steel, w * k - 0.03, 0, 0.05, w * k + 0.03, h, 0.1, 'yY');
  });
  const nx = Math.sin(rot), nz = Math.cos(rot);
  B.bakes.light(B.zone, [x + nx + nz * w * 0.4, y + 1.6, z + nz - nx * w * 0.4], [x + nx - nz * w * 0.4, y + 1.6, z + nz + nx * w * 0.4], 3, [1, 0.88, 0.72], 8, 0);
}

export function wallSign(B: Build, rows: Row[], x: number, y: number, z: number, rot: number, w = 2.2) {
  B.onWall(dirSign(B.atlas, rows), x, y, z, w, (w * (rows.length * 34 + 12)) / 384, rot, lit());
}

export function adWall(B: Build, x: number, y: number, z: number, rot: number, i: number) {
  B.onWall(board(B.atlas, (['ad0', 'ad1', 'ad3', 'ad2'] as const)[i % 4]), x, y + 1.6, z, 1.25, 1.85, rot, lit(0.4), 0.06);
}

export function boardOnWall(B: Build, k: Parameters<typeof board>[1], x: number, y: number, z: number, rot: number, s = 1.1) {
  B.onWall(board(B.atlas, k), x, y + 1.5, z, s, s, rot, paper);
}

/** Outline of a booth against the wall at x0, with large rounded corners on the x1 side. */
function boothOutline(x0: number, z0: number, x1: number, z1: number, r: number, grow = 0): [number, number][] {
  const pts: [number, number][] = [[x0, z0 - grow]], R = r + grow, cx = x1 - r;
  for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI / 2; pts.push([cx + Math.cos(a) * R, z0 + r + Math.sin(a) * R]); }
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; pts.push([cx + Math.cos(a) * R, z1 - r + Math.sin(a) * R]); }
  pts.push([x0, z1 + grow]);
  return pts;
}

/** Curved stainless passenger service centre astride a gate line, backing onto the wall at x0. */
export function serviceCentre(B: Build, x0: number, z0: number, x1: number, z1: number, y: number, ceil: number) {
  const o = B.o, t = o.tess, R = 1.7, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; o.tess = 0;
  const out = boothOutline(x0, z0, x1, z1, R), inn = boothOutline(x0, z0, x1, z1, R, -0.12);
  const brushed: Surf = { c: 0xc8cacc, p: P.brushed, r: 0.3, m: 0.9 };
  o.prism(M.skirt, boothOutline(x0, z0, x1, z1, R, -0.06), y, y + 0.1, false, true);
  o.prism(brushed, out, y + 0.1, y + 0.55, false, true); o.prism(brushed, out, y + 0.55, y + 1.0, false, true);
  o.prism({ c: 0x2b2c2e, r: 0.2 }, boothOutline(x0, z0, x1, z1, R, 0.1), y + 1.0, y + 1.05, true, true);
  o.prism(brushed, out, y + 2.55, y + 3.2, false, true); o.prism(brushed, out, y + 3.2, ceil, false, true);
  for (let i = 0; i < out.length - 1; i++) {
    const [a, b] = out[i], [c, d] = out[i + 1];
    B.g.wall({ c: 0x30403e, r: 0.04, e: 0.12 * 8 }, a, b, c, d, y + 1.05, y + 2.55);
    o.quad({ c: 0xcfcfcb, r: 0.5 }, [cx, y + 2.55, cz], [c, y + 2.55, d], [a, y + 2.55, b], [cx, y + 2.55, cz]);
    o.quad({ c: 0xcfcfcb, r: 0.5 }, [cx, y + 2.55, cz], [a, y + 2.55, b], [c, y + 2.55, d], [cx, y + 2.55, cz]);
    if (i % 5 === 0 || i === 1 || i === 11) o.cyl(M.chrome, inn[i][0], y + 1.05, inn[i][1], 0.025, 1.5, 6);
  }
  // interior seen through the glass
  o.wall({ c: 0xb8b4aa, r: 0.6, e: 0.12 }, x0 + 0.03, z1, x0 + 0.03, z0, y + 1, y + 2.6);
  o.box({ c: 0x8d8a84, r: 0.5 }, x0, y + 1, cz - 1.6, x0 + 0.5, y + 2.1, cz + 1.6);
  for (const k of [-1.6, 0, 1.6]) {
    const mx = x1 - 0.75 - Math.abs(k) * 0.35;
    o.cbox(M.black, mx, y + 1.05, cz + k, 0.05, 0.42, 0.55); o.cbox(M.darkMetal, mx, y + 1.05, cz + k, 0.2, 0.03, 0.25);
    o.cbox(M.black, mx - 0.8, y + 1.05, cz + k, 0.08, 0.35, 0.45);
  }
  for (const k of [-1.5, 0, 1.5]) o.floor(M.strip, x0 + 0.6, cz + k - 0.06, x1 - 0.8, cz + k + 0.06, y + 2.54, true);
  B.bakes.light(B.zone, [cx, y + 2.2, z0 + 1], [cx, y + 2.2, z1 - 1], 1.6, [1, 0.97, 0.92], 4, 0.2);
  const sign = board(B.atlas, 'psc'), sw = Math.min(3.0, x1 - R - x0 - 0.1), sx = (x0 + x1 - R) / 2;
  o.panel(lit(), sx, y + 2.9, z0 - 0.01, sw, sw / 8, Math.PI, sign);
  o.panel(lit(), sx, y + 2.9, z1 + 0.01, sw, sw / 8, 0, sign);
  o.panel(lit(), x1 + 0.01, y + 2.9, cz, Math.min(3.2, z1 - z0 - 2 * R), Math.min(3.2, z1 - z0 - 2 * R) / 8, Math.PI / 2, sign);
  o.tess = t;
  for (const [a, b, c, d] of [[x0, z0, x1 - R, z1], [x1 - R, z0 + R, x1, z1 - R], [x1 - R, z0 + R * 0.3, x1 - R * 0.3, z1 - R * 0.3]]) {
    B.walk.solid(a, y, b, c, ceil, d); B.bakes.block(a, y, b, c, y + 1, d);
  }
}

export function bin(B: Build, x: number, y: number, z: number) {
  B.sub(x, y, z, 0, (o) => { o.cyl(M.steel, 0, 0, 0, 0.28, 0.9, 12, true); o.cyl(M.black, 0, 0.7, 0, 0.285, 0.12, 12); });
  B.walk.solid(x - 0.25, y, z - 0.25, x + 0.25, y + 1.2, z + 0.25);
}

/** Bank of backlit advertising panels. */
export function adRow(B: Build, x: number, y: number, z: number, rot: number, n: number, i0 = 0) {
  const p = 1.9, w = n * p;
  B.sub(x, y, z, rot, (o) => {
    o.box(M.darkMetal, -w / 2 - 0.1, 0.45, 0, w / 2 + 0.1, 2.75, 0.1, 'z');
    for (let i = 0; i < n; i++) o.panel(lit(0.55), -w / 2 + (i + 0.5) * p, 1.6, 0.105, 1.45, 2.1, 0, board(B.atlas, (['ad0', 'ad1', 'ad3', 'ad2'] as const)[(i0 + i) % 4]));
  });
  subSolid(B, x, y, z, rot, -w / 2, 0, w / 2, 0.1);
}

export function vending(B: Build, x: number, y: number, z: number, rot: number, n: number) {
  B.sub(x, y, z, rot, (o) => {
    for (let i = 0; i < n; i++) {
      const c = (i - (n - 1) / 2) * 1.15;
      o.box({ c: i % 2 ? 0x1f4f8a : 0xa82a24, r: 0.3 }, c - 0.52, 0, 0.05, c + 0.52, 1.9, 0.8, 'yz');
      o.panel(lit(0.6), c - 0.1, 1.25, 0.805, 0.72, 1.05, 0, shopfront(B.atlas, 1));
      o.box(M.black, c - 0.42, 0.2, 0.8, c + 0.22, 0.45, 0.81); o.box(M.black, c + 0.32, 1.0, 0.8, c + 0.46, 1.5, 0.82);
    }
  });
  subSolid(B, x, y, z, rot, -n * 0.58, 0, n * 0.58, 0.8);
}

/** Free-standing directory totem. */
export function totem(B: Build, x: number, y: number, z: number, rot: number) {
  B.sub(x, y, z, rot, (o) => {
    o.box(M.darkMetal, -0.55, 0, -0.12, 0.55, 2.3, 0.12, 'y'); o.box(M.steel, -0.6, 0, -0.16, 0.6, 0.12, 0.16, 'y');
    o.panel(lit(0.6), 0, 1.45, 0.125, 0.95, 1.3, 0, board(B.atlas, 'map')); o.panel(lit(0.6), 0, 1.45, -0.125, 0.95, 1.3, Math.PI, board(B.atlas, 'local'));
  });
  subSolid(B, x, y, z, rot, -0.55, -0.12, 0.55, 0.12);
}

/** Yellow safety notice on the floor at the foot of a flight. */
export function floorMark(B: Build, x: number, y: number, z: number) {
  const a = 0.8, b = 0.3;
  B.o.quad({ c: 0xffffff, p: P.sign, r: 0.4 }, [x - a, y + 0.008, z + b], [x + a, y + 0.008, z + b], [x + a, y + 0.008, z - b], [x - a, y + 0.008, z - b], notice(B.atlas), 0);
}
