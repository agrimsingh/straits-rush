import { releaseAfterUpload } from '../../../../core/releaseCopy';
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { addLights, env, type LocalLightDesc, type RenderSystem } from '../../../../render/lighting/shared';
import type { Track } from '../../../../sim/track';
import type { CrowdHandle, CrowdsService } from '../../../crowds/api';
import { crowdRenderers } from '../../../crowds/sim/host';
import type { CrowdRenderer } from '../../../crowds/shared/contract';
import { crowdHandover } from '../../../trackside/host';
import type { SpectatorArea, Trackside, TracksideCut } from '../../../trackside/types';
import { plant, trunksNear } from '../../../vegetation/core/api';
import { type Buf, type Rect, type V } from '../../stretch/dress/geo';
import { Cutter } from '../../stretch/dress/road';
import { LightField } from '../../stretch/dress/site';
import { fenceMaterial, glowMesh } from '../../stretches/causeway/fx';
import { Circuit, FLOOD, ROAD_E } from './circuit';
import { TILE_LAYERS, buildRig, fixture, roadMaterial, solidMaterial, type Fixture, type Rig } from './light';
import { wrapTrial } from './fans/crowd';
import { SYSTEM, type RunDef, type Span } from './gate';
import { covers, debugOf, gap, joins, ownerOf, pieces, spanWeight, type RunEntry } from './registry';
import { Grade, type PostLike } from './grade';
import { fitKitRoad, offRoad } from './kitroad';
import { markRoad, type Hit, type Markings, type RunBuild, type RunHooks, type RunSite } from './hooks';
import { KARTS, KartShade, applySeam, fillSeams, loadStreet, seamGain, streetMarkings, streetRows, type Street } from './road';
import { MEDIAN, Run, type Ground, type Marks } from './plan';
import { Relight } from './relight';

const DIR = 'lookdev/trials/fixtures/';

/** Exposure and grade fitted to night circuit photographs (tools/lookdev/trials/fixtures/exposure.py). */
export const TUNE = { ev: -0.9, gain: 1, sky: 1, bounce: 1, albedo: 0.095, road: 1, spec: 1, emit: 1, relight: 1, live: 0.55, contrast: 1.08, bloom: 0.8 };
/** Output of the game's road under this exposure. */
const KIT_ROAD = 0.75;
/** Distances in metres: build ahead along the route, build at once, hide, and keep engine lights on. */
export const STREAM = { ahead: 600, now: 220, cull: 400, chunk: 350, lights: 300 };

const bitmap = (b: ArrayBuffer, o: ImageBitmapOptions = {}) =>
  createImageBitmap(new Blob([b], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...o });
function pixels(b: ImageBitmap) {
  const c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(b, 0, 0); return new Uint8Array(x.getImageData(0, 0, b.width, b.height).data.buffer);
}

interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null }
/** `dispose(true)` gives the kit its spectators back for the rest of the race and returns their release. */
export interface Trial { stats: Record<string, unknown>; update(): void; dispose(restore?: boolean): () => void }

const cell = (x: number, z: number) => (Math.floor(x / 4) + 4096) * 8192 + Math.floor(z / 4) + 4096;
interface Shared {
  ctx: WorldContext; race: RaceSession; t: Track; ts: Trackside; hi: boolean; relight: Relight; cells: Set<number>;
  rects: Record<string, Rect[]>; tiles: THREE.Texture; atlas: THREE.Texture; shade: KartShade; street(): Street;
}
interface Part {
  root: THREE.Group; stats: Record<string, unknown>; floods: Fixture[]; soft: boolean; U: Rig['uniforms'];
  show(cam: THREE.Camera, on: boolean, w: number, expo: number, dist: number): void;
  update(): void; dispose(): void; mine(a: SpectatorArea): boolean;
}
interface Slot extends Span {
  entry: RunEntry; owner: string; joined: [boolean, boolean]; builtin: boolean; pts: Float32Array;
  inset: [number, number]; part: Part | null; job: Promise<void> | null; failed: boolean; urgent: boolean; w: number;
}

/** A stretch built by its own installer that shares this exposure, relighting and kart handling. */
export interface Guest extends Span {
  floods?: Fixture[];
  /** Called each frame. `kart` is the nearest kart on any run, or null. */
  frame?(cam: THREE.Camera, w: number, expo: number, kart: Kart | null): void;
  /** True when the guest draws its own shadow for karts on its span, so the generic blob is hidden. */
  ownsBlob?: boolean;
}
export interface Kart { x: number; y: number; z: number; w: number; fx: number; fz: number; s: number; hero: boolean }

/** The shared owner of the current race, for stretches with their own installer. */
export interface Core {
  TUNE: typeof TUNE; relight: Relight; tiles: THREE.Texture; atlas: THREE.Texture; rects: Record<string, Rect[]>;
  street(): Street;
  join(g: Guest): () => void;
  /** Build every run now. */
  all(): Promise<void>;
}
let current: Core | null = null;
export const fixturesCore = () => current;

const idle = () => new Promise<void>((r) => setTimeout(r, 30));

async function loadHooks(e: RunEntry): Promise<RunHooks> {
  if (!e.hooks) return {};
  if (typeof e.hooks !== 'function') return e.hooks;
  const m = await e.hooks();
  return 'default' in m ? m.default : m;
}

export async function buildTrial(ctx: WorldContext, race: RaceSession, t: Track, runs: RunEntry[] | RunDef): Promise<Trial | null> {
  const list: RunEntry[] = Array.isArray(runs) ? runs : [{ id: 'fixtures', owner: SYSTEM, debug: '__fixtures', system: SYSTEM, eager: true, cull: Infinity, ...runs }];
  const ts = ctx.services.get('trackside') as Trackside | undefined;
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  if (!ts?.cut || !pipe || !list.length) return null;
  const t0 = performance.now(), hi = budgetTier(ctx.quality) !== 'medium', px = hi ? 1024 : 512;
  const size: ImageBitmapOptions = { resizeWidth: px, resizeHeight: px * TILE_LAYERS, resizeQuality: 'high' };
  const [rects, ra, rb, rc] = await Promise.all([assetIO.tryJson<Record<string, Rect[]>>(DIR + 'atlas.json'), ...['tiles.webp', 'tiles-n.webp', 'atlas.webp'].map((n) => assetIO.tryRead(DIR + n))]);
  if (!rects || !ra || !rb || !rc) return null;
  const [A, B, C] = await Promise.all([bitmap(ra, size), bitmap(rb, size), bitmap(rc, { imageOrientation: 'flipY' })]);
  const pa = pixels(A), pb = pixels(B), all = new Uint8Array(pa.length + pb.length); all.set(pa); all.set(pb, pa.length);
  const tiles = new THREE.DataArrayTexture(all, px, px, TILE_LAYERS * 2);
  tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.generateMipmaps = true; tiles.minFilter = THREE.LinearMipmapLinearFilter; tiles.magFilter = THREE.LinearFilter; tiles.anisotropy = hi ? 8 : 4; tiles.needsUpdate = true;
  const atlas = new THREE.Texture(C); atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4; atlas.needsUpdate = true;
  releaseAfterUpload(tiles, 'street dressing');
  const undo: (() => void)[] = [() => { tiles.dispose(); atlas.dispose(); }];
  const relight = new Relight([]), cells = new Set<number>(), shade = new KartShade();
  let street: Street | null = null;
  const shared: Shared = { ctx, race, t, ts, hi, relight, cells, rects, tiles, atlas, shade, street: () => (street ??= loadStreet(ts)) };
  undo.push(() => street?.tex.dispose());

  const lap = t.data.closed ? t.data.paths[0].length : 0;
  const spans = list.flatMap((entry) => { const ps = pieces(entry, lap); return ps.map((p, i) => ({ ...p, entry, owner: i ? `${ownerOf(entry)}:${i}` : ownerOf(entry) })); });
  const slots: Slot[] = spans.map((p) => {
    // Built-in runs keep their overlap; a registered neighbour stops short of it.
    const over = (end: 0 | 1) => { for (const o of spans) if (o.entry.system === SYSTEM && joins(p, [o], lap)[end]) return o.entry.meet?.[1 - end] ?? 0; return 0; };
    const n = Math.max(2, Math.ceil((p.s1 - p.s0) / 25) + 1), pts = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const q = t.pointAt(0, p.s0 + ((p.s1 - p.s0) * i) / (n - 1), 0); pts[i * 2] = q.x; pts[i * 2 + 1] = q.z; }
    return { ...p, joined: joins(p, spans, lap), builtin: p.entry.system === SYSTEM, pts, inset: [over(0), over(1)], part: null, job: null, failed: false, urgent: false, w: 0 };
  });
  const distTo = (sl: Slot, x: number, z: number) => { let b = Infinity; for (let i = 0; i < sl.pts.length; i += 2) b = Math.min(b, Math.hypot(sl.pts[i] - x, sl.pts[i + 1] - z)); return Math.max(0, b - 12); };
  const guests = new Set<Guest & { span: Span }>();
  const win = window as unknown as Record<string, unknown>;
  const stats: Record<string, unknown> = { texMB: Math.round((all.length * 1.33 + 11e6) / 1e6), buildMs: 0, runs: {} as Record<string, unknown>, weight: 0, s: 0 };
  let gone = false;

  const publish = (e: RunEntry) => {
    const mine = slots.filter((s) => s.entry === e && s.part).map((s) => s.part!);
    if (!mine.length) return;
    win[debugOf(e)] = { TUNE, stats: e.system === SYSTEM && e.id === 'fixtures' ? stats : mine[0].stats, root: mine[0].root, roots: mine.map((p) => p.root), relight };
  };
  const build = (sl: Slot, urgent: boolean): Promise<void> => {
    if (urgent) sl.urgent = true;
    return (sl.job ??= (async () => {
      try {
        const hooks = await loadHooks(sl.entry), b0 = performance.now();
        const part = await buildRun(shared, sl, hooks, () => (sl.urgent ? undefined : idle()));
        if (gone) { part.dispose(); return; }
        part.stats.buildMs = Math.round(performance.now() - b0);
        sl.part = part; part.update();
        (stats.runs as Record<string, unknown>)[sl.owner] = part.stats;
        if (sl === slots[0]) Object.assign(stats, { ...part.stats, buildMs: stats.buildMs });
        publish(sl.entry);
      } catch (err) { sl.failed = true; if (sl.builtin && slots.length === 1) throw err; console.warn(`[fixtures] ${sl.entry.id} unavailable`, err); }
    })());
  };

  const start = race.pose(race.focus).pos, s0 = t.locateOn(0, start.x, start.y, start.z).s;
  const everything = ctx.params.raw.get('fixturesAll') === '1';
  for (const sl of slots) if (everything || sl.entry.eager || gap(sl, s0, lap) < STREAM.now) await build(sl, true);

  // Relief spectators along the runs, unless the characters team's own are already drawing.
  let host: CrowdRenderer | undefined, loading: Promise<void> | undefined;
  const fans = async (r: CrowdRenderer) => {
    host = r;
    if (ctx.params.raw.get('trial') === '0' || r.object.getObjectByName('trial-fans')) return;
    const draw = r.update.bind(r), count = r.stats.bind(r);
    const inner: CrowdRenderer = { object: r.object, update: draw, stats: count, setQuality() {}, dispose() {} };
    const w = await wrapTrial(ctx, inner, 2048, (x, _y, z) => cells.has(cell(x, z)));
    if (w === inner) return;
    if (gone) { w.dispose(); return; }
    const { update, stats: st } = r;
    r.update = w.update; r.stats = w.stats;
    undo.push(() => { r.update = update; r.stats = st; w.dispose(); });
    relight.add(r.object.getObjectByName('fixtures-fans'), 'people');
  };
  undo.push(() => { gone = true; });
  const scan = () => {
    const r = crowdRenderers.get(ctx);
    if (r && r !== host) loading = ctx.track(fans(r).catch((err) => console.warn('[fixtures] spectators unavailable', err)));
    relight.add(ctx.scene.getObjectByName('trial-fans'), 'people');
    relight.add(race.root.getObjectByName('items'), 'pickup', (m) => m.name === 'pickups-baked');
  };
  scan();

  // One owner for exposure, grade, relighting and kart shadows.
  const kitRoad = slots.some((sl) => sl.builtin) ? fitKitRoad(ts.group, ctx.cityRoot, KIT_ROAD) : null;
  if (kitRoad) undo.push(kitRoad.release);
  const grade = new Grade(pipe.post as unknown as PostLike | null);
  let blobs: THREE.InstancedMesh | null = null, hint = slots.length === 1 ? (slots[0].s0 + slots[0].s1) / 2 : s0;
  const ahead = new THREE.Vector3(), fwd = new THREE.Vector3(), karts: (Kart & { d: number })[] = [];
  const first: RenderSystem = { name: SYSTEM + ':yield', init() {}, update() {}, preRender() { grade.yield(); } };
  const sys: RenderSystem = {
    name: SYSTEM, init() {}, update() {},
    preRender(c) {
      const cam = c.camera, P = cam.position, l = t.locateOn(0, P.x, P.y, P.z, hint);
      const expo = env.baseExposure * 2 ** TUNE.ev;
      let w = 0, own = 0, soft = false;
      for (const sl of slots) {
        const k = sl.part ? spanWeight(sl, l.s, l.outside, lap) : 0;
        sl.w = k; if (k > w) w = k;
        if (sl.builtin && k > own) own = k;
        if (!sl.part) continue;
        const lim = sl.entry.cull ?? STREAM.cull, d = lim === Infinity ? 0 : distTo(sl, P.x, P.z);
        sl.part.show(cam, l.outside < 400 && d < lim, k, expo, d);
        sl.part.U.fKart.value.w = 0;
        if (k > 0 && sl.part.soft) soft = true;
      }
      for (const g of guests) w = Math.max(w, spanWeight(g.span, l.s, l.outside, lap));
      if (w > 0 || slots.length > 1) hint = l.s;
      stats.weight = w; stats.s = l.s;
      grade.apply(w, TUNE); kitRoad?.apply(own); shade.clear();
      if (w <= 0) { relight.box.w = 0; if (blobs) blobs.visible = true; for (const g of guests) g.frame?.(cam, 0, expo, null); return; }
      cam.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
      relight.focus(ahead.copy(P).addScaledVector(fwd, 45), (TUNE.gain * TUNE.relight * w) / expo);
      if (!blobs?.parent) blobs = (race.root.getObjectByName('contactshadow') as THREE.InstancedMesh | undefined) ?? null;
      karts.length = 0;
      if (blobs) for (const src of [blobs, blobs.children[0] as THREE.InstancedMesh | undefined]) {
        if (!src?.instanceColor) continue;
        const M = src.instanceMatrix.array, K = src.instanceColor.array;
        for (let i = 0; i < src.count; i++) {
          const o = i * 16, d = Math.hypot(M[o + 12] - P.x, M[o + 14] - P.z), fl = Math.hypot(M[o + 8], M[o + 10]);
          if (K[i * 3] <= 0.005 || d > 60 || M[o + 15] === 0 || fl < 0.1) continue;
          const kl = t.locateOn(0, M[o + 12], M[o + 13], M[o + 14], hint);
          if (!slots.some((sl) => sl.w > 0 && covers(sl, kl.s)) && ![...guests].some((g) => covers(g.span, kl.s))) continue;
          karts.push({ x: M[o + 12], y: M[o + 13], z: M[o + 14], w: K[i * 3], fx: -M[o + 8] / fl, fz: -M[o + 10] / fl, s: kl.s, hero: src !== blobs, d });
        }
      }
      karts.sort((a, b) => a.d - b.d);
      const k = karts[0] ?? null;
      // Hero karts keep their own contact footprint; the generic blob gives way to ours.
      let hide = false;
      if (k) {
        const under = slots.find((sl) => sl.w > 0 && covers(sl, k.s));
        hide = !k.hero && (under ? !under.part!.soft : [...guests].some((g) => g.ownsBlob && covers(g.span, k.s)));
        for (const sl of slots) if (sl.w > 0 && !sl.part!.soft) {
          const U = sl.part!.U; U.fKart.value.set(k.x, k.y, k.z, k.w); U.fKartD.value.set(k.fx, k.fz); U.fKartC.value = k.hero ? 0 : 1;
        }
        if (soft) karts.slice(0, KARTS).forEach((q, i) => { const tg = t.sampleAt(0, q.s).tangent; shade.set(i, q.x, q.y, q.z, q.w, q.fx, q.fz, relight.list, [tg.x, tg.z]); });
      }
      if (blobs) blobs.visible = !hide;
      for (const g of guests) g.frame?.(cam, spanWeight(g.span, l.s, l.outside, lap), expo, k);
    },
  };
  pipe.systems.unshift(first); pipe.systems.push(sys);
  undo.push(() => { grade.release(); relight.box.w = 0; for (const x of [first, sys]) { const i = pipe.systems.indexOf(x); if (i >= 0) pipe.systems.splice(i, 1); } if (blobs) blobs.visible = true; });

  // Runs further off are built one at a time as the camera nears; a jump next to one builds it at once.
  let streaming = false;
  const stream = () => {
    let next: Slot | null = null, best = Infinity;
    const P = ctx.camera.position, s = t.locateOn(0, P.x, P.y, P.z, hint).s;
    for (const sl of slots) {
      if (sl.part || sl.failed || (sl.job && sl.urgent)) continue;
      const g = gap(sl, s, lap), d = distTo(sl, P.x, P.z);
      if (g < STREAM.now || d < 80) { void ctx.track(build(sl, true)); continue; }
      if (!sl.job && (g < STREAM.ahead || d < 200) && g + d < best) { best = g + d; next = sl; }
    }
    if (next && !streaming) { streaming = true; void idle().then(() => (gone ? undefined : build(next!, false))).finally(() => { streaming = false; }); }
  };
  const core: Core = {
    TUNE, relight, tiles, atlas, rects, street: shared.street,
    join(g) {
      const ps = pieces(g, lap);
      const made = ps.map((span, i) => ({ ...g, span, frame: !g.frame ? undefined : i ? undefined : (c: THREE.Camera, w: number, e: number, k: Kart | null) => g.frame!(c, ps.length > 1 ? Math.max(...ps.map((p) => spanWeight(p, hint, 0, lap))) : w, e, k) }));
      for (const m of made) guests.add(m);
      relight.list.push(...(g.floods ?? []));
      return () => { for (const m of made) guests.delete(m); drop(relight.list, g.floods ?? []); };
    },
    async all() { for (const sl of slots) await build(sl, true); },
  };
  current = core; win.__fixturesCore = { ...core, stats, slots };
  undo.push(() => { if (current === core) { current = null; delete win.__fixturesCore; } });

  let tick = 0;
  const update = () => {
    const n = tick++;
    if (slots.length > 1 || guests.size || !slots[0].part) {
      if (n % 10 === 0) stream();
      // With several runs about, stay ahead of and behind neighbouring stretches that grade on their own.
      const L = pipe.systems;
      if (L[L.length - 1] !== sys) { L.splice(L.indexOf(sys), 1); L.push(sys); }
      if (L[0] !== first) { L.splice(L.indexOf(first), 1); L.unshift(first); }
    }
    if (n % 40) return;
    scan();
    // Stay behind stretches that grade after this one started.
    if (pipe.systems[pipe.systems.length - 1] !== sys) { pipe.systems.splice(pipe.systems.indexOf(sys), 1); pipe.systems.push(sys); }
    for (const sl of slots) if (sl.part && (sl.builtin || sl.part.root.visible)) sl.part.update();
  };
  update();
  await loading;
  stats.buildMs = Math.round(performance.now() - t0);
  return { stats, update, dispose(restore) {
    gone = true;
    const built = slots.flatMap((s) => (s.part ? [s.part] : []));
    for (const p of built.reverse()) p.dispose();
    for (const f of undo.splice(0).reverse()) f();
    const back = restore ? crowdHandover(ctx, (ts.spectators ?? []).filter((a) => built.some((p) => p.mine(a)))) : null;
    return () => back?.release();
  } };
}

function drop(list: Fixture[], gone: Fixture[]) {
  if (!gone.length) return;
  const g = new Set(gone), keep = list.filter((l) => !g.has(l)); list.length = 0; list.push(...keep);
}

type Pause = () => Promise<void> | undefined;
async function buildRun(sh: Shared, sl: Slot, H: RunHooks, pause: Pause): Promise<Part> {
  const undo: (() => void)[] = [];
  try { return await assemble(sh, sl, H, pause, undo); } catch (err) { for (const f of undo.splice(0).reverse()) f(); throw err; }
}

async function assemble(sh: Shared, sl: Slot, H: RunHooks, pause: Pause, undo: (() => void)[]): Promise<Part> {
  const { ctx, race, t, ts, hi, relight, cells, rects, tiles, atlas } = sh;
  const { s0, s1, entry: run, owner: id, joined, builtin } = sl, cut = ts.cut!.bind(ts);
  const tune = H.tune ? { ...TUNE, ...H.tune } : TUNE;
  const site: RunSite = { entry: run, ctx, race, track: t, ts, s0, s1, joined, owner: id, hi, rects, tiles, atlas };
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const ground: Ground = {
    surface: (x, z, y) => {
      const made = ts.madeGround?.(x, z) ?? -Infinity;
      if (made > -Infinity) return { y: made, kind: 'paved' };
      return roads?.surfaceAt ? roads.surfaceAt(x, z, y) : { y: ctx.world.groundHeight(x, z), kind: 'paved' };
    },
    building: (x, z, r) => !!ts.site?.inBuilding?.(x, z, r),
    tree: (x, z, r) => trunksNear(x, z, r).length > 0,
    water: (x, z) => ts.site?.waterAt?.(x, z) != null,
  };
  let meet = run.meet;
  // Where two registered runs meet, their road surfaces abut.
  if (!builtin && (joined[0] || joined[1])) meet = [joined[0] ? -sl.inset[0] : meet?.[0] ?? 0, joined[1] ? -sl.inset[1] : meet?.[1] ?? 0];
  const marks: Marks = { closures: ts.edgeCover?.closures, vistas: run.vistas, meet, kitRoad: builtin };
  await H.survey?.(site, ground, marks);
  const R = new Run(t, s0, s1, ground, marks);
  await H.plan?.(R, site);
  await pause();
  const sc = new (H.circuit ?? Circuit)(R, rects, hi);
  const seams = (H.seams ?? !builtin) && !H.roadMaterial && (joined[0] || joined[1]);
  if (seams && sc.truss === Circuit.prototype.truss) fillSeams(sc, joined, ROAD_E);
  await H.dress?.(sc, site);
  await pause();
  for (let s = s0; s <= s1; s += 2) for (let d = -R.hw(s) - 12; d <= R.hw(s) + 12; d += 2) { const q = R.p(s, d); cells.add(cell(q[0], q[2])); }
  const mid = (s0 + s1) / 2;
  let hint = mid;
  const loc = (x: number, y: number, z: number) => { const l = t.locateOn(0, x, y, z, hint); hint = l.s; return l; };

  // Clear the kit's dressing, keeping rails, partial ramps, pads and wall rides.
  const box = new THREE.Box3();
  for (let s = s0; s <= s1; s += 10) box.expandByPoint(new THREE.Vector3(...R.p(s, 0)));
  box.expandByScalar(30);
  // No sliver of the kit is left between joined runs.
  const j0 = !builtin && joined[0] ? -1 : 0, j1 = !builtin && joined[1] ? -1 : 0;
  const inside = (x: number, y: number, z: number, pad = 0.3): Hit | null => { const l = loc(x, y, z); return l.s > s0 + (j0 || pad) && l.s < s1 - (j1 || pad) ? { s: l.s, d: l.offset, o: Math.abs(l.offset) - l.halfWidth, side: l.offset > 0 ? 1 : -1, h: y - l.y, x, y, z } : null; };
  const rule = (k: keyof NonNullable<RunHooks['cuts']>, std: (l: Hit) => boolean, pad = 0.3) => {
    const own = H.cuts?.[k];
    return (x: number, y: number, z: number) => { const l = inside(x, y, z, pad); return !!l && (own ? own(l, std(l), R) : std(l)); };
  };
  const onHop = (s: number) => R.hops.some((h) => s > h.s0 - 1.5 && s < h.s1 + 1);
  const edgeHit = rule('edge', (l) => {
    if (l.h > 20 || l.h < -0.3) return false;
    if (onHop(l.s) && l.o < 1.5) return !R.kitRoad;
    if (R.kept(l.s, l.d) || R.ride(l.s, l.side)) return false;
    return l.o > -3 && l.o < 8 && (l.o > -1.2 || l.h > 4);
  });
  undo.push(cut({ layers: ['solid', 'detail', 'fence', 'sign', 'feature', 'fx'], box, hit: edgeHit }));
  // The built-in run keeps the game's road and paint.
  if (!R.kitRoad) undo.push(cut({ layers: ['overlay', 'decal', 'wear', 'shade'], box, hit: rule('overlay', (l) => l.o < 1.5 && Math.abs(l.h) < 2) }));
  if (!R.kitRoad) undo.push(cut({ layers: ['road'], box, hit: rule('road', (l) => l.o < -0.3 && Math.abs(l.h) < 0.3 && !R.kept(l.s, l.d, 6), 8) }));
  await pause();
  // The kit cannot take its spectators back, so they return through a handover of our own.
  const mine = (a: SpectatorArea) => { const m = a.s0 > s0 && a.s1 < s1; return H.spectators ? H.spectators(a, m, R) : m; };
  ts.dropSpectators?.(mine);
  const ring = (a: number, b: number, l: number, r: number): [number, number][] => {
    const L: [number, number][] = [], Rr: [number, number][] = [];
    for (let s = a; ; s = Math.min(b, s + 8)) { const p = R.out(s, 1, l), q = R.out(s, -1, r); L.push([p[0], p[2]]); Rr.unshift([q[0], q[2]]); if (s >= b) break; }
    return [...L, ...Rr];
  };
  for (const m of sc.medians) {
    const y = R.p(m.s0, 0)[1], w = MEDIAN + 0.5;
    ctx.exclusions.addMask(id, { ring: ring(m.s0, m.s1, m.side > 0 ? w : -2, m.side < 0 ? w : -2), appliesTo: ['clearProps'], minY: y - 4, maxY: y + 14 });
  }
  undo.push(() => ctx.exclusions.removeOwner(id));
  const cutter = new Cutter(); undo.push(() => cutter.restore());

  // Bounce: a share of each fixture's output, spread from where its beam lands.
  const field = new LightField(sc.lights.map((l) => {
    const k = l.flood ? 12 : 2, d = l.dir ?? [0, 0, 0];
    return { p: [l.p[0] + d[0] * k, l.p[1] + d[1] * k + 1.5, l.p[2] + d[2] * k] as V, c: l.c, k: l.k * 0.12, r: l.flood ? 26 : 10 };
  }), [0, 0, 0]);
  const chunks = [...sc.chunks.values()].map((g) => g.b);
  for (const b of chunks) field.bake(b);

  const rig = buildRig(sc.lights.length ? sc.lights : [fixture(R.p(mid, 0, 10), 0, 0, 8)], (x, z) => {
    const l = loc(x, 5, z), q = t.sampleAt(0, l.s), sg = l.offset > 0 ? 1 : -1;
    return [R.walled(l.s, sg) ? Math.abs(l.offset) - l.halfWidth : 99, q.left.x * sg, q.left.z * sg, l.y];
  }, 12);
  undo.push(() => rig.dispose());
  await pause();
  const U = rig.uniforms;
  const root = new THREE.Group(); root.name = builtin ? SYSTEM : id; root.userData.perfLayer = 'lookdev';
  const mesh = (b: Buf, m: THREE.Material, name: string) => { const o = new THREE.Mesh(b.geometry(), m); o.name = 'fixtures-' + name; o.matrixAutoUpdate = false; o.userData.noReflection = true; root.add(o); return o; };
  const rm = H.roadMaterial ? H.roadMaterial(rig, R, site) : roadMaterial(rig, tiles, atlas), sm = H.solidMaterial ? H.solidMaterial(rig, R, site) : solidMaterial(rig, tiles, atlas);
  const choice = (typeof H.markings === 'function' ? await H.markings(R, site) : H.markings) ?? (builtin ? 'circuit' : 'street');
  const soft = !H.roadMaterial && (H.shadows ?? (builtin ? 'classic' : 'soft')) === 'soft';
  let rows = 0;
  if (!H.roadMaterial) {
    let mk: Markings | null = choice === 'circuit' ? null : choice === 'street' ? { street: true } : choice;
    if (mk?.street) { rows = streetRows(sh.street(), s0, s1); mk = streetMarkings(sh.street(), mk); }
    if (mk) markRoad(rm, mk);
    if (seams) undo.push(applySeam(rm, s0, seamGain(R, sc.lights, joined, ROAD_E)));
    if (soft) sh.shade.apply(rm);
  }
  if (!R.kitRoad) mesh(sc.road.b, rm, 'road');
  const solids = chunks.map((b) => mesh(b, sm, 'solid'));
  const cEnv = { value: new THREE.Vector4(1, 0.3, 1, 1) }, fm = fenceMaterial(cEnv);
  mesh(sc.fence.b, fm, 'fence').renderOrder = 3;
  const glow = glowMesh(sc.halos, cEnv); glow.name = 'fixtures-glow'; glow.userData.noReflection = true; root.add(glow);
  undo.push(() => { rm.dispose(); sm.dispose(); fm.dispose(); (glow.material as THREE.Material).dispose(); });
  race.root.add(root);
  undo.push(() => { root.removeFromParent(); root.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); });

  if (sc.plants.length) { const veg = plant(sc.plants); undo.push(() => veg.remove()); }
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined, groupsOut: CrowdHandle[] = [];
  if (crowds) {
    const keepOut = H.suppress ?? 10;
    if (keepOut > 0) undo.push(crowds.suppress(id, { ring: ring(s0, s1, keepOut, keepOut) }));
    // Groups of about 100 m so only those near the camera are simulated.
    const groups = new Map<number, typeof sc.fans>();
    for (const f of sc.fans) { const k = Math.floor((loc(f.pos.x, f.pos.y, f.pos.z).s - s0) / 100); let g = groups.get(k); if (!g) groups.set(k, (g = [])); g.push(f); }
    for (const [k, spots] of groups) {
      const h = crowds.place({ id: `${id}:fans${k}`, owner: 'lookdev', count: spots.length, style: 'spectator', fixedCount: true, inRaces: true, radius: 140, spots });
      if (h) { groupsOut.push(h); undo.push(() => h.release()); }
    }
  }

  const floods = sc.lights.filter((l) => l.flood);
  relight.list.push(...floods); undo.push(() => drop(relight.list, floods));
  // Engine lights carry the same floods to karts, trees, city ground and buildings.
  let off: (() => void) | null = null, liveK = -1;
  const share = () => {
    if (liveK === tune.live) return; liveK = tune.live; off?.();
    const step = hi ? 1 : 2;
    const live: LocalLightDesc[] = floods.filter((_, i) => i % step === 0).map((l) => ({
      position: { x: l.p[0], y: l.p[1], z: l.p[2] }, color: FLOOD, intensity: l.k * liveK * step, range: 40, preset: 'window', mode: 'night',
      direction: { x: l.dir![0], y: l.dir![1], z: l.dir![2] }, cone: 1.5,
    }));
    // Spill from the rig onto the planted median.
    for (const m of sc.medians) for (let s = m.s0 + 10; s < m.s1; s += hi ? 24 : 36) {
      const p = R.out(s, m.side, -1, 5), d = R.out(s, m.side, MEDIAN + 2, 8);
      live.push({ position: { x: p[0], y: p[1], z: p[2] }, color: FLOOD, intensity: 35 * liveK, range: 22, preset: 'window', mode: 'night', ownerBaked: true, direction: { x: d[0] - p[0], y: d[1] - p[1], z: d[2] - p[2] }, cone: 1.3 });
    }
    off = liveK > 0 ? addLights(R.kitRoad || H.offRoad ? live.map(offRoad) : live) : null;
  };
  if (builtin) share();
  undo.push(() => off?.());

  const ahead = new THREE.Vector3();
  // Closure props of the edge layer give way along the run.
  const cleared = new WeakMap<THREE.Object3D, number>(), M = new THREE.Matrix4(), hidden = new Map<THREE.BatchedMesh, Map<number, THREE.Matrix4>>();
  const propHit = rule('props', (l) => l.o < 12);
  const clearEdge = () => {
    race.root.getObjectByName('edge')?.children.forEach((o) => {
      const b = o as THREE.BatchedMesh;
      if (!b.isBatchedMesh) { if (!cleared.has(o)) { cleared.set(o, 0); cutter.cut(o as THREE.Mesh, box, propHit); } return; }
      const tex = (b as unknown as { _matricesTexture?: THREE.Texture })._matricesTexture;
      if (tex && cleared.get(b) === tex.version) return;
      let h = hidden.get(b); if (!h) hidden.set(b, (h = new Map()));
      for (let i = 0; i < b.maxInstanceCount; i++) {
        if (!b.getVisibleAt(i)) continue;
        b.getMatrixAt(i, M);
        const e = M.elements;
        if (!box.containsPoint(ahead.set(e[12], e[13], e[14]))) { h.delete(i); continue; }
        if (propHit(e[12], e[13], e[14])) { h.set(i, M.clone()); b.setMatrixAt(i, M.makeScale(0, 0, 0).setPosition(ahead)); }
        else if (e[0] !== 0 || e[2] !== 0) h.delete(i);
      }
      if (tex) cleared.set(b, tex.version);
    });
  };
  undo.push(() => { for (const [b, h] of hidden) for (const [i, m] of h) { b.getMatrixAt(i, M); if (M.elements[0] === 0 && M.elements[2] === 0) b.setMatrixAt(i, m); } });

  const ticks: (() => void)[] = [], frames: ((cam: THREE.Camera, w: number) => void)[] = [];
  if (H.built) {
    const b: RunBuild = {
      ...site, R, sc, rig, root, box, relight, inside, ring, crowds: groupsOut,
      cut: (c: Omit<TracksideCut, 'box'> & { box?: THREE.Box3 }) => { undo.push(cut({ ...c, box: c.box ?? box })); },
      undo: (f) => { undo.push(f); }, every: (f) => { ticks.push(f); }, frame: (f) => { frames.push(f); },
    };
    await H.built(b);
  }

  const show = (cam: THREE.Camera, on: boolean, w: number, expo: number, dist: number) => {
    root.visible = on;
    if (!builtin) {
      if (dist < STREAM.lights) share();
      else if (liveK >= 0 && dist > STREAM.lights + 80) { off?.(); off = null; liveK = -1; }
    }
    if (!on) return;
    clearEdge();
    if (builtin) { if (w <= 0) return; share(); }
    else for (const m of solids) { const b = m.geometry.boundingSphere; if (b) m.visible = b.center.distanceTo(cam.position) - b.radius < STREAM.chunk; }
    U.fK.value.set(1 / expo, tune.gain, tune.sky, tune.bounce); U.fM.value.set(tune.albedo, tune.road, tune.spec, tune.emit);
    cEnv.value.set(1, 0.5 / expo, 1, 1);
    for (const f of frames) f(cam, w);
  };
  const seen = new WeakSet<THREE.BufferGeometry>(), paintHit = rule('paint', (l) => l.o < 0 && Math.abs(l.h) < 2);
  const update = () => {
    if (!R.kitRoad) ctx.cityRoot.getObjectByName('roads')?.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh || seen.has(m.geometry) || !/^roads:(markings|wear)/.test(m.name)) return;
      seen.add(m.geometry); cutter.cut(m, box, paintHit, true);
    });
    for (const f of ticks) f();
  };
  const stats = { id: run.id, s0, s1, tris: chunks.reduce((n, b) => n + b.tris, sc.road.b.tris + sc.fence.b.tris), meshes: root.children.length, fixtures: rig.count, dropped: rig.dropped, fans: sc.fans.length, plants: sc.plants.length, medians: sc.medians, gantries: R.gantries(), street: rows };
  return { root, stats, floods, soft, U, show, update, mine, dispose() {
    for (const f of undo.splice(0).reverse()) f();
  } };
}
