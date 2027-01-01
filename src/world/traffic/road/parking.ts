/** Kerbside parking on minor streets. Layout is derived from the road widths; occupancy is deterministic. */
import { hashString, Rng } from '../../../core/rng';
import { CLASSES } from '../sim/classes';
import type { Clearance } from '../sim/clearance';
import { retireLane, type Link, type Net, type Seg } from './net';
import type { Veh } from './sim';
import { at, makePath, project, sample, type Path } from './path';

export interface Bay { id: number; seg: Seg; cls: number; seed: number; x: number; y: number; z: number; h: number; pitch: number; /** occupancy threshold 0..1 */ rank: number; /** stand-in for kart contact */ body: Veh }

/** Cross-section in metres left of the seg centreline. */
export interface Kerb {
  /** Left kerb. */
  kerb: number;
  /** Right limit for traffic passing parked cars: the centre line, or the far kerb on one-way streets. */
  limit: number;
  /** Chance that this street gets bays. */
  chance: number;
  /** Share of bays in use on this street, 0..1. */
  fill?: number;
  /** Park on one side of this two-way street only. */
  oneSide?: boolean;
}
export interface ParkRules {
  kerb(s: Seg): Kerb | null;
  /** Stretches (seg path s) to keep free. */
  busy(s: Seg): [number, number][];
  /** Road height under a point on this seg, or null when it is off the carriageway. */
  ground?(s: Seg, x: number, y: number, z: number): number | null;
  /** True when another carriageway opens off the kerb here. */
  mouth?(s: Seg, x: number, y: number, z: number): boolean;
}

const MIX = ['sedan', 'sedan', 'sedan', 'suv', 'suv', 'suv', 'mpv', 'mpv', 'van', 'van'].map((id) => CLASSES.findIndex((c) => c.id === id));
const PITCH = 6.2, INSET = 1.1, PASS = 2.15, NEED = 4.3, RAMP = 10;
export const BAY_ID_BASE = 950000;

/** Move a lane sideways by `off` (+ left) between s0 and s1, easing in and out. */
function shift(l: Link, off: number, s0: number, s1: number) {
  const P = l.path, q = sample(), out: number[] = [], cuts: number[] = Array.from(P.c);
  for (let s = s0 - RAMP; s <= s1 + RAMP + 0.01; s += 2.5) if (s > 0.5 && s < P.len - 0.5) cuts.push(s);
  for (const s of cuts.sort((a, b) => a - b)) {
    at(P, s, q);
    const u = Math.max(0, Math.min(1, (s - s0 + RAMP) / RAMP, (s1 + RAMP - s) / RAMP)), o = off * u * u * (3 - 2 * u);
    out.push(q.x + q.dz * o, q.y, q.z - q.dx * o);
  }
  l.path = makePath(out);
  const k = l.path.len / l.len;
  l.len = l.path.len; l.stop *= k;
  for (const h of l.holds) h.s *= k;
}

/** Bend one end of a connector onto another lane. */
function rehome(P: Path, to: { x: number; z: number }, end: boolean): Path {
  const p = P.p, i = end ? p.length - 3 : 0, ox = to.x - p[i], oz = to.z - p[i + 2], q = sample(), out: number[] = [];
  const n = Math.max(4, Math.ceil(P.len / 2));
  for (let k = 0; k <= n; k++) {
    at(P, (P.len * k) / n, q);
    const u = end ? k / n : 1 - k / n, w = u * u * (3 - 2 * u);
    out.push(q.x + ox * w, q.y, q.z + oz * w);
  }
  return makePath(out);
}

/** Free the kerb lane, handing movements that only it serves to its neighbour. */
function freeLane(l: Link, to: Link): boolean {
  const sole = (c: Link) => c.mv!.links.every((x) => x.prev[0] === l || x.next[0] === l);
  const ins = l.prev.filter(sole), outs = l.next.filter(sole);
  if ([...ins, ...outs].some((c) => c.len < 8)) return false;
  const a = at(to.path, 0, sample()), b = at(to.path, to.len, sample());
  for (const c of ins) {
    l.prev = l.prev.filter((x) => x !== c); c.next = [to]; c.idx = to.idx; to.prev.push(c);
    c.path = rehome(c.path, a, true); c.len = c.path.len;
  }
  for (const c of outs) {
    l.next = l.next.filter((x) => x !== c); c.prev = [to]; to.next.push(c);
    c.path = rehome(c.path, b, false); c.len = c.path.len;
  }
  for (const c of to.next) c.sibs = to.next;
  retireLane(l);
  return true;
}

export function layParking(net: Net, rules: ParkRules): Bay[] {
  const bays: Bay[] = [], q = sample(), o = sample(), used = new Set<Seg>();
  for (const s of net.segs) {
    if (s.src.rank > 2 || s.src.covered || s.src.link || s.src.roundabout || !s.src.name || s.len < 45) continue;
    const l = s.lanes[0], multi = s.lanes.length > 1;
    if (!l || s.lanes.some((x) => x.retired || x.bus) || l.holds.length) continue;
    const K = rules.kerb(s);
    if (!K || (K.oneSide && s.twin && used.has(s.twin))) continue;
    const park = K.kerb - INSET;
    if (!multi && K.kerb - K.limit < NEED) continue;
    if (multi && (s.lanes.length > 3 || (!l.next.length && !l.prev.length))) continue;
    const r = new Rng(hashString(`${s.src.geo[0] ?? s.edge}:${s.dir}:park`));
    if (!r.chance(K.chance)) continue;

    at(s.path, (s.s0 + s.s1) / 2, q); at(l.path, l.len / 2, o);
    const centre = (o.x - q.x) * q.dz - (o.z - q.z) * q.dx;
    const drive = Math.min(centre, park - PASS), off = multi ? 0 : drive - centre;
    const ramp = Math.abs(off) > 0.05 ? RAMP : 0;
    const s0 = 6 + ramp, s1 = Math.min(l.len, l.stop) - (l.next.some((c) => !c.mv!.j.minor) ? 14 : 6) - ramp;
    if (s1 - s0 < PITCH) continue;

    // Other lanes passing close by, such as a slip road or a duplicate carriageway.
    const near: Link[] = [];
    for (const t of net.segsNear(q.x, q.z, s.len / 2 + 15)) {
      for (const m of t.lanes) if (m !== l && !m.retired) near.push(m);
      for (const m of t.out) for (const c of m.links) if (c.prev[0] !== l) near.push(c);
    }
    const keep = rules.busy(s), row: Bay[] = [], fill = K.fill ?? 1;
    let group = r.int(3, 9);
    for (let d = s0 + 2.5; d <= s1 - 2.5; d += PITCH + r.range(0, 0.8)) {
      if (group-- <= 0) { group = r.int(3, 9); d += r.range(0, 5); continue; }
      const st = s.s0 + d, lat = park + r.range(-0.05, 0.07);
      if (keep.some(([a, b]) => st > a && st < b)) continue;
      at(s.path, st + 3, o); at(s.path, st - 3, q);
      if (o.dx * q.dx + o.dz * q.dz < 0.985) continue;
      const y1 = o.y, y0 = q.y;
      at(s.path, st, q);
      const x = q.x + q.dz * lat, z = q.z - q.dx * lat;
      let y = q.y;
      if (rules.ground) {
        const g = rules.ground(s, x, y, z);
        if (g === null) continue;
        let ok = true;
        for (let i = 0; i < 4 && ok; i++) {
          const f = i & 1 ? 2.2 : -2.2, w = i & 2 ? 0.85 : -0.85;
          ok = rules.ground(s, x + q.dx * f + q.dz * w, y, z + q.dz * f - q.dx * w) !== null;
        }
        if (!ok || rules.mouth?.(s, x + q.dz * 2.5, y, z - q.dx * 2.5)) continue;
        y = g;
      }
      if (near.some((m) => { const p = project(m.path, x, z); return p.d < 2.1 && Math.abs(p.y - y) < 3; })) continue;
      row.push({ id: 0, seg: s, cls: r.pick(MIX), seed: r.u32(), x, y, z, h: Math.atan2(-q.dx, -q.dz) + r.range(-0.02, 0.02), pitch: Math.atan2(y1 - y0, 6), rank: r.next() / fill, body: null! });
    }
    if (row.length < 2) continue;
    if (multi) { if (!freeLane(l, s.lanes[1])) continue; }
    else if (ramp) shift(l, off, s0, s1);
    used.add(s);
    for (const b of row) {
      b.id = BAY_ID_BASE + bays.length;
      const C = CLASSES[b.cls];
      b.body = { id: b.id, C, half: C.length / 2, x: b.x, y: b.y, z: b.z, h: b.h, px: b.x, pz: b.z, ph: b.h, v: 0, stun: 0, honk: 1 } as Veh;
      bays.push(b);
    }
  }
  return bays;
}

/** Share of bays in use by hour. */
export const occupancy = (clock: number) => { const h = clock / 3600; return h > 8 && h < 22 ? 0.85 : 0.6; };

export class Parking {
  live: Bay[] = [];
  private cx = 1e9; private cz = 1e9;
  constructor(readonly bays: Bay[]) {}
  reset() { this.cx = 1e9; }
  update(x: number, z: number, R: number, max: number, clock: number, c: Clearance | null) {
    if (Math.hypot(x - this.cx, z - this.cz) < 25) return;
    this.cx = x; this.cz = z;
    const occ = occupancy(clock), out: Bay[] = [];
    for (const b of this.bays) {
      if (b.rank > occ || b.seg.closed || (b.x - x) ** 2 + (b.z - z) ** 2 > R * R) continue;
      if (c && !c.empty && (c.has(b.x, b.y, b.z, 3) || c.has(b.x - 2.5 * Math.sin(b.h), b.y, b.z - 2.5 * Math.cos(b.h)) || c.has(b.x + 2.5 * Math.sin(b.h), b.y, b.z + 2.5 * Math.cos(b.h)))) continue;
      out.push(b);
    }
    if (out.length > max) { out.sort((a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - ((b.x - x) ** 2 + (b.z - z) ** 2)); out.length = Math.max(0, max); }
    this.live = out;
  }
}
