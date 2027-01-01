/** Parties and uneven gatherings for indoor groups placed through the service. */
import type { Rng } from '../../../core/rng';
import type { WalkSpace } from '../../../explore/api';
import type { CrowdGroup, CrowdPath, CrowdSpot } from '../api';
import { CLIP } from '../shared/contract';
import { bounds, clamp, hash01, headingOf, wrap } from './geom';
import { AT, Edge, K_WALK } from './network';
import { MIX, S } from './profiles';

type V3 = { x: number; y: number; z: number };
export type SpacesAt = (p: V3) => WalkSpace[];

interface Around { staff: string; ahead: number; diners: string; aisle: number }
interface Tuning {
  /** Multiplies the requested count. */
  scale?: number;
  /** Share of the group that walks. */
  movers?: number;
  /** How strongly people bunch up, 0..1. */
  bunch?: number;
  /** Customers also wait `ahead` metres in front of staff of a neighbouring group, and visitors pause beside its diners. */
  around?: Around;
  /** Spacing of the two places on the venue's benches, whose collision shows which side is free. */
  bench?: number;
  /** Overrides how often people of this group come in company. */
  sociable?: number;
  /** Diners thin out and eat alone where few counters of this staff group are near. */
  counters?: string;
  /** Join paths that meet end to end, so walkers carry on through the junction. */
  join?: boolean;
  /** Number of larger, loose tour groups walking the longest path. */
  tours?: number;
  /** Spread waiting commuters evenly along both sides of a platform. */
  platform?: boolean;
}
/** Corrections for venues whose shipped counts fall short of their photos. */
const TUNING: [RegExp, Tuning][] = [
  [/^interiors:maxwell-diners$/, { scale: 0.86, bunch: 0.7, counters: 'interiors:maxwell-staff' }],
  [/^interiors:maxwell-walk$/, { scale: 3.4, movers: 0.55, bunch: 0.4, sociable: 0.45, around: { staff: 'interiors:maxwell-staff', ahead: 1.75, diners: 'interiors:maxwell-diners', aisle: 0.7 } }],
  [/^interiors:flower-dome-baobabs/, { scale: 1.4, movers: 0.6, bunch: 0.8, bench: 0.9, tours: 2 }],
  [/^interiors:flower-dome-/, { scale: 1.25, movers: 0.55, bunch: 0.6, bench: 0.9, join: true }],
  [/^transit:[^:]+:(upper|lower)$/, { platform: true, bunch: 0 }],
  [/^interiors:the-shoppes-/, { bunch: 0.4, sociable: 0.45 }],
];
const NONE: Tuning = {};
const tuningOf = (def: CrowdGroup): Tuning => (def.fixedCount || def.parent ? NONE : TUNING.find(([re]) => re.test(def.id))?.[1] ?? NONE);

/** Whether people of this group arrive and walk in company. */
export const sociable = (def: CrowdGroup, style: number) =>
  !!def.indoor && !def.parent && !def.fixedCount && !def.inRaces && style !== S.staff && style !== S.worship && style !== S.spectator && style !== S.jogger;

/** Floor and wall queries limited to the spaces a venue contributed. */
export class Room {
  private p: V3 = { x: 0, y: 0, z: 0 };
  constructor(readonly spaces: WalkSpace[]) {}
  floor(x: number, y: number, z: number, step = 0.4): number {
    const p = this.p; p.x = x; p.y = y; p.z = z;
    let best = NaN;
    for (const s of this.spaces) { const f = s.groundAt(p, step); if (f && !f.carrier && !f.flow && f.y <= y + step + 1e-3 && !(f.y <= best)) best = f.y; }
    return best;
  }
  wall(x: number, y: number, z: number, r: number) {
    const p = this.p; p.x = x; p.y = y; p.z = z;
    for (const s of this.spaces) { const w = s.wallAt?.(p, r, 1.6); if (w && w.depth > 0.01) return true; }
    return false;
  }
  free(x: number, y: number, z: number, r = 0.25, tol = 0.2) { return Math.abs(this.floor(x, y, z) - y) < tol && !this.wall(x, y, z, r); }
}

function roomFor(def: CrowdGroup, at: SpacesAt | null): Room | null {
  if (!at || def.parent) return null;
  const probes: V3[] = [];
  for (const s of def.spots ?? []) if (s?.pos) probes.push(s.pos);
  for (const q of def.paths ?? []) for (const v of q?.points ?? []) probes.push(v);
  for (const a of def.areas ?? []) if (a?.ring?.length) { const b = bounds(a.ring); probes.push({ x: (b.minX + b.maxX) / 2, y: a.y, z: (b.minZ + b.maxZ) / 2 }); }
  const found = new Set<WalkSpace>(), step = Math.max(1, Math.floor(probes.length / 24));
  for (let i = 0; i < probes.length; i += step) for (const s of at(probes[i])) if (!s.carriers?.length) found.add(s);
  return found.size ? new Room([...found]) : null;
}

export interface Company {
  social: boolean; scale: number; movers: number | undefined; bunch: number; room: Room | null; group: number; bench: number; aisle: number;
  /** Replaces the authored spots or paths. */
  spots?: readonly CrowdSpot[]; paths?: readonly CrowdPath[];
  /** How busy the surroundings of a point are, 0..1. */
  busy?: (x: number, z: number) => number;
  tours: number; platform: boolean;
}
/** The group whose arrival should rebuild `id`, because `id` is laid out around it. */
export const laidAround = (id: string, other: string) => TUNING.some(([re, t]) => re.test(id) && t.counters === other);

/** What a newly placed group needs to gather in parties and make way for the player. */
export function companyFor(def: CrowdGroup, style: number, at: SpacesAt | null, find: (id: string, all?: boolean) => CrowdGroup | undefined): Company {
  let t = tuningOf(def);
  const social = sociable(def, style);
  // Corrections laid out around counters lapse when the venue no longer has that group.
  const needs = t.counters ?? t.around?.staff;
  if (needs && !find(needs, true)) t = { bunch: t.bunch, sociable: t.sociable };
  let room: Room | null = null, spots: CrowdSpot[] | undefined, paths: CrowdPath[] | undefined, busy: Company['busy'];
  try {
    if (!def.inRaces) room = roomFor(def, at);
    const counters = t.counters ?? t.around?.staff;
    if (counters) busy = busyness(find(counters, true));
    if (t.around && room) {
      const A = aroundSpots(def, t.around, room, find, busy);
      if (A) { spots = A.spots; paths = A.paths; }
    }
    if (t.join && def.paths) paths = joinPaths(def.paths);
  } catch (err) { console.warn('[crowds] room skipped', err); }
  return {
    social, scale: t.scale ?? 1, movers: t.movers, bunch: t.bunch ?? (MIX[style].group < 0.3 ? 0.3 : 0.55), room,
    group: t.sociable ?? MIX[style].group, bench: t.bench ?? 0, aisle: room ? t.around?.aisle ?? 0 : 0,
    spots, paths, busy, tours: t.tours ?? 0, platform: !!t.platform,
  };
}

/** Smooth value noise in 0..1. */
export function patch(seed: number, x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const h = (p: number, q: number) => hash01(seed + Math.imul(p, 73856093) + Math.imul(q, 19349663));
  return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
}

/** Size of a party, leader included. For tourists about four in five people come with someone. */
export function partySize(rng: Rng, g: number, max = 4) {
  if (!rng.chance(Math.min(0.7, g * 0.85))) return 1;
  const r = rng.next();
  return Math.min(max, r < 0.55 ? 2 : r < 0.82 ? 3 : 4);
}

export interface Member { x: number; y: number; z: number; h: number; clip: number; seat: number; style: number; seed: number; pinned: boolean; k: number; clan: number }

const sat = (c: number) => c === CLIP.sit || c === CLIP.eat || c === CLIP.drink || c === CLIP.sitphone;
const loose = (c: number) => c === CLIP.stand || c === CLIP.look || c === CLIP.photo || c === CLIP.selfie || c === CLIP.phone || c === CLIP.browse || c === CLIP.wait || c === CLIP.talk || c === CLIP.watch;
const fx = (h: number) => -Math.sin(h), fz = (h: number) => -Math.cos(h);
const d2 = (a: { x: number; z: number }, b: { x: number; z: number }) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

class Near<T extends { x: number; z: number }> {
  private m = new Map<number, T[]>();
  add(p: T) { const k = Math.floor(p.x / 4) * 65536 + Math.floor(p.z / 4), l = this.m.get(k); if (l) l.push(p); else this.m.set(k, [p]); }
  around(x: number, z: number, r: number) {
    const out: T[] = [];
    for (let i = Math.floor((x - r) / 4); i <= Math.floor((x + r) / 4); i++) for (let j = Math.floor((z - r) / 4); j <= Math.floor((z + r) / 4); j++) {
      const l = this.m.get(i * 65536 + j);
      if (l) for (const p of l) if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) out.push(p);
    }
    return out;
  }
}

/** Centre of the table two diners face, when their gazes cross. */
function tableOf(a: Member, b: Member): [number, number, number] | null {
  const ax = fx(a.h), az = fz(a.h), bx = fx(b.h), bz = fz(b.h), den = ax * bz - az * bx;
  const rx = b.x - a.x, rz = b.z - a.z;
  if (Math.abs(den) < 0.35) {
    if (ax * bx + az * bz > 0) return null;
    const L = Math.hypot(rx, rz);
    return (rx * ax + rz * az) / L > 0.9 && L < 2.4 ? [(a.x + b.x) / 2, (a.z + b.z) / 2, L / 2] : null;
  }
  const t = (rx * bz - rz * bx) / den, u = (rx * az - rz * ax) / den;
  return t > 0.35 && u > 0.35 && t < 1.4 && u < 1.4 && Math.abs(t - u) < 0.35 ? [a.x + ax * t, a.z + az * t, (t + u) / 2] : null;
}

/**
 * Orders spots so that companions arrive together and some stretches fill before others.
 * `make` creates an extra member. Returns the new order.
 */
export function gather<T extends Member>(def: CrowdGroup, style: number, list: T[], edges: Edge[], co: Company, rng: Rng, make: (o: Partial<Member>) => T): T[] {
  const { bunch, room } = co, seed = rng.u32() & 0xffff;
  const near = new Near<T>();
  for (const p of list) near.add(p);
  const taken = new Set<T>();
  const parties: { m: T[]; key: number }[] = [];
  const friendly = MIX[style].group >= 0.4;
  const extra = def.owner === 'interiors' && MIX[style].group >= 0.55 && !!def.paths?.length;
  const walks = edges.filter((e) => e.kind === K_WALK);
  /** Whether someone standing at (x, z) would block the middle of a walkway. */
  const blocks = (x: number, y: number, z: number, r = 0.95) => {
    if (!co.bench) return false;
    for (const e of walks) { e.project(x, z, 0, e.n); if (AT.d < r && Math.abs(e.y[AT.i] - y) < 1) return true; }
    return false;
  };

  /** Open floor for an added companion, as a height or NaN. */
  const open = (x: number, y: number, z: number, from: T) => {
    for (const o of near.around(x, z, 1.2)) if (Math.abs(o.y - y) < 1.5 && (o.x - x) ** 2 + (o.z - z) ** 2 < (sat(o.clip) ? 1.15 : 0.68) ** 2) return NaN;
    if (blocks(x, y, z)) return NaN;
    if (room) {
      const f = room.floor(x, y, z, 0.3);
      return Math.abs(f - y) < 0.2 && !room.wall(x, f, z, 0.3) && (sat(from.clip) || !room.wall((x + from.x) / 2, f, (z + from.z) / 2, 0.15)) ? f : NaN;
    }
    for (const e of walks) {
      e.project(x, z, 0, e.n);
      if (AT.d > 6 || AT.s < 0 || AT.s > e.len) continue;
      const lat = AT.lat; e.at(AT.s, 0, AT.i);
      if (Math.abs(AT.y - y) < 0.3 && lat < AT.wl + 0.2 && lat > -AT.wr - 0.2) return AT.y;
    }
    return NaN;
  };
  /** Put one companion at the first free offset (forward, sideways) from p. */
  const join = (m: T[], p: T, offs: number[][], s0: number, face: (x: number, z: number) => number, clip: number) => {
    const F = fx(p.h), G = fz(p.h);
    for (const [f, l] of offs) {
      const side = l * s0, x = p.x + F * f + G * side, z = p.z + G * f - F * side, y = open(x, p.y, z, p);
      if (y !== y) continue;
      const q = make({ x, y, z, h: wrap(face(x, z)), clip, style: p.style, seat: 0.45 });
      m.push(q); near.add(q); taken.add(q);
      return;
    }
  };

  // Two people authored on one spot: only one of them stands there.
  for (const p of list) {
    if (p.pinned || taken.has(p) || sat(p.clip)) continue;
    for (const o of near.around(p.x, p.z, 0.55)) if (o !== p && !o.pinned && !sat(o.clip) && Math.abs(o.y - p.y) < 1) taken.add(o);
  }
  if (co.platform) return spread(list.filter((p) => !taken.has(p)), rng);

  // Queues first, so they stay whole and fill from the front.
  for (const p of list) {
    if (p.clip !== CLIP.queue || p.pinned || taken.has(p)) continue;
    const m = [p]; taken.add(p);
    for (let i = 0; i < m.length && m.length < 8; i++) for (const o of near.around(m[i].x, m[i].z, 1.3)) if (!taken.has(o) && !o.pinned && o.clip === CLIP.queue && Math.abs(o.y - p.y) < 0.5) { taken.add(o); m.push(o); }
    // Whoever the others face stands in front.
    const lead = (q: T) => m.reduce((t, o) => t + (q.x - o.x) * fx(o.h) + (q.z - o.z) * fz(o.h), 0);
    if (m.length > 1) m.sort((a, b) => lead(b) - lead(a));
    if (co.busy) parties.push({ m, key: rng.next() * 0.6 + (1 - co.busy(p.x, p.z)) * 0.9 - (m.length > 1 ? 0.3 : 0) });
    else parties.push({ m, key: rng.next() * 0.9 - (m.length > 3 ? 0.4 : 0.05) });
  }

  const order = list.filter((p) => !taken.has(p)).map((p) => ({ p, r: rng.next() })).sort((a, b) => a.r - b.r);
  for (const { p, r } of order) {
    if (taken.has(p)) continue;
    taken.add(p);
    const m = [p], seated = sat(p.clip);
    let table: [number, number, number] | null = null;
    if (!p.pinned && (seated || loose(p.clip))) {
      const cap = !friendly ? (rng.chance(0.25) ? 2 : 1) : seated ? 5 : rng.chance(0.7) ? 3 : 4;
      const cand = cap > 1 ? near.around(p.x, p.z, seated ? 2.1 : 2.6).filter((o) => !taken.has(o) && !o.pinned && Math.abs(o.y - p.y) < 0.5).sort((a, b) => d2(a, p) - d2(b, p)) : [];
      for (const o of cand) {
        if (m.length >= cap) break;
        if (seated) {
          if (!sat(o.clip)) continue;
          const t = tableOf(p, o);
          if (table ? Math.hypot(o.x + fx(o.h) * table[2] - table[0], o.z + fz(o.h) * table[2] - table[1]) > 0.4 : !t && (d2(o, p) > 1.7 || Math.abs(wrap(o.h - p.h)) > 0.5)) continue;
          table ??= t;
        } else {
          if (!loose(o.clip)) continue;
          const facing = Math.abs(wrap(headingOf(o.x - p.x, o.z - p.z) - p.h)) < 0.8;
          if (!facing && Math.abs(wrap(o.h - p.h)) > 1.2) continue;
        }
        taken.add(o); m.push(o);
      }
      if (co.bench && room && seated && !table && m.length === 1 && rng.chance(0.85)) {
        // The free half of the bench is the side where its collision continues.
        const G = fz(p.h), F = fx(p.h), solid = (l: number) => room.wall(p.x + G * l, p.y, p.z - F * l, 0.02);
        const sg = solid(co.bench) && !solid(-co.bench) ? 1 : solid(-co.bench) && !solid(co.bench) ? -1 : 0;
        const bx = p.x + G * sg * co.bench, bz = p.z - F * sg * co.bench;
        if (sg && !near.around(bx, bz, 0.6).some((o) => Math.abs(o.y - p.y) < 1)) {
          const q = make({ x: bx, y: p.y, z: bz, h: p.h, clip: CLIP.sit, style: p.style, seat: p.seat });
          m.push(q); near.add(q); taken.add(q);
        }
      }
      if (extra && !table) {
        const s0 = rng.chance(0.5) ? 1 : -1, toward = (x: number, z: number) => headingOf(p.x - x, p.z - z) + rng.range(-0.25, 0.25);
        if (seated && (co.bench ? rng.chance(0.3) : false)) {
          // Friends standing in front of the bench.
          const n = rng.chance(0.3) ? 2 : 1;
          for (let q = 0; q < n; q++) join(m, p, [[1.25, 0.6], [1.3, -0.6], [1.2, 1.0], [1.5, 0]], q ? -s0 : s0, toward, q ? CLIP.stand : CLIP.talk);
        } else if (!seated && m.length <= 2) {
          const n = m.length === 2 ? (rng.chance(0.35) ? 3 : 2) : partySize(rng, co.group, 4);
          const chat = p.clip === CLIP.talk || (p.clip !== CLIP.photo && p.clip !== CLIP.browse && rng.chance(0.3)), h0 = p.h;
          for (let q = m.length; q < n; q++) {
            const sg = q % 2 ? s0 : -s0;
            const j = rng.range(0, 0.35);
            if (chat) join(m, p, [[-0.45 - j, 0.8 + j], [-0.9 - j, 0.35], [-0.45, -0.8 - j], [0.3, 0.95], [-0.5, 0.8]], sg, toward, q === 1 ? CLIP.talk : rng.pick([CLIP.stand, CLIP.look, CLIP.phone]));
            // A third companion stands a step behind the pair.
            else join(m, p, q > 1 ? [[-0.95 - j, 0.3], [-1.0 - j, -0.5], [-0.7, 1.2], [-0.5, -0.9]] : [[-0.15 - j, 0.8], [-0.2 - j, -0.8], [-0.8, 0.45], [-0.85, -0.4]], sg, () => h0 + rng.range(-0.6, 0.6), rng.pick([CLIP.look, CLIP.stand, CLIP.watch, p.clip === CLIP.photo ? CLIP.stand : CLIP.phone]));
          }
          if (chat && m.length > 1 && p.clip !== CLIP.talk) { p.h = headingOf(m[1].x - p.x, m[1].z - p.z); p.clip = CLIP.stand; }
        }
      }
      for (const q of m) {
        if (q.clip === CLIP.talk && m.length === 1) q.clip = CLIP.wait;
        // Companions never stand exactly square.
        if (!seated && q.clip !== CLIP.talk) q.h = wrap(q.h + rng.range(-0.2, 0.2));
        else if (seated && m.length > 1) q.h = wrap(q.h + rng.range(-0.12, 0.12));
      }
    }
    const wave = patch(seed, p.x / 10, p.z / 10);
    let key = r * (1 - bunch * 0.65) + wave * bunch * 0.65 - (m.length > 1 ? 0.1 * bunch : 0) - (co.bench && seated ? 0.4 : 0);
    if (!seated && !p.pinned && blocks(p.x, p.y, p.z, 0.8)) key += 0.8;
    if (co.busy) {
      const b = co.busy(p.x, p.z);
      if (seated) {
        // Quiet stretches keep more tables empty and seat more diners alone.
        key = r * 0.6 + wave * 0.3 + (1 - b) * 0.45 - (b > 0.5 ? 0.08 * (m.length - 1) : 0);
        if (b < 0.4 && m.length > 1) {
          const keep = rng.chance(0.6) ? 1 : 2;
          if (m.length > keep) parties.push({ m: m.splice(keep), key: key + 2 });
        }
        parties.push({ m, key });
        continue;
      }
      key += (1 - b) * 0.9 + 0.25;
    }
    // Now and then a table is only half taken.
    if (seated && table && m.length > 2 && rng.chance(0.15)) parties.push({ m: m.splice(m.length - 1 - (m.length > 3 ? 1 : 0)), key: key + 0.6 });
    parties.push({ m, key });
  }
  parties.sort((a, b) => (a.m[0].pinned !== b.m[0].pinned ? (a.m[0].pinned ? -1 : 1) : a.key - b.key));
  const out: T[] = [];
  parties.forEach(({ m }, c) => m.forEach((p, k) => { p.k = k; p.clan = c + 1; out.push(p); }));
  return out;
}

/** Orders commuters so that any number of them is spread along both sides of a platform. */
function spread<T extends Member>(list: T[], rng: Rng): T[] {
  const left = list.filter((p) => !p.pinned), out = list.filter((p) => p.pinned);
  const gap = left.map(() => 40 + rng.next() * 4);
  const ref = left.find((p) => !sat(p.clip)), face = left.map((p) => (!ref || sat(p.clip) ? 0 : fx(p.h) * fx(ref.h) + fz(p.h) * fz(ref.h) > 0 ? 1 : -1));
  let turn = rng.chance(0.5) ? 1 : -1, clan = 0;
  for (const p of out) { p.k = 0; p.clan = ++clan; }
  const used = left.map(() => false);
  for (let n = 0; n < left.length; n++) {
    let b = -1, top = -Infinity;
    for (let i = 0; i < left.length; i++) {
      if (used[i]) continue;
      const v = gap[i] + (face[i] === turn ? 6 : 0) + (face[i] === 0 ? -8 : 0);
      if (v > top) { top = v; b = i; }
    }
    used[b] = true; turn = -turn;
    const p = left[b]; p.k = 0; p.clan = ++clan; out.push(p);
    for (let i = 0; i < left.length; i++) if (!used[i]) gap[i] = Math.min(gap[i], Math.sqrt(d2(p, left[i])) + (face[i] !== face[b] ? 5 : 0) + rng.next() * 1.5);
  }
  return out;
}

/** Joins wide two-way paths that meet end to end. */
function joinPaths(paths: readonly CrowdPath[]): CrowdPath[] {
  const out = paths.filter((p) => p?.points?.length > 1).map((p) => ({ ...p }));
  const ok = (p: CrowdPath) => (p.kind ?? 'walk') === 'walk' && p.both && !p.loop && (p.width ?? 2) >= 3;
  const meet = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z) < 1.5 && Math.abs(a.y - b.y) < 0.5;
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const a = out[i], b = out[j];
    if (!ok(a) || !ok(b) || !meet(a.points[a.points.length - 1], b.points[0])) continue;
    const len = (p: CrowdPath) => p.points.reduce((t, v, k) => t + (k ? Math.hypot(v.x - p.points[k - 1].x, v.z - p.points[k - 1].z) : 0), 0);
    const w = Math.min(a.width!, b.width!);
    // The joined way draws a little more than its share, as the main way through.
    out[i] = { ...a, points: [...a.points, ...b.points.slice(1)], width: w, weight: (len(a) + len(b)) * clamp(w / 2, 0.6, 3) * 1.1 };
    out.splice(j, 1); j = i;
  }
  return out;
}

/** How busy each part of a food hall is, judged by how many counters surround it. */
function busyness(staff: CrowdGroup | undefined) {
  const C = (staff?.spots ?? []).filter((s) => s?.pos).map((s) => s.pos);
  if (C.length < 8) return undefined;
  const raw = (x: number, z: number) => { let t = 0; for (const c of C) t += Math.max(0, 1 - Math.hypot(c.x - x, c.z - z) / 16); return t; };
  const v = C.map((c) => raw(c.x, c.z)).sort((a, b) => a - b), lo = v[Math.floor(v.length * 0.1)], hi = v[Math.floor(v.length * 0.6)];
  return (x: number, z: number) => clamp((raw(x, z) - lo * 0.85) / Math.max(0.5, hi - lo * 0.85), 0, 1);
}

/** Short queues facing the counters of a neighbouring group, and a few visitors pausing beside its diners. */
function aroundSpots(def: CrowdGroup, c: Around, room: Room, find: (id: string, all?: boolean) => CrowdGroup | undefined, busy?: (x: number, z: number) => number): { spots: CrowdSpot[]; paths: CrowdPath[] } | null {
  const out: CrowdSpot[] = [], near = new Near<{ x: number; z: number; r: number }>();
  const diners = (find(c.diners)?.spots ?? []).filter((s) => s?.pos), staff = (find(c.staff)?.spots ?? []).filter((s) => s?.pos && s.pose === 'work');
  if (!staff.length) return null;
  const src = (def.paths ?? []).filter((q) => q?.points?.length > 1);
  const lines = src.map((q) => new Edge(q.points.flatMap((v) => [v.x, v.y, v.z]), 0));
  /** Distance to the nearest walking line. */
  const off = (x: number, z: number) => { let d = 9; for (const l of lines) d = Math.min(d, l.project(x, z, 0, l.n).d); return d; };
  for (const s of diners) near.add({ x: s.pos.x, z: s.pos.z, r: 0.72 });
  const free = (x: number, y: number, z: number, clear = 0) => !near.around(x, z, 4).some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < o.r * o.r) && !(clear && off(x, z) < clear) && room.free(x, y, z, 0.22);
  const put = (x: number, y: number, z: number, h: number, pose: string, keep = 0.66, clear = 0) => {
    if (!free(x, y, z, clear)) return false;
    out.push({ pos: { x, y, z }, heading: wrap(h), pose });
    near.add({ x, z, r: keep });
    return true;
  };
  /** How far out from (x, z) along heading h the floor stays open. */
  const seats = new Near<{ x: number; z: number }>();
  for (const s of find(c.diners, true)?.spots ?? []) if (s?.pos) seats.add({ x: s.pos.x, z: s.pos.z });
  const depth = (x: number, y: number, z: number, h: number) => {
    let d = 0;
    while (d < 1.5) {
      const qx = x + fx(h) * (d + 0.1), qz = z + fz(h) * (d + 0.1);
      if (!room.free(qx, y, qz, 0.26) || seats.around(qx, qz, 0.85).length) break;
      d += 0.1;
    }
    return d;
  };
  const authored = (def.spots ?? []).filter((s) => s?.pos);
  const heads: { x: number; z: number }[] = [];
  // Popular counters, which the venue gave long queues, come first.
  const ranked = staff.map((s, i) => ({ s, i, pop: authored.filter((q) => d2(q.pos, s.pos) < 16).length })).sort((a, b) => b.pop - a.pop || a.i - b.i);
  for (const { s, i, pop } of ranked) {
    const h = s.heading || 0, y = s.pos.y, b = busy ? busy(s.pos.x, s.pos.z) : 1;
    if (pop < 3 && hash01(i * 977 + 13) > 0.35 + 0.6 * b) continue;
    let a = c.ahead;
    while (a < c.ahead + 0.8 && !room.free(s.pos.x + fx(h) * a, y, s.pos.z + fz(h) * a, 0.22)) a += 0.05;
    const x = s.pos.x + fx(h) * a, z = s.pos.z + fz(h) * a;
    if (heads.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 4.5 * 4.5) || depth(x, y, z, h) < 0.7) continue;
    if (!put(x, y, z, h + Math.PI + (hash01(i * 5) - 0.5) * 0.3, 'queue')) continue;
    heads.push({ x, z });
    const n = pop >= 3 ? 4 : 1 + Math.floor(hash01(i * 31 + 5) * (1.4 + b * 1.4)), sg0 = hash01(i * 7) < 0.5 ? 1 : -1;
    let px = x, pz = z, sg = sg0, side = 0;
    for (let k = 1; k < n; k++) {
      let done = false;
      for (const t of k === 1 ? [sg0, -sg0] : [sg]) {
        for (const [o, l] of [[0.62, 0.36], [0.5, 0.5], [0.35, 0.62], [0.15, 0.7], [0, 0.72], [-0.1, 0.72]]) {
          const qx = px + fx(h) * o + fz(h) * l * t, qz = pz + fz(h) * o - fx(h) * l * t;
          const back = (qx - x) * fx(h) + (qz - z) * fz(h);
          // Leave a way past behind the queue.
          if (back > 0.75 || depth(qx, y, qz, h) < 0.8) continue;
          // Everyone faces the counter, turned a little toward the one in front.
          const face = h + Math.PI, lean = clamp(wrap(headingOf(x - qx, z - qz) - face), -0.5, 0.5);
          if (put(qx, y, qz, face + lean * 0.6 + (hash01(i + k) - 0.5) * 0.3, 'queue')) { px = qx; pz = qz; sg = t; side += l; done = true; break; }
        }
        if (done) break;
      }
      if (!done || side > 2.5) break;
    }
  }
  // A few visitors stop beside a diner and face them.
  diners.forEach((s, i) => {
    if (hash01(i * 613 + 7) > 0.3 * (busy ? 0.3 + busy(s.pos.x, s.pos.z) : 1)) return;
    for (const o of [0.9, -0.9, 0.5, -0.5]) {
      const a = (s.heading || 0) + o, x = s.pos.x - fx(a) * 0.8, z = s.pos.z - fz(a) * 0.8;
      if (!put(x, s.pos.y, z, headingOf(s.pos.x - x, s.pos.z - z), i & 1 ? 'talk' : 'stand', 0.7, 0.8)) continue;
      near.add({ x, z, r: 5 });
      break;
    }
  });
  // Busier aisles carry more walkers.
  const paths = src.map((q, k) => {
    const l = lines[k];
    let b = 0;
    for (let t = 0; t < 8; t++) { l.at(((t + 0.5) / 8) * l.len); b += (busy ? busy(AT.x, AT.z) : 1) / 8; }
    return { ...q, weight: l.len * (0.35 + 1.3 * b) };
  });
  return { spots: out, paths };
}

/** Standing people that walkers of fitted lanes keep clear of. */
export class Bystanders {
  private near = new Near<{ x: number; y: number; z: number }>();
  add(p: { x: number; y: number; z: number }) { this.near.add(p); }
  hit(x: number, y: number, z: number, r = 0.62) { for (const o of this.near.around(x, z, r)) if (Math.abs(o.y - y) < 1.5) return true; return false; }
}

/**
 * Fits a walking lane to the open floor along a path: it reaches up to `half` metres either side and
 * shifts aside where seats or standing people take up part of it.
 */
export function fitLane(src: Edge, half: number, room: Room, taken: (x: number, y: number, z: number) => boolean): Edge {
  if (src.kind !== K_WALK) return src;
  const flat: number[] = [];
  for (let i = 0; i < src.n; i++) flat.push(src.x[i], src.y[i], src.z[i]);
  const e = new Edge(flat, 0, src.loop, 0.8), n = e.n, reach = half + 1.2, step = 0.15, K = Math.round(reach / step);
  let known = 0;
  const lo = new Float32Array(n), hi = new Float32Array(n), mid = new Float32Array(n), nx = new Float32Array(n), nz = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = i > 0 ? i - 1 : e.loop ? n - 2 : 0, b = i < n - 1 ? i : e.loop ? 0 : n - 1;
    const tx = e.tx[a] + e.tx[b], tz = e.tz[a] + e.tz[b], l = Math.hypot(tx, tz) || 1;
    nx[i] = tz / l; nz[i] = -tx / l;
    const ok = (k: number) => { const x = e.x[i] + nx[i] * k * step, z = e.z[i] + nz[i] * k * step; return !taken(x, e.y[i], z) && room.free(x, e.y[i], z, 0.26, 0.3); };
    let c = NaN;
    const prev = i ? Math.round(mid[i - 1] / step) : 0;
    for (let d = 0; d <= 5 && c !== c; d++) for (const k of [prev + d, prev - d]) if (Math.abs(k) <= 8 && ok(k)) { c = k; break; }
    for (let d = 0; d <= 8 && c !== c; d++) for (const k of [d, -d]) if (ok(k)) { c = k; break; }
    if (c !== c) { lo[i] = hi[i] = mid[i] = prev * step; continue; }
    known++;
    let u = c, v = c;
    while (u < K && ok(u + 1)) u++;
    while (v > -K && ok(v - 1)) v--;
    hi[i] = u * step; lo[i] = v * step;
    // Stay on the authored line while it leaves room to pass on both sides.
    const want = Math.min(half, (hi[i] - lo[i]) / 2);
    mid[i] = Math.min(hi[i] - want, Math.max(lo[i] + want, 0));
  }
  // Where the venue's floor data does not cover the path, keep it as authored.
  if (known < n * 0.6) return src;
  const at = (i: number) => (e.loop ? ((i % (n - 1)) + n - 1) % (n - 1) : Math.min(n - 1, Math.max(0, i)));
  let sm = mid;
  for (let pass = 0; pass < 3; pass++) {
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) o[i] = Math.min(hi[i], Math.max(lo[i], (sm[at(i - 1)] + 2 * sm[i] + sm[at(i + 1)]) / 4));
    sm = o;
  }
  const bent: number[] = [];
  for (let i = 0; i < n; i++) bent.push(e.x[i] + nx[i] * sm[i], e.y[i], e.z[i] + nz[i] * sm[i]);
  const out = new Edge(bent, 0, src.loop, 5);
  if (out.n !== n) return src;
  Object.assign(out, { kind: src.kind, both: src.both, recycle: src.recycle, speed: src.speed, weight: src.weight, authored: true });
  for (let i = 0; i < n; i++) {
    let l = half, r = half;
    for (let d = -1; d <= 1; d++) { const j = at(i + d); l = Math.min(l, hi[j] - sm[i]); r = Math.min(r, sm[i] - lo[j]); }
    out.wl[i] = Math.max(0, l); out.wr[i] = Math.max(0, r);
  }
  return out;
}

/** Where along a path the q-th party starts. Parties bunch into knots, spread loosely over the whole way. */
export function startAlong(rng: Rng, len: number, seed: number, bunch: number, q = 0) {
  let u = (q * 0.6180339887 + hash01(seed) + (rng.next() - 0.5) * 0.16 + 1) % 1;
  for (let t = 0; t < 2; t++) {
    const v = patch(seed, (u * len) / 14, 0.5);
    if (rng.next() < 1 - bunch + bunch * 1.8 * v * v) break;
    u = (u + (rng.next() - 0.5) * Math.min(0.5, 16 / len) + 1) % 1;
  }
  const pad = Math.min(2.5, len / 4);
  return pad + u * (len - 2 * pad);
}
