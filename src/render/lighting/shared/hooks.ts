import type { ColorRepresentation, Material, Matrix4, Object3D, Texture, Vector3Like } from 'three';

/**
 * Cross-subsystem service hub. Other teams call these freely; calls made before the owning
 * subsystem starts are queued and replayed, and are harmless no-ops if it never starts.
 */

export type Release = () => void;

// ---------- local lights (implemented by lighting/city) ----------

export interface LocalLightDesc {
  position: Vector3Like;
  color?: ColorRepresentation;
  /** Same scale as three.js point lights relative to a sun of ~4. Presets fill this in. */
  intensity?: number;
  /** Relative multiplier on the intensity, whether given or from the preset. Default 1. */
  gain?: number;
  /** Influence radius in metres. */
  range?: number;
  preset?: 'street' | 'arcade' | 'window' | 'shop' | 'flood' | 'neon' | 'interior' | 'headlight' | 'fx';
  /** When the light is on. Default 'night' ('always' for interior/fx). */
  mode?: 'night' | 'always';
  /** Optional spot direction (world space) and cone half-angle in radians. */
  direction?: Vector3Like;
  cone?: number;
  /**
   * Optional road-luminaire distribution for a `street` light: (x, z) points across the road, `height` is the
   * mounting height, and the pool sits `shift` metres out with half extents `front`, `back` and `along`.
   */
  roadThrow?: { x: number; z: number; height: number; shift: number; front: number; back: number; along: number };
  /** Multiplier on the distant halo sprite. Default 1. */
  halo?: number;
  /** The owner baked this light into its own surfaces (srOwnFixtures = 1). It still lights everything else. */
  ownerBaked?: boolean;
}

export interface MovingLight {
  position: { x: number; y: number; z: number };
  color?: ColorRepresentation;
  intensity: number;
  range: number;
  enabled: boolean;
  /** The `direction` object from the desc; mutate it in place to steer. */
  direction?: { x: number; y: number; z: number };
  cone?: number;
}

// ---------- water (implemented by water) ----------

export interface WaterBodyDesc {
  kind: 'bay' | 'river' | 'sea' | 'canal' | 'pond';
  /** Mesh to shade. The water system replaces its material. */
  mesh: Object3D;
  /** Surface height; default 1.0. */
  level?: number;
  /** Dominant flow direction (x, z) for rivers. */
  flow?: [number, number];
}

export interface WakeEmitter {
  /** Move this every frame. The system derives speed and heading. */
  position: { x: number; y: number; z: number };
  /** Hull width in metres. */
  width: number;
  /** 0..1 strength multiplier. */
  strength: number;
  enabled: boolean;
  release: Release;
}

// ---------- backends ----------

export interface CityBackend {
  addLight(d: LocalLightDesc): Release;
  addLights(d: LocalLightDesc[]): Release;
  addMovingLight(d: LocalLightDesc): MovingLight;
  removeMovingLight(l: MovingLight): void;
  /** 'bay' is the Marina Bay light-and-water show, 'supertrees' the Supertree Grove show. */
  setShow(show: 'bay' | 'supertrees', state: 'auto' | 'on' | 'off'): void;
  showAnchor(show: 'bay' | 'supertrees', anchor: ShowAnchor): Release;
}

export interface ShowAnchor {
  /** Beam origin, fountain nozzle or animated fixture. */
  kind: 'beam' | 'fountain' | 'mist' | 'fixture' | 'projection';
  position: Vector3Like;
  direction?: Vector3Like;
  /** Optional fixture whose emissive the show may drive through `onColor`. */
  onColor?: (r: number, g: number, b: number, intensity: number) => void;
}

export interface WaterBackend {
  addBody(d: WaterBodyDesc): Release;
  addWake(position: Vector3Like, width: number): WakeEmitter;
  splash(position: Vector3Like, strength: number): void;
  ripple(position: Vector3Like, strength: number): void;
}

export interface WeatherBackend {
  /** Area sheltered from rain (linkways, tunnels, five-foot ways). World-space polygon in xz. */
  addShelter(polygon: [number, number][], topY: number): Release;
  /** Lightning listener for audio. `delay` is the thunder delay in seconds. */
  onLightning(fn: (e: { position: Vector3Like; strength: number; delay: number }) => void): Release;
}

/** Data the post stack publishes for subsystems and subsystems publish for post. */
export interface FrameTargets {
  /** Last frame's HDR scene colour and depth, plus the view-projection used to render it. */
  prevColor: Texture | null;
  prevDepth: Texture | null;
  prevViewProj: Matrix4 | null;
  /** Current measured exposure multiplier. */
  exposure: number;
}

/**
 * Stops the auto exposure has moved from the base exposure, for the few materials that compensate for it.
 * Set `wanted` to have captures read it back at once, so a still never shows the value of the shot before.
 */
export const adaptedEv = { ev: 0, wanted: false };

/** Set while the vehicles' own decal supplies the occlusion under karts. */
export const kartOcclusion = { owned: false };

export const frameTargets: FrameTargets = { prevColor: null, prevDepth: null, prevViewProj: null, exposure: 1 };

/** Filled by any subsystem that renders a planar reflection for post or materials to reuse. */
export const reflections: { planar: { texture: Texture; matrix: Matrix4; level: number } | null } = { planar: null };

// ---------- deferred queue ----------

function deferrable<B>() {
  let backend: B | null = null;
  const ops = new Set<(b: B) => Release>();
  return {
    get: () => backend,
    attach(b: B) {
      backend = b;
      const live = [...ops];
      for (const run of live) run(b);
    },
    /** Registers an op now or later and returns a release that works either way. */
    add(run: (b: B) => Release): Release {
      let rel: Release | null = null;
      const op = (b: B) => (rel = run(b));
      ops.add(op);
      if (backend) op(backend);
      return () => { ops.delete(op); rel?.(); rel = null; };
    },
  };
}

const city = deferrable<CityBackend>();
const water = deferrable<WaterBackend>();
const weather = deferrable<WeatherBackend>();

export const attachBackend = { city: city.attach, water: water.attach, weather: weather.attach };

const lightSets = new Set<readonly LocalLightDesc[]>();
let lightsVersion = 0;

/** Every registered static light, in the batches it was added in. Read-only. */
export function registeredLights(): { version: number; batches: Iterable<readonly LocalLightDesc[]> } {
  return { version: lightsVersion, batches: lightSets };
}

function trackLights(list: readonly LocalLightDesc[], release: Release): Release {
  lightSets.add(list); lightsVersion++;
  return () => { if (lightSets.delete(list)) lightsVersion++; release(); };
}

export function addLight(d: LocalLightDesc): Release { return trackLights([d], city.add((b) => b.addLight(d))); }
export function addLights(d: LocalLightDesc[]): Release { return trackLights(d, city.add((b) => b.addLights(d))); }

/** A handle that can be moved every frame, for headlights or effects. */
export function addMovingLight(d: LocalLightDesc): MovingLight & { release: Release } {
  const h: MovingLight & { release: Release } = { position: { x: d.position.x, y: d.position.y, z: d.position.z }, color: d.color, intensity: d.intensity !== undefined ? d.intensity * (d.gain ?? 1) : 10, range: d.range ?? 15, enabled: true, direction: d.direction, cone: d.cone, release: () => {} };
  h.release = city.add((b) => {
    const inner = b.addMovingLight(d);
    inner.position = h.position;
    inner.direction = h.direction;
    for (const k of ['color', 'intensity', 'range', 'enabled'] as const) {
      Object.defineProperty(inner, k, { get: () => h[k], set: (v) => { (h as unknown as Record<string, unknown>)[k] = v; }, configurable: true });
    }
    return () => b.removeMovingLight(inner);
  });
  return h;
}

const showState = new Map<'bay' | 'supertrees', 'auto' | 'on' | 'off'>();
export function setShow(show: 'bay' | 'supertrees', state: 'auto' | 'on' | 'off'): void {
  showState.set(show, state);
  if (city.get()) city.get()!.setShow(show, state);
  else city.add((b) => { b.setShow(show, showState.get(show)!); return () => {}; });
}
export function addShowAnchor(show: 'bay' | 'supertrees', a: ShowAnchor): Release { return city.add((b) => b.showAnchor(show, a)); }

export function addWaterBody(d: WaterBodyDesc): Release { return water.add((b) => b.addBody(d)); }
export function splash(p: Vector3Like, strength = 1): void { water.get()?.splash(p, strength); }
export function ripple(p: Vector3Like, strength = 0.3): void { water.get()?.ripple(p, strength); }
export function addWake(position: Vector3Like, width = 1.5): WakeEmitter {
  const e: WakeEmitter = { position: { x: position.x, y: position.y, z: position.z }, width, strength: 1, enabled: true, release: () => {} };
  e.release = water.add((b) => {
    const inner = b.addWake(e.position, width);
    inner.position = e.position;
    for (const k of ['width', 'strength', 'enabled'] as const) {
      Object.defineProperty(inner, k, { get: () => e[k], set: (v) => { (e as unknown as Record<string, unknown>)[k] = v; }, configurable: true });
    }
    return () => inner.release();
  });
  return e;
}

export function addShelter(polygon: [number, number][], topY: number): Release { return weather.add((b) => b.addShelter(polygon, topY)); }
export function onLightning(fn: (e: { position: Vector3Like; strength: number; delay: number }) => void): Release {
  return weather.add((b) => b.onLightning(fn));
}

// ---------- look tuning for host-owned content ----------

/** Hooks render subsystems offer to content teams (trackside, buildings) that own their materials. */
export const lookTuning = {
  /** Multiplier on baked fake fill that content adds next to real lights. */
  bakedFill: 1,
  /** Adjust a track flood or street light before it is registered. */
  trackLight: null as ((d: LocalLightDesc, suggested: number) => LocalLightDesc) | null,
  /** Called for each host material with its role ('surface', 'solid', 'sign'...), after the standard hooks. */
  decorators: [] as ((material: Material, role: string) => void)[],
  /**
   * Compile-time patch that gathers local lights per vertex for dense foliage. `leaf` is a
   * GLSL float expression that is 1 on leaves. Returns false when unavailable.
   */
  foliageLight: null as ((shader: { vertexShader: string; fragmentShader: string }, leaf: string) => boolean) | null,
};

export function decorateMaterial(material: Material, role: string): void {
  material.userData.role ??= role;
  for (const fn of lookTuning.decorators) fn(material, role);
}

// ---------- shared baked lighting ----------

/** Per-object hints for the offline baker, set as `object.userData.bake` and inherited by children. */
export interface BakeHints {
  /** Leave this subtree out of the bake (animated or temporary content). */
  exclude?: boolean;
  /** Occlude and bounce in the bake even though the object is hidden at runtime. */
  proxy?: boolean;
  /** 0..1 opacity for foliage and screens. */
  opacity?: number;
}

/** Where the shared bake is valid. Written by the bake runtime. */
export const bakedLighting = {
  /** [minX, minZ, maxX, maxZ] or null. */
  box: null as [number, number, number, number] | null,
  /** True when this static light's diffuse contribution comes from the bake. */
  covers: (_d: LocalLightDesc) => false,
};
