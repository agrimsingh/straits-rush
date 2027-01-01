// What stands beside supertree-loop, and the pieces built over it. Geometry and light follow the garden
// edges, whose material every piece shares.
import type { CrowdSpot } from '../../../crowds/api';
import type { GardenFixture, PlantUplight } from '../../../lookdev/kits/gardenlight';
import type { Cell } from '../../../lookdev/stretch/nature/assets';
import type { Glow, SpanApi } from '../../../lookdev/trials/garden-a/span';
import type { DenseTree, V2 } from '../../../vegetation/dense/types';
import { add, cross, dot, Geo, GLOW, len, lift, mul, norm, Rng, sub, UP, type Lamp, type V } from '../garden/geo';
import { LEAFY, spike, WARM, type St } from '../garden/kit';
import type { Plant } from '../garden/plants';

export const flat = (a: V, b: V): V => norm([b[0] - a[0], 0, b[2] - a[2]]);
export const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!);
export const COOL: V = [0.85, 0.95, 1.2];

/** Local frame: x to the viewer's right, y up, z toward the viewer. */
export interface F { (x: number, y: number, z: number): V; o: V; x: V; z: V }
export function frame(o: V, face: V): F {
  const z = norm([face[0], 0, face[2]]), x: V = [z[2], 0, -z[0]];
  const f = ((a: number, y: number, b: number): V => [o[0] + x[0] * a + z[0] * b, o[1] + y, o[2] + x[2] * a + z[2] * b]) as F;
  f.o = o; f.x = x; f.z = z;
  return f;
}

/** Ground given over to a structure. `back` moves tall trees that many metres out from the path; `flag` also takes down a pen flag. */
export interface Clear { poly: V2[]; box: [number, number, number, number]; trees: boolean; low: boolean; edge: boolean; props: boolean; top: number; low0: number; y: number; back: number; flag: boolean }
type ClearOpts = Partial<Pick<Clear, 'trees' | 'low' | 'edge' | 'props' | 'top' | 'low0' | 'back' | 'flag'>>;

type Sp = readonly [form: string, species: string, h: number, crown: number, clear: number, look: string];
const SP = {
  livistona: ['fan-palm', 'livistona', 9, 4.8, 5, 'fan palm on a slim trunk'],
  cane: ['cluster-palm', 'cane', 5.5, 4.5, 2, 'clumping feather palm'],
  bamboo: ['bamboo', 'bamboo', 8, 5, 2, 'golden bamboo clump'],
} satisfies Record<string, Sp>;
export type Species = keyof typeof SP;
const LEAF: V = [1, 0.76, 0.46];
export interface Spot { s: number; side: number; o: number; p: V }

function inPoly(P: V2[], x: number, z: number) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i]!, b = P[j]!;
    if ((a[1] > z) !== (b[1] > z) && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
export const hits = (c: Clear, x: number, z: number) => x > c.box[0] && z > c.box[1] && x < c.box[2] && z < c.box[3] && inPoly(c.poly, x, z);

interface FanSet { n: number; x: Float32Array; y: Float32Array; z: Float32Array }
interface Fans { defs(): Iterable<{ id: string; spots?: readonly CrowdSpot[] }>; sets: Map<string, FanSet> }

export class World {
  readonly pieces: Piece[] = [];
  readonly clears: Clear[] = [];
  readonly fans: CrowdSpot[] = [];
  /** People already standing beside the route. */
  readonly people: Spot[] = [];
  readonly poles: Spot[] = [];
  readonly grown: DenseTree[] = [];
  readonly lit: PlantUplight[] = [];
  readonly spill: GardenFixture[] = [];
  readonly R = new Rng(4242);
  /** Rocks borrowed from the Heritage Gardens stretch. */
  readonly moved: { name: string; p: V; k: number; rot: number }[] = [];
  borrow(name: string, p: V, k = 1) { this.moved.push({ name, p, k, rot: this.R.r(0, 6.28) }); }
  private hint = 0;
  private byS = new Map<number, Spot[]>();

  constructor(readonly api: SpanApi, readonly plants: Record<string, Plant>, readonly cells: Record<string, Cell>[]) {
    const fans = (window as unknown as { __crowds?: { sim?: { fans?: Fans } } }).__crowds?.sim?.fans;
    const note = (p: V) => { const q = this.spot(p); if (q.o < 14) { this.people.push(q); const k = Math.floor(q.s); const l = this.byS.get(k); if (l) l.push(q); else this.byS.set(k, [q]); } };
    if (fans?.defs) for (const d of fans.defs()) {
      if (d.id.startsWith('it-trellis')) continue;
      const set = fans.sets.get(d.id);
      if (d.spots?.length) for (const q of d.spots) note([q.pos.x, q.pos.y, q.pos.z]);
      else if (set) for (let i = 0; i < set.n; i++) note([set.x[i]!, set.y[i]!, set.z[i]!]);
    }
    // Feet of lamp poles: fittings that reach 3 m up.
    const M = api.mesh.pos, cols = new Map<number, [number, number, number, number]>();
    for (let i = 0; i < M.length; i += 3) {
      const x = M[i]!, y = M[i + 1]!, z = M[i + 2]!, k = Math.floor(x * 2) * 65536 + Math.floor(z * 2), c = cols.get(k);
      if (c) { c[2] = Math.min(c[2], y); c[3] = Math.max(c[3], y); } else cols.set(k, [x, z, y, y]);
    }
    for (const [x, z, a, b] of cols.values()) if (b - a > 3) this.poles.push(this.spot([x, a, z]));
  }

  locate(p: readonly number[]) { const l = this.api.t.locateOn(0, p[0]!, p[1]!, p[2]!, this.hint); this.hint = l.s; return l; }
  spot(p: V): Spot { const l = this.locate(p); return { s: l.s, side: l.offset > 0 ? 1 : -1, o: l.outside, p }; }
  at(s: number, d = 0, h = 0) { return this.api.at(s, d, h); }
  edge(s: number, side: number, o: number, h = 0) { return this.api.beside(s, side, o, h); }
  ground(x: number, z: number, y: number) { return this.api.stand([x, y, z])[1]; }
  on(s: number, side: number, o: number, h = 0): V { return lift(this.api.stand(this.edge(s, side, o)), h); }
  drop(p: V, h = 0): V { return [p[0], this.ground(p[0], p[2], p[1]) + h, p[2]]; }
  fwd(s: number): V { const f = this.api.t.frameAt(0, s); return [f.fx, 0, f.fz]; }
  out(s: number, side: number): V { const f = this.api.t.frameAt(0, s); return [f.fz * side, 0, -f.fx * side]; }
  /** Direction from a spot beside the path toward the path, turned `k` toward oncoming karts. */
  face(s: number, side: number, k = 0.5): V { return norm(add(mul(this.out(s, side), -(1 - k)), this.fwd(s), -k)); }
  /** People between s0 and s1 on one side. */
  crowd(side: number, s0: number, s1: number, o1 = 12) {
    const r: Spot[] = [];
    for (let s = Math.floor(s0); s <= s1; s++) for (const q of this.byS.get(s) ?? []) if (q.side === side && q.s >= s0 && q.s <= s1 && q.o < o1) r.push(q);
    return r;
  }
  busy(p: V, r: number) {
    const q = this.spot(p);
    return this.crowd(q.side, q.s - r - 1, q.s + r + 1, 14).some((c) => dist(c.p, p) < r) || this.poles.some((c) => dist(c.p, p) < r + 0.3);
  }
  cleared(p: readonly number[], what: 'trees' | 'low' | 'edge' | 'props') { return this.clears.some((c) => c[what] && hits(c, p[0]!, p[2]!)); }

  stations(side: number, s0: number, s1: number, step: number, y?: (s: number) => number): St[] {
    const n = Math.max(1, Math.round((s1 - s0) / step));
    return Array.from({ length: n + 1 }, (_, i) => this.station(s0 + ((s1 - s0) * i) / n, side, y));
  }
  station(s: number, side: number, y?: (s: number) => number): St {
    const o = this.edge(s, side, 0), out = this.out(s, side);
    if (y) o[1] = y(s);
    return { s, o, out, f: this.fwd(s), g: (d) => this.ground(o[0] + out[0] * d, o[2] + out[2] * d, o[1]) - o[1] };
  }
  strip(side: number, s0: number, s1: number, o0: number, o1: number): V2[] {
    const a: V2[] = [], b: V2[] = [], n = Math.max(1, Math.ceil((s1 - s0) / 3));
    for (let i = 0; i <= n; i++) {
      const s = s0 + ((s1 - s0) * i) / n, p = this.edge(s, side, o0), q = this.edge(s, side, o1);
      a.push([p[0], p[2]]); b.unshift([q[0], q[2]]);
    }
    return [...a, ...b];
  }
  rect(L: F, x0: number, x1: number, z0: number, z1: number): V2[] { return [L(x0, 0, z0), L(x1, 0, z0), L(x1, 0, z1), L(x0, 0, z1)].map((p) => [p[0], p[2]] as V2); }
  /** Ground between `from` and a front of half width `w` at `to`. */
  wedge(from: V, to: V, w: number, w0 = 2): V2[] {
    const f = flat(from, to), s: V = [f[2], 0, -f[0]];
    return [add(from, s, -w0), add(from, s, w0), add(to, s, w), add(to, s, -w)].map((p) => [p[0], p[2]] as V2);
  }
  /** A palm or bamboo clump from the dense planting kit, with an uplight of strength `lit`. */
  grow(sp: Species, p: V, k = 1, lit = 0) {
    const [form, species, H, C, clear, look] = SP[sp], i = this.grown.length, h = H * k, crown = C * k, s = this.locate(p).s;
    this.grown.push({ id: `it-trellis-${i}`, pos: p, form, height: h, crown, clear: clear * k, heading: this.R.r(0, 6.28), seed: 900 + i * 13, s, ...{ species, look } });
    if (!lit) return;
    const small = h < 3.2, f = add(p, flat(p, this.at(s - 6, 0)), 1.4);
    this.lit.push({ pos: p, height: h, crown, clear: clear * k, kind: 'palm', from: lift(f, 0.3), color: LEAF, strength: lit * (form === 'bamboo' ? 0.4 : 0.6), spread: small ? 0.55 : 0.35, trunk: form === 'bamboo' ? 0.8 : 1.3 });
  }
  clear(poly: V2[], y: number, o: ClearOpts = {}) {
    const box: Clear['box'] = [Math.min(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[1]))];
    this.clears.push({ poly, box, y, trees: o.trees ?? false, low: o.low ?? true, edge: o.edge ?? false, props: o.props ?? false, top: o.top ?? 12, low0: o.low0 ?? -4, back: o.back ?? 0, flag: o.flag ?? false });
  }

  piece(name: string, floor: number, seed = this.pieces.length * 31 + 7) { const p = new Piece(this, name, floor, new Rng(seed)); this.pieces.push(p); return p; }

  person(p: V, face: V, pose: string, R: Rng, seat?: number) {
    this.fans.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: Math.atan2(-face[0], -face[2]) + R.r(-0.25, 0.25), pose, ...(seat ? { seatHeight: seat } : {}) });
  }
}

/** One structure with its own light. */
export class Piece {
  readonly g = new Geo();
  readonly lamps: Lamp[] = [];
  readonly glows: Glow[] = [];
  /** Share of the path lamps' light this piece takes. */
  ambient = 1;
  constructor(readonly W: World, readonly name: string, readonly floor: number, readonly R: Rng) {}

  /** A fitting giving irradiance `k` at `to` (or 2 m away). */
  lamp(p: V, to: V | null, k: number, r = 8, o: { c?: V; cone?: number; leaf?: number; hard?: number; at?: number } = {}) {
    const d = o.at ?? (to ? len(sub(to, p)) : 2), soft = Math.max(0.8, d * d * 0.35);
    this.lamps.push({ p, c: o.c ?? WARM, I: k * (d * d + soft), r, soft, ...(to ? { dir: norm(sub(to, p)), cone: o.cone ?? 0.4 } : {}), leaf: o.leaf, hard: o.hard });
  }
  glow(p: V, size = 0.35, k = 0.5, c: V = WARM) { this.glows.push({ p, size, k, c }); }
  /** Ground spot aimed at `to`. */
  uplight(p: V, to: V, k = 0.8, r = 7, o: { c?: V; cone?: number; leaf?: number; hard?: number; show?: boolean } = {}) {
    const d = norm(sub(to, p));
    if (o.show !== false) { spike(this.g, p, d); this.glow(lift(p, 0.3), 0.22, 0.35); }
    this.lamp(add(p, d, 0.2), to, k, r, { c: LEAFY, cone: 0.45, ...o });
  }
  /** Recessed downlight facing down. */
  downlight(p: V, drop: number, k = 0.9, c: V = WARM, r = 0.08) {
    this.g.use(GLOW, mul(c, 4)).lathe(p, [[0.005, -0.02], [r, 0]], 8);
    this.glow(lift(p, -0.06), 0.38, 0.5, c);
    this.lamp(lift(p, -0.15), lift(p, -drop), k, drop + 3, { c, cone: 0.45 });
  }
  plant(name: string, p: V, k = 1, far = false) { this.W.plants[name]?.(this.g, this.R, lift(p, -0.04), k, far); }

  beam(a: V, b: V, w: number, h = w, o: Parameters<Geo['beam']>[4] = {}) { this.g.beam(a, b, w, h, { ch: 0.012, skip: 0, u0: this.R.r(0, 9), ...o }); }

  /** Rectangular section swept along a curve; `side` is the width axis. */
  rib(pts: V[], side: V, w: number, h: number | ((t: number) => number), caps = true, ao = 1) {
    const g = this.g, H = typeof h === 'number' ? () => h : h, n = pts.length;
    const fr = pts.map((p, i) => {
      const f = norm(sub(pts[Math.min(n - 1, i + 1)]!, pts[Math.max(0, i - 1)]!));
      const r = norm(add(side, f, -dot(side, f))), u = cross(r, f);
      return { p, f, r, u, h: H(i / (n - 1)) / 2 };
    });
    const x = w / 2, C = (i: number, a: number, b: number) => add(add(fr[i]!.p, fr[i]!.r, a * x), fr[i]!.u, b * fr[i]!.h);
    const faces: [number, number, number, number, (i: number) => V][] = [[1, -1, 1, 1, (i) => fr[i]!.r], [1, 1, -1, 1, (i) => fr[i]!.u], [-1, 1, -1, -1, (i) => mul(fr[i]!.r, -1)], [-1, -1, 1, -1, (i) => mul(fr[i]!.u, -1)]];
    const u0 = this.R.r(0, 9);
    for (const [a0, b0, a1, b1, N] of faces) {
      const i0 = g.count, ext = a0 === a1 ? fr[0]!.h * 2 : w;
      let acc = u0;
      for (let i = 0; i < n; i++) { if (i) acc += len(sub(pts[i]!, pts[i - 1]!)); g.vert(C(i, a0, b0), N(i), acc, 0, ao); g.vert(C(i, a1, b1), N(i), acc, ext, ao); }
      g.grid(i0, n, 2);
    }
    if (caps) for (const i of [0, n - 1]) g.quad(C(i, 1, -1), C(i, 1, 1), C(i, -1, 1), C(i, -1, -1), mul(fr[i]!.f, i ? 1 : -1), ao, ao);
  }

  /** Surface over a grid of points, facing `up`. */
  sheet(rows: V[][], up: V, uv: (i: number, j: number, p: V) => [number, number], ao: (i: number, j: number) => number = () => 1) {
    const g = this.g, R = rows.length, C = rows[0]!.length, i0 = g.count;
    for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
      const a = sub(rows[Math.min(R - 1, i + 1)]![j]!, rows[Math.max(0, i - 1)]![j]!), b = sub(rows[i]![Math.min(C - 1, j + 1)]!, rows[i]![Math.max(0, j - 1)]!);
      let n = norm(cross(a, b)); if (dot(n, up) < 0) n = mul(n, -1);
      const [u, v] = uv(i, j, rows[i]![j]!);
      g.vert(rows[i]![j]!, n, u, v, ao(i, j));
    }
    g.grid(i0, R, C);
  }

  /** Paved strip along the path. */
  deck(side: number, s0: number, s1: number, o0: number, o1: number, y: (s: number) => number, code: number, c: V, k = 0.5, skirt: [number, V] = [code, mul(c, 0.8)]) {
    const st = this.W.stations(side, s0, s1, 1.2, y), n = Math.max(1, Math.ceil((o1 - o0) / 1.2)), O = (j: number) => o0 + ((o1 - o0) * j) / n;
    const rows = st.map((q) => Array.from({ length: n + 1 }, (_, j) => add(q.o, q.out, O(j))));
    this.g.use(code, c, 0.1);
    this.sheet(rows, UP, (i, j) => [st[i]!.s * k, O(j) * k], (_, j) => (j === n ? 0.7 : 0.95));
    this.g.use(skirt[0], skirt[1], 0.05);
    const wall = (a: V, b: V, nn: V) => this.g.quad(lift(a, -1), lift(b, -1), b, a, nn, 0.5, 0.9, k);
    for (let i = 0; i < st.length - 1; i++) { wall(rows[i]![0]!, rows[i + 1]![0]!, mul(st[i]!.out, -1)); wall(rows[i]![n]!, rows[i + 1]![n]!, st[i]!.out); }
    const e = st.length - 1;
    wall(rows[0]![0]!, rows[0]![n]!, mul(st[0]!.f, -1)); wall(rows[e]![0]!, rows[e]![n]!, st[e]!.f);
  }
}
