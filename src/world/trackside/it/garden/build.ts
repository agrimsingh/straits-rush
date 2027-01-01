// Garden edges for supertree-loop at dusk: rock banks, raised planters, bollards, totems and rails
// along the shore, the east path, the Heritage Gardens and the Silver Garden.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import type { RenderSystem } from '../../../../render/lighting/shared';
import { loadPbr } from '../../../../render/materials/pbr/store';
import type { Track } from '../../../../sim/track';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import { shareAssets } from '../../../lookdev/stretch/nature/assets';
import { locator } from '../itperf/locate';
import { inTurn, type Pace } from '../itperf/pace';
import { warmUp } from '../itperf/warm';
import { tierFor } from '../../../lookdev/stretch/nature/garden';
import { paved } from '../../../lookdev/stretch/nature/plan';
import { fbm } from '../../../lookdev/stretch/nature/site';
import type { Fix, Glow, Tree } from '../../../lookdev/trials/garden-a/span';
import { glowMesh } from '../../../lookdev/stretches/causeway/fx';
import { penFront } from '../gardenfix/heritage';
import { makeFix } from '../gardenfix/replant';
import { silverEdge, type Fix as EdgeFix } from '../gardenfix/silver';
import type { Trackside } from '../../types';
import { add, bakeSteps, clamp, Geo, GLOW, lift, mix, mul, norm, PLAIN, Rng, SCAN, ss, STRIDE, sub, UP, type Lamp, type V } from './geo';
import { banner, bench, bollard, boulder, coping, endCap, fence, IRON, LEAFY, M, masonry, P, post, rail, signTexture, slats, spike, sweep, totem, WARM, type St } from './kit';
import { makePlants } from './plants';
import { edgeMaterial } from './shade';

export interface Host { root: THREE.Group; fixes: Fix[]; trees: Tree[] }
export interface Built { root: THREE.Group; u: ReturnType<typeof edgeMaterial>['u']; stats: Record<string, unknown>; dispose(): void }
export type Variant = 'rock' | 'built';

type Zone = 'shore' | 'east' | 'heritage' | 'silver';
interface Span { zone: Zone; s0: number; s1: number; sides: number[]; gather: boolean; name: number; way: number }
export const SPANS: Span[] = [
  { zone: 'shore', s0: 20, s1: 256, sides: [1, -1], gather: true, name: 0, way: 0 },
  { zone: 'east', s0: 262, s1: 500, sides: [1, -1], gather: true, name: 1, way: 1 },
  { zone: 'heritage', s0: 1166, s1: 1326, sides: [1, -1], gather: false, name: 2, way: 3 },
  { zone: 'silver', s0: 1446, s1: 1596, sides: [1, -1], gather: true, name: 3, way: 5 },
];

interface Palette { front: string[]; mid: string[]; back: string[]; tall: string[]; rock: V; stone: V; wood: V; bollard: V }
const PAL: Record<Zone, [Palette, Palette]> = {
  shore: [
    { front: ['strap', 'grass', 'cover'], mid: ['gold', 'shrub', 'strap', 'cordyline', 'fern'], back: ['cycad', 'shrub'], tall: [], rock: [0.5, 0.48, 0.45], stone: [0.22, 0.21, 0.19], wood: [0.17, 0.11, 0.07], bollard: [0.05, 0.05, 0.055] },
    { front: ['grass', 'strap', 'cover', 'bromeliad'], mid: ['gold', 'fern', 'heart', 'philo', 'cordyline', 'gold'], back: ['shrub', 'ginger', 'shrub', 'philo', 'cycad'], tall: ['cycad', 'dracaenag', 'alo', 'lady'], rock: [0.55, 0.52, 0.48], stone: [0.24, 0.24, 0.22], wood: [0.18, 0.12, 0.08], bollard: [0.05, 0.05, 0.055] },
  ],
  east: [
    { front: ['strap', 'fern', 'strap'], mid: ['gold', 'ginger', 'philo', 'shrub'], back: ['hedge', 'dracaena', 'alo'], tall: ['dracaena', 'cane', 'dracaena'], rock: [0.42, 0.4, 0.37], stone: [0.22, 0.20, 0.18], wood: [0.15, 0.10, 0.07], bollard: [0.05, 0.05, 0.055] },
    { front: ['bromeliad', 'redbrom', 'snake', 'cover'], mid: ['cycad', 'fern', 'heart', 'bromeliad'], back: ['bigcycad', 'cycad', 'shrub'], tall: ['lowfan', 'bigcycad', 'bigcycad'], rock: [0.36, 0.34, 0.32], stone: [0.19, 0.18, 0.17], wood: [0.15, 0.10, 0.07], bollard: [0.05, 0.05, 0.055] },
  ],
  heritage: [
    { front: ['grass', 'fern', 'cover'], mid: ['ginger2', 'shrub', 'philo'], back: ['lady', 'lady', 'hedge'], tall: ['dracaenag', 'cane', 'frangi'], rock: [0.6, 0.6, 0.6], stone: [0.23, 0.22, 0.21], wood: [0.15, 0.10, 0.07], bollard: [0.06, 0.06, 0.065] },
    { front: ['grass', 'goldgrass', 'cover'], mid: ['fern', 'ixora', 'gold', 'cycad'], back: ['shrub', 'lady', 'hedge'], tall: ['frangi', 'lowfan', 'cane'], rock: [0.6, 0.6, 0.6], stone: [0.23, 0.22, 0.21], wood: [0.15, 0.10, 0.07], bollard: [0.06, 0.06, 0.065] },
  ],
  silver: [
    { front: ['silvergrass', 'silvergrass', 'coverr'], mid: ['white', 'purple', 'agave', 'shrub'], back: ['shrub', 'white', 'cycad'], tall: ['lowfan', 'dracaenag'], rock: [0.62, 0.6, 0.58], stone: [0.26, 0.24, 0.21], wood: [0.17, 0.10, 0.07], bollard: [0.16, 0.165, 0.17] },
    { front: ['silvergrass', 'grass', 'goldgrass'], mid: ['agave', 'white', 'gold', 'strap'], back: ['cycad', 'shrub', 'bigcycad'], tall: ['lowfan', 'bigcycad'], rock: [0.62, 0.6, 0.58], stone: [0.26, 0.24, 0.21], wood: [0.17, 0.10, 0.07], bollard: [0.16, 0.165, 0.17] },
  ],
};

// Stretches where tall planting would stand in front of a landmark, the skyline or a corner board:
// [from, to, side, highest leaf above the road].
const SIGHTLINES: [number, number, number, number][] = [
  [20, 256, -1, 2.6], [262, 458, -1, 3.3], [1250, 1326, 1, 2.2], [1446, 1596, 1, 3.6], [1446, 1596, -1, 3.6],
];
const ceiling = (s: number, side: number) => SIGHTLINES.find(([a, b, k]) => k === side && s >= a && s < b)?.[3] ?? Infinity;

const NONE = 0, OPEN = 1, CROWD = 2, LOW = 3, BAY = 4;
interface Cell { kind: number; room: number; front: number; back: number; st: St }
interface Chunk { near: Geo; far: Geo; c: V; floor: number }

interface FanSet { n: number; x: Float32Array; y: Float32Array; z: Float32Array }
interface Fans { defs(): Iterable<{ id: string; spots?: readonly CrowdSpot[] }>; sets: Map<string, FanSet> }

export function buildEdges(ctx: WorldContext, race: RaceSession, t: Track, host: Host, variant: Variant, only?: Zone, fix: EdgeFix | null = null): Promise<Built | null> {
  return inTurn(ctx, race, 0, (pace) => assemble(pace, ctx, race, t, host, variant, only, fix), () => host.root.parent === race.root);
}

async function assemble(pace: Pace, ctx: WorldContext, race: RaceSession, t: Track, host: Host, variant: Variant, only?: Zone, fix: EdgeFix | null = null): Promise<Built | null> {
  const ts = ctx.services.get<Trackside>('trackside');
  const ground = host.root.getObjectByName('garden-a-ground') as THREE.Mesh | undefined;
  const shared = (ground?.material as THREE.ShaderMaterial | undefined)?.uniforms;
  if (!ts || !shared?.gaT) return null;
  const t0 = performance.now(), tier = tierFor(ctx), built = variant === 'built';
  const [assets] = await Promise.all([shareAssets(ctx, tier.leaf, tier.scan), loadPbr(ctx.renderer)]);
  pace.resume();
  const find = locator(t);
  const plants = makePlants(assets.cells);
  const fx = fix && !built ? makeFix(fix, t, assets.cells, plants) : null;
  const undo: (() => void)[] = [() => assets.dispose()]; pace.own(undo);
  const len = t.data.paths[0].length, wrap = (s: number) => ((s % len) + len) % len;
  const spans = SPANS.filter((q) => !only || q.zone === only);
  const nature = race.root.getObjectByName('lookdev-stretch:nature');
  const pieces = race.root.getObjectByName('supertree-loop-setpieces');

  // ---- ground
  const terr = (nature?.getObjectByName('nature-terrain') as THREE.Mesh | undefined)?.geometry.attributes.position;
  const TN = terr ? Math.round(Math.sqrt(terr.count)) : 0, tx0 = terr?.getX(0) ?? 0, tz0 = terr?.getZ(0) ?? 0, tc = terr ? terr.getX(1) - tx0 : 1;
  const groundAt = (x: number, z: number, y: number) => {
    const made = ts.madeGround?.(x, z) ?? -Infinity;
    if (made > -Infinity) return made;
    if (terr) {
      const fi = (x - tx0) / tc, fj = (z - tz0) / tc, i = Math.floor(fi), j = Math.floor(fj);
      if (i >= 0 && j >= 0 && i < TN - 1 && j < TN - 1) {
        const a = terr.getY(j * TN + i), b = terr.getY(j * TN + i + 1), c = terr.getY((j + 1) * TN + i), d = terr.getY((j + 1) * TN + i + 1);
        const h = (a + (b - a) * (fi - i)) * (1 - (fj - j)) + (c + (d - c) * (fi - i)) * (fj - j);
        if (Math.abs(h - y) < 3) return h;
      }
    }
    return ctx.world.groundHeight(x, z);
  };
  const station = (s: number, side: number): St => {
    const w = wrap(s), f = t.frameAt(0, w), e = side > 0 ? f.L : f.R, p = t.pointAt(0, w, side * e, 0.03), q = t.pointAt(0, w, side * (e + 1), 0.03);
    const o: V = [p.x, p.y, p.z], out = norm([q.x - p.x, 0, q.z - p.z]), memo = new Map<number, number>();
    return { s, o, out, f: [f.fx, 0, f.fz], g: (d) => { const k = Math.round(d * 4); let v = memo.get(k); if (v === undefined) { v = groundAt(o[0] + out[0] * d, o[2] + out[2] * d, o[1]) - o[1]; memo.set(k, v); } return v; } };
  };
  const onG = (q: St, o: number, h = 0) => P(q, o, q.g(o) + h);

  // ---- who and what stands beside the route
  const key = (s: number, side: number) => Math.floor(wrap(s)) * 2 + (side > 0 ? 1 : 0);
  const crowd = new Map<number, { a: number; b: number; n: number }>(), loose = new Map<number, { o: number; q: CrowdSpot }[]>();
  const mark = (x: number, y: number, z: number, own?: CrowdSpot) => {
    const l = find(0, x, y, z);
    if (l.outside > 11 || Math.abs(l.y - y) > 6) return;
    const k = key(l.s, l.offset);
    if (own) { if (l.outside < 9) { const e = loose.get(k) ?? []; e.push({ o: l.outside, q: own }); loose.set(k, e); } return; }
    const c = crowd.get(k) ?? { a: 99, b: 0, n: 0 }; c.a = Math.min(c.a, l.outside); c.b = Math.max(c.b, l.outside); c.n++; crowd.set(k, c);
  };
  const fans = (window as unknown as { __crowds?: { sim?: { fans?: Fans } } }).__crowds?.sim?.fans;
  let seen = false;
  if (fans?.defs) for (const d of [...fans.defs()]) {
    if (pace.due()) await pace.rest();
    seen = true;
    const own = d.id.startsWith('crowds:onlookers:'), set = fans.sets.get(d.id);
    if (set && !own) for (let i = 0; i < set.n; i++) mark(set.x[i], set.y[i], set.z[i]);
    else for (const q of d.spots ?? []) mark(q.pos.x, q.pos.y, q.pos.z, own ? q : undefined);
  }
  if (!seen) for (const a of ts.spectators) for (const r of a.rows) for (const p of r.points) mark(p.x, p.y, p.z);
  for (const a of ts.spectators) if (a.path === t.data.paths[0].id && !(nature && a.s0 > 1096 && a.s0 < 1342 && a.kind === 'line'))
    for (let s = a.s0; s <= a.s1; s++) { const k = key(s, a.side); if (!crowd.has(k)) crowd.set(k, { a: a.kind === 'stand' ? 5 : 2.4, b: 6, n: 1 }); }

  // Corner boards and other signs stay in view.
  const signs = new Map<number, number>();
  const readSigns = (m: THREE.Mesh, keep: (g: THREE.BufferGeometry, v: number) => boolean) => {
    const g = m.geometry, A = g.attributes.position, I = g.index; if (!A || !I) return;
    const done = new Set<number>();
    for (let i = 0; i < I.count; i += 3) {
      const v = I.getX(i); if (v === I.getX(i + 1) || !keep(g, v)) continue;
      const x = A.getX(v), y = A.getY(v), z = A.getZ(v), c = Math.floor(x) * 8192 + Math.floor(z);
      if (done.has(c)) continue; done.add(c);
      const l = find(0, x, y, z); if (l.outside > 7 || y - l.y > 6) continue;
      const k = key(l.s, l.offset); signs.set(k, Math.max(signs.get(k) ?? 0, l.outside));
    }
  };
  for (const o of ts.layers.sign ?? []) { if (pace.due()) await pace.rest(); readSigns(o as THREE.Mesh, () => true); }
  const ns = nature?.getObjectByName('nature-signs') as THREE.Mesh | undefined;
  if (ns) readSigns(ns, (g, v) => { const U = g.attributes.uv; return !(U.getX(v) >= 0.5 && 1 - U.getY(v) > 0.77); });

  const trunks = host.trees.filter((q) => q.out < 12);
  const nearTrunk = (p: V, r: number) => trunks.some((q) => Math.abs(q.p[0] - p[0]) < r && Math.abs(q.p[2] - p[2]) < r && Math.hypot(q.p[0] - p[0], q.p[2] - p[2]) < r);
  const branches = t.data.paths.filter((q) => q.index > 0);
  const blocked = (p: V, zone: Zone, side: number) => {
    const [x, y, z] = p;
    if (ts.site?.inBuilding?.(x, z, 0.5)) return true;
    if (!(zone === 'shore' && side > 0) && ts.site?.waterAt?.(x, z) != null) return true;
    for (const b of branches) { const l = find(b.index, x, y, z); if (l.outside < 1.2 && Math.abs(l.y - y) < 8) return true; }
    return false;
  };

  // ---- output
  const chunks = new Map<string, Chunk>();
  const chunk = (s: number, side: number): Chunk => {
    const k = `${Math.floor(s / 32)}`; let c = chunks.get(k);
    if (!c) { const p = t.pointAt(0, wrap(Math.floor(s / 32) * 32 + 16)); chunks.set(k, (c = { near: new Geo(), far: new Geo(), c: [p.x, p.y, p.z], floor: p.y })); }
    void side; return c;
  };
  const lamps: Lamp[] = [], glows: Glow[] = [], spots: CrowdSpot[] = [];
  const R = new Rng(built ? 911 : 517);
  let nPlants = 0, roof = Infinity;
  const Q = new Rng(2027);
  const grow = (c: Chunk, name: string, p: V, k: number, top?: number) => { nPlants++; fx?.grow(c, name, p, k, Math.floor(Q.next() * 1e6) + 1, top); };
  const plant = (c: Chunk, name: string, p: V, k = 1) => {
    const f = plants[name]; if (!f) return;
    const seed = Math.floor(R.next() * 1e6) + 1; nPlants++;
    if (fx?.on) { fx.plant(c, name, p, k, seed, roof); return; }
    const o = lift(p, -0.04), i0 = c.near.v.n, j0 = c.far.v.n;
    f(c.near, new Rng(seed), o, k, false); f(c.far, new Rng(seed), o, k, true);
    if (roof === Infinity) return;
    // Shrink a plant that would rise into a sightline, keeping some unevenness in the tops.
    const A = c.near.v.a; let top = o[1];
    for (let i = i0; i < c.near.v.n; i += STRIDE) if (A[i + 1] > top) top = A[i + 1];
    const lim = roof - ((seed % 97) / 97) * Math.min(0.7, (roof - o[1]) * 0.3);
    if (top <= lim) return;
    const q = Math.max(0.25, (lim - o[1]) / (top - o[1]));
    for (const [g, from] of [[c.near, i0], [c.far, j0]] as [Geo, number][]) {
      const B = g.v.a;
      for (let i = from; i < g.v.n; i += STRIDE) for (let a = 0; a < 3; a++) B[i + a] = o[a] + (B[i + a] - o[a]) * q;
    }
  };
  const both = (c: Chunk, f: (g: Geo, far: boolean, r: Rng) => void) => { const seed = Math.floor(R.next() * 1e6) + 1; f(c.near, false, new Rng(seed)); f(c.far, true, new Rng(seed)); };
  const lamp = (p: V, I: number, r: number, o: Partial<Lamp> = {}) => lamps.push({ p, c: WARM, I, r, ...o });
  const uplight = (c: Chunk, p: V, to: V, I = 5, r = 5) => {
    const d = norm(sub(to, p));
    spike(c.near, p, d);
    lamp(add(p, d, 0.2), I * 1.0, r, { c: LEAFY, dir: d, cone: 0.45, soft: 1.2 });
    glows.push({ p: lift(p, 0.3), size: 0.22, k: 0.35, c: WARM });
  };
  const boll = (c: Chunk, p: V, face: V, pal: Palette, f: V) => {
    both(c, (g, far, r) => { if (built) post(g, r, p, f); else bollard(g, p, face, pal.bollard); void far; });
    lamp(add(lift(p, 0.75), face, 0.25), 2.0, 4, { soft: 0.8 });
    glows.push({ p: add(lift(p, 0.75), face, 0.1), size: 0.3, k: 0.45, c: WARM });
  };
  // Existing path lamps also reach these surfaces.
  for (const f of host.fixes) {
    const k = f.I * f.n;
    if (f.kind === 0) lamp(mix(f.p, f.at, 0.35), k * 30, f.r * 2.2, { c: f.c, dir: norm(sub(f.at, f.p)), cone: 0.3, soft: 12, leaf: 0.6 });
    else lamp(f.p, k * 0.5, Math.min(5, f.r), { c: f.c });
  }

  const taken: { s0: number; s1: number; side: number; depth: number; zone: Zone; kind: number }[] = [];
  const crowds = ctx.services.get<CrowdsService>('crowds');
  const POSES = ['cheer', 'clap', 'cheer', 'watch', 'photo', 'cheer', 'clap', 'watch'];

  for (const sp of spans) for (const side of sp.sides) {
    if (pace.due()) await pace.rest();
    R.s = new Rng((built ? 911 : 517) + sp.s0 * 2 + side).s;
    const pal = PAL[sp.zone][side > 0 ? 0 : 1], sea = sp.zone === 'shore' && side > 0;
    const s1 = sp.zone === 'east' && side < 0 ? 458 : sp.s1;
    const cells: Cell[] = [];
    for (let s = sp.s0; s < s1; s++) {
      if (pace.due()) await pace.rest();
      const q = t.sampleAt(0, s), st = station(s, side);
      let kind = (side > 0 ? q.wallL : q.wallR) && q.solid ? OPEN : NONE, room = 0, front = 99, back = 0;
      if (kind) {
        if (sea) room = 3;
        else {
          for (const d of [0.8, 1.8, 2.8, 3.8, 4.8, 6]) { const p = P(st, d, 0); if (blocked(p, sp.zone, side) || (sp.zone !== 'shore' && Math.abs(st.g(d)) > 1.6)) break; room = d; }
          if (room < 1.8) kind = NONE;
        }
      }
      if (kind && !sea) {
        for (let d = -2; d <= 2; d++) { const c = crowd.get(key(s + d, side)); if (c && c.a < 7) { front = Math.min(front, c.a); back = Math.max(back, c.b); } }
        if (front < 99) kind = CROWD;
        else {
          for (let d = -2; d <= 6; d++) { const o = signs.get(key(s + d, side)); if (o !== undefined) { kind = LOW; front = Math.min(front, o); } }
          if (sp.zone === 'heritage' && kind === OPEN) { const p = P(st, 1.5, 0); if (paved(p[0], p[2]) < 0.5) { kind = LOW; front = 0.5; } }
        }
      }
      cells.push({ kind, room, front, back, st });
    }

    // Each group of onlookers keeps a railed bay where it stood; nobody moves far along the edge.
    const bays: [number, number, number][] = [];
    const kept: { i: number; o: number; q: CrowdSpot }[] = [];
    if (sp.gather && !sea && crowds) {
      const big = sp.zone === 'silver', N = cells.length;
      const here: { i: number; o: number; q: CrowdSpot | null }[] = [];
      for (let i = 0; i < N; i++) for (const e of loose.get(key(sp.s0 + i, side)) ?? []) here.push({ i, ...e });
      if (!seen) for (let i = 12; i < N; i += big ? 24 : 30) for (let k = 0; k < (big ? 24 : 8); k++) here.push({ i: Math.min(N - 1, i + (k % 6)), o: 3, q: null });
      const left = new Array<number>(N).fill(0);
      // Between corner boards people stay where they stand, in low planting.
      const board = (i: number, a: number, b: number) => { for (let d = a; d <= b; d++) if (signs.has(key(sp.s0 + i + d, side))) return true; return false; };
      const lined = cells.map((_, i) => board(i, -22, 0) && board(i, 0, 22));
      const dense = cells.map((_, i) => lined[i] && here.filter((e) => Math.abs(e.i - i) < 8).length > 16);
      for (let i = 0; i < N; i++) if (dense[i]) for (let d = -10; d <= 10; d++) if (i + d >= 0 && i + d < N) lined[i + d] = false;
      for (const e of here) { if (lined[e.i] && e.q) kept.push({ i: e.i, o: e.o, q: e.q }); else left[e.i]++; }
      const sum = (a: number, b: number) => { let n = 0; for (let i = Math.max(0, a); i < Math.min(N, b); i++) n += left[i]; return n; };
      const take = (a: number, b: number) => { const n = sum(a, b); for (let i = Math.max(0, a); i < Math.min(N, b); i++) left[i] = 0; return n; };
      const reach = big ? 8 : 6;
      // A group may stand on the approach to a corner board, short of the board itself.
      const free = (j: number) => {
        const c = cells[j];
        if (c.room < 2.8 || lined[j]) return false;
        if (c.kind === OPEN) return true;
        if (c.kind !== LOW) return false;
        for (let d = -3; d <= 3; d++) if (signs.has(key(sp.s0 + j + d, side))) return false;
        return true;
      };
      const fits = (i: number, L: number, gap: number) => {
        if (i < 0 || i + L > N) return false;
        for (let j = i; j < i + L; j++) if (!free(j)) return false;
        return !bays.some(([a, e]) => i < e + gap && i + L > a - gap);
      };
      for (const [gap, least, slack] of [[big ? 9 : 9, 3, 5], [7, 4, 7]]) {
        const tried = new Set<number>();
        for (;;) {
          let at = -1, most = least - 1;
          for (let i = 0; i < N; i++) { if (!left[i] || tried.has(i)) continue; const n = sum(i - 4, i + 5); if (n > most) { most = n; at = i; } }
          if (at < 0) break;
          let w = 0, c = 0; for (let i = Math.max(0, at - 4); i < Math.min(N, at + 5); i++) { w += left[i]; c += left[i] * i; }
          let mid = c / w;
          const want = sum(at - reach - 2, at + reach + 3);
          // Cover the stretch the group stood along.
          const a0 = Math.max(0, at - 8), a1 = Math.min(N, at + 9), all = sum(a0, a1);
          const nth = (q: number) => { let acc = 0; for (let i = a0; i < a1; i++) if ((acc += left[i]) >= all * q) return i; return at; };
          const lo = nth(0.1), hi = nth(0.9);
          const L0 = Math.round(big ? clamp(5 + want * 0.3, 6, 12) : clamp(Math.max(5 + want * 0.25, hi - lo + 3), 6, 14));
          if (!big) mid = (lo + hi) / 2 + 0.5;
          let best = -1, L = L0;
          for (const l of [L0, Math.max(5, L0 - 3), 5]) {
            for (let d = 0; d <= slack && best < 0; d++) for (const k of d ? [d, -d] : [0]) {
              const i = Math.round(mid - l / 2) + k;
              if (best < 0 && fits(i, l, gap)) { best = i; L = l; }
            }
            if (best >= 0) break;
          }
          if (best < 0) { for (let i = at - 4; i <= at + 4; i++) tried.add(i); continue; }
          for (let j = best; j < best + L; j++) cells[j].kind = BAY;
          bays.push([best, best + L, take(best - reach, best + L + reach)]);
        }
      }
      for (const e of here) {
        if (!left[e.i]) continue;
        let near: [number, number, number] | null = null, dist = 1e9;
        for (const b of bays) { const d = Math.max(b[0] - e.i, e.i - b[1] + 1); if (d < dist) { dist = d; near = b; } }
        const c = cells[e.i];
        if (near && (dist <= reach + 5 || (c.kind === OPEN && dist < 30))) near[2]++;
        else if (e.q) kept.push({ i: e.i, o: e.o, q: e.q });
      }
      for (const b of bays) { const L = b[1] - b[0]; b[2] = clamp(Math.round(b[2] * (big ? 1.2 : 1.3)), big ? 10 : Math.round(L * 1.4), big ? Math.round(L * 3.8) : Math.min(22, L * 2)); }
      // Whoever stays put keeps a clear patch.
      for (const e of kept) for (let d = -2; d <= 2; d++) { const c = cells[e.i + d]; if (c && c.kind === OPEN) { c.kind = LOW; c.front = Math.min(c.front, e.o); } }
      for (let i = 0; i < N; i++) if (lined[i] && cells[i].kind === OPEN && kept.some((e) => Math.abs(e.i - i) < 12)) { cells[i].kind = LOW; cells[i].front = 3; }
      for (const e of kept) {
        spots.push({ pos: e.q.pos, heading: e.q.heading, pose: R.pick(POSES) });
        // Bring a companion up toward the kerb so small groups still read from the road.
        const c = cells[e.i];
        if (lined[e.i] && c.kind === LOW && e.o > 3.2 && !board(e.i, -4, 2)) {
          const p = add(onG(c.st, e.o - 1.3), c.st.f, R.r(0.3, 0.8));
          if (!nearTrunk(p, 0.8)) spots.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: e.q.heading + R.r(-0.2, 0.2), pose: R.pick(POSES) });
        }
      }
      const ring: [number, number][] = [];
      for (let s = sp.s0; s <= s1; s += 8) { const p = P(station(s, side), 0.2, 0); ring.push([p[0], p[2]]); }
      for (let s = s1; s >= sp.s0; s -= 8) { const p = P(station(s, side), 9, 0); ring.push([p[0], p[2]]); }
      undo.push(crowds.suppress(`it-garden:${sp.zone}${side}`, { ring }));
    }

    // Metres from each cell to the people ahead of and behind it, so planting steps down toward them.
    const N = cells.length, ahead = new Array<number>(N).fill(99), behind = new Array<number>(N).fill(99);
    const guard = sp.zone !== 'heritage' && !sea;
    if (guard) {
      const busy = cells.map((c) => c.kind === BAY || c.kind === CROWD);
      for (const e of kept) busy[e.i] = true;
      let beyond = 99;
      for (let d = 20; d > 0; d--) beyond = crowd.has(key(s1 + d - 1, side)) || loose.has(key(s1 + d - 1, side)) ? d : beyond;
      for (let i = N - 1, n = beyond - 1; i >= 0; i--) { n = busy[i] ? 0 : n + 1; ahead[i] = n; }
      for (let i = 0, n = 99; i < N; i++) { n = busy[i] ? 0 : n + 1; behind[i] = n; }
    }
    const headroom = (i: number) => {
      const j = clamp(Math.round(i), 0, N - 1);
      return Math.min(ahead[j] < 14 ? 1.1 + ahead[j] * 0.22 : Infinity, behind[j] < 5 ? 1.7 + behind[j] * 0.5 : Infinity);
    };
    const boardAhead = (i: number, r: number) => { for (let d = -3; d <= r; d++) if (signs.has(key(sp.s0 + i + d, side))) return true; return false; };

    // Totems stand where they hide nobody: just past a group, well before the next.
    const posts = new Set<number>(), low = new Set<number>();
    if (guard) {
      let last = -99;
      for (let w = 0; w < N; w += 6) {
        let best = -1, score = -1;
        for (let i = Math.max(w, last + 36); i < Math.min(N - 8, w + 40); i++) {
          let ok = true; for (let j = i; j < i + 8; j++) if (cells[j].kind !== OPEN) { ok = false; break; }
          if (!ok || ahead[i] < 18 || behind[i] < 5 || boardAhead(i, 16)) continue;
          const sc = Math.min(ahead[i], 26) - (i - w) * 0.15;
          if (sc > score) { score = sc; best = i; }
        }
        if (best >= 0) { posts.add(best); last = best; }
      }
      // Where groups stand close together, a low marker takes the totem's place.
      for (let i = 2; i < N - 8; i++) {
        if (behind[i] !== 3 || ahead[i] < 8 || boardAhead(i, 10) || [...posts].some((p) => Math.abs(p - i) < 40)) continue;
        let ok = true; for (let j = i; j < i + 8; j++) if (cells[j].kind !== OPEN) { ok = false; break; }
        if (ok) { posts.add(i); low.add(i); }
      }
    }

    // Split into runs.
    const runs: { kind: number; a: number; b: number }[] = [];
    for (let i = 0; i < cells.length;) {
      let j = i; while (j < cells.length && cells[j].kind === cells[i].kind) j++;
      if (cells[i].kind === OPEN && !sea) {
        let a = i;
        while (a < j) {
          let L = Math.round(R.r(built ? 12 : 14, built ? 20 : 26)); if (j - (a + L) < 9) L = j - a;
          for (const p of posts) if (p > a && p < a + L + 9 && p < j) L = Math.min(L, p - a);
          if (L < 6 && posts.has(a + L)) { runs.push({ kind: LOW, a, b: a + L }); a += L; continue; }
          runs.push({ kind: OPEN, a, b: a + L }); a += L;
        }
      } else if (cells[i].kind !== NONE) for (let a = i; a < j; a += 30) runs.push({ kind: cells[i].kind, a, b: Math.min(j, a + 30) });
      i = j;
    }

    if (fx && sp.zone === 'silver') {
      await pace.run(silverEdge({
        fix: fx.fix, side, s0: sp.s0, cells, bays, kept, posts, trees: host.trees, flora: fx.flora, glows, spots, lamp,
        chunk: (s) => chunk(s, side), ground: groundAt, nearTrunk, blocked: (p) => blocked(p, sp.zone, side), board: boardAhead,
        plant: grow,
        take: (a, b, depth, kind) => taken.push({ s0: a, s1: b, side, depth, zone: sp.zone, kind }),
      }));
      continue;
    }

    let totemAt = -99, nRun = 0;
    for (const run of runs) {
      if (pace.due()) await pace.rest();
      const cs = cells.slice(run.a, run.b); if (cs.length < 3) continue;
      const s0 = cs[0].st.s, L = cs.length, c = chunk(s0 + L / 2, side), room = Math.min(...cs.map((q) => q.room));
      const at = (d: number) => cs[clamp(Math.round(d), 0, L - 1)].st;
      const along = (d: number, o: number, h: number): V => { const i = clamp(Math.floor(d), 0, L - 2); return mix(P(cs[i].st, o, h), P(cs[i + 1].st, o, h), clamp(d - i)); };
      const every = (step: number, a = 0, b = L - 1): St[] => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => at(a + ((b - a) * i) / n)); };
      const inward = (q: St) => mul(q.out, -1);
      const facing = (q: St, k = 0.45) => norm(add(mul(q.f, -1), q.out, -k));
      const pick = (list: string[], d: number, salt = 0) => (R.next() < 0.78 ? list[Math.floor(d / 7 + s0 * 0.37 + salt) % list.length] : R.pick(list));
      const idx = nRun++, high = ceiling(s0 + L / 2, side), dome = sp.zone === 'shore';
      const sky = cs[L >> 1].st.o[1] + high;
      roof = sky;
      const open = fx?.enter(s0 + L / 2, side) ?? false;
      const over = (d: number) => { roof = Math.min(sky, at(d).o[1] + headroom(run.a + d)); };

      if (run.kind === BAY) {
        const bay = bays.find((b) => b[0] === run.a)!, small = L < 10;
        const st = [...(cells[run.a - 1]?.kind === OPEN ? [cells[run.a - 1].st] : []), ...every(2.2), station(s0 + L, side)];
        const base = Math.max(0, st[0].g(0.6)), depth = Math.min(room, 4.8);
        // Where the verge drops away, the group stands on a deck level with the road.
        const deck = Math.min(...cs.map((q) => q.st.g(2))) < -0.35;
        both(c, (g, far, r) => {
          g.use(M.kerb, pal.stone, 0.1); sweep(g, st, [[0.05, -2.5, 0.5], [0.05, base + 0.12, 0.9], [0.08, base + 0.15], [0.45, base + 0.15], [0.45, base - 0.3, 0.6]]);
          if (deck) {
            g.use(M.boards, mul(pal.wood, 0.9), 0.1); sweep(g, st, [[0.4, 0.08, 0.8], [depth, 0.08, 0.7]], 0.8);
            g.use(M.concrete, mul(pal.stone, 0.8), 0.1); sweep(g, st, [[depth, 0.08, 0.7], [depth, -2.8, 0.4]]);
            endCap(g, st[0], 0.4, depth, -2.8, 0.08, -1); endCap(g, st[st.length - 1], 0.4, depth, -2.8, 0.08, 1);
          }
          rail(g, r, st, 0.3, base + 0.15, 0.95, { cables: far ? 1 : 3, wood: pal.wood, lit: true });
          for (let i = 1; i < st.length - 1; i += 3) if (!small) banner(g, st[i], st[i + 1], 0.27, base + 0.4, base + 0.95, i + idx);
        });
        const rows = Math.ceil(bay[2] / 10);
        let placed = 0;
        const wide = sp.zone !== 'silver', step = (L - 1.5) / Math.max(3, Math.ceil(bay[2] / 2));
        for (let row = 0; row < Math.max(5, rows + 1) && placed < bay[2]; row++) for (let d = (small || wide ? 0.5 : 1.0) + (row % 2) * 0.4; d < L - (small || wide ? 1.0 : 1.8) && placed < bay[2]; d += wide ? Math.max(0.7, step * R.r(0.75, 1.25)) : R.r(0.65, 1.1) + (R.next() < 0.12 ? 1.0 : 0)) {
          const q = at(d), o = Math.min(depth - 0.4, (wide ? 1.5 : 1.0) + row * 0.85) + R.r(-0.15, wide ? 0.5 : 0.25), p = along(d, o, deck ? Math.max(0.08, q.g(o)) : q.g(o)), to = P(q, -6, 0), aim = add(to, q.f, -5);
          if (nearTrunk(p, 0.8)) continue;
          spots.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: Math.atan2(p[0] - aim[0], p[2] - aim[2]) + R.r(-0.3, 0.3), pose: R.pick(POSES) }); placed++;
        }
        for (let d = 2; d < L; d += 5) lamp(P(at(d), 0.1, base + 1.0), 1.0, 3);
        if (wide && !deck) for (let d = 0.4; d < L - 0.5; d += 0.8) plant(c, pick(['grass', 'cover', 'strap'], d), along(d, 0.75 + R.r(0, 0.2), at(d).g(0.8)), R.r(0.6, 0.8));
        taken.push({ s0, s1: s0 + L, side, depth: deck ? depth : 1.0, zone: sp.zone, kind: deck ? OPEN : BAY });
        continue;
      }

      if (run.kind === CROWD) {
        const front = Math.min(...cs.map((q) => q.front)), back = Math.max(...cs.map((q) => q.back));
        if (sp.zone === 'heritage') {
          // A low planted kerb at the foot of the pens and planting rising behind them.
          const st = every(2);
          both(c, (g, far, r) => {
            if (built) {
              g.use(M.boards, pal.wood, 0.15); sweep(g, st, [[0.04, -0.5, 0.5], [0.04, 0.3, 1]]);
              if (far) { g.use(M.timber, pal.wood); sweep(g, st, [[0.0, 0.3], [0.0, 0.36], [0.2, 0.36]]); } else coping(g, r, st, 0.1, 0.3, 0.2, 0.06, M.timber, mul(pal.wood, 1.2), 2);
              g.use(SCAN.mulch, [1.3, 1.2, 1.1]); sweep(g, st, [[0.18, 0.32, 0.6], [0.62, 0.32, 0.6]], 0.6);
            } else {
              g.use(M.cast, mul(pal.stone, 1.2), 0.1); sweep(g, st, [[0.02, -0.5, 0.5], [0.02, 0.16, 0.9], [0.05, 0.2], [0.25, 0.2], [0.28, 0.16], [0.28, -0.3, 0.6]]);
              for (let d = 1; d < L - 1; d += r.r(3, 5)) boulder(g, r, along(d, 0.45, 0.05), 0.4, 0.3, 0.25, pal.rock, 0);
            }
          });
          for (let d = 0.3; d < L - 1; d += 0.5) plant(c, pick(['grass', 'cover', 'goldgrass', 'fern'], d), along(d, 0.45, built ? 0.3 : 0.05), R.r(0.55, 0.75));
          for (let d = 2; d < L - 1; d += 5) { const q = at(d); lamp(P(q, -0.1, 0.9), 1.6, 3.5); both(c, (g) => g.use(GLOW, mul(WARM, 2)).beam(P(q, 0.01, 0.1), add(P(q, 0.01, 0.1), q.f, 0.4), 0.04, 0.05, { ch: 0 })); }
          if (fx && open) penFront({ cs: cs.map((q) => q.st), side, c, flora: fx.flora, glows, lamp, plant: (n, p, k, top) => grow(c, n, p, k, top) }, front);
          const b0 = back + 1.2;
          if (b0 < room + 2.5) {
            for (let d = 0.5; d < L - 1; d += 1.5) { const p = along(d, b0 + R.r(0, 1.2), 0); p[1] = groundAt(p[0], p[2], p[1]); if (!nearTrunk(p, 1) && !blocked(p, sp.zone, side)) plant(c, pick(pal.back, d), p, R.r(1.1, 1.5)); }
            for (let d = 3; d < L - 2; d += 7) { const p = onG(at(d), b0 + 1.5); if (!nearTrunk(p, 1.5) && !blocked(p, sp.zone, side) && signs.get(key(s0 + d, side)) === undefined) { const nm = R.pick(pal.tall); plant(c, nm, p, R.r(1.0, 1.3)); uplight(c, onG(at(d - 1), b0 + 0.3), lift(p, nm === 'coco' ? 5 : 2.5), nm === 'coco' ? 30 : 10, nm === 'coco' ? 12 : 7); } }
            for (let d = 2; d < L; d += 6) uplight(c, onG(at(d), b0 - 0.5), onG(at(d + 1), b0 + 1, 1.5), 5, 5);
          }
        } else {
          const st = every(2.5), o = 0.3;
          both(c, (g, far, r) => {
            g.use(M.kerb, pal.stone, 0.1); sweep(g, st, [[0.03, -1, 0.5], [0.03, 0.15, 0.9], [0.06, 0.18], [0.5, 0.18], [0.5, -0.5, 0.6]]);
            rail(g, r, st, o, 0.18, 0.9, { cables: far ? 1 : 3, wood: pal.wood, lit: true });
          });
          for (let d = 0.4; d < L - 1; d += 0.7) if (front > 1.6) plant(c, pick(pal.front, d), along(d, 0.9 + R.r(0, 0.4), at(d).g(1)), R.r(0.7, 0.95));
          for (let d = 2; d < L; d += 6) lamp(P(at(d), 0.1, 1.0), 1.0, 3.5);
          taken.push({ s0, s1: s0 + L, side, depth: 0.8, zone: sp.zone, kind: CROWD });
        }
        continue;
      }

      if (run.kind === LOW) {
        const near0 = Math.min(...cs.map((q) => q.front)), front = near0 > 50 ? 2.5 : near0;
        if (front < 0.8) continue;
        const st = every(2), D = Math.min(room, front + 0.5, 3);
        both(c, (g, far, r) => {
          if (built) { g.use(M.cast, pal.stone, 0.1); sweep(g, st, [[0.05, -1, 0.5], [0.05, 0.3, 0.9], [0.4, 0.3], [0.4, 0.2, 0.6], [D, 0.2, 0.6], [D + 0.6, -0.6, 0.5]]); if (!far) coping(g, r, st, 0.22, 0.3, 0.42, 0.08, M.granite, mul(pal.stone, 1.2)); }
          else { g.use(M.kerb, pal.stone, 0.1); sweep(g, st, [[0.03, -1, 0.5], [0.03, 0.14, 0.9], [0.06, 0.17], [0.3, 0.17], [0.3, -0.3, 0.6]]); }
          g.use(SCAN.mulch, [1.3, 1.2, 1.1]); sweep(g, st, [[0.3, built ? 0.24 : 0.12, 0.6], [D * 0.6, built ? 0.3 : 0.25, 0.7], [D + 0.7, -0.5, 0.5]], 0.6, true);
        });
        const stood = (d: number, o: number, r: number) => kept.some((e) => Math.abs(e.i - run.a - d) < r && o > e.o - 1.5);
        for (let d = 0.3; d < L - 1; d += 0.7) for (let o = 0.6; o < D; o += 0.85) if (!stood(d, o + 1.3, 1.2)) plant(c, pick(pal.front, d, o), along(d + R.r(-0.2, 0.2), o, built ? 0.25 : 0.18), R.r(0.75, 1.05));
        for (let d = 2; d < L - 1; d += 6) uplight(c, P(at(d), 0.45, 0.2), P(at(d + 1), 2, 1), 4.5, 4.5);
        if (room > 4.5) for (let d = 0.5; d < L - 0.5; d += 1.1) { const p = along(d, front + 1.6 + R.r(0, 1.5), 0); p[1] = groundAt(p[0], p[2], p[1]); if (guard) over(d);
          if (!nearTrunk(p, 0.8) && !stood(d, 99, 3) && !kept.some((e) => e.i - run.a - d > 0 && e.i - run.a - d < 8)) plant(c, pick(pal.back, d), p, R.r(1.0, 1.4)); }
        if (room > 4.5) for (let d = 3; d < L - 1; d += 7) uplight(c, onG(at(d), front + 1), onG(at(d + 1), front + 2.5, 1.8), 8, 6);
        taken.push({ s0, s1: s0 + L, side, depth: D, zone: sp.zone, kind: LOW });
        continue;
      }

      // ---- open edge
      if (sea) {
        // Seaward side: a raised bed between the road and a balustrade over the water.
        const st = every(2), H = built ? 0.55 : 0.42, D = 2.3;
        both(c, (g, far, r) => {
          if (built) {
            if (far) { g.use(M.timber, pal.wood); sweep(g, st, [[0.05, -0.5], [0.05, H]]); } else slats(g, r, st, 0.05, 0.12, H, pal.wood);
            g.use(PLAIN, [0.03, 0.03, 0.03], 0, 0.5); sweep(g, st, [[0.12, -2.5], [0.12, 0.14]]);
            g.use(GLOW, mul(WARM, 1.1)); sweep(g, st, [[0.1, 0.07], [0.1, 0.11]]);
            if (far) { g.use(M.cast, pal.stone); sweep(g, st, [[0, H], [0, H + 0.1], [0.4, H + 0.1]]); } else coping(g, r, st, 0.2, H, 0.45, 0.1, M.cast, mul(pal.stone, 1.15));
          } else {
            g.use(M.cast, mul(pal.stone, 1.1), 0.1); sweep(g, st, [[0.02, -2.5, 0.5], [0.02, 0.06, 0.8], [0.6, 0.06], [0.6, 0.0]]);
            if (far) { g.use(M.stone, pal.stone); sweep(g, st, [[0.6, 0], [0.6, H]]); } else masonry(g, r, st, 0.6, 0.06, H, M.granite, pal.stone, 0.18);
            if (far) { g.use(M.cast, pal.stone); sweep(g, st, [[0.55, H], [0.55, H + 0.08], [0.95, H + 0.08]]); } else coping(g, r, st, 0.75, H, 0.4, 0.08, M.cast, mul(pal.stone, 1.2));
          }
          g.use(SCAN.mulch, [1.3, 1.2, 1.1]); sweep(g, st, [[built ? 0.4 : 0.9, H, 0.6], [1.5, H + 0.12, 0.7], [D, H, 0.6]], 0.6, true);
          g.use(M.concrete, mul(pal.stone, 0.9), 0.1); sweep(g, st, [[D, H - 0.1, 0.7], [D, H + 0.15], [D + 0.3, H + 0.15], [D + 0.3, -3, 0.5]]);
          rail(g, r, st, D + 0.15, H + 0.15, 0.85, { cables: far ? 1 : 4, wood: pal.wood, lit: built });
        });
        for (let d = 0.3; d < L - 0.5; d += 0.6) {
          plant(c, pick(pal.front, d), along(d, (built ? 0.65 : 1.15) + R.r(-0.08, 0.1), H + 0.02), R.r(0.8, 1.1));
          if (R.next() < 0.6) plant(c, pick(pal.mid, d, 1), along(d, 1.7 + R.r(-0.15, 0.2), H + 0.08), R.r(0.7, 1.0));
        }
        for (let d = R.r(2, 6); d < L - 1; d += R.r(8, 14)) { const p = along(d, 1.8, H + 0.05); plant(c, R.pick(['cycad', 'shrub', 'ginger', 'philo']), p, R.r(0.8, 1.15)); uplight(c, along(d - 0.8, 1.2, H + 0.05), lift(p, 1.2), 5, 4.5); }
        for (let d = 1; d < L - 1; d += 8) { const q = at(d); boll(c, built ? P(q, 0.2, H + 0.1) : P(q, 0.3, 0.06), facing(q, 0.8), pal, q.f); }
        for (let d = 7; d < L - 1; d += 10) uplight(c, along(d, 1.1, H), along(d + 1, 2, H + 1), 3.5, 4);
        if (built) for (let d = 1; d < L; d += 2.5) lamp(P(at(d), -0.3, 0.05), 0.9, 2.2, { leaf: 0.3 });
        taken.push({ s0, s1: s0 + L, side, depth: 1, zone: sp.zone, kind: OPEN });
        continue;
      }

      const D = Math.min(room, built ? 4.2 : 5.2);
      // A totem in a gap at the start of some runs.
      let a0 = 0.3;
      const gap = guard ? posts.has(run.a) : L > 8 && s0 - totemAt > 38 && high >= 3;
      if (gap) {
        totemAt = s0; a0 = 3.6;
        const q = at(1.6), base = Math.max(0, q.g(1.5)), p = P(q, 1.5, base);
        const kind = low.has(run.a) ? 3 : dome ? 1 : (idx + (side > 0 ? 0 : 1) + sp.name) % 3;
        both(c, (g) => { g.use(M.cast, pal.stone, 0.1); sweep(g, every(1.5, 0, 3), [[0.03, -2.5, 0.5], [0.03, base + 0.05, 0.9], [3, base + 0.05], [3, -2.5, 0.5]]); endCap(g, at(0), 0.03, 3, -2.5, base + 0.05, -1); endCap(g, at(3), 0.03, 3, -2.5, base + 0.05, 1); totem(g, lift(p, 0.05), facing(q), sp.name, (sp.way + (idx % 2)) % 8, kind); });
        lamp(add(lift(p, kind === 3 ? 1.1 : 1.6), facing(q), 0.8), 1.5, 4, { c: [0.9, 0.97, 1.1] });
        lamp(add(lift(p, 0.3), facing(q), 0.9), 3, 4.5, { dir: UP, cone: 0.1 });
        for (let i = 0; i < 12; i++) plant(c, R.pick(pal.front), along(0.3 + (i % 6) * 0.5, i < 6 ? 2.5 : 0.8 + (i % 2) * 1.2, base + 0.05), R.r(0.8, 1.1));
        if (guard) for (let d = 0.4; d < 3.6; d += 1.1) { over(d); plant(c, pick(pal.back, d), along(d, 3.4 + R.r(0, 0.6), base), R.r(1.0, 1.3)); }
        plant(c, R.pick(pal.mid), P(at(2.8), 2.4, base), 1.1);
      } else if (built && L > 10 && idx % 2 === 0 && sp.zone !== 'heritage') {
        a0 = 4.2;
        const q = at(2), base = Math.max(0, q.g(1.4));
        both(c, (g, _f, r) => { g.use(M.cast, pal.stone, 0.1); sweep(g, every(2, 0, 4), [[0.03, -2.5, 0.5], [0.03, base + 0.05, 0.9], [2.6, base + 0.05], [2.6, -2.5, 0.5]]); endCap(g, at(0), 0.03, 2.6, -2.5, base + 0.05, -1); endCap(g, at(4), 0.03, 2.6, -2.5, base + 0.05, 1); bench(g, r, P(q, 1.5, base + 0.05), inward(q)); });
        boll(c, P(at(0.3), 0.5, base), facing(q), pal, q.f);
        for (let i = 0; i < 3; i++) plant(c, pick(pal.mid, i), P(at(0.8 + i * 1.2), 2.4, base), 0.9);
      }
      const A = Math.ceil(a0), B = L - 1;
      if (B - A < 3) continue;
      const lift0 = clamp(Math.max(0, ...cs.map((q) => q.st.g(Math.min(D, 3)))), 0, 0.8);

      if (built) {
        // Two-tier planter: a seat-height front wall and a taller rear bed.
        const st = every(2, A, B), H1 = 0.5 + lift0 * 0.5, H2 = H1 + (sp.zone === 'silver' ? 0.35 : 0.6), T = Math.min(1.9, D * 0.45);
        const style = (idx + (side > 0 ? 1 : 0)) % 3;
        const wall = (g: Geo, far: boolean, r: Rng, o: number, h0: number, h1: number, wood: boolean) => {
          if (far) { g.use(wood ? M.boards : M.stone, wood ? pal.wood : pal.stone, 0.1); sweep(g, st, [[o, h0 - 0.3, 0.6], [o, h1, 1]]); }
          else if (wood) slats(g, r, st, o, h0, h1, pal.wood); else masonry(g, r, st, o, h0, h1, style === 2 ? M.cast : M.granite, pal.stone, style === 2 ? 0.3 : 0.2);
        };
        both(c, (g, far, r) => {
          const wood = style === 1;
          g.use(PLAIN, [0.03, 0.03, 0.03], 0, 0.5); sweep(g, st, [[0.2, -2.5], [0.2, 0.16]]);
          g.use(GLOW, mul(WARM, 1.0)); sweep(g, st, [[0.18, 0.09], [0.18, 0.13]]);
          wall(g, far, r, 0.1, 0.15, H1, wood);
          const capCode = wood || style === 2 ? M.timber : M.cast, capTone = capCode === M.timber ? mul(pal.wood, 1.1) : mul(pal.stone, 1.2);
          if (far) { g.use(capCode, capTone); sweep(g, st, [[0.03, H1], [0.03, H1 + 0.1], [0.55, H1 + 0.1], [0.55, H1]]); } else coping(g, r, st, 0.29, H1, 0.52, 0.1, capCode, capTone, capCode === M.timber ? 2 : 1.2);
          g.use(SCAN.mulch, [1.3, 1.2, 1.1]); sweep(g, st, [[0.5, H1 + 0.03, 0.6], [(0.5 + T) / 2, H1 + 0.12, 0.75], [T, H1 + 0.05, 0.5]], 0.6, true);
          wall(g, far, r, T, H1, H2, !wood && style === 0);
          if (far) { g.use(M.cast, pal.stone); sweep(g, st, [[T - 0.05, H2], [T - 0.05, H2 + 0.08], [T + 0.35, H2 + 0.08]]); } else coping(g, r, st, T + 0.15, H2, 0.4, 0.08, M.cast, mul(pal.stone, 1.2));
          g.use(SCAN.mulch, [1.3, 1.2, 1.1]); sweep(g, st, [[T + 0.3, H2, 0.6], [(T + D) / 2 + 0.2, H2 + 0.2, 0.75], [D, H2 + 0.05, 0.6], [D + 1.2, -1.5, 0.5]], 0.6, true);
          g.use(M.concrete, mul(pal.stone, 0.85), 0.1);
          for (const [q, d] of [[st[0], -1], [st[st.length - 1], 1]] as [St, number][]) {
            endCap(g, q, 0.1, D + 0.3, -2.5, H1 + 0.05, d); endCap(g, q, T, D + 0.3, H1, H2 + 0.05, d);
            if (!far) { g.use(M.cast, mul(pal.stone, 1.2), 0.15).beam(P(q, 0.03, H1 + 0.05), P(q, T, H1 + 0.05), 0.4, 0.1, { ch: 0.02 }); g.beam(P(q, T - 0.05, H2 + 0.04), P(q, D, H2 + 0.04), 0.35, 0.08, { ch: 0.02 }); g.use(M.concrete, mul(pal.stone, 0.85), 0.1); }
          }
          // Stone piers break up the front.
          if (!far) for (let i = 2; i < st.length - 1; i += 3) { g.use(M.granite, mul(pal.stone, 1.1), 0.15).box(P(st[i], 0.3, -0.5), st[i].f, 0.5, H1 + 0.68, 0.62, { ch: 0.03, ao0: 0.6 }); }
          if (style === 2 && sp.zone !== 'east') rail(g, r, st, 0.3, H1 + 0.1, 0.6, { cables: far ? 1 : 2, wood: pal.wood });
        });
        for (let d = A + 0.4; d < B - 0.2; d += 0.6) {
          plant(c, pick(pal.front, d), along(d + R.r(-0.1, 0.1), 0.8 + R.r(0, 0.15), H1 + 0.06), R.r(0.85, 1.15));
          if (T > 1.5 && R.next() < 0.65) plant(c, pick(pal.mid, d, 1), along(d, T - 0.4, H1 + 0.08), R.r(0.75, 1.0));
        }
        for (let d = A + 0.6; d < B - 0.4; d += 1.2) for (let o = T + 0.8; o < D; o += 1.3) {
          const p = along(d + R.r(-0.3, 0.3), o + R.r(-0.2, 0.2), H2 + 0.12); if (nearTrunk(p, 0.8)) continue;
          plant(c, pick(o > T + 1.5 ? pal.back : pal.mid, d, o), p, R.r(1.0, 1.45));
        }
        for (let d = A + 3; d < B - 1.5; d += R.r(5, 8)) {
          const p = along(d, Math.min(D - 0.5, T + 1.5), H2 + 0.1); if (nearTrunk(p, 1.5)) continue;
          const nm = R.pick(pal.tall); plant(c, nm, p, R.r(0.95, 1.3)); uplight(c, along(d - 1, T + 0.5, H2 + 0.05), lift(p, nm === 'coco' ? 5 : 2.2), nm === 'coco' ? 30 : 11, nm === 'coco' ? 12 : 7);
        }
        for (let d = A + 2; d < B - 1; d += 5.5) uplight(c, along(d, 0.65, H1 + 0.05), along(d + 0.8, T + 0.5, H2 + 0.8), 4.5, 4.5);
        for (let d = A + 1; d < B; d += 3) lamp(along(d, -0.35, 0.02), 0.8, 2.2, { leaf: 0.3 });
        for (let d = A + 3; d < B; d += 8) lamp(along(d, -1.2, H1 + 1.6), 2.2, 5, { leaf: 0.4 });
        boll(c, P(at(A), 0.3, H1 + 0.1), facing(at(A), 0.8), pal, at(A).f);
      } else {
        // Rock bank: an earth mound faced with boulders and planted in layers.
        const st = every(1, A, B), top = ((sp.zone === 'silver' ? 0.7 : sp.zone === 'shore' ? 0.9 : 1.15) * R.r(0.8, 1.2) + lift0) * (dome ? 0.75 : high < 3 ? 0.5 : high < 3.5 ? 0.75 : 1) * (fx?.bank() ?? 1);
        const ph = R.r(0, 50), fenced = sp.zone === 'silver' ? idx % 2 === 0 : sp.zone === 'heritage' ? idx % 3 === 1 && !open : false;
        const o0 = fenced ? 0.7 : 0.35;
        const hgt = (d: number, o: number) => {
          const q = at(d), taper = ss(0, 3.5, Math.min(d - A, B - d)), g0 = clamp(q.g(Math.min(o, D)), -0.3, 1);
          const x = clamp((o - o0) / (D - o0)), prof = Math.sin(Math.min(1, x * 1.25) * 1.5708) * (1 - ss(0.75, 1.15, x));
          const ease = guard ? 0.4 + 0.6 * ss(0, 8, ahead[run.a + clamp(Math.round(d), 0, L - 1)]) : 1;
          return Math.max(g0, 0.1) + 0.05 + (dome ? 0.3 * (0.5 + 0.5 * taper) : 0) + top * ease * prof * (0.25 + 0.75 * taper) * (0.7 + 0.6 * fbm(d * 0.15 + ph, o * 0.3));
        };
        const cols = [o0, o0 + 0.5, o0 + 1.2, (o0 + D) / 2 + 0.4, D - 0.8, D, D + 1.3];
        const wall = dome ? 0.42 : 0;
        if (dome) cols[0] = 0.5;
        both(c, (g, far, r) => {
          g.use(M.kerb, mul(pal.stone, 1.05), 0.1);
          if (dome) {
            // A low coursed wall holds the bed under the dome.
            const w = every(2, A, B);
            if (far) { g.use(M.stone, pal.stone); sweep(g, w, [[0.05, -2.5, 0.5], [0.05, wall], [0.55, wall]]); }
            else {
              masonry(g, r, w, 0.06, -0.1, wall - 0.08, M.granite, mul(pal.stone, 1.15), 0.22);
              coping(g, r, w, 0.3, wall - 0.08, 0.52, 0.09, M.cast, mul(pal.stone, 1.3));
              for (let d = A + 1.5; d < B - 1; d += 4) { const q = at(d); g.use(GLOW, mul(WARM, 2)).beam(P(q, 0.03, 0.2), add(P(q, 0.03, 0.2), q.f, 0.35), 0.04, 0.05, { ch: 0 }); }
            }
            g.use(M.concrete, mul(pal.stone, 0.9), 0.1);
            endCap(g, at(A), 0.05, 2.5, -2.5, wall, -1); endCap(g, at(B), 0.05, 2.5, -2.5, wall, 1);
          } else if (far) sweep(g, st, [[0.03, -1, 0.5], [0.03, 0.18], [0.35, 0.18], [0.35, -0.3]]);
          else { sweep(g, st, [[0.04, -2.5, 0.5], [0.04, 0.05, 0.7]]); coping(g, r, every(2, A, B), 0.19, 0.0, 0.32, 0.2, M.kerb, mul(pal.stone, 1.1), 1.0); }
          g.use(SCAN.mulch, [1.4, 1.25, 1.1]);
          const rows = far ? every(3, A, B) : st, i0 = g.count;
          for (const q of rows) {
            const d = q.s - s0;
            cols.forEach((o, i) => {
              const h = i === cols.length - 1 ? Math.min(q.g(o), 0) - 0.4 : i === 0 ? (dome ? wall - 0.04 : 0.1) : hgt(d, o);
              const dh = hgt(d, o + 0.3) - hgt(d, o - 0.3), n = norm(add(UP, q.out, -dh / 0.6));
              g.vert(P(q, o, h), n, q.s * 0.6, o * 0.6, 0.55 + 0.2 * (i / cols.length));
            });
          }
          g.grid(i0, rows.length, cols.length);
          // Boulders set into the face of the bank in groups.
          const rocky = sp.zone === 'east' && side < 0 ? 1 : sp.zone === 'silver' || dome ? 0.6 : 0.85;
          for (let d = A + 1; d < B - 0.5; d += r.r(2.2, 4.2) / rocky) {
            const n = 2 + Math.floor(r.next() * 3);
            for (let i = 0; i < n; i++) {
              const dd = clamp(d + i * r.r(0.7, 1.2), A + 0.5, B - 0.5), big = Math.min(i === 0 ? r.r(0.95, 1.4) : r.r(0.45, 0.85), dome ? 0.85 : open ? 0.6 : 9, headroom(run.a + dd) * 0.6), o = o0 + 0.5 + big * 0.5 + (i % 2) * 0.5;
              boulder(g, r, along(dd, o, hgt(dd, o) - big * 0.35), big * 1.2, big * r.r(0.75, 1.05), big, pal.rock, far ? 0 : 1);
            }
          }
          if (fenced) fence(g, r, every(2, A, B), 0.5, () => 0.1, 0.8, pal.wood);
        });
        for (let d = A + 0.3; d < B - 0.2; d += 0.6) {
          const o = o0 + 0.3 + R.r(0, 0.5); over(d); plant(c, pick(pal.front, d), along(d + R.r(-0.2, 0.2), o, hgt(d, o)), R.r(0.85, 1.2));
        }
        for (let d = A + 0.5; d < B - 0.3; d += 1.0) {
          const o = o0 + 1.2 + R.r(0, 0.9), p = along(d + R.r(-0.3, 0.3), Math.min(o, D - 0.3), hgt(d, o)); over(d); if (!nearTrunk(p, 0.7)) plant(c, pick(pal.mid, d, 1), p, dome ? R.r(0.9, 1.2) : R.r(0.9, 1.3));
        }
        for (let d = A + 0.8; d < B - 0.5; d += 1.5) for (let o = o0 + 2.6; o < D + 0.3; o += 1.5) {
          const oo = o + R.r(-0.3, 0.4), p = along(d + R.r(-0.4, 0.4), oo, hgt(d, Math.min(oo, D))); over(d); if (!nearTrunk(p, 0.9)) plant(c, pick(pal.back, d, oo), p, dome ? R.r(1.0, 1.35) : R.r(1.1, 1.6));
        }
        for (let d = A + 2.5; d < B - 1.5; d += dome ? R.r(6, 10) : R.r(4.5, 7.5)) {
          const o = Math.min(D - 0.4, o0 + R.r(2.2, 3.6)), p = along(d, o, hgt(d, o) - 0.1); if (nearTrunk(p, 1.5)) continue;
          over(d);
          const roomy = headroom(run.a + d) > 2.4;
          const nm = roomy ? R.pick(pal.tall) : R.pick(pal.mid); plant(c, nm, p, dome ? R.r(0.9, 1.15) : R.r(1.0, 1.4));
          uplight(c, along(d - 1.2, o - 1.3, hgt(d - 1.2, o - 1.3)), lift(p, dome || !roomy ? 1.4 : 2.3), dome || !roomy ? 9 : 12, dome || !roomy ? 6.5 : 7.5);
        }
        if (dome) {
          for (let d = A + 1.5; d < B - 1; d += R.r(3.5, 5.5)) uplight(c, along(d, 0.75, wall), along(d + 0.7, 2.6, top + 1.5), 6, 5.5);
          for (let d = A + 1.5; d < B - 1; d += 4) lamp(along(d, -0.3, 0.3), 0.9, 2.6, { leaf: 0.3 });
          for (let d = A + 3; d < B; d += 8) lamp(along(d, -1.0, 2.0), 1.6, 5, { leaf: 0.5 });
        } else for (let d = A + 2; d < B - 1; d += R.r(4.5, 7)) uplight(c, along(d, o0 + 0.15, 0.15), along(d + 0.7, o0 + 2.2, top + 1.2), 5, 5);
        if (dome) for (let d = A + 1; d < B - 1; d += 9) { const q = at(d); boll(c, P(q, 0.3, wall), facing(q, 0.8), pal, q.f); }
        else if (!fenced) for (let d = A + 1; d < B - 1; d += 10) { const q = at(d); boll(c, P(q, 0.55, 0.1), facing(q, 0.8), pal, q.f); }
        else for (let d = A + 2; d < B; d += 6) lamp(along(d, 0.1, 0.8), 0.9, 3);
      }
      taken.push({ s0, s1: s0 + L, side, depth: D + 0.5, zone: sp.zone, kind: OPEN });
    }
  }

  // ---- clear what stood here
  const cover = new Map<number, (typeof taken)[number]>();
  for (const q of taken) for (let s = q.s0; s < q.s1; s++) cover.set(key(s, q.side), q);
  const box = new THREE.Box3();
  for (const c of chunks.values()) box.expandByPoint(new THREE.Vector3(...c.c));
  box.expandByScalar(50);
  let hint = 0;
  const under = (x: number, y: number, z: number) => {
    const l = find(0, x, y, z, hint); hint = l.s;
    if (l.outside > 8 || l.outside <= 0.001) return null;
    const q = cover.get(key(l.s, l.offset));
    return q && l.outside < q.depth ? { q, o: l.outside, h: y - l.y, side: l.offset > 0 ? 1 : -1 } : null;
  };
  const cutMesh = async (m: THREE.Object3D, hit: (x: number, y: number, z: number, v: number, g: THREE.BufferGeometry) => boolean) => {
    const g = (m as THREE.Mesh).geometry; if (!g) return;
    const r = await pace.cut(g, { layers: [], box, hit }); if (r) undo.push(r.undo);
  };
  for (const m of pieces?.children ?? []) {
    if (m.name === 'supertree-solid') await cutMesh(m, (x, y, z, v, g) => {
      const u = under(x, y, z); if (!u || u.h > 3.2 || u.h < -1.5) return false;
      const k = g.attributes.aFit?.getX(v);
      if (k === 12) return false; // palm trunks
      if (u.q.zone === 'shore' && u.side > 0) return false;
      return u.q.kind === OPEN || u.q.kind === LOW || u.o < 0.6;
    });
    else if (m.name === 'supertree-cards') await cutMesh(m, (x, y, z, v, g) => { if (g.attributes.aFit?.getX(v) !== 4) return false; const u = under(x, y, z); return !!u && u.h < 1.5; });
  }
  const fit = host.root.getObjectByName('garden-a-fittings');
  if (fit) await cutMesh(fit, (x, y, z) => { const u = under(x, y, z); return !!u && u.o < 1.4 && u.h < 1.3 && host.fixes.some((f) => f.kind === 1 && Math.hypot(f.p[0] - x, f.p[2] - z) < 0.5); });
  if (spans.some((q) => q.zone === 'shore') && ts.cut) {
    const sb = new THREE.Box3(); for (let s = 20; s <= 256; s += 10) { const p = station(s, 1).o; sb.expandByPoint(new THREE.Vector3(...p)); } sb.expandByScalar(4);
    const seaHit = (lo: number) => (x: number, y: number, z: number) => { const l = find(0, x, y, z, hint); hint = l.s; return l.offset > 0 && l.s > 20 && l.s < 256 && l.outside < 1 && l.offset > l.halfWidth - 0.15 && y - l.y > lo && y - l.y < 1.8; };
    if (pace.due()) await pace.rest();
    undo.push(ts.cut({ layers: ['fence', 'detail', 'fx'], box: sb, hit: seaHit(0.0) }));
    undo.push(ts.cut({ layers: ['solid'], box: sb, hit: seaHit(0.08) }));
  }
  const scatter = (nature?.getObjectByName('nature-plants') as (THREE.Object3D & { scatter?: { groups: { model: { tall: boolean }; items: { x: number; y: number; z: number }[]; mats: Float32Array }[]; last: THREE.Vector3 } }) | undefined)?.scatter;
  if (pace.due()) await pace.rest();
  if (scatter && spans.some((q) => q.zone === 'heritage')) {
    const hid: [Float32Array, number, number][] = [];
    for (const g of scatter.groups) if (!g.model.tall) g.items.forEach((it, i) => { if (g.mats[i * 16 + 15] === 0) return; const u = under(it.x, it.y, it.z); if (u) { hid.push([g.mats, i, g.mats[i * 16 + 13]]); g.mats[i * 16 + 13] = -500; } });
    scatter.last.set(1e9, 0, 0);
    undo.push(() => { for (const [m, i, y] of hid) m[i * 16 + 13] = y; scatter.last.set(1e9, 0, 0); });
  }
  if (pace.due()) await pace.rest();
  if (crowds && spots.length) {
    const h = crowds.place({ id: 'it-garden:fans', owner: 'tracks-it', count: spots.length, fixedCount: true, style: 'spectator', inRaces: true, radius: 200, spots });
    if (h) undo.push(() => h.release());
  }

  // ---- meshes
  if (pace.due()) await pace.rest();
  const sign = signTexture(), { m, u } = edgeMaterial(assets, shared, sign);
  const drop: (() => void)[] = [() => { m.dispose(); sign.dispose(); }]; pace.own(drop);
  const root = new THREE.Group(); root.name = 'it-garden'; root.userData.perfLayer = 'tracks';
  const parts: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Vector3 }[] = [];
  let tris = 0;
  for (const c of chunks.values()) {
    if (!c.near.tris) continue;
    const mk = async (g: Geo) => { const me = new THREE.Mesh(await pace.run(bakeSteps(g, lamps, () => c.floor)), m); drop.push(() => me.geometry.dispose()); me.matrixAutoUpdate = false; me.userData.noReflection = true; me.name = 'it-garden-edge'; root.add(me); return me; };
    tris += c.near.tris;
    parts.push({ near: await mk(c.near), far: await mk(c.far), c: new THREE.Vector3(...c.c) });
  }
  const gEnv = { value: new THREE.Vector4(1, 0.5, 1, 1) }, glow = glowMesh(glows, gEnv); glow.name = 'it-garden-glow'; glow.userData.noReflection = true; root.add(glow);
  drop.push(() => { glow.geometry.dispose(); (glow.material as THREE.Material).dispose(); });
  if (pace.on) await warmUp(ctx, root, pace, (o) => (o.geometry.boundingSphere?.center.distanceTo(ctx.camera.position) ?? 1e9) < 300);
  race.root.add(root);
  const nearR = tier.lite ? 42 : 75, stats: Record<string, unknown> = { variant, tris, plants: nPlants, lamps: lamps.length, fans: spots.length, chunks: parts.length, buildMs: Math.round(performance.now() - t0), ...(pace.on ? pace.spent() : {}), seen, ...(fx ? { fix, cleared: fx.stats.cleared } : {}) };
  const rs: RenderSystem = {
    name: 'it-garden', init() {}, update() {},
    preRender(rc) {
      const cam = rc.camera.position; gEnv.value.y = 0.5 * shared.gaT.value.x;
      let vis = 0;
      for (const p of parts) { const d = p.c.distanceTo(cam); p.near.visible = d < nearR; p.far.visible = !p.near.visible && d < 260; const s = p.near.visible ? p.near : p.far.visible ? p.far : null; if (s) vis += s.geometry.index!.count / 3; }
      stats.vis = vis;
    },
  };
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  pipe?.systems.push(rs);
  return {
    root, u, stats,
    dispose() {
      if (pipe) { const i = pipe.systems.indexOf(rs); if (i >= 0) pipe.systems.splice(i, 1); }
      root.removeFromParent(); for (const p of parts) { p.near.geometry.dispose(); p.far.geometry.dispose(); }
      glow.geometry.dispose(); (glow.material as THREE.Material).dispose(); m.dispose(); sign.dispose();
      undo.reverse().forEach((f) => f());
    },
  };
}
