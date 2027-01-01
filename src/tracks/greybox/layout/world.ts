// Collision world compiled from a GreyboxLayout. Everything the kart can touch derives from the
// same data the visual builder draws.
import {
  headingOf, makeGroundHit,
  type GroundHit, type KartWorld, type Pose, type SurfaceKind, type TrackProbe, type Vec3, type WallHit,
} from '../../../sim/kart/types';
import { makeRailSet } from '../../../sim/kart/moves/traversal/rail-set';
import { locate } from './builder';
import type { GreyboxLayout, RoadRibbon, RoadSample } from './types';

const CELL = 8;
/** Extra metres behind a one-sided wall that still push the kart back out. */
const WALL_BACK = 3;
/** Half thickness given to freestanding walls. */
const WALL_CORE = 0.1;
const WALL_PAD = 4;
const WALL_BELOW = 1.5;
/** Faces under a deck: clearance kept below the deck and how far behind the face they act. */
const CLIFF_CLEAR = 0.5;
const CLIFF_BACK = 1;
/** Overlapping surfaces closer than this are resolved by priority, not height. */
const TIE = 0.25;
const EDGE_EPS = 0.004;
/** Priority marking pad overlays, which drape onto the surface beneath. */
const PAD = 9;
/** Metres of raised collision wall after a jump. */
const CATCH = 50;

interface Grid {
  x0: number; z0: number; nx: number; nz: number;
  start: Int32Array;
  items: Int32Array;
}

function makeGrid(x0: number, z0: number, nx: number, nz: number, boxes: number[]): Grid {
  const cells: number[][] = Array.from({ length: nx * nz }, () => []);
  for (let i = 0; i < boxes.length / 4; i++) {
    const cx0 = Math.max(0, Math.floor((boxes[i * 4] - x0) / CELL)), cz0 = Math.max(0, Math.floor((boxes[i * 4 + 1] - z0) / CELL));
    const cx1 = Math.min(nx - 1, Math.floor((boxes[i * 4 + 2] - x0) / CELL)), cz1 = Math.min(nz - 1, Math.floor((boxes[i * 4 + 3] - z0) / CELL));
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) cells[cz * nx + cx].push(i);
  }
  const start = new Int32Array(nx * nz + 1);
  for (let c = 0; c < cells.length; c++) start[c + 1] = start[c] + cells[c].length;
  const items = new Int32Array(start[cells.length]);
  for (let c = 0; c < cells.length; c++) items.set(cells[c], start[c]);
  return { x0, z0, nx, nz, start, items };
}
function cellOf(g: Grid, x: number, z: number): number {
  const cx = Math.floor((x - g.x0) / CELL), cz = Math.floor((z - g.z0) / CELL);
  return cx >= 0 && cz >= 0 && cx < g.nx && cz < g.nz ? cz * g.nx + cx : -1;
}

/** Height of the kart cylinder used for wall contact. */
const KART_H = 1.2;

export interface WorldOptions {
  killY?: number;
  /** Respawn this many metres behind the last known position. */
  respawnBack?: number;
  /** Extra invisible collision height above non-rideable walls, so charge jumps stay inside. Default 1.5. */
  wallGuard?: number;
}

export type GreyboxWorld = KartWorld & Required<Pick<KartWorld, 'probe' | 'poseAt' | 'coins'>>;

const segCount = (r: RoadRibbon) => (r.closed ? r.samples.length : r.samples.length - 1);
/** A near-vertical face between two cross-sections; not drivable. */
const isFace = (a: RoadSample, b: RoadSample) => Math.hypot(b.pos.x - a.pos.x, b.pos.z - a.pos.z) < 0.5 && Math.abs(b.pos.y - a.pos.y) > 0.3;

/**
 * Quad layout (Q floats):
 * 0..2 origin (start right corner), 3..5 E across, 6..8 F along, 9..11 G twist,
 * 12..14 start normal, 15..17 end normal, 18..19 lateral range at start (right,left), 20..21 at end,
 * 22 halfWidth start, 23 halfWidth end.
 */
const Q = 24;
/** Wall layout: ax, az, dx, dz, len, nx, nz, y0a, y0b, height, mode (0 two-sided, 1 one-sided facing n, 2 cliff face), free ends,
 * taper length below the top of a cliff face. */
const W = 13;

export function buildWorld(layout: GreyboxLayout, opts: WorldOptions = {}): GreyboxWorld {
  const guard = opts.wallGuard ?? 1.5;
  const wallH = (layout.wallHeight ?? 2) + guard;
  const quads: number[] = [];
  const qSurf: SurfaceKind[] = [];
  const qShoulder: SurfaceKind[] = [];
  const qPrio: number[] = [];
  const qLaunch: number[] = [];
  const qHeading: number[] = [];
  const qBoxes: number[] = [];
  const walls: number[] = [];
  const wRide: boolean[] = [];
  const wBoxes: number[] = [];

  // Polygon water, flat.
  const waters = layout.water.map((w) => {
    const xs = w.outline.map((p) => p[0]), zs = w.outline.map((p) => p[1]);
    return { y: w.y, xs: Float64Array.from(xs), zs: Float64Array.from(zs), b: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
  });

  const addQuad = (A: Vec3, B: Vec3, C: Vec3, D: Vec3, n0: Vec3, n1: Vec3, l0: number, r0: number, l1: number, r1: number, h0: number, h1: number, surf: SurfaceKind, sh: SurfaceKind, prio: number, launch: number, heading = NaN) => {
    quads.push(A.x, A.y, A.z, B.x - A.x, B.y - A.y, B.z - A.z, C.x - A.x, C.y - A.y, C.z - A.z, A.x - B.x - C.x + D.x, A.y - B.y - C.y + D.y, A.z - B.z - C.z + D.z,
      n0.x, n0.y, n0.z, n1.x, n1.y, n1.z, r0, l0, r1, l1, h0, h1);
    qSurf.push(surf); qShoulder.push(sh); qPrio.push(prio); qLaunch.push(launch); qHeading.push(heading);
    qBoxes.push(Math.min(A.x, B.x, C.x, D.x) - 0.01, Math.min(A.z, B.z, C.z, D.z) - 0.01, Math.max(A.x, B.x, C.x, D.x) + 0.01, Math.max(A.z, B.z, C.z, D.z) + 0.01);
  };
  /** ends: bit 1 = free start, bit 2 = free end. face: +1/-1 picks the side of (dz, -dx) a one-sided wall faces, 0 two-sided. */
  const addWall = (a: Vec3, b: Vec3, h: number, face: number, ends: number, rideable = false, cliff = -1) => {
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-4) return;
    const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len;
    const sg = face || 1;
    walls.push(a.x, a.z, dx, dz, len, dz * sg, -dx * sg, a.y, b.y, h, cliff >= 0 ? 2 : face ? 1 : 0, ends, Math.max(0, cliff));
    wRide.push(rideable);
    wBoxes.push(Math.min(a.x, b.x) - WALL_PAD, Math.min(a.z, b.z) - WALL_PAD, Math.max(a.x, b.x) + WALL_PAD, Math.max(a.z, b.z) + WALL_PAD);
  };
  /** Face under an overhanging deck. It never reaches the deck above and eases falling karts outward. */
  const addCliff = (a: Vec3, b: Vec3, top: number, face: number, foot = 0.3) => {
    const h = top - Math.min(a.y, b.y);
    if (h > 0.05) addWall(a, b, h, face, 0, false, Math.max(0.01, Math.min(h - foot, 1.2)));
  };
  const edge = (c: RoadSample, d: number): Vec3 => ({ x: c.pos.x + c.left.x * d, y: c.pos.y + c.left.y * d, z: c.pos.z + c.left.z * d });
  const extL = (c: RoadSample) => c.halfWidth + Math.max(0, c.shoulderL);
  const extR = (c: RoadSample) => c.halfWidth + Math.max(0, c.shoulderR);

  layout.ribbons.forEach((r, ri) => {
    const n = segCount(r), S = r.samples;
    const at = (i: number) => S[(i + S.length) % S.length];
    const has = (i: number) => r.closed || (i >= 0 && i < n);
    for (let i = 0; i < n; i++) {
      const a = at(i), b = at(i + 1);
      if (!a.solid) continue;
      if (isFace(a, b)) continue;
      addQuad(edge(a, -extR(a)), edge(a, extL(a)), edge(b, -extR(b)), edge(b, extL(b)), a.normal, b.normal,
        extL(a), -extR(a), extL(b), -extR(b), a.halfWidth, b.halfWidth, a.surface, a.shoulderSurface, ri === 0 ? 2 : 0, a.ramp ? Math.max(0, a.launch ?? 0) : -1);
    }
    // Catchment over jump run-outs: collision walls continue across walled gaps and reach up to the
    // height of the wall at the lip, so an airborne kart is not lost over the side.
    const lift = new Float64Array(S.length);
    const bridged = new Int8Array(S.length);
    for (let i = 0; i < n; i++) {
      const a = at(i);
      const steep = !a.solid || isFace(a, at(i + 1));
      if (!steep || !has(i - 1) || !at(i - 1).solid || !at(i - 1).ramp) continue;
      let j = i;
      while (j < i + n && has(j) && (!at(j).solid || isFace(at(j), at(j + 1)))) j++;
      if (!has(j)) continue;
      const before = at(i - 1), after = at(j);
      // Long gaps are for gliding; leave them open.
      if (Math.hypot(after.pos.x - a.pos.x, after.pos.z - a.pos.z) > 20) continue;
      for (let k = i; k < j; k++) bridged[k % S.length] = (before.wallL && after.wallL ? 1 : 0) | (before.wallR && after.wallR ? 2 : 0);
      for (let k = i; k < i + n && has(k); k++) {
        const run = r.closed ? (((at(k).s - a.s) % r.length) + r.length) % r.length : at(k).s - a.s;
        if (k >= j && run > ((((after.s - a.s) % r.length) + r.length) % r.length) + CATCH) break;
        lift[k % S.length] = Math.max(0, a.pos.y - at(k).pos.y);
      }
    }
    for (const side of [1, -1]) {
      const on = (i: number) => {
        if (!has(i)) return false;
        const c = at(i), br = bridged[(i + S.length) % S.length];
        if (!c.solid || isFace(c, at(i + 1))) return (br & (side > 0 ? 1 : 2)) !== 0;
        return side > 0 ? c.wallL : c.wallR;
      };
      const pt = (c: RoadSample) => edge(c, side > 0 ? extL(c) : -extR(c));
      for (let i = 0; i < n; i++) {
        if (!on(i)) continue;
        const a = at(i), b = at(i + 1);
        const pa = pt(a), pb = pt(b);
        const extra = Math.max(lift[i], lift[(i + 1) % S.length]);
        let h = wallH;
        if (extra > 0) {
          // Span from the lower deck up to the top of the lip's wall.
          const lo = Math.min(pa.y, pb.y);
          const top = Math.max(pa.y + lift[i], pb.y + lift[(i + 1) % S.length]) + wallH;
          pa.y = pb.y = lo;
          h = top - lo;
        }
        // (dz,-dx) is left of travel, so a left wall faces -1.
        addWall(pa, pb, h, -side, (on(i - 1) ? 0 : 1) | (on(i + 1) ? 0 : 2));
      }
    }
    // Cliff under a step: stop karts driving beneath the upper deck.
    for (let i = 0; i < n; i++) {
      const a = at(i), b = at(i + 1);
      if (!isFace(a, b) || Math.abs(a.pos.y - b.pos.y) <= 0.6) continue;
      const down = a.pos.y > b.pos.y;
      const lowI = down ? i + 1 : i - 1;
      if (!has(lowI) || !at(lowI).solid) continue;
      const lo = down ? b : a, hi = down ? a : b;
      const dirUp = down ? -1 : 1, hiI = down ? i : i + 1;
      // Lowest deck surface above the face's reach, corners included (the approach may climb to a lip).
      let deck = Infinity;
      for (let k = 0; k < 8 && has(hiI + dirUp * k + (down ? -1 : 0)); k++) {
        const c = at(hiI + dirUp * k);
        deck = Math.min(deck, edge(c, -extR(c)).y, edge(c, extL(c)).y);
        if (Math.hypot(c.pos.x - hi.pos.x, c.pos.z - hi.pos.z) > CLIFF_BACK + 1.5) break;
      }
      // Wall from right to left edge; its left side is the backward direction.
      addCliff(edge(lo, -extR(lo) - 1), edge(lo, extL(lo) + 1), deck - CLIFF_CLEAR, down ? -1 : 1, Math.min(2, (deck - CLIFF_CLEAR - lo.pos.y) / 2));
    }
  });

  const flat = (x: number, y: number, z: number, heading: number, w: number, len: number, rise: number, centred: boolean, surf: SurfaceKind, prio: number, launch: number) => {
    const fx = -Math.sin(heading), fz = -Math.cos(heading), lx = -Math.cos(heading), lz = Math.sin(heading);
    const o = centred ? -len / 2 : 0;
    const p = (f: number, l: number, up: number): Vec3 => ({ x: x + fx * (f + o) + lx * l, y: y + up, z: z + fz * (f + o) + lz * l });
    const k = rise / len, il = 1 / Math.hypot(1, k);
    const nrm = { x: -fx * k * il, y: il, z: -fz * k * il };
    addQuad(p(0, -w / 2, 0), p(0, w / 2, 0), p(len, -w / 2, rise), p(len, w / 2, rise), nrm, nrm, w / 2, -w / 2, w / 2, -w / 2, Infinity, Infinity, surf, surf, prio, launch, centred ? heading : NaN);
    return p;
  };
  for (const r of layout.ramps) {
    const p = flat(r.x, r.y, r.z, r.heading, r.width, r.length, r.height, false, 'road', 3, Math.max(0, r.launch));
    if (r.height > 0.7) {
      // Skirts in short pieces, each below the deck above it. They cover wherever the wedge is too
      // tall to step onto (0.8 m).
      const hw = r.width / 2 - 0.1, e = r.length - 0.1, f0 = (0.7 / r.height) * r.length;
      const deckAt = (f: number) => r.y + (r.height * f) / r.length;
      const pieces = Math.max(1, Math.ceil((e - f0) / 1.5));
      for (let q = 0; q < pieces; q++) {
        const fa = f0 + ((e - f0) * q) / pieces, fb = f0 + ((e - f0) * (q + 1)) / pieces;
        addCliff(p(fa, hw, 0), p(fb, hw, 0), deckAt(fa) - 0.35, 1);
        addCliff(p(fb, -hw, 0), p(fa, -hw, 0), deckAt(fa) - 0.35, 1);
      }
      const drop = (r.height * CLIFF_BACK) / r.length;
      addCliff(p(e, hw, 0), p(e, -hw, 0), deckAt(e) - drop - 0.35, 1);
    }
  }
  for (const p of layout.pads) flat(p.x, p.y, p.z, p.heading, p.width, p.length, 0, true, p.kind, PAD, -1);
  for (const w of layout.walls) {
    const m = w.points.length;
    // A rideable wall standing on a ribbon edge blocks one way, like the ribbon wall it replaces.
    let face = 0;
    if (w.rideable && m > 1) {
      const mid = Math.max(1, m >> 1), a = w.points[mid - 1], b = w.points[mid];
      let near: RoadSample | undefined, nd = Infinity;
      for (const c of layout.ribbons[0].samples) {
        const d = Math.hypot(c.pos.x - a.x, c.pos.z - a.z);
        if (d < nd) { nd = d; near = c; }
      }
      if (near) {
        const lat = (a.x - near.pos.x) * near.left.x + (a.z - near.pos.z) * near.left.z;
        if (Math.abs(Math.abs(lat) - (lat > 0 ? extL(near) : extR(near))) < 0.5) {
          // n = (dz, -dx) for face +1.
          face = (b.z - a.z) * (near.pos.x - a.x) - (b.x - a.x) * (near.pos.z - a.z) > 0 ? 1 : -1;
        }
      }
    }
    for (let i = 0; i + 1 < m; i++) {
      const ends = face ? 0 : (i === 0 ? 1 : 0) | (i + 2 === m ? 2 : 0);
      addWall(w.points[i], w.points[i + 1], w.rideable ? w.height : w.height + guard, face, ends, w.rideable);
    }
  }

  // ---- grids
  const bd = layout.bounds;
  const gx = bd.minX - 16, gz = bd.minZ - 16;
  const gnx = Math.ceil((bd.maxX + 16 - gx) / CELL), gnz = Math.ceil((bd.maxZ + 16 - gz) / CELL);
  const gGrid = makeGrid(gx, gz, gnx, gnz, qBoxes);
  const wGrid = makeGrid(gx, gz, gnx, gnz, wBoxes);
  const qd = Float64Array.from(quads);
  const wd = Float64Array.from(walls);
  const prio = Int8Array.from(qPrio);
  const launch = Float64Array.from(qLaunch);
  const padHeading = Float64Array.from(qHeading);

  // Result of the last quad test.
  let qu = 0, qv = 0;
  function inQuad(o: number, x: number, z: number): boolean {
    const ex = qd[o + 3], ez = qd[o + 5], fx = qd[o + 6], fz = qd[o + 8], hx = qd[o + 9], hz = qd[o + 11];
    const px = x - qd[o], pz = z - qd[o + 2];
    // Point = v E + u F + uv H, so cross(P - u F, E + u H) = 0.
    const k2 = hx * fz - hz * fx;
    const k1 = ex * fz - ez * fx + (px * hz - pz * hx);
    const k0 = px * ez - pz * ex;
    let u: number;
    if (Math.abs(k2) < 1e-6 * Math.abs(k1) + 1e-12) u = -k0 / k1;
    else {
      const disc = k1 * k1 - 4 * k0 * k2;
      if (disc < 0) return false;
      const q = -0.5 * (k1 + (k1 < 0 ? -1 : 1) * Math.sqrt(disc));
      u = k0 / q;
      if (!(u >= -0.01 && u <= 1.01)) u = q / k2;
    }
    // Tolerance in metres so shared edges never crack.
    const tolU = EDGE_EPS / (Math.abs(fx) + Math.abs(fz));
    if (!(u >= -tolU && u <= 1 + tolU)) return false;
    const ax = ex + hx * u, az = ez + hz * u;
    const v = ((px - fx * u) * ax + (pz - fz * u) * az) / (ax * ax + az * az);
    const tolV = EDGE_EPS / (Math.abs(ax) + Math.abs(az));
    if (!(v >= -tolV && v <= 1 + tolV)) return false;
    qu = u < 0 ? 0 : u > 1 ? 1 : u;
    qv = v < 0 ? 0 : v > 1 ? 1 : v;
    return true;
  }

  function ground(x: number, y: number, z: number, maxUp: number, out: GroundHit): GroundHit | null {
    const top = y + maxUp;
    let best = -1, bestY = -Infinity, bestU = 0, bestP = -1, bestSh = false, pad = -1, padY = 0;
    const c = cellOf(gGrid, x, z);
    if (c >= 0) {
      for (let k = gGrid.start[c], e = gGrid.start[c + 1]; k < e; k++) {
        const i = gGrid.items[k], o = i * Q;
        if (!inQuad(o, x, z)) continue;
        const h = qd[o + 1] + qd[o + 4] * qv + qd[o + 7] * qu + qd[o + 10] * qu * qv;
        if (prio[i] === PAD) {
          pad = i; padY = h;
          continue;
        }
        if (h > top) continue;
        const dy = h - bestY;
        if (dy < -TIE) continue;
        const lim = qd[o + 22] + (qd[o + 23] - qd[o + 22]) * qu;
        let sh = false;
        if (lim !== Infinity) {
          const r = qd[o + 18] + (qd[o + 20] - qd[o + 18]) * qu, l = qd[o + 19] + (qd[o + 21] - qd[o + 19]) * qu;
          const d = r + (l - r) * qv;
          sh = d > lim || d < -lim;
        }
        const p = sh ? prio[i] - 1 : prio[i];
        if (best >= 0 && dy <= TIE && (p < bestP || (p === bestP && dy <= 0))) continue;
        best = i; bestY = h; bestU = qu; bestP = p; bestSh = sh;
      }
    }
    for (let w = 0; w < waters.length; w++) {
      const wt = waters[w];
      if (wt.y > top || wt.y < bestY - TIE || (best >= 0 && wt.y <= bestY + TIE && bestP > 0)) continue;
      if (x < wt.b[0] || z < wt.b[1] || x > wt.b[2] || z > wt.b[3]) continue;
      let inside = false;
      for (let i = 0, j = wt.xs.length - 1; i < wt.xs.length; j = i++) {
        if (wt.zs[i] > z !== wt.zs[j] > z && x < ((wt.xs[j] - wt.xs[i]) * (z - wt.zs[i])) / (wt.zs[j] - wt.zs[i]) + wt.xs[i]) inside = !inside;
      }
      if (inside) { best = -2; bestY = wt.y; bestP = 0; }
    }
    // Pads are overlays: they never provide ground of their own.
    if (best === -1) return null;
    out.y = bestY;
    if (out.heading !== undefined) out.heading = undefined;
    if (best === -2) {
      out.normal.x = 0; out.normal.y = 1; out.normal.z = 0;
      out.surface = 'water'; out.ramp = false; out.launch = 0;
      return out;
    }
    const o = best * Q + 12;
    const nx = qd[o] + (qd[o + 3] - qd[o]) * bestU, ny = qd[o + 1] + (qd[o + 4] - qd[o + 1]) * bestU, nz = qd[o + 2] + (qd[o + 5] - qd[o + 2]) * bestU;
    const il = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    out.normal.x = nx * il; out.normal.y = ny * il; out.normal.z = nz * il;
    out.surface = bestSh ? qShoulder[best] : qSurf[best];
    out.ramp = launch[best] >= 0;
    out.launch = out.ramp ? launch[best] : 0;
    if (pad >= 0 && best !== pad && Math.abs(padY - bestY) < 2) {
      out.surface = qSurf[pad];
      out.heading = padHeading[pad];
    }
    return out;
  }

  function wallsAt(x: number, y: number, z: number, radius: number, out: WallHit[]): number {
    const c = cellOf(wGrid, x, z);
    if (c < 0) return 0;
    let n = 0;
    for (let k = wGrid.start[c], e = wGrid.start[c + 1]; k < e; k++) {
      const i = wGrid.items[k], o = i * W;
      const rx = x - wd[o], rz = z - wd[o + 1];
      const dx = wd[o + 2], dz = wd[o + 3], len = wd[o + 4], wnx = wd[o + 5], wnz = wd[o + 6];
      const cliff = wd[o + 10] === 2;
      const oneSided = wd[o + 10] > 0;
      const back = cliff ? CLIFF_BACK : WALL_BACK;
      const side = rx * wnx + rz * wnz;
      if (side >= radius + (oneSided ? 0 : WALL_CORE) || side <= (oneSided ? -back : -radius - WALL_CORE)) continue;
      const t = rx * dx + rz * dz;
      const ends = wd[o + 11];
      if (t < -radius - WALL_CORE || t > len + radius + WALL_CORE) continue;
      const tc = t < 0 ? 0 : t > len ? len : t;
      const base = wd[o + 7] + ((wd[o + 8] - wd[o + 7]) * tc) / len;
      if (y >= base + wd[o + 9] || y + KART_H <= base - WALL_BELOW) continue;
      let nx: number, nz: number, depth: number;
      const cx = rx - dx * tc, cz = rz - dz * tc;
      const dist = Math.sqrt(cx * cx + cz * cz);
      if (cliff) {
        // The blocking boundary slides out from the face as the kart descends, so dropping off the
        // lip eases the kart clear over several ticks.
        const taper = wd[o + 12];
        const below = base + wd[o + 9] - y;
        const reach = below >= taper ? radius : (radius * below) / taper;
        if (side >= reach) continue;
        if (t !== tc) continue;
        nx = wnx; nz = wnz; depth = reach - side;
      } else if (oneSided) {
        if (t === tc) {
          nx = wnx; nz = wnz; depth = radius - side;
        } else {
          const free = (ends & (t < 0 ? 1 : 2)) !== 0;
          if (free) {
            if (side < 0 || dist >= radius) continue;
            nx = cx / dist; nz = cz / dist; depth = radius - dist;
          } else if (side >= 0) {
            // Convex join: round the corner.
            if (dist >= radius || dist < 1e-6) continue;
            nx = cx / dist; nz = cz / dist; depth = radius - dist;
          } else {
            // Behind a join: keep covering the seam.
            if (Math.abs(t - tc) > 0.5) continue;
            nx = wnx; nz = wnz; depth = radius - side;
          }
        }
      } else {
        const R = radius + WALL_CORE;
        if (dist >= R) continue;
        if (dist > 1e-5) { nx = cx / dist; nz = cz / dist; }
        else { nx = wnx; nz = wnz; }
        depth = R - dist;
      }
      // Keep only the deepest contact per direction so the buffer never fills with duplicates.
      let slot = n;
      for (let j = 0; j < n; j++) if (out[j].nx * nx + out[j].nz * nz > 0.97) { slot = j; break; }
      if (slot < n && out[slot].depth >= depth) {
        if (wRide[i]) out[slot].rideable = true;
        continue;
      }
      const keepRide = slot < n && out[slot].rideable;
      if (slot >= out.length) continue;
      if (slot === n) n++;
      const h = out[slot];
      h.nx = nx; h.nz = nz; h.depth = depth; h.rideable = wRide[i] || keepRide;
    }
    return n;
  }

  // ---- main line probe
  const main = layout.ribbons[0];
  const S = main.samples;
  const N = S.length;
  const L = main.length;
  const cBoxes: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = S[i].pos, b = S[(i + 1) % N].pos;
    cBoxes.push(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z));
  }
  const cGrid = makeGrid(gx, gz, gnx, gnz, cBoxes);
  const stamp = new Int32Array(N);
  let stampN = 0;
  let pi = 0, pf = 0, pcost = Infinity;
  const segEnd = (i: number) => (i + 1 < N ? S[i + 1].s : L);

  function consider(i: number, x: number, y: number, z: number) {
    if (stamp[i] === stampN) return;
    stamp[i] = stampN;
    const a = S[i].pos, b = S[(i + 1) % N].pos;
    const dx = b.x - a.x, dz = b.z - a.z;
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-6) return;
    let f = ((x - a.x) * dx + (z - a.z) * dz) / l2;
    f = f < 0 ? 0 : f > 1 ? 1 : f;
    const ex = x - a.x - dx * f, ez = z - a.z - dz * f;
    const ey = Math.max(0, Math.abs(y - (a.y + (b.y - a.y) * f)) - 10);
    const cost = Math.sqrt(ex * ex + ez * ez) + ey;
    if (cost < pcost) { pcost = cost; pi = i; pf = f; }
  }
  function nearest(x: number, y: number, z: number) {
    stampN++;
    pcost = Infinity;
    const cx = Math.min(gnx - 1, Math.max(0, Math.floor((x - gx) / CELL)));
    const cz = Math.min(gnz - 1, Math.max(0, Math.floor((z - gz) / CELL)));
    const ox = Math.max(gx - x, x - (gx + gnx * CELL), 0), oz = Math.max(gz - z, z - (gz + gnz * CELL), 0);
    const outside = Math.hypot(ox, oz) + 2 * CELL;
    for (let ring = 0; ring < Math.max(gnx, gnz); ring++) {
      for (let j = cz - ring; j <= cz + ring; j++) {
        if (j < 0 || j >= gnz) continue;
        const step = j === cz - ring || j === cz + ring ? 1 : 2 * ring || 1;
        for (let i = cx - ring; i <= cx + ring; i += step) {
          if (i < 0 || i >= gnx) continue;
          const c = j * gnx + i;
          for (let k = cGrid.start[c]; k < cGrid.start[c + 1]; k++) consider(cGrid.items[k], x, y, z);
        }
      }
      if (pcost <= ring * CELL + (outside > 2 * CELL ? outside - 2 * CELL : 0)) break;
    }
  }

  function poseAt(s: number, offset: number): Pose {
    const { i, f } = locate(main, Number.isFinite(s) ? s : 0);
    const a = S[i], b = S[(i + 1) % N];
    return {
      x: a.pos.x + (b.pos.x - a.pos.x) * f + (a.left.x + (b.left.x - a.left.x) * f) * offset,
      y: a.pos.y + (b.pos.y - a.pos.y) * f + (a.left.y + (b.left.y - a.left.y) * f) * offset,
      z: a.pos.z + (b.pos.z - a.pos.z) * f + (a.left.z + (b.left.z - a.left.z) * f) * offset,
      heading: headingOf(a.tangent.x + (b.tangent.x - a.tangent.x) * f, a.tangent.z + (b.tangent.z - a.tangent.z) * f),
    };
  }
  function probe(x: number, y: number, z: number): TrackProbe {
    nearest(x, y, z);
    const a = S[pi], b = S[(pi + 1) % N];
    const s = S[pi].s + (segEnd(pi) - S[pi].s) * pf;
    const p = poseAt(s >= L ? 0 : s, 0);
    const lx = -Math.cos(p.heading), lz = Math.sin(p.heading);
    return { s: s >= L ? 0 : s, length: L, offset: (x - p.x) * lx + (z - p.z) * lz, halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * pf, heading: p.heading, centre: { x: p.x, y: p.y, z: p.z } };
  }

  // ---- respawn safety
  const hit = makeGroundHit();
  const wallProbe: WallHit[] = [{ nx: 0, nz: 0, depth: 0, rideable: false }, { nx: 0, nz: 0, depth: 0, rideable: false }];
  const hazard = new Uint8Array(N); // 1 = ramp/unsafe, 2 = gap needing a run-up
  for (let i = 0; i < N; i++) {
    const c = S[i];
    const g = ground(c.pos.x, c.pos.y, c.pos.z, 0.5, hit);
    if (!c.solid) {
      const b = S[(i + 1) % N].pos;
      hazard[i] = Math.hypot(b.x - c.pos.x, b.z - c.pos.z) > 0.5 ? 2 : 1;
    } else if (isFace(c, S[(i + 1) % N])) hazard[i] = 1;
    else if (c.ramp || !g || g.ramp || Math.abs(g.y - c.pos.y) > 0.2 || g.surface === 'glidePad' || wallsAt(c.pos.x, c.pos.y, c.pos.z, 2.5, wallProbe) > 0) hazard[i] = 1;
    else if (layout.rails.some((r) => r.points.some((q) => Math.abs(q.x - c.pos.x) < 3 && Math.abs(q.z - c.pos.z) < 3))) hazard[i] = 1;
    else if (layout.ramps.some((r) => Math.hypot(r.x - Math.sin(r.heading) * r.length * 0.5 - c.pos.x, r.z - Math.cos(r.heading) * r.length * 0.5 - c.pos.z) < Math.max(r.length, c.halfWidth) * 0.75)) hazard[i] = 1;
  }
  const safe = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    let ok = hazard[i] === 0 && Math.abs(S[i].left.y) < 0.3;
    for (let j = 1; ok && j < 60; j++) {
      const k = (i + j) % N, ahead = (((S[k].s - S[i].s) % L) + L) % L;
      if ((hazard[k] && ahead < 20) || (hazard[k] === 2 && ahead < 60)) ok = false;
      const m = (i - j + N) % N, back = (((S[i].s - S[m].s) % L) + L) % L;
      if (hazard[m] && back < 8) ok = false;
    }
    safe[i] = ok ? 1 : 0;
  }
  function respawn(x: number, y: number, z: number): Pose {
    if (!Number.isFinite(x + y + z)) return poseAt(0, 0);
    nearest(x, y, z);
    let i = locate(main, S[pi].s - (opts.respawnBack ?? 10)).i;
    for (let k = 0; k < N && !safe[i]; k++) i = (i - 1 + N) % N;
    const p = poseAt(S[i].s, 0);
    const g = ground(p.x, p.y, p.z, 0.5, hit);
    if (g) p.y = g.y;
    return p;
  }

  let minY = Infinity;
  for (const r of layout.ribbons) for (const c of r.samples) minY = Math.min(minY, c.pos.y);
  const world: GreyboxWorld = {
    ground, walls: wallsAt, probe, poseAt, respawn,
    killY: opts.killY ?? Math.max(layout.baseY + 2, minY - 12),
    coins: layout.coins,
  };

  if (layout.rails.length) {
    const rails = makeRailSet(layout.rails);
    world.nearestRail = rails.nearestRail;
    world.railAt = rails.railAt;
  }
  return world;
}
