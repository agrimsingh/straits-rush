// Pure collision queries over landmark proxies, in world space.
import { pointInRing as inRing, ringBounds, type Rect2 } from '../../../core/geo';
import type { Vec3 } from '../../../core/math';
import type { CollisionProvider, GroundHit, WallHit } from '../../../sim/trackTypes';
import { deckHeight, stripSample, ringRect, type DeckSurface, type Ring, type WorldLandmarkMeta } from './pure';

interface Solid { ring: Ring; y0: number; y1: number; b: Rect2; circle?: { x: number; z: number; r: number }; tag?: string; roof: boolean; gate?: string }

const openGates = new Set<string>();
export const setGate = (id: string, gate: string, open: boolean) => { const k = id + '/' + gate; if (open) openGates.add(k); else openGates.delete(k); };
export const gateOpen = (id: string, gate: string) => openGates.has(id + '/' + gate);

const SURF: Record<string, string> = { stone: 'pavement', tile: 'pavement' };
const BODY = 1.2; // body height above the query point
const STEP = 0.5; // ledges up to this height are climbed

const tmp = { y: 0, d: 0, i: 0 };
const near = (b: Rect2, x: number, z: number, r: number) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r;

function closest(ring: Ring, x: number, z: number) {
  let best = Infinity, cx = 0, cz = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const a = ring[i], c = ring[(i + 1) % n];
    const dx = c[0] - a[0], dz = c[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    const px = a[0] + dx * t, pz = a[1] + dz * t, d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < best) { best = d; cx = px; cz = pz; }
  }
  return { d: Math.sqrt(best), cx, cz };
}

function deckNormal(s: DeckSurface): Vec3 {
  if (!s.slope) return { x: 0, y: 1, z: 0 };
  const dx = s.slope.to[0] - s.slope.from[0], dz = s.slope.to[1] - s.slope.from[1], L = Math.hypot(dx, dz) || 1;
  const g = (s.slope.y1 - s.y) / L, k = 1 / Math.hypot(g, 1);
  return { x: (-g * dx * k) / L, y: k, z: (-g * dz * k) / L };
}

export function landmarkCollider(w: WorldLandmarkMeta): CollisionProvider {
  const solids: Solid[] = [];
  for (const c of w.colliders) {
    if ((c.kind ?? 'solid') !== 'solid') continue;
    if (c.shape === 'cylinder') solids.push({ ring: [], y0: c.y0, y1: c.y1, circle: c, tag: c.tag, roof: c.roof !== false, gate: c.gate, b: { minX: c.x - c.r, maxX: c.x + c.r, minZ: c.z - c.r, maxZ: c.z + c.r } });
    else { const ring = c.shape === 'box' ? ringRect(c.x, c.z, c.w, c.d, c.rotY) : c.ring; solids.push({ ring, y0: c.y0, y1: c.y1, tag: c.tag, roof: c.roof !== false, gate: c.gate, b: ringBounds(ring) }); }
  }
  const decks = w.surfaces.map((s) => ({ s, b: ringBounds(s.ring), n: deckNormal(s) }));
  // Thick raised decks also block from the side.
  for (const { s, b } of decks) if (!s.slope && (s.thickness ?? 1) > 0.05 && s.solidSides && !s.strip) solids.push({ ring: s.ring, y0: s.y - (s.thickness ?? 1), y1: s.y, b, roof: false });
  const all: Rect2 = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const { b } of [...solids, ...decks]) { all.minX = Math.min(all.minX, b.minX); all.minZ = Math.min(all.minZ, b.minZ); all.maxX = Math.max(all.maxX, b.maxX); all.maxZ = Math.max(all.maxZ, b.maxZ); }
  const inside = (s: Solid, x: number, z: number) => (s.circle ? Math.hypot(x - s.circle.x, z - s.circle.z) < s.circle.r : inRing(x, z, s.ring));

  return {
    id: 'landmark:' + w.id,
    groundAt(p, maxStep = 1.5): GroundHit | null {
      if (!near(all, p.x, p.z, 0)) return null;
      let hit: GroundHit | null = null;
      const top = p.y + maxStep;
      for (const d of decks) {
        if (!near(d.b, p.x, p.z, 0)) continue;
        if (d.s.strip) {
          const q = stripSample(d.s.strip.points, p.x, p.z, tmp);
          if (q.d <= d.s.strip.width / 2 && q.y <= top && (!hit || q.y > hit.y)) {
            const a = d.s.strip.points[q.i], b = d.s.strip.points[q.i + 1];
            hit = { y: q.y, normal: deckNormal({ ...d.s, y: a[1], slope: { from: [a[0], a[2]], to: [b[0], b[2]], y1: b[1] } }), surface: SURF[d.s.material] ?? d.s.material, offroad: 0, route: d.s.id };
          }
          continue;
        }
        const y = deckHeight(d.s, p.x, p.z);
        if (y <= top && (!hit || y > hit.y) && inRing(p.x, p.z, d.s.ring))
          hit = { y, normal: d.n, surface: SURF[d.s.material] ?? d.s.material, offroad: d.s.material === 'grass' ? 0.6 : d.s.material === 'sand' ? 1 : 0, route: d.s.id };
      }
      for (const s of solids) {
        if (s.gate && gateOpen(w.id, s.gate)) continue;
        if (s.roof && s.y1 <= top && (!hit || s.y1 > hit.y) && near(s.b, p.x, p.z, 0) && inside(s, p.x, p.z))
          hit = { y: s.y1, normal: { x: 0, y: 1, z: 0 }, surface: 'concrete', offroad: 0, route: w.id };
      }
      return hit;
    },
    wallAt(p, r): WallHit | null {
      if (!near(all, p.x, p.z, r)) return null;
      let best: WallHit | null = null;
      for (const s of solids) {
        if (s.gate && gateOpen(w.id, s.gate)) continue;
        if (p.y >= s.y1 - STEP || p.y + BODY <= s.y0 || !near(s.b, p.x, p.z, r)) continue;
        let depth: number, nx: number, nz: number, px: number, pz: number;
        if (s.circle) {
          const dx = p.x - s.circle.x, dz = p.z - s.circle.z, d = Math.hypot(dx, dz);
          depth = s.circle.r + r - d;
          if (depth <= 0) continue;
          nx = d > 1e-6 ? dx / d : 1; nz = d > 1e-6 ? dz / d : 0;
          px = s.circle.x + nx * s.circle.r; pz = s.circle.z + nz * s.circle.r;
        } else {
          const c = closest(s.ring, p.x, p.z), ins = inRing(p.x, p.z, s.ring);
          depth = ins ? r + c.d : r - c.d;
          if (depth <= 0) continue;
          const sg = ins ? -1 : 1, d = c.d || 1;
          nx = ((p.x - c.cx) / d) * sg; nz = ((p.z - c.cz) / d) * sg; px = c.cx; pz = c.cz;
        }
        if (!best || depth > best.depth) best = { point: { x: px, y: p.y, z: pz }, normal: { x: nx, y: 0, z: nz }, depth, kind: s.tag };
      }
      return best;
    },
  };
}
