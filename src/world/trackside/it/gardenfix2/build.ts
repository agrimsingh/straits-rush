// Low garden edges in place of the banner barriers around the spectator pens of the Heritage Gardens.
// The pens keep their spectators, work lights and corner boards.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import type { RenderSystem } from '../../../../render/lighting/shared';
import { loadPbr } from '../../../../render/materials/pbr/store';
import type { Track } from '../../../../sim/track';
import type { CrowdGroup, CrowdSpot, CrowdsService } from '../../../crowds/api';
import { shareAssets } from '../../../lookdev/stretch/nature/assets';
import { locator } from '../itperf/locate';
import { inTurn, type Pace } from '../itperf/pace';
import { warmUp } from '../itperf/warm';
import type { Hardware } from '../../../lookdev/stretch/nature/event';
import { tierFor } from '../../../lookdev/stretch/nature/garden';
import { paved, zoneAt } from '../../../lookdev/stretch/nature/plan';
import { edgeOf } from '../../../lookdev/stretch/nature/site';
import { SYSTEM as STRETCH } from '../../../lookdev/stretch/plan';
import type { Glow } from '../../../lookdev/trials/garden-a/span';
import { glowMesh } from '../../../lookdev/stretches/causeway/fx';
import type { Trackside } from '../../types';
import type { Built, Host } from '../garden/build';
import { makeFlora as makeHedges } from '../garden/forms';
import { add, bakeSteps, clamp, dot, Geo, lift, mix, mul, norm, Rng, SCAN, STRIDE, sub, type Lamp, type V } from '../garden/geo';
import { frame, LEAFY, M, P, spike, sweep, WARM, type St } from '../garden/kit';
import { makePlants } from '../garden/plants';
import { edgeMaterial } from '../garden/shade';
import { CHARCOAL, kerb, makeFlora, pathBollard } from '../gardenfix/forms';
import { sightlines } from '../gardenfix/sight';
import { SYSTEM, type Look } from './flag';
import { gardenRail, HONED, lowRail, nameStone, planter, plaque, plaqueTexture, TEAK, wallLight, wayPost, type WallLook } from './pieces';

export const TUNE = { wash: 4.5, up: 9, back: 3.0, rear: 11, step: 0.8 };

interface Chunk { near: Geo; far: Geo; c: V; floor: number }
interface FanSet { n: number; x: Float32Array; y: Float32Array; z: Float32Array }
interface Fans { defs(): Iterable<CrowdGroup>; sets: Map<string, FanSet> }
interface Fan { s: number; o: number; p: V }
interface Scatter { groups: { model: { tall: boolean; name: string }; items: { x: number; y: number; z: number; s: number }[]; mats: Float32Array }[]; last: THREE.Vector3 }

/** Ground the moon gates of `it-trellis` keep for themselves: [from, to, side]. */
const GATES: [number, number, number][] = [[1211, 1245, 1], [1266, 1292, 1]];
/** Wayfinding posts and name stones in gaps between pens: [s, side, name]. */
const POSTS: [number, number, string?][] = [[1250.5, 1, 'chinese'], [1294.5, 1]];

/** Collapse the triangles whose first vertex lies in one of the ranges. */
function hideRanges(g: THREE.BufferGeometry | undefined, ranges: [number, number][]) {
  const I = g?.index; if (!I || !ranges.length) return () => {};
  const A = I.array as Uint16Array | Uint32Array, mask = new Uint8Array(g!.attributes.position.count), gone: number[] = [];
  for (const [a, b] of ranges) mask.fill(1, a, b);
  for (let i = 0; i < A.length; i += 3) if (mask[A[i]] && A[i] !== A[i + 1]) { gone.push(i, A[i + 1], A[i + 2]); A[i + 1] = A[i + 2] = A[i]; }
  I.needsUpdate = true;
  return () => { for (let k = 0; k < gone.length; k += 3) { A[gone[k] + 1] = gone[k + 1]; A[gone[k] + 2] = gone[k + 2]; } I.needsUpdate = true; };
}

export function buildPenEdges(ctx: WorldContext, race: RaceSession, t: Track, host: Host, edges: Built, look: Look): Promise<Built | null> {
  return inTurn(ctx, race, 2, (pace) => assemble(pace, ctx, race, t, host, edges, look), () => host.root.parent === race.root && edges.root.parent === race.root);
}

async function assemble(pace: Pace, ctx: WorldContext, race: RaceSession, t: Track, host: Host, edges: Built, look: Look): Promise<Built | null> {
  const nature = race.root.getObjectByName('lookdev-stretch:nature');
  const hardware = nature?.userData.hardware as Hardware[] | undefined;
  const shared = ((host.root.getObjectByName('garden-a-ground') as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined)?.uniforms;
  const ts = ctx.services.get<Trackside>('trackside');
  if (!nature || !hardware?.length || !shared?.gaT || !ts) return null;
  const t0 = performance.now(), tier = tierFor(ctx), hedge = look === 'hedge';
  const [assets] = await Promise.all([shareAssets(ctx, tier.leaf, tier.scan), loadPbr(ctx.renderer)]);
  pace.resume();
  const find = locator(t);
  const undo: (() => void)[] = [() => assets.dispose()]; pace.own(undo);
  const flora = makeFlora(assets.cells), hedges = makeHedges(assets.cells);
  const plants = { ...makePlants(assets.cells), ...hedges.plants, ...flora.plants };
  const raw = ctx.params.raw;
  // `it-garden-places` already dresses the pens before s 1165.
  const from = raw.get('it.garden2') === '0' ? 1090 : 1165;
  const gates = raw.get('it.trellis') !== '0' && raw.get('it.trellis') !== 'off' && !ctx.params.without.has('it-trellis');
  const atGate = (s: number, side: number) => gates && GATES.some(([a, b, k]) => k === side && s > a && s < b);
  const pens = hardware.filter((h) => h.kind === 'barrier' && h.s + h.len / 2 > from);
  const markers = hardware.filter((h) => h.kind === 'marker' && h.s > from);

  // ---- ground
  const terr = (nature.getObjectByName('nature-terrain') as THREE.Mesh | undefined)?.geometry.attributes.position;
  const TN = terr ? Math.round(Math.sqrt(terr.count)) : 0, tx0 = terr?.getX(0) ?? 0, tz0 = terr?.getZ(0) ?? 0, tc = terr ? terr.getX(1) - tx0 : 1;
  const groundAt = (x: number, z: number, y: number) => {
    if (terr) {
      const fi = (x - tx0) / tc, fj = (z - tz0) / tc, i = Math.floor(fi), j = Math.floor(fj);
      if (i >= 0 && j >= 0 && i < TN - 1 && j < TN - 1) {
        const a = terr.getY(j * TN + i), b = terr.getY(j * TN + i + 1), c = terr.getY((j + 1) * TN + i), d = terr.getY((j + 1) * TN + i + 1);
        return (a + (b - a) * (fi - i)) * (1 - (fj - j)) + (c + (d - c) * (fi - i)) * (fj - j);
      }
    }
    return y;
  };
  const cache = new Map<number, St>();
  const station = (s: number, side: number): St => {
    s = Math.round(s * 4) / 4;
    const k = s * 8 + (side > 0 ? 1 : 0), hit = cache.get(k); if (hit) return hit;
    const q = t.sampleAt(0, s), e = edgeOf(q, side), f = t.frameAt(0, s), p = t.pointAt(0, s, side * e, 0.03), r = t.pointAt(0, s, side * (e + 1), 0.03);
    const o: V = [p.x, p.y, p.z], out = norm([r.x - p.x, 0, r.z - p.z]), memo = new Map<number, number>();
    const st: St = { s, o, out, f: [f.fx, 0, f.fz], g: (d) => { const m = Math.round(d * 4); let v = memo.get(m); if (v === undefined) { v = groundAt(o[0] + out[0] * d, o[2] + out[2] * d, o[1]) - o[1]; memo.set(m, v); } return v; } };
    cache.set(k, st); return st;
  };
  const at = (s: number, side: number, o: number, h = 0): V => { const a = Math.floor(s * 2) / 2; return mix(P(station(a, side), o, h), P(station(a + 0.5, side), o, h), (s - a) * 2); };
  const gnd = (s: number, side: number, o: number) => station(s, side).g(o);
  const onG = (s: number, side: number, o: number, h = 0) => at(s, side, o, gnd(s, side, o) + h);
  /** Level of the edge, smoothed along the route. */
  const lvl = (s: number, side: number) => clamp((gnd(s - 2, side, 1.2) + gnd(s, side, 1.2) * 2 + gnd(s + 2, side, 1.2)) / 4, -0.15, 0.5);
  const run = (s0: number, s1: number, side: number, step = 1.5): St[] => {
    const n = Math.max(1, Math.round((s1 - s0) / step));
    return Array.from({ length: n + 1 }, (_, i) => { const q = station(s0 + ((s1 - s0) * i) / n, side); return { ...q, o: lift(q.o, lvl(q.s, side)) }; });
  };
  const facing = (q: St, k = 0.6) => norm(add(mul(q.f, -1), q.out, -k));

  // ---- people, boards and trunks
  let hint = 1200;
  const loc = (x: number, y: number, z: number) => { const l = find(0, x, y, z, hint); hint = l.s; return l; };
  const outOf = (l: { s: number; offset: number }) => Math.abs(l.offset) - edgeOf(t.sampleAt(0, l.s), l.offset > 0 ? 1 : -1);
  const key = (s: number, side: number) => Math.floor(s) * 2 + (side > 0 ? 1 : 0);
  const byS = new Map<number, Fan[]>();
  const addFan = (x: number, y: number, z: number) => {
    if (x < 1030 || x > 1310 || z < -100 || z > 180) return;
    const l = loc(x, y, z); if (l.s < 1080 || l.s > 1360 || l.outside > 14) return;
    const k = key(l.s, l.offset), f = { s: l.s, o: outOf(l), p: [x, y, z] as V }, a = byS.get(k);
    if (a) a.push(f); else byS.set(k, [f]);
  };
  const crowd = (window as unknown as { __crowds?: { sim?: { fans?: Fans } } }).__crowds?.sim?.fans;
  const crowds = ctx.services.get<CrowdsService>('crowds');
  const own = crowd?.defs ? [...crowd.defs()].find((d) => d.id === `${STRETCH}:fans`) : undefined;
  const penAt = (s: number, side: number, pad = 0.5) => pens.find((p) => p.side === side && s > p.s - pad && s < p.s + p.len + pad);
  // Spectators step back from the kerb to make room for a planted bed. The same people stay in the same pens.
  const step = crowds && own?.spots?.length ? TUNE.step : 0;
  const stepAt = (p: Hardware) => (atGate(p.s, p.side) ? 0 : step);
  if (step && own) {
    const spots = own.spots!.map((q) => {
      const l = loc(q.pos.x, q.pos.y, q.pos.z), side = l.offset > 0 ? 1 : -1, pen = penAt(l.s, side), k = pen ? stepAt(pen) : 0;
      if (!k) return q;
      const o = outOf(l), d = k * clamp(1 - (o - 1.3) * 0.3, 0.5, 1), st = station(l.s, side), x = q.pos.x + st.out[0] * d, z = q.pos.z + st.out[2] * d;
      return { ...q, pos: { x, y: q.pos.y + groundAt(x, z, q.pos.y) - groundAt(q.pos.x, q.pos.z, q.pos.y), z } };
    });
    const h = crowds!.place({ ...own, spots });
    undo.push(() => { h?.release(); if (nature.parent) crowds!.place(own); });
  }
  if (crowd?.defs) for (const d of crowd.defs()) {
    // The stretch's own spectators hold this ground; derived onlookers give way to them.
    if (d.id.startsWith('crowds:onlookers:')) continue;
    const set = crowd.sets.get(d.id);
    if (d.spots?.length) for (const q of d.spots) addFan(q.pos.x, q.pos.y, q.pos.z);
    if (set && !d.spots?.length) for (let i = 0; i < set.n; i++) addFan(set.x[i], set.y[i], set.z[i]);
  }
  const fansNear = (s0: number, s1: number, side: number) => { const r: Fan[] = []; for (let s = Math.floor(s0); s <= s1; s++) { const l = byS.get(key(s, side)); if (l) r.push(...l); } return r; };
  const crowded = (p: V, r: number, s: number, side: number) => fansNear(s - r - 2, s + r + 2, side).some((f) => Math.hypot(f.p[0] - p[0], f.p[2] - p[2]) < r);

  const signs = (nature.getObjectByName('nature-signs') as THREE.Mesh | undefined)?.geometry, solid = (nature.getObjectByName('nature-solid') as THREE.Mesh | undefined)?.geometry;
  const boards: { s: number; side: number; p: V }[] = [], totems: { s: number; side: number }[] = [];
  if (signs) {
    const A = signs.attributes.position, U = signs.attributes.uv;
    for (let v = 0; v + 3 < A.count; v += 4) {
      if (U.getX(v) >= 0.5 && U.getY(v) < 0.23) continue;
      const p: V = [(A.getX(v) + A.getX(v + 2)) / 2, (A.getY(v) + A.getY(v + 2)) / 2, (A.getZ(v) + A.getZ(v + 2)) / 2], l = loc(...p);
      if (l.outside < 2 && U.getX(v) < 0.01 && U.getY(v + 2) > 0.99) totems.push({ s: l.s, side: l.offset > 0 ? 1 : -1 });
      else if (l.outside < 10) boards.push({ s: l.s, side: l.offset > 0 ? 1 : -1, p });
    }
  }
  const boardNear = (s: number, side: number, before: number, after = 2.5) => boards.some((b) => b.side === side && b.s - s < before && s - b.s < after);
  const scatter = (nature.getObjectByName('nature-plants') as (THREE.Object3D & { scatter?: Scatter }) | undefined)?.scatter;
  const trunks: V[] = host.trees.filter((q) => q.out < 14 && q.s > 1080 && q.s < 1360).map((q) => q.p);
  for (const g of scatter?.groups ?? []) if (g.model.tall || /scholar/.test(g.model.name)) g.items.forEach((it, i) => { if (g.mats[i * 16 + 13] > -400) trunks.push([it.x, it.y, it.z]); });
  const nearTrunk = (p: V, r: number) => trunks.some((q) => Math.abs(q[0] - p[0]) < r && Math.abs(q[2] - p[2]) < r && Math.hypot(q[0] - p[0], q[2] - p[2]) < r);
  const branches = t.data.paths.filter((q) => q.index > 0);
  const open = (p: V) => paved(p[0], p[2]) > 0.6 && ts.site?.waterAt?.(p[0], p[2]) == null && !ts.site?.inBuilding?.(p[0], p[2], 0.8)
    && !branches.some((b) => { const l = find(b.index, p[0], p[1], p[2]); return l.outside < 1.5 && Math.abs(l.y - p[1]) < 6; });
  const sight = sightlines(t);

  // ---- output
  const chunks = new Map<number, Chunk>();
  const chunk = (s: number): Chunk => {
    const k = Math.floor(s / 40); let c = chunks.get(k);
    if (!c) { const p = t.pointAt(0, k * 40 + 20); chunks.set(k, (c = { near: new Geo(), far: new Geo(), c: [p.x, p.y, p.z], floor: p.y })); }
    return c;
  };
  const R = new Rng(hedge ? 811 : 613), lamps: Lamp[] = [], glows: Glow[] = [];
  let nPlants = 0;
  const seed = () => Math.floor(R.next() * 1e6) + 1;
  const both = (s: number, f: (g: Geo, far: boolean, r: Rng) => void) => { const c = chunk(s), k = seed(); f(c.near, false, new Rng(k)); f(c.far, true, new Rng(k)); };
  const plant = (s: number, name: string, p: V, k = 1, max = Infinity, keep = 0.8) => {
    const f = plants[name]; if (!f) return;
    const c = chunk(s), sd = seed(), o = lift(p, -0.04), i0 = c.near.v.n, j0 = c.far.v.n; nPlants++;
    f(c.near, new Rng(sd), o, k, false); f(c.far, new Rng(sd), o, k, true);
    if (max === Infinity) return;
    const A = c.near.v.a; let top = o[1];
    for (let i = i0; i < c.near.v.n; i += STRIDE) if (A[i + 1] > top) top = A[i + 1];
    const lim = max * (0.82 + 0.18 * ((sd % 89) / 89));
    if (top - o[1] <= lim) return;
    const q = Math.max(0.3, lim / (top - o[1]));
    for (const [g, i] of [[c.near, i0], [c.far, j0]] as [Geo, number][]) { const B = g.v.a; for (let j = i; j < g.v.n; j += STRIDE) for (let a = 0; a < 3; a++) B[j + a] = o[a] + (B[j + a] - o[a]) * (a === 1 ? q : Math.max(q, keep)); }
  };
  const lamp = (p: V, I: number, r: number, o: Partial<Lamp> = {}) => lamps.push({ p, c: WARM, I, r, ...o });
  const uplight = (s: number, p: V, to: V, I = TUNE.up, r = 5) => {
    const d = norm(sub(to, p)); spike(chunk(s).near, p, d);
    lamp(add(p, d, 0.2), I, r, { c: LEAFY, dir: d, cone: 0.4, soft: 1.2 });
  };
  const boll = (s: number, p: V, f: V) => {
    both(s, (g, far) => pathBollard(g, p, f, CHARCOAL, far));
    lamp(add(lift(p, 0.72), f, 0.35), 2.0, 4, { soft: 0.9 });
    glows.push({ p: add(lift(p, 0.72), f, 0.12), size: 0.3, k: 0.45, c: WARM });
  };
  for (const f of host.fixes) {
    const k = f.I * f.n;
    if (f.kind === 0) lamps.push({ p: mix(f.p, f.at, 0.35), I: k * 30, r: f.r * 2.2, c: f.c, dir: norm(sub(f.at, f.p)), cone: 0.3, soft: 12, leaf: 0.6 });
    else lamps.push({ p: f.p, I: k * 0.5, r: Math.min(5, f.r), c: f.c });
  }

  const cover = new Map<number, number>();
  const take = (s0: number, s1: number, side: number, d: number) => { for (let s = Math.floor(s0); s < s1; s++) cover.set(key(s, side), d); };

  // ---- pens
  const stone: WallLook = { body: M.stone, tone: [0.3, 0.28, 0.25], cap: M.cast, capTone: [0.44, 0.42, 0.38], wood: false };
  const timber: WallLook = { body: M.timber, tone: [0.25, 0.24, 0.23], cap: M.timber, capTone: mul(TEAK, 1.6), wood: true };
  const pale: WallLook = { body: M.cast, tone: [0.42, 0.41, 0.39], cap: HONED, capTone: [0.17, 0.17, 0.175], wood: false };

  // Pens a few metres apart share one unbroken edge.
  const runs: { s: number; len: number; side: number; pen: number }[] = [];
  for (const p of [...pens].sort((x, y) => x.side - y.side || x.s - y.s)) {
    const last = runs[runs.length - 1];
    if (last && last.side === p.side && p.s - (last.s + last.len) < 4.5 && !atGate(p.s, p.side)) last.len = p.s + p.len - last.s;
    else runs.push({ s: p.s, len: p.len, side: p.side, pen: p.pen });
  }

  for (const pen of runs) {
    if (pace.due()) await pace.rest();
    const { s: a, len: L, side } = pen, b = a + L, m = a + L / 2, mid = at(m, side, 2), zone = zoneAt(mid[0], mid[2]);
    const chinese = zone === 'chinese' || (m > 1245 && m < 1295);
    const people = fansNear(a, b, side).filter((f) => f.o < 5);
    const front = people.length ? Math.min(...people.map((f) => f.o)) : 1.2, rear = Math.max(2.2, ...people.map((f) => f.o)) + 0.7;
    const o = 0.08, o1 = clamp(front - 0.32, 0.9, 1.9), deep = o1 > 1.4;
    const low = chinese ? ['liriope', 'coverg', 'grass'] : hedge ? ['liriope', 'grass', 'dianella', 'coverg', 'goldgrass', 'fern'] : ['grass', 'coverg', 'fern', 'liriope', 'goldgrass', 'coverr'];
    const midP = chinese ? ['gold', 'ballY', 'ballG', 'white'] : hedge ? ['crinum', 'fern', 'cordyline', 'bromG', 'ixora', 'philo', 'bromR', 'heart'] : ['gold', 'ixora', 'boug', 'heart', 'purple', 'bromR', 'ixO', 'white'];
    const kinds = chinese ? ['gold', 'green', 'lime', 'green'] : hedge ? ['green', 'deep', 'gold', 'green', 'ixora', 'lime'] : ['gold', 'green', 'ixora', 'lime', 'wine', 'white', 'deep', 'gold'];
    const drift = Math.floor(R.r(0, 10)), pick = (l: string[], s: number) => (R.next() < 0.78 ? l[(drift + Math.floor(s / 3.5)) % l.length] : R.pick(l));
    const kindAt = (s: number) => kinds[(drift + Math.floor(s / 3.5)) % kinds.length];
    // One small plaque per pen, two on the longest, keeps the event in view.
    const plaques = (L >= 24 ? [a + L * 0.3, a + L * 0.72] : L >= 8 ? [a + L * 0.5] : []).filter((s) => !totems.some((q) => q.side === side && Math.abs(q.s - s) < 3));
    const byPlaque = (s: number) => plaques.some((q) => s > q - 2.2 && s < q + 1.2) || totems.some((q) => q.side === side && s > q.s - 2.5 && s < q.s + 0.8);
    const H = hedge ? 0.18 : 0.45, soil = hedge ? 0.1 : H - 0.06, o0 = hedge ? 0.3 : o + 0.3, top = hedge ? 0.95 : 0.95;
    const grow = top - soil;
    const bollAt: number[] = [];
    if (hedge) { const n = Math.max(1, Math.round(L / 5)); for (let i = 0; i < n; i++) bollAt.push(a + (L * (i + 0.5)) / n); }
    const byBoll = (s: number) => bollAt.some((q) => Math.abs(q - s) < 0.6);

    const n = Math.max(1, Math.round(L / 16));
    for (let i = 0; i < n; i++) {
      if (pace.due()) await pace.rest();
      const s0 = a + (L * i) / n, s1 = a + (L * (i + 1)) / n, st = run(s0, s1, side, 1.5), W = chinese ? pale : side > 0 ? timber : stone;
      const lights = hedge ? [] : st.filter((_, k) => k % 2 === 1 && k < st.length - 1);
      both((s0 + s1) / 2, (g, far, r) => {
        if (hedge) {
          kerb(g, r, st, 0.02, 0.26, H, [0.42, 0.41, 0.38], far, -0.8);
          g.use(SCAN.mulch, [1.3, 1.2, 1.1]); sweep(g, st, [[0.26, soil, 0.6], [(0.26 + o1) / 2, soil + 0.1, 0.7], [o1, soil + 0.04, 0.7], [o1 + 0.2, -0.1, 0.6]], 0.6, true);
        } else {
          planter(g, r, st, o, o1 - o, H, W, far);
          for (const q of lights) wallLight(g, q, o + 0.03, H - 0.22);
        }
        const f0 = hedge && deep ? o0 + 0.45 : o0, rows = o1 - f0 > 1.0 ? 2 : 1, w = (o1 - f0) / rows;
        for (let row = 0; row < rows; row++) for (let s = s0 + 0.35 + row * 0.35; s < s1 - 0.1; s += 0.8) {
          const q = station(s, side), h = grow * (byPlaque(s) ? 0.5 : r.r(0.8, 1.0)) * (rows > 1 && !row ? 0.68 : 1) * (hedge ? 0.9 : 1);
          flora.mound(g, r, at(s, side, f0 + w * (row + 0.5), lvl(s, side) + soil - 0.05), 0.7, w / 2 + 0.12, h, kindAt(s + row * 7), far, Math.atan2(q.f[2], q.f[0]), chinese ? 0.08 : 0.16);
        }
      });
      for (const q of lights) { glows.push({ p: P(q, 0.05, H - 0.22), size: 0.26, k: 0.4, c: WARM }); lamp(P(q, -0.5, 0.25), 1.1, 3, { leaf: 0.3, soft: 1.2 }); }
      const rs = run(s0, s1, side, 2.4);
      if (!hedge) both((s0 + s1) / 2, (g, far) => gardenRail(g, rs, o1 + 0.06, 1.02, far));
      else both((s0 + s1) / 2, (g, far) => lowRail(g, rs, o1 + 0.08, 0.95, far));
    }
    for (const s of bollAt) boll(s, at(s, side, 0.62, lvl(s, side) + 0.05), facing(station(s, side), 1.2));
    plaques.forEach((s, i) => {
      const q = station(s, side), p = P(q, o1 - 0.02, lvl(s, side));
      both(s, (g) => plaque(g, p, mul(q.out, -1), pen.pen + i, hedge ? 0.6 : 0.6, 1.5, hedge));
    });
    for (let s = a + 0.3; s < b - 0.2; s += 0.5) {
      const y = lvl(s, side), cap = byPlaque(s) ? 0.3 : grow + 0.12;
      if (!byBoll(s)) plant(s, pick(low, s), at(s, side, o0 + (hedge ? 0.2 : 0.08), y + soil), R.r(0.8, 1.05), Math.min(cap, 0.45), 0.9);
      if (hedge && deep && !byBoll(s + 0.25)) plant(s, pick(low, s + 1), at(s + 0.25, side, o0 + 0.5, y + soil + 0.05), R.r(0.9, 1.15), Math.min(cap, 0.55), 0.9);
      if (R.next() < (deep ? 0.9 : 0.6)) plant(s, pick(midP, s + 2), at(s + 0.2, side, o1 - R.r(0.25, deep ? 0.8 : 0.4), y + soil + 0.12), R.r(0.7, 0.95), cap - 0.1, 0.85);
    }
    for (let s = a + 1.5; s < b; s += 4) {
      const y = lvl(s, side);
      uplight(s, at(s, side, o0 + 0.02, y + soil), at(s + 0.8, side, o1 + 0.5, y + soil + 1.0), TUNE.up, 5);
      lamp(at(s, side, -1.4, y + 2.4), TUNE.wash, 6.5, { soft: 2, leaf: 0.8 });
    }
    take(a - 0.5, b + 0.5, side, o1 + 0.3);

    // A bollard closes each end of the pen.
    for (const s of [a - 0.6, b + 0.6]) if (!atGate(s, side)) boll(s, at(s, side, 0.6, lvl(s, side)), facing(station(s, side), 1));

    // Fuller planting behind the spectators, kept under the sightlines and the corner boards.
    {
      const backP = chinese ? ['hedge', 'ballG', 'ballY', 'shrub'] : ['cane', 'lady', 'ginger', 'hedge', 'dracaenag', 'cane', 'lady', 'ginger2'];
      // The pavilion of the Malay Garden and, further on, the skyline stand behind the left-hand pens.
      const most = side > 0 ? 2.2 : TUNE.back;
      const capAt = (s: number, p: V) => Math.max(1.2, Math.min(most, Math.max(2.5, sight(p, s, 1.0) - p[1]), boardNear(s, side, 4, 2.5) ? station(s, side).o[1] + 2.15 - p[1] : 9));
      for (let s = a - 1; s < b + 1; s += 1.1) {
        if (pace.due()) await pace.rest();
        if (atGate(s, side)) continue;
        const p = onG(s + R.r(-0.3, 0.3), side, rear + R.r(0.3, 0.9));
        if (!open(p) || nearTrunk(p, 0.7) || crowded(p, 0.8, s, side)) continue;
        const cap = capAt(s, p), k = chinese ? R.pick(['green', 'gold', 'deep']) : R.pick(['deep', 'green', 'deep', 'green', 'lime']);
        both(s, (g, far, r) => flora.mound(g, r, lift(p, -0.1), 1.2, 1.0, cap * r.r(0.8, 0.98), k, far, r.r(0, 3), 0.22));
        const q = onG(s + 0.5, side, rear + R.r(1.0, 2.0));
        if (open(q) && !nearTrunk(q, 0.8)) plant(s, pick(backP, s), q, R.r(1.1, 1.4), capAt(s, q) + (boardNear(s, side, 4, 2.5) ? 0 : 0.4), 0.85);
      }
      for (let s = a + 1; s < b + 1; s += 4.5) if (!atGate(s, side)) { uplight(s, onG(s, side, rear - 0.3, 0.3), onG(s + 1, side, rear + 1.4, 2.4), TUNE.rear, 7); lamp(onG(s, side, rear - 1.5, 3.6), TUNE.rear * 0.4, 7, { c: LEAFY, soft: 3 }); }
    }
  }

  // ---- between the pens
  for (const k of markers) {
    if (atGate(k.s, k.side) || POSTS.some(([s, sd]) => sd === k.side && Math.abs(s - k.s) < 3)) continue;
    boll(k.s, at(k.s, k.side, 0.6, Math.max(0, gnd(k.s, k.side, 0.6))), facing(station(k.s, k.side), 1));
  }
  POSTS.forEach(([s, side, kind], i) => {
    const q = station(s, side), p = onG(s, side, 1.5), f = facing(q, 0.45);
    if (kind) { both(s, (g) => nameStone(g, p, f, kind)); lamp(add(lift(p, 1.4), f, 1.0), 1.5, 4, { soft: 1.2 }); return; }
    const reach = dot(frame(p, f).r, q.out) > 0 ? 1 : -1;
    both(s, (g) => wayPost(g, p, f, i, 2.8, reach));
    lamp(add(lift(p, 2.2), f, 1.0), 1.6, 4, { soft: 1.2 });
    glows.push({ p: lift(p, 2.4), size: 0.5, k: 0.1, c: [0.8, 0.9, 1.1] });
  });

  if (pace.due()) await pace.rest();
  // ---- clear what stood here
  const gone = hardware.filter((h) => (h.kind === 'marker' ? h.s > from : pens.some((p) => p.pen === h.pen)));
  undo.push(hideRanges(solid, gone.map((h) => h.solid)), hideRanges(signs, gone.map((h) => h.signs)));

  const box = new THREE.Box3();
  for (const c of chunks.values()) box.expandByPoint(new THREE.Vector3(...c.c));
  box.expandByScalar(60);
  const posts = POSTS.map(([s, side]) => onG(s, side, 1.5));
  const under = (x: number, y: number, z: number, pad = 0) => {
    if (x < 1030 || x > 1310 || z < -100 || z > 180) return false;
    if (posts.some((p) => Math.abs(p[0] - x) < 1.3 && Math.hypot(p[0] - x, p[2] - z) < 1.3 && y - p[1] < 3.5)) return true;
    const l = loc(x, y, z); if (l.outside > 4) return false;
    const d = cover.get(key(l.s, l.offset));
    return d !== undefined && outOf(l) < d + pad && y - l.y < 2.5;
  };
  for (const o of edges.root.children) {
    const g = (o as THREE.Mesh).geometry;
    if (o.name === 'it-garden-edge') {
      if (!g.boundingBox?.intersectsBox(box)) continue;
      const r = await pace.cut(g, { layers: [], box, hit: (x, y, z) => under(x, y, z) }); if (r) undo.push(r.undo);
    } else if (g?.attributes.aG && g.attributes.aC) {
      const A = g.attributes.aG.array as Float32Array, C = g.attributes.aC, c = C.array as Float32Array, was = c.slice();
      for (let i = 0; i < C.count; i++) if (under(A[i * 4], A[i * 4 + 1], A[i * 4 + 2])) c.fill(0, i * 3, i * 3 + 3);
      C.needsUpdate = true; undo.push(() => { c.set(was); C.needsUpdate = true; });
    }
  }
  if (scatter) {
    const hid: [Float32Array, number, number][] = [];
    for (const g of scatter.groups) if (!g.model.tall) g.items.forEach((it, i) => { if (g.mats[i * 16 + 15] !== 0 && under(it.x, it.y, it.z)) { hid.push([g.mats, i, g.mats[i * 16 + 13]]); g.mats[i * 16 + 13] = -500; } });
    scatter.last.set(1e9, 0, 0);
    undo.push(() => { for (const [m, i, y] of hid) m[i * 16 + 13] = y; scatter.last.set(1e9, 0, 0); });
  }

  // ---- meshes
  if (pace.due()) await pace.rest();
  const sign = plaqueTexture(), { m, u } = edgeMaterial(assets, shared, sign);
  const drop: (() => void)[] = [() => { m.dispose(); sign.dispose(); }]; pace.own(drop);
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks';
  const parts: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Vector3 }[] = [];
  let tris = 0;
  for (const c of chunks.values()) {
    if (!c.near.tris) continue;
    const mk = async (g: Geo) => { const me = new THREE.Mesh(await pace.run(bakeSteps(g, lamps, () => c.floor)), m); drop.push(() => me.geometry.dispose()); me.matrixAutoUpdate = false; me.userData.noReflection = true; me.name = `${SYSTEM}-edge`; root.add(me); return me; };
    tris += c.near.tris;
    parts.push({ near: await mk(c.near), far: await mk(c.far), c: new THREE.Vector3(...c.c) });
  }
  const gEnv = { value: new THREE.Vector4(1, 0.5, 1, 1) }, glow = glowMesh(glows, gEnv); glow.name = `${SYSTEM}-glow`; glow.userData.noReflection = true; root.add(glow);
  drop.push(() => { glow.geometry.dispose(); (glow.material as THREE.Material).dispose(); });
  if (pace.on) await warmUp(ctx, root, pace, (o) => (o.geometry.boundingSphere?.center.distanceTo(ctx.camera.position) ?? 1e9) < 300);
  race.root.add(root);
  const nearR = tier.lite ? 50 : 80, stats: Record<string, unknown> = { look, pens: pens.length, tris, plants: nPlants, lamps: lamps.length, chunks: parts.length, buildMs: Math.round(performance.now() - t0), ...(pace.on ? pace.spent() : {}) };
  const rs: RenderSystem = {
    name: SYSTEM, init() {}, update() {},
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
