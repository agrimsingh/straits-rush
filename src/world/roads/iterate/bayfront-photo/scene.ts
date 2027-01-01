// The streetscape of Bayfront Avenue between s 2785 and 3182.
import type { CrowdSpot } from '../../../crowds/api';
import type { Plan } from '../../../lookdev/trials/fixtures2/plan';
import type { PlantSpec } from '../../../vegetation/core/api';
import type { RoadFeature } from '../../sim/api';
import {
  COVER, GREEN, L, LOOSE, Pen, RED, Rng, SIGN, TALL, WINE, Xf, add, bench, bin, bollard, bush, busPole, cabinet, clump, directionBoard, grass, guardRail, hedge, lerp, lightbox, norm, off, palm, planter, railing, roadSign, shrub, soil, stations, wayfinding,
  type Foliage, type St, type V,
} from './kit';
import type { Roof } from './hook';
import { BEDS, BESIDE, LINKWAY, LINK_BRANCH, LINK_NEAR, ROWS, STOPS, type XZ } from './layout';
import { MODE } from './material';

export interface Lamp { p: V; c: V; k: number; r: number; /** Downward bias: 0 omni, 1 straight down. */ down?: number }
export interface Zone { ring: XZ[]; kind: 'roof' | 'solid' | 'bed' }
export interface Look { tall: number; dense: number; gantry: boolean; palms: boolean; /** Height of the planter walls. */ raise: number; near: boolean; trees: number }

const NEUTRAL: V = [1.0, 0.96, 0.9];
const CHUNK = 110;

export class Street {
  readonly chunks = new Map<number, Pen>();
  lamps: Lamp[] = [];
  /** Lamps that also light people standing under the roofs. */
  live: Lamp[] = [];
  halos: { p: V; c: V; k: number; size: number }[] = [];
  zones: Zone[] = [];
  roofs: Roof[] = [];
  people: CrowdSpot[] = [];
  trees: PlantSpec[] = [];
  count: Record<string, number> = {};
  readonly rng = new Rng(2900);
  private g = new Pen();
  private fixed: [number, number, number][] = [];

  constructor(readonly P: Plan, readonly look: Look, feats: RoadFeature[]) {
    for (const p of P.posts) this.fixed.push([p.base[0], p.base[2], 0.9]);
    for (const s of P.gantries) for (const sd of [1, -1]) { const p = P.out(s, sd, 1.4); this.fixed.push([p[0], p[2], 1.1]); }
    for (const b of P.bodies) if (b.tag === 'link-column') this.fixed.push([(b.box[0] + b.box[2]) / 2, (b.box[1] + b.box[3]) / 2, 1.5]);
    for (const b of P.banks) if (b.mast) this.fixed.push([b.mast.base[0], b.mast.base[2], 0.8]);
    const link = this.look.near ? LINK_NEAR : LINKWAY;
    this.linkway(link, 3.5); if (!this.look.near) this.linkway(LINK_BRANCH, 3.6);
    for (const s of STOPS) {
      if (s.s0 !== undefined) {
        const a = P.out(s.s0, s.side!, s.col!), b = P.out(s.s1!, s.side!, s.col!), c = P.p((s.s0 + s.s1!) / 2, 0);
        this.shelter(a, b, c, s.front, s.back, s.wall);
      } else this.shelter([s.a![0], 4, s.a![1]], [s.b![0], 4, s.b![1]], P.p(2880, 0), s.front, s.back, s.wall);
    }
    this.furniture(feats);
    const edge = (s: number, side: number, e: number, inset: number) => (inset ? Math.max(e, P.free(s, side) - inset) : e);
    for (const [s0, s1, side, e, gap, sp, h, inset] of ROWS) for (let s = s0; s <= s1; s += gap) {
      const p = P.out(s + this.rng.r(-1, 1), side, Math.min(edge(s, side, e, inset), P.free(s, side) - 1.5));
      this.tree(p[0], p[2], sp, h * this.rng.r(0.92, 1.08), gap * 0.6);
    }
    for (const b of BEDS) if (!(this.look.near && b.style === 'deep')) this.bed(b.style, b.pts);
    for (const [style, s0, s1, side, e, w, inset] of BESIDE) {
      const pts: number[] = [];
      for (let s = s0; s <= s1; s += 3) {
        const a = edge(s, side, e, inset), d = Math.min(w, P.free(s, side) - a - 0.4);
        if (d < 1.4) { if (pts.length > 9) this.bed(style, pts); pts.length = 0; continue; }
        const p = P.out(s, side, a + d / 2); pts.push(p[0], p[2], d);
      }
      if (pts.length > 9) this.bed(style, pts);
    }
    if (this.look.palms) this.grove(link);
  }

  private use(x: number, z: number) {
    const s = this.P.loc(x, z)?.s ?? 2900, k = Math.max(0, Math.floor((s - 2780) / CHUNK));
    let g = this.chunks.get(k); if (!g) this.chunks.set(k, (g = new Pen()));
    g.f = new Xf(); g.ao = 1; g.fill = [0, 0, 0]; g.recv = 1;
    return (this.g = g);
  }
  private tally(k: string) { this.count[k] = (this.count[k] ?? 0) + 1; }
  ground(x: number, z: number) { return this.P.city.ground(x, z, 4.5).y; }
  private at(x: number, z: number, h = 0): V { return [x, this.ground(x, z) + h, z]; }
  /** Metres outside the barrier. */
  out(x: number, z: number) { return this.P.loc(x, z)?.out ?? 99; }
  blocked(x: number, z: number, r: number) { return this.fixed.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + r); }
  inside(x: number, z: number, kinds: Zone['kind'][] = ['roof', 'solid', 'bed']) { return this.zones.some((q) => kinds.includes(q.kind) && inRing(x, z, q.ring)); }
  private zone(f: Xf, x0: number, z0: number, x1: number, z1: number, kind: Zone['kind']) {
    this.zones.push({ kind, ring: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => { const p = f.p(x, 0, z); return [p[0], p[2]] as XZ; }) });
  }
  private lamp(p: V, c: V, k: number, r: number, down = 0, halo = 0) {
    const l = { p, c, k, r, down }; this.lamps.push(l);
    if (halo) this.halos.push({ p, c, k: halo, size: 0.9 });
    return l;
  }
  private person(f: Xf, x: number, z: number, pose: string, yaw = 0, seat?: number, style = 'commuter') {
    const p = f.p(x, 0.06, z);
    this.people.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: f.heading(yaw), pose, style, ...(seat ? { seatHeight: seat } : {}) });
  }

  /** A street tree of the city's own kind, where none stands nearby. */
  private tree(x: number, z: number, species: string, height: number, clear: number, lift = 0) {
    const y = this.ground(x, z) + lift, k = this.P.city.ground(x, z, 4.5).kind;
    if (k === 'road' || k === 'junction' || this.out(x, z) < 4 || this.blocked(x, z, 1) || this.inside(x, z, ['roof', 'solid'])) return;
    if (this.trees.some((t) => Math.hypot(t.position[0] - x, t.position[2] - z) < Math.min(clear, 6))) return;
    if (this.P.solid(x, z, y + 0.5, y + 14) || this.P.city.trunks.some((t) => t.height > 6 && Math.hypot(t.x - x, t.z - z) < clear)) return;
    this.trees.push({ species, position: [x, y, z], height, ...(species === 'hopea' ? { crown: height * 0.6 } : {}), indoor: this.look.trees });
    this.fixed.push([x, z, 0.2]); this.tally('tree');
  }

  /** Paving that follows the ground under a frame. */
  private paving(f: Xf, x0: number, z0: number, x1: number, z1: number, lift = 0.06, k = 1.3) {
    const g = this.g, nu = Math.max(1, Math.ceil((x1 - x0) / 0.8)), nv = Math.max(1, Math.ceil((z1 - z0) / 0.8)), base = g.b.n;
    g.tint(L.pave, [k, k, k * 0.98], 0.3);
    const y = (x: number, z: number): V => { const p = f.p(x, 0, z); return [p[0], this.ground(p[0], p[2]) + lift, p[2]]; };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const x = x0 + ((x1 - x0) * i) / nu, z = z0 + ((z1 - z0) * j) / nv;
      g.vw(y(x, z), [0, 1, 0], x, z, i === 0 || j === 0 || i === nu || j === nv ? 0.85 : 1);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i; g.quadIdx(a, a + nu + 1, a + nu + 2, a + 1); }
    g.tex(L.conc, 0xc0c0c0);
    const edge = (ax: number, az: number, bx: number, bz: number) => {
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
      for (let i = 0; i < n; i++) {
        const a = y(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n), b = y(ax + ((bx - ax) * (i + 1)) / n, az + ((bz - az) * (i + 1)) / n);
        g.quadW(add(a, [0, -0.4, 0]), add(b, [0, -0.4, 0]), b, a, 0.6);
      }
    };
    edge(x0, z1, x1, z1); edge(x1, z0, x0, z0); edge(x1, z1, x1, z0); edge(x0, z0, x0, z1);
  }

  /** Frame along a→b whose +z faces `toward` and whose y follows the slope of the ground. */
  private frame(a: V, b: V, toward: V) {
    const m = lerp(a, b, 0.5), d = norm([b[0] - a[0], 0, b[2] - a[2]]);
    let n: V = [-d[2], 0, d[0]];
    if (n[0] * (toward[0] - m[0]) + n[2] * (toward[2] - m[2]) < 0) n = [-n[0], 0, -n[2]];
    const f = Xf.facing([m[0], 0, m[2]], n[0], n[2]), half = Math.hypot(b[0] - a[0], b[2] - a[2]) / 2;
    const p0 = f.p(-half, 0, 0), p1 = f.p(half, 0, 0), y0 = this.ground(p0[0], p0[2]), y1 = this.ground(p1[0], p1[2]);
    const slope = (y1 - y0) / (2 * half);
    return { f: new Xf([f.x[0], slope, f.x[2]], [0, 1, 0], f.z, [m[0], (y0 + y1) / 2, m[2]]), half };
  }

  // ---------- covered linkway ----------
  private linkway(line: XZ[], W: number) {
    const H = 3.4, hw = W / 2;
    for (let i = 0; i + 1 < line.length; i++) {
      const a: V = [line[i][0], 0, line[i][1]], b: V = [line[i + 1][0], 0, line[i + 1][1]];
      const g = this.use(a[0], a[2]), { f, half } = this.frame(a, b, this.P.p(this.P.loc(a[0], a[2])?.s ?? 2840, 0));
      const x0 = -half - (i ? 0.5 : 0), x1 = half + (i + 2 < line.length ? 0.5 : 0);
      this.zone(f, x0, -hw, x1, hw, 'roof');
      const v0 = g.b.n;
      this.paving(f, x0, -hw + 0.1, x1, hw - 0.1);
      const v1 = g.b.n;
      const n = Math.max(1, Math.round((2 * half) / 5.4)), bay = (2 * half) / n;
      g.in(f, () => {
        // Roof slab with a deeper fascia, a drip lip and a recessed soffit.
        g.recv = 0.4; g.fill = [0.8, 0.78, 0.74];
        g.tex(L.soffit, 0xffffff, 0.2).face([x0, H + 0.08, -hw + 0.1], [x1, H + 0.08, -hw + 0.1], [x1, H + 0.08, hw - 0.1], [x0, H + 0.08, hw - 0.1], 0.9);
        g.fill = [0.22, 0.22, 0.22]; g.recv = 0.8;
        g.tex(L.clad, 0xffffff, 0.2);
        for (const s of [-1, 1]) {
          const z = s * hw;
          g.slab(x0, H - 0.06, Math.min(z, z - s * 0.12), x1, H + 0.32, Math.max(z, z - s * 0.12), 1.5, 0, 0.8);
          g.bx(x0, H + 0.32, Math.min(z + s * 0.03, z - s * 0.15), x1, H + 0.36, Math.max(z + s * 0.03, z - s * 0.15));
        }
        for (const x of [x0, x1 - 0.12]) g.bx(x, H - 0.04, -hw, x + 0.12, H + 0.32, hw);
        g.tex(L.conc, 0x9a9a9a).face([x0, H + 0.26, hw - 0.1], [x1, H + 0.26, hw - 0.1], [x1, H + 0.26, -hw + 0.1], [x0, H + 0.26, -hw + 0.1], 4);
        // Longitudinal beams and cross ribs under the soffit.
        g.recv = 0.6; g.fill = [0.45, 0.44, 0.42];
        g.tex(L.clad, 0xffffff, 0.2);
        for (const s of [-1, 1]) g.slab(x0 + 0.1, H - 0.16, s * (hw - 0.45) - 0.08, x1 - 0.1, H + 0.08, s * (hw - 0.45) + 0.08, 1.8, 4);
        for (let x = -half; x <= half + 0.01; x += bay / 3) g.bx(x - 0.05, H - 0.02, -hw + 0.12, x + 0.05, H + 0.08, hw - 0.12, 4);
        for (let k = 0; k <= n; k++) {
          const x = Math.max(-half + 0.4, Math.min(half - 0.4, -half + k * bay));
          for (const s of [-1, 1]) {
            const z = s * (hw - 0.45);
            g.tex(L.clad, 0xf4f4f2, 0.2).slab(x - 0.14, 0.2, z - 0.14, x + 0.14, H - 0.16, z + 0.14, 0.9, 12, 0.75);
            g.tex(L.conc, 0xb0aca4).cbox(x, -0.1, z, 0.38, 0.4, 0.38, 0.03, 0.6);
            g.tex(L.clad, 0xd8d6d0);
          }
          g.bx(x - 0.08, H - 0.14, -hw + 0.4, x + 0.08, H + 0.08, hw - 0.4, 4);
        }
        g.fill = [0, 0, 0]; g.recv = 1;
        for (let k = 0; k < n; k++) for (const q of [0.25, 0.75]) {
          const x = -half + (k + q) * bay;
          g.metal(0x999999).bx(x - 0.65, H + 0.02, -0.1, x + 0.65, H + 0.08, 0.1, 4);
          g.glow(0xfff0dc, 6).under(x - 0.6, -0.07, x + 0.6, 0.07, H + 0.015);
          // Strips hung below the front beam read from across the road.
          g.metal(0x999999).bx(x - 0.8, H - 0.22, hw - 0.52, x + 0.8, H - 0.16, hw - 0.38, 4);
          g.glow(0xfff2e2, 3.5).bx(x - 0.76, H - 0.27, hw - 0.5, x + 0.76, H - 0.22, hw - 0.4, 4);
        }
      });
      this.roofs.push({ kind: 'link', g, f, roof: f, half, x0, x1, back: hw, front: hw, H, n, bay, v0, v1, v2: g.b.n });
      for (let k = 0; k < n; k++) {
        const x = -half + (k + 0.5) * bay, l = this.lamp(f.p(x, H - 0.35, 0), NEUTRAL, 13, 11, 0.5, 0.15);
        if (k % 2 === 0) this.live.push(l);
        if (k % 3 === 1) this.person(f, x + 0.8, 0.4, k % 2 ? 'phone' : 'watch', 1.4, undefined, k % 2 ? 'tourist' : 'commuter');
        if (k % 4 === 2) this.person(f, x - 0.6, -0.5, 'talk', 0.8, undefined, 'tourist');
      }
      this.tally('linkway');
    }
  }

  // ---------- white cantilever bus shelter ----------
  private shelter(a: V, b: V, toward: V, front: number, back: number, wall: boolean) {
    const g = this.use(a[0], a[2]), { f, half } = this.frame(a, b, toward), r = this.rng;
    const H = 3.6, n = Math.max(2, Math.round((2 * half) / 6)), bay = (2 * half) / n;
    const rear = -back - (wall ? 1.3 : 0.4), fore = front + 0.5;
    this.zone(f, -half - 0.5, rear, half + 0.5, fore, 'roof');
    const v0 = g.b.n;
    this.paving(f, -half - 1, rear, half + 1, fore, 0.07, 1.3);
    const v1 = g.b.n;
    const cols = Array.from({ length: n }, (_, i) => -half + (i + 0.5) * bay);
    // The roof rises toward the road, so its lit underside shows from the circuit.
    const roof = new Xf(f.x, f.y, [f.z[0], 0.11, f.z[2]], f.o);
    g.in(f, () => {
      g.in(roof, () => {
        // Soffit in bays between the arms, brightest beside the strip of lights and falling off toward the spine.
        const ribs: number[] = []; for (let x = -half + bay / 4; x < half - 0.3; x += bay / 2) ribs.push(x);
        const edges = [-half + 0.1, ...ribs, half - 0.1], y = H + 0.14, top = H + 0.4, lit = front - 0.55;
        g.recv = 0.2; g.fill = [0.95, 0.93, 0.9];
        g.tex(L.soffit, 0xffffff, 0.1);
        for (let i = 0; i + 1 < edges.length; i++) {
          const a = edges[i], b = edges[i + 1];
          for (const [z0, z1, k0, k1] of [[-back + 0.1, -back * 0.55, 0.62, 0.8], [-back * 0.55, 0, 0.8, 0.55], [0, lit, 0.55, 1.1], [lit, front - 0.1, 1.1, 0.95]]) {
            g.face([a, y, z0], [b, y, z0], [b, y, z1], [a, y, z1], 1.6, k0, k1);
          }
        }
        // One continuous fascia with fine joints between its cladding panels.
        g.fill = [0.14, 0.14, 0.14]; g.recv = 0.5;
        g.tex(L.clad, 0xd4d2cc, 0.15);
        g.slab(-half, H + 0.08, front - 0.1, half, top, front, 3, 4, 0.8);
        g.slab(-half, H + 0.08, -back, half, top, -back + 0.1, 3, 4, 0.8);
        for (const x of [-half, half - 0.1]) g.slab(x, H + 0.08, -back + 0.1, x + 0.1, top, front - 0.1, 1.5, 52, 0.8);
        g.flat(0x8a8884);
        const np = Math.round((2 * half) / 2.4), pw = (2 * half) / np;
        for (let i = 1; i < np; i++) { const x = -half + i * pw; g.panel(x - 0.006, H + 0.09, x + 0.006, top - 0.01, front + 0.004); }
        g.tex(L.galv, 0xb8b8b4, 0.3).bx(-half - 0.02, top, front - 0.16, half + 0.02, top + 0.03, front + 0.02, 8);
        g.bx(-half - 0.02, top, -back - 0.02, half + 0.02, top + 0.03, -back + 0.16, 8);
        g.tex(L.conc, 0x8c8c8c).face([-half + 0.1, top - 0.04, front - 0.1], [half - 0.1, top - 0.04, front - 0.1], [half - 0.1, top - 0.04, -back + 0.1], [-half + 0.1, top - 0.04, -back + 0.1], 4);
        // Slim spine and tapered arms, two to a bay, running out flush with the fascia.
        g.fill = [0.5, 0.49, 0.47]; g.recv = 0.4;
        g.tex(L.clad, 0xc0beb8, 0.15).slab(-half + 0.1, H - 0.08, -0.12, half - 0.1, y, 0.12, 3, 4);
        g.tex(L.clad, 0xd8d6d0, 0.15);
        ribs.forEach((x, i) => { const w = i % 2 ? 0.1 : 0.14; g.arm(x, w, y, 0.12, 0.24, front - 0.1, 0.05); g.arm(x, w, y, -0.12, 0.24, -back + 0.1, 0.05); });
        // Linear lights between the arms.
        g.fill = [0, 0, 0]; g.recv = 1;
        for (let i = 0; i + 1 < ribs.length; i++) for (const z of [lit, -back * 0.55]) {
          const a = ribs[i] + 0.35, b = ribs[i + 1] - 0.35;
          g.metal(0xaaaaaa).bx(a, y - 0.03, z - 0.09, b, y, z + 0.09, 4);
          g.glow(0xfff4e6, z > 0 ? 3.2 : 2.2).under(a + 0.04, z - 0.07, b - 0.04, z + 0.07, y - 0.035);
        }
      });
      g.fill = [0.3, 0.3, 0.29]; g.recv = 0.55;
      for (const x of cols) {
        // Jointed square column: stacked cladding panels over a grey core.
        g.flat(0x8a8884).bx(x - 0.2, 0, -0.2, x + 0.2, H, 0.2, 12);
        g.tex(L.clad, 0xdcdad4, 0.15);
        const segs = 5, sh = (H - 0.05) / segs;
        for (let k = 0; k < segs; k++) g.cbox(x, k * sh + 0.006, 0, 0.44, sh - 0.012, 0.44, 0.015, k ? 0.75 + k * 0.07 : 0.6);
      }
      g.fill = [0, 0, 0]; g.recv = 1;
      // Street name on both ends and along the front.
      for (const s of [-1, 1]) g.in(roof.at(s * half, 0, front * 0.5, (s * Math.PI) / 2), () => g.plate(L.signs, SIGN.name, -0.95, H + 0.11, 0.95, H + 0.37, 0.02, 0.02, 0.3));
      g.in(roof, () => { for (const x of [-half + 4, half - 4]) g.plate(L.signs, SIGN.name, x - 1.0, H + 0.11, x + 1.0, H + 0.37, front + 0.02, 0.02, 0.3); });
      // Bollards along the kerb, benches between the columns.
      for (let x = -half + 0.6; x < half - 0.4; x += 1.5) { const p = f.p(x, 0, front + 0.15); if (!this.blocked(p[0], p[2], 0.1)) bollard(g, x, front + 0.15); }
      cols.forEach((x, i) => {
        if (i % 3 !== 2) bench(g, x + 1.3, front - 1.0);
        if (i % 4 === 1) g.in(f.at(x + bay / 2 - 0.2, 0, -0.6, Math.PI / 2), () => lightbox(g, 0, 0, L.posterA, L.posterB));
        if (i % 3 === 2) bin(g, x + 0.8, 0.1);
      });
      g.in(f.at(-half + 0.5, 0, front - 0.5, Math.PI / 2), () => busPole(g, 0, 0));
      g.in(f.at(half - 0.5, 0, front - 0.5, Math.PI / 2), () => busPole(g, 0, 0));
      if (wall) {
        // Low white wall behind the stop, with a coping and planted top.
        g.tex(L.wall, 0xd8d4cc, 0.1).slab(-half - 1, -0.3, rear - 0.3, half + 1, 1.1, rear, 1.5, 12, 0.65);
        g.tex(L.conc, 0xe8e4dc, 0.2).slab(-half - 1.03, 1.1, rear - 0.34, half + 1.03, 1.17, rear + 0.04, 3);
        g.flat(0x777777);
        for (let x = -half + 3; x < half; x += 6) g.bx(x - 0.01, 0, rear, x + 0.01, 1.0, rear + 0.005, 32);
      }
    });
    this.roofs.push({ kind: 'shelter', g, f, roof, half, x0: -half, x1: half, back, front, H, n, bay, v0, v1, v2: g.b.n });
    for (const x of cols) {
      const p = f.p(x, 0, 0); this.fixed.push([p[0], p[2], 0.5]); this.zone(f, x - 0.4, -0.4, x + 0.4, 0.4, 'solid');
      this.lamp(f.p(x + 1.2, H - 0.3, front * 0.55), NEUTRAL, 14, 10, 0.5, 0.12);
      this.live.push(this.lamp(f.p(x - 1.2, H - 0.3, -back * 0.3), NEUTRAL, 10, 10, 0.5));
    }
    cols.forEach((x, i) => {
      if (i % 3 !== 2) this.person(f, x + 1.0 + r.r(0, 0.6), front - 1.0, i % 2 ? 'sitphone' : 'sit', 0, 0.46, i % 2 ? 'tourist' : 'commuter');
      this.person(f, x - 1.2, front - 0.6, r.pick(['wait', 'phone', 'watch', 'cheer']), r.r(-0.4, 0.4), undefined, r.pick(['commuter', 'tourist', 'spectator']));
      if (wall) this.person(f, x + 0.4, -1.3, r.pick(['watch', 'photo', 'talk']), r.r(-0.6, 0.6), undefined, 'spectator');
    });
    if (wall) {
      // Shrubs showing over the wall.
      const line: V[] = []; for (let x = -half; x <= half + 0.01; x += 2) line.push(f.p(x, 0.5, rear - 0.75));
      hedge(g, stations(line, line.map(() => 1), 1.5), GREEN, 0, 0.9, 1.05, r, 0.1);
      this.zone(f, -half - 1, rear - 0.4, half + 1, rear + 0.1, 'solid');
    }
    this.tally('shelter');
  }

  // ---------- surveyed furniture ----------
  private furniture(feats: RoadFeature[]) {
    const P = this.P;
    const facing = (x: number, z: number, oncoming = false) => {
      const l = P.loc(x, z)!, c = P.p(l.s - (oncoming ? 40 : 0), 0);
      return Xf.facing(this.at(x, z), c[0] - x, c[2] - z);
    };
    const ok = (x: number, z: number, r = 0.3, clear = 1.2) => {
      const l = P.loc(x, z);
      if (!l || l.s < 2776 || l.s > 3185 || l.out < clear || l.out > 30) return false;
      const k = P.city.ground(x, z, 4.5).kind;
      return k !== 'road' && k !== 'junction' && !this.blocked(x, z, r) && !P.solid(x, z, 5, 8);
    };
    const gantries: RoadFeature[] = [];
    for (const q of feats) {
      const { x, z } = q;
      if (q.kind === 'erp') { const l = P.loc(x, z); if (l && l.s > 3100 && l.s < 3180 && l.out < 15) gantries.push(q); continue; }
      if (q.kind === 'guardRail' && q.pts) { this.rail(q.pts); continue; }
      if (q.kind === 'bollard') {
        if (!ok(x, z, 0.2) || this.inside(x, z)) continue;
        const g = this.use(x, z); g.in(Xf.yaw(this.at(x, z), 0), () => bollard(g, 0, 0, false)); this.tally('bollard');
      } else if (q.kind === 'cabinet') {
        let p: V = [x, 0, z];
        const l = P.loc(x, z); if (!l) continue;
        // Step back from the barrier where the surveyed spot falls on it.
        if (l.out < 2.2) p = P.out(l.s, Math.sign(l.d), 2.2);
        if (this.inside(p[0], p[2])) p = P.out(l.s, Math.sign(l.d), 7.0);
        if (!ok(p[0], p[2], 0.5)) continue;
        const g = this.use(p[0], p[2]), f = facing(p[0], p[2]);
        g.in(f, () => cabinet(g, 0, 0)); this.fixed.push([p[0], p[2], 0.8]); this.zone(f, -0.9, -0.6, 0.9, 0.6, 'solid'); this.tally('cabinet');
      } else if (q.kind === 'sign') {
        const kind = String(q.props?.subtype ?? ''), mount = String(q.props?.mount ?? ''), mean = String(q.props?.meaning ?? '');
        if (mount === 'signal' || kind === 'supplementary') continue;
        let p: V = [x, 0, z];
        const l = P.loc(x, z); if (!l) continue;
        // The board surveyed inside the chicane stands just outside the barrier.
        if (l.out < 2.4 && mount === 'two_poles') p = P.out(l.s, Math.sign(l.d) || 1, 3.0);
        if (!ok(p[0], p[2], 0.4, 1.5) || this.inside(p[0], p[2])) continue;
        const g = this.use(p[0], p[2]), f = facing(p[0], p[2], true);
        if (mount === 'two_poles') { g.in(f, () => (l.s < 2800 ? wayfinding(g) : directionBoard(g, 3.4, 1.6, 2.5))); this.fixed.push([p[0], p[2], 1.6]); this.zone(f, -1.8, -0.5, 1.8, 0.5, 'solid'); }
        else { g.in(f, () => roadSign(g, /No Entry|Stop/.test(mean) ? SIGN.noEntry : /U-Turn/.test(mean) ? SIGN.uturn : kind === 'warning' ? SIGN.warn : SIGN.left)); this.fixed.push([p[0], p[2], 0.4]); }
        this.tally('sign');
      } else if (q.kind === 'bikeParking' && ok(x, z, 1, 2)) {
        const g = this.use(x, z), f = facing(x, z);
        g.in(f.at(0, 0, -2.2), () => { g.metal(0xc0c4c8, 0.7); for (let i = -3; i <= 3; i++) g.tube([[i * 0.8, 0, -0.4], [i * 0.8, 0.7, -0.4], [i * 0.8, 0.8, -0.3], [i * 0.8, 0.8, 0.3], [i * 0.8, 0.7, 0.4], [i * 0.8, 0, 0.4]], 0.025, 5); });
      }
    }
    if (this.look.gantry && gantries.length) this.gantry(gantries);
  }

  private rail(pts: number[]) {
    const line: V[] = [];
    for (let i = 0; i < pts.length; i += 2) line.push([pts[i], 0, pts[i + 1]]);
    const l = this.P.loc(line[0][0], line[0][2]);
    if (!l || l.s < 2780 || l.s > 3190 || l.out > 30) return;
    const st = stations(line, line.map(() => 1), 2);
    const side = Math.sign(l.d) || 1, guard = l.s > 3100;
    // Keep each run outside the barrier.
    let run: V[] = [];
    const flush = () => {
      if (run.length > 1) {
        const g = this.use(run[0][0], run[0][2]);
        if (guard) { const m = run[run.length >> 1], c = this.P.p(this.P.loc(m[0], m[2])!.s, 0); guardRail(g, run, norm([c[0] - m[0], 0, c[2] - m[2]])); }
        else railing(g, run);
        this.tally('rail');
      }
      run = [];
    };
    for (const s of st) {
      const q = this.P.loc(s.p[0], s.p[2]);
      if (!q || q.out < -0.5 || Math.sign(q.d) !== side) { flush(); continue; }
      const p = q.out < 1.3 ? this.P.out(q.s, side, 1.3) : s.p;
      if (this.blocked(p[0], p[2], 0.2) || (guard && this.inside(p[0], p[2]))) { flush(); continue; }
      run.push(this.at(p[0], p[2]));
    }
    flush();
  }

  /** The pair of surveyed ERP gantries, carried across the circuit on legs outside the barriers. */
  private gantry(list: RoadFeature[]) {
    const P = this.P; let s = 0, d0 = Infinity, d1 = -Infinity;
    for (const q of list) {
      const pts = q.pts ?? [];
      for (let i = 0; i < pts.length; i += 2) { const l = P.loc(pts[i], pts[i + 1]); if (!l) continue; s = l.s; d0 = Math.min(d0, l.d); d1 = Math.max(d1, l.d); }
    }
    if (!s) return;
    const hw = P.hw(s); d0 = Math.min(d0, -hw - 1.6); d1 = Math.max(d1, hw + 1.6);
    const A = P.p(s, d0), B = P.p(s, d1), back = P.p(s - 20, 0), m = lerp(A, B, 0.5);
    const f = Xf.facing([m[0], m[1], m[2]], back[0] - m[0] + (m[0] - P.p(s, 0)[0]), back[2] - m[2] + (m[2] - P.p(s, 0)[2]));
    const half = (d1 - d0) / 2, H = 6.6, g = this.use(m[0], m[2]);
    // Which way local x runs along d.
    const sg = (f.p(1, 0, 0)[0] - m[0]) * (B[0] - A[0]) + (f.p(1, 0, 0)[2] - m[2]) * (B[2] - A[2]) > 0 ? 1 : -1;
    const X = (d: number) => sg * (d - (d0 + d1) / 2);
    g.in(f, () => {
      g.tex(L.galv, 0xd4d8dc, 0.5, MODE.metal);
      for (const x of [-half, half]) {
        for (const z of [-0.7, 0.7]) for (const dx of [-0.25, 0.25]) g.bar([x + dx, -0.5, z], [x + dx, H + 1.5, z], 0.14);
        for (let y = 0.5; y < H + 1; y += 1.4) { g.bar([x, y, -0.7], [x, y + 1.4, 0.7], 0.07); g.bar([x, y, -0.7], [x, y, 0.7], 0.07); }
      }
      for (const y of [H, H + 1.5]) for (const z of [-0.7, 0.7]) g.bar([-half, y, z], [half, y, z], 0.14);
      const n = Math.round((2 * half) / 1.6), w = (2 * half) / n;
      for (let i = 0; i < n; i++) {
        const x = -half + i * w, up = i % 2 ? [H, H + 1.5] : [H + 1.5, H];
        for (const z of [-0.7, 0.7]) { g.bar([x, up[0], z], [x + w, up[1], z], 0.07); g.bar([x, H, z], [x, H + 1.5, z], 0.07); }
        g.bar([x, H, -0.7], [x, H, 0.7], 0.07); g.bar([x, H + 1.5, -0.7], [x + w, H + 1.5, 0.7], 0.06);
      }
      g.tex(L.louvre, 0x999999).bx(-half, H + 0.05, -0.5, half, H + 0.1, 0.5);
      // Sign panel over the northbound lanes.
      const c = X(Math.max(2, hw * 0.3));
      g.tex(L.clad, 0xc8c8c8, 0.2).bx(c - 4.2, H - 0.3, 0.8, c + 4.2, H + 1.9, 0.92);
      g.pic(L.erp, SIGN.erp, 0.18).panel(c - 1.9, H - 0.2, c + 1.9, H + 1.8, 0.93);
      for (const k of [-3.05, 3.05]) g.pic(L.erp, SIGN.erpWarn, 0.18).panel(c + k - 1.0, H - 0.1, c + k + 1.0, H + 1.7, 0.93);
      for (let x = -half + 2; x < half - 1; x += 3.4) {
        g.tex(L.galv, 0x999999, 0.3).bx(x - 0.3, H - 0.45, -0.9, x + 0.3, H, -0.5);
        g.bx(x - 0.15, H - 0.3, 0.4, x + 0.15, H, 0.7);
      }
      for (const x of [-half, half]) g.tex(L.conc).cbox(x, -0.6, 0, 1.2, 1.1, 2.2, 0.05, 0.6);
    });
    for (const x of [-half, half]) { const p = f.p(x, 0, 0); this.fixed.push([p[0], p[2], 1.4]); this.zone(f, x - 0.8, -1.3, x + 0.8, 1.3, 'solid'); }
    this.tally('gantry');
  }

  // ---------- planting ----------
  bed(style: string, pts: number[]) {
    const line: V[] = [], ws: number[] = [];
    for (let i = 0; i < pts.length; i += 3) { line.push(this.at(pts[i], pts[i + 1])); ws.push(pts[i + 2]); }
    const all = stations(line, ws, 1.0), r = this.rng, T = this.look.tall, D = this.look.dense;
    for (const s of all) s.p[1] = this.ground(s.p[0], s.p[2]);
    const mid = all[all.length >> 1], lm = this.P.loc(mid.p[0], mid.p[2]);
    const toTrack = lm && this.out(mid.p[0] + mid.n[0], mid.p[2] + mid.n[2]) < lm.out ? 1 : -1;
    const free = (p: V, rad: number) => this.out(p[0], p[2]) > 0.9 + rad && !this.blocked(p[0], p[2], rad * 0.6) && !this.inside(p[0], p[2], ['roof', 'solid']);

    // Split where the bed meets the barrier or a structure.
    const runs: St[][] = []; let cur: St[] = [];
    for (const s of all) {
      const o = this.out(s.p[0], s.p[2]);
      if (o < 1.0 + s.w * 0.3 || this.inside(s.p[0], s.p[2], ['roof', 'solid'])) { if (cur.length > 3) runs.push(cur); cur = []; continue; }
      cur.push({ ...s, w: Math.min(s.w, 2 * (o - 0.8)) });
    }
    if (cur.length > 3) runs.push(cur);

    for (const run of runs) {
      const g = this.use(run[0].p[0], run[0].p[2]);
      const up = style === 'median' ? this.look.raise * 0.4 : style === 'deep' ? this.look.raise * 0.6 : this.look.raise;
      if (up > 0) { for (const s of run) s.p = [s.p[0], s.p[1] + up, s.p[2]]; planter(g, run, up); }
      soil(g, run);
      const L_ = run.filter((_, i) => i % 3 === 0 || i === run.length - 1);
      this.zones.push({ kind: 'bed', ring: [...L_.map((s) => off(s, -s.w / 2)), ...L_.reverse().map((s) => off(s, s.w / 2))].map((p) => [p[0], p[2]] as XZ) });
      this.tally('bed');
      const at = (u: number) => run[Math.max(0, Math.min(run.length - 1, Math.round(u)))];
      const spot = (u: number, o: number): V => { const a = at(Math.floor(u)), b = at(Math.floor(u) + 1), t = u - Math.floor(u); return lerp(off(a, o), off(b, o), t); };
      const N = run.length - 1, W = run.reduce((a, s) => a + s.w, 0) / run.length;
      const put = (u: number, o: number, rad: number, fn: (p: V) => void) => { const p = spot(Math.max(0, u), o); if (free(p, rad)) fn(p); };
      const scatter = (u0: number, u1: number, o0: number, o1: number, gap: number, fn: (p: V, t: number) => void, rad = 0.4) => {
        for (let u = u0 + r.r(0, gap * 0.6); u < u1; u += (gap / D) * r.r(0.8, 1.2)) {
          const rows = Math.max(1, Math.round(Math.abs(o1 - o0) / gap));
          for (let k = 0; k < rows; k++) { const t = (k + r.r(0.2, 0.8)) / rows; put(u + r.r(-0.2, 0.2), o0 + (o1 - o0) * t, rad, (p) => fn(p, t)); }
        }
      };
      const seg = (u0: number, u1: number, o: number, w: number, h: number, f: Foliage, rough = 0.06) => {
        let part: St[] = [];
        const end = () => { if (part.length > 2) hedge(g, part, f, o, w, h * T, r, rough); part = []; };
        for (let i = Math.round(u0); i <= Math.min(N, Math.round(u1)); i++) { if (free(off(run[i], o), Math.min(w / 2, 0.5))) part.push(run[i]); else end(); }
        end();
      };
      // o measured from the road-facing edge inward.
      const E = (d: number) => toTrack * (W / 2 - d);
      const palmAt = (u0: number, u1: number, o: number, gap: number, h0: number, h1: number, size: number) => {
        if (this.look.palms) scatter(u0, u1, o, o, gap, (p) => { if (!this.P.trunk(p[0], p[2], 2.2)) { palm(g, p, r.r(h0, h1), size * r.r(0.9, 1.1), r); this.tally('palm'); } }, 0.8);
      };

      const tallPalm = (gap: number, o: number) => {
        if (!this.look.palms) return;
        for (let u = r.r(2, gap * 0.6); u < N - 1; u += gap * r.r(0.8, 1.2)) {
          const p = spot(u, o);
          if (!this.trees.some((t) => Math.hypot(t.position[0] - p[0], t.position[2] - p[2]) < 4)) this.tree(p[0], p[2], 'foxtail-palm', r.r(6.5, 8), 3, up);
        }
      };

      if (style === 'median') {
        // Clipped dark red hedge alternating with massed shrubs and ornamental grass.
        for (let u = 0, k = 0; u < N - 2; k++) {
          const ln = Math.min(N - u, k % 2 ? r.r(6, 9) : r.r(10, 16));
          for (const s of [-1, 1]) seg(u, u + ln, s * (W / 2 - 0.55), 1.0, 0.5, k % 3 === 1 ? LOOSE : COVER, 0.12);
          if (k % 2 === 0) seg(u + 0.5, u + ln - 0.5, 0, Math.min(2.4, W * 0.58), r.r(0.95, 1.1), RED);
          else {
            seg(u, u + ln, 0, W * 0.55, 0.6, GREEN, 0.16);
            scatter(u, u + ln, -W * 0.25, W * 0.25, 1.3, (p) => {
              const v = r.next();
              if (v < 0.35) grass(g, p, r.r(0.9, 1.15) * T, r);
              else if (v < 0.7) clump(g, p, r.r(1.0, 1.3) * T, 'ti', r);
              else shrub(g, p, r.r(1.3, 1.7), r.r(0.8, 1.0) * T, r.p(0.6) ? LOOSE : WINE, r, false);
            });
          }
          u += ln;
        }
      } else if (style === 'red') {
        seg(0, N, E(W * 0.55), W * 0.7, 1.0, RED);
        seg(0, N, E(0.4), 0.6, 0.4, COVER, 0.12);
      } else if (style === 'mix' || style === 'walled') {
        // Dark red shrubs, low palms and groundcover, rising away from the kerb.
        for (let u = 0, k = 0; u < N - 2; k++) {
          const ln = Math.min(N - u, r.r(8, 14));
          seg(u, u + ln, E(0.65), 1.0, 0.55, k % 2 ? GREEN : COVER, 0.1);
          if (k % 2 === 0) seg(u, u + ln, E(W * 0.62), W * 0.5, r.r(1.0, 1.2), RED, 0.08);
          else {
            seg(u, u + ln, E(W * 0.62), W * 0.55, 0.8, k % 4 === 1 ? GREEN : LOOSE, 0.14);
            scatter(u, u + ln, E(1.4), E(W - 0.6), 1.5, (p, t) => {
              const v = r.next();
              if (v < 0.25) clump(g, p, r.r(1.1, 1.4) * T, 'ti', r);
              else if (v < 0.45) bush(g, p, 1.4, r.r(1.1, 1.4) * T, L.heliconia, r, 3);
              else shrub(g, p, r.r(1.4, 1.8), (0.9 + t * 0.4) * T, v < 0.7 ? LOOSE : v < 0.85 ? TALL : WINE, r, false);
            });
          }
          scatter(u, u + ln, E(W - 0.6), E(W - 0.6), 6, (p) => bush(g, p, r.r(1.8, 2.2), r.r(1.8, 2.3) * T, L.areca, r), 0.5);
          u += ln;
        }
        if (style === 'walled') { tallPalm(11, E(W - 0.5)); this.wall(run, E(W + 0.3), 1.5 - up); }
      } else if (style === 'loose') {
        for (let u = 0, k = 0; u < N - 2; k++) {
          const ln = Math.min(N - u, r.r(6, 11));
          seg(u, u + ln, E(W * 0.35), W * 0.6, 0.6, k % 3 === 2 ? LOOSE : COVER, 0.12);
          seg(u, u + ln, E(W * 0.72), W * 0.5, r.r(0.8, 1.0), k % 2 ? RED : GREEN, 0.1);
          scatter(u, u + ln, E(W * 0.5), E(W * 0.8), 2.2, (p) => {
            const v = r.next();
            if (v < 0.25) grass(g, p, r.r(1.0, 1.2) * T, r);
            else if (v < 0.5) clump(g, p, r.r(1.1, 1.4) * T, 'ti', r);
            else shrub(g, p, r.r(1.3, 1.7), r.r(0.9, 1.2) * T, v < 0.75 ? LOOSE : v < 0.9 ? TALL : WINE, r, false);
          });
          u += ln;
        }
      } else {
        // Layered forecourt planting in front of the linkway: hedge blocks, red shrubs and fan palms.
        for (let u = 0, k = 0; u < N - 2; k++) {
          const ln = Math.min(N - u, r.r(8, 12)), Wl = at(u + ln / 2).w, F = (d: number) => toTrack * (Wl / 2 - d);
          if (k % 2 === 0) seg(u + 0.5, u + ln - 0.5, F(1.0), 1.8, 1.0, RED);
          else seg(u, u + ln, F(1.0), 1.9, 0.85, GREEN, 0.1);
          seg(u, u + ln, F(3.0), 2.4, 1.0, k % 2 ? GREEN : LOOSE, 0.16);
          seg(u, u + ln, F(Math.max(4, Wl - 1.6)), Math.max(1.5, Wl - 4.4), 1.1, k % 2 ? LOOSE : GREEN, 0.16);
          scatter(u, u + ln, F(2.2), F(Wl - 0.8), 2.0, (p, t) => {
            const v = r.next(), h = (1.2 + t * 0.6) * T;
            if (v < 0.15) bush(g, p, 1.6, h, L.heliconia, r, 3);
            else if (v < 0.4) clump(g, p, h * 1.2, 'ti', r);
            else shrub(g, p, r.r(1.8, 2.4), h, v < 0.65 ? LOOSE : v < 0.85 ? TALL : WINE, r, false);
          }, 0.5);
          palmAt(u + 2, u + ln - 1, F(Wl * 0.6), 9, 1.2, 2.6, 1.7);
          u += ln;
        }
      }
    }
  }

  /** Low rendered wall along one edge of a bed, broken where something stands. */
  private wall(run: St[], o: number, h: number) {
    const g = this.use(run[0].p[0], run[0].p[2]);
    for (let i = 0; i + 1 < run.length; i++) {
      const a = off(run[i], o), b = off(run[i + 1], o);
      if (this.out(a[0], a[2]) < 2 || this.P.solid(a[0], a[2], 4.5, 7) || this.blocked(a[0], a[2], 0.3)) continue;
      const d = norm([b[0] - a[0], 0, b[2] - a[2]]), l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const f = new Xf(d, [0, 1, 0], [-d[2], 0, d[0]], a);
      g.in(f, () => {
        g.tex(L.wall, 0xe4e0d8, 0.1).bx(0, -0.9, -0.15, l + 0.02, h, 0.15, 15, 0.6);
        g.tex(L.conc, 0xd0ccc4, 0.2).bx(0, h, -0.19, l + 0.02, h + 0.08, 0.19, 3);
      });
    }
    this.tally('wall');
  }

  /** Tall silver fan palms standing behind the linkway, clear of the station entrance. */
  private grove(line: XZ[]) {
    const r = this.rng;
    for (let i = 0; i + 1 < line.length - 1; i++) {
      const a: V = [line[i][0], 0, line[i][1]], b: V = [line[i + 1][0], 0, line[i + 1][1]], { f, half } = this.frame(a, b, this.P.p(2830, 0));
      for (let x = -half + 3; x < half - 1; x += r.r(5, 8)) {
        const q = f.p(x, 0, -r.r(3.6, 5.5)), l = this.P.loc(q[0], q[2]);
        if (!l || (l.s > 2806 && l.s < 2832) || this.P.solid(q[0], q[2], 4.5, 12) || this.P.trunk(q[0], q[2], 2)) continue;
        const g = this.use(q[0], q[2]);
        palm(g, this.at(q[0], q[2]), r.r(4.5, 7), r.r(2.3, 2.8), r); this.tally('palm');
      }
    }
  }
}

export function inRing(x: number, z: number, ring: XZ[]) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
