import { Batch, PAT, type Surf, type V3 } from '../../kit/batch';
import { columns, EAVE, GAP0, GAP1, PORCH, RIDGE, ROOF_Z0, ROOF_Z1, VALLEYS, Z0, Z1 } from './layout';
import { APRON, outline } from './site';

export const C = {
  ochre: { c: 0xc08850, r: 0.75, p: PAT.plaster } as Surf,
  ochre2: { c: 0xbc7e48, r: 0.75, p: PAT.plaster } as Surf,
  foot: { c: 0x5a3a2c, r: 0.8, p: PAT.plaster } as Surf,
  cream: { c: 0xd8d2c4, r: 0.85, p: PAT.plaster } as Surf,
  white: { c: 0xcfcac0, r: 0.85, p: PAT.plaster } as Surf,
  roof: { c: 0xa98a6a, r: 0.7, m: 0.2, p: PAT.corr } as Surf,
  under: { c: 0xc8c4bc, r: 0.7, m: 0.1, p: PAT.corr } as Surf,
  trim: { c: 0x8a4630, r: 0.6 } as Surf,
  timber: { c: 0x9a5c40, r: 0.75, p: PAT.wood } as Surf,
  louvre: { c: 0x4a4c4e, r: 0.5, m: 0.5, p: PAT.slats } as Surf,
  glassRoof: { c: 0x47586c, r: 0.3, m: 0.4 } as Surf,
  sky: { c: 0x8090a0, r: 0.9, p: 29 } as Surf,
  granite: { c: 0x86827c, r: 0.75, p: 20 } as Surf,
  tileW: { c: 0xd6d0c2, r: 0.3, p: PAT.walltile } as Surf,
  green: { c: 0x1f5a4c, r: 0.6, p: PAT.slats } as Surf,
};

/** Roof slope quad. uv.x runs along z so corrugations fall down the slope. */
export function emitSlope(b: Batch, xa: number, ya: number, xb: number, yb: number, z0: number, z1: number, under: boolean, seg = 2) {
  const [x0, y0, x1, y1] = xa < xb ? [xa, ya, xb, yb] : [xb, yb, xa, ya];
  const L = Math.hypot(x1 - x0, y1 - y0), nz = Math.max(1, Math.round((z1 - z0) / seg)), nx = seg > 5 ? 1 : Math.max(1, Math.round(L / seg));
  if (!under) b.quad([x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x1, y1, z0], [z0, 0, z1, L], nz, nx);
  else b.quad([x0, y0, z1], [x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [z1, 0, z0, L], nz, nx);
}

/** Wavy lower edge of the gable infill, as seen on both ends. */
function wave(u: number) { return 0.35 + 0.45 * Math.sin(u * Math.PI * 2 - 0.6) * Math.sin(u * Math.PI); }

export const bays = [0, 1, 2].map((i) => ({ a: VALLEYS[i], b: VALLEYS[i + 1], m: (VALLEYS[i] + VALLEYS[i + 1]) / 2, h: (VALLEYS[i + 1] - VALLEYS[i]) / 2 }));
const slopeK = (b: { h: number }) => (RIDGE - EAVE) / b.h;

export function buildShell(b: Batch, drop: (x: number, z: number) => number, low: boolean) {
  const seg = low ? 20 : 2;
  for (const [bi, bay] of bays.entries()) {
    const k = slopeK(bay), over = 1.0;
    // Main roof with the jack roof along the ridge.
    for (const s of [-1, 1]) {
      const outer = (s < 0 && bi === 0) || (s > 0 && bi === 2);
      const ex = bay.m + s * (bay.h + (outer ? over : 0)), ey = EAVE - (outer ? over * k : 0);
      const ix = bay.m + s * 1.5, iy = RIDGE - 1.5 * k;
      b.use(C.roof); emitSlope(b, ex, ey, ix, iy, ROOF_Z0, ROOF_Z1, false, 40);
      b.use(C.under); emitSlope(b, ex, ey - 0.06, ix, iy - 0.06, ROOF_Z0, ROOF_Z1, true, seg);
      // Jack roof.
      const jx = bay.m + s * 2.1, jy = RIDGE - 2.1 * k + 0.75;
      b.use(C.roof); emitSlope(b, jx, jy, bay.m, RIDGE + 0.75, ROOF_Z0 + 4, ROOF_Z1 - 4, false, 40);
      b.use(C.under); emitSlope(b, jx, jy - 0.05, bay.m, RIDGE + 0.7, ROOF_Z0 + 4, ROOF_Z1 - 4, true, seg);
      if (!low) { b.use(C.sky); emitSlope(b, bay.m + s * 0.4, RIDGE - 0.4 * k + 0.68, bay.m, RIDGE + 0.68, ROOF_Z0 + 4, ROOF_Z1 - 4, true, 20); }
      const lx = bay.m + s * 1.55;
      b.use(C.louvre).box(lx - 0.03, iy - 0.1, ROOF_Z0 + 4.3, lx + 0.03, iy + 0.8, ROOF_Z1 - 4.3, low ? 'yYzZ' : s < 0 ? 'yYzZX' : 'yYzZx');
      if (!low) b.at(lx, 0, 0, s < 0 ? Math.PI / 2 : -Math.PI / 2, () => {
        // Inward face of the ridge glazing.
        const u0 = s < 0 ? -(ROOF_Z1 - 4.3) : ROOF_Z0 + 4.3, u1 = s < 0 ? -(ROOF_Z0 + 4.3) : ROOF_Z1 - 4.3;
        // A narrow strip of glazing between louvred bands.
        b.use(C.louvre).quad([u0, iy - 0.1, 0], [u1, iy - 0.1, 0], [u1, iy + 0.25, 0], [u0, iy + 0.25, 0]).quad([u0, iy + 0.5, 0], [u1, iy + 0.5, 0], [u1, iy + 0.8, 0], [u0, iy + 0.8, 0]);
        b.use(C.sky).quad([u0, iy + 0.25, 0], [u1, iy + 0.25, 0], [u1, iy + 0.5, 0], [u0, iy + 0.5, 0]);
      });
      if (outer) { b.use(C.trim); b.cube(ex, ey - 0.22, (ROOF_Z0 + ROOF_Z1) / 2, 0.12, 0.26, ROOF_Z1 - ROOF_Z0); }
      // Glazed or metal end lanterns.
      for (const [z0, z1, glazed] of [[ROOF_Z0 + 0.6, ROOF_Z0 + 4, true], [ROOF_Z1 - 4, ROOF_Z1 - 0.6, bi !== 1]] as [number, number, boolean][]) {
        b.use(glazed ? C.glassRoof : C.roof); emitSlope(b, jx, jy, bay.m, RIDGE + 0.75, z0, z1, false, 40);
        b.use(C.louvre); b.box(lx - 0.03, iy - 0.1, z0, lx + 0.03, iy + 0.8, z1);
      }
      // Barge boards.
      for (const z of [ROOF_Z0, ROOF_Z1]) {
        b.use(C.trim); b.beam([ex, ey - 0.12, z], [ix, iy - 0.12, z], 0.1, 0.3);
        if (!low) { b.use(C.roof); b.beam([jx, jy - 0.08, z < 0 ? ROOF_Z0 + 0.6 : ROOF_Z1 - 0.6], [bay.m, RIDGE + 0.67, z < 0 ? ROOF_Z0 + 0.6 : ROOF_Z1 - 0.6], 0.1, 0.2); }
      }
      // Lower skillion awning along the open long side.
      if (outer) {
        const ax = bay.m + s * (bay.h - 0.4), bx = ax + s * 2.2;
        b.use(C.roof); emitSlope(b, ax, 3.75, bx, 3.15, Z0 + 0.5, Z1 - 0.5, false, 40);
        b.use(C.under); emitSlope(b, ax, 3.71, bx, 3.11, Z0 + 0.5, Z1 - 0.5, true, seg);
        b.use(C.trim); b.cube(bx, 2.95, (Z0 + Z1) / 2, 0.08, 0.22, Z1 - Z0 - 1);
      }
    }
    // End caps of the jack roof.
    for (const [z, r] of [[ROOF_Z0 + 0.6, Math.PI], [ROOF_Z1 - 0.6, 0]] as const) {
      b.at(bay.m, 0, z, r, () => { b.use(C.white).poly([[-1.6, RIDGE - 1.6 * k - 0.3], [1.6, RIDGE - 1.6 * k - 0.3], [1.6, RIDGE - 1.6 * k + 0.75], [0, RIDGE + 0.75], [-1.6, RIDGE - 1.6 * k + 0.75]]); });
    }
    // Gable infill with the wavy band.
    for (const [z, r] of [[Z0 - 0.25, Math.PI], [Z1 + 0.25, 0]] as const) {
      const hw = bay.h - 0.05, N = low ? 8 : 28;
      const base = 3.55, top = (u: number) => RIDGE - Math.abs(u) * k;
      for (const side of [0, Math.PI]) b.at(bay.m, 0, z, r + side, () => {
        const zz = side ? 0.1 : 0.05;
        for (let i = 0; i < N; i++) {
          const u0 = -hw + (2 * hw * i) / N, u1 = -hw + (2 * hw * (i + 1)) / N;
          const w = (u: number) => base + 0.45 + wave((u + hw) / (2 * hw));
          const w0 = Math.min(top(u0) - 0.1, w(side ? -u0 : u0)), w1 = Math.min(top(u1) - 0.1, w(side ? -u1 : u1));
          b.use(side ? C.cream : C.ochre2).quad([u0, base, zz], [u1, base, zz], [u1, w1, zz], [u0, w0, zz], [u0, base, u1, w1]);
          b.use(C.cream).quad([u0, w0, zz], [u1, w1, zz], [u1, top(u1), zz], [u0, top(u0), zz], [u0, w0, u1, top(u1)]);
        }
        if (!side) {
          b.push(0, 5.75, 0.05, 0, Math.PI / 2);
          b.use(C.ochre2).cyl(0, 0, 0, 0.62, 0.06, 20); b.use({ c: 0x3a2a22, r: 0.7, p: PAT.slats }).cyl(0, 0, 0, 0.42, 0.09, 20);
          b.pop();
        }
      });
      b.use(C.cream).box(bay.m - hw, 3.3, z - 0.2, bay.m + hw, 3.6, z + 0.2);
    }
  }
  // Valley gutters and the long beams.
  for (const x of [-20.0, 20.2]) { b.use(C.ochre).box(x - 0.18, 3.3, Z0, x + 0.18, 3.95, Z1, '', low ? 0 : 4); }
  b.use(C.timber).box(-7.15, 3.6, Z0, -6.65, 4.0, Z1);
  b.use(C.ochre).box(-8.95, 3.1, Z0, -8.65, 3.4, Z1);
  b.use(C.ochre2).box(6.6, 3.4, Z0, 7.1, 4.1, Z1);
  b.use(C.timber).box(-7.4, 3.95, ROOF_Z0, -5.8, 4.12, ROOF_Z1);
  // Columns.
  for (const [x, z] of columns) {
    b.use(C.ochre).cube(x, 0.5, z, 0.36, 3.5, 0.36, 'yY');
    b.use(C.foot).cube(x, 0, z, 0.42, 0.5, 0.42, 'y');
    b.use(C.ochre2).cube(x, 3.15, z, 0.46, 0.15, 0.46);
    if (!low && x < 0) for (const d of [-1, 1]) b.use(C.timber).beam([x, 2.7, z], [x, 3.35, z + d * 0.7], 0.1, 0.12);
  }
  // Gable posts framing the entrances.
  for (const [x, z] of gablePosts()) { b.use(C.ochre).cube(x, 0.5, z, 0.4, 2.85, 0.4, 'yY'); b.use(C.foot).cube(x, 0, z, 0.46, 0.5, 0.46, 'y'); }

  // North-east back wall (end of stall row A), with the side entrance.
  for (const [z0, z1] of WALLS) {
    b.use(C.cream).box(20.1, 0, z0, 20.35, 4.0, z1, 'y');
    if (!low) for (let z = z0 + 3; z < z1 - 2; z += 6.33) b.use(C.louvre).box(20.3, 2.9, z - 1, 20.38, 3.6, z + 1);
  }
  apron(b, drop, low);
  buildPorch(b, low);
}

export const WALLS: [number, number][] = [[Z0, GAP0], [GAP1, Z1]];
/** Sloped skirt joining the raised floor to the surrounding ground. */
function apron(b: Batch, drop: (x: number, z: number) => number, low: boolean) {
  const o = outline(0), e = outline(APRON), y = (x: number, z: number) => Math.min(-0.02, drop(x, z) - 0.03);
  b.use(C.granite);
  for (let i = 0; i < o.length; i++) {
    const k = (i + 1) % o.length, [ax, az] = o[i], [bx, bz] = o[k], [cx, cz] = e[i], [dx, dz] = e[k];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / (low ? 20 : 3)));
    const L = (p: number, q: number, t: number) => p + (q - p) * t;
    for (let m = 0; m < n; m++) {
      const t0 = m / n, t1 = (m + 1) / n;
      const A: V3 = [L(ax, bx, t0), 0, L(az, bz, t0)], B: V3 = [L(ax, bx, t1), 0, L(az, bz, t1)];
      const D: V3 = [L(cx, dx, t0), 0, L(cz, dz, t0)], E: V3 = [L(cx, dx, t1), 0, L(cz, dz, t1)];
      D[1] = y(D[0], D[2]); E[1] = y(E[0], E[2]);
      b.quad(A, B, E, D);
      b.quad(D, E, [E[0], E[1] - 0.6, E[2]], [D[0], D[1] - 0.6, D[2]]);
    }
  }
}

export function gablePosts(): [number, number][] {
  const p: [number, number][] = [];
  for (const z of [Z0 - 0.25, Z1 + 0.25]) for (const x of [-15.9, -11.8, 3.8, 9.8, 17]) p.push([x, z]);

  return p;
}
export const PORCH_COLS: [number, number][] = [[-5.2, -42.2], [-3.0, -42.2], [1.0, -42.2], [3.2, -42.2]];

function buildPorch(b: Batch, low: boolean) {
  const { x0, x1, z0, z1 } = PORCH;
  // Wings.
  for (const [a, c] of [[x0, -3.8], [1.8, x1]] as const) {
    b.use(C.cream).box(a, 0, z0 + 1.6, c, 3.6, z1, 'y', low ? 0 : 1.5);
    b.use(C.foot).box(a - 0.03, 0, z0 + 1.57, c + 0.03, 0.45, z1, 'y');
    const m = (a + c) / 2;
    for (const dx of [-0.0]) { b.use(C.ochre).box(m + dx - 0.85, 0.8, z0 + 1.55, m + dx + 0.85, 2.95, z0 + 1.62, 'Z'); b.use(C.green).box(m + dx - 0.6, 1.0, z0 + 1.52, m + dx + 0.6, 2.7, z0 + 1.6, 'Z'); }
    b.use(C.white).box(a - 0.15, 3.5, z0 + 1.4, c + 0.15, 4.1, z1);
  }
  // Entrance corridor.
  b.use(C.cream).box(-3.8, 3.1, z0 + 0.2, 1.8, 3.6, z1);
  b.use(C.white).box(x0 + 0.6, 3.15, z0, x1 - 0.6, 3.9, z0 + 1.8);
  b.use(C.ochre).box(x0 + 0.58, 3.5, z0 - 0.02, x1 - 0.58, 3.62, z0 + 1.8);
  b.use(C.white).box(x0 + 0.45, 3.85, z0 - 0.15, x1 - 0.45, 4.05, z0 + 1.8);
  for (const [x, z] of PORCH_COLS) {
    b.use(C.ochre).cube(x, 0.6, z, 0.75, 2.4, 0.75, 'yY');
    b.use(C.foot).cube(x, 0, z, 0.85, 0.6, 0.85, 'y');
    b.use(C.white).cube(x, 2.95, z, 0.9, 0.25, 0.9);
  }
  b.use(C.ochre2).box(x0 + 0.8, 4.05, z0 + 0.4, x1 - 0.8, 4.6, z0 + 0.7, 'y');
}
