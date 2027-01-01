import type { Ring } from '../../../core/geo';
import type { Floor, WalkSpace, WalkWall } from '../../../explore/api';
import type { Clearance } from '../kit/clearance';
import { bbox, inRect, inRing, lerp, ringDist } from '../kit/geom';
import type { Layout, Pier } from './layout';
import { edgePieces, gangwayOf, longPier, outward, pierShown, type Gangway } from './pier-plan';

/** Kart barriers along shores and footbridges, which would fence walkers off a deck that is open on foot. */
const PASSABLE = ['seawall', 'railing'];
/** How far the floor reaches past the deck edge, to close hairline gaps at the shore. */
const LIP = 0.4;

interface Rail { ax: number; az: number; bx: number; bz: number; y: number }

const ringOf = (r: number[]): Ring => { const o: [number, number][] = []; for (let i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]); return o; };

function push(rails: Rail[], x: number, y: number, z: number, r: number, out: WalkWall) {
  const R = r + 0.06;
  for (const q of rails) {
    if (y > q.y + 1.1 || y < q.y - 1.7) continue;
    const ex = q.bx - q.ax, ez = q.bz - q.az, t = Math.max(0, Math.min(1, ((x - q.ax) * ex + (z - q.az) * ez) / (ex * ex + ez * ez || 1)));
    const dx = x - q.ax - ex * t, dz = z - q.az - ez * t, d = Math.hypot(dx, dz);
    if (d >= R || R - d <= out.depth) continue;
    out.depth = R - d;
    if (d > 1e-4) { out.nx = dx / d; out.nz = dz / d; } else { const l = Math.hypot(ex, ez) || 1; out.nx = -ez / l; out.nz = ex / l; }
  }
}

/** Walkable floors for the piers the ground layer draws. */
export function pierSpaces(L: Layout, clear: Clearance): WalkSpace[] {
  const out: WalkSpace[] = [];
  for (const p of L.piers) {
    if (p.kind === 'rocks' || p.kind === 'wharf' || !pierShown(p, clear) || buried(L, p)) continue;
    out.push(...spacesOf(L, clear, p));
  }
  return out;
}

/** A pontoon mapped where the terrain is drawn as land lies hidden underneath it. */
function buried(L: Layout, p: Pier) {
  if (!p.floating) return false;
  let all = 0, dry = 0;
  for (let x = p.bb.minX + 0.5; x < p.bb.maxX; x += 1.5) for (let z = p.bb.minZ + 0.5; z < p.bb.maxZ; z += 1.5) if (inRing(p.ring, x, z)) { all++; if (L.land(x, z)) dry++; }
  return dry > all / 2;
}

function spacesOf(L: Layout, clear: Clearance, p: Pier): WalkSpace[] {
  const r = p.ring, n = r.length, sgn = outward(r), G = gangwayOf(L, p), rails: Rail[] = [];
  const surface = p.kind === 'timber' || p.floating ? 'wood' : 'concrete';
  const onRamp = (g: Gangway, x: number, z: number, pad = 0) => {
    const ex = g.tx - g.bx, ez = g.tz - g.bz, len = Math.hypot(ex, ez) || 1, dx = x - g.bx, dz = z - g.bz;
    const t = (dx * ex + dz * ez) / (len * len), w = Math.abs(dx * ez - dz * ex) / len;
    return w < 0.8 + pad && t > -pad / len && t < 1 + pad / len ? t : null;
  };
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, ex = r[j] - r[i], ez = r[j + 1] - r[i + 1], len = Math.hypot(ex, ez);
    if (len < 1e-3) continue;
    const ox = (-ez / len) * sgn, oz = (ex / len) * sgn;
    for (const e of edgePieces(L, clear, p, i, ox, oz, longPier(p))) {
      if (!e.railed) continue;
      const q = { ax: e.x0 - ox * 0.15, az: e.z0 - oz * 0.15, bx: e.x1 - ox * 0.15, bz: e.z1 - oz * 0.15, y: p.deck };
      // leave the way onto the gangway open
      if (G && [0, 0.25, 0.5, 0.75, 1].some((t) => onRamp(G, lerp(q.ax, q.bx, t), lerp(q.az, q.bz, t), 0.3) !== null)) continue;
      rails.push(q);
    }
  }
  const floor: Floor = { y: p.deck, surface }, wall: WalkWall = { nx: 0, nz: 0, depth: 0 };
  const wallAt = (pos: { x: number; y: number; z: number }, rad: number) => {
    wall.depth = 0;
    push(rails, pos.x, pos.y, pos.z, rad, wall);
    return wall.depth > 0 ? wall : null;
  };
  const ground = (pos: { y: number }, step: number, y: number) => { if (y > pos.y + step) return null; floor.y = y; return floor; };
  const deck: WalkSpace = {
    id: `roads:pier:${p.f.geo}`, ring: ringOf(r), minY: p.deck - 1, maxY: Math.max(p.deck + 3, p.wy + 5), passWalls: PASSABLE, noKart: true,
    groundAt: (pos, step) => (inRect(p.bb, pos.x, pos.z, LIP) && (inRing(r, pos.x, pos.z) || ringDist(r, pos.x, pos.z) < LIP) ? ground(pos, step, p.deck) : null),
    wallAt,
  };
  if (!G) return [deck];
  const ex = G.tx - G.bx, ez = G.tz - G.bz, len = Math.hypot(ex, ez) || 1, ux = ex / len, uz = ez / len;
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
    const a = k / 4, b = (k + 1) / 4;
    rails.push({ ax: G.bx + ex * a + G.hx * s, az: G.bz + ez * a + G.hz * s, bx: G.bx + ex * b + G.hx * s, bz: G.bz + ez * b + G.hz * s, y: lerp(G.y0, G.y1, (a + b) / 2) });
  }
  // the landing runs a little way onto the quay so that walkers cross the shore barrier
  const hx = G.tx + ux * 1.5, hz = G.tz + uz * 1.5, nx = -uz * 0.8, nz = ux * 0.8;
  const ring = [G.bx - nx, G.bz - nz, hx - nx, hz - nz, hx + nx, hz + nz, G.bx + nx, G.bz + nz], bb = bbox(ring);
  const ramp: WalkSpace = {
    id: `roads:pier:${p.f.geo}:ramp`, ring: ringOf(ring), minY: G.y0 - 1, maxY: G.y1 + 3, passWalls: PASSABLE, noKart: true, priority: 0.5,
    groundAt: (pos, step) => {
      if (!inRect(bb, pos.x, pos.z)) return null;
      const t = onRamp(G, pos.x, pos.z, 1.6);
      return t === null ? null : ground(pos, step, lerp(G.y0, G.y1, Math.max(0, Math.min(1, t))));
    },
    wallAt,
  };
  return [deck, ramp];
}
