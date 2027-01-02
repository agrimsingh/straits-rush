// Adapter from the kit to the engine's LandmarkModule.
import * as THREE from 'three';
import { bootTrace } from '../../../core/bootTrace';
import type { CameraPose, LandmarkModule, ModuleInstance, WorldContext } from '../../../core/world-types';
import { calmFrom, landmarkUniforms, NIGHT_CALM, setMaterialHook, setShaderTier, setUberShares, staleShares, type MaterialHook } from './material';
import type { EngineMeta } from './meta';
import { realismFrom, setRealism } from './finish';
import { applyEnv, LandmarkInstance, moverWorld, setGlbSource, setGlbTextureCap, warmLandmarkGlb, type LandmarkBuild, type LandmarkDef, type LandmarkEnv } from './runtime';
import { asQualityTier, BUDGETS, isFidelity, lodDistancesFor, tierLevel, type Lod, type QualityTier } from './pure';
import { bakeStats, prefetchBakes, setBakeHost, warmScans } from './bake/live';
import type { BakeSpec } from './bake/spec';
import { admit, budget, wantsProxy } from './budget';
import { noteJob, releaseArrays, releaseStats } from './cpurelease';
import { setSinglePassGlass } from './glasspass';
import { importLandmark } from './moduleload';
import { installMirrorLod, mirrorStats } from './mirror';
import { Offload } from './offload/client';
import { levelBytes, Residency } from './residency';
import { pickGroups, type ShareSource } from './share/merge';
import { installSides } from './sides';
import { packStats, packTextures, setTexPack } from './texpack';
import { authoredMetas } from './api';
import { checkShaders } from './share/check';

// Geometry code is code-split per landmark.
const builds = import.meta.glob<{ default: LandmarkBuild }>('../[!_]*/build.ts');
const bakes = import.meta.glob<{ default: BakeSpec }>('../[!_]*/bake.ts');
const protos = import.meta.glob<{ default: (d: LandmarkDef) => LandmarkDef }>('./bake/proto/*.ts');
const shareList = import.meta.glob<Record<string, ShareSource[]>>('./share/groups.json', { import: 'default' })['./share/groups.json'];
let sharing: Promise<void> | null = null;
// Fetched ahead so that the first landmark build rarely waits for it.
if (typeof window !== 'undefined' && typeof document !== 'undefined' && !/[?&](sandbox|lmshare=0)/.test(location.search)) shareList().catch(() => undefined);
let protoOn = typeof location !== 'undefined' && new URLSearchParams(location.search).get('lmproto') === '1';
/** Enable the bake demonstration (off by default). */
export function enableBakeProto(on: boolean) { protoOn = on; }

export type KitLandmarkModule = LandmarkModule & { meta: EngineMeta; load(): Promise<LandmarkDef> };

export async function loadDef(meta: EngineMeta): Promise<LandmarkDef> {
  const l = builds[`../${meta.id}/build.ts`];
  if (!l) throw new Error(`missing src/world/landmarks/${meta.id}/build.ts`);
  const [b, bake] = await importLandmark(meta.id, () => Promise.all([l(), bakes[`../${meta.id}/bake.ts`]?.()]));
  const def: LandmarkDef = { ...meta, ...b.default };
  if (!def.bake && bake) def.bake = bake.default;
  const proto = protoOn && protos[`./bake/proto/${meta.id}.ts`];
  return proto ? (await proto()).default(def) : def;
}

/** Live instances in the running game, also reachable as ctx.services.get('landmarks'). */
import { worldClock } from '../../../sim/world';

export const live = new Map<string, LandmarkInstance>();
const hiddenParts = new Map<string, Set<string>>();
export const landmarksService = {
  instances: live,
  /** Compile every landmark material, for the pre-landing check. */
  async checkShaders(only?: string[]) {
    if (!wired) throw new Error('landmarks are not running');
    await sharing;
    return checkShaders(wired, loadDef, sharing ? pickGroups(await shareList(), wired.params.raw.get('lmglass') !== '0') : null, env.quality, tier, only);
  },
  /** World matrix of a moving part (e.g. 'singapore-flyer', 'capsule', t, 3) at worldClock() time t. Null until loaded. */
  mover: (id: string, name: string, t: number = worldClock(), index = 0, out?: THREE.Matrix4) => {
    const i = live.get(id);
    return i ? moverWorld(i, name, t, index, out) : null;
  },
  /** Pin a loaded landmark to one LOD regardless of distance and budget (null releases). Resolves with its root once built. */
  async forceLod(id: string, lod: Lod | null): Promise<THREE.Object3D | null> {
    const i = live.get(id);
    if (!i) return null;
    i.forced = lod;
    if (lod === null) return null;
    await ensureWithCaster(i, lod);
    i.show(lod); i.tick(env);
    return i.levels[lod]!.root;
  },
  /** Hide or show a part such as 'contents:flower-dome' or 'capsule:3'. Remembered until the landmark loads. */
  setHidden(id: string, part: string, hidden: boolean) {
    let s = hiddenParts.get(id);
    if (!s) hiddenParts.set(id, (s = new Set()));
    if (hidden) s.add(part); else s.delete(part);
    const i = live.get(id); if (i) i.hidden = s;
  },
  stats() {
    const per: Record<string, { lod: number; tris: number; drawCalls: number }> = {};
    let tris = 0, drawCalls = 0;
    for (const [id, i] of live) if (i.current >= 0) {
      const s = i.levels[i.current]!.stats; tris += s.tris; drawCalls += s.drawCalls;
      per[id] = { lod: i.current, tris: s.tris, drawCalls: s.drawCalls };
    }
    return { tris, drawCalls, per, bake: bakeStats, residency: residency?.stats(), worker: offload?.stats, packed: { textures: packStats.textures, savedMB: +(packStats.savedBytes / 1048576).toFixed(1), pending: packStats.pending, failed: packStats.failed }, staleShares: staleShares.size ? [...staleShares] : undefined, mirror: unmirror ? mirrorStats : undefined, cpu: freeCpu ? { freedMB: +(releaseStats.freedBytes / 1048576).toFixed(1), liveMB: +(releaseStats.liveBytes / 1048576).toFixed(1), meshes: releaseStats.meshes } : undefined };
  },
};

const env: LandmarkEnv = { t: 0, night: 0, wet: 0, quality: 'high' };
let wired: WorldContext | null = null;
let tier: QualityTier = 'medium';
let residency: Residency | null = null;
let resFrame = -1;
let offload: Offload | null = null;
let freeCpu = false;
let startPacking: (() => void) | null = null;
let unmirror: (() => void) | null = null;
let unsides: (() => void) | null = null;
export { NIGHT_CALM };
function wire(ctx: WorldContext) {
  if (wired === ctx) return;
  wired = ctx;
  // Extensions share programs in fixed groups; lmshare=0 gives each its own.
  setUberShares(null);
  // lmglass=0 restores the smaller glass groups and one program per side.
  const wide = ctx.params.raw.get('lmglass') !== '0';
  sharing = !ctx.sandbox && !protoOn && ctx.params.raw.get('lmshare') !== '0' && ctx.params.raw.get('lmbake') !== '0'
    ? shareList().then((g) => { if (wired === ctx) setUberShares(pickGroups(g, wide)); }, (e) => console.warn('[landmark] shared shaders unavailable', e)) : null;
  unsides?.(); unsides = sharing && wide ? installSides(ctx.renderer) : null;
  setSinglePassGlass(ctx.params.raw.get('lmglass1') !== '0');
  residency?.dispose();
  const fc = ctx.params.raw.get('lmfree');
  liveFrames = 0;
  freeCpu = !ctx.sandbox && fc !== '0' && (fc === '1' || !ctx.params.manual) && !!(ctx.renderer as any)?.isWebGLRenderer && !!ctx.streamer?.prewarm;
  // Freed arrays cannot be uploaded again after a lost context, so those landmarks rebuild.
  if (freeCpu) ctx.renderer.domElement.addEventListener('webglcontextrestored', () => {
    for (const i of live.values()) if (!i.def.update && !i.def.movers) i.reset();
    residency?.report();
  });
  unmirror?.(); unmirror = null;
  if (!ctx.sandbox && ctx.scene && ctx.params.raw.get('lmmirror') !== '0') unmirror = installMirrorLod(ctx.scene, () => live.values());
  offload?.dispose();
  // Captures and the sandbox stay on the main thread, where surface seeds follow a fixed order. lmworker=0|1 overrides.
  const wk = ctx.params.raw.get('lmworker');
  offload = typeof Worker !== 'undefined' && !protoOn && wk !== '0' && (wk === '1' || (!ctx.sandbox && !ctx.params.manual))
    ? new Offload((navigator.hardwareConcurrency ?? 4) >= 6 ? 2 : 1) : null;
  const mem = Number(ctx.params.raw.get('lmmem'));
  residency = ctx.sandbox ? null : new Residency(() => live.values(), mem > 0 ? null : ctx.services.get('streamBudget'), mem > 0 ? mem * 1048576 : undefined);
  if (residency && !(mem > 0) && ctx.params.raw.get('lmtrim') !== '0') residency.view = () => ({ cam: ctx.camera.position, bias: ctx.quality.distanceScale * (residency?.detailScale ?? 1) });
  env.quality = ctx.quality.tier === 'ultra' ? 'high' : ctx.quality.tier;
  tier = env.tier = asQualityTier(ctx.params.raw.get('lmtier')) ?? asQualityTier(ctx.quality.tier) ?? 'medium';
  setShaderTier(tierLevel(tier));
  landmarkUniforms.uLmCalm.value.set(...calmFrom(ctx.params.raw.get('lmcalm')));
  // Wear costs more than it shows below high.
  setRealism(realismFrom(ctx.params.raw.get('lmreal')), tierLevel(tier) >= 2 && ctx.params.raw.get('wear') !== '0' && !(ctx.params.raw.get('wearoff') ?? '').split(',').includes('landmarks'));
  landmarkUniforms.uLmDetail.value = ctx.quality.level === 0 ? 0 : 1;
  setGlbTextureCap(ctx.quality.maxTextureSize * 1.25);
  setGlbSource(async (p) => (await ctx.assets.gltf(p)).scene);
  if (ctx.renderer) setBakeHost({ renderer: ctx.renderer, wait: !!ctx.params.manual, track: (p) => { noteJob(p); ctx.track(p); }, query: ctx.params.raw, quality: ctx.quality.tier,
    addLights: (l) => ctx.services.get<RenderHooks>('render')?.addLights?.(l) });
  // Large textures are block-compressed at low and medium; lmpack=0|1 overrides.
  const pk = ctx.params.raw.get('lmpack');
  setTexPack(!ctx.sandbox && pk !== '0' && (pk === '1' || tierLevel(tier) < 2) ? ctx.renderer : null, { wait: !!ctx.params.manual, credit: ctx.params.raw.get('lmcredit') !== '0', track: (p) => { ctx.track(p); }, after: ctx.params.manual ? undefined : new Promise<void>((r) => { startPacking = r; }) });
  // Haze, wetness and GI reach kit materials through the shared shader chunks (see SR_LIT in material.ts).
  const ext = ctx.services.get<MaterialHook>('landmarkMaterialHook');
  if (ext) setMaterialHook(ext);
  ctx.services.provide('landmarks', landmarksService);
  // Fall back to our own wetness until a shared surface hook handles it.
  const chunk = (THREE.ShaderChunk as unknown as Record<string, string>).lights_fragment_begin ?? '';
  landmarkUniforms.uLmSharedWet.value = chunk.includes('srWetMask') ? 1 : 0;
}

/**
 * Begin loading when the city is switched on, seconds before the first frame asks for landmarks.
 * Only downloads and worker builds start here; adopting their results waits for the real build.
 */
export function prepareLandmarks(ctx: WorldContext, at: THREE.Vector3 | null) {
  if (ctx.sandbox || ctx.params.manual || ctx.params.raw.get('lmprefetch') === '0') return;
  wire(ctx);
  warmScans();
  const off = offload;
  if (!off || !at || ctx.params.raw.has('lmlod') || ctx.params.raw.get('lmahead') === '0') return;
  const hooks = { bakes: prefetchBakes, glb: warmLandmarkGlb };
  const list = authoredMetas().filter((m) => !live.has(m.id) && builds[`../${m.id}/build.ts`])
    .map((m) => new LandmarkInstance({ ...m, build: () => undefined }, env.quality, tier))
    .sort((a, b) => a.distance(at) - b.distance(at));
  for (const i of list) {
    const lod = i.desired(at, ctx.quality.distanceScale);
    off.prepare(i.def.id, lod, env.quality, tier, tierLevel(tier), hooks);
    if (lod === 0 && (isFidelity(i.def) || bakes[`../${i.def.id}/bake.ts`]) && ctx.params.raw.get('lmproxy') !== '0') off.prepare(i.def.id, 1, env.quality, tier, tierLevel(tier), hooks);
  }
  setTimeout(() => off.dropPrepared(), 60000);
}

type P3 = { x: number; y: number; z: number };
interface RenderHooks {
  addLights?(d: { position: P3; color?: number; intensity?: number; range?: number; preset?: string }[]): () => void;
  addShelter?(ring: [number, number][], topY: number): () => void;
  addShowAnchor?(show: 'bay' | 'supertrees', a: { kind: string; position: P3; direction?: P3 }): () => void;
}
const p3 = (v: readonly number[]): P3 => ({ x: v[0], y: v[1], z: v[2] });
/** Register lights, rain shelters and show fixtures declared in meta. */
function connectRender(ctx: WorldContext, meta: EngineMeta): () => void {
  const r = ctx.services.get<RenderHooks>('render');
  if (!r) return () => {};
  const out: ((() => void) | undefined)[] = [];
  const lights = meta.world.anchors.filter((a) => a.kind === 'light');
  if (lights.length) out.push(r.addLights?.(lights.map((a) => ({ position: p3(a.pos), color: a.color, intensity: a.amount, range: a.radius, preset: a.light ?? 'flood' }))));
  for (const s of meta.world.shelters) out.push(r.addShelter?.(s.ring.map((q) => [q[0], q[1]] as [number, number]), s.top));
  for (const f of meta.world.show) {
    const h = f.heading ?? 0, up = f.pitch ?? 0;
    out.push(r.addShowAnchor?.(f.show, { kind: f.kind, position: p3(f.pos), direction: { x: -Math.sin(h) * Math.cos(up), y: Math.sin(up), z: -Math.cos(h) * Math.cos(up) } }));
  }
  return () => out.forEach((f) => f?.());
}

// At most one LOD build runs per frame across all landmarks.
let chain: Promise<unknown> = Promise.resolve();
function queued(f: () => Promise<void>) {
  const p = chain.then(() => new Promise<void>((r) => setTimeout(r, 0))).then(f);
  chain = p.catch(() => undefined);
  return p;
}

let lastFrame = -1;
const WEIGHT = { hero: 1.6, major: 1.2, standard: 1 };
/** Share the LOD0 triangle allowance between nearby landmarks. */
function shareBudget(ctx: WorldContext, frame: number) {
  if (frame === lastFrame && frame !== 0) return;
  lastFrame = frame;
  const cam = ctx.camera.position, bias = ctx.quality.distanceScale * (residency?.detailScale ?? 1);
  const list = [...live.values()].filter((i) => {
    const d0 = lodDistancesFor(i.def)[0];
    const want = i.forced === null && i.distance(cam) / bias <= d0 * 1.1;
    if (!want) i.capped = false;
    return want;
  });
  const cap = budget.lod0Tris * ({ low: 0.5, medium: 1, high: 1.5, ultra: 2 }[ctx.quality.tier] ?? 1);
  const ok = admit(list.map((i) => ({
    dist: i.distance(cam) + 30, weight: WEIGHT[i.def.tier], held: !i.capped && i.current === 0,
    tris0: i.levels[0]?.stats.tris ?? BUDGETS[i.def.tier][0].tris * 0.4,
  })), cap);
  list.forEach((i, k) => { i.capped = !ok.has(k); });
}

async function ensureLevel(i: LandmarkInstance, lod: Lod) {
  const had = !!i.levels[lod];
  await i.ensure(lod);
  const l = i.levels[lod];
  if (had || !l || l.bytes) return;
  l.bytes = levelBytes(l.root); l.cold = true;
  residency?.built(i, lod);
  if (freeCpu && wired) void freeLater(wired, i, lod, l);
}

let liveFrames = 0;
const inScene = (o: THREE.Object3D) => { let p = o; while (p.parent) p = p.parent; return !!(p as THREE.Scene).isScene; };

/** Once bakes, shadow proxies and uploads are done with a level's vertex data, drop the CPU copy. */
async function freeLater(ctx: WorldContext, i: LandmarkInstance, lod: Lod, l: NonNullable<LandmarkInstance['levels'][number]>) {
  if (i.def.update || i.def.movers) return;
  const alive = () => i.levels[lod] === l && live.get(i.def.id) === i;
  try {
    await l.baked;
    // Wait for live play, for the landmark to be in the scene, and for LOD0's caster.
    const ready = () => liveFrames > 30 && !residency?.settling && (!l.cold || !i.pinned) && inScene(l.root)
      && !(lod === 0 && i.needsCasterSource && (i.cappedCaster || wantsProxy(l.root)));
    for (let k = 0; alive() && !ready(); k++) {
      if (k > 600) return;
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!alive()) return;
    l.bytes = levelBytes(l.root);
    if (!(await ctx.streamer.prewarm!(l.root)) || !alive() || ctx.renderer.getContext().isContextLost()) return;
    // A rebuilt LOD0 may read LOD1's shape for its shadow proxy.
    releaseArrays(l.root, lod === 1 && i.shadowProxy);
  } catch (e) { console.warn('[landmark] kept CPU arrays', i.def.id, e); }
}

async function ensureWithCaster(i: LandmarkInstance, lod: Lod) {
  // In a worker the caster's source can build alongside LOD0 when it is sure to be needed.
  const side = lod === 0 && !i.levels[0] && !i.levels[1] && i.needsCasterSource && i.offloads?.() && (i.def.bake || isFidelity(i.def)) ? ensureLevel(i, 1) : null;
  side?.catch(() => undefined);
  await ensureLevel(i, lod);
  if (side) await side;
  const l = i.levels[lod];
  if (lod !== 0 || !l || !i.needsCasterSource) return;
  if (i.cappedCaster || wantsProxy(l.root)) {
    await ensureLevel(i, 1);
    i.prepareCaster();
    l.bytes = levelBytes(l.root);
    // Warm LOD1 in the background so water reflections can use it.
    if (unmirror && wired && i.current >= 0 && i.levels[1]?.cold) void prewarm(wired, i, 1, false);
  }
}

/** Compile shaders and upload a hidden level before it replaces the visible one. */
async function prewarm(ctx: WorldContext, i: LandmarkInstance, lod: Lod, settling: boolean) {
  const l = i.levels[lod];
  if (!l?.cold) return;
  try { await warm(ctx, l.root, settling); } finally { l.cold = false; }
}
async function warm(ctx: WorldContext, root: THREE.Object3D, settling: boolean) {
  if (settling || ctx.sandbox || ctx.params.manual || residency?.settling || ctx.params.raw.get('prewarm') === '0') return;
  root.updateWorldMatrix(true, true);
  const gate = ctx.services?.get<{ prewarm(o: THREE.Object3D, opts: { timeoutMs: number }): Promise<unknown> }>('perfPrewarm');
  const job = ctx.streamer?.prewarm ? ctx.streamer.prewarm(root) : gate?.prewarm(root, { timeoutMs: 1000 });
  if (!job) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.resolve(job).catch(() => undefined), new Promise((r) => { timer = setTimeout(r, 4000); })]);
  clearTimeout(timer);
}

let primed: WorldContext | null = null;
/** The streamer's uploader compiles a shader of its own on first use; pay for that while loading. */
function primeUploader(ctx: WorldContext, root: THREE.Object3D) {
  if (primed === ctx || ctx.sandbox || ctx.params.manual || !ctx.streamer?.prewarm || ctx.params.raw.get('prewarm') === '0') return;
  primed = ctx;
  Promise.resolve(ctx.streamer.prewarm(root)).catch(() => undefined);
}

function syncEnv(ctx: WorldContext, t: number) {
  env.t = t; env.night = ctx.env.night; env.wet = ctx.env.wetness;
  applyEnv(env);
}

/** Default export of <id>/index.ts. Geometry is loaded lazily from <id>/build.ts. */
export function landmark(meta: EngineMeta): KitLandmarkModule {
  const c = meta.world.bounds.center, R = meta.bounds.radius;
  const views: Record<string, CameraPose> = {};
  for (const [k, v] of Object.entries(meta.views ?? {})) views[k] = { pos: { x: v.pos[0], y: v.pos[1], z: v.pos[2] }, target: { x: v.target[0], y: v.target[1], z: v.target[2] }, fov: v.fov };
  if (!Object.keys(views).length) views.main = { pos: { x: c[0] - R * 1.5, y: Math.max(meta.origin[1] + 10, c[1]), z: c[2] + R * 1.5 }, target: { x: c[0], y: c[1], z: c[2] } };
  return {
    id: meta.id, name: meta.name,
    origin: { x: meta.origin[0], y: meta.origin[1], z: meta.origin[2] }, heading: meta.rotationY ?? 0,
    radius: R, height: meta.height,
    footprint: meta.masks.filter((m) => m.appliesTo?.includes('buildings')).map((m) => m.ring!),
    replaces: [...meta.replaces],
    views, meta, load: () => loadDef(meta),
    async build(ctx): Promise<ModuleInstance> {
      wire(ctx);
      // Render's decorator fixes a material's cache key when it is created, so the groups must be known first.
      if (sharing) await sharing;
      const def = await loadDef(meta);
      const inst = new LandmarkInstance(def, env.quality, tier);
      const forced = ctx.params.raw.get('lmlod') ?? (ctx.sandbox ? ctx.params.raw.get('lod') ?? '0' : null);
      if (forced !== null) inst.forced = Math.min(2, Math.max(0, Number(forced) || 0)) as Lod;
      const bias = () => ctx.quality.distanceScale * (residency?.detailScale ?? 1);
      if (residency) inst.clock = () => residency?.now() ?? 0;
      const off = offload;
      if (off?.handles(def)) {
        inst.offload = (d, l, q, t) => off.build(d, l, q, t);
        inst.offloads = () => off.handles(def);
      }
      inst.prepare = (root, l) => {
        if (ctx.params.manual) return packTextures(root);
        void packTextures(root, () => { const lv = inst.levels[l]; if (lv?.root === root && lv.bytes) lv.bytes = { ...levelBytes(root), geometry: lv.bytes.geometry }; });
      };
      live.set(meta.id, inst);
      inst.shadowProxy = !ctx.sandbox && ctx.params.raw.get('lmproxy') !== '0';
      if (!ctx.sandbox) shareBudget(ctx, 0);
      const first = inst.target(ctx.camera.position, bias());
      if (!ctx.sandbox && !ctx.params.manual) prefetchBakes(meta.id, first);
      try {
        await ensureWithCaster(inst, first);
      } catch (e) { live.delete(meta.id); throw e; }
      for (const l of inst.levels) if (l) l.cold = false;
      primeUploader(ctx, inst.levels[first]!.root);
      inst.show(first);
      syncEnv(ctx, worldClock()); inst.tick(env);
      inst.hidden = hiddenParts.get(meta.id) ?? inst.hidden;
      const disconnect = connectRender(ctx, meta);
      let loading = false;
      return {
        object: inst.object,
        inst,
        setLod(l) {
          if (!ctx.sandbox) return;
          inst.forced = Math.min(2, Math.max(0, l)) as Lod;
          ctx.track(inst.ensure(inst.forced).then(() => { inst.show(inst.forced!); inst.tick(env); }));
        },
        update(f, cx) {
          syncEnv(cx, worldClock());
          if (!cx.sandbox) shareBudget(cx, f.frame);
          if (residency && resFrame !== f.frame) { resFrame = f.frame; residency.tick(f.dt); if (f.dt > 0 && ++liveFrames > 10 && startPacking && !bootTrace.on && !residency.settling) { startPacking(); startPacking = null; } }
          const want = inst.target(cx.camera.position, bias());
          if (want !== inst.current) {
            const have = inst.levels[want];
            // settle() steps the world with a zero time step and expects swaps at once.
            const settling = f.dt === 0 || !!ctx.params.manual;
            if (have && (!have.cold || settling) && !loading) { have.cold = false; inst.show(want); }
            else if (!loading) {
              loading = inst.pinned = true;
              const built = have ? Promise.resolve() : off?.handles(def) ? ensureWithCaster(inst, want) : queued(() => ensureWithCaster(inst, want));
              // The current level stays up while the new one compiles and uploads.
              ctx.track(built.then(() => prewarm(ctx, inst, want, settling)).then(() => {
                const next = inst.target(cx.camera.position, bias());
                if (!inst.levels[next]?.cold) inst.show(next);
              }).finally(() => { loading = inst.pinned = false; }))
                .catch((e) => { console.error('[landmark]', meta.id, e); inst.forced = inst.current as Lod; });
            }
          }
          inst.tick(env);
          if (!residency) inst.evict(f.time);
        },
        dispose() { if (live.get(meta.id) === inst) live.delete(meta.id); disconnect(); inst.dispose(); residency?.report(); },
      };
    },
  };
}
