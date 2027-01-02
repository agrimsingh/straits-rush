import * as THREE from 'three';
import { dropBakeMaps } from '../../perf/mem/dressing/park';
import { dressingSave } from '../../perf/mem/dressing/stats';
import { GAME_TITLE } from '../../core/brand';
import type { Track } from '../../sim/track';
import { along, bakeSliced, bakeSteps, bakeStretch, heroStretch, type Bake } from './bake';
import { buildBarriers, buildNoses } from './barriers';
import { holdForBranches } from './it/branches/flag';
import type { TrackData, Vec3 } from './contract';
import { Crowd } from './crowd';
import { Ctx, LAYERS, lateral } from './ctx';
import { kitRoute } from '../../render/lighting/step/night-field/kit';
import { cutTriangles } from './cut';
import { holdForLeap } from './it/leap/flag';
import { buildFeatures } from './features';
import { heroClutter, heroFurniture, planInsets } from './hero';
import { LodStream } from './lod';
import { Geo, clamp, type V3 } from './geo';
import { buildMaterials, buildScanMaterials } from './materials';
import { placeDressing } from './place';
import { matchPlaces, placeMeta } from './places';
import { bakeTextures, loadScans } from './scan';
import { buildSurface } from './surface';
import { buildAtlas, getNoise } from './textures';
import { blob } from './props';
import { placePontoons, sail, waterOn } from './water';
import { SPONSORS, THEMES, themeFor, withPalette } from './themes';
import type { BakeFixture, TracksideStats, ThemeId, DressingMeta, EnvInput, Trackside, TracksideOptions } from './types';

const PLAQUES: Partial<Record<ThemeId, [string, string, string]>> = { garden: ['#4a3e34', '#e6e0d2', '#3a4a32'], river: ['#34424e', '#e6e0d2', '#a8704e'], heritage: ['#74403a', '#dcc898', '#46584f'] };
const nightAt = (h = 15) => (h >= 19.3 || h < 6.8 ? 1 : h > 18.3 ? h - 18.3 : h < 7.6 ? (7.6 - h) / 0.8 : 0);

function lightField(ctx: Ctx) {
  const C = 32, cells = new Map<number, typeof ctx.lamps>();
  const key = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
  for (const l of ctx.lamps) for (let i = Math.floor((l.p[0] - l.r) / C); i <= Math.floor((l.p[0] + l.r) / C); i++) for (let j = Math.floor((l.p[2] - l.r) / C); j <= Math.floor((l.p[2] + l.r) / C); j++) {
    const k = key(i, j), a = cells.get(k); if (a) a.push(l); else cells.set(k, [l]);
  }
  return (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    const a = cells.get(key(Math.floor(x / C), Math.floor(z / C)));
    if (!a) return 0;
    let e = 0;
    for (const l of a) {
      const dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > l.r * l.r) continue;
      const d = Math.sqrt(d2) || 1, w = 1 - d2 / (l.r * l.r);
      const ndl = (dx * nx + dy * ny + dz * nz) / d;
      // Tight inverse-square pool with a faint skirt of bounce light.
      const core = Math.exp((-6 * d2) / (l.r * l.r));
      e += l.k * w * (1.8 * core + 0.1) * (0.15 + 0.85 * Math.max(0, ndl));
    }
    return 2.4 * (1 - Math.exp(-e * 0.8));
  };
}

export function buildTrackside(input: TrackData | Track, opts: TracksideOptions = {}): Trackside {
  const live = 'data' in input && 'hazardAt' in input ? (input as Track) : null;
  const track = live ? live.data : (input as TrackData);
  const meta: DressingMeta = placeMeta(track.id, { ...((track.meta?.dressing as DressingMeta | undefined) ?? {}), ...opts.dressing });
  const themeId = opts.theme && THEMES[opts.theme] ? opts.theme : meta.theme && THEMES[meta.theme] ? meta.theme : themeFor(track);
  let theme = THEMES[themeId];
  if (meta.accent) {
    // Keep a track's hue but hold its saturation near that of weathered paint. `palette.accent` is taken as given.
    const hsl = new THREE.Color(meta.accent).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
    theme = { ...theme, accent: new THREE.Color().setHSL(hsl.h, hsl.s > 0.3 ? 0.3 + (hsl.s - 0.3) * 0.2 : hsl.s, hsl.l, THREE.SRGBColorSpace).getHex() };
  }
  for (const p of [meta.palette, opts.palette]) if (p) theme = withPalette(theme, p, (c) => new THREE.Color(c).getHex());
  const noise = getNoise(opts.quality === 'low' ? 256 : 512);
  const atlas = buildAtlas(opts.title ?? track.name, opts.brand ?? GAME_TITLE, meta.sponsors?.length ? meta.sponsors : SPONSORS, theme.accent, opts.quality === 'low', PLAQUES[themeId], theme.chevron);
  const mats = buildMaterials(theme, noise, atlas, opts.host?.extendMaterial, opts.host, opts.share ?? true);
  const ctx = new Ctx(track, theme, opts, meta, atlas);
  for (const o of track.clearance?.overrides ?? []) if (o.action === 'keep' && o.circle) ctx.take(o.circle.x, o.circle.z, o.circle.r);
  for (const pi of ctx.paths) if (pi) matchPlaces(ctx, pi);

  ctx.authoredSpectators = !!live?.spec.spectators;
  if (opts.scanned && ctx.paths[0]) ctx.hero = heroStretch(ctx, opts.scanned);
  opts.street?.before(ctx);
  buildSurface(ctx);
  // Selective fencing needs to know where the crowds end up.
  const late = theme.openSides;
  const trimmed = buildNoses(ctx);
  if (!late) { const undo = opts.street?.barriers(ctx); buildBarriers(ctx, trimmed); undo?.(); }
  const movers = buildFeatures(ctx);
  placeDressing(ctx);
  // After placement, so these extras never displace closures or other fixtures.
  if (ctx.hero && !ctx.local) { planInsets(ctx); heroFurniture(ctx); }
  if (ctx.hero) heroClutter(ctx, (ms, p, r) => blob(ctx.geo(ms, 'shade'), p, r, r, 0.8));
  if (late) { const undo = opts.street?.barriers(ctx); buildBarriers(ctx, trimmed); undo?.(); }
  opts.dress?.(ctx);
  holdForLeap(ctx);
  if (waterOn()) placePontoons(ctx);
  const footprints = [...ctx.taken, ...ctx.marks];
  holdForBranches(ctx);
  let baking = false, go = () => {};
  const gate = opts.holdBake ? new Promise<void>((r) => { go = r; }) : null;
  const addFixtures = (list: BakeFixture[]) => {
    if (baking || !ctx.hero) return false;
    const v = (p: Vec3 | V3): V3 => (Array.isArray(p) ? [p[0], p[1], p[2]] : [p.x, p.y, p.z]);
    for (const f of list) {
      const p = v(f.position), aim = f.target ?? f.to, to = aim ? v(aim) : ([p[0] + 0.3, p[1] - 6, p[2]] as V3);
      ctx.fixtures.push({ p, to, lux: f.lux ?? 1.5, r: Math.max(2, f.range ?? 24), cone: f.cone ?? 1.3, c: f.color === undefined ? theme.light : new THREE.Color(f.color).getHex() });
    }
    return true;
  };
  addFixtures([...(meta.fixtures ?? []), ...(opts.fixtures ?? [])]);

  const field = lightField(ctx);
  const group = new THREE.Group(); group.name = `trackside:${track.id}`;
  group.userData.noReflection = true;
  const layers: Record<string, THREE.Object3D[]> = {};
  const hidden = new Set<string>();
  const chunks: { mesh: THREE.Mesh; layer: string; box: THREE.Box3; far: number; tris: number }[] = [];
  const stats: TracksideStats = { chunks: ctx.chunks.size, meshes: 0, triangles: 0, crowd: 0, lights: ctx.lights.length, visibleMeshes: 0, visibleTriangles: 0, placed: ctx.placed };
  const shadows = opts.castShadows ?? true;
  const addTo = (layer: string, o: THREE.Object3D) => { (layers[layer] ??= []).push(o); group.add(o); };

  const bake = (g: Geo) => {
    const P = g.pos.a, N = g.nrm.a, Lt = g.lit.a;
    for (let i = 0; i < g.count; i++) Lt[i * 2] = field(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!);
  };
  const hero = ctx.hero;
  // A short stretch bakes at once; a whole route bakes in slices while the scans load.
  let baked: Bake | undefined = hero && !hero.whole ? bakeStretch(ctx, hero) : undefined;
  if (baked) baking = true;
  let pending = hero?.whole ? bakeSteps(ctx, hero) : null;
  // Which span each road vertex belongs to.
  const spanOf = new Map<Geo, Int16Array>();
  if (hero?.whole) for (const r of ctx.roadSpans) {
    const k = hero.spans.findIndex((sp) => sp.path === r.path);
    if (k < 0) continue;
    let m = spanOf.get(r.g); if (!m) spanOf.set(r.g, (m = new Int16Array(r.g.count).fill(-1)));
    m.fill(k, r.a, r.b);
  }
  const scanMeshes: { mesh: THREE.Mesh; road: boolean }[] = [], wearMeshes: THREE.Mesh[] = [];
  const inScan = (name: string, g: Geo) => {
    const st = hero!, pi = ctx.paths[0]!;
    if (st.whole) {
      if (name !== 'road') return () => true;
      const m = spanOf.get(g);
      return (_x: number, _y: number, _z: number, v: number) => { const id = g.m4.a[v * 4 + 1]!; return !!m && m[v]! >= 0 && (!!st.local || id <= 2 || id === 9); };
    }
    if (name === 'road') return (x: number, y: number, z: number, v: number) => {
      const id = g.m4.a[v * 4 + 1]!, s = g.uv.a[v * 2 + 1]!, d = g.uv.a[v * 2]!;
      if (g.m4.a[v * 4]! < 0.5 || (id > 2 && id !== 9) || Math.abs(d) > st.half) return false;
      // Only the main path's own surface maps onto the bake.
      const p = ctx.pt(pi, s, d);
      if (Math.hypot(p[0] - g.pos.a[v * 3]!, p[2] - g.pos.a[v * 3 + 2]!) > 0.5) return false;
      const q = ctx.frameAt(pi, s), f = -(x - q.pos.x) * Math.sin(q.heading) - (z - q.pos.z) * Math.cos(q.heading);
      return along(ctx, st, s + f) >= 0;
    };
    return (x: number, y: number, z: number) => ctx.near(x, z, 40, (q) => q.path === 0 && Math.abs(q.pos.y - y) < 30 && along(ctx, st, q.s) >= 0 && Math.abs(lateral(q, [x, y, z])) < 40 && Math.abs(-(x - q.pos.x) * Math.sin(q.heading) - (z - q.pos.z) * Math.cos(q.heading)) <= pi.p.spacing);
  };
  const emit = (ci: number, name: keyof typeof LAYERS, g: Geo, scan: boolean) => {
    const def = LAYERS[name];
    const geo = g.build();
    const mesh = new THREE.Mesh(geo, mats[def.mat]);
    mesh.name = `trackside-${name}-${ci}${scan ? '-scan' : ''}`; mesh.castShadow = shadows && def.cast; mesh.receiveShadow = def.recv; mesh.renderOrder = def.order;
    mesh.matrixAutoUpdate = false;
    if (scan) scanMeshes.push({ mesh, road: name === 'road' });
    // Unlit contact shade stays part of the decal layer for callers.
    const layer = name === 'shade' || name === 'wear' ? 'decal' : name;
    if (name === 'wear') { wearMeshes.push(mesh); mesh.userData.bake = { exclude: true }; }
    addTo(layer, mesh);
    chunks.push({ mesh, layer, box: geo.boundingBox!, far: name === 'wear' ? -1 : def.far, tris: g.triangles });
    stats.meshes++; stats.triangles += g.triangles;
  };
  const fieldOff = kitRoute(ctx);
  const scanParts = new Map<keyof typeof LAYERS, Geo>();
  for (const [ci, c] of ctx.chunks) for (const [name, g] of Object.entries(c) as [keyof typeof LAYERS, Geo][]) {
    if (!g.idx.length) continue;
    if (name !== 'fx' && name !== 'shade' && name !== 'wear') bake(g);
    if (name === 'road' && ctx.pools.length) {
      // Road ext.w: 1 in the gaps between masts, 2 at the centre of a pool.
      const P = g.pos.a, X = g.e4.a;
      for (let i = 0; i < g.count; i++) {
        let best = 0;
        for (const { p: c, r, k } of ctx.pools) {
          const d2 = (c[0] - P[i * 3]!) ** 2 + (c[2] - P[i * 3 + 2]!) ** 2;
          if (d2 < 900 && Math.abs(c[1] - P[i * 3 + 1]!) < 6) best = Math.max(best, k * Math.exp(-d2 / (r * r)));
        }
        X[i * 4 + 3] = 1 + best;
      }
    }
    const sm = spanOf.get(g);
    if (sm) for (let i = 0; i < g.count; i++) if (sm[i]! > 0) g.e4.a[i * 4 + 3]! += 4 * (hero!.spans[sm[i]!]!.t0 / 6);
    if (hero?.whole && (name === 'solid' || name === 'detail' || name === 'feature')) { emit(ci, name, g, true); continue; }
    if (hero && (name === 'road' || name === 'solid' || name === 'detail' || name === 'feature')) {
      // One batch per layer for the whole stretch.
      const part = scanParts.get(name) ?? new Geo();
      scanParts.set(name, g.split(inScan(name, g), part));
    }
    if (g.idx.length) emit(ci, name, g, false);
  }
  for (const [name, g] of scanParts) if (g.idx.length) emit(-1, name, g, true);
  const tier = ctx.tier;
  const reach = [0, 80, 130, 180][tier]!;
  const lods = hero ? new LodStream(ctx, addTo, (l, o) => { o.removeFromParent(); const list = layers[l]!; list.splice(list.indexOf(o), 1); }, bake, mats.solid, mats.fence, shadows, reach, [0, 65000, 200000, 400000][tier]!) : null;
  if (lods) { stats.triangles += lods.farTris; stats.meshes += lods.count; }
  ctx.chunks.clear();
  if (dressingSave()) { ctx.roadSpans.length = 0; spanOf.clear(); scanParts.clear(); }

  let crowd: Crowd | null = null;
  const ownCrowd = (v: boolean) => {
    if (v && !crowd && ctx.crowd.length) {
      crowd = new Crowd(ctx.crowd, mats.crowd, (p: V3) => field(p[0], p[1], p[2], 0, 1, 0), theme.cloth, Math.round(120 * ctx.q), Math.round(1400 * ctx.q), 320);
      addTo('crowd', crowd.group);
    } else if (!v && crowd) { crowd.group.removeFromParent(); crowd.dispose(); crowd = null; delete layers.crowd; }
    stats.crowd = crowd ? ctx.crowd.length : 0;
  };
  ownCrowd(opts.drawCrowd !== false);

  const moving = movers.map((m) => {
    const p = m.h.pos, l = Math.max(0.5, field(p.x, p.y + 1, p.z, 0, 1, 0));
    for (let i = 0; i < m.geo.count; i++) m.geo.lit.a[i * 2] = l;
    const mesh = new THREE.Mesh(m.geo.build(), mats.solid);
    mesh.position.set(p.x, p.y, p.z); mesh.rotation.y = m.heading; mesh.castShadow = shadows;
    addTo('feature', mesh);
    return { h: m.h, mesh, boat: m.boat, out: { x: p.x, y: p.y, z: p.z } };
  });

  const release = opts.host?.addLights && ctx.lights.length ? opts.host.addLights(ctx.lights, !!hero) : null;
  const fillGain = (opts.fillGain ?? (release && opts.host?.realLights !== false ? (theme.lux ? 0.3 : 0.5) * (opts.host?.fillScale ?? 1) : 1)) * theme.fill;
  const U = mats.shared, fillCol = new THREE.Color(theme.light);
  U.uGlow.value = opts.glowGain ?? 1;
  const env = { night: opts.night ?? nightAt(track.timeOfDay), exposure: opts.exposure ?? 1, wetness: opts.wetness ?? 0 };
  const setEnvironment = (e: EnvInput) => {
    if (e.night !== undefined) env.night = clamp(e.night, 0, 1);
    if (e.exposure !== undefined && e.exposure > 0) env.exposure = e.exposure;
    if (e.wetness !== undefined) env.wetness = clamp(e.wetness, 0, 1);
    U.uNight.value = env.night; U.uInv.value = 1 / env.exposure;
    U.uWet.value = opts.host?.ownsWetness ? 0 : env.wetness;
    U.uFill.value.copy(fillCol).multiplyScalar((1.35 * env.night * fillGain) / env.exposure);
  };
  setEnvironment(opts.host?.env?.() ?? {});

  let clock = 0, disposed = false;
  const ahead = new THREE.Vector3();
  let looking = false;
  const cam = new THREE.Vector3(), cullRange = opts.drawDistance ?? 1;
  const first = track.paths[0]!.samples[0]!.pos;
  cam.set(first.x, first.y, first.z);
  const cull = () => {
    stats.visibleMeshes = 0; stats.visibleTriangles = 0;
    for (const c of chunks) {
      c.mesh.visible = !hidden.has(c.layer) && c.box.distanceToPoint(cam) < c.far * cullRange;
      if (c.mesh.visible) { stats.visibleMeshes++; stats.visibleTriangles += c.tris; }
    }
    if (lods) {
      lods.update(cam, hidden, cullRange, !!opts.streamNow, looking ? ahead : undefined, tier === 1 ? 185000 - stats.visibleTriangles - lods.farTris : Infinity);
      stats.visibleMeshes += lods.meshes; stats.visibleTriangles += lods.tris;
      if (stats.scan) stats.scan.nearTriangles = lods.resident;
    }
    if (crowd) { crowd.update(cam, cullRange); crowd.group.visible = !hidden.has('crowd'); if (crowd.group.visible) { stats.visibleTriangles += crowd.tris; stats.visibleMeshes += crowd.group.children.filter((m) => m.visible).length; } }
  };
  cull();

  let scanFree: (() => void) | null = null, ready: Promise<void> | undefined;
  // A hidden material is neither drawn nor precompiled.
  let held: THREE.Material[] = [];
  const showFallback = () => { for (const m of held) m.visible = true; held = []; };
  if (hero) {
    const info: NonNullable<TracksideStats['scan']> = { state: 'loading', s0: hero.s0, length: hero.len, bakeMs: Math.round(baked?.ms ?? 0), decals: baked?.decals.length ?? 0, nearTriangles: lods!.resident, downloadBytes: 0, gpuBytes: 0 };
    stats.scan = info;
    // The route shows the procedural look if the scans are missing, and before they arrive unless `holdFallback` holds it.
    if (opts.holdFallback && hero.whole && opts.host?.loadTexture && opts.host.loadJson) {
      const swapped = new Set(scanMeshes.map((s) => s.mesh)), rest = chunks.filter((c) => !swapped.has(c.mesh)).map((c) => c.mesh);
      const stays = new Set<unknown>(rest.map((m) => m.material));
      if (moving.length) stays.add(mats.solid);
      held = [mats.road, mats.solid].filter((m) => !stays.has(m));
      for (const m of held) m.visible = false;
    }
    ready = loadScans(opts.host).then(async (sc) => {
      if (disposed) return;
      if (!sc) { if (dressingSave()) pending = null; info.state = 'missing'; showFallback(); return; }
      if (pending) {
        if (gate) { await gate; if (disposed) return; }
        baking = true;
        const b = await bakeSliced(pending, opts.streamNow ? 200 : 6, () => disposed);
        if (dressingSave()) pending = null;
        if (!b || disposed) return;
        baked = b; info.bakeMs = Math.round(b.ms); info.decals = b.decals.length;
      }
      const lean = tier <= 1 && opts.lean !== false;
      const ids = new Set<number>();
      if (lean) for (const { mesh, road } of scanMeshes) if (road) { const A = mesh.geometry.attributes.aMat!.array; for (let i = 1; i < A.length; i += 4) ids.add(Math.floor(A[i]! + 0.5)); }
      const tex = bakeTextures(baked!, ctx.paths[0]!.p.closed ? ctx.paths[0]!.p.length : 0);
      dropBakeMaps(baked);
      // Hosts that keep drawing their own lights would otherwise light the road twice.
      const sm = buildScanMaterials(U, sc, tex.uniforms, opts.host, release && opts.host?.realLights !== false && !opts.host?.bakedLight ? 0 : 1,
        { lean: lean ? { ids } : undefined, lib: !!sc.shared, local: !!hero.local, garden: !!hero.local && theme.id === 'garden', high: tier >= 2, ultra: tier >= 3, warm: theme.id === 'skyline', wear: wearMeshes.length > 0, spill: hero.local ? opts.host?.spill : undefined, spillClock: opts.host?.spillClock });
      if (sm.wear) for (const c of chunks) if (wearMeshes.includes(c.mesh)) { c.mesh.material = sm.wear; c.far = LAYERS.wear.far; }
      cull();
      for (const { mesh, road } of scanMeshes) mesh.material = road ? sm.road : sm.solid;
      lods!.setMaterial(sm.solid);
      showFallback();
      scanFree = () => { tex.dispose(); sm.dispose(); sm.road.dispose(); sm.solid.dispose(); sm.wear?.dispose(); };
      Object.assign(info, { state: 'on', downloadBytes: sc.bytes, gpuBytes: Math.round(sc.gpuBytes + tex.gpuBytes) });
    }).catch((e) => { showFallback(); throw e; });
  }

  return {
    group, theme: themeId, stats, ready, get bake() { return baked; }, lights: ctx.lights, spectators: ctx.spectators, groundCuts: ctx.cuts, deckCover: ctx.cover, clearings: ctx.clearings, edgeCover: ctx.edgeCover, planting: ctx.planting, site: opts.site, canPlace: opts.canPlace, footprints, isFree: (x, y, z, r) => ctx.free(x, y, z, r) && !ctx.marks.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + r), addFixtures, startBake: () => go(), showFallback, layers,
    cut(k) {
      const undo = [lods?.cut(k)];
      for (const c of chunks) if (k.layers.includes(c.layer)) {
        const r = cutTriangles(c.mesh.geometry, k);
        if (r) { undo.push(r.undo); k.taken?.(c.mesh.geometry, r.gone); }
      }
      return () => { if (!disposed) undo.reverse().forEach((f) => f?.()); };
    },
    update(dt, camera, time, simTime) {
      if (disposed) return;
      clock = time ?? clock + dt;
      U.uTime.value = clock;
      if (opts.host?.env) setEnvironment(opts.host.env());
      if (camera) {
        const c = camera as THREE.Camera;
        looking = !!c.isCamera;
        if (looking) c.getWorldDirection(ahead);
        if (c.isCamera) { if (c.parent && !(c.parent as THREE.Scene).isScene) c.getWorldPosition(cam); else cam.copy(c.position); } else cam.set((camera as Vec3).x, (camera as Vec3).y, (camera as Vec3).z);
      }
      cull();
      const st = simTime ?? clock;
      for (const m of moving) {
        let vis: boolean | void = true;
        if (opts.hazardPose) vis = opts.hazardPose(m.h, st, m.out);
        else if (live) Object.assign(m.out, live.hazardAt(m.h, st));
        else {
          const mo = m.h.motion!, w = Math.sin((st / mo.period + mo.phase) * 2 * Math.PI);
          [m.out.x, m.out.y, m.out.z] = ctx.pt(ctx.path(m.h.path), m.h.s + w * mo.travel, m.h.offset + w * mo.sweep);
        }
        m.mesh.visible = vis !== false && !hidden.has('feature');
        m.mesh.position.set(m.out.x, m.out.y, m.out.z);
        if (m.boat) sail(m.boat, m.mesh, (layers.decal?.find((o) => o.name.startsWith('trackside-decal')) as THREE.Mesh | undefined)?.geometry, m.out, st);
      }
    },
    setEnvironment,
    setStartLights(s) { U.uStart.value = s === 'go' ? -1 : s === 'off' ? 0 : clamp(s, 0, 5); },
    setCheer(l) { U.uCheer.value = clamp(l, 0, 1); },
    setLayerVisible(layer, v) { if (v) hidden.delete(layer); else hidden.add(layer); cull(); },
    isLayerVisible: (l) => !hidden.has(l),
    setOwnCrowd(v) { if (!disposed) { ownCrowd(v); cull(); } },
    dispose() {
      if (disposed) return;
      disposed = true; go();
      if (dressingSave()) pending = null;
      release?.(); scanFree?.(); fieldOff();
      group.removeFromParent();
      for (const c of chunks) c.mesh.geometry.dispose();
      lods?.dispose();
      for (const m of moving) m.mesh.geometry.dispose();
      crowd?.dispose();
      for (const [k, m] of Object.entries(mats)) if (k !== 'shared') (m as THREE.Material).dispose();
      atlas.texture.dispose(); noise.dispose();
    },
  };
}
