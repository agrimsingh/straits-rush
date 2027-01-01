// Pure placement model shared by geometry and collision. No three.js.
import type { City } from '../kit/city';
import { along as axisAlong, axisOf, sAt, type Axis } from './axis';
import { clamp, frameAt, frames, type Frame } from '../kit/geom';
import { KERB_HEIGHT, type RoadEdge, type Structure } from '../kit/types';

/** One side of a deck cross-section. Distances run outward from the centreline. */
export interface Side {
  /** kerb */
  k: number;
  /** outer edge of the structural deck */
  o: number;
  /** top of the footway above the carriageway */
  top: number;
  /** neighbour this side is joined to, -1 when exposed */
  join: number;
  /** height of the meeting line relative to this deck */
  dy: number;
  walk: boolean;
  /** footway on this deck is ours to draw */
  pave: boolean;
}
/** Cross-section station. (lx, lz) points left and carries mitre scale. */
export interface Sta { x: number; y: number; z: number; dx: number; dz: number; lx: number; lz: number; s: number; g: number; wet: boolean; side: [Side, Side] }
export type Style = 'lta' | 'esplanade' | 'bayfront' | 'sheares' | 'coleman' | 'elgin';
export interface Deck { axis: Axis | null; e: RoadEdge; st: Structure | null; sta: Sta[]; depth: number; filled: boolean; style: Style }
/** Pier or abutment. (x, z) lies under the centreline; shafts sit at `shafts` offsets to the left. */
export interface Support { e: RoadEdge; kind: 'pier' | 'abutment'; x: number; z: number; dx: number; dz: number; s: number; y0: number; y1: number; head: number; shafts: number[]; shaft: number; thick: number; wet: boolean }

/** Lined stretch inside a tunnel; the last one inward is closed off. */
export interface Tube { e: RoadEdge; s0: number; s1: number; dir: number; closed: boolean }

export function styleOf(st: Structure | null | undefined): Style {
  const n = st?.name ?? '';
  if (/Esplanade Bridge/i.test(n)) return 'esplanade';
  if (/Bayfront Bridge/i.test(n)) return 'bayfront';
  if (/Sheares/i.test(n)) return 'sheares';
  if (/Coleman Bridge/i.test(n)) return 'coleman';
  if (/Elgin Bridge/i.test(n)) return 'elgin';
  return 'lta';
}

export const P = (s: Sta, l: number, dy = 0): number[] => [s.x + s.lx * l, s.y + dy, s.z + s.lz * l];
export const PA = (s: Sta, l: number, y: number): number[] => [s.x + s.lx * l, y, s.z + s.lz * l];
export const staOf = (city: City, f: Frame): Sta => ({ x: f.x, y: f.y, z: f.z, dx: f.dx, dz: f.dz, lx: f.dz, lz: -f.dx, s: f.s, g: city.ground(f.x, f.z), wet: !city.isLandFast(f.x, f.z), side: [null!, null!] });

/** Half width of the opening the ground layer cuts for sunken roads; must match ground/terrain.ts. */
export const trenchHalf = (e: RoadEdge) => e.width / 2 + Math.max(e.walkL, e.walkR) + 0.4;
export const isBelow = (e: RoadEdge) => e.grade === 'tunnel' || e.grade === 'trench';

export function stations(city: City, pts: number[], cum: number[], step: number, s0 = 0, s1 = cum[cum.length - 1]): Sta[] {
  const fr = frames(pts, cum, s0, s1, step);
  return fr.map((f, i) => {
    const q = staOf(city, f);
    if (i > 0 && i < fr.length - 1) {
      const ex = f.x - fr[i - 1].x, ez = f.z - fr[i - 1].z, l = Math.hypot(ex, ez) || 1;
      const m = 1 / Math.max(0.6, (ex * f.dx + ez * f.dz) / l);
      q.lx *= m; q.lz *= m;
    }
    return q;
  });
}

/** Point-index ranges where ground opens a cutting. Mirrors ground/terrain.ts cutTrench. */
export function cutRanges(city: City, p: number[], trench: boolean, openA: boolean, openB: boolean): [number, number][] {
  const n = p.length / 3, depth = (i: number) => city.ground(p[i * 3], p[i * 3 + 2]) - p[i * 3 + 1];
  const out: [number, number][] = [];
  if (trench) {
    let a = -1;
    for (let i = 0; i < n; i++) {
      const d = depth(i) > 0.25;
      if (d && a < 0) a = Math.max(0, i - 1);
      if (!d && a >= 0) { out.push([a, i]); a = -1; }
    }
    if (a >= 0 && a < n - 1) out.push([a, n - 1]);
    return out;
  }
  const run = (from: number, dir: number) => {
    let i = from, len = 0;
    while (i + dir >= 0 && i + dir < n) {
      const j = i + dir;
      len += Math.hypot(p[j * 3] - p[i * 3], p[j * 3 + 2] - p[i * 3 + 2]); i = j;
      if ((depth(i) > 7 && len >= 2) || len > 120) break;
    }
    return i;
  };
  if (openA) { const b = run(0, 1); if (b > 0) out.push([0, b]); }
  if (openB) { const a = run(n - 1, -1); if (a < n - 1) out.push([a, n - 1]); }
  return out;
}

export class Model {
  private decks = new Map<number, Deck>();
  private sups = new Map<number, Support[]>();
  private holes = new Map<number, [number, number][]>();
  /** mapped footways beside decks, by edge */
  private hostWalks = new Map<number, number[]>();
  private styled = new Map<Style, RoadEdge[]>();

  constructor(readonly city: City) {
    for (const e of city.data.edges) {
      const s = e.structure >= 0 && e.grade === 'elevated' ? styleOf(city.data.structures[e.structure]) : 'lta';
      if (s !== 'lta') this.styled.set(s, [...(this.styled.get(s) ?? []), e]);
    }
    for (const w of city.data.walks) if (w.grade === 'elevated' && w.edge !== undefined) {
      const l = this.hostWalks.get(w.edge); if (l) l.push(w.id); else this.hostWalks.set(w.edge, [w.id]);
    }
  }

  structure(e: { structure: number }): Structure | null { return e.structure >= 0 ? this.city.data.structures[e.structure] ?? null : null; }
  hasDeck(e: RoadEdge) { return (e.grade === 'elevated' || e.grade === 'ramp') && e.length > 0.5 && !e.inBuilding; }

  axis(e: RoadEdge): Axis | null {
    if (e.grade !== 'elevated') return null;
    const s = styleOf(this.structure(e));
    return s === 'lta' || s === 'sheares' ? null : axisOf(this.city, s, e, this.styled.get(s) ?? [e]);
  }

  /** Footway the surface layer paves on this deck. */
  pavedWalk(e: RoadEdge, sg: number) {
    if (this.city.innerEdges.has(e.id) || (e.roundabout && sg < 0)) return 0;
    return sg > 0 ? e.walkL : e.walkR;
  }

  private depths = new Map<number, number>();
  depthOf(e: RoadEdge) {
    let d = this.depths.get(e.id);
    if (d === undefined) {
      const base = this.city.data.meta?.deckDepth ?? 1.2;
      d = this.idealDepth(e, base);
      // keep headroom over anything crossing below
      if (d > base) for (let s = 2; s < e.length && d > base; s += 6) {
        const f = frameAt(e.pts, e.cum, s);
        for (const h of this.city.nearEdges(f.x, f.z, 12, (o) => o.id !== e.id && o.grade !== 'tunnel')) if (h.dist < h.edge.width / 2 + 2 && h.y < f.y - 4) d = Math.max(base, Math.min(d, f.y - h.y - 5.4));
      }
      this.depths.set(e.id, d);
    }
    return d;
  }
  private idealDepth(e: RoadEdge, base: number) {
    const style = styleOf(this.structure(e));
    return style === 'sheares' ? 2.2 : style === 'esplanade' || style === 'bayfront' ? 1.5 : e.kind === 'motorway' ? Math.max(base, 1.6) : base;
  }

  deck(e: RoadEdge): Deck {
    let d = this.decks.get(e.id);
    if (d) return d;
    const city = this.city, st = this.structure(e), style = styleOf(st);
    const axis = this.axis(e), fine = style === 'coleman' || style === 'elgin';
    const sta = stations(city, e.pts, e.cum, fine ? 3 : axis ? 5 : 6);
    const half = e.width / 2;
    const high = e.grade !== 'ramp' || sta.some((q) => q.y - q.g > 0.25);
    const hosts = this.hostWalks.get(e.id) ?? [];
    for (let i = 0; i < sta.length; i++) {
      const s = sta[i];
      const push = i === 0 ? Math.min(0.6, e.length / 2) : i === sta.length - 1 ? -Math.min(0.6, e.length / 2) : 0;
      const px = s.x + s.dx * push, pz = s.z + s.dz * push;
      const hits = high ? city.nearEdges(px, pz, 36, (o) => o.id !== e.id && !isBelow(o) && !o.inBuilding) : [];
      for (const q of [0, 1]) {
        const sg = q ? -1 : 1, k = half, w = this.pavedWalk(e, sg);
        // the parapet stands just outside the paving
        const side: Side = { k, o: k + w, top: w > 0.3 ? KERB_HEIGHT : 0, join: -1, dy: 0, walk: w > 1.1, pave: false };
        // mapped walkway carried by a deck the surface layer leaves bare
        if (!side.walk && e.grade === 'elevated') for (const wi of hosts) {
          const wk = city.data.walks[wi];
          const pr = nearestOn(wk.pts, s.x, s.z);
          const lat = ((pr[0] - s.x) * s.dz - (pr[1] - s.z) * s.dx) * sg, along = Math.abs((pr[0] - s.x) * s.dx + (pr[1] - s.z) * s.dz);
          if (lat > k - 1.5 && lat < k + 5 && along < 3 && e.kind !== 'motorway' && !/East Coast/i.test(e.name ?? '')) {
            side.o = k + clamp(lat - k + 1.1, 2, 4); side.top = KERB_HEIGHT; side.walk = side.pave = true; break;
          }
        }
        let best = Infinity;
        for (const h of hits) {
          const o = h.edge, dy = h.y - s.y, ramp = e.grade === 'ramp' || o.grade !== 'elevated';
          if (Math.abs(dy) > (e.grade === 'ramp' ? 6 : 2)) continue;
          const vx = h.x - px, vz = h.z - pz, lat = (vx * s.dz - vz * s.dx) * sg, along = Math.abs(vx * s.dx + vz * s.dz);
          const f = frameAt(o.pts, o.cum, h.s), dot = Math.abs(f.dx * s.dx + f.dz * s.dz);
          const gap = lat - half - o.width / 2;
          // the road carrying on from this end is not a neighbour
          if (axis && push !== 0 && Math.abs(lat) < 1 && (h.s < 0.5 || h.s > o.length - 0.5)) continue;
          if (dot > 0.7) {
            if (along > 2.5 || lat < 0 || (lat < 0.05 && o.id > e.id)) continue;
            const kin = o.id === e.twin || (!!o.name && o.name === e.name) || (o.structure >= 0 && o.structure === e.structure);
            const lim = o.grade === 'ground' ? (e.grade === 'ramp' ? 8 : 0.5) : ramp ? 10 : kin ? 9 : 6;
            if (gap > lim || gap >= best) continue;
            best = gap; side.join = o.id; side.dy = dy / 2; side.walk = side.pave = false;
            side.o = Math.max(0.2, (lat + half - o.width / 2) / 2);
          } else if (Math.abs(dy) < 1.5 && gap < 4) {
            const tx = px + s.dz * sg * (side.o + 0.5), tz = pz - s.dx * sg * (side.o + 0.5);
            if (distTo(o, tx, tz) < o.width / 2 + 0.4) { best = -5; side.join = o.id; side.o = Math.min(k, half); side.dy = 0; side.walk = side.pave = false; }
          }
        }
        if (side.join < 0 && side.walk && axis) {
          if (style === 'esplanade') { side.o = Math.max(side.o, k + 4.6); side.pave = true; }
          if (style === 'bayfront') { side.o = Math.max(side.o, k + 3.4); side.pave = true; }
          if (style === 'elgin') {
            // the widened footway runs between the abutments only
            const t = axisAlong(axis, s.x, s.z), out = Math.max(axis.piers[0] - t, t - axis.piers[axis.piers.length - 1]);
            side.o = k + w + 1.3 * clamp(1 - out / 5, 0, 1); side.pave = true;
          }
        }
        s.side[q] = side;
      }
    }
    // close one-station gaps in a join
    for (let i = 1; i + 1 < sta.length; i++) for (const q of [0, 1]) {
      const a = sta[i - 1].side[q], b = sta[i].side[q], c = sta[i + 1].side[q];
      if (b.join < 0 && a.join >= 0 && c.join >= 0 && sta[i + 1].s - sta[i - 1].s < 16) sta[i].side[q] = { ...a, o: (a.o + c.o) / 2, dy: (a.dy + c.dy) / 2 };
      else if (hosts.length && side3(a, b, c)) b.o = (a.o + 2 * b.o + c.o) / 4;
    }
    d = { axis, e, st, sta, depth: this.depthOf(e), filled: e.grade === 'ramp', style };
    this.decks.set(e.id, d);
    return d;
  }

  floor(x: number, z: number) { return this.city.isLandFast(x, z) ? this.city.ground(x, z) : this.city.data.waterY - 1.5; }

  /** Where piers could stand along an elevated edge, before dodging obstacles. */
  spanPlan(e: RoadEdge): number[] {
    const L = e.length, style = styleOf(this.structure(e));
    const span = style === 'sheares' ? 55 : e.kind === 'motorway' ? 36 : L < 90 ? 26 : 32;
    const n = Math.max(1, Math.round(L / span)), list: number[] = [];
    for (let i = 1; i < n; i++) list.push((L * i) / n);
    const nb = this.city.data.nodes[e.b], cont = nb.edges.filter((i) => i !== e.id && this.city.edge(i).grade === 'elevated');
    if (cont.length && (nb.edges.length === 2 || e.id === Math.min(e.id, ...cont)) && L > span * 0.5 && this.city.edge(cont[0]).length > span * 0.5) list.push(L - 1.2);
    else if (cont.length && L > 12 && L <= span * 0.5 && Math.floor(e.pts[0] / 37) % 2 === 0) list.push(L / 2);
    return list;
  }

  supports(e: RoadEdge): Support[] {
    let out = this.sups.get(e.id);
    if (out) return out;
    out = []; this.sups.set(e.id, out);
    if (e.grade !== 'elevated' || !this.hasDeck(e)) return out;
    const city = this.city, L = e.length, style = styleOf(this.structure(e)), depth = this.depthOf(e), hw = e.width / 2;

    for (const end of [0, 1]) {
      const n = city.data.nodes[end ? e.b : e.a], others = n.edges.filter((i) => i !== e.id).map((i) => city.edge(i));
      if (n.boundary || !others.length || others.some((o) => o.grade === 'elevated')) continue;
      const s = end ? Math.max(0, L - 0.7) : Math.min(L, 0.7), f = frameAt(e.pts, e.cum, s);
      let l = hw + this.pavedWalk(e, 1) + 0.4, r = hw + this.pavedWalk(e, -1) + 0.4;
      for (const h of city.nearEdges(f.x, f.z, 30, (o) => o.id !== e.id && o.grade === 'elevated')) {
        if (Math.abs(h.y - f.y) > 2) continue;
        const lat = (h.x - f.x) * f.dz - (h.z - f.z) * f.dx, gap = Math.abs(lat) - hw - h.edge.width / 2;
        if (gap < 8 && Math.abs(lat) > 2) { const m = hw + gap / 2; if (lat > 0) l = m; else r = m; }
      }
      const mid = (l - r) / 2, x = f.x + f.dz * mid, z = f.z - f.dx * mid, g = this.floor(x, z);
      if (f.y - g < 0.8 || this.obstructed(e, x, z, f.y - 0.5, 0.5)) continue;
      out.push({ e, kind: 'abutment', x, z, dx: f.dx, dz: f.dz, s, y0: g - 0.6, y1: f.y - 0.15, head: (l + r) / 2, shafts: [0], shaft: (l + r) / 2, thick: 0.7, wet: false });
    }
    if (L < 8) return out;
    const ax = this.axis(e);
    if (ax) {
      for (const t of ax.piers) {
        const s = sAt(ax, e, t);
        if (s === null) continue;
        const f = frameAt(e.pts, e.cum, s), g = this.floor(f.x, f.z), top = f.y - depth;
        const end = t === ax.piers[0] || t === ax.piers[ax.piers.length - 1];
        if (end && style !== 'coleman') {
          // abutments stand even where a promenade passes close by
          if (f.y - g < 0.8 || this.obstructed(e, f.x, f.z, f.y - 0.5, 0)) continue;
        } else if (top - g < 0.3 || this.obstructed(e, f.x, f.z, f.y - 0.5, 1.5)) continue;
        out.push({ e, kind: 'pier', x: f.x, z: f.z, dx: ax.ux, dz: ax.uz, s, y0: Math.min(g, city.data.waterY - 1) - 0.5, y1: top, head: hw + 1.5, shafts: [0], shaft: hw + 0.5, thick: style === 'esplanade' ? 2.2 : 1.3, wet: !city.isLandFast(f.x, f.z) });
      }
      return out;
    }
    const plan = this.spanPlan(e);
    for (const s0 of plan) {
      const slide = Math.min(10, L / (plan.length + 1) * 0.35);
      let done = false;
      for (const ds of [0, 3, -3, 6, -6, 10, -10]) {
        if (done || Math.abs(ds) > slide) continue;
        const s = clamp(s0 + ds, 1, L - 1), f = frameAt(e.pts, e.cum, s);
        const thick = style === 'sheares' ? 1.5 : clamp(hw * 0.15, 0.6, 1.1);
        const opts: [number[], number][] = hw > 7.5 && style !== 'sheares'
          ? [[[hw * 0.45, -hw * 0.45], 1.1], [[0], 1.8], [[hw * 0.45], 1.3], [[-hw * 0.45], 1.3]]
          : style === 'sheares' ? [[[0], clamp(hw * 0.4, 1.6, 3.2)], [[hw * 0.4], 1.8], [[-hw * 0.4], 1.8]]
          : [[[0], clamp(hw * 0.3, 0.8, 2)], [[hw * 0.45], 1], [[-hw * 0.45], 1]];
        for (const [shafts, shaft] of opts) {
          const c = shafts[0], cx = f.x + f.dz * c, cz = f.z - f.dx * c, g = Math.min(...shafts.map((o) => this.floor(f.x + f.dz * o, f.z - f.dx * o)));
          const top = f.y - depth;
          if (top - g < 2) { done = true; break; }
          const free = shafts.every((o) => [-shaft, 0, shaft].every((t) => !this.obstructed(e, f.x + f.dz * (o + t), f.z - f.dx * (o + t), top, thick)));
          if (!free || city.buildingAt(cx, cz)) continue;
          out.push({ e, kind: 'pier', x: f.x, z: f.z, dx: f.dx, dz: f.dz, s, y0: g - 0.5, y1: top + 0.05, head: hw * 0.85, shafts, shaft, thick, wet: !city.isLandFast(cx, cz) });
          done = true; break;
        }
      }
    }
    return out;
  }

  /** A road passes beneath a support standing here. */
  obstructed(e: RoadEdge | null, x: number, z: number, top: number, r: number) {
    for (const h of this.city.nearEdges(x, z, 16 + r)) {
      if (h.edge.id === e?.id || h.y > top - 1.2) continue;
      if (h.edge.grade === 'tunnel' && !this.inCut(h.edge, h.s)) continue;
      const w = isBelow(h.edge) ? trenchHalf(h.edge) + 0.6 : h.edge.width / 2 + 0.5;
      if (h.dist < w + r) return true;
    }
    return false;
  }

  /** Is this end of a tunnel a mouth? */
  mouth(e: RoadEdge, atB: boolean) {
    const nd = this.city.data.nodes[atB ? e.b : e.a];
    return !nd.boundary && nd.edges.some((i) => i !== e.id && this.city.edge(i).grade !== 'tunnel');
  }

  /** Arc ranges of open cutting. */
  cuts(e: RoadEdge): [number, number][] {
    let r = this.holes.get(e.id);
    if (r) return r;
    r = isBelow(e) ? cutRanges(this.city, e.pts, e.grade === 'trench', this.mouth(e, false), this.mouth(e, true)).map(([a, b]): [number, number] => [e.cum[a], e.cum[b]]) : [];
    if (r.length === 2 && r[1][0] <= r[0][1]) r = [[r[0][0], r[1][1]]];
    this.holes.set(e.id, r);
    return r;
  }
  /** Portal positions and the lined stretches inside tunnels. */
  tubes() {
    return this.city.memo('structures.tubes', () => {
      const heads: { e: RoadEdge; s: number; dir: number }[] = [], list: Tube[] = [], by = new Map<number, Tube[]>();
      const city = this.city;
      const follow = (first: RoadEdge, atB: boolean) => city.data.nodes[atB ? first.b : first.a].edges.map((i) => city.edge(i)).filter((o) => o.id !== first.id && o.grade === 'tunnel').sort((x, y) => y.width - x.width)[0];
      for (const e of city.data.edges) {
        if (e.grade !== 'tunnel' || e.length < 1) continue;
        for (const [s0, s1] of this.cuts(e)) {
          const dir = s0 < 0.1 && this.mouth(e, false) ? 1 : -1, sEnd = dir > 0 ? s1 : s0;
          let cur: RoadEdge = e, s = sEnd, d = dir, left = 150, last: Tube | null = null;
          if (dir > 0 ? s1 > e.length - 0.1 : s0 < 0.1) {
            if (this.mouth(e, dir > 0)) continue;
            const t = follow(e, dir > 0), node = dir > 0 ? e.b : e.a;
            heads.push({ e, s: sEnd, dir });
            if (!t || this.cuts(t).some(([a, b]) => Math.abs((t.a === node ? a : b) - (t.a === node ? 0 : t.length)) < 0.1)) continue;
            cur = t; d = t.a === node ? 1 : -1; s = d > 0 ? 0 : t.length;
          } else heads.push({ e, s: sEnd, dir });
          for (let k = 0; k < 5; k++) {
            const sB = d > 0 ? Math.min(cur.length, s + left) : Math.max(0, s - left), len = Math.abs(sB - s);
            last = { e: cur, s0: Math.min(s, sB), s1: Math.max(s, sB), dir: d, closed: false };
            list.push(last); by.set(cur.id, [...(by.get(cur.id) ?? []), last]);
            left -= len;
            const node = d > 0 ? cur.b : cur.a, t = left > 5 ? follow(cur, d > 0) : undefined;
            if (!t || this.inCut(t, t.a === node ? 0 : t.length)) break;
            cur = t; d = t.a === node ? 1 : -1; s = d > 0 ? 0 : t.length;
          }
          if (last) last.closed = true;
        }
      }
      return { heads, list, by };
    });
  }
  inTube(e: RoadEdge, s: number) { return !!this.tubes().by.get(e.id)?.some((t) => s >= t.s0 - 1 && s <= t.s1 + 1); }

  inCut(e: RoadEdge, s: number) { return this.cuts(e).some(([a, b]) => s >= a - 0.01 && s <= b + 0.01); }
}

function side3(a: Side, b: Side, c: Side) { return a.join < 0 && b.join < 0 && c.join < 0; }

function nearestOn(p: number[], x: number, z: number): [number, number] {
  let bd = Infinity, bx = 0, bz = 0;
  for (let i = 0; i + 5 < p.length; i += 3) {
    const ax = p[i], az = p[i + 2], ex = p[i + 3] - ax, ez = p[i + 5] - az;
    const t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1e-9), 0, 1), qx = ax + ex * t, qz = az + ez * t, d = (x - qx) ** 2 + (z - qz) ** 2;
    if (d < bd) { bd = d; bx = qx; bz = qz; }
  }
  return [bx, bz];
}
const distTo = (o: RoadEdge, x: number, z: number) => { const q = nearestOn(o.pts, x, z); return Math.hypot(q[0] - x, q[1] - z); };

export const modelOf = (city: City) => city.memo('structures.model', () => new Model(city));
