/** Finds standable quay points. Pure; the world is reached through `Ground`. */
import type { Vec3 } from '../../../../core/math';
import { SUNKEN } from './routeData';

/** True over a sunken riverwalk, where the walker's floor floats above what is drawn. */
export function sunken(x: number, z: number) {
  for (const P of SUNKEN) for (let i = 0; i + 3 < P.length; i += 2) {
    if (x < P[i] || x > P[i + 2]) continue;
    const d = P[i + 1] + ((P[i + 3] - P[i + 1]) * (x - P[i])) / (P[i + 2] - P[i]) - z;
    if (d > -1 && d < 5) return true;
  }
  return false;
}

export interface Ground {
  /** The walker's own floor query. */
  floor(p: Vec3, maxStep: number): { y: number; carrier?: unknown; surface?: string } | null;
  terrain(x: number, z: number): number;
  blocked(p: Vec3, r: number): boolean;
  /** Open water according to map data, independent of what the walker has loaded. */
  wet?(x: number, z: number): boolean;
  /** Carriageway or other poor places to stand. */
  poor?(p: Vec3): boolean;
  /** Tree trunks and other obstacles without collision. */
  clutter?(p: Vec3, r: number): boolean;
  /** Inside a building. Unlike `blocked`, ignores railings and seawalls. */
  solid?(p: Vec3): boolean;
  /** Forget cached obstacles before a new survey. */
  reset?(): void;
}

const DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)]);

/** Floor height at (x, z) when a walker can stand and move off comfortably. `decks` also accepts piers built over water. */
export function standable(g: Ground, x: number, z: number, waterY: number, strict = true, decks = false): Vec3 | null {
  const wet = !!g.wet?.(x, z);
  if (wet && !decks) return null;
  const base = g.terrain(x, z);
  if (!Number.isFinite(base)) return null;
  const p = { x, y: base + 0.6, z };
  const f = g.floor(p, 1.0);
  if (!f || f.carrier || f.surface === 'water' || f.y < waterY + 0.3) return null;
  // pontoons float well below the quay-level terrain
  if (Math.abs(f.y - base) > 1.6 && !(wet && f.y < base)) return null;
  p.y = f.y;
  if (wet && f.y > waterY + 4.5) return null;
  if (g.blocked(p, strict ? 0.8 : 0.45)) return null;
  if (strict && g.poor?.(p)) return null;
  const reach = strict ? 1.4 : 0.9;
  let open = 0;
  for (let i = 0; i < 8; i++) {
    const q = { x: x + DIRS[i][0] * reach, y: p.y, z: z + DIRS[i][1] * reach };
    const h = !decks && g.wet?.(q.x, q.z) ? null : g.floor(q, 0.45);
    if (h && !h.carrier && Math.abs(h.y - p.y) < 0.45 && !g.blocked({ x: q.x, y: h.y, z: q.z }, 0.25)) open++;
    else if (i - open >= (strict ? 2 : 3)) return null;
  }
  return open >= (strict ? 6 : 5) ? p : null;
}

/** Nearest standable point to `seed`, searching outward in rings. */
export function findLanding(g: Ground, seed: { x: number; z: number }, waterY: number, maxR = 70, toward?: { x: number; z: number }, decks = false): Vec3 | null {
  const a0 = toward ? Math.atan2(toward.z - seed.z, toward.x - seed.x) : 0;
  for (const strict of [true, false]) {
    const lim = strict ? maxR : Math.min(maxR, 90);
    for (let r = 0; r <= lim; r += r < 12 ? 1.5 : r < 40 ? 3 : 6) {
      const n = r === 0 ? 1 : Math.min(48, Math.max(8, Math.round((r * 6.28) / (r < 12 ? 2 : r < 40 ? 4 : 8))));
      for (let i = 0; i < n; i++) {
        const a = a0 + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * ((Math.PI * 2) / n);
        const p = standable(g, seed.x + Math.cos(a) * r, seed.z + Math.sin(a) * r, waterY, strict, decks);
        if (p) return p;
      }
    }
  }
  return null;
}

/** Walk from `p` toward the berth and stop just inside the edge, where the boat is in view. */
export function toEdge(g: Ground, p: Vec3, berth: { x: number; z: number }, waterY: number, inset = 0.5): Vec3 {
  const l = Math.hypot(berth.x - p.x, berth.z - p.z);
  if (l < 1) return p;
  const dx = (berth.x - p.x) / l, dz = (berth.z - p.z) / l;
  let far = 0, y = p.y;
  for (let d = 0.5; d < Math.min(l, 30); d += 0.5) {
    const q = standable(g, p.x + dx * d, p.z + dz * d, waterY, true, true);
    if (!q || Math.abs(q.y - y) > 0.45 || sunken(q.x, q.z)) break;
    far = d; y = q.y;
  }
  const d = Math.max(0, far - inset);
  return d > 0 ? standable(g, p.x + dx * d, p.z + dz * d, waterY, true, true) ?? p : p;
}

/** Best place to board from: the nearest standable point to the authored landing, drawn up to the water's edge. */
export function berthLanding(g: Ground, seed: { x: number; z: number }, berth: { x: number; z: number }, waterY: number): Vec3 | null {
  const p = findLanding(g, seed, waterY, 70, berth, true);
  return p && toEdge(g, p, berth, waterY);
}

/** Nearest standable shore around a point on the water. */
export function shoreNear(g: Ground, from: { x: number; z: number }, waterY: number, maxR = 110): Vec3 | null {
  if (!g.wet) return null;
  const hits: { x: number; z: number; d: number }[] = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
    for (let d = 4; d <= maxR; d += 3) if (!g.wet(from.x + dx * d, from.z + dz * d)) { hits.push({ x: from.x + dx * (d + 4), z: from.z + dz * (d + 4), d }); break; }
  }
  hits.sort((a, b) => a.d - b.d);
  for (const h of hits.slice(0, 4)) { const p = findLanding(g, h, waterY, 14); if (p) return p; }
  return null;
}

type Spot = Vec3 & { h: number };
export interface Layout {
  stand: Vec3;
  /** View on arrival. */
  heading: number; pitch: number;
  /** Ticket kiosk where there is room, otherwise a slimmer sign. Its front (+Z) faces along h + π. */
  sign: (Spot & { kiosk: boolean }) | null;
  /** Life ring stand at the water's edge. */
  ring: Spot | null;
  wait: Spot[];
}
const head = (dx: number, dz: number) => Math.atan2(-dx, -dz);
/** Half extents of the two kinds of stop furniture. */
export const FOOTPRINT = { kiosk: [1.35, 0.8], sign: [0.5, 0.2], ring: [0.4, 0.15] } as const;

/** Share of the hull, 0..1, visible over the quay edge from an eye at `p`. */
export function hullView(g: Ground, p: Vec3, berth: { x: number; z: number }, h: number, waterY: number) {
  const eye = p.y + 1.62, fx = -Math.sin(h), fz = -Math.cos(h);
  let seen = 0;
  for (const o of [-5, 0, 5]) {
    const tx = berth.x + fx * o, tz = berth.z + fz * o, l = Math.hypot(tx - p.x, tz - p.z) || 1;
    let edge = 0;
    for (let d = 0.5; d < Math.min(l, 24); d += 0.5) {
      const q = { x: p.x + ((tx - p.x) / l) * d, y: p.y, z: p.z + ((tz - p.z) / l) * d };
      const f = g.floor(q, 0.6);
      if (!f || f.surface === 'water' || f.y < p.y - 0.8 || sunken(q.x, q.z)) break;
      if (f.y > p.y + 1.2 || g.blocked({ x: q.x, y: f.y + 1.4, z: q.z }, 0.2)) { edge = l; break; }
      edge = d;
    }
    if (edge >= l - 0.5) continue;
    // Lowest point of the hull the sight line over the edge reaches.
    const low = eye - ((eye - p.y) / Math.max(0.5, edge + 0.4)) * l;
    seen += Math.min(1, Math.max(0, (waterY + 2.4 - Math.max(waterY + 0.3, low)) / 2.1)) / 3;
  }
  return seen;
}

type Fit = { stand: Vec3; sign: Layout['sign']; off: number; cost: number };

/**
 * Arrange a stop near its edge point. The player stands where the hull shows best over the quay edge,
 * with the kiosk or sign inside the same view.
 */
export function layoutStop(...a: Parameters<typeof layoutSteps>): Layout {
  const it = layoutSteps(...a);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
/** The same search in slices. */
export function* layoutSteps(g: Ground, edge: Vec3, berth: { x: number; z: number }, waterY: number, h = 0, fixed = false): Generator<void, Layout> {
  const l = Math.hypot(berth.x - edge.x, berth.z - edge.z) || 1, fx = (berth.x - edge.x) / l, fz = (berth.z - edge.z) / l;
  const ok = (x: number, z: number, strict: boolean, tol = 0.6) => {
    const p = standable(g, x, z, waterY, strict, true);
    return p && Math.abs(p.y - edge.y) < tol && !sunken(x, z) ? p : null;
  };
  const at = (along: number, back: number) => ok(edge.x - fz * along - fx * back, edge.z + fx * along - fz * back, true, 1.5);
  const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  /** Angular extent of the hull seen from p, relative to its centre. */
  const span = (p: Vec3) => {
    const c = head(berth.x - p.x, berth.z - p.z); let lo = 0, hi = 0;
    for (const o of [-7, 7]) for (const w of [-2, 2]) {
      const a = turn(head(berth.x - Math.sin(h) * o + Math.cos(h) * w - p.x, berth.z - Math.cos(h) * o - Math.sin(h) * w - p.z) - c);
      lo = Math.min(lo, a); hi = Math.max(hi, a);
    }
    return [lo, hi];
  };
  const rate = (p: Vec3) => {
    const d = Math.hypot(berth.x - p.x, berth.z - p.z), moved = Math.hypot(p.x - edge.x, p.z - edge.z);
    let trees = 0;
    if (g.clutter) for (let t = 1; t < Math.min(d, 14); t += 1.5) if (g.clutter({ x: p.x + ((berth.x - p.x) * t) / d, y: p.y, z: p.z + ((berth.z - p.z) * t) / d }, 0.8)) trees = 1.5;
    return hullView(g, p, berth, h, waterY) * 3 - Math.abs(d - 15) * 0.06 - moved * 0.025 - trees;
  };
  const cands = sunken(edge.x, edge.z) ? [] : [{ p: edge, r: rate(edge) }];
  if (!fixed) for (const a of [0, 6, -6, 10, -10, 14, -14, 19, -19]) for (const b of [0, 3, 6, -4, -9]) {
    if (!a && !b) continue;
    yield;
    const c = at(a, b) ?? (b ? null : at(a, 1.5));
    if (!c) continue;
    const p = toEdge(g, c, berth, waterY, 0.3);
    cands.push({ p, r: rate(p) });
  }
  if (!cands.length) cands.push({ p: edge, r: 0 });
  cands.sort((p, q) => q.r - p.r);

  const flat = (o: Vec3, x: number, z: number, r: number) => {
    if (sunken(x, z)) return null;
    const f = g.floor({ x, y: o.y, z }, 0.4);
    if (!f || f.carrier || f.surface === 'water' || Math.abs(f.y - o.y) > 0.15) return null;
    const p = { x, y: f.y, z };
    return g.blocked(p, r) || g.poor?.(p) || g.clutter?.(p, r) ? null : p;
  };
  const fits = (o: Vec3, x: number, z: number, hd: number, pts: number[][]) => {
    const c = Math.cos(hd), s = Math.sin(hd);
    return pts.every(([i, j]) => flat(o, x + i * c + j * s, z - i * s + j * c, 0.3));
  };
  const sight = (o: Vec3, x: number, z: number) => [0.3, 0.55, 0.8].every((t) => flat(o, o.x + (x - o.x) * t, o.z + (z - o.z) * t, 0.25));
  const KIOSK = [[-1.6, -1.1], [1.6, -1.1], [-1.6, 1.1], [1.6, 1.1], [0, -1.2], [-1.8, 0], [1.8, 0], [0, 2], [-1.25, 2.7]];
  // On a pier, leave room to walk past either end.
  const DECK = [...KIOSK, [-3.2, 0], [3.2, 0]];
  const SIGN = [[-0.6, 0], [0.6, 0], [0, 0.8], [0, -0.8]];
  function* find(o: Vec3): Generator<void, Fit | null> {
    const toBoat = head(berth.x - o.x, berth.z - o.z), [lo, hi] = span(o);
    let best: Fit | null = null;
    for (const kiosk of [true, false]) for (const extra of [0.04, 0.18, 0.34]) for (const d of kiosk ? [7.5, 9, 6.5] : [5.5, 6.5, 4.5]) for (const s of [1, -1]) {
      if (s > 0) yield;
      const a = (s > 0 ? hi : -lo) + Math.atan((kiosk ? 1.5 : 0.55) / d) + extra + (kiosk ? 0 : 0.06), cost = a + (kiosk ? 0 : 0.5);
      if (a > 1.25 || (best && cost >= best.cost)) continue;
      const b = toBoat + a * s, x = o.x - Math.sin(b) * d, z = o.z - Math.cos(b) * d, p = flat(o, x, z, kiosk ? 1.0 : 0.5);
      // Front (+Z) looks back at the player.
      if (p && sight(o, x, z) && fits(o, x, z, b, kiosk ? (g.wet?.(x, z) ? DECK : KIOSK) : SIGN)) best = { stand: o, sign: { ...p, h: b, kiosk }, off: a * s, cost };
    }
    return best;
  };
  const tried: Vec3[] = [];
  let pick: Fit = { stand: cands[0].p, sign: null, off: 0, cost: 9 }, top = -Infinity;
  for (const c of cands) {
    if (tried.length >= 4) break;
    if (tried.some((q) => Math.hypot(q.x - c.p.x, q.z - c.p.z) < 3)) continue;
    tried.push(c.p);
    const d = Math.hypot(berth.x - c.p.x, berth.z - c.p.z) || 1;
    for (const back of [0, 1.5, 3]) {
      const o = back ? ok(c.p.x - ((berth.x - c.p.x) / d) * back, c.p.z - ((berth.z - c.p.z) / d) * back, true, 1.5) : c.p;
      const f = o && (yield* find(o));
      if (!f) continue;
      const sc = (back ? rate(o!) : c.r) - f.cost * 2.5;
      if (sc > top) { top = sc; pick = f; }
      if (f.cost < 1) break;
    }
    if (pick.cost < 1) break;
  }
  const { stand, sign, off } = pick;
  const m = Math.hypot(berth.x - stand.x, berth.z - stand.z) || 1, toBoat = head(berth.x - stand.x, berth.z - stand.z);
  // Centre the view between the far end of the hull and the outer edge of the sign.
  const [lo, hi] = span(stand), half = sign ? Math.atan((sign.kiosk ? 1.8 : 0.5) / Math.hypot(sign.x - stand.x, sign.z - stand.z)) : 0;
  const mid = !sign ? 0 : off > 0 ? (Math.max(lo, -0.7) + off + half) / 2 : (Math.min(hi, 0.7) + off - half) / 2;
  const heading = toBoat + mid;
  const pitch = Math.max(-0.24, Math.min(-0.08, Math.atan2(waterY + 2.0 - (stand.y + 1.62), m)));

  const clearOf = (p: Vec3, r: number) => !sign || Math.hypot(p.x - sign.x, p.z - sign.z) > r;
  let ring: Spot | null = null;
  const other = off > 0 ? -1 : 1;
  const ux = -Math.sin(h), uz = -Math.cos(h);
  const quay = (stand.x - berth.x) * -uz + (stand.z - berth.z) * ux >= 0 ? 1 : -1;
  const edgeAt = (o: number) => {
    for (let d = 2; d < 22; d += 0.5) {
      const x = berth.x + ux * o - uz * quay * d, z = berth.z + uz * o + ux * quay * d, f = g.floor({ x, y: stand.y, z }, 0.5);
      if (f && f.surface !== 'water' && Math.abs(f.y - stand.y) < 0.3) return d;
    }
    return null;
  };
  // At the water's edge to one side of the player, with the rail parallel to the quay.
  const here = (stand.x - berth.x) * ux + (stand.z - berth.z) * uz;
  search: for (const k of [6, 8, 4.5, 11, 14, 17]) for (const s of [1, -1]) {
    yield;
    const o = here + k * s, d = edgeAt(o), d2 = d && edgeAt(o + 2);
    if (!d || !d2 || Math.abs(d - d2) > 1.5) continue;
    const P = (a: number, b: number) => [berth.x + ux * a - uz * quay * b, berth.z + uz * a + ux * quay * b];
    let [x, z] = P(o, d + 1.2);
    for (let i = 1.2; i < 3.6 && !flat(stand, x, z, 0.6); i += 0.4) [x, z] = P(o, d + i + 0.4);
    const [x0, z0] = P(o, d), [x1, z1] = P(o + 2, d2);
    // +Z of the stand faces inland.
    let rh = head(x1 - x0, z1 - z0) + Math.PI / 2;
    if (Math.sin(rh) * -uz * quay + Math.cos(rh) * ux * quay < 0) rh += Math.PI;
    const p = flat(stand, x, z, 0.4), far = Math.hypot(x - stand.x, z - stand.z), b = head(x - stand.x, z - stand.z), rel = turn(b - toBoat);
    if (!p || far < 3.5 || far > 22 || (rel > lo * 0.4 && rel < hi * 0.4)) continue;
    if (clearOf(p, sign?.kiosk ? 3.4 : 2.2) && (far > 9 || Math.abs(turn(b - (toBoat + off))) > (sign?.kiosk ? 0.35 : 0.25)) && fits(stand, x, z, rh, [[-0.9, 0], [0.6, 0], [0, 0.9]])) { ring = { ...p, h: rh }; break search; }
  }
  const wait: Layout['wait'] = [];
  const spots: [number, number][] = [];
  if (sign?.kiosk) spots.push([sign.x + Math.sin(sign.h) * 1.6 - Math.cos(sign.h) * 0.6, sign.z + Math.cos(sign.h) * 1.6 + Math.sin(sign.h) * 0.6]);
  for (const [a, d] of [[1.4, 5], [-1.5, 6], [1.9, 4.5], [-1.2, 9], [2.4, 5], [1.1, 8]]) { const b = heading + a * other; spots.push([stand.x - Math.sin(b) * d, stand.z - Math.cos(b) * d]); }
  for (const [i, [x, z]] of spots.entries()) {
    if (wait.length >= 3) break;
    const p = ok(x, z, false, 2);
    if (!p || Math.abs(p.y - stand.y) > 0.5 || (ring && Math.hypot(p.x - ring.x, p.z - ring.z) < 2.5)) continue;
    if (i === 0 && sign?.kiosk) wait.push({ ...p, h: sign.h });
    else if (clearOf(p, 2.6)) wait.push({ ...p, h: head(berth.x - p.x, berth.z - p.z) });
  }
  return { stand, heading, pitch, sign, ring, wait };
}
