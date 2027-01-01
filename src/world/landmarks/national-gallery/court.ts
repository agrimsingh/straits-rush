// Former Supreme Court (1939): pedimented portico, Ionic wings, copper dome and rear ranges.
import { offsetRing, ringEdges, type Vec2, type Vec3 } from '../_kit/kit';
import { M, PAL_SC, PAL_SIDE, along, back, banner, blk, column, detail, entablature, facade, farWall, front, hash, hip, horiz, lattice, ledge, lit, mould, oculus, pal, pane, rail, side, slope, up, usePal, xpanel, type G, type Open } from './geom';
import { FLOOR, FRONT, R, REAR, SC, SC_L, SC_R, southX } from './plan';

const FAR = farWall([4.1, 6], [0.38, 0.5]);
const FARW = farWall([3.6, 4.4], [0.36, 0.5], 0xa8a7a2, 0.35);
const NEARFAR = farWall([4.1, 4.6], [0.4, 0.55], 0xa5a49f, 0.2);
const PIER = 14.0;            // half width of the projecting centre
export const COLX = [3.15, 9.25, 11.5];
export const BAYS = [-6.2, 0, 6.2];
export const COLZ = SC.porticoZ - 1.1;
const PLINTH = SC.porticoZ + 0.1, PORCH = 9.2, RECESS = SC.porticoZ - 0.6;
const band = lit({ color: 0xa88c58, metalness: 0.5, roughness: 0.4 }, 0.8, 0xffd890);

/** Low, soft masses that stand in for carved relief without copying it. */
function relief(b: G, x: number, y: number, w: number, h: number, z: number, n: number) {
  if (b.lod) return;
  const P = pal();
  b.shade({ ao: 0.8, tint: 0.88 }, () => front(b, P.bit, x - w / 2, x + w / 2, y, y + h, z + 0.02));
  blk(b, P.bit, x - w / 2 - 0.1, x + w / 2 + 0.1, y + h, y + h + 0.1, z, z + 0.12); blk(b, P.bit, x - w / 2 - 0.1, x + w / 2 + 0.1, y - 0.1, y, z, z + 0.12);
  for (let i = 0; i < n * 2; i++) {
    const cx = x + ((i + 0.5) / (n * 2) - 0.5) * w * 0.96, hh = h * (0.25 + 0.15 * hash(i + x)), r = (w / n) * 0.24;
    b.shade({ tint: 0.95 }, () => b.ellipsoid(P.bit, [cx, y + h * (0.42 + 0.12 * hash(i * 3 + x)), z + 0.02], [r, hh, 0.05], 6, 3));
  }
}

/** Wall lantern on a bracket. */
function lantern(b: G, x: number, y: number, z: number) {
  if (b.lod) return;
  blk(b, M.bronze, x - 0.05, x + 0.05, y + 0.3, y + 0.4, z, z + 0.45);
  blk(b, M.bronze, x - 0.15, x + 0.15, y - 0.2, y + 0.6, z, z + 0.06);
  b.cylinder(M.bulb, x, y - 0.3, z + 0.45, 0.13, 0.6, 6, { rTop: 0.2, top: false });
  b.cylinder(M.bronze, x, y + 0.3, z + 0.45, 0.26, 0.25, 6, { rTop: 0.04 });
}

function wingFront(b: G, sgn: number) {
  const P = pal(), X = (d: number) => sgn * d, span = (a: number, c: number) => [Math.min(X(a), X(c)), Math.max(X(a), X(c))];
  const [xa, xb] = span(PIER, SC.hw), y0 = 8.5, yI = y0 + 9.15;
  const bays = [0, 1, 2, 3, 4].map((i) => X(17.2 + i * 4.1));
  const lower: Open[] = bays.flatMap((x, i): Open[] => [
    { x, y: 1.6, w: 1.5, h: 3.7, arch: true, depth: 0.45, n: [2, 4], room: i % 2 === 0 },
    { x, y: 6.05, w: 1.5, h: 0.65, n: [4, 1], trim: 'none', depth: 0.2 },
  ]);
  const mid: Open[] = bays.flatMap((x): Open[] => [
    { x, y: 9.0, w: 1.6, h: 4.0, arch: true, depth: 0.5, n: [2, 4] },
    { x, y: 14.9, w: 1.5, h: 2.2, n: [2, 3], depth: 0.35 },
  ]);
  const attic: Open[] = bays.map((x) => ({ x, y: 20.7, w: 1.5, h: 1.9, n: [2, 3] }));
  b.shade({ glow: up(0, 5, 0.8, 0.35) }, () => facade(b, xa, xb, -3, y0, lower, { s: P.base, far: FAR }));
  b.shade({ glow: up(y0, 4, 1.2, 0.45), ao: 0.9 }, () => facade(b, xa, xb, y0, 20.2, mid, { far: FAR }));
  b.shade({ glow: up(20.2, 1.5, 2.0, 1.1) }, () => facade(b, xa, xb, 20.2, SC.colTop + 0.1, attic, { far: FAR }));
  const [ia, ib] = span(14.2, 36.6);
  b.shade({ glow: 0.8 }, () => {
    if (b.lod === 2) { front(b, P.trim, ia, ib, yI, yI + 2, 0.6); return; }
    blk(b, P.trim, ia, ib, yI, yI + 0.45, 0, 1.1, 'b');
    blk(b, P.trim, ia, ib, yI + 0.45, yI + 1.35, 0, 1.18, 'b');
    blk(b, P.trim, ia - 0.15, ib + 0.15, yI + 1.35, yI + 1.55, 0, 1.38, 'b');
    blk(b, P.trim, ia - 0.3, ib + 0.3, yI + 1.55, yI + 1.8, 0, 1.6);
    blk(b, P.trim, ia + 0.2, ib - 0.2, yI + 1.8, 20.3, 0, 1.0, 't');
  });
  if (b.lod === 2) return;
  b.shade({ glow: 0.6 }, () => {
    ledge(b, P.trim, xa, xb, 7.1, 0.6, 0.35); ledge(b, P.trim, xa, xb, 0, 1.2, 0.16);
    blk(b, P.trim, ia, ib, y0 - 0.6, y0, 0, 1.1);
    for (const x of bays) {
      if (b.lod) { front(b, P.col, x - 0.9, x + 0.9, y0, y0 + 0.5, 0.3); continue; }
      blk(b, P.trim, x - 1.0, x + 1.0, y0, y0 + 0.12, 0, 0.6, 't');
      xpanel(b, x, y0 + 0.18, 1.6, 0.5, 0.4);
    }
  });
  for (let i = 0; i < 6; i++) column(b, X(15.15 + i * 4.1), y0, 0, 9.15, 0.6, 'ionic', { half: true, glow: 1.3 });
  banner(b, X(17.2 + 2 * 4.1), 11.2, 2.5, 6.2, 1.25);
  if (b.lod) return;
  b.shade({ glow: 0.6 }, () => {
    for (const x of bays) { blk(b, P.bit, x - 1.15, x + 1.15, 14.2, 14.4, 0, 0.16); blk(b, P.bit, x - 0.3, x + 0.3, 13.5, 14.2, 0, 0.12, 'b'); }
    for (let i = 0; i < 6; i++) { const x = X(15.15 + i * 4.1); blk(b, P.base, x - 0.6, x + 0.6, 1.2, 5.3, 0, 0.12, ''); blk(b, P.trim, x - 0.75, x + 0.75, 5.3, 5.65, 0, 0.24); blk(b, P.trim, x - 0.65, x + 0.65, 5.65, 7.1, 0, 0.14, ''); }
    blk(b, P.base, X(38.2) - 0.6, X(38.2) + 0.6, 7.5, 9.6, 0, 0.9);
    b.lathe(P.trim, [[0.42, 0], [0.12, 1.9], [0, 2.3]], X(38.2), 9.6, 0.45, 4, { flat: true });
  });
}

function portico(b: G) {
  const P = pal(), y0 = 8.8, y1 = SC.colTop, zp = SC.porchZ;
  b.at(SC.x, 0, 0, 0, () => {
    const doors: Open[] = BAYS.map((x) => ({ x, y: FLOOR + 0.15, w: 2.8, h: 5.2, arch: true, depth: 0.6, s: M.grille, kind: 'door', room: true, n: [3, 4] }));
    const opens: Open[] = BAYS.flatMap((x): Open[] => [
      { x, y: 9.2, w: 2.6, h: 4.8, arch: true, depth: 0.55, s: M.shop, n: [4, 5] },
      { x, y: 20.5, w: 1.6, h: 2.0, n: [2, 3] },
    ]);
    b.shade({ glow: up(0, 4, 1.0, 0.6) }, () => {
      facade(b, -PIER, PIER, -3, y0, doors, { z: FRONT, s: P.base, far: FAR });
      for (const sx of [-1, 1]) {
        const sp = (a: number, c: number): [number, number] => (sx > 0 ? [a, c] : [-c, -a]);
        // Outer pier of the centre mass, with a lantern.
        const [pa, pb] = sp(12.4, PIER);
        blk(b, P.base, pa, pb, -3, y0, FRONT - 0.1, PLINTH, 't');
        lantern(b, sx * 13.2, 4.6, PLINTH);
        if (b.lod < 2) { blk(b, P.trim, pa - 0.08, pb + 0.08, 0, 1.2, FRONT, PLINTH + 0.12, 't'); blk(b, P.trim, pa - 0.1, pb + 0.1, 8.3, y0, FRONT, PLINTH + 0.15); }
        // Recessed doorway beside the porch.
        const [ra, rb] = sp(PORCH, 12.4);
        facade(b, ra, rb, -3, y0, [{ x: sx * 10.8, y: FLOOR + 0.15, w: 1.9, h: 5.2, arch: true, depth: 0.5, kind: 'door', s: M.grille, n: [2, 4] }], { z: RECESS, s: P.base });
        horiz(b, P.trim, ra, rb, FRONT, RECESS, y0);
        lattice(b, ra, rb, y0, RECESS - 0.2);
        if (b.lod < 2) ledge(b, P.trim, ra, rb, 8.3, 0.5, 0.2, RECESS);
      }
      // Open porch with three bays.
      if (b.lod === 0) {
        facade(b, -PORCH, PORCH, -3, y0, BAYS.map((x) => ({ x, y: FLOOR, w: 4.4, h: 6.0, depth: 0.7, open: true, trim: 'none' })), { z: zp, s: P.base });
        const ceil = FLOOR + 6.0;
        b.shade({ ao: 0.65 }, () => {
          for (const sx of [-1, 1]) side(b, P.base, sx * 8.4, 0, ceil + 0.5, FRONT, zp - 0.7, -sx);
          horiz(b, P.soffit, -8.4, 8.4, FRONT, zp - 0.7, ceil + 0.5, false);
          back(b, P.base, -8.4, 8.4, ceil, ceil + 0.5, zp - 0.7);
          for (const x of [-3.1, 3.1]) {
            blk(b, P.base, x - 0.9, x + 0.9, 0, ceil, zp - 1.6, zp - 0.7, 'k');
            blk(b, P.trim, x - 0.5, x + 0.5, ceil, ceil + 0.5, FRONT, zp - 0.7, 'b');
          }
        });
        for (const x of [-3.1, 3.1]) { blk(b, P.trim, x - 1.0, x + 1.0, 0, 1.1, zp - 0.1, zp + 0.15, 't'); blk(b, P.trim, x - 0.98, x + 0.98, ceil - 0.3, ceil, zp - 0.1, zp + 0.1); }
        for (const sx of [-1, 1]) blk(b, P.trim, sx * 8.8 - 0.45, sx * 8.8 + 0.45, 0, 1.1, zp - 0.1, zp + 0.15, 't');
        blk(b, M.pave, -8.4, 8.4, 0, FLOOR + 0.15, FRONT, FRONT + 1.6, 't');
        for (const x of BAYS) { horiz(b, M.bulb, x - 0.5, x + 0.5, zp - 4.5, zp - 3.5, ceil + 0.47, false); relief(b, x, 6.85, 4.2, 0.95, zp, 9); }
      } else if (b.lod === 1) {
        front(b, P.base, -PORCH, PORCH, -3, y0, zp);
        b.shade({ glow: 0.9 }, () => { for (const x of BAYS) pane(b, M.shop, x - 2.2, x + 2.2, 0.2, 6.1, zp + 0.05, 4, 4); });
      } else front(b, P.base, -PORCH, PORCH, -3, y0, zp);
      for (const sx of [-1, 1]) side(b, P.base, sx * PORCH, -3, y0, RECESS, zp, sx);
      horiz(b, P.trim, -PORCH, PORCH, FRONT, zp, y0);
      ledge(b, P.trim, -PORCH - 0.2, PORCH + 0.2, 8.3, 0.5, 0.3, zp);
      lattice(b, -PORCH, PORCH, y0, zp - 0.22, 1.1, 3.1);
      if (b.lod === 0) for (const sx of [-1, 1]) b.at(sx * (PORCH - 0.22), 0, (zp + RECESS) / 2, (sx * Math.PI) / 2, () => lattice(b, -(zp - RECESS) / 2 + 0.2, (zp - RECESS) / 2 - 0.2, y0, 0, 1.1));
    });
    b.at(0, 0, FRONT, 0, () => {
      b.shade({ glow: up(y0, 6, 1.9, 0.7), ao: 0.9 }, () => facade(b, -PIER, PIER, y0, y1 + 0.1, opens, { far: FAR, rows: 1.5 }));
      b.shade({ glow: 1.2 }, () => {
        for (const sx of [-1, 1]) blk(b, P.wall, sx > 0 ? 12.6 : -PIER, sx > 0 ? PIER : -12.6, y0, y1 + 0.1, -0.1, 1.0, 't');
        for (const x of BAYS) {
          oculus(b, x, 16.4, 0.6);
          if (b.lod === 0) {
            for (const s2 of [-1, 1]) blk(b, P.col, x + s2 * 2.15 - 0.25, x + s2 * 2.15 + 0.25, y0, 17.9, 0, 0.25, '');
            blk(b, P.trim, x - 1.9, x + 1.9, 14.4, 14.6, 0, 0.35);
            relief(b, x, 18.95, 3.4, 0.8, 0, 6);
          }
        }
        ledge(b, P.trim, -12.6, 12.6, 17.9, 0.6, 0.4);
      });
    });
    for (const d of COLX) for (const sx of [-1, 1]) column(b, sx * d, y0, COLZ, y1 - y0, 0.85, 'corinthian', { glow: 2.4 });
  });
  const ring = R(SC.x - 12.4, SC.x + 12.4, FRONT - 3, PLINTH - 0.3);
  b.shade({ glow: 1.5 }, () => {
    entablature(b, ring, y1, SC.cornice, 1.15, { base: P.soffit, cap: true, blocks: 0.85, skip: (e) => e.n[1] < -0.5 });
    pediment(b, SC.x, PLINTH + 0.3, 0, 13.2, SC.cornice, 30.0, 10, true);
  });
}

/** Triangular pediment. */
function pediment(b: G, cx: number, cz: number, rot: number, hw: number, y: number, apex: number, depth: number, grand: boolean) {
  const P = pal(), rise = apex - y, zi = b.lod ? 0 : -0.6;
  b.at(cx, 0, cz, rot, () => {
    b.shade({ ao: 0.65, tint: 0.8 }, () => b.poly(P.col, [[-hw + 0.4, y, zi], [hw - 0.4, y, zi], [0, apex - 0.2, zi]]));
    for (const sx of [-1, 1]) {
      if (b.lod < 2) b.beam(P.trim, [sx * (hw + 0.2), y + 0.1, 0.2], [0, apex + 0.1, 0.2], 1.6, 0.45, true);
      if (b.lod === 0) b.beam(P.trim, [sx * (hw - 0.6), y - 0.1, 0], [0, apex - 0.25, 0], 1.3, 0.3, true);
      slope(b, M.roof, [sx * (hw + 0.2), y + 0.35, -0.4], [sx * (hw + 0.2), y + 0.35, -depth], [0, apex + 0.4, -depth], [0, apex + 0.4, -0.4]);
      if (b.lod === 0 && grand) for (let i = 3; i < 16; i++) {
        const t = i / 16, x = sx * hw * (1 - t), yy = y + rise * t;
        blk(b, P.bit, x - 0.14, x + 0.14, yy - 0.65, yy - 0.3, zi, 0.5, 'b');
      }
    }
    if (b.lod < 2) b.beam(M.ridge, [0, apex + 0.45, -0.4], [0, apex + 0.45, -depth], 0.3, 0.2);
    if (grand && b.lod === 0) for (let i = -9; i <= 9; i++) {
      const x = i * 1.0, h = Math.max(0.3, 2.2 * (1 - Math.abs(x) / 10.5)) * (0.8 + 0.2 * hash(i + 20));
      b.shade({ tint: 0.85 }, () => {
        b.ellipsoid(P.bit, [x, y + h * 0.42, zi + 0.05], [0.45, h * 0.5, 0.2], 8, 5);
        if (h > 1) b.ellipsoid(P.bit, [x + 0.05, y + h * 0.98, zi + 0.1], [0.17, 0.2, 0.15], 6, 4);
      });
    }
  });
}

function wingSides(b: G) {
  const P = pal();
  const face = (len: number, inner: boolean) => {
    detail(inner ? 1 : 2);
    const xs = [-1, 0, 1].map((i) => i * 5.6);
    const lo: Open[] = xs.map((x) => ({ x, y: 1.6, w: 1.5, h: 3.7, arch: true, n: [2, 4], depth: 0.4 }));
    const hi: Open[] = xs.flatMap((x, i): Open[] => {
      const s = !inner && i === 2 ? M.blind : M.glass;
      return [{ x, y: 9.4, w: 1.6, h: 3.4, trim: 'pediment', n: [2, 4], s }, { x, y: 16.2, w: 1.5, h: 2.5, n: [2, 3], s }, { x, y: 20.7, w: 1.5, h: 1.9, n: [2, 3], s }];
    });
    b.shade({ glow: inner ? 0.8 : up(0, 8, 0.8, 0.45), ao: inner ? 0.75 : 1 }, () => {
      facade(b, -len / 2, len / 2, -3, 8.5, lo, { s: P.base, far: FAR });
      facade(b, -len / 2, len / 2, 8.5, SC.colTop + 0.1, hi, { far: FAR });
      ledge(b, P.trim, -len / 2, len / 2, 7.1, 0.6, 0.35); ledge(b, P.trim, -len / 2, len / 2, 0, 1.2, 0.16);
      if (b.lod === 0) for (const x of xs) front(b, M.bronze, x - 0.8, x + 0.8, 8.6, 9.1, 0.05);
      if (!inner) for (const x of [-2.8, 2.8]) lantern(b, x, 4.2, 0);
    });
    detail(2);
  };
  along(b, [SC_L, SC.back], [SC_L, FRONT], (l) => face(l, false));
  along(b, [SC_R, FRONT], [SC_R, SC.back], (l) => face(l, true));
  along(b, [SC_R, SC.back], [SC_L, SC.back], (l) => b.shade({ glow: 0.6 }, () => {
    front(b, NEARFAR, -l / 2, l / 2, 9, SC.colTop + 0.1, 0);
  }));
}

/** Lower ranges around the inner courtyard. */
function rearRun(b: G, xa: number, xb: number, T: number, o: { arcade?: boolean; lit?: boolean; centre?: boolean } = {}) {
  const P = pal(), len = xb - xa, n = Math.max(1, Math.round((len - 1.6) / 3.7)), pitch = (len - 1.6) / n, y8 = 8.0;
  const xs = len < 3 ? [] : Array.from({ length: n }, (_, i) => xa + 0.8 + (i + 0.5) * pitch);
  const s = o.lit ? M.glass : M.glassDim, mid = o.centre ? Math.floor(n / 2) : -1;
  const lo: Open[] = xs.map((x, i) => o.arcade ? { x, y: 0.3, w: i === mid ? 2.6 : 2.2, h: 5.0, arch: true, depth: 1.2, s: i === mid ? M.shop : M.glassDim, n: [3, 4], kind: 'door' } : { x, y: 2.0, w: 1.5, h: 3.0, s, n: [2, 4] });
  const hi: Open[] = xs.flatMap((x, i): Open[] => [
    { x, y: 9.6, w: 1.4, h: 3.0, s, trim: i === mid ? 'pediment' : 'hood', n: [2, 4] }, { x, y: 14.4, w: 1.3, h: 2.1, s, n: [2, 3] }, { x, y: 17.6, w: 1.3, h: 1.4, s, n: [2, 2], trim: 'sill' },
  ]);
  b.shade({ glow: up(0, 6, 1.2, 0.6) }, () => {
    facade(b, xa, xb, -3, y8, lo, { s: P.base, far: FARW });
    facade(b, xa, xb, y8, T, hi, { far: FARW });
    ledge(b, P.trim, xa, xb, 7.4, 0.6, 0.3);
    ledge(b, P.trim, xa - 0.3, xb + 0.3, T - 1.2, 0.8, 0.7);
    if (mid >= 0 && b.lod < 2) {
      const x = xs[mid];
      blk(b, P.trim, x - 1.5, x + 1.5, 8.6, 8.9, 0, 1.0);
      rail(b, P.bit, x - 1.4, x + 1.4, 8.9, 0.9, 0.9);
    }
    if (b.lod === 0 && o.arcade) for (let i = 1; i < n; i += 2) lantern(b, xa + 0.8 + i * pitch, 3.6, 0);
  });
}

function ranges(b: G) {
  usePal(PAL_SIDE);
  const P = pal(), T = SC.wingTop;
  const edge = (p: Vec2, q: Vec2, o: { arcade?: boolean; lit?: boolean; centre?: boolean } = {}) => along(b, p, q, (l) => rearRun(b, -l / 2, l / 2, T, o));
  detail(1);
  edge(SC.s1, SC.s0, { arcade: true, centre: true });
  edge(SC.s0, [SC_L, SC.s0[1]]);
  edge([SC_R, SC.nRear], [SC_R, REAR]);
  edge([SC.nInset, SC.nRear], [SC_R, SC.nRear], { lit: true });
  edge([SC.nInset, SC.back], [SC.nInset, SC.nRear], { lit: true });
  edge([SC_R, SC.back], [SC.nInset, SC.back], { lit: true });
  // Rear front on Supreme Court Lane with its own pedimented centre.
  const C = 10.5, top = 22.4;
  b.at(SC.x, 0, REAR, Math.PI, () => {
    rearRun(b, SC.x - SC_R, -C, T, { arcade: true });
    rearRun(b, C, SC.x - SC.s1[0], T, { arcade: true });
    const zc = 0.8, xs = [-5.6, 0, 5.6];
    b.shade({ glow: up(0, 8, 1.5, 1.0) }, () => {
      facade(b, -C, C, -3, 8.2, xs.map((x): Open => ({ x, y: 0.3, w: 3.2, h: 5.4, arch: true, depth: 0.8, s: M.shop, kind: 'door' })), { z: zc, s: P.base, far: FARW });
      facade(b, -C, C, 8.2, 20.4, xs.map((x): Open => ({ x, y: 9.6, w: 2.0, h: 4.4, trim: 'pediment' })), { z: zc, far: FARW });
      for (const sx of [-1, 1]) side(b, P.wall, sx * C, -3, top, 0, zc, sx);
      for (const x of xs) oculus(b, x, 17.2, 0.8, zc);
      blk(b, P.trim, -C - 0.3, C + 0.3, 7.5, 8.2, 0, zc + 0.9);
      blk(b, P.trim, -C - 0.2, C + 0.2, 20.4, top - 0.6, -0.1, zc + 1.1, 'b');
      blk(b, P.trim, -C - 0.7, C + 0.7, top - 0.6, top, -0.1, zc + 1.6);
      pediment(b, 0, zc + 1.0, 0, C + 0.4, top, top + 2.8, 9, false);
    });
    for (const x of [-8.6, -2.8, 2.8, 8.6]) column(b, x, 8.2, zc, 12.2, 0.65, 'corinthian', { half: true, glow: 2.2 });
  });
  // Courtyard under the canopy, with the inner rotunda and its small cupola.
  const cS = southX(-7) + 8, cN = SC.nInset - 8.5, court = R(cS, cN, SC.nRear, SC.back);
  const outer: Vec2[] = [SC.s0, [SC.nInset, SC.back], [SC.nInset, SC.nRear], [SC_R, SC.nRear], [SC_R, REAR], SC.s1];
  if (b.lod === 2) { b.cap(M.deck, outer, T); return; }
  b.cap(M.deck, outer, T, false, [court]);
  b.shade({ ao: 0.7 }, () => b.wall(FARW, [court[3], court[0], court[1], court[2]], SC.rotY, T));
  b.cap(M.wood, court, SC.rotY);
  const seg = b.pick(24, 12);
  b.shade({ glow: 1.6 }, () => {
    b.lathe(P.wall, [[SC.rotR, SC.rotY], [SC.rotR, 17.5], [SC.rotR + 0.4, 18], [SC.rotR - 0.3, 18.2]], SC.x, 0, SC.rotZ, seg);
    const prof = Array.from({ length: 7 }, (_, i): Vec2 => { const a = (i / 6) * 1.33; return [(SC.rotR - 0.3) * Math.cos(a), 18.2 + 5.2 * Math.sin(a)]; });
    b.lathe(M.white, [...prof, [1.4, 24.6], [0, 25.4]], SC.x, 0, SC.rotZ, seg);
  });
  // Solar strip along the south roof.
  const rotY = Math.atan2(SC.s0[0] - SC.s1[0], SC.s0[1] - SC.s1[1]);
  b.block(M.louvre, southX(-12) + 3.6, T, -12, 3.4, 0.8, 32, { rotY, top: M.pv });
  // Parapet and plant on the exposed roof.
  b.extrude(P.trim, outer, T, T + 0.7, { holes: [offsetRing(outer, -0.4)], smooth: 0 });
  for (const [x, z] of [[-40, -27], [-86, -27], [-33, -8]]) {
    b.block(M.plant, x, T, z, 3.2, 1.6, 2.2, { bevel: 0.08 });
    if (b.lod === 0) { b.block(M.louvre, x, T + 0.3, z, 3.25, 1.0, 1.8, { top: false }); b.cylinder(M.dark, x, T + 1.6, z, 0.7, 0.15, 10); b.block(M.plant, x + 3, T + 0.2, z, 3, 0.6, 0.7); }
  }
  detail(2);
}

/** Small drum column. */
function drumColumn(b: G, y0: number, h: number, z: number, r: number) {
  const seg = b.pick(10, 5);
  b.shade({ glow: up(y0, 3, 2.6, 1.2) }, () => {
    b.lathe(pal().fin, [[r, y0], [r * 0.97, y0 + h * 0.4], [r * 0.86, y0 + h - r * 2]], 0, 0, z, seg);
    b.lathe(pal().col, [[r * 0.86, y0 + h - r * 2], [r * 1.35, y0 + h]], 0, 0, z, seg);
    if (b.lod === 0) { b.lathe(pal().col, [[r * 1.3, y0], [r * 1.25, y0 + 0.25], [r, y0 + 0.4]], 0, 0, z, 8); blk(b, pal().bit, -r * 1.4, r * 1.4, y0 + h - 0.15, y0 + h, z - r * 1.4, z + r * 1.4, 'bk'); }
  });
}

function dome(b: G) {
  const P = pal(), seg = b.pick(48, 24, 12);
  const L = (prof: Vec2[], s = P.trim) => b.lathe(s, prof, 0, 0, 0, seg, { crease: true });
  b.at(SC.x, 0, SC.domeZ, 0, () => {
    const a = 9.8, c = 5.2;
    const oct: Vec2[] = [[a, c], [c, a], [-c, a], [-a, c], [-a, -c], [-c, -a], [c, -a], [a, -c]];
    b.shade({ glow: 1.2 }, () => {
      b.extrude(P.wall, oct, SC.cornice - 0.5, 31.2, { top: M.deck, smooth: 0 });
      if (b.lod < 2) {
        mould(b, P.trim, oct, [[0, 29.7], [0.35, 30.0], [0.35, 30.2], [0, 30.25]]);
        for (const e of ringEdges(oct)) b.at(e.mid[0], 0, e.mid[1], e.rotY, () => { for (const sx of [-1, 1]) xpanel(b, sx * e.len * 0.24, 30.4, e.len * 0.36, 0.6); });
      }
      L([[9.0, 31.2], [9.0, 32.7], [9.3, 33.1], [9.3, 33.3], [9.0, 33.4], [9.0, 33.9], [7.6, 33.9]], P.wall);
    });
    const y0 = 33.9, y1 = 39.4, rin = b.lod === 2 ? 8.5 : 7.7, rout = 8.8;
    b.shade({ glow: 0.55, ao: 0.62 }, () => b.lathe(P.wall, [[rin, y0], [rin, y1 + 0.1]], 0, 0, 0, seg));
    if (b.lod < 2) for (let i = 0; i < 8; i++) {
      const rot = (i / 8) * Math.PI * 2;
      // Recessed doorway bays, one on each axis.
      b.at(0, 0, 0, rot, () => {
        pane(b, M.glass, -0.6, 0.6, y0 + 0.05, y0 + 2.3, rin + 0.08, 2, 3);
        pane(b, M.glass, -0.45, 0.45, y0 + 3.7, y0 + 4.5, rin + 0.08, 2, 2);
        if (b.lod === 0) { blk(b, P.bit, -0.9, 0.9, y0 + 2.3, y0 + 2.55, rin - 0.1, rin + 0.35); for (const sx of [-0.7, 0.7]) blk(b, P.bit, sx - 0.1, sx + 0.1, y0, y0 + 2.3, rin - 0.1, rin + 0.25, ''); }
      });
      // Solid piers with an arched niche, each flanked by coupled columns.
      b.at(0, 0, 0, rot + Math.PI / 8, () => {
        const zf = rout - 0.3, w = 0.66, sp = 36.9;
        const arc = (rr: number, z: number) => Array.from({ length: 9 }, (_, j): Vec3 => [Math.cos((j / 8) * Math.PI) * rr, sp + Math.sin((j / 8) * Math.PI) * rr, z]);
        b.shade({ glow: up(y0, 3, 1.8, 0.8) }, () => {
          blk(b, P.wall, -1.1, 1.1, y0, y1 + 0.1, rin - 0.4, zf, '');
          if (b.lod) { front(b, M.niche, -w, w, 34.9, 37.5, zf + 0.06); return; }
          b.shade({ ao: 0.5 }, () => { front(b, M.niche, -w, w, 34.9, sp, zf + 0.03); b.poly(M.niche, arc(w, zf + 0.03)); });
          for (const sx of [-1, 1]) blk(b, P.trim, sx * 0.78 - 0.12, sx * 0.78 + 0.12, 34.9, sp, zf, zf + 0.2, '');
          blk(b, P.trim, -1.0, 1.0, 34.65, 34.9, zf, zf + 0.22);
          b.tube(P.trim, arc(0.78, zf + 0.1), 0.11, { radial: 4, caps: false });
        });
        for (const sx of [-1, 1]) for (const d of b.lod ? [0.205] : [0.165, 0.245])
          b.at(0, 0, 0, sx * d, () => drumColumn(b, y0, y1 - y0, rout - 0.35, b.lod ? 0.45 : 0.3));
      });
    }
    // Drum entablature, balustrade and attic.
    b.shade({ glow: 1.35 }, () => {
      if (b.lod === 2) L([[8.5, y1], [9.2, y1], [9.2, 41], [8.8, 41], [8.8, 42.1], [7.2, 42.1], [7.2, 45]]);
      else {
        L([[rin, y1], [8.9, y1], [8.95, 40.2], [9.3, 40.6], [9.3, 40.95], [8.8, 41.0], [8.8, 42.1], [8.4, 42.1], [8.4, 41.2], [7.2, 41.2]]);
        b.lathe(P.wall, [[7.2, 41.2], [7.2, 44.7]], 0, 0, 0, seg);
        const n = 16;
        for (let i = 0; i < n; i++) b.at(0, 0, 0, (i / n) * Math.PI * 2, () => {
          xpanel(b, 0, 41.25, 1.7, 0.6, 8.8);
          b.shade({ glow: 1.0 }, () => pane(b, M.glass, -0.45, 0.45, 42.4, 43.9, 7.25, 2, 3));
          if (b.lod === 0) {
            blk(b, P.bit, -0.65, 0.65, 42.2, 42.4, 7.1, 7.45); blk(b, P.bit, -0.6, 0.6, 43.9, 44.1, 7.1, 7.4);
            for (const sx of [-0.53, 0.53]) blk(b, P.bit, sx - 0.08, sx + 0.08, 42.4, 43.9, 7.1, 7.38, '');
            b.at(0, 0, 0, Math.PI / n, () => blk(b, P.trim, -0.35, 0.35, 42.0, 44.6, 7.1, 7.45, ''));
          }
        });
      }
      L(b.lod === 2 ? [[7.2, 45], [7.6, 45], [6.9, 46.6]] : [[7.2, 44.5], [7.7, 44.8], [7.7, 45.1], [7.25, 45.15], [7.25, 45.7], [7.05, 45.8], [7.05, 46.4], [7.0, 46.7]]);
    });
    if (b.lod < 2) b.lathe(band, [[7.1, 45.85], [7.1, 46.15]], 0, 0, 0, seg);
    // Ribbed copper dome.
    const prof = Array.from({ length: b.pick(13, 7, 5) }, (_, i): Vec2 => {
      const t = i / (b.pick(13, 7, 5) - 1), ang = t * 1.3, r = 6.9 * Math.pow(Math.cos(ang), 0.82);
      return [Math.max(1.95, r - 0.05), 46.7 + 7.7 * Math.sin(ang) / Math.sin(1.3)];
    });
    const whole: Vec2[] = [[7.0, 46.5], ...prof];
    b.shade({ glow: up(46.7, 6, 1.6, 1.0) }, () => {
      b.lathe(M.copper, whole, 0, 0, 0, seg);
      if (b.lod < 2) for (let i = 0; i < 16; i++) for (const d of b.lod ? [0] : [-0.06, 0.06]) {
        const ang = ((i + 0.5) / 16) * Math.PI * 2 + d;
        b.tube(M.copperRib, prof.map(([r, y]): Vec3 => [Math.cos(ang) * (r + 0.04), y + 0.02, Math.sin(ang) * (r + 0.04)]), b.lod ? 0.12 : 0.09, { radial: 3, caps: false });
      }
      L([[1.95, 54.3], [2.25, 55.0], [2.25, 55.2], [1.3, 55.3], [1.25, 56.8]]);
      if (b.lod === 0) { b.lathe(M.dark, [[2.05, 56.0], [2.05, 56.08]], 0, 0, 0, 24); for (let i = 0; i < 20; i++) { const t = (i / 20) * 6.283; b.strut(M.dark, [Math.cos(t) * 2.05, 55.2, Math.sin(t) * 2.05], [Math.cos(t) * 2.05, 56.05, Math.sin(t) * 2.05], 0.03, 3); } }
      // Lantern.
      if (b.lod === 2) b.cylinder(P.trim, 0, 56.8, 0, 1.15, 2.4, 4, { top: false, flat: true });
      else {
        b.shade({ ao: 0.5, glow: 0.5 }, () => b.cylinder(P.wall, 0, 56.8, 0, 0.55, 2, 8, { top: false }));
        b.lathe(P.trim, [[0.9, 56.8], [0, 56.8]], 0, 0, 0, 8);
        for (let i = 0; i < 4; i++) b.at(0, 56.8, 0, (i / 4) * Math.PI * 2 + Math.PI / 4, () => blk(b, P.trim, -0.3, 0.3, 0, 2.4, 0.5, 1.3, 'k'));
        b.cylinder(P.trim, 0, 58.7, 0, 1.3, 0.7, 8, { rTop: 1.35, bottom: true });
      }
      b.lathe(M.copper, [[1.3, 59.4], [1.15, 60.1], [0.7, 60.6], [0.62, 61.1], [0.25, 61.5], [0, 61.6]], 0, 0, 0, b.pick(12, 8, 6));
    });
    b.cylinder(M.dark, 0, 61.4, 0, b.lod ? 0.14 : 0.09, 1.5, 4, { rTop: 0.03, top: false });
  });
}

export function court(b: G) {
  usePal(PAL_SC);
  const P = pal();
  b.at(SC.x, 0, FRONT, 0, () => { wingFront(b, -1); wingFront(b, 1); });
  wingSides(b);
  portico(b);
  const ring = R(SC_L, SC_R, SC.back, FRONT);
  b.shade({ glow: 1.3 }, () => {
    entablature(b, ring, SC.colTop, SC.cornice, 1.3, { blocks: 0.85, base: P.soffit });
    if (b.lod === 0) for (const e of ringEdges(ring)) if (e.n[1] > -0.5) b.at(e.mid[0], 0, e.mid[1], e.rotY, () => b.shade({ glow: 0.5 }, () => horiz(b, M.coveCool, -e.len / 2, e.len / 2, 0.18, 0.3, SC.colTop + 1.75, false)));
  });
  const e = SC.cornice;
  for (const [a, c] of [[SC_L - 1.3, SC.x - 6], [SC.x + 6, SC_R + 1.3]]) hip(b, M.roof, a, c, SC.back - 1.3, FRONT + 1.3, e, SC.ridge - e, 10.5);
  hip(b, M.roof, SC.x - 14, SC.x + 14, SC.back - 1.3, FRONT + 1.3, e - 0.02, SC.ridge - e - 1.2, 8);
  detail(1);
  dome(b);
  detail(2);
  ranges(b);
  usePal(PAL_SC);
}
