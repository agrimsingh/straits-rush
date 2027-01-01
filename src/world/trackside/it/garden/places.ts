// Site-built garden edges for the Supertree Grove, the Malay Garden and the Dragonfly Lake crossing. Temporary barriers give way to the permanent landscape of each place.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import type { RenderSystem } from '../../../../render/lighting/shared';
import { loadPbr } from '../../../../render/materials/pbr/store';
import type { Track } from '../../../../sim/track';
import type { CrowdSpot } from '../../../crowds/api';
import { APRON, footDist as colonnadeDist, nearest as colonnadeAt, SYSTEM as COLONNADE } from '../../../lookdev/sky/grove-1/plan';
import { shareAssets } from '../../../lookdev/stretch/nature/assets';
import { locator } from '../itperf/locate';
import { fillMask, keptMask } from '../itperf/mask';
import { inTurn, type Pace } from '../itperf/pace';
import { warmUp } from '../itperf/warm';
import { tierFor } from '../../../lookdev/stretch/nature/garden';
import { paved } from '../../../lookdev/stretch/nature/plan';
import type { Glow } from '../../../lookdev/trials/garden-a/span';
import { glowMesh } from '../../../lookdev/stretches/causeway/fx';
import { ARCH, BOARDS, PENS } from '../../../lookdev/stretches/grove/event';
import { footDist, TRUNKS } from '../../../lookdev/stretches/grove/layout';
import { query, registry, SPECIES, type ResolvedPlant } from '../../../vegetation/core/api';
import { INFO, type VegField } from '../../../vegetation/runtime/field';
import type { Trackside } from '../../types';
import type { Built, Host } from './build';
import { arch, bed, bridgeRail, F, fill, infoTotem, lectern, loop, makeFlora, marker, nameBoard, placeSigns, raceBoard, seatWall, slimRail, TEAK, terrace, wayPost, WEATHERED, type Bed, type WallStyle } from './forms';
import { add, bakeSteps, clamp, Geo, GLOW, lift, mix, mul, norm, Rng, SCAN, STRIDE, sub, UP, type Lamp, type V } from './geo';
import { bollard, IRON, LEAFY, M, P, spike, sweep, WARM, type St } from './kit';
import { makePlants } from './plants';
import { edgeMaterial } from './shade';

export type PlaceVariant = 'court' | 'margin';
export type Place = 'grove' | 'malay' | 'lake';

interface Chunk { near: Geo; far: Geo; c: V; floor: number; place: Place }
interface FanSet { n: number; x: Float32Array; y: Float32Array; z: Float32Array }
interface Fans { defs(): Iterable<{ id: string; spots?: readonly CrowdSpot[] }>; sets: Map<string, FanSet> }
interface Fan { s: number; o: number; p: V; side: number }

// s 828–1078 belongs to the garden-c edges.
const inSpan = (s: number) => (s > 495 && s < 828) || (s > 1078 && s < 1170) || (s > 1322 && s < 1450);

/** Uniforms another stretch attached to its material. */
function uniformsOf(m: THREE.Material, r: THREE.WebGLRenderer): Record<string, THREE.IUniform> {
  const sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, defines: {} };
  try { m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, r); } catch { /* keep what was merged */ }
  return sh.uniforms;
}
function gridOf(m: THREE.Object3D | undefined) {
  const A = (m as THREE.Mesh | undefined)?.geometry?.attributes.position;
  if (!A) return null;
  const N = Math.round(Math.sqrt(A.count)), x0 = A.getX(0), z0 = A.getZ(0), c = A.getX(1) - x0;
  return (x: number, z: number) => {
    const fi = (x - x0) / c, fj = (z - z0) / c, i = Math.floor(fi), j = Math.floor(fj);
    if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return NaN;
    const a = A.getY(j * N + i), b = A.getY(j * N + i + 1), d = A.getY((j + 1) * N + i), e = A.getY((j + 1) * N + i + 1);
    return (a + (b - a) * (fi - i)) * (1 - (fj - j)) + (d + (e - d) * (fi - i)) * (fj - j);
  };
}

export function buildPlaces(ctx: WorldContext, race: RaceSession, t: Track, host: Host, variant: PlaceVariant, only?: Place): Promise<Built | null> {
  return inTurn(ctx, race, 3, (pace) => assemble(pace, ctx, race, t, host, variant, only), () => host.root.parent === race.root);
}

async function assemble(pace: Pace, ctx: WorldContext, race: RaceSession, t: Track, host: Host, variant: PlaceVariant, only?: Place): Promise<Built | null> {
  const ts = ctx.services.get<Trackside>('trackside');
  const shared = ((host.root.getObjectByName('garden-a-ground') as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined)?.uniforms;
  if (!ts || !shared?.gaT) return null;
  const t0 = performance.now(), tier = tierFor(ctx), court = variant === 'court', on = (p: Place) => !only || only === p;
  const [assets] = await Promise.all([shareAssets(ctx, tier.leaf, tier.scan), loadPbr(ctx.renderer)]);
  pace.resume();
  const find = locator(t);
  const flora = makeFlora(assets.cells), plants = { ...makePlants(assets.cells), ...flora.plants };
  const undo: (() => void)[] = [() => assets.dispose()]; pace.own(undo);
  const nature = race.root.getObjectByName('lookdev-stretch:nature'), grove = race.root.getObjectByName('lookdev-stretch-grove');
  const pieces = race.root.getObjectByName('supertree-loop-setpieces');
  const terrAt = gridOf(nature?.getObjectByName('nature-terrain')), groveAt = gridOf(grove?.getObjectByName('grove-terrain'));

  // ---- the grove's own baked light and paving plan
  const gu = grove ? uniformsOf((grove.getObjectByName('grove-terrain') as THREE.Mesh).material as THREE.Material, ctx.renderer) : {};
  const field = gu.nField?.value as THREE.DataArrayTexture | undefined, fbox = gu.nBox?.value as THREE.Vector4 | undefined;
  const half = THREE.DataUtils.fromHalfFloat;
  const texel = (tex: THREE.Texture, x: number, z: number) => {
    const n = (tex.image as { width: number }).width, i = clamp(Math.floor((x - fbox!.x) * fbox!.z * n), 0, n - 1), j = clamp(Math.floor((z - fbox!.y) * fbox!.z * n), 0, n - 1);
    return { k: j * n + i, n, d: (tex.image as { data: Uint16Array }).data };
  };

  // ---- ground
  const groundAt = (x: number, z: number, y: number, s: number) => {
    if (groveAt && s > 512 && s < 826) { const h = groveAt(x, z); if (Math.abs(h - y) < 3) return h; }
    const made = ts.madeGround?.(x, z) ?? -Infinity;
    if (made > -Infinity) return made;
    if (terrAt && s > 1085 && s < 1350) { const h = terrAt(x, z); if (Math.abs(h - y) < 3) return h; }
    return ctx.world.groundHeight(x, z);
  };
  const cache = new Map<number, St>();
  const station = (s: number, side: number): St => {
    const k = Math.round(s * 4) * 2 + (side > 0 ? 1 : 0), hit = cache.get(k); if (hit) return hit;
    s = Math.round(s * 4) / 4;
    const f = t.frameAt(0, s), e = side > 0 ? f.L : f.R, p = t.pointAt(0, s, side * e, 0.03), q = t.pointAt(0, s, side * (e + 1), 0.03);
    const o: V = [p.x, p.y, p.z], out = norm([q.x - p.x, 0, q.z - p.z]), memo = new Map<number, number>();
    const st: St = { s, o, out, f: [f.fx, 0, f.fz], g: (d) => { const m = Math.round(d * 4); let v = memo.get(m); if (v === undefined) { v = groundAt(o[0] + out[0] * d, o[2] + out[2] * d, o[1], s) - o[1]; memo.set(m, v); } return v; } };
    cache.set(k, st); return st;
  };
  /** Point `o` out and `h` above the edge at any `s`. */
  const at = (s: number, side: number, o: number, h = 0): V => {
    const a = Math.floor(s * 2) / 2, A = station(a, side), B = station(a + 0.5, side);
    return mix(P(A, o, h), P(B, o, h), (s - a) * 2);
  };
  const gnd = (s: number, side: number, o: number) => station(s, side).g(o);
  const onG = (s: number, side: number, o: number, h = 0) => at(s, side, o, gnd(s, side, o) + h);
  const run = (s0: number, s1: number, side: number, step = 1.5, dy?: (q: St) => number): St[] => {
    const n = Math.max(1, Math.round((s1 - s0) / step));
    return Array.from({ length: n + 1 }, (_, i) => { const q = station(s0 + ((s1 - s0) * i) / n, side); return dy ? { ...q, o: lift(q.o, dy(q)) } : q; });
  };
  const facing = (q: St, k = 0.5) => norm(add(mul(q.f, -1), q.out, -k));
  const walled = (s: number, side: number) => { const q = t.sampleAt(0, s); return !!(side > 0 ? q.wallL : q.wallR); };

  // ---- people, boards and trunks
  const fans: Fan[] = [];
  const crowd = (window as unknown as { __crowds?: { sim?: { fans?: Fans } } }).__crowds?.sim?.fans;
  let hint = 600;
  const loc = (x: number, y: number, z: number) => { const l = find(0, x, y, z, hint); hint = l.s; return l; };
  const addFan = (x: number, y: number, z: number) => { const l = loc(x, y, z); if (l.outside < 12 && inSpan(l.s) && Math.abs(l.y - y) < 6) fans.push({ s: l.s, o: l.outside, p: [x, y, z], side: l.offset > 0 ? 1 : -1 }); };
  if (crowd?.defs) for (const d of [...crowd.defs()]) {
    if (pace.due()) await pace.rest();
    const set = crowd.sets.get(d.id);
    if (set && !d.id.startsWith('crowds:onlookers:')) for (let i = 0; i < set.n; i++) addFan(set.x[i], set.y[i], set.z[i]);
    else for (const q of d.spots ?? []) addFan(q.pos.x, q.pos.y, q.pos.z);
  } else for (const a of ts.spectators) for (const r of a.rows) for (const p of r.points) addFan(p.x, p.y, p.z);
  const byS = new Map<number, Fan[]>();
  const key = (s: number, side: number) => Math.floor(s) * 2 + (side > 0 ? 1 : 0);
  for (const f of fans) { const k = key(f.s, f.side); const l = byS.get(k); if (l) l.push(f); else byS.set(k, [f]); }
  const fansNear = (s0: number, s1: number, side: number) => { const r: Fan[] = []; for (let s = Math.floor(s0); s <= s1; s++) { const l = byS.get(key(s, side)); if (l) r.push(...l); } return r; };
  const front = (s0: number, s1: number, side: number) => Math.min(99, ...fansNear(s0, s1, side).map((f) => f.o));
  const crowded = (p: V, r: number, s: number, side: number) => fansNear(s - r - 1, s + r + 1, side).some((f) => Math.hypot(f.p[0] - p[0], f.p[2] - p[2]) < r);

  const boards: { s: number; side: number }[] = [];
  for (const o of ts.layers.sign ?? []) {
    if (pace.due()) await pace.rest();
    const g = (o as THREE.Mesh).geometry, A = g?.attributes.position, I = g?.index; if (!A || !I) continue;
    for (let i = 0; i < I.count; i += 6) {
      const v = I.getX(i); if (v === I.getX(i + 1)) continue;
      const l = loc(A.getX(v), A.getY(v), A.getZ(v)); if (l.outside > 7 || !inSpan(l.s) || A.getY(v) - l.y > 5) continue;
      const side = l.offset > 0 ? 1 : -1; if (!boards.some((b) => b.side === side && Math.abs(b.s - l.s) < 5)) boards.push({ s: l.s, side });
    }
  }
  if (grove) for (const [s, side] of BOARDS) boards.push({ s, side });
  {
    const g = (nature?.getObjectByName('nature-signs') as THREE.Mesh | undefined)?.geometry, A = g?.attributes.position, U = g?.attributes.uv;
    if (A && U) for (let v = 0; v < A.count; v += 4) {
      if (U.getX(v) >= 0.5 && 1 - (U.getY(v) + U.getY(Math.min(v + 2, A.count - 1))) / 2 > 0.773) continue;
      const l = loc(A.getX(v), A.getY(v), A.getZ(v)); if (l.outside > 7 || !inSpan(l.s)) continue;
      const side = l.offset > 0 ? 1 : -1; if (!boards.some((b) => b.side === side && Math.abs(b.s - l.s) < 5)) boards.push({ s: l.s, side });
    }
  }
  const boardNear = (s: number, side: number, before: number, after = 3) => boards.some((b) => b.side === side && b.s - s < before && s - b.s < after);

  const trunks: V[] = host.trees.filter((q) => q.out < 14 && inSpan(q.s)).map((q) => q.p);
  const custom: ResolvedPlant[][] = [...registry.plants];
  for (const set of custom) for (const p of set) {
    const k = SPECIES[p.species]?.kind; if (k !== 'tree' && k !== 'palm') continue;
    if (p.x < 1050 || p.x > 1450 || p.z < -200 || p.z > 340) continue;
    trunks.push([p.x, p.y, p.z]);
  }
  const nearTrunk = (p: V, r: number) => trunks.some((q) => Math.abs(q[0] - p[0]) < r && Math.abs(q[2] - p[2]) < r && Math.hypot(q[0] - p[0], q[2] - p[2]) < r);
  const branches = t.data.paths.filter((q) => q.index > 0);
  const onBranch = (p: V, r = 1.2) => branches.some((b) => { const l = find(b.index, p[0], p[1], p[2]); return l.outside < r && Math.abs(l.y - p[1]) < 6; });

  // ---- output
  const chunks = new Map<string, Chunk>();
  let place: Place = 'grove';
  let scrap: Chunk | null = null;
  const chunk = (s: number): Chunk => {
    if (scrap) return scrap;
    const k = `${place}${Math.floor(s / 36)}`; let c = chunks.get(k);
    if (!c) { const p = t.pointAt(0, Math.floor(s / 36) * 36 + 18); chunks.set(k, (c = { near: new Geo(), far: new Geo(), c: [p.x, p.y, p.z], floor: p.y, place })); }
    return c;
  };
  const lamps: Lamp[] = [], glows: Glow[] = [];
  let R = new Rng(court ? 2203 : 3301);
  let nPlants = 0, gain = 1;
  const seed = () => Math.floor(R.next() * 1e6) + 1;
  const both = (s: number, f: (g: Geo, far: boolean, r: Rng) => void) => { const c = chunk(s), k = seed(); f(c.near, false, new Rng(k)); f(c.far, true, new Rng(k)); };
  /** Grow a plant; `max` caps its height in metres. */
  const plant = (s: number, name: string, p: V, k = 1, max = Infinity, keep = 0) => {
    const f = plants[name]; if (!f) return;
    const c = chunk(s), sd = seed(), o = lift(p, -0.04), i0 = c.near.v.n, j0 = c.far.v.n; nPlants++;
    f(c.near, new Rng(sd), o, k, false); f(c.far, new Rng(sd), o, k, true);
    if (max === Infinity) return;
    const A = c.near.v.a; let top = o[1];
    for (let i = i0; i < c.near.v.n; i += STRIDE) if (A[i + 1] > top) top = A[i + 1];
    const lim = max * (0.8 + 0.2 * ((sd % 89) / 89));
    if (top - o[1] <= lim) return;
    const q = Math.max(0.3, lim / (top - o[1]));
    for (const [g, from] of [[c.near, i0], [c.far, j0]] as [Geo, number][]) { const B = g.v.a; for (let i = from; i < g.v.n; i += STRIDE) for (let a = 0; a < 3; a++) B[i + a] = o[a] + (B[i + a] - o[a]) * (a === 1 ? q : Math.max(q, keep)); }
  };
  const lamp = (p: V, I: number, r: number, o: Partial<Lamp> = {}) => lamps.push({ p, c: WARM, I: I * gain, r, ...o });
  const glow = (p: V, size = 0.25, k = 0.4, c: V = WARM) => glows.push({ p, size, k, c });
  const uplight = (s: number, p: V, to: V, I = 5, r = 5, c: V = LEAFY) => {
    const d = norm(sub(to, p)); spike(chunk(s).near, p, d);
    lamp(add(p, d, 0.2), I, r, { c, dir: d, cone: 0.45, soft: 1.2 }); glow(lift(p, 0.3), 0.2, 0.3);
  };
  /** Soft fill over a stretch of wall, as spill from the path lighting. */
  const wash = (s0: number, s1: number, side: number, I = 1.6, o = -1.0, h = 2.2, step = 6) => { for (let s = s0 + step / 2; s < s1 + step / 2 - 0.1; s += step) lamp(at(Math.min(s, s1), side, o, h), I, step * 1.1, { soft: 2, leaf: 0.6 }); };
  const boll = (s: number, p: V, face: V, body: V = [0.05, 0.05, 0.055]) => {
    both(s, (g) => bollard(g, p, face, body));
    lamp(add(lift(p, 0.75), face, 0.25), 2.0, 4, { soft: 0.8 }); glow(add(lift(p, 0.75), face, 0.1), 0.3, 0.45);
  };
  for (const f of host.fixes) {
    const k = f.I * f.n;
    if (f.kind === 0) lamps.push({ p: mix(f.p, f.at, 0.35), I: k * 30, r: f.r * 2.2, c: f.c, dir: norm(sub(f.at, f.p)), cone: 0.3, soft: 12, leaf: 0.6 });
    else lamps.push({ p: f.p, I: k * 0.5, r: Math.min(5, f.r), c: f.c });
  }

  /** Ground taken over: [s0, s1, side, depth]. */
  const taken: [number, number, number, number][] = [];
  const take = (s0: number, s1: number, side: number, depth: number) => { if (!scrap) taken.push([s0, s1, side, depth]); };
  /** Builds `now` in place of `was`, leaving the random stream of everything after it as it was. */
  const swap = (was: () => void, now: () => void, sd: number) => {
    const nl = lamps.length, ng = glows.length, np = nPlants;
    scrap = { near: new Geo(), far: new Geo(), c: [0, 0, 0], floor: 0, place };
    was();
    scrap = null; lamps.length = nl; glows.length = ng; nPlants = np;
    const keep = R; R = new Rng(sd); now(); R = keep;
  };

  /** A free-form bed along the edge, its base following the ground. */
  const makeBed = (s0: number, s1: number, side: number, o0: number, D: number, o: { wave?: number; round?: number; level?: number; base?: number } = {}): Bed => {
    const L = s1 - s0, ph = R.r(0, 20), w = o.wave ?? 0.25;
    const lvl = (s: number) => o.level ?? clamp(gnd(s, side, o0 + D * 0.5), -0.6, 1.2) + (o.base ?? 0);
    const sm = (s: number) => (lvl(s - 2) + lvl(s) + lvl(s + 2)) / 3;
    return bed(L, (d, oo) => at(s0 + d, side, oo, sm(s0 + d)), (u) => o0 + w * (0.5 + 0.5 * Math.sin(u * L * 0.45 + ph)), (u) => D * (0.8 + 0.35 * Math.sin(u * Math.PI) + 0.15 * Math.sin(u * L * 0.7 + ph * 2)), o.round ?? Math.min(1.2, D * 0.4));
  };
  interface BedLook { wall: WallStyle; dome?: number; low: string[]; mid?: string[]; tall?: string[]; every?: number; max?: number; dens?: number; lit?: number; k?: number; mass?: string; keep?: number; cap?: (u: number) => number }
  const plantBed = (s0: number, side: number, b: Bed, L: BedLook) => {
    const H = L.wall.H, dome = L.dome ?? 0.15, soil = H - 0.08, ins = L.wall.w, sm = s0 + b.L / 2, st = loop(b.outline()), half = st.length / 2;
    both(sm, (g, far, r) => {
      seatWall(g, r, far ? st.filter((_, i) => i % 2 === 0 || i === st.length - 1) : st, L.wall, far, (i) => i < (far ? half / 2 : half));
      g.use(SCAN.mulch, [1.3, 1.2, 1.1]); fill(g, b, soil, dome, ins * 0.8);
      if (L.mass) flora.massBed(g, r, b, soil, ins, Math.min(0.42, (L.max ?? 1) * 0.55), far, L.mass, L.cap && ((u) => Math.min(1, L.cap!(u) / (L.max ?? 1))));
    });
    const spot = (u: number, v: number): V => { const d = b.depth(u), m = Math.min(0.45, (ins + 0.1) / d); return lift(b.at(u, m + (1 - 2 * m) * v), soil + dome * Math.sin(v * Math.PI)); };
    const dens = L.dens ?? 1, k = L.k ?? 1, drift = Math.floor(R.r(0, 10));
    const pick = (l: string[], d: number) => (R.next() < 0.75 ? l[(drift + Math.floor(d / 4)) % l.length] : R.pick(l));
    for (let d = 0.5; d < b.L - 0.4; d += 0.55 / dens) {
      const u = d / b.L, D = b.depth(u) - ins * 2; if (D < 0.2) continue;
      const max = L.cap ? L.cap(u) : L.max, lift0 = L.mass ? 0.12 : 0;
      plant(s0 + d, pick(L.low, d), lift(spot(u, R.r(0, 0.15)), lift0 * 0.5), R.r(0.8, 1.1) * k, max, L.keep);
      if (D > 0.5) for (let v = Math.min(0.7, D * 0.8); v < D; v += 0.85 / dens) {
        const p = spot(clamp(u + R.r(-0.2, 0.2) / b.L), v / D); if (nearTrunk(p, 0.6)) continue;
        const list = L.mid && v > 0.5 && D > 1.2 ? L.mid : L.low;
        plant(s0 + d, pick(list, d + v * 3), lift(p, lift0), R.r(0.8, 1.15) * k, max, L.keep);
      }
    }
    if (L.tall) for (let d = Math.min(b.L / 2, R.r(1.5, 3)); d < b.L - 1; d += (L.every ?? 6) * R.r(0.8, 1.2)) {
      const p = spot(d / b.L, 0.6); if (nearTrunk(p, 1.2) || crowded(p, 1.5, s0 + d, side)) continue;
      plant(s0 + d, R.pick(L.tall), p, R.r(0.9, 1.15) * k, L.max ? L.max * 1.6 : Infinity);
      uplight(sm, spot(clamp((d - 1) / b.L), 0.05), lift(p, 1.5), 7, 5.5);
    }
    const gap = L.lit ?? 6;
    if (gap > 0) for (let d = Math.min(b.L / 2, 2); d < b.L - 0.5; d += gap) {
      uplight(sm, spot(d / b.L, 0), lift(spot(clamp((d + 0.8) / b.L), 0.8), 0.9), 4.5, 4.5);
      if (L.wall.lit) lamp(add(lift(b.at(d / b.L, 0), 0.15), station(s0 + d, side).out, -0.5), 0.7, 2.2, { leaf: 0.3 });
    }
  };

  const seatDark: WallStyle = { code: M.granite, tone: [0.17, 0.165, 0.165], cap: F.honed, capTone: [0.28, 0.27, 0.26], H: 0.5, w: 0.45, lit: 3.5, gloss: 0.3, strip: 0.45 };
  const seatWood: WallStyle = { code: F.honed, tone: [0.15, 0.145, 0.14], cap: M.timber, capTone: mul(TEAK, 1.15), H: 0.48, w: 0.5, lit: 3.5, wood: true, strip: 0.45 };
  const way = (s: number, p: V, dir: V, info: boolean, H: number) => {
    both(s, (g) => (info ? infoTotem : wayPost)(g, p, dir, H));
    lamp(add(lift(p, H - 0.5), dir, 1.0), 1.6, 4, { soft: 1.2 }); glow(lift(p, H - 0.3), 0.5, 0.12, [0.8, 0.9, 1.1]);
  };
  const named = (s: number, p: V, dir: V, w: number, y0: number) => {
    both(s, (g) => nameBoard(g, p, dir, w, y0));
    lamp(add(lift(p, y0 + 0.3), dir, 1.3), 2.2, 4, { soft: 1.2 });
  };
  const kerbLow: WallStyle = { code: M.kerb, tone: [0.26, 0.25, 0.23], cap: M.cast, capTone: [0.3, 0.29, 0.27], H: 0.16, w: 0.22 };
  const kerbDark: WallStyle = { code: F.honed, tone: [0.14, 0.135, 0.135], cap: F.honed, capTone: [0.2, 0.195, 0.19], H: 0.24, w: 0.3, lit: 4 };

  // ================================================================ grove
  const pens: [number, number, number][] = [];
  if (pace.due()) await pace.rest();
  if (grove && on('grove')) {
    place = 'grove'; gain = 0.95;
    // Where the barriers actually stand.
    const solid = (grove.getObjectByName('grove-solid') as THREE.Mesh).geometry, A = solid.attributes.position, I = solid.index!, Mt = solid.attributes.aInfo, C = solid.attributes.aTint;
    const steel = (v: number) => Math.round(Mt.getX(v)) === -23 && Math.abs(C.getX(v) - 0.42) < 0.01 && Math.abs(C.getZ(v) - 0.45) < 0.01;
    const seen = new Set<number>(); hint = 600;
    for (let i = 0; i < I.count; i += 9) {
      const v = I.getX(i); if (!steel(v)) continue;
      const l = loc(A.getX(v), A.getY(v), A.getZ(v));
      if (Math.abs(l.outside - 1) < 0.25 && Math.abs(l.s - ARCH) > 2 && A.getY(v) - l.y > 0.6) seen.add(key(l.s, l.offset));
    }
    for (const [a, b, side] of PENS) {
      let s0 = -1, last = -1;
      for (let s = a - 2; s <= b + 6; s++) {
        if (seen.has(key(s, side)) && s <= b + 2) { if (s0 < 0) s0 = s; last = s; }
        else if (s0 >= 0 && s - last > 3) { if (last - s0 >= 3) pens.push([s0, last + 1, side]); s0 = -1; }
      }
    }
    const forest = ['fern', 'gold', 'fern', 'purple', 'cover', 'ixO'], plaza = ['bromG', 'fern', 'bromR', 'gold', 'fern', 'ixO', 'goldgrass'];
    const room = (s: number, side: number, o: number) => { const p = at(s, side, o); return footDist(p[0], p[2]) > 0.8 && !nearTrunk(p, 1) && !onBranch(p, 0.5); };
    // The colonnade around the grove keeps its forecourt open, so the lit walk shows from the route.
    const ringed = !!race.root.getObjectByName(COLONNADE);
    /** Metres from the colonnade's apron. */
    const offRing = (p: V) => (ringed ? colonnadeDist(p[0], p[2], APRON, 0) : 1e3);
    /** Whether `p` stands in the view of the colonnade's open front. */
    const beforeRing = (p: V) => {
      const q = ringed ? colonnadeAt(p[0], p[2]) : null;
      return !!q && q.d < 0 && q.s > -4 && q.s < q.run.length + 4 && -q.d < q.run.def.court + (q.run.def.id === 'south' ? 12 : 4);
    };
    const inView = (b: Bed, tall = true) => [0.1, 0.3, 0.5, 0.7, 0.9].some((u) => (tall && beforeRing(b.at(u, 1))) || offRing(b.at(u, 1)) < 1.5);
    /** Depth left for a bed that starts `o0` out and stops short of the colonnade. */
    const roomTo = (s: number, side: number, o0: number, D: number) => { let d = D; while (d > 0 && offRing(at(s, side, o0 + d)) < 1.6) d -= 0.2; return d; };
    /** A low bed in place of a tall one before the colonnade. */
    const lowBed = (s0: number, s1: number, side: number, o0: number, D: number, low: string[], wood: boolean) => {
      let a = s0, b = s1;
      while (a < b && roomTo(a, side, o0, D) < 1.2) a += 0.5;
      while (b > a && roomTo(b, side, o0, D) < 1.2) b -= 0.5;
      if (b - a < 4) return;
      const n = Math.ceil(b - a), fit = Array.from({ length: n + 1 }, (_, i) => roomTo(a + ((b - a) * i) / n, side, o0, D));
      const deep = (u: number) => { const i = Math.round(u * n); return Math.min(...fit.slice(Math.max(0, i - 2), i + 3)); };
      const lvl = (s: number) => clamp((gnd(s - 2, side, o0 + 0.8) + gnd(s, side, o0 + 0.8) + gnd(s + 2, side, o0 + 0.8)) / 3, -0.6, 1.2);
      const bd = bed(b - a, (q, o) => at(a + q, side, o, lvl(a + q)), (u) => o0 + 0.15 * (0.5 + 0.5 * Math.sin(u * (b - a) * 0.45)), (u) => (deep(u) - 0.3) * (0.9 + 0.1 * Math.sin(u * Math.PI)), 0.6);
      plantBed(a, side, bd, { wall: court ? { ...seatDark, H: 0.4, w: 0.3, lit: 0, strip: 0, foot: -1.5 } : kerbLow, dome: 0.15, low, mid: wood ? ['fern', 'philo', 'gold'] : ['fern', 'bromG', 'gold'], max: 0.75, dens: 1.1, lit: 5, k: 1.2, mass: court ? (wood ? 'forest' : 'plaza') : undefined, keep: 0.8 });
      take(a, b, side, o0 + Math.max(...fit) + 0.5);
    };
    for (const [pi, [a, b, side]] of pens.entries()) {
      if (pace.due()) await pace.rest();
      const fr = front(a, b, side), back = clamp(fr - 0.3, 1.1, 2.6), wood = a < 600 || a > 770;
      const low = wood ? forest : plaza;
      const L = b - a;
      // Race boards hung on the rail keep the event in view.
      const gaps: number[] = L > 26 ? [a + L * 0.28, a + L * 0.72] : L > 9 && pi % 4 !== 3 ? [a + L * (pi % 2 ? 0.62 : 0.38)] : [];
      const lvl = (s: number) => clamp(gnd(s, side, 1.4), 0.05, 0.6);
      const b0 = a - 0.3, b1 = b + 0.3, D = Math.max(1.1, back - 0.1), ph = R.r(0, 6), sw = Math.min(0.18, D * 0.12);
      const wave = (u: number) => sw * (0.5 + 0.5 * Math.sin(u * (b1 - b0) * 0.45 + ph));
      const bd = bed(b1 - b0, (d, o) => at(b0 + d, side, o, (lvl(b0 + d - 1) + lvl(b0 + d + 1)) / 2 - 0.05), (u) => 0.1 + wave(u), (u) => D - wave(u), 0.3);
      const mid = wood ? ['philo', 'fern', 'gold', 'purple'] : ['fern', 'bromG', 'gold', 'ixO'];
      const under = (u: number) => gaps.some((g) => Math.abs(b0 + u * (b1 - b0) - g) < 3);
      if (court) plantBed(b0, side, bd, { wall: { ...(wood ? seatWood : seatDark), H: 0.5, w: 0.26 }, dome: 0.1, low, mid, max: 0.62, cap: (u) => (under(u) ? 0.1 : 0.62), dens: 1.3, lit: 4, k: 1.3, mass: wood ? 'forest' : 'plaza', keep: 0.8 });
      else plantBed(b0, side, bd, { wall: wood ? kerbLow : kerbDark, dome: 0.2, low, mid, max: 0.9, cap: (u) => (under(u) ? 0.4 : 0.9), dens: 1.25, lit: 5, k: 1.2 });
      gaps.forEach((g, i) => {
        const q = station(g, side), y = lvl(g);
        both(g, (geo) => raceBoard(geo, P(q, back + 0.02, y), mul(q.out, -1), pi + i, court ? 0.72 : 0.6, 1.9));
        lamp(P(q, 0, y + 1.5), 1.0, 3);
      });
      // A slim rail behind the bed holds the crowd line.
      const st = run(a, b, side, 2.2, (q) => lvl(q.s));
      both((a + b) / 2, (g, far) => slimRail(g, st, back + 0.08, 0, far, court ? 1.25 : 1.0, [0.08, 0.08, 0.085], court ? TEAK : undefined));
      wash(a, b, side, 2.3);
      // Planting behind the crowd, kept low near the trunks.
      const people = fansNear(a, b, side).filter((f) => f.o < 5.2), rear = Math.max(3, ...people.map((f) => f.o)) + 0.9;
      let s0 = -1;
      for (let s = a; s <= b + 1; s++) {
        const ok = s <= b && room(s, side, rear + 0.5) && room(s, side, rear + 2.2) && !crowded(at(s, side, rear + 1.2), 1.3, s, side) && !(side < 0 && (Math.abs(s - 594) < 4 || Math.abs(s - 783) < 4));
        if (ok && s0 < 0) s0 = s;
        if (!ok && s0 >= 0) {
          if (s - s0 >= 6) {
            if (pace.due()) await pace.rest();
            const p = at((s0 + s) / 2, side, rear + 2), nearT = footDist(p[0], p[2]) < 10;
            const bd = makeBed(s0, s, side, rear, 2.4, { wave: 0.5 }), from = s0;
            const grow = () => {
              plantBed(from, side, bd, { wall: court ? { ...seatDark, H: 0.6, lit: 0, strip: 0, foot: -1.5 } : { ...kerbLow, H: 0.16 }, dome: 0.4, low, mid: wood ? ['fern', 'philo', 'ginger', 'shrub'] : ['fern', 'shrub', 'cordyline', 'bromG'], tall: nearT ? ['cycad', 'shrub', 'ginger'] : ['lady', 'cane', 'ginger2', 'dracaenag', 'lowfan'], every: 3.5, max: nearT ? 1.4 : 2.5, dens: 1.0, lit: 5, k: 1.3, mass: court ? (wood ? 'forest' : 'plaza') : undefined, keep: 0.7 });
              take(from, s, side, rear + 4);
            };
            if (inView(bd)) swap(grow, () => lowBed(from, s, side, rear, 2.2, low, wood), 4100 + from); else grow();
          }
          s0 = -1;
        }
      }
    }

    // Crescent beds in the gaps between pens.
    const free = (s: number, side: number, D: number) => {
      if (Math.abs(s - ARCH) < 3.5 || boardNear(s, side, 6, 3) || pens.some(([a, b, k]) => k === side && s > a - 2 && s < b + 2.2)) return false;
      if (side > 0 && s > 768) return false;
      if ((side < 0 && (Math.abs(s - 630) < 3 || Math.abs(s - 766) < 3)) || (side > 0 && Math.abs(s - 742) < 3)) return false;
      for (const o of [0.8, D]) { const p = at(s, side, o); if (footDist(p[0], p[2]) < 1.2 || nearTrunk(p, 1) || onBranch(p) || ts.site?.inBuilding?.(p[0], p[2], 0.5) && s < 620) return false; }
      return Math.abs(gnd(s, side, D)) < 1.2;
    };
    for (const side of [1, -1]) {
      let s0 = -1;
      for (let s = 522; s <= 820; s++) {
        if (pace.due()) await pace.rest();
        const ok = s < 818 && free(s, side, 3.2);
        if (ok && s0 < 0) s0 = s;
        if (!ok && s0 >= 0) {
          const L = s - s0;
          if (L >= 4.5) {
            const n = Math.max(1, Math.round(L / 16)), w = L / n;
            for (let i = 0; i < n; i++) {
              if (pace.due()) await pace.rest();
              const a = s0 + i * w + 0.5, b = a + w - 1.5, wood = a < 600, p = at((a + b) / 2, side, 2);
              const nearT = footDist(p[0], p[2]) < 12;
              const bd = makeBed(a, b, side, 0.5, 3.0, { wave: 0.6 });
              const look: BedLook = wood
                ? { wall: court ? seatWood : kerbLow, dome: 0.25, low: forest, mid: ['philo', 'fern', 'ginger', 'cordyline'], tall: ['lady', 'alo', 'cane'], every: 4, max: 2.4, k: 1.3, mass: court ? 'forest' : undefined }
                : { wall: court ? { ...seatDark, H: 0.55, w: 0.5 } : kerbDark, dome: 0.35, low: plaza, mid: ['bromG', 'fern', 'gold', 'cordyline'], tall: nearT ? ['cycad'] : ['cycad', 'lowfan', 'lady'], every: 5, max: nearT ? 1.2 : 2.2, k: 1.3, mass: court ? 'plaza' : undefined };
              const grow = () => {
                plantBed(a, side, bd, look); wash(a, b, side, 2.0);
                if (!court) boll(a, onG(a - 0.6, side, 0.7), facing(station(a, side), 0.8));
                take(a - 1, b + 1, side, 4.2);
              };
              if (inView(bd, false)) swap(grow, () => { lowBed(a, b, side, 0.5, 2.6, look.low, wood); wash(a, b, side, 2.0); }, 5100 + Math.round(a)); else grow();
            }
          }
          s0 = -1;
        }
      }
    }

    // Low crescent beds where the plaza opens in front of the trunks.
    for (const side of [1, -1]) {
      let s0 = -1;
      for (let s = 620; s <= 745; s++) {
        if (pace.due()) await pace.rest();
        const p = at(s, side, 1.2);
        let d = 99; for (const T of TRUNKS) d = Math.min(d, Math.hypot(T.x - p[0], T.z - p[2]) - T.seat);
        const ok = s < 744 && d > 2.2 && footDist(p[0], p[2]) < 1.2 && !boardNear(s, side, 6, 3) && !pens.some(([a, b, k]) => k === side && s > a - 2 && s < b + 2.2);
        if (ok && s0 < 0) s0 = s;
        if (!ok && s0 >= 0) {
          if (s - s0 >= 5) {
            const a = s0, b = s, y = clamp(gnd((a + b) / 2, side, 2.5), -0.2, 0.5);
            const bd = bed(b - a, (dd, o) => at(a + dd, side, o, y), (u) => 0.3 + 0.5 * Math.sin(u * Math.PI), (u) => 1.5 + 0.6 * Math.sin(u * Math.PI), 0.6);
            plantBed(a, side, bd, { wall: court ? { ...seatDark, H: 0.45, w: 0.4, foot: -1.5 } : { ...kerbDark, foot: -1.5 }, dome: 0.2, low: plaza, mid: ['fern', 'bromG', 'gold'], max: 0.9, lit: 4.5, k: 1.3, mass: court ? 'plaza' : undefined, keep: 0.8 });
            wash(a, b, side, 2.0);
          }
          s0 = -1;
        }
      }
    }

    if (court) {
      // Low planting carries the edge under the corner boards.
      for (const [s, side] of BOARDS) {
        if (pace.due()) await pace.rest();
        const a = s - 5, b = s + 3;
        if (pens.some(([x, y, k]) => k === side && x < b && y > a)) continue;
        let ok = true; for (let q = a; q <= b; q += 2) { const p = at(q, side, 1.2); if (footDist(p[0], p[2]) < 0.3 || nearTrunk(p, 1) || front(q - 1, q + 1, side) < 1.6) ok = false; }
        if (!ok) continue;
        const y = clamp(gnd(s, side, 1.5), -0.2, 0.5);
        const bd = bed(b - a, (d, o) => at(a + d, side, o, y), () => 0.15, () => 1.1, 0.3);
        plantBed(a, side, bd, { wall: { ...seatDark, H: 0.32, w: 0.22, foot: -1.5 }, dome: 0.05, low: plaza, max: 0.45, lit: 4, k: 1.1, mass: 'plaza', keep: 0.8 });
        wash(a, b, side, 2.0);
      }
    }

    // Bromeliads and rim markers in the planters around the nearer trunks.
    for (const T of TRUNKS) {
      if (pace.due()) await pace.rest();
      const l = find(0, T.x, 5, T.z); if (l.outside > 22 || l.s < 600 || l.s > 780 || !groveAt) continue;
      const a0 = (T.door ?? 0) + T.gap, a1 = (T.door ?? 0) + Math.PI * 2 - T.gap, n = Math.round(((a1 - a0) * T.seat) / 0.75);
      const toRoad = Math.atan2(-(station(l.s, 1).o[2] - T.z), station(l.s, 1).o[0] - T.x);
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * (i + 0.5)) / n, cs = Math.cos(a), sn = -Math.sin(a);
        if (Math.cos(a - toRoad) < -0.3) continue;
        let r = T.seat; const out = (rr: number) => { const q = loc(T.x + cs * rr, 5, T.z + sn * rr); return q.outside; };
        while (r > T.wall + 0.3 && out(r) < 0.7) r -= 0.2;
        const y = groveAt(T.x + cs * r, T.z + sn * r), room = r - 0.6 - T.foot;
        const pt = (rr: number, h: number): V => [T.x + cs * rr, y + h, T.z + sn * rr];
        if (room > 0.6) {
          plant(l.s, plaza[Math.floor(i / 5 + T.i) % plaza.length], pt(r - 0.95, 0.45), R.r(1.2, 1.5));
          if (room > 1.5 && i % 2) plant(l.s, i % 4 === 1 ? 'fern' : 'cordyline', pt(r - 1.5, 0.55), 1.3, 1.2);
        }
        if (i % 5 === 2) {
          const p = pt(r - 0.08, 0.2), nrm: V = [cs, 0, sn];
          both(l.s, (g) => marker(g, p, nrm, [-sn, 0, cs], 2.6));
          glow(pt(r + 0.05, 0.2), 0.3, 0.5);
          lamp(pt(r + 0.6, 0.3), 0.8, 2.5);
          if (room > 0.8) uplight(l.s, pt(r - 0.75, 0.45), pt(r - 2.5, 2.2), 9, 6);
        }
      }
    }
    // Spill from the grove's own lamps.
    if (field && fbox) for (let s = 520; s < 820; s += 4) for (const side of [1, -1]) for (const o of [1, 5]) {
      const p = at(s, side, o, 2.5), q = texel(field, p[0], p[2]), e: V = [half(q.d[q.k * 4]), half(q.d[q.k * 4 + 1]), half(q.d[q.k * 4 + 2])];
      const m = Math.max(e[0], e[1], e[2]); if (m < 0.15) continue;
      lamps.push({ p, c: mul(e, 1 / m), I: Math.min(m, 4) * 2.2, r: 6, soft: 6, leaf: 0.7 });
    }
  }

  // The short approach before the grove.
  if (pace.due()) await pace.rest();
  if (on('grove')) {
    place = 'grove'; gain = 1;
    const D = clamp(front(500, 520, 1) - 1.2, 1.2, 2.4);
    plantBed(502, 1, makeBed(502, 520, 1, 0.5, D, { level: 0.1, wave: 0.3 }), { wall: { ...(court ? seatWood : kerbLow), H: court ? 0.45 : 0.25, foot: -2 }, dome: 0.2, low: ['fern', 'cover', 'strap'], mid: ['philo', 'fern', 'gold'], tall: ['cycad'], every: 8, max: 1.2 });
    wash(502, 520, 1, 1.6); take(501, 521, 1, D + 1.2);
  }

  // ================================================================ malay
  /** Banner panels of the pens in this stretch that give way to planted rails. */
  const swapped: V[] = [];
  if (on('malay')) {
    place = 'malay'; gain = 1.1;
    const lvl = (s: number, side: number) => clamp((gnd(s - 3, side, 1.2) + gnd(s, side, 1.2) + gnd(s + 3, side, 1.2)) / 3, -0.1, 0.3);
    const open = (p: V, r = 1) => !nearTrunk(p, r) && !onBranch(p, 1.5) && paved(p[0], p[2]) > 0.5 && !ts.site?.inBuilding?.(p[0], p[2], 0.5);
    /** Raised planter along the route with massed planting and dark bollards. */
    const wallRun = async (s0: number, s1: number, side: number, D: number, H: number, wood: boolean, low: string[], mid: string[], max: number, signs: number[] = []) => {
      const o = 0.12, n = Math.max(1, Math.round((s1 - s0) / 20)), L = (s1 - s0) / n;
      for (let i = 0; i < n; i++) {
        if (pace.due()) await pace.rest();
        const a = s0 + i * L, b = a + L, st = run(a, b, side, 1.6, (q) => lvl(q.s, side));
        both((a + b) / 2, (g, far, r) => {
          terrace(g, r, st, o, D, H, far, wood, [0.22, 0.19, 0.16], true);
          flora.massRun(g, r, st, o + 0.4 + (D - 0.4) / 2, H - 0.1, Math.max(0.3, D - 0.5), Math.min(0.5, max * 0.75), far, 'malay', (s) => (signs.some((q) => s > q - 6 && s < q + 3) ? 0.4 : 1));
        });
      }
      const clear = [...signs];
      if (D > 1) for (let s = s0 + 3; s < s1 - 1; s += 11) {
        if (signs.some((q) => s > q - 10 && s < q + 3)) continue;
        clear.push(s - 1); boll(s, at(s, side, o + 0.55, lvl(s, side) + H - 0.15), facing(station(s, side), 0.8), [0.07, 0.07, 0.075]);
      }
      const drift = Math.floor(R.r(0, 10)), pick = (l: string[], s: number) => (R.next() < 0.75 ? l[(drift + Math.floor(s / 5)) % l.length] : R.pick(l));
      for (let s = s0 + 0.5; s < s1 - 0.4; s += 0.6) {
        if (pace.due()) await pace.rest();
        const y = lvl(s, side), cap = signs.some((q) => s > q - 6 && s < q + 2) ? 0.25 : clear.some((q) => s > q && s < q + 1.8) ? 0.35 : boardNear(s, side, 8, 4) ? Math.min(0.6, max) : max;
        plant(s, pick(low, s), at(s, side, o + 0.5, y + H - 0.08), R.r(1.0, 1.3), Math.min(0.6, cap), 1);
        for (let d = 0.9; d < D; d += 0.7) plant(s, pick(mid, s + d * 4), at(s + R.r(-0.2, 0.2), side, o + d, y + H + 0.05), R.r(1.0, 1.3), cap, 1);
      }
      for (let s = s0 + 2; s < s1; s += 4) {
        const y = lvl(s, side);
        uplight(s, at(s, side, o + 0.45, y + H), at(s + 0.8, side, o + D + 0.4, y + H + 1.2), 7, 5.5);
        lamp(at(s, side, o - 0.8, y + 0.3), 0.8, 3, { leaf: 0.3, soft: 1.5 });
      }
      wash(s0, s1, side, 2.0, -1.2, 2.0, 5);
      take(s0, s1, side, o + D + 0.3);
    };
    const low = ['coverg', 'goldgrass', 'fern', 'coverg', 'strap', 'coverr'], mid = ['fern', 'gold', 'fern', 'philo', 'gold', 'purple'];
    const H = court ? 0.5 : 0.25;

    // Before the stand on the left, where the Malay Garden lies.
    await wallRun(1084, 1128, 1, 3.0, H, false, low, mid, 0.85, [1105, 1119]);
    named(1105, at(1105, 1, 1.5, lvl(1105, 1)), facing(station(1105, 1), 0.5), 2.6, H + 0.5);
    way(1119, at(1119, 1, 0.9, lvl(1119, 1) + H - 0.1), facing(station(1119, 1), 0.5), true, 2.9);
    for (const s of [1090, 1124]) { const p = at(s, 1, 2.6, lvl(s, 1) + H); plant(s, s % 4 ? 'ginger' : 'lady', p, 1.0, 1.5, 0.8); uplight(s, at(s - 1, 1, 1.4, lvl(s, 1) + H), lift(p, 1.6), 8, 5.5); }
    for (let s = 1085; s < 1128; s += 1.2) { const p = onG(s, 1, 3.5 + R.r(0, 0.5)); if (open(p) && !crowded(p, 1, s, 1)) plant(s, R.pick(['shrub', 'ginger', 'fern', 'gold', 'lady']), p, R.r(1.0, 1.3), s > 1096 && s < 1121 ? 1.0 : 1.4, 0.8); }
    for (let s = 1087; s < 1128; s += 6) uplight(s, onG(s, 1, 3.2, 0.2), onG(s + 1, 1, 4.2, 1.6), 9, 6);
    take(1084, 1128, 1, 4.2);

    // A deep bed on the right, then a narrower one before the onlookers.
    await wallRun(1082, 1095, -1, 2.8, H, false, low, mid, 0.95, court ? [1091] : []);
    if (court) {
      way(1091, at(1091, -1, 1.5, lvl(1091, -1) + H - 0.1), facing(station(1091, -1), 0.55), false, 2.8);
      // Plum arches of the Malay Garden behind the onlookers, with climbers over their crowns.
      for (let i = 0; i < 7; i++) {
        if (pace.due()) await pace.rest();
        const s = 1098 + i * 5.2, q = station(s, -1), o = 4.6 + (i % 2) * 0.5, p = at(s, -1, o, clamp(gnd(s, -1, o), -0.3, 0.3));
        const ax = norm(add(q.f, q.out, i % 2 ? 0.55 : 0.25)), n: V = [-ax[2], 0, ax[0]], inward = n[0] * q.out[0] + n[2] * q.out[2] > 0 ? mul(n, -1) : n;
        both(s, (g, far, r) => {
          const c = arch(g, p, ax, 4.2, 3.9, far), k = c.length - 1, part = (a: number, b: number) => c.slice(Math.round(k * a), Math.round(k * b) + 1);
          flora.climber(g, r, i % 2 ? part(0.45, 1) : part(0, 0.6), inward, far, 1.2);
          flora.climber(g, r, part(0.25, 0.8), inward, far, 0.5);
          flora.curtain(g, r, c[Math.round(k * 0.35)], c[Math.round(k * 0.65)], inward, 0.8, far, i);
        });
        for (const d of [-2.1, 2.1]) { const b = add(p, ax, d); plant(s, 'fern', b, 1.3, 0.9); plant(s, d < 0 ? 'boug' : 'gold', add(b, inward, 0.4), 1.2, 1.0); }
        uplight(s, add(add(p, ax, -2.1), inward, 0.7), lift(add(p, ax, -1.2), 3.6), 11, 7);
        uplight(s, add(add(p, ax, 2.1), inward, 0.7), lift(add(p, ax, 1.2), 3.6), 9, 7);
      }
    }
    await wallRun(1095, 1137, -1, 1.5, H, false, low, mid, court ? 0.6 : 0.7, [1101, 1122]);
    {
      const st = run(1096, 1136, -1, 2.4, (q) => lvl(q.s, -1));
      both(1116, (g, far) => slimRail(g, st, 1.85, 0, far, court ? 1.25 : 1.05, [0.08, 0.08, 0.085], TEAK));
      for (const [s, k] of [[1101, 0], [1122, 1]]) { const q = station(s, -1); both(s, (g) => raceBoard(g, P(q, 1.78, lvl(s, -1)), mul(q.out, -1), k, court ? 0.72 : 0.6, 1.9)); }
      for (let s = 1083; s < 1136; s += 1.4) {
        const o = s < 1095 ? 3.6 : 3.8, p = onG(s, -1, o + R.r(0, 0.8));
        if (!open(p) || crowded(p, 1.1, s, -1) || boardNear(s, -1, 4, 4)) continue;
        plant(s, R.pick(['shrub', 'ginger', 'ginger2', 'lady', 'cordyline', 'boug']), p, R.r(1.0, 1.3), court && s > 1095 ? 1.5 : 2.0, 0.8);
      }
      for (let s = 1085; s < 1136; s += 6) uplight(s, onG(s, -1, 3.1, 0.1), onG(s + 1, -1, 4.4, 1.8), 10, 6);
      take(1082, 1137, -1, 2.2);
    }

    if (pace.due()) await pace.rest();
    // An open bed after the last pen.
    {
      const a = 1154, b = 1163, bd = makeBed(a, b, -1, 0.4, clamp(front(a, b, -1) - 1.6, 1.2, 2.6), { wave: 0.4 });
      plantBed(a, -1, bd, { wall: court ? { ...seatWood, H: 0.45, w: 0.4 } : kerbLow, mass: 'malay', dome: 0.3, low, mid: ['fern', 'gold', 'philo'], tall: ['lady', 'ginger'], every: 5, max: 1.3, dens: 1.4, k: 1.25 });
      wash(a, b, -1, 2.0); take(a - 1, b + 1, -1, 3.8);
      boll(1153, onG(1153, -1, 0.6), facing(station(1153, -1), 0.8), [0.07, 0.07, 0.075]);
    }

    // Spectator pens of the Heritage Gardens: planted rails in place of the banner cloth.
    const ns = (nature?.getObjectByName('nature-signs') as THREE.Mesh | undefined)?.geometry;
    if (ns) {
      const A = ns.attributes.position, U = ns.attributes.uv, panels: { s: number; side: number; p: V }[] = [];
      hint = 1140;
      for (let v = 0; v + 3 < A.count; v += 4) {
        if (U.getX(v) < 0.5 || 1 - (U.getY(v) + U.getY(v + 2)) / 2 < 0.773) continue;
        const p: V = [(A.getX(v) + A.getX(v + 2)) / 2, (A.getY(v) + A.getY(v + 2)) / 2, (A.getZ(v) + A.getZ(v + 2)) / 2];
        v += 4; // the back face
        const l = loc(p[0], p[1], p[2]);
        if (l.s > 1100 && l.s < 1165 && l.outside < 2) panels.push({ s: l.s, side: l.offset > 0 ? 1 : -1, p });
      }
      for (const side of [1, -1]) {
        const list = panels.filter((q) => q.side === side).sort((a, b) => a.s - b.s);
        const runs: (typeof list)[] = [];
        for (const q of list) { const r = runs[runs.length - 1]; if (r && q.s - r[r.length - 1].s < 3.5) r.push(q); else runs.push([q]); }
        for (const r of runs) {
          const a = r[0].s - 1, b = r[r.length - 1].s + 1;
          for (const q of r) swapped.push(q.p);
          const m = r[Math.floor(r.length / 2)], q = station(m.s, side);
          await wallRun(a, b, side, 0.85, court ? 0.42 : 0.28, true, low, mid, 0.45, [m.s]);
          const st = run(a, b, side, 2, (q) => lvl(q.s, side));
          both((a + b) / 2, (g, far) => slimRail(g, st, 1.05, 0, far, 1.12, [0.08, 0.08, 0.085], TEAK));
          both(m.s, (g) => raceBoard(g, P(q, 1.0, lvl(m.s, side)), mul(q.out, -1), side > 0 ? 0 : 1, 0.62, 1.8));
          const back = Math.max(2.5, ...fansNear(a, b, side).filter((f) => f.o < 5).map((f) => f.o)) + 1.2;
          for (let s = a; s < b; s += 1.5) { const p = onG(s, side, back + R.r(0, 0.8)); if (open(p) && !crowded(p, 1.1, s, side)) plant(s, R.pick(['shrub', 'ginger', 'fern', 'cordyline']), p, R.r(1.0, 1.3), 1.6, 0.8); }
          for (let s = a + 2; s < b; s += 6) uplight(s, onG(s, side, back - 0.6, 0.1), onG(s + 1, side, back + 0.6, 1.6), 8, 6);
        }
      }
    }
  }

  // ================================================================ lake
  if (on('lake')) {
    place = 'lake'; gain = 1.0;
    const spans: [number, number, number][] = [[1349, 1445, 1], [1343, 1416, -1]];
    for (const [a, b, side] of spans) {
      for (let s0 = a; s0 < b - 0.5; s0 += 24) {
        if (pace.due()) await pace.rest();
        const s1 = Math.min(b, s0 + 24), st = run(s0, s1, side, 2), m = (s0 + s1) / 2;
        both(m, (g, far, r) => {
          // Timber margin and fascia outside the deck.
          const W = court ? 0.9 : 1.1;
          g.use(M.boards, WEATHERED, 0.1); sweep(g, st, [[-0.05, 0.0, 0.9], [W, 0.0, 0.85], [W, -0.45, 0.5]], 1);
          g.use(M.timber, mul(WEATHERED, 0.7), 0.1); sweep(g, st, [[W + 0.02, 0.02, 0.8], [W + 0.02, -0.6, 0.4]]);
          // Wheel stop in separate lengths.
          for (let i = 0; i < st.length - 1; i++) {
            const A = st[i], B = st[i + 1];
            g.use(M.timber, mul(WEATHERED, r.r(0.85, 1.15)), 0.15).beam(add(P(A, 0.2, 0.13), A.f, 0.03), add(P(B, 0.2, 0.13), B.f, -0.03), 0.3, 0.24, { ch: far ? 0 : 0.03, u0: r.r(0, 9), seg: 2 });
            if (i % 2 === 0) g.use(GLOW, mul(WARM, 2.2)).beam(mix(P(A, 0.045, 0.13), P(B, 0.045, 0.13), 0.3), mix(P(A, 0.045, 0.13), P(B, 0.045, 0.13), 0.6), 0.03, 0.06, { ch: 0, skip: 0 });
            if (!far && i % 3 === 0) g.use(M.timber, mul(WEATHERED, 0.6)).beam(P(A, W - 0.15, -6), P(A, W - 0.15, -0.1), 0.25, 0.25, { ref: A.f, ch: 0.02, seg: 3 });
          }
          if (court) bridgeRail(g, st, 0.6, 0, far, [0.34, 0.34, 0.36]);
          else {
            // Low timber posts with a lit cap every few metres.
            for (let i = 1; i < st.length; i += 3) {
              const q = st[i];
              g.use(M.timber, mul(WEATHERED, 0.9), 0.15).beam(P(q, 0.75, -0.5), P(q, 0.75, 0.7), 0.22, 0.22, { ref: q.f, ch: 0.02 });
              g.use(GLOW, mul(WARM, 2.2)).box(P(q, 0.75, 0.7), q.f, 0.16, 0.1, 0.16, { ch: 0 });
              g.use(M.steel, IRON, 0.5).box(P(q, 0.75, 0.8), q.f, 0.26, 0.06, 0.26, { ch: 0.01, skip: 0 });
            }
          }
        });
        for (let i = 0; i < st.length - 1; i += 2) { glow(mix(P(st[i], 0, 0.15), P(st[i + 1], 0, 0.15), 0.45), 0.25, 0.35); lamp(P(st[i], -0.4, 0.5), 1.2, 3.2, { soft: 1 }); }
        if (!court) for (let i = 1; i < st.length; i += 3) { glow(P(st[i], 0.75, 0.75), 0.35, 0.5); lamp(P(st[i], 0.5, 0.9), 2.2, 4.5, { soft: 1 }); }
        wash(s0, s1, side, court ? 2.0 : 1.5, -1.5, 2.5, 6);
      }
      take(a, b, side, 1.2);
    }
    // Reed beds in timber troughs hung off the deck edge.
    const reeds = (a: number, b: number, side: number, D: number, drop: number, max: number) => {
      const o0 = 1.2;
      const bd = makeBed(a, b, side, o0, D, { level: -drop, wave: 0.5, round: 0.8 });
      plantBed(a, side, bd, { wall: { code: M.boards, tone: mul(WEATHERED, 0.8), cap: M.timber, capTone: WEATHERED, H: 0.3, w: 0.2, foot: -6, wood: true }, dome: 0.1, low: ['sedge', 'reed'], mid: ['reed', 'papyrus', 'reed', 'sedge'], max, dens: 1.0, lit: 7, k: 1.2 });
    };
    const clearRuns = (a: number, b: number, side: number, L: number, gap: number, f: (s0: number, s1: number) => void) => {
      for (let s = a; s + 5 < b;) {
        let e = s; while (e < Math.min(b, s + L) && !boardNear(e, side, 5, 3.5) && !onBranch(at(e, side, 3), 2) && front(e - 2, e + 2, side) > 6) e++;
        if (e - s >= 5) { f(s, e); s = e + gap; } else s = e + 2;
      }
    };
    if (court) {
      // Reed beds in clumps along the crossing, kept low under the corner boards.
      const shore = async (a: number, b: number, side: number, D: number, drop: number, max: number, len: number) => {
        for (let s = a, n = 0; s + 5 < b; n++) {
          if (pace.due()) await pace.rest();
          let e = s; while (e < Math.min(b, s + len) && !onBranch(at(e, side, 3), 2) && front(e - 2, e + 2, side) > 4.5) e++;
          if (e - s < 5) { s = e + 2; continue; }
          const s0 = s, L = e - s, top = n % 2 ? max * 0.65 : max, bd = makeBed(s0, e, side, 1.25, D, { level: -drop, wave: 0.5, round: 0.8 });
          plantBed(s0, side, bd, { wall: { code: M.boards, tone: mul(WEATHERED, 0.8), cap: M.timber, capTone: WEATHERED, H: 0.3, w: 0.2, foot: -6, wood: true }, dome: 0.1, low: ['sedge', 'reed'], mid: ['reed', 'papyrus', 'reed', 'sedge'], max, cap: (u) => (boardNear(s0 + u * L, side, 8, 4) ? 0.95 : top * (0.7 + 0.3 * Math.sin(u * Math.PI))), dens: 1.1, lit: 6, k: 1.25, keep: 0.8 });
          s = e + 5;
        }
      };
      await shore(1350, 1444, 1, 2.6, 0.5, 1.8, 14);
      await shore(1344, 1412, -1, 2.2, 0.6, 1.5, 12);
    } else {
      clearRuns(1352, 1444, 1, 16, 7, (a, b) => reeds(a, b, 1, 3.0, 0.5, 1.6));
      clearRuns(1345, 1414, -1, 12, 7, (a, b) => reeds(a, b, -1, 2.4, 0.55, 1.4));
    }
    if (pace.due()) await pace.rest();
    // Landings at either end.
    if (court) {
      // A level planter holds the edge where the shore falls away.
      const a = 1416, b = 1445, H = 0.45, D = 2.4;
      for (const [s0, s1] of [[a, 1430.5], [1430.5, b]]) {
        const st = run(s0, s1, -1, 1.5);
        both((s0 + s1) / 2, (g, far, r) => {
          terrace(g, r, st, 0.1, D, H, far, false, [0.27, 0.25, 0.22], false, -4);
          flora.massRun(g, r, st, 0.5 + (D - 0.4) / 2, H - 0.1, D - 0.5, 0.35, far, 'forest');
        });
      }
      for (let s = a + 0.5; s < b - 0.4; s += 0.55) {
        if (pace.due()) await pace.rest();
        const cap = boardNear(s, -1, 10, 4) ? 0.6 : 1.0, i = Math.floor(s / 4);
        plant(s, ['sedge', 'silvergrass', 'strap', 'goldgrass'][i % 4], at(s, -1, 0.75, H - 0.05), R.r(1.1, 1.4), Math.min(cap, 0.7), 0.9);
        plant(s, ['fern', 'reed', 'white', 'fern', 'gold'][(i + 1) % 5], at(s + 0.2, -1, 1.5 + R.r(-0.2, 0.5), H), R.r(1.1, 1.4), cap, 0.9);
      }
      for (const s of [1435, 1441]) { const p = at(s, -1, 2.0, H); plant(s, 'lowfan', p, 0.9, 2.0, 0.8); uplight(s, at(s - 1, -1, 1.0, H), lift(p, 1.6), 8, 5.5); }
      for (let s = a + 2; s < b; s += 4.5) uplight(s, at(s, -1, 0.6, H), at(s + 0.8, -1, 2.6, H + 1), 6, 5);
      // The bridge rail runs on along the landing.
      both(1421, (g, far) => bridgeRail(g, run(a, 1425, -1, 2), 0.6, H - 0.25, far, [0.34, 0.34, 0.36]));
      take(a, b, -1, 3); wash(a, b, -1, 2.6);
    } else {
      const a = 1418, b = 1444, fr = front(a, b, -1);
      const bd = makeBed(a, 1424, -1, 0.6, 2.4, { wave: 0.3 });
      plantBed(a, -1, bd, { wall: kerbLow, dome: 0.2, low: ['sedge', 'strap'], mid: ['reed', 'fern'], max: 1.0 });
      const bd2 = makeBed(1431, b, -1, 0.6, clamp(fr - 1.5, 1.5, 3), { wave: 0.4 });
      plantBed(1431, -1, bd2, { wall: kerbLow, dome: 0.25, low: ['silvergrass', 'sedge', 'strap'], mid: ['fern', 'white'], tall: ['lowfan'], every: 9, max: 1.4 });
      take(a, b, -1, 4); wash(a, b, -1, 1.5);
      const q = station(1432, -1); both(1432, (g) => lectern(g, onG(1432, -1, 1.3, 0.3), facing(q, 0.6)));
    }
    if (pace.due()) await pace.rest();
    if (walled(1330, -1)) {
      const bd = makeBed(1328, 1342, -1, 0.5, 2.2, { level: 0, wave: 0.3 });
      plantBed(1328, -1, bd, { wall: court ? { ...seatWood, H: 0.4, foot: -5 } : { ...kerbLow, H: 0.25, foot: -5 }, dome: 0.2, low: ['sedge', 'grass'], mid: ['reed', 'papyrus'], max: 1.3 });
      take(1327, 1343, -1, 3.5); wash(1328, 1342, -1, 1.5);
    }
  }

  // ================================================================ clear what stood here
  const cover = new Map<number, number>();
  for (const [a, b, side, d] of taken) for (let s = Math.floor(a); s < b; s++) cover.set(key(s, side), Math.max(d, cover.get(key(s, side)) ?? 0));
  const box = new THREE.Box3();
  for (const c of chunks.values()) box.expandByPoint(new THREE.Vector3(...c.c));
  box.expandByScalar(60);
  const cutMesh = async (m: THREE.Object3D | undefined, hit: (x: number, y: number, z: number, v: number, g: THREE.BufferGeometry) => boolean) => {
    const g = (m as THREE.Mesh | undefined)?.geometry; if (!g) return;
    const r = await pace.cut(g, { layers: [], box, hit }); if (r) undo.push(r.undo);
  };
  const under = (x: number, y: number, z: number, pad = 0) => {
    const l = loc(x, y, z); if (l.outside > 10 || l.outside <= 0.001) return null;
    const d = cover.get(key(l.s, l.offset));
    return d !== undefined && l.outside < d + pad ? { s: l.s, o: l.outside, h: y - l.y, side: l.offset > 0 ? 1 : -1 } : null;
  };
  const outOf = (l: { s: number; offset: number }) => { const f = t.frameAt(0, l.s); return Math.abs(l.offset) - (l.offset > 0 ? f.L : f.R); };

  if (grove && pens.length) {
    const inPen = (s: number, side: number, pad: number) => pens.some(([a, b, k]) => k === side && s > a - pad && s < b + pad);
    hint = 600;
    await cutMesh(grove.getObjectByName('grove-solid'), (x, y, z, v, g) => {
      const m = Math.round(g.attributes.aInfo.getX(v)), C = g.attributes.aTint, r = C.getX(v), b = C.getZ(v);
      const steel = m === -23 && Math.abs(r - 0.42) < 0.01 && Math.abs(b - 0.45) < 0.01, cloth = m === -26 && Math.abs(r - 0.16) < 0.01 && Math.abs(b - 0.17) < 0.01;
      if (!steel && !cloth) return false;
      const l = loc(x, y, z);
      return l.outside < 6 && Math.abs(l.s - ARCH) > 2.5 && y - l.y < 2.5 && inPen(l.s, l.offset > 0 ? 1 : -1, 2.5);
    });
    await cutMesh(grove.getObjectByName('grove-prints'), (_x, _y, _z, v, g) => { const w = 1 - g.attributes.uv.getY(v); return w > 0.3 && w < 0.7; });
  }
  if (swapped.length) {
    const near = (x: number, y: number, z: number) => swapped.some((p) => Math.abs(p[0] - x) < 1.4 && Math.abs(p[2] - z) < 1.4 && Math.abs(p[1] - y) < 1.2 && Math.hypot(p[0] - x, p[2] - z) < 1.4);
    await cutMesh(nature?.getObjectByName('nature-signs'), (x, y, z, v, g) => g.attributes.uv.getX(v) >= 0.5 && 1 - g.attributes.uv.getY(v) > 0.77 && near(x, y, z) && y - loc(x, y, z).y < 1.6);
    hint = 1140;
    await cutMesh(nature?.getObjectByName('nature-solid'), (x, y, z, v, g) => {
      const C = g.attributes.aTint; if (Math.abs(C.getX(v) - 0.42) > 0.01 || Math.abs(C.getZ(v) - 0.44) > 0.01 || !near(x, y, z)) return false;
      const l = loc(x, y, z); return l.outside < 0.85 && y - l.y < 1.4;
    });
  }
  hint = 600;
  for (const m of pieces?.children ?? []) {
    if (m.name === 'supertree-solid') await cutMesh(m, (x, y, z, v, g) => {
      const k = g.attributes.aFit?.getX(v); if (k === 12) return false;
      const l = loc(x, y, z); if (l.outside > 10 || !inSpan(l.s)) return false;
      const side = l.offset > 0 ? 1 : -1, h = y - l.y, o = outOf(l);
      if (o < -0.3) return false;
      // The old deck edge.
      if (on('lake') && l.s > 1340 && l.s < 1447 && o < 0.7 && h > -1.2 && h < 1.3 && cover.has(key(l.s, side))) return true;
      const d = cover.get(key(l.s, side));
      // The small sign that stood in the first bed.
      if (court && on('malay') && side < 0 && l.s > 1082 && l.s < 1088 && o < 2.6 && h < 2.6 && h > -1.5) return true;
      return d !== undefined && o < Math.min(d, 1.2) && h < 1.3 && h > -1.5;
    });
    else if (m.name === 'supertree-cards') await cutMesh(m, (x, y, z, v, g) => { if (g.attributes.aFit?.getX(v) !== 4) return false; const u = under(x, y, z); return !!u && u.h < 1.5; });
  }
  const fit = host.root.getObjectByName('garden-a-fittings');
  if (fit) await cutMesh(fit, (x, y, z) => { const u = under(x, y, z); return !!u && u.o < 1.4 && u.h < 1.3 && host.fixes.some((f) => f.kind === 1 && Math.hypot(f.p[0] - x, f.p[2] - z) < 0.5); });

  // Low planting that stood where beds now lie.
  let hidden: VegField | null = null;
  const bounds = [box.min.x, box.min.z, box.max.x, box.max.z] as const;
  const lowIn = (vf: VegField) => keptMask(vf, (i) => {
    const d = vf.d, k = INFO[d.sp[i]]?.kind;
    if (k !== 'shrub' && k !== 'segment' && k !== 'groundcover') return false;
    const u = under(d.x[i], d.y[i], d.z[i], 0.5); return !!u && Math.abs(u.h) < 4;
  });
  const hideLow = (ready?: (i: number) => boolean) => {
    const vf = query.current as VegField | null;
    if (!vf?.hide || vf === hidden) return;
    hidden = vf;
    undo.push(vf.hide({ bounds, plant: ready ?? lowIn(vf) }));
  };
  if (pace.due()) await pace.rest();
  const first = query.current as VegField | null;
  if (pace.on && first?.hide) { const ready = lowIn(first); await pace.run(fillMask(first, bounds, ready)); hideLow(query.current === first ? ready : undefined); }
  else hideLow();
  const scatter = (nature?.getObjectByName('nature-plants') as (THREE.Object3D & { scatter?: { groups: { model: { tall: boolean }; items: { x: number; y: number; z: number }[]; mats: Float32Array }[]; last: THREE.Vector3 } }) | undefined)?.scatter;
  if (scatter) {
    const hid: [Float32Array, number, number][] = [];
    pace.own([() => { for (const [m, i, y] of hid) m[i * 16 + 13] = y; }]);
    for (const g of scatter.groups) if (!g.model.tall) {
      if (pace.due()) await pace.rest();
      g.items.forEach((it, i) => { if (g.mats[i * 16 + 15] === 0) return; if (under(it.x, it.y, it.z)) { hid.push([g.mats, i, g.mats[i * 16 + 13]]); g.mats[i * 16 + 13] = -500; } });
    }
    scatter.last.set(1e9, 0, 0);
    undo.push(() => { for (const [m, i, y] of hid) m[i * 16 + 13] = y; scatter.last.set(1e9, 0, 0); });
  }

  // ---- meshes
  if (pace.due()) await pace.rest();
  const sign = placeSigns(), { m, u } = edgeMaterial(assets, shared, sign);
  const drop: (() => void)[] = [() => { m.dispose(); sign.dispose(); }]; pace.own(drop);
  const root = new THREE.Group(); root.name = 'it-garden-places'; root.userData.perfLayer = 'tracks';
  const parts: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Vector3 }[] = [];
  let tris = 0;
  for (const c of chunks.values()) {
    if (!c.near.tris) continue;
    const mk = async (g: Geo) => { const me = new THREE.Mesh(await pace.run(bakeSteps(g, lamps, () => c.floor)), m); drop.push(() => me.geometry.dispose()); me.matrixAutoUpdate = false; me.userData.noReflection = true; me.name = 'it-garden-edge'; root.add(me); return me; };
    tris += c.near.tris;
    parts.push({ near: await mk(c.near), far: await mk(c.far), c: new THREE.Vector3(...c.c) });
  }
  const gEnv = { value: new THREE.Vector4(1, 0.5, 1, 1) }, glowM = glowMesh(glows, gEnv); glowM.name = 'it-garden-glow'; glowM.userData.noReflection = true; root.add(glowM);
  drop.push(() => { glowM.geometry.dispose(); (glowM.material as THREE.Material).dispose(); });
  if (pace.on) await warmUp(ctx, root, pace, (o) => (o.geometry.boundingSphere?.center.distanceTo(ctx.camera.position) ?? 1e9) < 320);
  race.root.add(root);
  const nearR = tier.lite ? 48 : 80, stats: Record<string, unknown> = { variant, tris, plants: nPlants, lamps: lamps.length, pens: pens.length, panels: swapped.length, boards: boards.length, chunks: parts.length, buildMs: Math.round(performance.now() - t0), ...(pace.on ? pace.spent() : {}) };
  const rs: RenderSystem = {
    name: 'it-garden-places', init() {}, update() {},
    preRender(rc) {
      hideLow();
      const cam = rc.camera.position; gEnv.value.y = 0.5 * shared.gaT.value.x;
      let vis = 0;
      for (const p of parts) { const d = p.c.distanceTo(cam); p.near.visible = d < nearR; p.far.visible = !p.near.visible && d < 280; const s = p.near.visible ? p.near : p.far.visible ? p.far : null; if (s) vis += s.geometry.index!.count / 3; }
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
      glowM.geometry.dispose(); (glowM.material as THREE.Material).dispose(); m.dispose(); sign.dispose();
      undo.reverse().forEach((f) => f());
    },
  };
}
