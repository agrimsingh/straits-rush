// Shared planting layout: beds and plant positions used by both the geometry and planting.ts.
import { offsetRing, pointInRing, ringArea, ringCentroid, rng, type Vec2 } from '../_kit/meta';
import { CANOPY_COLS, CANOPY_RING, CF, CF_DOOR, FD, FD_DOOR, FORECOURT, GARDENS, INSIDE, MOUNTAIN, PASSAGE, Polyline, RETAIL_A, RETAIL_B, TRACK, TUBE_HALF, W, WALK, mix, mountainAt, side, type Dome, type P2 } from './shape';

export const FALL_A = ((MOUNTAIN.fallBearing - 90) * Math.PI) / 180;
export const fromFall = (t: number) => Math.abs(Math.atan2(Math.sin(t - FALL_A), Math.cos(t - FALL_A)));
const top = mountainAt(FALL_A, 0.83, 0.8);
export const FALL_TOP = top;
/** How far the rock under the fall stands out from its lip. */
export const fallReach = (v: number) => {
  let d = -Infinity;
  for (let k = -3; k <= 3; k++) { const m = mountainAt(FALL_A + k * 0.1, v, 1.0); d = Math.max(d, (m[0] - top[0]) * Math.cos(FALL_A) + (m[2] - top[2]) * Math.sin(FALL_A)); }
  return d;
};
export const FALL_OUT = Math.max(fallReach(0.05), fallReach(0.3)) + 0.6;
export const POOL: P2 = [top[0] + Math.cos(FALL_A) * (FALL_OUT + 1), top[2] + Math.sin(FALL_A) * (FALL_OUT + 1)];

/** Lowest roof height over a disc. */
export function room(D: Dome, x: number, z: number, r: number) {
  let h = D.heightAt(x, z);
  for (let i = 0; i < 6; i++) h = Math.min(h, D.heightAt(x + Math.cos(i * 1.047) * r, z + Math.sin(i * 1.047) * r));
  return h;
}
export function offMountain(x: number, z: number) {
  const m = mountainAt(Math.atan2(z - MOUNTAIN.c[1], x - MOUNTAIN.c[0]), 0.03);
  return Math.hypot(x - MOUNTAIN.c[0], z - MOUNTAIN.c[1]) - Math.hypot(m[0] - MOUNTAIN.c[0], m[2] - MOUNTAIN.c[1]);
}
/** Whether a plant of radius r fits on the Cloud Forest floor. */
export function floorFree(x: number, z: number, r: number) {
  if (PASSAGE.locate(x, z).d < TUBE_HALF + 0.9 + r) return false;
  if (offMountain(x, z) < r * 0.5 || Math.hypot(x - POOL[0], z - POOL[1]) < 6 + r) return false;
  // Keep the view from the visitor door to the fall open.
  if (x < MOUNTAIN.c[0] && fromFall(Math.atan2(z - MOUNTAIN.c[1], x - MOUNTAIN.c[0])) < 0.32) return false;
  return room(CF, x, z, r) > 2.5;
}

/** `own` trees are built with the interior foliage so their uplight shows at every distance. */
export interface Spot { x: number; z: number; kind: 'tree' | 'palm' | 'tall' | 'low'; h: number; r: number; v: number; own?: boolean }

/** Unit direction from a point toward the nearest point of the main line, and the distance to it. */
export function toTrack(x: number, z: number): { d: number; s: number; u: P2 } {
  const { d, s } = TRACK.locate(x, z), p = TRACK.at(s), l = d || 1;
  return { d, s, u: [(p[0] - x) / l, (p[1] - z) / l] };
}

/** Floor planting of Cloud Forest, densest along the glazing that faces the main line. */
export const CF_FLOOR: Spot[] = (() => {
  const R = rng('fdcf-floor'), out: Spot[] = [];
  const put = (x: number, z: number, kind: Spot['kind'], h: number, r: number) => {
    if (!floorFree(x, z, r) || room(CF, x, z, r) < h + 1.5) return false;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r + r) * (kind === 'low' || o.kind === 'low' ? 0.55 : 0.9))) return false;
    out.push({ x, z, kind, h, r, v: R() }); return true;
  };
  const loop = (d: number) => { const r = offsetRing(CF.ring, d); return new Polyline([...r, r[0]]); };
  // Front row of trees facing the road.
  const front = loop(-8);
  for (let s = 0; s < front.length; s += 7) {
    const [x, z] = front.at(s + R() * 3);
    if (TRACK.locate(x, z).d < 52) put(x, z, R() < 0.55 ? 'tree' : 'palm', 6.5 + R() * 5, 2.5);
  }
  for (let s = INSIDE[0] + 8; s < INSIDE[1] - 8; s += 11) for (const sg of [-1, 1]) {
    const [x, z] = side(s + R() * 6, sg * (TUBE_HALF + 5 + R() * 4));
    put(x, z, R() < 0.5 ? 'tree' : 'palm', 7 + R() * 6, 2.6);
  }
  for (let i = 0; i < 500; i++) { const [x, z] = W(1405 + R() * 95, -140 + R() * 86); if (out.length < 44) put(x, z, R() < 0.55 ? 'tree' : 'palm', 7 + R() * 8, 2.8); }
  for (let s = INSIDE[0] + 2; s < INSIDE[1] - 2; s += 3.4) for (const sg of [-1, 1]) {
    const [x, z] = side(s + R(), sg * (TUBE_HALF + 2.1 + R() * 1.2));
    put(x, z, 'low', 1.5, 1.0);
    const [x2, z2] = side(s + R() * 1.5, sg * (TUBE_HALF + 4 + R() * 3));
    put(x2, z2, R() < 0.3 ? 'tall' : 'low', 4, 1.5);
  }
  const edge = loop(-5.5);
  for (let s = 0; s < edge.length; s += 3.2) {
    const [x, z] = edge.at(s + R() * 2);
    if (TRACK.locate(x, z).d < 50) put(x + R() * 2 - 1, z + R() * 2 - 1, R() < 0.3 ? 'tall' : 'low', 3, 1.4);
  }
  for (let i = 0, k = 0; i < 3000 && k < 170; i++) { const [x, z] = W(1400 + R() * 102, -142 + R() * 90); if (put(x, z, R() < 0.2 ? 'tall' : 'low', 3, 1.5)) k++; }
  // Fringe just inside the glazing.
  for (const [x, z] of offsetRing(CF.ring, -3.5)) put(x + R(), z + R(), 'low', 1.5, 1.0);
  return out;
})();

const tall = CF_FLOOR.filter((t) => t.kind === 'tree' || t.kind === 'palm').map((t) => ({ t, ...toTrack(t.x, t.z) })).sort((a, b) => a.d - b.d);
/** Cloud Forest trees facing the main line, each with its own uplight. */
export const LIT_TREES: Spot[] = (() => {
  const out: typeof tall = [];
  for (const c of tall) if (out.length < 16 && c.d < 56 && out.every((o) => Math.hypot(o.t.x - c.t.x, o.t.z - c.t.z) > 13)) { out.push(c); c.t.own = true; }
  return out.map((c) => c.t);
})();
/** Vegetation-system trees near the main line that take a shared render light. */
export const SHARED_TREES: Spot[] = (() => {
  const out: Spot[] = [];
  for (const c of tall) if (out.length < 8 && !c.t.own && c.d < 50 && out.every((o) => Math.hypot(o.x - c.t.x, o.z - c.t.z) > 16)) out.push(c.t);
  return out;
})();

/** A garden bed inside the Flower Dome. */
export interface Plot { name: string; ring: P2[]; c: P2; area: number; y: number; field: boolean; dry: boolean; box: [number, number, number, number] }
export const FD_MID = ringCentroid(FD.ring) as P2;
export const PLOTS: Plot[] = (() => {
  const inner = offsetRing(FD.ring.filter((_, i) => i % 3 === 0), -4.5), out: Plot[] = [];
  for (const g of GARDENS) {
    // OSM garden outlines overlap the glazing; pull every edge well inside and under the roof.
    const src = offsetRing(g.ring, -0.8), ring: P2[] = [];
    src.forEach((p, i) => {
      const q = src[(i + 1) % src.length], k = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 5));
      for (let j = 0; j < k; j++) {
        let x = mix(p[0], q[0], j / k), z = mix(p[1], q[1], j / k);
        const dx = FD_MID[0] - x, dz = FD_MID[1] - z, l = Math.hypot(dx, dz) || 1;
        for (let it = 0; it < 40 && (!pointInRing(x, z, inner) || FD.heightAt(x, z) < g.level + 3.5); it++) { x += (dx / l) * 0.75; z += (dz / l) * 0.75; }
        ring.push([x, z]);
      }
    });
    const low = Math.min(...ring.map((p) => FD.heightAt(p[0], p[1])), 99);
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    out.push({
      name: g.name, ring, c: ringCentroid(ring) as P2, area: Math.abs(ringArea(ring)),
      y: 0.2 + Math.min(g.level * 0.9, Math.max(0, low - 1.2) * 0.4),
      field: g.name === 'Flower Field', dry: /Succulent|Baobab|South African/.test(g.name),
      box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)],
    });
  }
  return out;
})();

export const plotAt = (x: number, z: number) => PLOTS.find((g) => x > g.box[0] && x < g.box[2] && z > g.box[1] && z < g.box[3] && pointInRing(x, z, g.ring));

/** Whether a point lies in the planted band just inside the Flower Dome glazing, clear of the entrance. */
export const fdBandFree = (x: number, z: number) => Math.hypot(x - FD_DOOR[0], z - FD_DOOR[1]) > 13;

/** Cross-section of the ground outside a shell: glazing point, outward normal and offsets in metres. */
export interface Verge {
  p: P2; n: P2; s: number;
  /** Outer edge of the asphalt promenade (0 where there is none) and of the planted strip beyond it. */
  walk: number; bed: number;
  /** True where the ground is left to the passage, an entrance or the canopy. */
  open: boolean;
}
export const vergeAt = (v: Verge, o: number): P2 => [v.p[0] + v.n[0] * o, v.p[1] + v.n[1] * o];
export const WALK_IN = 0.6, STRIP = 0.8;

function verges(D: Dome): Verge[] {
  const ctr = ringCentroid(D.ring), out: Verge[] = [];
  const feet = D.arches.map((a) => { const q = a.pts[a.pts.length - 1], p = D.on(a.c, q.s, 0); return { s: D.north.locate(a.c.n[0], a.c.n[1]).s, d: D.north.locate(p[0], p[2]).d }; });
  const s0 = feet[0].s, s1 = feet[feet.length - 1].s;
  const footAt = (s: number) => {
    if (s <= s0) return feet[0].d;
    for (let i = 1; i < feet.length; i++) if (s <= feet[i].s) return mix(feet[i - 1].d, feet[i].d, (s - feet[i - 1].s) / (feet[i].s - feet[i - 1].s || 1));
    return feet[feet.length - 1].d;
  };
  let run = 0;
  for (const [L, north] of [[D.north, true], [D.south, false]] as const) {
    const n = Math.round(L.length / 3);
    for (let i = 0; i <= n; i++) {
      const s = (L.length * i) / n, p = L.at(s), a = L.at(s - 5), c = L.at(s + 5), l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      let nn: P2 = [(c[1] - a[1]) / l, -(c[0] - a[0]) / l];
      if (nn[0] * (p[0] - ctr[0]) + nn[1] * (p[1] - ctr[1]) < 0) nn = [-nn[0], -nn[1]];
      const v: Verge = { p, n: nn, s: run + s, walk: 0, bed: 0, open: false };
      const blocked = (o: number) => {
        const [x, z] = vergeAt(v, o);
        return PASSAGE.locate(x, z).d < TUBE_HALF + 2.5 || Math.hypot(x - FD_DOOR[0], z - FD_DOOR[1]) < 11 || Math.hypot(x - CF_DOOR[0], z - CF_DOOR[1]) < 9 || [CANOPY_RING, FORECOURT, RETAIL_A, RETAIL_B].some((g) => pointInRing(x, z, g));
      };
      v.open = blocked(1.5);
      let room = 0;
      while (room < 14) { const [x, z] = vergeAt(v, room + 0.5); if (TRACK.locate(x, z).d < 11.5 || WALK.locate(x, z).d < 3 || blocked(room + 0.5)) break; room += 0.5; }
      if (north) {
        // The promenade runs between the glazing and the arch feet, which stand in the planting.
        const f = footAt(s), past = D === FD ? 60 : 14, on = s > s0 - 14 && s < s1 + past;
        // Beyond the last Flower Dome arch the promenade carries on around the west end.
        v.walk = on ? Math.min(s > s1 + 6 ? 6 : f - 1.2 - STRIP, room - STRIP - 1.2, 7) : 0;
        if (v.walk < 2.6) v.walk = 0;
        v.bed = Math.min(room, v.walk ? Math.max(v.walk + STRIP + (s > s1 + 6 ? 3 : 1.5), Math.min(f + 2.2, v.walk + STRIP + 4.5)) : 3.5);
      } else v.bed = Math.min(room, D === CF ? 7 : 6);
      out.push(v);
    }
    run += L.length;
  }
  return out;
}
export const VERGES = new Map<Dome, Verge[]>([[FD, verges(FD)], [CF, verges(CF)]]);
/** Start of the planted strip at a verge. */
export const bedFrom = (v: Verge) => (v.walk ? v.walk + STRIP : 0.4);
export const hasBed = (v: Verge) => !v.open && v.bed - bedFrom(v) > 1;
export const BED_Y = 0.16;

/** Plants in the strips around both shells. */
export const VERGE_PLANTS: { x: number; z: number; kind: 'grass' | 'shrub' | 'flower' | 'small'; v: number }[] = (() => {
  const R = rng('fdcf-verge'), out: { x: number; z: number; kind: 'grass' | 'shrub' | 'flower' | 'small'; v: number }[] = [];
  const feet: Vec2[] = [];
  for (const D of [FD, CF]) for (const a of D.arches) for (const q of [a.pts[0], a.pts[a.pts.length - 1]]) { const p = D.on(a.c, q.s, 0); feet.push([p[0], p[2]]); }
  const near = (x: number, z: number, l: readonly Vec2[], d: number) => l.some((q) => Math.hypot(x - q[0], z - q[1]) < d);
  for (const V of VERGES.values()) V.forEach((v, i) => {
    if (!hasBed(v) || !hasBed(V[Math.max(0, i - 1)]) || !hasBed(V[Math.min(V.length - 1, i + 1)])) return;
    const o0 = bedFrom(v), w = v.bed - o0, rows = Math.max(1, Math.round(w / 2.2));
    // Planting changes in drifts of a few metres.
    const drift = Math.sin(v.s * 0.11 + (v.p[0] > 30 ? 2 : 0)) + 0.6 * Math.sin(v.s * 0.27);
    for (let r = 0, n = rows * 2; r < n; r++) {
      const [x0, z0] = vergeAt(v, o0 + (w * ((r >> 1) + 0.5)) / rows), a = r % 2 ? 0.8 : -0.8, x = x0 - v.n[1] * a + (R() - 0.5) * 0.8, z = z0 + v.n[0] * a + (R() - 0.5) * 0.8;
      if (near(x, z, feet, 1.5) || near(x, z, CANOPY_COLS, 1.5) || TRACK.locate(x, z).d < 12.4 || PASSAGE.locate(x, z).d < 9) continue;
      const q = R();
      out.push({ x, z, v: R(), kind: !v.walk && r === n - 1 && q < 0.15 ? 'small' : drift > 0.7 ? 'flower' : drift < -0.5 ? 'shrub' : 'grass' });
    }
  });
  return out;
})();
/** Outlines of the ground this landmark covers outside the shells. */
export const VERGE_RINGS: P2[][] = (() => {
  const out: P2[][] = [];
  for (const V of VERGES.values()) {
    let cur: Verge[] = [];
    const end = () => { if (cur.length > 1) out.push([...cur.filter((_, i) => i % 2 === 0 || i === cur.length - 1).map((v) => vergeAt(v, -0.5)), ...cur.filter((_, i) => i % 2 === 0 || i === cur.length - 1).reverse().map((v) => vergeAt(v, Math.max(v.bed, v.walk) + 0.6))]); cur = []; };
    for (const v of V) { if (v.open || (cur.length && v.s === cur[cur.length - 1].s)) end(); if (!v.open) cur.push(v); }
    end();
  }
  return out;
})();
