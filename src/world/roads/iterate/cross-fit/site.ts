import type { CrowdSpot } from '../../../crowds/api';
import type { Material } from 'three';
import { G, Xf, type Buf, type V } from '../../../lookdev/stretch/dress/geo';
import { Route, Site } from '../../../lookdev/stretch/dress/site';
import type { PlantSpec, ResolvedPlant } from '../../../vegetation/core/api';
import type { Bed, Strip, Walk } from './structures';

export interface World {
  /** Height of the visible ground. */
  ground(x: number, z: number, near: number): number;
  /** True inside a standing building. */
  solid(x: number, z: number): boolean;
  /** Distance outside the driving corridor. */
  clear(x: number, z: number): number;
  /** True on a carriageway. */
  road(x: number, z: number): boolean;
  /** True where a kit prop, sign or lamp stands. */
  taken(x: number, z: number, r: number): boolean;
  /** True where a chevron board of the kit stands. */
  board(x: number, z: number, r: number): boolean;
  trunk(x: number, z: number, r: number): boolean;
  /** Where the South Bridge stretch's walkway before No. 199 begins: its two corners and roof height. */
  gable: { a: V; b: V } | null;
}

export type Ring = [number, number][];

/** Another finish for the same layout. `over.on` holds it while that layout is drawn. */
export interface Finish {
  walkway(f: Fit, g: G, o: Walk, draw: () => void): void;
  plinth(f: Fit, g: G, st: Strip): void;
  bed(f: Fit, g: G, st: Strip, o: Bed): void;
  pave(g: G, st: Strip, mat: number, h: number, line?: number): void;
  mass(st: Strip, h: number): void;
  laid(f: Fit): void;
  lit(b: Buf, f: Fit): void;
  material(m: Material): void;
  plants: ResolvedPlant[];
  dispose(): void;
}
export const over: { on: Finish | null } = { on: null };

/** Everything the fitted streetscape produces. */
export class Fit extends Site {
  veg: PlantSpec[] = [];
  lines: { species: string; pts: V[]; flip: boolean; scale?: number; lit?: number }[] = [];
  /** Footprints where city furniture and linkways give way. */
  masks: { ring: Ring; what: string[]; y0: number; y1: number }[] = [];
  /** Footprints cleared of city planting. */
  beds: { ring: Ring; all: boolean }[] = [];
  /** Footprints onlookers keep out of: quads at body height. */
  block: number[] = [];
  placed: Record<string, number> = {};
  /** Lit roofs: frame, half extents, roof height, bay length and colour. */
  roofs: { f: Xf; hl: number; hw: number; H: number; bay: number; n: number; c: V; k: number }[] = [];
  private pens = new Map<number, G>();

  constructor(route: Route, rects: Site['rects'], hi: boolean, readonly w: World, readonly bold: boolean) { super(route, rects, hi); }

  /** Pen for the stretch around `s`, reset to world space. */
  pen(s: number, f?: Xf): G {
    const k = !this.hi ? 0 : s < 140 ? 0 : s < 300 ? 1 : 2;
    let g = this.pens.get(k);
    if (!g) { g = new G(); g.q = this.hi ? 1 : 0.75; this.pens.set(k, g); }
    g.enc = 0; g.fill = [0, 0, 0]; g.recv = 1; g.ao = 1; g.f = f ?? new Xf();
    return g;
  }
  bufs() { return [...this.pens.values()].map((g) => g.b).filter((b) => b.tris); }
  tally(k: string, n = 1) { this.placed[k] = (this.placed[k] ?? 0) + n; }

  /** Point beside the route, seated on the ground. */
  at2(s: number, side: number, e: number, h = 0): V {
    const p = this.route.out(s, side, e); p[1] = this.w.ground(p[0], p[2], p[1]) + h; return p;
  }
  /** Point on the edge line, at the height of the track. */
  edge(s: number, side: number, e: number, h = 0): V { return this.route.out(s, side, e, h); }
  /** Frame beside the route whose +z faces the road. On the left, +x runs with the route. */
  face(s: number, side: number, e: number, yaw = 0): Xf {
    const f = this.route.face(s, side, e); f.o = [f.o[0], this.w.ground(f.o[0], f.o[2], f.o[1]), f.o[2]];
    return yaw ? f.at(0, 0, 0, yaw) : f;
  }
  /** Yaw that turns a roadside frame toward approaching drivers. */
  toward(side: number, a = Math.PI / 2) { return -side * a; }
  world(x: number, z: number, nx: number, nz: number): Xf { return Xf.facing([x, this.w.ground(x, z, 4), z], nx, nz); }
  /** Distance from the edge to the first wall. */
  room(s: number, side: number, max = 20) {
    for (let e = 0.5; e < max; e += 0.25) { const p = this.route.out(s, side, e); if (this.w.solid(p[0], p[2])) return e; }
    return max;
  }
  /** Free ground for a small object. */
  free(p: V, r = 0.3) { const [x, , z] = p; return !this.w.solid(x, z) && this.w.clear(x, z) > r && !this.w.taken(x, z, r) && !this.w.trunk(x, z, r); }

  light(p: V, hex: number, k: number, r: number, dir?: V) { this.lamp(p, hex, k * (this.bold ? 1.5 : 1), r, dir); }
  grow(species: string, p: V, height?: number, crown?: number, lit = 0) {
    this.veg.push({ species, position: p, height, crown, indoor: lit || undefined });
  }
  who(f: Xf, x: number, z: number, yaw: number, pose: string, seat?: number, style?: string) {
    const p = f.p(x, 0, z);
    const spot: CrowdSpot = { pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(yaw), pose, seatHeight: seat, style };
    this.people.push(spot);
  }
  ring(f: Xf, x0: number, z0: number, x1: number, z1: number): Ring {
    return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => { const p = f.p(x, 0, z); return [p[0], p[2]] as [number, number]; });
  }
  /** Footprint beside the route. */
  strip(s0: number, s1: number, side: number, e0: number, e1: number): Ring {
    const a: Ring = [], b: Ring = [], n = Math.max(1, Math.ceil((s1 - s0) / 8));
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n, p = this.route.out(s, side, e0), q = this.route.out(s, side, e1);
      a.push([p[0], p[2]]); b.push([q[0], q[2]]);
    }
    return [...a, ...b.reverse()];
  }
  /** Clear city furniture, linkway roofs and low planting from a footprint. */
  claim(ring: Ring, o: { roof?: boolean; trees?: boolean; what?: string[]; keep?: boolean } = {}) {
    const y = 4;
    this.masks.push({ ring, what: o.what ?? ['furniture'], y0: y - 1, y1: y + 5 });
    // Above the footway, so only linkway roofs go.
    if (o.roof) this.masks.push({ ring, what: ['walks'], y0: y + 1.8, y1: y + 6 });
    if (!o.keep) this.beds.push({ ring, all: !!o.trees });
  }
  /** Keep onlookers off a quad. */
  occupy(a: V, b: V, c: V, d: V) {
    for (const p of [a, b, c, a, c, d]) this.block.push(p[0], p[1] + 0.6, p[2]);
  }
}
