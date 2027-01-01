/** Parties that gather along the walkways of each area, and strollers on the stretch of Boat Quay the simulation leaves empty. Node-safe. */
import { BODY, CLIP, CrowdBuffer, STYLES } from '../../../world/crowds/shared/contract';
import type { City } from '../../../world/crowds/sim/city';
import { AT, Edge, K_WALK } from '../../../world/crowds/sim/network';
import { COVER, GREEN, PAVED, WATER } from '../../../world/crowds/sim/raster';
import { areaAt, QUAY_LANE, type Area } from './areas';
import { headingOf, rnd } from './cast';
import type { Lens } from './lens';

const BASE = 0x50000000;
const NIGHT = STYLES.indexOf('nightlife'), SHOP = STYLES.indexOf('shopper'), TOURIST = STYLES.indexOf('tourist'), HAWKER = STYLES.indexOf('hawker');

interface Member { x: number; z: number; h: number; clip: number; body: number }
interface Party { id: number; x: number; y: number; z: number; style: number; m: Member[] }
interface Stroller { g: number; s: number; dir: number; lat: number; speed: number }

/** The Boat Quay lane as a walkway. */
export function quayLane(floor: (x: number, z: number) => number) {
  const pts: number[] = [], n = QUAY_LANE.length / 4;
  for (let i = 0; i < n; i++) { const x = QUAY_LANE[i * 4]!, z = QUAY_LANE[i * 4 + 1]!; pts.push(x, floor(x, z), z); }
  const e = new Edge(pts, 1, false, 100);
  for (let i = 0; i < e.n; i++) { e.wl[i] = QUAY_LANE[i * 4 + 2]!; e.wr[i] = QUAY_LANE[i * 4 + 3]!; }
  return e;
}

/** Direction to the nearest cell of a kind within `reach`, or NaN. */
function seek(city: City, x: number, z: number, reach: number, want: (c: number) => boolean) {
  for (let d = 1; d <= reach; d += 1) for (let k = 0; k < 12; k++) {
    const a = (k / 12) * 6.2832, dx = Math.cos(a), dz = Math.sin(a);
    if (want(city.cell(x + dx * d, z + dz * d))) return headingOf(dx, dz);
  }
  return NaN;
}

function party(a: Area, id: number, x: number, y: number, z: number, face: number, along: number, view: boolean, ok: (x: number, z: number) => boolean): Party | null {
  const u = (s: number) => rnd(id, s), social = a.kind === 'drinks' || a.kind === 'nightlife';
  const q = u(1), n = social ? (q < 0.12 ? 1 : q < 0.5 ? 2 : q < 0.8 ? 3 : 4) : q < 0.22 ? 1 : q < 0.7 ? 2 : q < 0.92 ? 3 : 4;
  const style = social ? NIGHT : a.kind === 'grove' ? TOURIST : u(2) < 0.4 ? TOURIST : u(2) < 0.7 ? HAWKER : SHOP;
  const body = (k: number) => (u(20 + k) < (social ? 0 : a.kind === 'market' ? 0.2 : 0.12) ? BODY.senior : BODY.adult);
  const m: Member[] = [];
  // Beside the water or a shopfront people stand abreast; elsewhere in a loose ring.
  const abreast = view || (a.kind === 'market' && u(3) < 0.65) || (a.kind === 'grove' && u(3) < 0.8);
  const clip = view ? CLIP.watch : a.kind === 'market' ? (abreast ? CLIP.browse : CLIP.talk) : a.kind === 'grove' ? CLIP.watch : social && u(4) < 0.5 ? CLIP.drinkStand : CLIP.stand;
  const ax = -Math.sin(along), az = -Math.cos(along), R = n === 2 ? 0.5 : n === 3 ? 0.65 : 0.8, a0 = u(5) * 6.283;
  for (let k = 0; k < n; k++) {
    let px = x, pz = z, h = face + (u(30 + k) - 0.5) * 0.6;
    if (n > 1 && abreast) { const o = (k - (n - 1) / 2) * 0.85; px += ax * o; pz += az * o; }
    else if (n > 1) { const t = a0 + (k / n) * 6.283 + (u(40 + k) - 0.5) * 0.5; px += Math.cos(t) * R; pz += Math.sin(t) * R; h = headingOf(x - px, z - pz); }
    if (ok(px, pz)) m.push({ x: px, z: pz, h, clip: n === 1 && clip === CLIP.talk ? CLIP.stand : clip, body: body(k) });
  }
  return m.length ? { id, x, y, z, style, m } : null;
}

export class Extras {
  readonly buf = new CrowdBuffer(700);
  private at: [number, number] = [Infinity, Infinity];
  private tiles = -1;
  private parties: Party[] = [];
  private strollers: Stroller[] = [];
  private first = 0;
  private lane: Edge | null = null;
  private area: Area | null = null;
  private laid = new Map<number, Party[]>();
  /** How far along the lane each strolling group was moved to keep off the lens. */
  private moved = new Float32Array(256);

  get strolling() { return this.strollers.length > 0; }
  reset() { this.at = [Infinity, Infinity]; this.laid.clear(); }

  private lay(city: City, a: Area, e: Edge, key: number, share: number, own: boolean) {
    const had = this.laid.get(key);
    if (had) return had;
    const out: Party[] = [];
    // A layout is kept only once the map around the whole walkway has loaded.
    let whole = true;
    for (let i = 0; i < e.n; i += 4) if (!city.tileAt(e.x[i]! - 10, e.z[i]! - 10) || !city.tileAt(e.x[i]! + 10, e.z[i]! + 10) || !city.tileAt(e.x[i]! - 10, e.z[i]! + 10) || !city.tileAt(e.x[i]! + 10, e.z[i]! - 10)) { whole = false; break; }
    if (whole) this.laid.set(key, out);
    const gap = 100 / (a.gather * share);
    let s = rnd(key, 1) * gap;
    for (let k = 0; s < e.len - 1.5; k++, s += gap * (0.35 + 1.3 * rnd(key, 100 + k))) {
      const id = (Math.imul(key, 2654435761) ^ Math.imul(k + 1, 40503)) & 0x3fffff, u = (q: number) => rnd(id, q);
      const f = e.at(s), x = f.x, y = f.y, z = f.z, tx = f.tx, tz = f.tz, wl = f.wl, wr = f.wr;
      const far = Math.hypot(x - a.hub[0], z - a.hub[1]);
      if (far > a.reach || u(50) > 1.5 - far / a.reach || areaAt(x, z) !== a) continue;
      const lx = tz, lz = -tx;
      // Room to either side, read off the map where the walkway understates it.
      const room = (sg: number, w: number) => {
        if (own) return w;
        let d = 0;
        while (d < 7) { const c = city.cell(x + lx * sg * (d + 0.5), z + lz * sg * (d + 0.5)); if (c !== PAVED && !(c === COVER && d < 2) && !(a.kind === 'grove' && c === GREEN && d < 3)) break; d += 0.5; }
        return Math.max(d, Math.min(w, 1));
      };
      let sg = u(51) < 0.5 ? 1 : -1;
      const wet = a.kind === 'drinks' || a.kind === 'nightlife' ? seek(city, x, z, 9, (c) => c === WATER) : NaN;
      const view = wet === wet && u(52) < 0.45;
      if (view) sg = -Math.sin(wet) * lx - Math.cos(wet) * lz > 0 ? 1 : -1;
      let w = room(sg, sg > 0 ? wl : wr);
      if (w < 1.6 && !view) { sg = -sg; w = room(sg, sg > 0 ? wl : wr); }
      if (w < 1.4 && a.kind !== 'grove') continue;
      const lat = Math.max(Math.min(1.2, w - 0.4), w - (view ? 0.5 : own ? 0.5 + 0.4 * u(53) : 0.9 + 1.4 * u(53)));
      const px = x + lx * sg * lat, pz = z + lz * sg * lat;
      const ok = (qx: number, qz: number) => { const c = city.cell(qx, qz); return (c === PAVED || c === COVER || (a.kind === 'grove' && c === GREEN)) && Math.abs(city.floor(qx, qz) - y) < 0.4; };
      if (!ok(px, pz)) continue;
      const out_ = headingOf(lx * sg, lz * sg);
      const face = view ? wet : a.sight ? headingOf(a.sight[0] - px, a.sight[1] - pz) : a.kind === 'market' ? out_ : out_ + Math.PI;
      const p = party(a, id, px, city.floor(px, pz), pz, face, headingOf(tx, tz), view, ok);
      if (p) out.push(p);
    }
    return out;
  }

  /** Lays out the parties near the eye again when it has moved on. Returns true when it did. */
  follow(city: City | null, a: Area, x: number, z: number, share: number, blocked: (x: number, y: number, z: number) => boolean) {
    if (!city) return false;
    if (a === this.area && Math.hypot(x - this.at[0], z - this.at[1]) < 25 && city.tiles.size === this.tiles) return false;
    if (a !== this.area) this.laid.clear();
    this.at = [x, z]; this.tiles = city.tiles.size; this.area = a;
    const b = this.buf; b.count = 0; this.parties = [];
    if (share <= 0 || a.gather <= 0) { this.strollers = []; return true; }
    const take = (L: Party[]) => {
      for (const p of L) if (Math.abs(p.x - x) < 110 && Math.abs(p.z - z) < 110 && !blocked(p.x, p.y, p.z) && !this.parties.some((o) => Math.abs(o.x - p.x) < 3 && Math.hypot(o.x - p.x, o.z - p.z) < 3)) this.parties.push(p);
    };
    if (a.id === 'boat-quay') {
      this.lane ??= quayLane((qx, qz) => city.floor(qx, qz));
      take(this.lay(city, a, this.lane, 7, share, true));
    }
    const seen = new Set<Edge>(), edges: Edge[] = [];
    for (const t of city.tiles.values()) for (const e of t.edges) if (!seen.has(e)) { seen.add(e); edges.push(e); }
    edges.sort((p, q) => p.src - q.src);
    for (const e of edges) {
      if (e.cross || e.deck || e.kind !== K_WALK || e.len < 12) continue;
      const cls = city.src.graph.edges[e.src]?.footClass;
      if (a.kind !== 'grove' && cls !== 'pedestrian' && !(a.kind === 'market' && cls === 'path')) continue;
      if (a.kind === 'grove' && e.density < 0.02) continue;
      take(this.lay(city, a, e, e.src + 100, a.kind === 'grove' ? share * 0.6 : share, false));
    }
    // Empty spots the simulation prepared in the grove.
    if (a.kind === 'grove') for (const t of city.tiles.values()) for (const h of t.haunts) {
      if (h.stop || h.showOnly || h.deck || !h.look || areaAt(h.x, h.z) !== a || Math.hypot(h.x - x, h.z - z) > 140) continue;
      for (const s of h.slots) {
        const id = ((Math.round(s.x * 4) * 73856093) ^ (Math.round(s.z * 4) * 19349663)) & 0x3fffff;
        if (s.taken || rnd(id, 1) > share * 0.5 || s.party.some((q) => q.seat) || blocked(s.x, s.y, s.z)) continue;
        this.parties.push({ id, x: s.x, y: s.y, z: s.z, style: TOURIST, m: s.party.map((q) => ({ x: q.x, z: q.z, h: q.h, clip: q.clip, body: BODY.adult })) });
      }
    }
    for (const p of this.parties) {
      if (b.count + p.m.length > b.capacity - 120) break;
      p.m.forEach((q, k) => {
        const uid = BASE + p.id * 4 + k, i = b.add(uid, uid);
        b.x[i] = q.x; b.y[i] = p.y; b.z[i] = q.z; b.heading[i] = q.h; b.clip[i] = q.clip; b.body[i] = q.body; b.style[i] = p.style; b.party[i] = p.id + 1;
      });
    }
    this.first = b.count;
    this.strollers = [];
    if (a.id === 'boat-quay' && this.lane) {
      const L = this.lane.len, groups = Math.round((L / 100) * 9 * share);
      for (let g = 0; g < groups && b.count < b.capacity - 3; g++) {
        const s = rnd(g, 70) * L, dir = rnd(g, 71) < 0.5 ? 1 : -1, speed = 1.0 + 0.3 * rnd(g, 72), n = rnd(g, 73) < 0.35 ? 1 : rnd(g, 73) < 0.85 ? 2 : 3, lat = (rnd(g, 74) - 0.5) * 0.8;
        for (let k = 0; k < n; k++) {
          const id = 0x58000000 + g * 4 + k, i = b.add(id, id);
          b.clip[i] = CLIP.walk; b.style[i] = NIGHT; b.party[i] = g + 1;
          this.strollers.push({ g: g & 255, s: s + (k === 2 ? 1.1 : k * 0.2), dir, lat: lat + (k === 1 ? 0.7 : 0) - (n > 1 ? 0.35 : 0), speed });
        }
      }
    }
    return true;
  }

  private along(w: Stroller, time: number) { const L = this.lane!.len; return (((w.s + this.moved[w.g]! + w.dir * time * w.speed) % L) + L) % L; }
  /** How far across the lane a stroller keeps at the spot last read. */
  private across(w: Stroller) { return Math.max(Math.min(0, 0.5 - AT.wr), Math.min(Math.max(0, AT.wl - 0.5), w.lat + 0.3 * w.dir)); }

  /**
   * Moves any strolling group that would first appear in front of the lens a few steps along the lane.
   * Call when a view opens.
   */
  clear(time: number, lens: Lens) {
    const e = this.lane, L = this.strollers;
    if (!e) return;
    this.moved.fill(0);
    // Whether anyone of the group crowds the lens now or in the next moment.
    const near = (q: number, k = 1) => {
      for (let m = q; m < L.length && L[m]!.g === L[q]!.g; m++) {
        const w = L[m]!;
        for (let t = 0; t <= 1.5; t += 0.5) {
          e.at(this.along(w, time + t));
          const lat = this.across(w);
          if (lens.crowds(AT.x + AT.tz * lat, AT.y, AT.z - AT.tx * lat, k)) return true;
        }
      }
      return false;
    };
    const taken = (w: Stroller) => {
      const s = this.along(w, time);
      for (const o of L) if (o.g !== w.g && Math.abs(this.along(o, time) - s) < 2) return true;
      return false;
    };
    for (let q = 0; q < L.length; q++) {
      const w = L[q]!;
      if ((q && L[q - 1]!.g === w.g) || !near(q)) continue;
      e.at(this.along(w, time));
      const into = AT.tx * lens.fx + AT.tz * lens.fz >= 0 ? 1 : -1, al = lens.ahead(AT.x, AT.z), coming = w.dir !== into;
      // Those in view go on into it, where they are still seen. Those coming from behind, or passing the camera, wait or have passed behind it.
      const way = al < (coming ? 1.5 : 0.5) ? -into : into, on = way === into;
      for (let k = 0; k < 30 && near(q, on ? 1.1 : 1); k++) this.moved[w.g]! += way * 0.5;
      this.moved[w.g]! += way * (0.3 + rnd(w.g, 75));
      for (let k = 0; k < 3 && taken(w); k++) this.moved[w.g]! += way;
    }
  }

  /** Moves the strollers. Each party walks the lane end to end and starts over at the other end. */
  update(time: number) {
    const e = this.lane, b = this.buf;
    if (!e) return;
    for (let q = 0; q < this.strollers.length; q++) {
      const w = this.strollers[q]!, i = this.first + q, gone = time * w.speed;
      const s = this.along(w, time);
      e.at(s);
      const lat = this.across(w);
      b.x[i] = AT.x + AT.tz * lat; b.z[i] = AT.z - AT.tx * lat; b.y[i] = AT.y;
      b.heading[i] = headingOf(AT.tx * w.dir, AT.tz * w.dir); b.speed[i] = w.speed; b.travel[i] = gone % 1000;
      b.fade[i] = s < 2 || s > e.len - 2 ? 0 : 1;
    }
  }
}
