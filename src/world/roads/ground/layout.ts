import type { City } from '../kit/city';
import { bbox, clamp, Grid, inPoly, inRect, inRing, rectsOverlap, segDist, signedArea } from '../kit/geom';
import type { Feature, Flat2, Poly, Rect, Shore, WaterArea } from '../kit/types';
import { stripRing } from './clip';
import { coverIndex, type Paint } from './cover';
import { hasBay, precinct, precinctAt } from './precincts';
import { DROP, GroundModel } from './terrain';
import { noise, zoneAt } from './zones';

export type Edge3 = 'promenade' | 'quay' | 'wall' | 'canal' | 'pool' | 'revetment' | 'bank' | 'steps' | 'lowwalk';
export type Rail = 'none' | 'steel' | 'iron' | 'pipe' | 'cable' | 'bowed' | 'parapet' | 'baluster' | 'slab';
/** Character of a stretch of bayside waterfront. */
export type Front = '' | 'olympic' | 'bayfront' | 'artscience' | 'clifford' | 'fullerton' | 'merlion' | 'esplanade' | 'promontory' | 'river' | 'boatquay' | 'clarkequay' | 'robertson' | 'outer';

/** One station on the shoreline. (nx, nz) points inland, scaled for mitring. */
export interface St {
  x: number; z: number; nx: number; nz: number; s: number;
  /** terrain height at the edge and water level */
  top: number; wy: number;
  kind: Edge3;
  /** reach of the profile: inland for inset kinds, seaward for outward kinds */
  d: number;
  /** promenade paving width and free inland room */
  pave: number;
  paveMat: 'granite' | 'brick' | 'sett' | 'concrete' | 'timber';
  rail: Rail;
  lit: boolean;
  /** 0..1 how open (no landing, bridge or building over the edge) */
  open: boolean;
  /** something crosses here (cut or bridge) */
  under: boolean;
  front: Front;
  /** precinct index + 1 behind the edge, 0 outside */
  pr: number;
  /** free inland room in metres */
  room: number;
}

export interface Run { st: St[]; closed: boolean; wy: number; own: boolean }

export interface Pier { f: Feature; ring: Flat2; bb: Rect; deck: number; wy: number; floating: boolean; kind: 'deck' | 'timber' | 'wharf' | 'rocks'; fixed: boolean }

// ---- authored reaches: [kind, depth, halfWidth, ...path]
type Reach = [Edge3, number, number, number[]];
const REACHES: Reach[] = [
  // Seating steps south of the Event Plaza deck
  ['steps', 4.5, 6, [560, -64, 530, -19]],
  // Boat Quay lower riverwalk
  ['lowwalk', 5, 14, [-180, -299, -300, -322, -358, -385, -390, -456, -396, -510, -390, -558, -408, -640]],
  // Boat Quay toward Elgin
  ['lowwalk', 4, 12, [-505, -703, -590, -736]],
  // North Boat Quay toward Elgin Bridge; the bank below the museum is a sheer rubble wall
  ['lowwalk', 4.5, 14, [-375, -675, -335, -615]],
  // Clarke Quay and Read Crescent
  ['lowwalk', 4.5, 16, [-750, -782, -700, -790, -640, -788]],
  ['lowwalk', 4.5, 16, [-880, -660, -960, -712, -988, -780]],
  ['steps', 4.5, 14, [-715, -727, -800, -690]],
];
const onReach = (x: number, z: number) => {
  for (const r of REACHES) {
    const p = r[3];
    if (Math.abs(p[0] - x) > 500 || Math.abs(p[1] - z) > 500) continue;
    for (let i = 0; i + 3 < p.length; i += 2) if (segDist(x, z, p[i], p[i + 1], p[i + 2], p[i + 3]) < r[2]) return r;
  }
  return null;
};

/** Waterfront character and railing of the bayside. */
function frontAt(x: number, z: number, pr: number): [Front, Rail] | null {
  const n = pr ? precinct(pr).name : '';
  if (n.startsWith('olympic')) return ['olympic', 'cable'];
  if (n.startsWith('bayfront')) return ['bayfront', 'bowed'];
  if (n === 'artscience') return ['artscience', 'slab'];
  if (n.startsWith('clifford') || n === 'bayhotel') return ['clifford', 'baluster'];
  if (n === 'fullerton') return ['fullerton', 'steel'];
  if (n === 'merlion') return ['merlion', 'steel'];
  if (n === 'esplanade') return ['esplanade', 'parapet'];
  if (x > -10 && x < 220 && z > 60 && z < 240) return ['promontory', 'cable'];
  if (x > -140 && x < 170 && z > -670 && z < -360) return ['river', 'iron'];
  // Singapore River: stainless horizontal-bar balustrades along most of its length
  if (x > -620 && x <= -140 && z > -760 && z < -280) return ['boatquay', 'steel'];
  if (x > -1150 && x <= -620 && z > -1000 && z < -600) return ['clarkequay', 'steel'];
  if (x > -2600 && x <= -1150 && z > -1250 && z < -600) return ['robertson', 'steel'];
  return null;
}

/** River walls of rough random granite rubble. */
export const isRubble = (o: St) => o.front === 'boatquay' || o.front === 'clarkequay';
export const isInset = (k: Edge3) => k === 'steps' || k === 'lowwalk';

/** Coarse land mask for cheap probing. */
class LandMask {
  readonly s = 2; readonly w: number; readonly h: number; readonly m: Uint8Array;
  constructor(readonly c: Rect, land: Poly[]) {
    this.w = Math.ceil((c.maxX - c.minX) / this.s); this.h = Math.ceil((c.maxZ - c.minZ) / this.s);
    this.m = new Uint8Array(this.w * this.h);
    const rows: number[][] = Array.from({ length: this.h }, () => []);
    for (const p of land) for (const r of [p.ring, ...p.holes]) for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) {
      let ax = r[k], az = r[k + 1], bx = r[i], bz = r[i + 1];
      if (az === bz) continue;
      if (az > bz) { [ax, bx] = [bx, ax]; [az, bz] = [bz, az]; }
      const a = Math.max(0, Math.ceil((az - c.minZ) / this.s - 0.5)), e = Math.min(this.h - 1, Math.ceil((bz - c.minZ) / this.s - 0.5) - 1);
      for (let j = a; j <= e; j++) rows[j].push(ax + ((c.minZ + (j + 0.5) * this.s - az) * (bx - ax)) / (bz - az));
    }
    rows.forEach((xs, j) => {
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const a = Math.max(0, Math.ceil((xs[q] - c.minX) / this.s - 0.5)), e = Math.min(this.w, Math.ceil((xs[q + 1] - c.minX) / this.s - 0.5));
        if (e > a) this.m.fill(1, j * this.w + a, j * this.w + e);
      }
    });
  }
  at(x: number, z: number) {
    const i = Math.floor((x - this.c.minX) / this.s), j = Math.floor((z - this.c.minZ) / this.s);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? false : this.m[j * this.w + i] === 1;
  }
}

interface Cross { ax: number; az: number; bx: number; bz: number; hw: number; y: number; walk: boolean; hard: boolean }

export class Layout {
  readonly model: GroundModel;
  readonly mask: LandMask;
  readonly runs: Run[] = [];
  /** run index, station index per segment */
  readonly segs = new Grid<{ r: Run; i: number }>(64);
  readonly piers: Pier[] = [];
  readonly ponds: { ring: Poly; y: number; x: number; z: number; built: boolean }[] = [];
  private paint = new Grid<Paint & { bb: Rect }>(128);
  private cross = new Grid<Cross>(32);
  readonly bay: boolean;

  constructor(readonly city: City) {
    this.model = new GroundModel(city);
    this.bay = hasBay(city);
    const D = city.data;
    this.mask = new LandMask(D.coverage, D.land);
    this.makePiers();
    this.indexCrossings();
    const wet = D.water.filter((w) => w.cutsLand).map((w) => ({ w, bb: bbox(w.ring) }));
    for (const line of chain(D.shores)) this.makeRun(line, wet);
    for (const w of D.water) if (!w.cutsLand && Math.abs(signedArea(w.ring)) > 15) {
      const b = bbox(w.ring), x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2;
      if (!this.mask.at(x, z) || city.buildingAt(x, z)) continue;
      const y = this.groundY(w.ring[0], w.ring[1]);
      this.ponds.push({ ring: w, y, x, z, built: false });
      this.addPaint(w.ring, [0, 0.6, 0.5]);
    }
  }

  /** Terrain mesh height on the fine lattice. */
  groundY(x: number, z: number) {
    if (this.model.flat !== null) return this.model.flat;
    const F = 8, fx = x / F, fz = z / F, i = Math.floor(fx), j = Math.floor(fz), s = fx - i, t = fz - j, m = this.model;
    const a = m.node(i, j), d = m.node(i + 1, j + 1);
    if (s >= t) { const b = m.node(i + 1, j); return a + (b - a) * s + (d - b) * t; }
    const c = m.node(i, j + 1); return a + (c - a) * t + (d - c) * s;
  }

  land(x: number, z: number) { return this.mask.at(x, z); }

  private addPaint(ring: Flat2, v: [number, number, number]) {
    const bb = bbox(ring); this.paint.insert(bb, { ring, v, bb });
  }
  paintIn(r: Rect, pad = 30): Paint[] {
    const q = { minX: r.minX - pad, minZ: r.minZ - pad, maxX: r.maxX + pad, maxZ: r.maxZ + pad };
    return this.paint.query(q).filter((p) => rectsOverlap(p.bb, q));
  }
  /** True when a walk through (x, z) runs along shore paving. */
  pavedAlong(x: number, z: number, dx: number, dz: number, extra = 0.5) {
    const s = this.paveSeg(x, z, extra);
    if (!s) return false;
    const a = s.r.st[s.i], b = s.r.st[s.i + 1], ex = b.x - a.x, ez = b.z - a.z;
    return Math.abs((ex * dx + ez * dz) / (Math.hypot(ex, ez) || 1)) > 0.85;
  }
  private paveSeg(x: number, z: number, extra: number) {
    for (const { r, i } of this.segs.cell(x, z)) {
      const a = r.st[i], b = r.st[i + 1];
      if (a.pave < 3 || b.pave < 3) continue;
      const ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1, t = ((x - a.x) * ex + (z - a.z) * ez) / l2;
      if (t < -0.05 || t > 1.05) continue;
      const l = Math.sqrt(l2), off = ((x - a.x) * ez - (z - a.z) * ex) / l;
      if (off > -2 && off < Math.min(a.pave, b.pave) + extra) return { r, i };
    }
    return null;
  }
  segsIn(r: Rect, pad = 0) {
    return this.segs.query({ minX: r.minX - pad, minZ: r.minZ - pad, maxX: r.maxX + pad, maxZ: r.maxZ + pad });
  }

  private makePiers() {
    const wy = this.city.data.waterY;
    for (const f of this.city.featureKinds.get('pier') ?? []) {
      const kind = String(f.props?.kind ?? 'pier'), w = Number(f.props?.width ?? 3) || 3;
      const rock = kind === 'breakwater' || kind === 'groyne';
      const ring = f.ring ?? (f.pts && f.pts.length >= 4 ? stripRing(f.pts, (rock ? 8 : w) / 2) : null);
      if (!ring || ring.length < 6) continue;
      const bb = bbox(ring), floating = !!f.props?.floating, area = Math.abs(signedArea(ring));
      const cx = (bb.minX + bb.maxX) / 2, cz = (bb.minZ + bb.maxZ) / 2, g = this.city.ground(cx, cz);
      // event-show rigging floats mid-bay without shore access
      let fixed = false;
      for (let i = 0; i < ring.length && !fixed; i += 2) {
        for (const [ox, oz] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) if (this.mask.at(ring[i] + ox, ring[i + 1] + oz)) { fixed = true; break; }
      }
      if (floating && !fixed) continue;
      const gardens = zoneAt(cx, cz) === 'open' && cz < 500;
      const k: Pier['kind'] = rock ? 'rocks' : area > 6000 && Math.min(bb.maxX - bb.minX, bb.maxZ - bb.minZ) > 80 && area / ((bb.maxX - bb.minX) * (bb.maxZ - bb.minZ)) > 0.2 ? 'wharf' : gardens ? 'timber' : 'deck';
      const deck = rock ? Math.max(wy + 1.6, g - 1.2) : floating ? wy + 0.55 : g - DROP + 0.03;
      this.piers.push({ f, ring, bb, deck, wy, floating, kind: k, fixed });
    }
  }
  pierAt(x: number, z: number, r = 0): Pier | null {
    for (const p of this.piers) {
      if (!inRect(p.bb, x, z, r)) continue;
      if (inRing(p.ring, x, z)) return p;
      if (r > 0) for (let i = 0, n = p.ring.length, j = n - 2; i < n; j = i, i += 2) if (segDist(x, z, p.ring[j], p.ring[j + 1], p.ring[i], p.ring[i + 1]) < r) return p;
    }
    return null;
  }

  private shoreCells = new Set<number>();
  nearShore(x: number, z: number) { return this.shoreCells.has(Math.floor(x / 32) * 4096 + Math.floor(z / 32)); }

  private indexCrossings() {
    for (const sh of this.city.data.shores) for (let i = 0; i + 3 < sh.pts.length; i += 2) {
      const ax = sh.pts[i], az = sh.pts[i + 1], bx = sh.pts[i + 2], bz = sh.pts[i + 3], k = Math.ceil(Math.hypot(bx - ax, bz - az) / 12) || 1;
      for (let t = 0; t <= k; t++) {
        const ci = Math.floor((ax + ((bx - ax) * t) / k) / 32), cj = Math.floor((az + ((bz - az) * t) / k) / 32);
        for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) this.shoreCells.add((ci + u) * 4096 + cj + v);
      }
    }
    const add = (p: number[], hw: number, walk: boolean, hard: boolean) => {
      for (let i = 0; i + 5 < p.length; i += 3) {
        const ax = p[i], az = p[i + 2], bx = p[i + 3], bz = p[i + 5];
        if (!this.nearShore(ax, az) && !this.nearShore(bx, bz)) continue;
        const m = hw + 2;
        this.cross.insert({ minX: Math.min(ax, bx) - m, minZ: Math.min(az, bz) - m, maxX: Math.max(ax, bx) + m, maxZ: Math.max(az, bz) + m },
          { ax, az, bx, bz, hw, y: (p[i + 1] + p[i + 4]) / 2, walk, hard });
      }
    };
    for (const e of this.city.data.edges) if (e.grade !== 'tunnel') add(e.pts, e.width / 2 + Math.max(e.walkL, e.walkR), false, e.grade !== 'elevated');
    for (const w of this.city.data.walks) if (w.owner !== 'none' || w.grade === 'elevated') add(w.pts, Math.min(w.width, 6) / 2, true, w.grade === 'ground');
    for (const s of this.city.data.structures) if (s.deck && s.kind === 'footbridge') {
      // deck outlines without walks
      if (!s.walks.length) this.decks.push({ p: s.deck, bb: bbox(s.deck.ring) });
    }
    for (const s of this.city.data.structures) if (s.deck && s.kind === 'bridge') this.decks.push({ p: s.deck, bb: bbox(s.deck.ring) });
  }
  private decks: { p: Poly; bb: Rect }[] = [];

  private makeRun(line: { pts: Flat2; kinds: Shore[]; closed: boolean }, wet: { w: WaterArea; bb: Rect }[]) {
    const { pts, kinds, closed } = line, city = this.city;
    // resample
    const raw: { x: number; z: number; sh: Shore }[] = [];
    for (let i = 0; i + 1 < pts.length / 2; i++) {
      const ax = pts[i * 2], az = pts[i * 2 + 1], bx = pts[i * 2 + 2], bz = pts[i * 2 + 3], L = Math.hypot(bx - ax, bz - az);
      if (L < 1e-3) continue;
      const bay = ax > -200 && ax < 1100 && az > -800 && az < 400;
      const sh = kinds[i], stepLen = sh.kind === 'revetment' ? 10 : sh.kind === 'bank' ? 7 : bay || onReach(ax, az) ? 4 : 6;
      const k = Math.max(1, Math.ceil(L / stepLen));
      for (let j = 0; j < k; j++) raw.push({ x: ax + ((bx - ax) * j) / k, z: az + ((bz - az) * j) / k, sh });
    }
    if (!closed) raw.push({ x: pts[pts.length - 2], z: pts[pts.length - 1], sh: kinds[kinds.length - 1] });
    const n = raw.length;
    if (n < 2) return;

    // water body
    const q = raw[n >> 1], q2 = raw[Math.min(n - 1, (n >> 1) + 1)];
    let sample: WaterArea | null = null;
    {
      const a = q === q2 ? raw[(n >> 1) - 1] : q, L = Math.hypot(q2.x - a.x, q2.z - a.z) || 1;
      const x = (a.x + q2.x) / 2 - ((q2.z - a.z) / L) * 1.0, z = (a.z + q2.z) / 2 + ((q2.x - a.x) / L) * 1.0;
      sample = wet.find(({ w, bb }) => inRect(bb, x, z) && inPoly(w, x, z))?.w ?? null;
    }
    const area = sample ? Math.abs(signedArea(sample.ring)) : 1e6;
    const gMid = city.ground(q.x, q.z);
    let wy = sample?.y ?? city.data.waterY, own = false;
    // isolated hilltop ponds follow the terrain and get their own surface
    if (closed && sample && (sample.y == null ? gMid - wy > 5 : wy > city.data.waterY + 0.5)) {
      if (sample.y == null) wy = gMid - 1;
      own = true; this.ponds.push({ ring: sample, y: wy, x: q.x, z: q.z, built: true });
    }

    const st: St[] = [];
    let s = 0;
    const room: number[] = [], free: number[] = [], turn: number[] = [];
    const idx = coverIndex(city);
    for (let i = 0; i < n; i++) {
      const c = raw[i], a = raw[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = raw[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
      let d0x = c.x - a.x, d0z = c.z - a.z, d1x = b.x - c.x, d1z = b.z - c.z;
      const l0 = Math.hypot(d0x, d0z), l1 = Math.hypot(d1x, d1z);
      if (l0 < 1e-6) { d0x = d1x / l1; d0z = d1z / l1; } else { d0x /= l0; d0z /= l0; }
      if (l1 < 1e-6) { d1x = d0x; d1z = d0z; } else { d1x /= l1; d1z /= l1; }
      s += l0;
      let tx = d0x + d1x, tz = d0z + d1z, tl = Math.hypot(tx, tz);
      if (tl < 1e-3) { tx = d1x; tz = d1z; tl = 1; }
      tx /= tl; tz /= tl;
      const dot = tx * d0x + tz * d0z, m = 1 / Math.max(0.6, dot);
      // inland = left = (dz, -dx)
      const ux = tz, uz = -tx;
      // positive turn = to the left (concave land corner: inland offsets converge)
      turn.push(d0x * d1z - d0z * d1x);
      const top = this.groundY(c.x, c.z);
      const o: St = { x: c.x, z: c.z, nx: ux * m, nz: uz * m, s, top, wy, kind: 'wall', d: 0, pave: 0, paveMat: 'granite', rail: 'none', lit: false, open: true, under: false, front: '', pr: 0, room: 0 };

      // inland room up to buildings, roads or other water
      let rm = 16;
      for (let t = 1.5; t <= 16; t += 1.5) {
        const x = c.x + ux * t, z = c.z + uz * t;
        if ((t > 3 && !this.land(x, z)) || city.buildingAt(x, z) || this.roadNear(x, z, 0.8)) { rm = t - 1.5; break; }
      }
      room.push(rm); o.room = rm;
      let fr = 14;
      for (let t = 3; t <= 28; t += 3) if (this.land(c.x - ux * t, c.z - uz * t)) { fr = t * 0.45; break; }
      free.push(fr);

      // crossings
      let landing = !!this.pierAt(c.x - ux * 1.5, c.z - uz * 1.5, 1.5);
      for (const k of this.cross.cell(c.x, c.z)) {
        const dd = segDist(c.x, c.z, k.ax, k.az, k.bx, k.bz);
        if (dd > k.hw + (k.walk ? 0.8 : 1.5)) continue;
        const rel = k.y - city.ground(c.x, c.z);
        if (!k.hard) {
          if (rel < 6.5) { if (rel < 2.5) landing = true; else o.under = true; }
          continue;
        }
        const L = Math.hypot(k.bx - k.ax, k.bz - k.az) || 1, along = Math.abs(((k.bx - k.ax) * tx + (k.bz - k.az) * tz) / L);
        if (along < 0.7 && (!this.land(k.ax, k.az) || !this.land(k.bx, k.bz) || (this.pierAt(k.ax, k.az, 1) || this.pierAt(k.bx, k.bz, 1)))) landing = true;
        if (!k.walk && dd < k.hw - 1 && along < 0.7) landing = true;
      }
      for (const d of this.decks) if (inRect(d.bb, c.x, c.z) && inPoly(d.p, c.x, c.z)) o.under = true;
      o.open = !landing;

      this.classify(o, c.sh, closed ? sample : null, closed ? area : 1e6, rm, idx, ux, uz);
      st.push(o);
    }

    const at = (i: number) => (closed ? st[(i + n) % n] : st[clamp(i, 0, n - 1)]);

    // smooth style noise: tiny mismatches take their neighbours' kind
    for (let i = 1; i < n - 1; i++) if (st[i - 1].kind === st[i + 1].kind && st[i].kind !== st[i - 1].kind && !isInset(st[i].kind) && st[i].open) {
      Object.assign(st[i], { kind: st[i - 1].kind, d: st[i - 1].d, rail: st[i - 1].rail, paveMat: st[i - 1].paveMat });
    }

    // remove inset reaches that are too short
    for (let i = 0; i < n; i++) {
      if (!isInset(st[i].kind)) continue;
      let j = i; while (j + 1 < n && st[j + 1].kind === st[i].kind) j++;
      if (st[j].s - st[i].s < 18 || (closed && (i === 0 || j === n - 1))) for (let k = i; k <= j; k++) {
        const o = st[k]; o.kind = raw[k].sh.kind === 'quay' ? 'quay' : 'promenade'; o.d = 0; o.rail = frontAt(o.x, o.z, o.pr)?.[1] ?? (o.kind === 'quay' ? 'iron' : 'steel');
      }
      i = j;
    }

    // profile reach limits and tapering
    const want = st.map((o, i) => {
      if (o.d <= 0) return 0;
      let d = isInset(o.kind) ? Math.min(o.d, room[i] - 1.5) : Math.min(o.d, free[i]);
      return Math.max(0, d);
    });
    const lim = want.slice();
    // Inset reaches keep one depth and stop square against end walls.
    for (let i = 0; i < n; i++) {
      if (!isInset(st[i].kind)) continue;
      let j = i; while (j + 1 < n && st[j + 1].kind === st[i].kind) j++;
      const ds = want.slice(i, j + 1).sort((p, q) => p - q), cap = ds[Math.floor(ds.length * 0.15)];
      for (let k = i; k <= j; k++) {
        const drop = cap < 3 || -turn[k] > 0.3 || want[k] < cap - 0.01 && (k - i < 3 || j - k < 3);
        if (drop) { const o = st[k]; o.kind = raw[k].sh.kind === 'quay' ? 'quay' : 'promenade'; o.d = want[k] = 0; o.rail = frontAt(o.x, o.z, o.pr)?.[1] ?? (o.kind === 'quay' ? 'iron' : 'steel'); }
        else want[k] = lim[k] = cap;
      }
      for (let k = i; k <= j; k++) if (!isInset(st[k].kind)) lim[k] = 0;
      // drop fragments left over by the trimming
      for (let k = i; k <= j; k++) {
        if (!isInset(st[k].kind)) continue;
        let e = k; while (e < j && isInset(st[e + 1].kind)) e++;
        if (st[e].s - st[k].s < 14) for (let q = k; q <= e; q++) { const o = st[q]; o.kind = raw[q].sh.kind === 'quay' ? 'quay' : 'promenade'; o.d = lim[q] = 0; o.rail = frontAt(o.x, o.z, o.pr)?.[1] ?? (o.kind === 'quay' ? 'iron' : 'steel'); }
        k = e;
      }
      i = j;
    }
    for (let i = 0; i < n; i++) {
      const o = st[i], inset = isInset(o.kind);
      if (inset) continue;
      // convergence: left turns squeeze inland offsets, right turns seaward ones
      const cv = inset ? -turn[i] : turn[i];
      if (cv > 0.35) lim[i] = Math.min(lim[i], inset ? 1.0 : 1.2);
      else if (cv > 0.15) lim[i] = Math.min(lim[i], 3);
      if (!closed && (i === 0 || i === n - 1)) lim[i] = inset ? 0 : Math.min(lim[i], 2);
      for (const nb of [at(i - 1), at(i + 1)]) if (nb.kind !== o.kind && isInset(nb.kind) !== inset) lim[i] = 0;
      if (!inset && o.under) lim[i] = Math.min(lim[i], o.d * 0.5);
    }
    const slope = 0.45;
    for (let pass = 0; pass < (closed ? 2 : 1); pass++) {
      for (let i = 1; i < n + (closed ? 1 : 0); i++) { const a = i % n, b = (i - 1) % n, L = Math.hypot(st[a].x - st[b].x, st[a].z - st[b].z); if (!isInset(st[a].kind)) lim[a] = Math.min(lim[a], lim[b] + L * slope); }
      for (let i = n - 2 + (closed ? 1 : 0); i >= 0; i--) { const a = i % n, b = (i + 1) % n, L = Math.hypot(st[a].x - st[b].x, st[a].z - st[b].z); if (!isInset(st[a].kind)) lim[a] = Math.min(lim[a], lim[b] + L * slope); }
    }
    // undo offsets that still fold
    st.forEach((o, i) => (o.d = lim[i]));
    for (let i = 0; i + 1 < n; i++) {
      const a = st[i], b = st[i + 1], sg = isInset(a.kind) ? 1 : -1;
      if (sg > 0 || isInset(b.kind)) continue;
      const ex = b.x - a.x, ez = b.z - a.z;
      const fx = b.x + b.nx * b.d * sg - (a.x + a.nx * a.d * sg), fz = b.z + b.nz * b.d * sg - (a.z + a.nz * a.d * sg);
      if (ex * fx + ez * fz < 0.1 * (ex * ex + ez * ez)) { a.d *= 0.3; b.d *= 0.3; }
    }

    // soften kinks of the inner edge on inset reaches
    for (let pass = 0; pass < 3; pass++) {
      const prev = st.map((o) => [o.x + o.nx * o.d, o.z + o.nz * o.d]);
      for (let i = 2; i < n - 2; i++) {
        const o = st[i];
        if (!isInset(o.kind) || o.d < 1 || st[i - 1].kind !== o.kind || st[i + 1].kind !== o.kind) continue;
        let X = 0, Z = 0;
        for (let k = -2; k <= 2; k++) { if (st[i + k].kind !== o.kind) { X += prev[i][0] * (3 - Math.abs(k)); Z += prev[i][1] * (3 - Math.abs(k)); continue; } const w = 3 - Math.abs(k); X += prev[i + k][0] * w; Z += prev[i + k][1] * w; }
        X = (X / 9 - o.x) / o.d; Z = (Z / 9 - o.z) / o.d;
        const sc = Math.hypot(X, Z);
        if (sc > 0.6 && sc < 1.4) { o.nx = X; o.nz = Z; }
      }
    }

    // paving width smoothing
    const pw = st.map((o, i) => Math.min(o.pave, room[i]));
    for (let i = 0; i < n; i++) if (-turn[i] > 0.3) pw[i] = Math.min(pw[i], st[i].pr ? 4 : 1.5);
    // hold the narrowest width over a short window so bands end square instead of tapering
    const sq = pw.map((_, i) => {
      let v = pw[i];
      for (let k = i - 1; k >= 0 && st[i].s - st[k].s < 8; k--) if (st[k].pave > 0) v = Math.min(v, pw[k]);
      for (let k = i + 1; k < n && st[k].s - st[i].s < 8; k++) if (st[k].pave > 0) v = Math.min(v, pw[k]);
      return v;
    });
    st.forEach((o, i) => (o.pave = sq[i]));

    if (closed) st.push({ ...st[0], s: s + Math.hypot(st[0].x - st[n - 1].x, st[0].z - st[n - 1].z) });
    const run: Run = { st, closed, wy, own };
    this.runs.push(run);

    for (let i = 0; i + 1 < st.length; i++) {
      const a = st[i], b = st[i + 1], e = Math.max(a.d, b.d, a.pave, b.pave) + 1;
      this.segs.insert({ minX: Math.min(a.x, b.x) - e, minZ: Math.min(a.z, b.z) - e, maxX: Math.max(a.x, b.x) + e, maxZ: Math.max(a.z, b.z) + e }, { r: run, i });
    }
    // inset holes and painted aprons in chunks
    let hole: number[] = [], holeIn: number[] = [];
    const flushHole = () => { if (hole.length >= 4) { for (let i = holeIn.length - 2; i >= 0; i -= 2) hole.push(holeIn[i], holeIn[i + 1]); this.model.addHole(hole, 'inset'); } hole = []; holeIn = []; };
    for (let i = 0; i + 1 < st.length; i++) {
      const a = st[i], b = st[i + 1];
      if (segInset(a, b)) {
        // tuck 0.6 m inside the retaining edge so terrain meets geometry behind the lip; push seaward 1 m
        const put = (o: St) => { const d = Math.max(0, o.d - 0.05); hole.push(o.x - o.nx * 1, o.z - o.nz * 1); holeIn.push(o.x + o.nx * d, o.z + o.nz * d); };
        if (!hole.length) put(a);
        put(b);
        if (hole.length > 16) { flushHole(); put(b); }
      } else flushHole();
      if (i % 3 === 0 && a.pave > 0.5) {
        const j = Math.min(st.length - 1, i + 3);
        // in the corridor the lawn comes right up to the promenade
        const far = a.pr ? 0 : a.kind === 'promenade' ? 14 : a.kind === 'canal' || a.kind === 'wall' ? 3 : 9;
        const poly: number[] = [], inn: number[] = [];
        for (let k = i; k <= j; k++) { const o = st[k]; poly.push(o.x - o.nx * 3, o.z - o.nz * 3); const d = a.pr ? o.pave + 1 : Math.max(o.pave, Math.min(far, room[k % n] + 2)); inn.push(o.x + o.nx * d, o.z + o.nz * d); }
        for (let k = inn.length - 2; k >= 0; k -= 2) poly.push(inn[k], inn[k + 1]);
        this.addPaint(poly, [0, 0, a.paveMat === 'granite' ? 1 : 0.5]);
      }
    }
    flushHole();
  }

  private roadNear(x: number, z: number, m: number) {
    for (const k of this.cross.cell(x, z)) if (!k.walk && k.hard && segDist(x, z, k.ax, k.az, k.bx, k.bz) < k.hw + m) return true;
    return false;
  }

  private classify(o: St, sh: Shore, w: WaterArea | null, area: number, rm: number, idx: ReturnType<typeof coverIndex>, ux: number, uz: number) {
    const { x, z } = o, drop = o.top - o.wy, zone = zoneAt(x, z);
    const px = x + ux * 8, pz = z + uz * 8;
    let cover = '', cname = '';
    let best = -1;
    for (const c of this.city.coverAt(px, pz)) { const ci = idx.get(c); if (ci && ci.prio > best) { best = ci.prio; cover = c.kind; cname = c.name ?? ''; } }
    const works = cover === 'construction';
    let kind: Edge3;
    switch (sh.kind) {
      case 'promenade':
        kind = 'promenade';
        // Gardens by the Bay shoreline outside the bay core is planted and rock-armoured
        if (x > 1120 && z > -400 && z < 400 && (zone === 'open' || /Gardens/.test(cname))) kind = 'bank';
        else if (x > 1350 && works) kind = 'wall';
        else if (works && /NS Square/.test(cname)) kind = 'wall';
        else if (x > 480 && x < 805 && z > -640 && z < -500 && works) kind = 'wall';
        else if (z < -1500 && x > 1300 && cover !== 'park') kind = 'wall';
        break;
      case 'quay': kind = 'quay'; break;
      case 'canal': kind = 'canal'; break;
      case 'wall': kind = this.bay && x > 640 && x < 760 && z > -410 && z < -290 ? 'pool' : 'wall'; break;
      case 'revetment':
        kind = sh.water === 'sea' && (zone === 'port' || x < -150) ? 'wall' : 'revetment';
        if (z > 1560 && x > 500 && x < 900) kind = 'wall'; // Marina South Pier apron
        break;
      default:
        kind = 'bank';
        if (/canal/i.test(w?.name ?? '') || (x < -2000 && z < -900 && z > -1200)) kind = 'canal';
        else if (x > 600 && x < 760 && z > -400 && z < -300) kind = 'pool'; // ArtScience lily pond
        else if (sh.water === 'reflecting_pool' || sh.water === 'swimming_pool' || sh.water === 'reservoir' && area < 3000) kind = 'pool';
        else if (zone !== 'open' && area < 2500) kind = 'pool';
    }
    const core = (x > -150 && x < 1100 && z > -800 && z < 400);
    o.lit = core || (kind === 'quay' && x > -1500);

    switch (kind) {
      case 'promenade': o.rail = 'steel'; o.pave = core ? 7 : 5; o.paveMat = 'granite'; break;
      case 'quay': o.rail = 'iron'; o.pave = 6; o.paveMat = x > -620 && x < -150 && z > -740 && z < -290 && isSouth(o) ? 'brick' : 'sett'; break;
      case 'wall': o.rail = zone === 'port' && !core ? 'none' : works ? 'none' : 'pipe'; o.pave = works ? 0 : 2.5; o.paveMat = 'concrete'; o.lit = false; break;
      case 'canal': o.rail = 'pipe'; o.pave = 1.5; o.paveMat = 'concrete'; o.lit = false; break;
      case 'pool': o.rail = 'none'; o.pave = 3; o.paveMat = 'granite'; break;
      case 'revetment': o.d = clamp(drop * 1.6, 1.5, 6) * (0.85 + 0.3 * noise(x / 30, z / 30)); o.rail = 'none'; o.lit = false; break;
      case 'bank': o.d = clamp(drop * 2.2, 1.5, 8); o.lit = false; break;
    }
    if (core && kind === 'quay' && x > -60) o.paveMat = 'granite';
    // timber boardwalk along The Shoppes waterfront (OSM surface=wood walks)
    if (kind === 'promenade' && x > 440 && x < 665 && z > -262 && z < 80) { o.paveMat = 'timber'; o.pave = 12; }
    if (this.bay && (kind === 'promenade' || kind === 'quay')) {
      o.pr = precinctAt(x + ux * 3, z + uz * 3);
      const f = frontAt(x, z, o.pr);
      if (f) { o.front = f[0]; o.rail = f[1]; o.lit = true; }
      else if (kind === 'promenade' && !core) { o.front = 'outer'; o.lit = true; }
      if (o.pr && precinct(o.pr).ground === 'paved') o.pave = 12;
      else if (o.pr) o.pave = o.front === 'promontory' ? 6 : 5;
    }

    if ((kind === 'promenade' || kind === 'quay') && o.open && !o.under && drop > 1.8 && drop < 4.5) {
      const r = onReach(x, z);
      if (r && rm >= r[1] + 0.5) { kind = r[0]; o.d = r[1]; if (!o.front || o.front === 'outer') o.rail = kind === 'lowwalk' ? 'iron' : 'steel'; o.pave = Math.max(o.pave, r[1] + 3); }
    }
    if (!o.open) { o.rail = 'none'; if (kind === 'bank' || kind === 'revetment') o.d = 0; }
    if (rm <= 0) o.rail = 'none';
    o.kind = kind;
  }
}

/** True when travel direction puts land on the Boat Quay (south-west) bank. */
const isSouth = (o: St) => o.nx < 0 || o.nz > 0.5;
export const segInset = (a: St, b: St) => isInset(a.kind) && a.kind === b.kind && a.d > 0.01 && b.d > 0.01;
export const segKind = (a: St, b: St): Edge3 => (segInset(a, b) || !isInset(a.kind) ? a.kind : !isInset(b.kind) ? b.kind : a.paveMat === 'granite' || a.paveMat === 'timber' ? 'promenade' : 'quay');

/** Height of the lowered floor of an inset reach. */
export function lowY(o: St, kind: Edge3) {
  const drop = o.front === 'bayfront' ? 1.2 : kind === 'steps' ? Math.min(1.9, o.top - o.wy - 0.9) : Math.min(1.5, o.top - o.wy - 1.2);
  return o.top - drop;
}
/** Cross-section measures shared by the mesher and the height query. */
export function insetShape(o: St, kind: Edge3) {
  if (kind === 'steps') return { floor: 0.6, n: o.front === 'bayfront' ? 4 : 5 };
  return { floor: o.d * 0.72, n: 2 };
}
/** Walking height inside an inset reach at `off` metres inland, as a smooth ramp over the steps. */
export function insetY(o: St, kind: Edge3, off: number) {
  const y0 = lowY(o, kind), { floor } = insetShape(o, kind);
  return off <= floor ? y0 : y0 + (o.top - y0) * clamp((off - floor) / (o.d - floor), 0, 1);
}

/** Join shore pieces that continue one another. */
function chain(shores: Shore[]) {
  const key = (x: number, z: number) => `${Math.round(x * 50)}_${Math.round(z * 50)}`;
  const list = shores.filter((s) => s.pts.length >= 4);
  const start = new Map<string, Shore>(), end = new Set<string>();
  for (const s of list) { start.set(key(s.pts[0], s.pts[1]), s); end.add(key(s.pts[s.pts.length - 2], s.pts[s.pts.length - 1])); }
  const used = new Set<Shore>(), out: { pts: Flat2; kinds: Shore[]; closed: boolean }[] = [];
  const walk = (s0: Shore) => {
    const pts: number[] = [s0.pts[0], s0.pts[1]], kinds: Shore[] = [];
    let s: Shore | undefined = s0, closed = false;
    while (s) {
      used.add(s);
      for (let i = 2; i < s.pts.length; i += 2) { pts.push(s.pts[i], s.pts[i + 1]); kinds.push(s); }
      const k = key(pts[pts.length - 2], pts[pts.length - 1]);
      if (k === key(pts[0], pts[1])) { closed = true; break; }
      s = start.get(k);
      if (s && used.has(s)) s = undefined;
    }
    out.push({ pts, kinds, closed });
  };
  for (const s of list) if (!end.has(key(s.pts[0], s.pts[1]))) walk(s);
  for (const s of list) if (!used.has(s)) walk(s);
  return out;
}

export const layoutOf = (city: City) => city.memo('ground.layout', () => new Layout(city));
