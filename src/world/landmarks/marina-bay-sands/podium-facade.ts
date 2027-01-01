// The Bayfront Avenue frontage: a deep white frame over recessed, glazed and furnished bays.
import type { MeshBuilder, Surface } from '../_kit/kit';
import type { Vec2 } from '../_kit/meta';
import { finWall, lightboxWall } from './podium-artwall';
import { BAYS, bayAt, beamOf, CANOPY_Y, CANOPY_Z, coreRing, FACE, finned, FLOOR, hasRoom, LOW, PLANTER_Y, PLANTER_Z, planterOf, UPPER, type Bay } from './podium-front';
import { bar, bx, cb, DOWN, face, faceUV, neg, patch, UP, up3, wallTo, wx, wy, wz, type P3 } from './podium-geo';
import { frontMats, type FrontMats, type Mats } from './podium-mats';
import type { Hall } from './podium-plan';
import { atrium, deck, groundRoom, upperRooms } from './podium-rooms';

const OUT = 0.8, DOOR = 3.3;

/** Curtain wall grid of modelled mullions and transoms. */
function grid(b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, px: number, py: number, d = 0.18) {
  const n = Math.max(1, Math.round((x1 - x0) / px)), m = Math.max(1, Math.round((y1 - y0) / py));
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; bx(b, s, x - 0.035, y0, z - 0.05, x + 0.035, y1, z + d, 'ktb'); }
  for (let j = 0; j <= m; j++) { const y = y0 + ((y1 - y0) * j) / m; bx(b, s, x0, y - 0.035, z - 0.05, x1, y + 0.035, z + d * 0.7, 'klr'); }
}

/** Hung glazing as built on Bayfront Avenue: horizontal steel T-sections, glass-to-glass vertical joints and thin hanger bars. */
function hung(b: MeshBuilder, F: FrontMats, x0: number, x1: number, y0: number, y1: number, z: number, py: number) {
  const m = Math.max(1, Math.round((y1 - y0) / py));
  for (let j = 0; j <= m; j++) {
    const y = y0 + ((y1 - y0) * j) / m;
    bx(b, F.tee, x0, y - 0.07, z - 0.02, x1, y + 0.07, z + 0.04, 'klr');
    bx(b, F.tee, x0, y - 0.02, z + 0.04, x1, y + 0.02, z + 0.32, 'klr');
  }
  const n = Math.max(1, Math.round((x1 - x0) / 4.5));
  for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; bx(b, F.mullionDark, x - 0.018, y0, z + 0.24, x + 0.018, y1, z + 0.28, 'ktb'); }
}

/** Opaque glazing with its UVs fitted to one room. */
function pane(b: MeshBuilder, s: Surface, q: Bay, y0: number, y1: number, z: number, levels: number, gain = 1) {
  const w = s.cell[0], st = s.spec.params![0];
  b.shade({ glow: gain, phase: Math.floor(q.r * 50 + q.i) / 10 }, () =>
    b.quad(s, [q.x0, y0, z], [q.x1, y0, z], [q.x1, y1, z], [q.x0, y1, z], [0.001, 0.001, w - 0.001, st * levels - 0.001]));
}

/** Pair or bank of glazed doors in the plane z. */
function doors(b: MeshBuilder, F: FrontMats, s: Surface, x0: number, x1: number, z: number, top: number) {
  const n = Math.max(2, Math.round((x1 - x0) / 1.2)), w = (x1 - x0) / n, y1 = FLOOR + DOOR - 0.36;
  wz(b, F.glass, x0, x1, FLOOR, top, z);
  for (let i = 0; i <= n; i++) { const x = x0 + i * w; bx(b, s, x - 0.035, FLOOR, z - 0.04, x + 0.035, y1, z + 0.06, 'ktb'); }
  bx(b, s, x0, y1, z - 0.06, x1, y1 + 0.22, z + 0.1, 'klr');
  bx(b, s, x0, FLOOR, z - 0.04, x1, FLOOR + 0.18, z + 0.06, 'klrb');
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + (i % 2 ? 0.15 : 0.85)) * w;
    cb(b, F.brass, x, FLOOR + 0.8, z + 0.1, 0.04, 1.1, 0.05, 'k');
  }
  if (top > y1 + 0.8) for (let i = 0; i <= n; i += 2) { const x = x0 + i * w; bx(b, s, x - 0.04, y1, z, x + 0.04, top, z + 0.08, 'ktb'); }
}

function entrance(b: MeshBuilder, F: FrontMats, q: Bay) {
  const { x0, x1, z, ex, ew, ed } = q, a = ex - ew, c = ex + ew, zb = z - ed;
  const big = q.ground === 'lobby', portal = q.upper === 'portal';
  const trim = q.ground === 'dining' || q.ground === 'lounge' || q.ground === 'boutique' ? F.mullionDark : F.mullion;
  const jamb = q.upper === 'corner' ? F.pale : big ? F.stone : q.ground === 'foyer' ? F.panel : q.ground === 'boutique' ? (q.r < 0.5 ? F.granite : F.stone) : q.ground === 'dining' ? F.wood : F.darkPanel;
  const head = portal ? 4.4 : big ? 4.3 : 4.5;
  if (q.hall === 1 && big) {
    // The casino's main entrance: a dark, deep recess filling most of the bay.
    for (const [l, r] of [[x0, a], [c, x1]]) wz(b, F.darkPanel, l, r, FLOOR, LOW, z);
    wz(b, F.darkPanel, a, c, 4.4, LOW, z);
    wx(b, F.darkPanel, zb, z, FLOOR, 4.4, a); wx(b, F.darkPanel, zb, z, FLOOR, 4.4, c, -1);
    wy(b, F.canopy, a, c, zb, z, 4.4, -1);
    b.quad(F.floor, [a, FLOOR + 0.02, z], [c, FLOOR + 0.02, z], [c, FLOOR + 0.02, zb], [a, FLOOR + 0.02, zb], [a, ed, c, 0]);
    doors(b, F, F.mullionDark, a, c, zb, 4.4);
    return;
  }
  if (q.ground === 'foyer') {
    // Full-height clear glazing on a low sill, so the ground floor reads as open from the road.
    wz(b, F.glass, x0, a, FLOOR + 0.08, LOW, z); wz(b, F.glass, c, x1, FLOOR + 0.08, LOW, z);
    for (const [l, r] of [[x0, a], [c, x1]]) {
      bx(b, F.mullionDark, l, FLOOR, z - 0.05, r, FLOOR + 0.08, z + 0.06, 'kblr');
      bx(b, F.tee, l, 3.36, z, r, 3.44, z + 0.16, 'klr');
    }
    for (const [x, s] of [[a, 1], [c, -1]]) wx(b, F.glass, zb, z, FLOOR, 3.4, x, s);
    wy(b, F.canopy, a, c, zb, z, 3.4, -1);
    wz(b, F.glass, a, c, 3.4, LOW, z);
    bx(b, F.tee, a, 3.34, z - 0.05, c, 3.48, z + 0.16, 'k');
    b.quad(F.floor, [a, FLOOR + 0.02, z], [c, FLOOR + 0.02, z], [c, FLOOR + 0.02, zb], [a, FLOOR + 0.02, zb], [a, ed, c, 0]);
    doors(b, F, trim, a, c, zb, 3.4);
    return;
  }
  // shop windows either side
  for (const [l, r] of [[x0, a], [c, x1]]) {
    wz(b, F.glass, l, r, FLOOR + 0.3, head, z);
    bx(b, F.granite, l, FLOOR, z - 0.1, r, FLOOR + 0.3, z + 0.12, 'kb');
    grid(b, trim, l, r, FLOOR + 0.3, head, z, 2.2, 9, 0.14);
    if (!big) bx(b, trim, l, 3.3, z, r, 3.38, z + 0.1, 'klr');
  }
  // fascia carrying the sign
  bx(b, jamb, x0, head, z - 0.15, x1, portal ? head + 1.0 : LOW, z + 0.25, 'klr');
  // recess
  const t = 0.3;
  for (const [x, s] of [[a, -1], [c, 1]]) {
    const o = x + s * t;
    bx(b, jamb, Math.min(x, o), FLOOR, zb, Math.max(x, o), head, z + 0.25, 'tb');
  }
  wy(b, big ? F.slats : F.canopy, a, c, zb, z, head, -1);
  b.quad(F.floor, [a, FLOOR + 0.02, z], [c, FLOOR + 0.02, z], [c, FLOOR + 0.02, zb], [a, FLOOR + 0.02, zb], [a, ed, c, 0]);
  wy(b, F.void, ex - ew * 0.6, ex + ew * 0.6, zb + 0.2, zb + Math.min(1.6, ed - 0.2), FLOOR + 0.03);
  doors(b, F, trim, a, c, zb, head);
  if (big) for (const x of [a + 0.01, c - 0.01]) {
    const s = x < ex ? 1 : -1;
    b.shade({ glow: 0.5 }, () => wx(b, F.glowSoft, zb + 0.5, z - 0.5, 1.2, 3.4, x + s * 0.01, s));
  }
  if (portal) {
    // entrance canopy projecting from the atrium
    const y = head + 1.0;
    bx(b, F.frame, a - 0.8, y - 0.1, z, c + 0.8, y + 0.5, -1.5, 'kb');
    wy(b, F.slats, a - 0.8, c + 0.8, z, -1.5, y - 0.1, -1);
    for (const x of [a - 0.4, c + 0.4]) b.strut(F.strut, [x, y + 0.5, -2], [x, y + 5, z], 0.07, 5);
    for (let x = a - 0.5; x <= c + 0.6; x += (2 * ew + 1) / 5) b.cylinder(F.mullion, x, FLOOR, -0.6, 0.1, 0.9, 8);
  }
}

function louvres(b: MeshBuilder, F: FrontMats, q: Bay) {
  const { x0, x1, z } = q, hasDoor = q.i % 2 === 0, door = hasDoor ? x1 - 3.2 : x1 + 0.4;
  wz(b, F.void, x0, x1, FLOOR, LOW, z - 0.4);
  for (let y = FLOOR + 0.6; y < LOW - 0.5; y += 0.28) {
    face(b, F.louvre, [x0 + 0.4, y, z], [door - 0.4, y, z], [door - 0.4, y + 0.22, z - 0.3], [x0 + 0.4, y + 0.22, z - 0.3], [0, 1, 1]);
    wz(b, F.louvre, x0 + 0.4, door - 0.4, y - 0.04, y + 0.02, z);
  }
  bx(b, F.concrete, x0, FLOOR, z - 0.4, x1, FLOOR + 0.5, z + 0.1, 'kb');
  bx(b, F.panel, x0, LOW - 0.5, z - 0.4, x1, LOW, z + 0.1, 'kt');
  for (let x = x0; x <= door - 0.3; x += (door - 0.4 - x0) / 3) bx(b, F.panel, x, FLOOR, z - 0.4, x + 0.4, LOW - 0.5, z + 0.1, 'ktb');
  if (!hasDoor) return;
  // service door
  wz(b, F.concrete, door, x1, FLOOR, LOW, z - 0.3);
  bx(b, F.mullionDark, door + 0.6, FLOOR, z - 0.3, x1 - 0.6, 2.9, z - 0.24, 'kb');
  bx(b, F.mullion, (door + x1) / 2 - 0.02, FLOOR, z - 0.24, (door + x1) / 2 + 0.02, 2.9, z - 0.2, 'ktb');
  cb(b, F.glowSoft, (door + x1) / 2, 3.2, z - 0.2, 0.6, 0.1, 0.15, 'k');
}

function upper(b: MeshBuilder, F: FrontMats, M: Mats, q: Bay, top: number) {
  const { x0, x1, z } = q, y0 = UPPER, h = top - y0, near = b.near;
  switch (q.upper) {
    case 'portal': {
      if (!near) { pane(b, F.paneFar, q, FLOOR, top, z, 3, 1.3); return; }
      atrium(b, F, q, top);
      wz(b, F.glassUp, x0, x1, 5.4, top, z);
      hung(b, F, x0, x1, 5.4, top, z, 1.5);
      return;
    }
    case 'corner': {
      // pale, finely panelled box
      if (!near) { pane(b, F.paneExpo, q, y0, top, z, 2); return; }
      upperRooms(b, F, q, y0, top, 2);
      wz(b, F.glassExpo, x0, x1, y0, top, z);
      grid(b, F.mullionPale, x0, x1, y0, top, z, 1.2, h / 8, 0.12);
      for (let k = 0; k <= 8; k += 2) { const y = y0 + (h * k) / 8; bx(b, F.pale, x0, Math.max(y0, y - 0.35), z, x1, Math.min(top, y + 0.35), z + 0.16, 'klr'); }
      return;
    }
    case 'grid': {
      if (!near) { pane(b, F.paneFar, q, y0, top, z, 2); return; }
      upperRooms(b, F, q, y0, top, 2);
      wz(b, F.glassFront, x0, x1, y0, top, z);
      hung(b, F, x0, x1, y0, top, z, h / 8);
      const m = y0 + h / 2;
      bx(b, F.spandrel, x0, m - 0.4, z, x1, m + 0.1, z + 0.06, 'klr');
      bx(b, F.spandrel, x0, top - 0.5, z, x1, top, z + 0.06, 'klrt');
      return;
    }
    case 'bands': {
      // Two bands of glazing between pale cladding.
      wz(b, F.pale, x0, x1, y0, top, z);
      for (const [lo, hi] of [[y0 + h * 0.16, y0 + h * 0.46], [y0 + h * 0.62, y0 + h * 0.92]]) {
        pane(b, near ? F.pane : F.paneFar, q, lo, hi, z + 0.03, 1, 0.8);
        if (near) hung(b, F, x0, x1, lo, hi, z + 0.03, 1.2);
      }
      return;
    }
    case 'fins': case 'link': finWall(b, F, q, top); return;
    case 'board': {
      wz(b, F.darkPanel, x0, x1, y0, top, z);
      const n = 2, w = (x1 - x0 - 1.2) / n;
      for (let i = 0; i < n; i++) {
        const a = x0 + 0.6 + i * w + 0.15, c = a + w - 0.3, lo = y0 + 1.6, hi = top - 1.0;
        bx(b, F.mullionDark, a - 0.12, lo - 0.12, z, c + 0.12, hi + 0.12, z + 0.4, 'k');
        b.shade({ phase: q.i * 2 + i }, () => b.quad(M.board, [a, lo, z + 0.42], [c, lo, z + 0.42], [c, hi, z + 0.42], [a, hi, z + 0.42], [0, 0, 1, 1]));
      }
      return;
    }
    case 'clad': {
      wz(b, F.panel, x0, x1, y0, top, z);
      // recessed slot windows
      for (const [f0, f1, y] of q.r < 0.5 ? [[0.1, 0.7, 2.5], [0.35, 0.9, 6.5]] : [[0.2, 0.85, 4.2]]) {
        const a = x0 + (x1 - x0) * f0, c = x0 + (x1 - x0) * f1, lo = y0 + y, hi = lo + 2.2;
        b.shade({ phase: q.i / 7 }, () => b.quad(F.lowFar, [a, lo, z + 0.03], [c, lo, z + 0.03], [c, hi, z + 0.03], [a, hi, z + 0.03], [0, 0.5, 12, 3]));
        bx(b, F.reveal, a - 0.3, hi, z, c + 0.3, hi + 0.3, z + 0.6, 'k');
        bx(b, F.reveal, a - 0.3, lo - 0.3, z, c + 0.3, lo, z + 0.6, 'k');
        for (const x of [a - 0.3, c]) bx(b, F.reveal, x, lo, z, x + 0.3, hi, z + 0.6, 'ktb');
        if (near) grid(b, F.mullionDark, a, c, lo, hi, z + 0.03, 1.6, 9, 0.1);
      }
      return;
    }
    case 'solid': wz(b, F.pale, x0, x1, y0, top, z); return;
    case 'decks': return;
  }
}

function decks(b: MeshBuilder, F: FrontMats, q: Bay, top: number, prev: boolean, next: boolean) {
  const n = 5, h = (top - FLOOR) / n, x0 = prev ? -0.3 : q.x0, x1 = next ? q.w + 0.3 : q.x1;
  if (!b.near) pane(b, F.deckFar, q, FLOOR, top, q.z - 2, 5);
  for (let k = 0; k < n; k++) {
    const y = FLOOR + k * h;
    if (b.near) deck(b, F, q, y, h - 0.3, k, x0, x1);
    bx(b, F.deckEdge, x0, k ? y - 0.3 : FLOOR, q.z - 0.3, x1, y + 0.85, q.z + 0.1, 'lr' + (k ? '' : 'b'));
    if (b.near) bx(b, F.mullion, x0, y + 1.1, q.z - 0.1, x1, y + 1.16, q.z - 0.04, 'lr');
  }
  if (b.near) {
    if (!prev) wx(b, F.concrete, q.back, q.z, FLOOR, top, x0);
    if (!next) wx(b, F.concrete, q.back, q.z, FLOOR, top, x1, -1);
  }
  cb(b, F.concrete, q.w / 2, FLOOR, q.z - 0.5, 0.7, top - FLOOR, 0.7, 'ktb');
}

/** Suspended canopy and the paired stays that hang it from the piers. */
function canopy(b: MeshBuilder, F: FrontMats, q: Bay) {
  const y = CANOPY_Y, zc = CANOPY_Z;
  bx(b, F.strut, 0, y, zc - 0.3, q.w, y + 0.35, zc, 'lr');
  // solid inner canopy with an open louvred edge
  const zm = b.near ? zc - 2.6 : zc - 0.3;
  wy(b, F.canopy, 0, q.w, q.z, zm, y + 0.05, -1);
  wy(b, F.strut, 0, q.w, q.z, zm, y + 0.3);
  if (b.near) {
    wz(b, F.strut, 0, q.w, y + 0.05, y + 0.3, zm);
    for (let z = zm + 0.25; z < zc - 0.4; z += 0.45) bx(b, F.strut, 0, y + 0.12, z, q.w, y + 0.24, z + 0.2, 'lr');
  }
  const r = b.pick(0.09, 0.16), seg = b.pick(6, 3);
  for (const [x, s] of [[0.5, 1], [q.w - 0.5, -1]]) {
    const top: P3 = [x, 11.5, -0.9];
    b.strut(F.strut, top, [x + s * 4.6, y + 0.3, zc - 0.15], r, seg);
    if (b.near) {
      b.strut(F.strut, top, [x + s * 2.2, y + 0.3, zc - 0.15], r, seg);
      b.strut(F.strut, top, [x + s * 3.2, y + 0.3, zc - 3.5], r * 0.8, seg);
    }
  }
  if (b.near) for (let x = 1.5; x < q.w; x += 3) bx(b, F.strut, x - 0.06, y - 0.12, q.z, x + 0.06, y + 0.05, zc - 0.3, 'kft');
}

function pier(b: MeshBuilder, F: FrontMats, top: number, x: number) {
  const w = 0.65, c = 0.08, z0 = -1.5, z1 = 0.3;
  if (b.near) {
    b.extrude(F.frame, [[x - w + c, z0], [x + w - c, z0], [x + w, z0 + c], [x + w, z1 - c], [x + w - c, z1], [x - w + c, z1], [x - w, z1 - c], [x - w, z0 + c]], -1, top + 0.1, { top: false, smooth: 0 });
    bx(b, F.granite, x - w - 0.1, 0, z0 - 0.1, x + w + 0.1, 0.9, z1 + 0.1, 'b');
    cb(b, F.glowSoft, x, 0.9, z1 + 0.05, 0.7, 0.04, 0.08);
  } else bx(b, F.frame, x - w, -1, z0, x + w, top + 0.1, z1, 'tb');
  // cross beam under the overhang
  bx(b, F.reveal, x - 0.55, top - 1.3, FACE - 3, x + 0.55, top, z0, 'kt');
}

/** Solid infill between two neighbouring bays. */
function joint(b: MeshBuilder, F: FrontMats, p: Bay, q: Bay, top: number) {
  if (p.upper === 'decks' && q.upper === 'decks') return;
  const zf = Math.max(p.z, q.z) + (p.upper === 'portal' || q.upper === 'portal' ? 1.5 : 0.35);
  if (p.upper === 'corner' && q.upper === 'corner') return corner(b, F, p, q, top);
  const A = bayAt(p, p.x1, zf), B = bayAt(q, q.x0, zf), C = bayAt(q, q.x0 - 0.1, q.back - 0.3), D = bayAt(p, p.x1 + 0.1, p.back - 0.3);
  const mid: Vec2 = [(A[0] + B[0] + C[0] + D[0]) / 4, (A[1] + B[1] + C[1] + D[1]) / 4];
  const ring = [A, B, C, D];
  const deep = Math.min(p.z, q.z) - 0.6;
  const A2 = bayAt(p, p.x1 + 0.1, deep), B2 = bayAt(q, q.x0 - 0.1, deep);
  const side = (u: Vec2, v: Vec2, s: Surface, y0 = -1, y1 = top) => wallTo(b, s, u, v, y0, y1, [(u[0] + v[0]) / 2 - mid[0], 0, (u[1] + v[1]) / 2 - mid[1]]);
  // The Artwall runs unbroken across the joints between its bays.
  const run = p.ground === 'lightbox' && q.ground === 'lightbox';
  if (run && finned(p) && finned(q)) return;
  if (run) {
    const A3 = bayAt(p, p.x1, p.z), B3 = bayAt(q, q.x0, q.z);
    side(A3, B3, p.upper === 'solid' ? F.pale : F.reveal, LOW);
  } else { side(A, B, F.reveal); side(B, B2, F.reveal); side(A2, A, F.reveal); }
  side(B2, C, F.void); side(D, A2, F.void);
}

/** Glazed box wrapping the expo corner inside the open frame. */
function corner(b: MeshBuilder, F: FrontMats, p: Bay, q: Bay, top: number) {
  const z = p.z, A = bayAt(p, p.x1, z), B = bayAt(q, q.x0, z);
  // intersection of the two glazing lines
  const det = p.u[0] * q.u[1] - p.u[1] * q.u[0], s = ((B[0] - A[0]) * q.u[1] - (B[1] - A[1]) * q.u[0]) / det;
  const K: Vec2 = [A[0] + p.u[0] * s, A[1] + p.u[1] * s];
  for (const [u, v, n] of [[A, K, p.n], [K, B, q.n]] as [Vec2, Vec2, Vec2][]) {
    const f: P3 = [n[0], 0, n[1]], L = Math.hypot(v[0] - u[0], v[1] - u[1]);
    faceUV(b, F.paneExpo, [up3(u, UPPER), up3(v, UPPER), up3(v, top), up3(u, top)], [[0, 0], [12, 0], [12, 11.19], [0, 11.19]], f);
    faceUV(b, F.lowFar, [up3(u, FLOOR), up3(v, FLOOR), up3(v, LOW), up3(u, LOW)], [[0, 0], [12, 0], [12, 4.99], [0, 4.99]], f);
    const o = (w: Vec2, k: number): Vec2 => [w[0] + n[0] * k, w[1] + n[1] * k];
    const hh = top - UPPER;
    for (const [y0, y1] of [[LOW - 0.9, UPPER + 0.35], ...[1, 2, 3].map((k) => [UPPER + (hh * k) / 4 - 0.35, UPPER + (hh * k) / 4 + 0.35]), [top - 0.35, top]])
      b.extrude(F.pale, [u, v, o(v, 0.16), o(u, 0.16)], y0, y1, { bottom: true, smooth: 0 });
    if (b.near) for (let t = 0; t <= L; t += L / Math.max(1, Math.round(L / 1.2))) {
      const w = o([u[0] + ((v[0] - u[0]) * t) / L, u[1] + ((v[1] - u[1]) * t) / L], 0.06);
      b.block(F.mullionPale, w[0], FLOOR, w[1], 0.08, top - FLOOR, 0.08, { top: false });
    }
  }
}

/** Close the ends of a run between the frame and the hall core. */
function endWall(b: MeshBuilder, F: FrontMats, q: Bay, core: Vec2, end: boolean, top: number) {
  const x = end ? q.x1 : q.x0, e = end ? q.w : 0;
  const xi = x + (end ? 0.1 : -0.1), A = bayAt(q, x, q.z + 0.35), B = bayAt(q, e, q.z + 1.5), D = bayAt(q, xi, q.back - 0.3);
  const ring = [A, B, core, D];
  const mid = ring.reduce((m, p) => [m[0] + p[0] / 4, m[1] + p[1] / 4], [0, 0]);
  ring.forEach((u, i) => {
    const v = ring[(i + 1) % 4];
    wallTo(b, F.reveal, u, v, -1, top, [(u[0] + v[0]) / 2 - mid[0], 0, (u[1] + v[1]) / 2 - mid[1]]);
  });
}

/** Small fittings along the walkway, with more on higher tiers. */
function fixtures(b: MeshBuilder, F: FrontMats, q: Bay, top: number) {
  if (!b.near || q.upper === 'corner') return;
  const x = q.i === 0 ? 2.2 : 1.5;
  if (q.i % 3 === 1) {
    // litter bin beside the pier
    b.cylinder(F.mullion, x, FLOOR, -1.0, 0.28, 0.95, 12);
    b.cylinder(F.mullionDark, x, FLOOR + 0.7, -1.0, 0.29, 0.12, 12, { top: false });
  }
  if (q.i % 4 === 2) {
    // downpipe and a security camera on the pier
    b.cylinder(F.mullionDark, x - 0.7, FLOOR, -1.3, 0.07, top - FLOOR, 6, { top: false });
    cb(b, F.strut, x - 0.7, 4.2, 0.2, 0.14, 0.14, 0.35, '');
  }
  if (q.i % 5 === 3 && q.upper !== 'decks') {
    // freestanding notice board
    cb(b, F.darkPanel, q.w - 2.2, FLOOR, -2.2, 0.9, 1.8, 0.12, 'b');
    b.shade({ glow: 0.3 }, () => wz(b, F.glowSoft, q.w - 2.55, q.w - 1.85, FLOOR + 0.7, FLOOR + 1.65, -2.13));
  }
  b.detail('high', (d) => {
    // coping on the head beam, pier collars and a drainage channel
    bx(d, F.mullion, 0, top - 0.12, OUT - 0.1, q.w, top + 0.05, OUT + 0.1, 'klr');
    const px = q.i === 0 ? 0.7 : 0;
    bx(d, F.mullion, px - 0.68, 3.0, -1.53, px + 0.68, 3.06, 0.33, 't');
    wy(d, F.void, 0.8, q.w - 0.8, 1.2, 1.4, FLOOR + 0.01);
    // hanger cleats along each transom
    if (q.upper === 'grid') for (let j = 1; j < 8; j++) for (let k = q.x0 + 1.5; k < q.x1 - 0.5; k += 3) {
      const y = UPPER + ((top - UPPER) * j) / 8;
      bx(d, F.mullionDark, k - 0.05, y - 0.1, q.z + 0.04, k + 0.05, y + 0.1, q.z + 0.12, 'k');
    }
    if (q.upper !== 'portal' && q.upper !== 'decks') for (let k = 3; k < q.w; k += 3) {
      bx(d, F.strut, k - 0.15, CANOPY_Y - 0.05, CANOPY_Z - 0.3, k + 0.15, CANOPY_Y + 0.45, CANOPY_Z + 0.05, '');
    }
  });
  b.detail('ultra', (d) => {
    if (q.upper === 'decks' || q.upper === 'portal') return;
    for (let k = 0.75; k < q.w; k += 1.5) bx(d, F.strut, k - 0.03, CANOPY_Y - 0.04, q.z, k + 0.03, CANOPY_Y + 0.05, CANOPY_Z - 2.6, 'kft');
    for (const s of [0.5, q.w - 0.5]) cb(d, F.mullionDark, s, 11.2, -0.2, 0.4, 0.6, 1.4, '');
    if (hasRoom(q)) bx(d, F.mullion, q.x0, FLOOR + 0.3, q.z + 0.1, q.x1, FLOOR + 0.34, q.z + 0.2, 'klr');
  });
}

export function frontage(b: MeshBuilder, M: Mats, H: Hall, idx: number) {
  const P = H.front, top = H.top, by = beamOf(H), list = BAYS[idx];
  if (b.lod === 2) {
    for (const q of list) {
      const ss = [q.t0, q.t1], out = P.n((q.t0 + q.t1) / 2);
      bar(b, M.beam, P, ss, -9, OUT, by, top, { bottom: M.soffitDim, top: M.beam, back: true, caps: false });
      const lo = q.ground === 'lightbox' ? LOW : -1;
      if (lo > 0) patch(b, M.artFar, ss, [-1, lo], (t, y) => P.p(t, -5, y), (t, y) => [t, y], out);
      patch(b, idx === 0 ? M.clad : M.foyer, ss, [lo, by], (t, y) => P.p(t, -5, y), (t, y) => [t, y], out);
      if (q.i % 2 === 0) { const p = P.at(q.t0 + 0.8, -0.5); b.block(M.pier, p[0], -1, p[1], 1.2, by + 1.1, 1.8, { rotY: P.rot(q.t0), top: false }); }
    }
    return;
  }
  const F = frontMats(), core = coreRing(H, idx);
  const all = P.samples();
  // head beam, deep soffit and the roof deck over the rooms; split per segment to pack the lightmap
  for (let i = 0; i + 1 < all.length; i++) {
    const ss = [all[i], all[i + 1]], sh = (i % 2) * 0.05;
    bar(b, F.head, P, ss, -1.6, OUT, by, top, { bottom: F.soffit, top: M.beam, caps: false });
    patch(b, F.soffit, ss, [-11.5, -1.6], (t, o) => P.p(t, o, by), (t, o) => [t + sh, o], DOWN);
    patch(b, F.floor, ss, [-11, 1.65], (t, o) => P.p(t, o, FLOOR), (t, o) => [t + sh, o + 8], UP);
  }
  patch(b, M.soffitDim, all, [-20, -11.5], (t, o) => P.p(t, o, by + 0.02), (t, o) => [t, o], DOWN);
  patch(b, F.lawn, all, [-20, -1.6], (t, o) => P.p(t, o, top - 0.4), (t, o) => [t, o], UP);
  patch(b, M.beam, all, [17, top - 0.4], (t, y) => P.p(t, -20, y), (t, y) => [t, y], neg(P.n(P.len * 0.7)));
  patch(b, F.head, all, [top - 0.4, top], (t, y) => P.p(t, -1.6, y), (t, y) => [t, y], neg(P.n(P.len * 0.7)));
  for (const [t, s] of [[0, -1], [P.len, 1]]) {
    const n = P.n(t);
    face(b, F.head, P.p(t, -20, 17), P.p(t, -1.6, 17), P.p(t, -1.6, top - 0.4), P.p(t, -20, top - 0.4), [n[2] * s, 0, -n[0] * s]);
    face(b, F.head, P.p(t, -1.6, by), P.p(t, OUT, by), P.p(t, OUT, top), P.p(t, -1.6, top), [n[2] * s, 0, -n[0] * s]);
  }
  // forecourt
  patch(b, M.concrete, all, [-1, FLOOR], (t, y) => P.p(t, 1.65, y), (t, y) => [t, y], P.n(P.len * 0.7));

  endWall(b, F, list[0], core.ring[0], false, by);
  endWall(b, F, list[list.length - 1], core.ring[core.last], true, by);

  list.forEach((q, i) => {
    const prev = list[i - 1], next = list[i + 1];
    if (next) joint(b, F, q, next, by);
    b.at(q.o[0], 0, q.o[1], q.rot, () => {
      pier(b, F, by, i === 0 ? 0.7 : 0);
      if (!next) pier(b, F, by, q.w - 0.7);
      const pl = planterOf(q);
      if (pl && b.near) {
        bx(b, F.concrete, pl[0], FLOOR, PLANTER_Z - 0.7, pl[1], PLANTER_Y, PLANTER_Z + 0.7, 'tb');
        wy(b, F.lawn, pl[0], pl[1], PLANTER_Z - 0.7, PLANTER_Z + 0.7, PLANTER_Y - 0.05);
      }
      fixtures(b, F, q, by);
      if (q.upper === 'decks') { decks(b, F, q, by, prev?.upper === 'decks', next?.upper === 'decks'); return; }
      upper(b, F, M, q, by);
      if (q.upper !== 'portal') {
        if (!finned(q)) bx(b, q.upper === 'corner' ? F.pale : F.reveal, q.x0, LOW, q.z - 0.2, q.x1, UPPER, q.z + 0.35, 'klr');
        if (q.upper !== 'corner') canopy(b, F, q);
      }
      if (hasRoom(q)) {
        if (b.near) { entrance(b, F, q); if (q.upper !== 'portal') groundRoom(b, F, q); }
        else if (q.upper !== 'portal') pane(b, q.ground === 'foyer' || q.hall === 1 ? F.openFar : F.lowFar, q, FLOOR, LOW, q.z, 1);
      } else if (q.ground === 'lightbox') lightboxWall(b, F, q);
      else if (b.near) louvres(b, F, q);
      else wz(b, F.louvre, q.x0, q.x1, FLOOR, LOW, q.z);
    });
  });
}
