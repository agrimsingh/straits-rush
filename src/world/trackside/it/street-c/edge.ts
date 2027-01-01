// One side of a stretch, addressed by metres along the route and metres outside the barrier line.
import type { CrowdSpot } from '../../../crowds/api';
import { G, I, Rng, Xf, cross, dot, lerp, norm, sub, type Rect, type V } from '../../../lookdev/stretch/dress/geo';
import { SPECIES, headingAlong, type PlantSpec, type SpeciesId } from '../../../vegetation/core/api';
import type { Track } from '../../../../sim/track';
import { edgeAt } from '../street-b/layout';
import type { Slot } from './hold';
import type { Lane } from './site';

export interface Probe {
  /** Free metres outside the edge before a wall or a fixture that stays. */
  room(s: number, side: number): number;
  /** Height of the ground beside the route relative to the route surface. */
  dy(s: number, side: number, e: number): number;
  /** Distance from a point to the nearest standing trunk. */
  trunk(p: V): number;
  /** Whether a post, sign or trunk stands at a point. */
  post(p: V): boolean;
  /** Whether a roof at this point clears leaning trunks, low limbs and tall fixtures. */
  sky(p: V): boolean;
}

/** Ground this layer has built on. */
export interface Strip { a: number; b: number; side: number; e0: number; e1: number }

/** Everything a stretch adds to the scene. */
export class Out {
  g = new G();
  shade = new G();
  plants: PlantSpec[] = [];
  /** Places for spectators; `own` ones are filled by this layer, the rest wait for people moved aside. */
  slots: Slot[] = [];
  folk: CrowdSpot[] = [];
  strips: Strip[] = [];
  rng = new Rng(4411);
  constructor(readonly rects: Record<string, Rect[]>, readonly hi: boolean) { this.g.q = hi ? 1 : 0.75; }
  img(group: string, i = 0): Rect { const r = this.rects[group]; return r ? r[((i % r.length) + r.length) % r.length]! : [0, 0, 1, 1]; }
  pen(f: Xf = I) { const g = this.g; g.f = f; g.ao = 1; g.enc = 0; g.fill = [0, 0, 0]; return g; }
  person(f: Xf, x: number, z: number, yaw: number, pose: string, o: { seat?: number; style?: string; y?: number } = {}) {
    const p = f.p(x, o.y ?? 0, z);
    this.folk.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(yaw), pose, seatHeight: o.seat, style: o.style });
  }
  blob(f: Xf, x: number, z: number, w: number, d: number, a = 0.4, y = 0.03) {
    const g = this.shade, W = w / 2 + 0.3, D = d / 2 + 0.3; g.ao = a;
    g.quadW(f.p(x - W, y, z + D), f.p(x + W, y, z + D), f.p(x + W, y, z - D), f.p(x - W, y, z - D), 1, 1, [-1, -1, 1, -1, 1, 1, -1, 1]);
  }
  plant(species: string, p: V, height?: number, crown?: number, variant?: number) { this.plants.push({ species, position: p, height, crown, variant }); }
}

/** World quad wound to face `toward`. */
export function face(g: G, a: V, b: V, c: V, d: V, toward: V, ao0 = 1, ao1 = 1) {
  if (dot(cross(sub(b, a), sub(d, a)), toward) >= 0) g.quadW(a, b, c, d, ao0, ao1); else g.quadW(b, a, d, c, ao0, ao1);
}
export const UP: V = [0, 1, 0];

export class Edge {
  private cache = new Map<number, { x: number; y: number; z: number; lx: number; ly: number; lz: number; e: number }>();
  /** Height added to everything `at` returns, so a whole bay can sit on the ground beside the road. */
  lift = 0;
  constructor(readonly t: Track, readonly side: 1 | -1, readonly P: Probe, readonly o: Out, readonly lane: Lane) {}

  private st(s: number) {
    const k = Math.round(s * 20);
    let c = this.cache.get(k);
    if (!c) {
      const e = edgeAt(this.t, s, this.side);
      const a = this.t.pointAt(0, s, this.side * e, 0), b = this.t.pointAt(0, s, this.side * (e + 1), 0);
      this.cache.set(k, (c = { x: a.x, y: a.y, z: a.z, lx: b.x - a.x, ly: b.y - a.y, lz: b.z - a.z, e }));
    }
    return c;
  }
  /** Point `e` outside the edge and `h` above the route surface. */
  at(s: number, e: number, h = 0): V { const c = this.st(s); return [c.x + c.lx * e, c.y + c.ly * Math.min(e, 2) + h + this.lift, c.z + c.lz * e]; }
  /** Point `h` above the ground beside the route. */
  on(s: number, e: number, h = 0): V { const p = this.at(s, e); p[1] += this.P.dy(s, this.side, e) + h; return p; }
  centre(s: number): V { const p = this.t.pointAt(0, s, 0, 0); return [p.x, p.y, p.z]; }
  room(s: number) { return this.P.room(s, this.side); }
  /** Room along a run, ignoring the tightest tenth. */
  minRoom(a: number, b: number) { const r: number[] = []; for (let s = a; s <= b + 0.01; s += 1) r.push(this.room(s)); r.sort((p, q) => p - q); return r[Math.floor(r.length * 0.1)] ?? 0; }
  /** Unit vector toward the road. */
  inward(s: number): V { const c = this.st(s); return norm([-c.lx, 0, -c.lz]); }
  fwd(s: number): V { const d = sub(this.at(s + 0.5, 0), this.at(s - 0.5, 0)); return norm([d[0], 0, d[2]]); }

  /** Frame with +z toward the road. */
  frame(s: number, e: number, h = 0, ground = true): Xf { const n = this.inward(s); return Xf.facing(ground ? this.on(s, e, h) : this.at(s, e, h), n[0], n[2]); }
  /** Frame facing drivers `back` metres up the road. */
  toward(s: number, e: number, back = 30, h = 0): Xf { const p = this.on(s, e, h), c = this.centre(s - back); return Xf.facing(p, c[0] - p[0], c[2] - p[2]); }
  /** Sign of local x that points up the road, toward approaching drivers. */
  get back() { return this.side > 0 ? -1 : 1; }

  /** Frame at the middle of a module, +z to the road, and its length. */
  mod(a: number, b: number, e: number, h = 0, ground = false): [Xf, number] {
    const p = ground ? this.on(a, e, h) : this.at(a, e, h), q = ground ? this.on(b, e, h) : this.at(b, e, h);
    const d = sub(q, p), n = this.inward((a + b) / 2);
    let nx = -d[2], nz = d[0];
    if (nx * n[0] + nz * n[2] < 0) { nx = -nx; nz = -nz; }
    return [Xf.facing(lerp(p, q, 0.5), nx, nz), Math.hypot(d[0], d[2])];
  }

  /** Sweep a profile of [outward, up] from the road side over the top. */
  sweep(g: G, a: number, b: number, prof: readonly (readonly [number, number])[], step = 2, ao: number[] = [], caps = false) {
    const n = Math.max(1, Math.ceil((b - a) / step - 0.01));
    let acc = 0;
    for (let k = 0; k < prof.length - 1; k++) {
      const [o0, h0] = prof[k]!, [o1, h1] = prof[k + 1]!, l = Math.hypot(o1 - o0, h1 - h0);
      for (let i = 0; i < n; i++) {
        const u = a + ((b - a) * i) / n, v = a + ((b - a) * (i + 1)) / n;
        const A0 = this.at(u, o0, h0), B0 = this.at(v, o0, h0), A1 = this.at(u, o1, h1), B1 = this.at(v, o1, h1);
        const k0 = ao[k] ?? 1, k1 = ao[k + 1] ?? 1;
        if (this.side > 0) g.quadW(A0, B0, B1, A1, k0, k1, [u, acc, v, acc, v, acc + l, u, acc + l]);
        else g.quadW(B0, A0, A1, B1, k0, k1, [v, acc, u, acc, u, acc + l, v, acc + l]);
      }
      acc += l;
    }
    if (caps) for (const [s, sg] of [[a, -1], [b, 1]] as const) {
      const f = this.fwd(s), to: V = [f[0] * sg, 0, f[2] * sg], c = this.at(s, (prof[0]![0] + prof[prof.length - 1]![0]) / 2, Math.min(prof[0]![1], prof[prof.length - 1]![1]));
      for (let k = 0; k < prof.length - 1; k++) {
        const p = this.at(s, prof[k]![0], prof[k]![1]), q = this.at(s, prof[k + 1]![0], prof[k + 1]![1]);
        if (dot(cross(sub(p, c), sub(q, c)), to) >= 0) g.triW(c, p, q); else g.triW(c, q, p);
      }
    }
  }

  /** Soft contact shade along the foot of the edge. */
  foot(a: number, b: number, e0 = -0.7, e1 = 0.2, k = 0.45) {
    const g = this.o.shade, n = Math.max(1, Math.ceil((b - a) / 3)); g.ao = k;
    for (let i = 0; i < n; i++) {
      const u = a + ((b - a) * i) / n, v = a + ((b - a) * (i + 1)) / n;
      face4(g, this.at(u, e0, 0.04), this.at(v, e0, 0.04), this.at(v, e1, 0.04), this.at(u, e1, 0.04));
    }
  }

  /** Outer face of the kit over a run. */
  front(a: number, b: number) { return this.lane.max(this.lane.back, a, b); }
  top(a: number, b: number) { return this.lane.max(this.lane.top, a, b); }
  fans(a: number, b: number, e0 = 0, e1 = 16) { return this.lane.count(a, b, e0, e1); }
  /** Whether the ground between e0 and e1 at `s` is clear of posts and trunks. */
  clear(s: number, e0: number, e1: number) { for (let e = e0; e <= e1 + 0.01; e += Math.max(0.4, (e1 - e0) / Math.ceil((e1 - e0) / 0.8))) if (this.P.post(this.at(s, e))) return false; return true; }
  /** Runs between a and b clear of posts and trunks in the band e0..e1. */
  runs(a: number, b: number, e0: number, e1: number, min = 3): [number, number][] {
    const out: [number, number][] = []; let from = -1;
    for (let s = a; s <= b + 0.5; s += 0.5) {
      const ok = s <= b && this.room(s) >= e1 - 0.4 && this.clear(s, e0, e1);
      if (ok && from < 0) from = s;
      if (!ok && from >= 0) { const to = Math.min(b, s - 0.5); if (to - from >= min) out.push([from, to]); from = -1; }
    }
    return out;
  }

  /** Whether a roof over e0..e1 at `s` is clear of trees. */
  open(s: number, e0: number, e1: number) { for (let e = e0; e < e1 + 0.5; e += 0.8) if (!this.P.sky(this.at(s, Math.min(e, e1)))) return false; return true; }
  /** Parts of a run where a roof over e0..e1 clears the trees. */
  roofs(a: number, b: number, e0: number, e1: number, min = 4): [number, number][] {
    const out: [number, number][] = []; let from = -1;
    for (let s = a; s <= b + 0.5; s += 0.5) {
      const ok = s <= b + 0.01 && this.open(s, e0, e1);
      if (ok && from < 0) from = s;
      if (!ok && from >= 0) { const to = Math.min(b, s - 0.5); if (to - from >= min) out.push([from, to]); from = -1; }
    }
    return out;
  }

  /** A joined run of hedge or bed segments facing the road. */
  row(sp: SpeciesId, a: number, b: number, e: number, y: number, h: number, depth: number, variant?: number) {
    const info = SPECIES[sp], k = Math.max(0.5, Math.min(1.6, h / info.height)), len = b - a;
    if (len < 1) return;
    const n = Math.max(1, Math.round(len / (info.length * k * 0.95))), v = variant ?? this.o.rng.i(info.variants);
    for (let i = 0; i < n; i++) {
      const u = a + (len * i) / n, w = a + (len * (i + 1)) / n, p = this.at(u, e, y), q = this.at(w, e, y);
      const dx = q[0] - p[0], dz = q[2] - p[2];
      this.o.plants.push({ species: sp, position: lerp(p, q, 0.5), scale: Math.hypot(dx, dz) / info.length, crown: depth, heading: headingAlong(dx, dz) + (this.side > 0 ? Math.PI : 0), variant: v });
    }
  }
  /** One place to watch from. */
  slot(s: number, e: number, h: number, own: boolean) {
    const f = this.frame(s, e, h, false);
    if (this.P.trunk(f.o) < 0.4) return;
    this.o.slots.push({ x: f.o[0], y: f.o[1], z: f.o[2], h: f.heading(this.back * 0.3 + this.o.rng.r(-0.3, 0.3)), own });
  }
  strip(a: number, b: number, e0: number, e1: number) { this.o.strips.push({ a, b, side: this.side, e0, e1 }); this.lane.each(a, b, (i) => { this.lane.used[i] = Math.max(this.lane.used[i]!, e1); }); }
}

function face4(g: G, a: V, b: V, c: V, d: V) {
  if (cross(sub(b, a), sub(d, a))[1] >= 0) g.quadW(a, b, c, d, 1, 1, [0, -1, 0, -1, 0, 0, 0, 0]);
  else g.quadW(b, a, d, c, 1, 1, [0, -1, 0, -1, 0, 0, 0, 0]);
}
