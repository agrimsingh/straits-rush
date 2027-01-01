// Builds the garden structures over the garden edges of supertree-loop and clears room for them.
import * as THREE from 'three';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import type { RenderSystem } from '../../../../render/lighting/shared';
import { loadPbr } from '../../../../render/materials/pbr/store';
import type { CrowdsService } from '../../../crowds/api';
import type { GardenFixture, PlantUplight } from '../../../lookdev/kits/gardenlight';
import { shareAssets } from '../../../lookdev/stretch/nature/assets';
import { tierFor } from '../../../lookdev/stretch/nature/garden';
import { forgiving } from '../../../lookdev/stretch/nature/species';
import type { Glow, SpanApi } from '../../../lookdev/trials/garden-a/span';
import { glowMesh } from '../../../lookdev/stretches/causeway/fx';
import { denseHolds, liveDriver, runnerOf } from '../../../vegetation/dense/gate';
import { hideReplaced } from '../../../vegetation/dense/hide';
import { areaOf } from '../../../vegetation/dense/layout';
import type { ClearWhat, DenseBed, DenseClear, DenseTree } from '../../../vegetation/dense/types';
import { isPalm } from '../../../vegetation/dense/host';
import { hideStands, hideStandTrees, stands } from '../../../vegetation/dense/stands/state';
import { denseRearrange, rearrangeDense } from '../../../vegetation/dense/zones';
import type { Built } from '../garden/build';
import { bakeSteps, Geo, mix, norm, sub, type Lamp, type V } from '../garden/geo';
import { signTexture } from '../garden/kit';
import { makePlants } from '../garden/plants';
import { edgeMaterial } from '../garden/shade';
import { inTurn, type Pace } from '../itperf/pace';
import { SYSTEM, type Variant } from './gate';
import { layout } from './layout';
import { hits, World, type Clear } from './site';

export interface Leaves { plants: PlantUplight[]; fixtures: GardenFixture[] }
export interface Live { root: THREE.Group; stats: Record<string, unknown>; foliage(l: Leaves): void; dispose(): void }

/** Keep the parts of a bed outside every cleared patch. */
function trim(b: DenseBed, gone: (p: readonly number[]) => boolean): DenseBed[] {
  const keep = b.inner.map((p, i) => { const q = b.outer[i]!; return !gone(p) && !gone(q) && !gone([(p[0] + q[0]) / 2, p[1], (p[2] + q[2]) / 2]); });
  if (keep.every(Boolean)) return [b];
  const out: DenseBed[] = [];
  for (let i = 0; i < keep.length;) {
    if (!keep[i]) { i++; continue; }
    let j = i; while (j < keep.length && keep[j]) j++;
    if (j - i >= 2) out.push({ ...b, id: `${b.id}~${i}`, inner: b.inner.slice(i, j), outer: b.outer.slice(i, j) });
    i = j;
  }
  return out;
}

interface Scatter { groups: { model: { tall: boolean; name: string }; items: { x: number; y: number; z: number; s: number }[]; mats: Float32Array }[]; last: THREE.Vector3 }

async function clearOut(api: SpanApi, W: World, edges: Built | null, undo: (() => void)[], pace: Pace) {
  const of = (f: (c: Clear) => boolean) => W.clears.filter(f);
  const boxOf = (list: Clear[]) => { const b = new THREE.Box3(); for (const c of list) { b.expandByPoint(new THREE.Vector3(c.box[0], c.y - 10, c.box[1])); b.expandByPoint(new THREE.Vector3(c.box[2], c.y + 30, c.box[3])); } return b; };
  const within = (list: Clear[], x: number, y: number, z: number) => list.some((c) => y - c.y > c.low0 && y - c.y < c.top && hits(c, x, z));
  const cut = async (o: THREE.Object3D | undefined, list: Clear[], keep?: (v: number, g: THREE.BufferGeometry, x: number, y: number, z: number) => boolean) => {
    const g = (o as THREE.Mesh | undefined)?.geometry;
    if (!g || !list.length) return;
    const r = await pace.cut(g, { layers: [], box: boxOf(list), hit: (x, y, z, v, gg) => within(list, x, y, z) && !keep?.(v, gg, x, y, z) });
    if (r) undo.push(r.undo);
  };
  const dim = (o: THREE.Object3D | undefined, list: Clear[]) => {
    const g = (o as THREE.Mesh | undefined)?.geometry, A = g?.attributes.aG, C = g?.attributes.aC;
    if (!A || !C || !list.length) return;
    const a = A.array as Float32Array, c = C.array as Float32Array, was = c.slice();
    let n = 0;
    for (let i = 0; i < A.count; i++) if (within(list, a[i * 4]!, a[i * 4 + 1]!, a[i * 4 + 2]!)) { c.fill(0, i * 3, i * 3 + 3); n++; }
    if (!n) return;
    C.needsUpdate = true; undo.push(() => { c.set(was); C.needsUpdate = true; });
  };

  // Edge dressing gives way where a structure stands in it.
  const edge = of((c) => c.edge);
  for (const o of edges?.root.children ?? []) if (o.name === 'it-garden-edge') await cut(o, edge); else dim(o, edge);

  // Older garden structures.
  const props = of((c) => c.props), nature = api.race.root.getObjectByName('lookdev-stretch:nature');
  // Lamp posts, work masts and race hardware stay.
  const high = api.fixes.filter((f) => f.kind === 0 && f.p[1] - f.at[1] > 4.5), mast = (f: (typeof high)[number]) => Math.abs(f.p[1] - f.at[1] - 5.5) < 0.02;
  const heads = high.filter((f) => !mast(f)).map((f) => f.p), masts = high.filter(mast).map((f) => f.p);
  const signs = nature?.getObjectByName('nature-signs') as THREE.Mesh | undefined, race = (v: number, g: THREE.BufferGeometry) => g.attributes.uv!.getX(v) >= 0.5 && g.attributes.uv!.getY(v) < 0.5;
  const boards: number[][] = [], rails: number[][] = [];
  if (signs && props.length) {
    const P = signs.geometry.attributes.position!, U = signs.geometry.attributes.uv!;
    for (let i = 0; i + 3 < P.count; i += 4) if (race(i, signs.geometry)) (U.getY(i) > 0.23 ? boards : rails).push([(P.getX(i) + P.getX(i + 2)) / 2, (P.getY(i) + P.getY(i + 2)) / 2, (P.getZ(i) + P.getZ(i + 2)) / 2]);
  }
  const by = (l: readonly (readonly number[])[], x: number, z: number, r: number) => l.some((h) => Math.abs(h[0]! - x) < r && Math.abs(h[2]! - z) < r && Math.hypot(h[0]! - x, h[2]! - z) < r);
  const flags = of((c) => c.flag);
  await cut(nature?.getObjectByName('nature-solid'), props, (_v, _g, x, y, z) => by(heads, x, z, 3.4) || by(masts, x, z, 0.8) || by(boards, x, z, 1.9) || (by(rails, x, z, 1.6) && !within(flags, x, y, z)));
  await cut(signs, props, race);

  // The track's own fittings and palms.
  const low = of((c) => c.low), tall = of((c) => c.trees);
  const palms = (api.relight?.palms ?? []).filter((q) => tall.some((c) => hits(c, q.p[0], q.p[2])));
  const kept = (api.relight?.palms ?? []).filter((q) => !palms.includes(q));
  const near = (l: typeof palms, x: number, z: number, r: number) => l.some((q) => Math.abs(q.p[0] - x) < r && Math.hypot(q.p[0] - x, q.p[2] - z) < r);
  const pieces = api.race.root.getObjectByName('supertree-loop-setpieces')?.children ?? [];
  const pbox = new THREE.Box3(); for (const q of palms) { pbox.expandByPoint(new THREE.Vector3(q.p[0] - 5, q.p[1] - 2, q.p[2] - 5)); pbox.expandByPoint(new THREE.Vector3(q.p[0] + 5, q.p[1] + 14, q.p[2] + 5)); }
  const owner = (x: number, y: number, z: number) => {
    let best = 4.5, mine = false;
    for (const q of api.relight!.palms) { const d = Math.hypot(q.p[0] - x, q.p[2] - z); if (d < best && y > q.p[1] - 1) { best = d; mine = palms.includes(q); } }
    return mine;
  };
  for (const o of pieces) {
    const g = (o as THREE.Mesh).geometry; if (!g) continue;
    const kind = (v: number) => g.attributes.aFit?.getX(v) ?? 0;
    if (o.name === 'supertree-solid') {
      await cut(o, low, (v) => [5, 6, 12].includes(kind(v)));
      if (palms.length) { const r = await pace.cut(g, { layers: [], box: pbox, hit: (x, y, z, v) => { const k = kind(v); return k === 12 ? near(palms, x, z, 1.2) && !near(kept, x, z, 0.6) : k === 7 ? owner(x, y, z) : k === 3 && near(palms, x, z, 1.4); } }); if (r) undo.push(r.undo); }
    } else if (o.name === 'supertree-leaves' || o.name === 'supertree-cards') {
      await cut(o, low, (v) => kind(v) === 3);
      if (palms.length) { const r = await pace.cut(g, { layers: [], box: pbox, hit: (x, y, z, v) => kind(v) === 3 && owner(x, y, z) }); if (r) undo.push(r.undo); }
    } else if (o.name === 'supertree-contact') await cut(o, low);
  }

  // Stakes of uplights whose plants are gone.
  const stakes = of((c) => c.low || c.trees).map((c) => ({ ...c, low0: -3, top: 1.2 }));
  const pole = (_v: number, _g: THREE.BufferGeometry, x: number, _y: number, z: number) => W.poles.some((q) => Math.hypot(q.p[0] - x, q.p[2] - z) < 1.2) || api.fixes.some((f) => f.kind === 1 && Math.hypot(f.p[0] - x, f.p[2] - z) < 0.6);
  await cut(api.root.getObjectByName('garden-a-fittings'), stakes, pole);
  dim(api.root.getObjectByName('garden-a-glow'), stakes.map((c) => ({ ...c, top: 1.0 })));

  const sc = (nature?.getObjectByName('nature-plants') as (THREE.Object3D & { scatter?: Scatter }) | undefined)?.scatter;
  if (sc) {
    const hid: [Float32Array, number, number][] = [];
    for (const q of sc.groups) {
      const list = q.model.tall || /scholar/.test(q.model.name) ? tall : low;
      q.items.forEach((it, i) => { if (q.mats[i * 16 + 15] !== 0 && list.some((c) => hits(c, it.x, it.z))) { hid.push([q.mats, i, q.mats[i * 16 + 13]!]); q.mats[i * 16 + 13] = -500; } });
    }
    // Borrowed instances come from those cleared away, or else from the back of other courts.
    const used = new Set<string>(), back: (() => void)[] = [], M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    for (const b of W.moved) {
      let q: Scatter['groups'][number] | undefined, best = -1, score = -1;
      for (const g of sc.groups) {
        if (!/scholar/.test(g.model.name)) continue;
        g.items.forEach((it, i) => {
          if (used.has(g.model.name + i) || g.mats[i * 16 + 15] === 0) return;
          const freed = g.mats[i * 16 + 13] === -500, out = freed ? 0 : W.locate([it.x, it.y, it.z]).outside;
          if (!freed && out < 10) return;
          const d = (freed ? 1e5 + Math.hypot(it.x - b.p[0], it.z - b.p[2]) : out) + (g.model.name === b.name ? 1e4 : 0);
          if (d > score) { score = d; best = i; q = g; }
        });
      }
      if (!q) continue;
      const k = q.model.name === b.name ? b.k : b.k * (b.name === 'scholar0' ? 1.4 : 0.7);
      used.add(q.model.name + best);
      const i = best, it = q.items[i]!, was = { ...it }, m = q.mats.slice(i * 16, i * 16 + 16);
      const mats = q.mats; back.push(() => { Object.assign(it, was); mats.set(m, i * 16); });
      it.x = b.p[0]; it.y = b.p[1]; it.z = b.p[2]; it.s = k;
      M4.compose(new THREE.Vector3(...b.p), Q.setFromAxisAngle(Y, b.rot), new THREE.Vector3(k, k, k)).toArray(q.mats, i * 16);
    }
    sc.last.set(1e9, 0, 0);
    undo.push(() => { for (const f of back) f(); for (const [m, i, y] of hid) m[i * 16 + 13] = y; sc.last.set(1e9, 0, 0); });
  }
}

export async function install(api: SpanApi, v: Variant): Promise<Live> {
  const made = await inTurn(api.ctx, api.race, 0.5, (pace) => assemble(pace, api, v));
  if (!made) throw new Error('race ended');
  return made;
}

async function assemble(pace: Pace, api: SpanApi, v: Variant): Promise<Live> {
  const t0 = performance.now(), undo: (() => void)[] = [], ctx = api.ctx, tier = tierFor(ctx);
  const found = (window as unknown as { __itGarden?: Built }).__itGarden;
  const edges = found?.root.parent === api.race.root ? found : null;
  const [assets] = await Promise.all([shareAssets(ctx, tier.leaf, tier.scan), loadPbr(ctx.renderer)]);
  undo.push(() => assets.dispose());
  pace.own(undo); pace.resume();
  if (pace.due()) await pace.rest();
  let mat = (edges?.root.children.find((o) => o.name === 'it-garden-edge') as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined;
  if (!mat) {
    const sign = signTexture(), own = edgeMaterial(assets, api.uniforms, sign).m;
    mat = own; undo.push(() => { own.dispose(); sign.dispose(); });
  }

  const W = new World(api, makePlants(assets.cells), assets.cells.map(forgiving));
  layout(W, v);
  if (pace.due()) await pace.rest();
  await clearOut(api, W, edges, undo, pace);
  if (pace.due()) await pace.rest();

  // Existing path lamps also reach these surfaces.
  const path: Lamp[] = api.fixes.map((f) => {
    const k = f.I * f.n;
    return f.kind === 0 ? { p: mix(f.p, f.at, 0.35), I: k * 30, r: f.r * 2.2, c: f.c, dir: norm(sub(f.at, f.p)), cone: 0.3, soft: 12, leaf: 0.6 } : { p: f.p, I: k * 0.5, r: Math.min(5, f.r), c: f.c };
  });
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks';
  const env = { value: new THREE.Vector4(1, 0.5, 1, 1) };
  // Neighbouring pieces share a draw.
  const groups = new Map<number, { g: Geo; lamps: Lamp[]; glows: Glow[]; floor: number; amb: number }>();
  for (const p of W.pieces) {
    if (!p.g.tris) continue;
    const A = p.g.v.a, key = (W.locate([A[0]!, A[1]!, A[2]!]).s > 800 ? 10 : 0) + (p.ambient < 1 ? 1 : 0);
    let q = groups.get(key);
    if (!q) groups.set(key, (q = { g: new Geo(), lamps: [], glows: [], floor: p.floor, amb: p.ambient }));
    const o = q.g.count; while (q.g.v.n + p.g.v.n > q.g.v.a.length) q.g.v.room(q.g.v.a.length + 1); q.g.v.a.set(A.subarray(0, p.g.v.n), q.g.v.n); q.g.v.n += p.g.v.n;
    for (const i of p.g.idx) q.g.idx.push(i + o);
    q.lamps.push(...p.lamps); q.glows.push(...p.glows);
  }
  const meshes: THREE.Mesh[] = [];
  let tris = 0;
  for (const q of groups.values()) {
    const m = new THREE.Mesh(await pace.run(bakeSteps(q.g, [...q.lamps, ...(q.amb < 1 ? path.map((l) => ({ ...l, I: l.I * q.amb })) : path)], () => q.floor)), mat);
    m.name = `${SYSTEM}-mesh`; m.matrixAutoUpdate = false; m.userData.noReflection = true;
    tris += q.g.tris; meshes.push(m); root.add(m);
    if (q.glows.length) {
      const gl = glowMesh(q.glows, env); gl.name = `${SYSTEM}-glow`; gl.userData.noReflection = true; m.add(gl);
      undo.push(() => { gl.geometry.dispose(); (gl.material as THREE.Material).dispose(); });
    }
  }
  api.root.add(root);
  undo.push(() => { root.removeFromParent(); for (const m of meshes) m.geometry.dispose(); });
  const rs: RenderSystem = {
    name: SYSTEM, init() {}, update() {},
    preRender(rc) {
      env.value.y = 0.5 * api.uniforms.gaT!.value.x;
      for (const m of meshes) m.visible = m.geometry.boundingBox!.distanceToPoint(rc.camera.position) < 260;
    },
  };
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  pipe?.systems.push(rs);
  undo.push(() => { if (pipe) { const i = pipe.systems.indexOf(rs); if (i >= 0) pipe.systems.splice(i, 1); } });

  if (pace.due()) await pace.rest();
  // Planting.
  const noTree = (p: readonly number[]) => W.cleared(p, 'trees'), noBed = (p: readonly number[]) => W.cleared(p, 'low');
  const clear: DenseClear[] = W.clears.filter((c) => c.trees || c.low).map((c) => ({ what: [...(c.trees ? ['trees', 'palms'] : []), ...(c.low ? ['understory', 'grass'] : [])] as ClearWhat[], polygon: c.poly, y: [c.y - 5, c.y + 4], all: true }));
  const drop = (p: readonly number[], h: number) => (h < 3.5 ? noBed(p) || noTree(p) : noTree(p));
  undo.push(hideStands((x, y, z, h) => drop([x, y, z], h)), hideStandTrees((x, y, z) => noTree([x, y, z])));
  const shift = (t: DenseTree): DenseTree[] => {
    if (!drop(t.pos, t.height)) return [t];
    if (isPalm(t.form)) return [];
    const c = W.clears.find((q) => q.back && hits(q, t.pos[0], t.pos[2]));
    if (!c || t.height < 8) return [];
    const q = W.spot(t.pos as V);
    return [{ ...t, pos: W.on(q.s, q.side, q.o + c.back, -0.1) }];
  };
  // Runs after any rearrangement already in place, and hands that one back.
  const before = denseRearrange();
  const off = rearrangeDense((trees, beds) => {
    const l = before ? before(trees, beds) : { trees, beds };
    return { trees: [...l.trees.flatMap(shift), ...W.grown], beds: l.beds.flatMap((b) => trim(b, noBed)) };
  });
  undo.push(() => { if (before) rearrangeDense(before); else off(); });
  let gone = false;
  undo.push(() => { gone = true; });
  const hide = (d: NonNullable<Awaited<ReturnType<typeof liveDriver>>>) => {
    if (gone) return;
    const all = areaOf(clear, 'trees'), under = areaOf(clear, 'understory');
    undo.push(hideReplaced(d.field, { trees: all, palms: all, understory: under, grass: under }, () => ctx.camera, ctx.scene));
  };
  if (denseHolds(ctx.params)) {
    const d = await liveDriver(20000);
    if (d) { hide(d); await runnerOf.get(d)?.loaded(); }
  } else void liveDriver(60000).then((d) => { if (d) hide(d); });

  const crowds = ctx.services.get<CrowdsService>('crowds');
  if (crowds && W.fans.length) {
    const h = crowds.place({ id: `${SYSTEM}:fans`, owner: 'tracks', count: W.fans.length, fixedCount: true, style: 'spectator', inRaces: true, radius: 200, spots: W.fans });
    if (h) undo.push(() => h.release());
  }

  const stats = { v, tris, draws: meshes.length, pieces: W.pieces.map((p) => p.name).join(','), grown: W.grown.length, fans: W.fans.length, ms: Math.round(performance.now() - t0) };
  (window as unknown as Record<string, unknown>).__trellis = { stats, root };
  return {
    root, stats,
    foliage(l) {
      const own = new Set(api.fixes.map((f) => f.p as readonly number[]));
      const plants = l.plants.filter((q) => !noTree(q.pos) || stands.owns?.(q.pos)), fixtures = l.fixtures.filter((q) => own.has(q.pos) || !noBed(q.pos));
      l.plants.splice(0, l.plants.length, ...plants, ...W.lit);
      l.fixtures.splice(0, l.fixtures.length, ...fixtures, ...W.spill);
    },
    dispose() { for (const f of undo.splice(0).reverse()) f(); },
  };
}
