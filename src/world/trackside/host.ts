// The single bridge to the engine and the render team. Everything here degrades gracefully:
// without the render service the kit relies on its baked fill light and adds no scene lights.
import { wrap } from '../../core/wrap';
import * as THREE from 'three';
import { isExcluded } from '../../core/masks';
import type { MaterialOpts, WorldContext } from '../../core/world-types';
import { budgetTier } from '../../perf/budgets';
import { applyRenderHooks, PBR_HOSTS, pbrActive, pbrGlsl, pbrSettled, pbrStats, pbrUniforms } from '../../render/materials';
import { bindSharedUniforms, extendMaterial, fogGlsl, registeredLights, slotIndex, type LocalLightDesc } from '../../render/lighting/shared';
import { resolveLight } from '../../render/lighting/city/presets';
import type { RenderService } from '../../render/lighting/render.system';
import { available } from '../../render/lighting/systems';
import { CITY_DIRECT } from '../../render/lighting/city/glsl';
import { STATIC_BASE } from '../../render/lighting/city/layout';
import type { CityLightSystem } from '../../render/lighting/city';
import { FilteredGrid, MOVE_DECL, type GridState, directMoving, filteredOthers, leanable, setMoving } from './leanlight';
import type { Track } from '../../sim/track';
import { currentGeoData, sharedGeoData, type GeoData } from '../data';
import { addClearance, plantLine, trunksNear, type Trunk } from '../vegetation/api';
import { loadSite } from './city';
import { buildPaintMask, paintMaskBody, paintMaskPars, type CoverQuad } from './paintmask';
import type { Vec3 } from './contract';
import type { Planting, Clearing, GroundCut, OutsideLight, SpillSource, MaterialRole, SiteInfo, SpectatorArea, TracksideHost, TracksideLight, TracksideOptions } from './types';

/** Capability flags a future render service may publish. */
interface RenderCaps { hasCityLights?: boolean; hasWetSurface?: boolean }
interface CrowdHandleLike { release(): void; setVisible?(on: boolean): void }
interface CrowdsLike { place?(g: object): CrowdHandleLike | undefined }

const HOOKS: Record<MaterialRole, { wetness: number; porosity: number; macro: number }> = {
  surface: { wetness: 1, porosity: 0.6, macro: 0.4 },
  overlay: { wetness: 0.5, porosity: 0.3, macro: 0 },
  decal: { wetness: 0.5, porosity: 0.2, macro: 0 },
  solid: { wetness: 0.6, porosity: 0.4, macro: 0.3 },
  sign: { wetness: 0.3, porosity: 0.1, macro: 0 },
  fence: { wetness: 0.2, porosity: 0, macro: 0 },
  crowd: { wetness: 0.3, porosity: 0.5, macro: 0 },
  fx: { wetness: 0, porosity: 0, macro: 0 },
};

/**
 * Decals and fences skip the per-pixel city-light loop and read the renderer's baked pool map once.
 * Without that map they fall back to the kit's own baked fill.
 */
function cheapLight(m: THREE.Material): THREE.Material {
  return extendMaterial(m, {
    id: 'trackside-cheap-light', order: 60,
    apply: (s) => {
      s.fragmentShader = '#define SR_NO_DIRECT\n' + s.fragmentShader.replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
#if defined(SR_LIT) && defined(SR_CITY)
if (srBound && SRC_FAR.w > 0.0) {
  vec4 tsPool = srCityFar(srWorld.xz + srWorldN.xz * 3.0);
  float tsRecv = srCityRecv(tsPool.a, srWorld.y, srWorldN) * (1.0 - srIndoorMix);
  reflectedLight.directDiffuse += tsPool.rgb * tsRecv * (1.0 + SRC_MISC.y) * material.diffuseContribution * RECIPROCAL_PI;
}
#elif defined(SR_LIT)
reflectedLight.directDiffuse += uFill * (2.0 * vLit.x) * material.diffuseContribution * RECIPROCAL_PI;
#endif`);
    },
  });
}

const PROF = 'if (q >= 1.0) continue;';
const FARW = 'accD += p.rgb * rc;';
/** Baked lights sit on a marked 1/64 m grid so the shader can tell them from other lights. */
const mark = (v: number) => (Math.round(v * 16) * 4 + 1) / 64;
/** The host's light loop without the kit's own baked lights. Street, shop and moving lights stay. */
const OTHERS = CITY_DIRECT.includes(PROF) && CITY_DIRECT.includes(FARW) ? CITY_DIRECT
  .replace(PROF, `${PROF}\n      if (idf >= ${STATIC_BASE}.0 && all(equal(mod(A.xz * 64.0, 4.0), vec2(1.0)))) continue;`)
  // The distant pool map mixes in the kit's own lights, so take only part of it.
  .replace(FARW, 'accD += p.rgb * rc * 0.4;')
  // Below high, static city lights add diffuse only.
  .replace('vec3 E = rad * NoL;', `vec3 E = rad * NoL;
      #ifndef TS_HIGH
        if (idf >= ${STATIC_BASE}.0) { accD += E * 0.96; continue; }
      #endif`) : null;
// Outside the night circuit the bake carries every source, so only moving lights are added.
const FETCH = /int id = int\(idf\) \* \d+;/.exec(CITY_DIRECT)?.[0] ?? PROF;
const MOVING = CITY_DIRECT.includes(PROF) && CITY_DIRECT.includes(FARW) ? CITY_DIRECT
  // Static lights are passed over before their data is fetched.
  .replace(FETCH, (a) => `if (idf >= ${STATIC_BASE}.0) continue;\n        ${a}`)
  .replace('if (SRC_MISC.x > 0.5) {', 'if (false) {')
  .replace(FARW, '') : null;


const cityHooked = () => !!OTHERS && THREE.ShaderChunk.lights_fragment_begin.includes(CITY_DIRECT);

// Below high, props take diffuse light only from static fittings.
const LEAN = CITY_DIRECT.includes('vec3 E = rad * NoL;') ? CITY_DIRECT.replace('vec3 E = rad * NoL;', `vec3 E = rad * NoL;
        if (idf >= ${STATIC_BASE}.0) { accD += E * 0.96; continue; }`) : null;
function leanLight(m: THREE.Material) {
  extendMaterial(m, {
    id: 'trackside-lean-light', order: 60,
    apply: (s) => {
      const chunk = THREE.ShaderChunk.lights_fragment_begin.replace(CITY_DIRECT, () => LEAN!);
      s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', () => chunk);
    },
  });
}

const OVER = 'if (SRC_MISC.x > 0.5) {';
/** MOVING behind a uniform, so a pre-lit material and a fully lit one share a program. */
const SWITCHED = MOVING && CITY_DIRECT.includes(OVER) ? CITY_DIRECT
  .replace(FETCH, (a) => `if (uTsMoving && idf >= ${STATIC_BASE}.0) continue;\n        ${a}`)
  .replace(OVER, 'if (!uTsMoving && SRC_MISC.x > 0.5) {')
  .replace(FARW, `if (!uTsMoving) ${FARW}`) : null;

/** A pre-lit surface skips its own baked lights in the per-pixel light loop. */
function dynamicOnly(m: THREE.Material, all = false, on?: boolean) {
  if (all && on !== undefined && SWITCHED) {
    extendMaterial(m, {
      id: 'trackside-switched-light', order: 60, uniforms: { uTsMoving: { value: on } },
      apply: (s) => {
        const chunk = THREE.ShaderChunk.lights_fragment_begin.replace(CITY_DIRECT, () => SWITCHED);
        s.fragmentShader = 'uniform bool uTsMoving;\n' + s.fragmentShader.replace('#include <lights_fragment_begin>', () => chunk);
      },
    });
    return;
  }
  if (on === false) return;
  extendMaterial(m, {
    id: all ? 'trackside-moving-light' : 'trackside-other-light', order: 60,
    apply: (s) => {
      // Swap the loop inside the chunk: opting out with SR_NO_DIRECT would drop its declarations too.
      const chunk = THREE.ShaderChunk.lights_fragment_begin.replace(CITY_DIRECT, () => (all ? MOVING! : OTHERS!));
      s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', () => chunk);
    },
  });
}

function leanRoadLight(r: RenderService, m: THREE.Material, all: boolean, spare: boolean): () => void {
  const city = r.pipeline?.systems?.find((x) => x.name === 'citylight') as CityLightSystem | undefined;
  const src = (bindSharedUniforms({} as Record<string, THREE.IUniform>).srCityData?.value ?? null) as THREE.DataTexture | null;
  if (!city?.stats || !src || !leanable || (!all && !spare)) return () => {};
  const from = all ? MOVING! : OTHERS!, to = all ? directMoving(from) : filteredOthers(from);
  const wR = wrap(m, 'onBeforeRender'), prev = wR.below;
  let sync: () => void, free = () => {}, uniforms: Record<string, THREE.IUniform>;
  if (all) {
    const count = { value: -1 }, box = { value: new THREE.Vector4(-1e9, -1e9, 1e9, 1e9) };
    uniforms = { uTsMove: count, uTsBox: box };
    sync = () => setMoving(src.image.data as Float32Array, city.stats().movingActive, count, box.value);
  } else {
    const grid = new FilteredGrid(), env = bindSharedUniforms({} as Record<string, THREE.IUniform>).srEnv!.value as Float32Array, o = slotIndex('city', 0) * 4;
    const st: GridState = { x0: 0, z0: 0, inv: 0, active: 0, moving: 0, stamp: 0 };
    uniforms = { uTsGrid: { value: grid.tex } };
    sync = () => {
      const c = city.stats();
      st.x0 = env[o]!; st.z0 = env[o + 1]!; st.inv = env[o + 2]!; st.active = c.active; st.moving = c.movingActive; st.stamp = c.rebuildMs;
      grid.sync(src, st);
    };
    free = () => grid.dispose();
  }
  extendMaterial(m, {
    id: all ? 'trackside-direct-light' : 'trackside-grid-light', order: 61, uniforms,
    apply: (s) => { if (s.fragmentShader.includes(from)) s.fragmentShader = `${all ? MOVE_DECL : 'uniform highp sampler2D uTsGrid;'}\n${s.fragmentShader.replace(from, () => to)}`; },
  });
  sync();
  const hook: THREE.Material['onBeforeRender'] = function (this: THREE.Material, ...a) { sync(); prev.apply(this, a); };
  wR.set(hook);
  return () => { wR.off(); free(); };
}

/** Static lights of other systems, resolved to the renderer's units. */
function outsideLights(own: Set<readonly LocalLightDesc[]>): OutsideLight[] {
  const out: OutsideLight[] = [], c = new THREE.Color();
  for (const b of registeredLights().batches) {
    if (own.has(b)) continue;
    for (const d of b) {
      if (d.preset !== 'neon' && d.preset !== 'flood' && d.preset !== 'street') continue;
      const l = resolveLight(d);
      if (l.always || l.intensity <= 0) continue;
      out.push({ position: { x: l.x, y: l.y, z: l.z }, color: c.setRGB(l.r, l.g, l.b).getHex(), intensity: l.intensity, range: l.range });
    }
  }
  return out;
}

/** Lit canopies of the Supertree Grove, for routes that pass near them. */
export async function groveSpill(ctx: WorldContext, track: Track): Promise<Pick<TracksideHost, 'spill' | 'spillClock'>> {
  if (!ctx.world.meta.has('supertrees')) return {};
  const { ORIGIN, SITES } = await import('../landmarks/supertrees/sites');
  const spill: SpillSource[] = [];
  SITES.forEach((s, index) => {
    const x = s.x + ORIGIN[0], z = s.z + ORIGIN[2];
    if (track.data.paths.some((p) => p.samples.some((q, i) => i % 8 === 0 && Math.hypot(q.pos.x - x, q.pos.z - z) < s.h * 3.6))) spill.push({ x, z, height: s.h, index });
  });
  if (!spill.length) return {};
  const { landmarkUniforms } = await import('../landmarks/_kit/material');
  return { spill, spillClock: landmarkUniforms.uLmTime };
}

export const hasPlanting = (ctx: WorldContext) => !!ctx.services.get('vegetation');
export function plantHedges(list: Planting[]): () => void {
  const hs = list.map((p, i) => plantLine(p.species, p.points, { flip: p.flip, seed: i + 1 }));
  return () => hs.forEach((h) => h.remove());
}

/** Keep city trees out of fences and stands. */
export function clearTrees(list: Clearing[]): () => void {
  const hs = list.map((c) => addClearance({ ...c, affects: 'trees', margin: 0.1 }));
  return () => hs.forEach((h) => h.remove());
}

export function hostFor(ctx: WorldContext): TracksideHost {
  const r = ctx.services.get<RenderService & RenderCaps>('render');
  const e = ctx.env;
  // Circuit lights come on a little before full night.
  const dusk = (y: number) => Math.min(1, Math.max(0, (0.2 - y) / 0.2));
  if (!r) return { env: () => ({ night: Math.max(e.night, dusk(e.sunDir.y)), exposure: Number(e.exposure) || 1, wetness: e.wetness }) };

  const built = available(), skip = (ctx.params.raw.get('rskip') ?? '').split(',');
  const cityLights = r.hasCityLights ?? (built.has('createCityLightSystem') && !skip.includes('CityLight'));
  const wetSurface = r.hasWetSurface ?? (built.has('createWeatherSystem') && !skip.includes('Weather'));
  const ext = ctx.materials.extend?.bind(ctx.materials);
  const fog = fogGlsl();
  const own = new Set<readonly LocalLightDesc[]>();
  return {
    // The shared hooks only forward masks; until a weather surface consumes them the kit wets itself.
    ownsWetness: wetSurface,
    realLights: cityLights,
    fillScale: r.lookTuning?.bakedFill ?? 1,
    addLights: (ls: TracksideLight[], baked) => {
      const list = ls.map(({ intensity: i, ...l }): LocalLightDesc => {
        const d: LocalLightDesc = l.direction ? { ...l, intensity: i, ...(baked ? { ownerBaked: true, position: { x: mark(l.position.x), y: l.position.y, z: mark(l.position.z) } } : {}) } : l;
        return r.lookTuning?.trackLight?.(d, i) ?? d;
      });
      own.add(list);
      const off = r.addLights(list);
      return () => { own.delete(list); off(); };
    },
    outsideLights: () => outsideLights(own),
    env: () => ({ night: Math.max(r.env.night, dusk(r.env.sunDir.y)), exposure: r.env.baseExposure, wetness: r.env.wetness }),
    extendMaterial: (m: THREE.Material, role) => {
      const out = ext ? ext(m, { role: `trackside:${role}`, wettable: HOOKS[role].wetness, porosity: HOOKS[role].porosity, macro: HOOKS[role].macro } as MaterialOpts) : applyRenderHooks(m as THREE.MeshStandardMaterial, HOOKS[role]);
      return cityLights && (role === 'decal' || role === 'fence') ? cheapLight(out) : out;
    },
    bakedLight: cityLights && cityHooked() ? dynamicOnly : undefined,
    leanRoadLight: cityLights && cityHooked() && (tierOf(ctx.quality) === 'medium' || tierOf(ctx.quality) === 'low') ? (m, all, spare) => leanRoadLight(r, m, all, spare) : undefined,
    lateShader: (m, id, f) => { extendMaterial(m, { id, order: 2000, apply: (s) => { s.fragmentShader = f(s.fragmentShader, s.uniforms); } }); },
    leanLight: cityLights && cityHooked() && LEAN && (tierOf(ctx.quality) === 'medium' || tierOf(ctx.quality) === 'low') ? leanLight : undefined,
    loadTexture: (p, srgb, repeat) => ctx.assets.tryLoad(ctx.assets.texture(p, { srgb, repeat })),
    loadJson: <T>(p: string) => ctx.assets.tryLoad<T>(ctx.assets.json(p)),
    pbr: pbrActive() && PBR_HOSTS.trackside ? { glsl: pbrGlsl, uniforms: pbrUniforms, ready: () => pbrSettled().then(() => pbrStats.state === 'low' || pbrStats.state === 'high', () => false) } : undefined,
    bindUniforms: (u) => { r.bindSharedUniforms(u); },
    fxFog: fog.includes('srFogTransmittance') ? { glsl: fog, expr: '(srBound ? srFogTransmittance(vW) : 1.0)' } : undefined,
  };
}

/** The perf budget tier. `cinematic` runs as ultra. */
function tierOf(q: WorldContext['quality']): NonNullable<TracksideOptions['quality']> {
  const t = budgetTier(q);
  return t === 'cinematic' ? 'ultra' : t;
}

/** Options derived from the world context. */
export function engineOptions(ctx: WorldContext, inCity: boolean, fallbackGround: number): TracksideOptions {
  const q = ctx.quality;
  const masks = inCity
    // Landmark footprints, plus any mask aimed at 'trackside'.
    ? ctx.exclusions.all().filter((m) => m.appliesTo.includes('trackside') || (ctx.world.meta.has(m.owner) && m.appliesTo.includes('props')))
    : [];
  // The 'roads' service can exist with nothing drawn. The streamer lists only layers it actually started.
  const drawn: string[] = (inCity && ctx.streamer?.stats().layers) || [];
  const roads = drawn.some((id) => id === 'roads' || id.startsWith('roads-') || id.startsWith('roads:'));
  return {
    quality: tierOf(q),
    crowdDensity: q.density.crowds, propDensity: q.density.props,
    drawDistance: Math.max(0.75, q.distanceScale), castShadows: q.shadows,
    groundHeight: inCity ? (x, z) => ctx.world.groundHeight(x, z) : () => fallbackGround,
    canPlace: masks.length ? (x, z, r) => !(isExcluded(masks, x, z) || (r > 2 && (isExcluded(masks, x + r, z) || isExcluded(masks, x - r, z) || isExcluded(masks, x, z + r) || isExcluded(masks, x, z - r)))) : undefined,
    supportRaisedRoads: inCity ? undefined : true,
    inCity,
    roadOverlay: roads ? 'markings' : undefined,
    host: hostFor(ctx),
  };
}

interface RoadsLike { surfaceAt?(x: number, z: number, y?: number): { y: number; grade?: string } | null }

/** Reader for the decks the roads layer builds. */
export function cityDecks(ctx: WorldContext): SiteInfo['deckAt'] {
  const roads = ctx.world.services.get('roads') as RoadsLike | undefined;
  if (typeof roads?.surfaceAt !== 'function') return undefined;
  return (x, z, y) => {
    const h = roads.surfaceAt!(x, z, y);
    return h && (h.grade === 'elevated' || h.grade === 'ramp') && Math.abs(h.y - y) < 3 ? h.y : null;
  };
}

/** Building footprints, water and bridges around the track. Undefined when the city data is unavailable. */
export async function citySite(ctx: WorldContext, track: Track): Promise<SiteInfo | undefined> {
  try {
    let geo = (ctx.world.services.get('geo') as GeoData | undefined) ?? currentGeoData();
    if (!geo && ctx.city.manifest) geo = await sharedGeoData();
    return geo ? await loadSite(geo, track) : undefined;
  } catch (err) {
    console.warn('trackside: city data unavailable', err);
    return undefined;
  }
}

export interface CrowdHandover { release(): void; setVisible(on: boolean): void; /** Move spectators near this point clear of tree trunks that have streamed in. */ tend?(x: number, z: number): void; /** Withdraw the groups that match. */ drop?(match: (a: SpectatorArea) => boolean): void }

/** Hand spectator placement to the crowds service. Returns null when it is unavailable or refuses. */
export function handOverCrowd(ctx: WorldContext, areas: SpectatorArea[], maxPerGroup = 400): (() => void) | null {
  return crowdHandover(ctx, areas, maxPerGroup)?.release ?? null;
}

type Spot = { pos: Vec3; heading: number; pose: string; seatHeight?: number };

export function crowdHandover(ctx: WorldContext, areas: SpectatorArea[], maxPerGroup = 400): CrowdHandover | null {
  const svc = ctx.services.get<CrowdsLike>('crowds');
  if (!svc?.place) return null;
  const groups: { a: SpectatorArea; spots: Spot[]; h: CrowdHandleLike | null; c: Vec3; r: number; seen: number }[] = [];
  const release = () => { for (const g of groups.splice(0)) g.h?.release(); };
  let visible = true;
  const put = (a: SpectatorArea, spots: Spot[]) => {
    const marshal = a.kind === 'marshal';
    return svc.place!({ id: `tracks:${a.id}`, owner: 'tracks', count: spots.length, style: marshal ? 'staff' : 'spectator', fixedCount: marshal, inRaces: true, radius: a.kind === 'stand' ? 300 : 180, spots });
  };
  try {
    for (const a of areas) {
      const total = a.rows.reduce((n, r) => n + r.count, 0), k = Math.min(1, maxPerGroup / Math.max(1, total));
      const spots: Spot[] = [];
      let acc = 0;
      for (const r of a.rows) {
        const p = r.points[0]!, q = r.points[r.points.length - 1]!;
        const pose = (i: number) => (r.pose === 'stand' ? (i % 3 ? 'cheer' : 'clap') : r.pose === 'sit' && i % 5 === 2 ? 'cheer' : r.pose);
        for (let i = 0; i < r.count; i++) {
          if ((acc += k) < 1) continue; acc -= 1;
          const t = (i + 0.5) / r.count, ps = pose(i);
          spots.push({ pos: { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t }, heading: r.heading, pose: ps, seatHeight: ps === 'sit' ? r.seatHeight ?? 0.42 : undefined });
        }
      }
      if (!spots.length) continue;
      const h = put(a, spots);
      if (!h) { release(); return null; }
      const c = spots[spots.length >> 1]!.pos;
      groups.push({ a, spots, h, c, r: spots.reduce((m, s) => Math.max(m, Math.hypot(s.pos.x - c.x, s.pos.z - c.z)), 0) + 3, seen: 0 });
    }
  } catch (err) {
    console.warn('trackside: crowds handover failed', err); release(); return null;
  }
  return {
    release, drop(match) { for (let i = groups.length - 1; i >= 0; i--) if (match(groups[i]!.a)) groups.splice(i, 1)[0]!.h?.release(); },
    setVisible: (on) => { visible = on; groups.forEach((g) => g.h?.setVisible?.(on)); },
    tend(x, z) {
      for (const g of groups) {
        if (g.a.kind !== 'line' || Math.hypot(g.c.x - x, g.c.z - z) > g.r + 160) continue;
        const trunks: Trunk[] = trunksNear(g.c.x, g.c.z, g.r);
        if (trunks.length === g.seen) continue;
        g.seen = trunks.length;
        // Leave room for the flare of the roots and for people spreading out from their spot.
        const free = g.spots.filter((s) => !trunks.some((t) => Math.abs(t.y - s.pos.y) < 4 && Math.hypot(t.x - s.pos.x, t.z - s.pos.z) < t.radius * 1.5 + 1.1));
        g.h?.release();
        g.h = free.length ? put(g.a, free) ?? null : null;
        if (!visible) g.h?.setVisible?.(false);
      }
    },
  };
}
/** Ask the roads layer to clear its ground and paint under resurfaced stretches. */
export function cutGround(ctx: WorldContext, id: string, cuts: GroundCut[]): () => void {
  if (!cuts.length) return () => {};
  const owner = `track:${id}:surface`;
  for (const { keepStructure, ...c } of cuts) ctx.exclusions.addMask(owner, { ...c, appliesTo: keepStructure ? ['flatten', 'clearProps'] : ['cutGround'] });
  return () => ctx.exclusions.removeOwner(owner);
}

const cover = { tsCover: { value: null as THREE.Texture | null }, tsCoverBox: { value: new THREE.Vector4() } };
const masked = new WeakSet<THREE.Material>();

/**
 * Hide city lane paint under tarmac on kept decks. Roads has no mask for paint alone, and its paint
 * is pulled toward the camera, so the paint shader drops fragments inside the footprint.
 */
export function hideDeckPaint(ctx: WorldContext, quads: CoverQuad[], watch: THREE.Object3D[] = []): { update(): void; release(): void } {
  const mask = buildPaintMask(quads);
  if (!mask) return { update() {}, release() {} };
  cover.tsCover.value = mask.tex; cover.tsCoverBox.value.copy(mask.box);
  let found = false, next = 0;
  const update = () => {
    if (found) return;
    const now = performance.now();
    if (now < next) return;
    next = now + 250;
    (ctx.cityRoot.getObjectByName('roads') ?? ctx.cityRoot).traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (found || !m || Array.isArray(m) || !(m.name === 'road-markings' || o.name.startsWith('roads:markings'))) return;
      found = true;
      if (masked.has(m)) return;
      masked.add(m);
      extendMaterial(m, {
        id: 'trackside-cover', order: 90, uniforms: cover,
        apply: (s) => {
          if (!s.fragmentShader.includes('varying vec3 vMkW;')) return;
          s.fragmentShader = paintMaskPars + s.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + paintMaskBody('vMkW'));
        },
      });
      m.needsUpdate = true;
    });
  };
  update();
  // Tiles can arrive between updates, so look again whenever the tarmac is drawn.
  for (const o of watch) { o.onBeforeRender = update; o.userData.depthHook = true; }
  return { update, release() { if (cover.tsCover.value === mask.tex) { cover.tsCover.value = null; cover.tsCoverBox.value.set(0, 0, 0, 0); } mask.tex.dispose(); } };
}

export const hasCrowdsService = (ctx: WorldContext) => !!ctx.services.get<CrowdsLike>('crowds')?.place;
