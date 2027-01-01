// Dusk and night receiver for photographic surfaces: every nearby kart shades the baked light and
// live lights add to it. Static lamps only steer the shadows; their light is already in the photograph.
import * as THREE from 'three';
import type { BoostSource } from '../../../../sim/types';
import { boostLook, TIERS } from '../../../fx/drive/looks';
import { BEAM_PEAK, BEAM_TINT, beamOutput, kartLamps } from '../../../fx/lib/lamps';
import { MOVING_BASE, STRIDE } from '../../city/layout';
import { PROFILE } from '../../city/presets';
import { env, extendMaterial, frameTargets, inject, kartOcclusion, registeredLights, sharedUniforms } from '../../shared';
import { duskLive } from '../../step/dusk-live/api';
import { D_L0, D_LIGHTS } from '../../step/dusk-live/glsl';
import { bakedLamps, type BakedLamp, type BakedLightDesc, type BakedSource } from './lamps';
import { PHOTO_NIGHT_GLSL, PN_HEAD, PN_KARTS, PN_KSTRIDE, PN_LBASE, PN_LIGHTS, PN_REACH, PN_SIZE } from './glsl';

export { PHOTO_NIGHT_GLSL, bakedLamps, type BakedLamp, type BakedLightDesc, type BakedSource };


type V3 = readonly [number, number, number];
interface P3 { x: number; y: number; z: number }

/** Shadow throw vectors (xz metres per metre of height, pointing away from the light) and their strengths. */
export interface KeyLight { a: [number, number]; b: [number, number]; wa: number; wb: number }

interface KartLike {
  mode?: string; radius?: number; groundY?: number; surface?: string;
  boost?: { time: number; duration: number; power: number; source: string; level?: number };
  drift?: { active: boolean; level: number; angle: number };
  effects?: readonly { kind: string; time: number }[];
}

export interface PhotoNightOptions {
  race: { focus: number; root?: THREE.Object3D; sim: { karts: readonly KartLike[] }; pose(i: number): { pos: P3; heading: number } };
  ctx: { services: { get(name: never): unknown } };
  /** Lamps baked into the photograph. Omit to read the static lights registered with the renderer. */
  lamps?: readonly BakedLamp[];
  /** The same, in the form a light layer publishes: its `lights` or `lamps` list. */
  baked?: BakedSource | null;
  /** Replaces the estimate from lamps, for example with a traced or measured light field. */
  key?: (x: number, y: number, z: number) => KeyLight | null;
  /** Height of the receiving ground under a point, or null outside the photographic area. */
  ground(x: number, y: number, z: number): number | null;
  /** Height a ramp adds to `ground` at a point, and the height of the tallest ramp within a shadow's reach of it. */
  ramp?(x: number, z: number): { rise: number; top: number } | null;
  /** Scale from scene units to the exposed units of the surfaces. Defaults to the renderer's exposure. */
  exposure?: () => number;
  tune?: Partial<PhotoNightTune>;
  /** Fade thrown shadows between pools of lamplight, as on a street at dusk. */
  pooled?: boolean;
  /** Hide the game's own contact decals while the followed kart is on the stretch. Default true. */
  ownDecal?: boolean;
}

export interface PhotoNightTune {
  /** Darkness of thrown shadows and of contact occlusion. */
  shadow: number; contact: number;
  /** Length and penumbra of thrown shadows, and the share of baked light no kart blocks. */
  throw: number; soft: number; ambient: number;
  /** Colour of fully shaded light. */
  tint: V3;
  /** Overall gain on live light and the most it may add, in multiples of the surface's `ref`. */
  live: number; ceiling: number; sheen: number;
  /** Gains per source. `ownBeam` adds headlights to every kart where the game draws none. */
  boost: number; fx: number; pickup: number; beam: number; ownBeam: number;
}

export const NIGHT_TUNE: PhotoNightTune = {
  shadow: 0.3, contact: 0.9, throw: 0.8, soft: 0.45, ambient: 0.1, tint: [1, 1, 1],
  live: 1, ceiling: 0.5, sheen: 0.15, boost: 0.7, fx: 0.25, pickup: 0.15, beam: 0.3, ownBeam: 0,
};
/** Open sky fills most of a dusk photograph, so lamps throw fainter, softer shadows and live light reads more. */
export const DUSK_TUNE: Partial<PhotoNightTune> = {
  shadow: 0.35, contact: 0.8, soft: 0.6, ambient: 0.2, tint: [0.96, 0.99, 1.06], ceiling: 0.6, boost: 0.7, pickup: 0.2, beam: 0.35,
};

/** Typical surfaces. `ref` is the median exposed radiance of that surface in the photograph. */
export const SURFACES = { road: { ref: 0.3, gain: 1 }, wall: { ref: 0.35, gain: 0.9 }, figure: { ref: 0.25, gain: 0.6 } };

export interface AttachOptions {
  /** Exact statement in the fragment shader to precede. */
  at: string;
  /** lvalue holding exposed radiance. */
  col: string;
  pos: string;
  normal?: string;
  ref?: number; gain?: number;
  kind?: keyof typeof SURFACES;
}

/** `ref` and `gain` for a surface, from its kind and any overrides. */
export function surfaceOf(a: { ref?: number; gain?: number; kind?: keyof typeof SURFACES }) {
  const s = SURFACES[a.kind ?? 'road'];
  return { ref: a.ref || s.ref, gain: a.gain ?? s.gain };
}

interface CityLike { name: string; stats?(): { movingActive: number } }
interface Pickups { pickups: readonly { kind: string; pos: P3; groundY?: number; active: boolean }[] }
interface Cand { x: number; y: number; z: number; range: number; r: number; g: number; b: number; soft: number; dx: number; dy: number; dz: number; kind: number; score: number }

const PRESET: Record<string, [number, number]> = { street: [56, 26], arcade: [10, 12], window: [6, 8], shop: [18, 12], flood: [500, 60], neon: [14, 10] };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const NONE: KeyLight = { a: [0, 0], b: [0, 0], wa: 0, wb: 0 };

/** Strength left in a kart's shadow `air` metres above the ground: about 0.7 at the top of a hop. */
const airFade = (air: number) => (1 / (1 + 0.18 * air)) * (1 - ss(6, 12, air));

/** Decal geometry held back, with its draw count and the number of receivers holding it. */
const withheld = new Map<THREE.BufferGeometry, { count: number; by: number }>();

/** Bring a hue's peak to 1 and mute it, so spill on asphalt stays believable. */
function spill(c: THREE.Color, mute = 0.45): V3 {
  const m = Math.max(c.r, c.g, c.b, 1e-4), f = (v: number) => v / m + (1 - v / m) * mute;
  return [f(c.r), f(c.g), f(c.b)];
}

export class PhotoNight {
  readonly data = new Float32Array(PN_SIZE * 4);
  readonly uniforms: Record<string, THREE.IUniform> = { uPN: { value: this.data } };
  readonly tune: PhotoNightTune;
  on = true;
  /** Extra live lights for this frame. `c` near 1 adds about as much as the baked light. Cleared after each update. */
  readonly extra: { p: V3; c: V3; range: number }[] = [];
  private cam = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private cands: Cand[] = [];
  private held = new Map<number, KeyLight & { x: number; z: number }>();
  private lit: number[] = [];
  private city: BakedLamp[] = [];
  private cityAt = [NaN, NaN, -1];
  private cityRef = 0;
  private dusk: BakedLamp[] = [];
  private duskKey = '';
  private wasOwned = false;
  private blobs: THREE.InstancedMesh | null = null;

  /** The matrix of the kart's drawn footprint, which follows drift slip and scale. */
  private footprint(i: number, p: P3, heading: number) {
    if (!this.blobs?.parent) this.blobs = (this.o.race.root?.getObjectByName('contactshadow') as THREE.InstancedMesh | undefined) ?? null;
    if (!this.blobs) return null;
    for (const src of [this.blobs, this.blobs.children[0] as THREE.InstancedMesh | undefined]) {
      const M = src?.instanceMatrix?.array, o = i * 16;
      if (!M || o + 15 >= M.length || M[o + 15] === 0 || Math.hypot(M[o + 12]! - p.x, M[o + 14]! - p.z) > 1) continue;
      const l = Math.hypot(M[o + 8]!, M[o + 10]!);
      if (l > 0.1) {
        const fx = -M[o + 8]! / l, fz = -M[o + 10]! / l, size = clamp(Math.hypot(M[o]!, M[o + 1]!, M[o + 2]!), 0.5, 1.5);
        this.feet.set(i, { slip: Math.atan2(-fx, -fz) - heading, size });
        return { fx, fz, size };
      }
    }
    // The game drops its decal high in the air; carry the last footprint on from there.
    const f = this.feet.get(i);
    return f ? { fx: -Math.sin(heading + f.slip), fz: -Math.cos(heading + f.slip), size: f.size } : null;
  }
  private feet = new Map<number, { slip: number; size: number }>();

  private own: readonly BakedLamp[] | undefined;
  private hidden = false;

  private withheld: THREE.BufferGeometry[] = [];

  /**
   * Give way to the game's contact decals, or take their place. Other shadow owners switch the decals'
   * `visible` flags, so this empties their draw range and leaves those flags alone.
   */
  private claim(on: boolean) {
    if (on !== this.hidden) {
      this.hidden = on;
      if (on) { this.wasOwned = kartOcclusion.owned; kartOcclusion.owned = true; } else {
        kartOcclusion.owned = this.wasOwned;
        for (const g of this.withheld) {
          const w = withheld.get(g);
          if (w && --w.by === 0) { g.drawRange.count = w.count; withheld.delete(g); }
        }
        this.withheld.length = 0;
      }
    }
    if (!on) return;
    // Decals can be added after the claim.
    this.blobs?.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (!g) return;
      if (!this.withheld.includes(g)) {
        const w = withheld.get(g) ?? { count: g.drawRange.count, by: 0 };
        w.by++; withheld.set(g, w); this.withheld.push(g);
      }
      g.drawRange.count = 0;
    });
  }

  dispose() { this.claim(false); this.data[2] = 0; }

  /** Scale from scene units to exposed units. */
  exposure() { return this.o.exposure?.() ?? (frameTargets.exposure > 0 && frameTargets.exposure !== 1 ? frameTargets.exposure : env.baseExposure || 1); }
  /** Whether the game's contact decals give way on this stretch. */
  set ownDecal(on: boolean) { this.o.ownDecal = on; if (!on) this.claim(false); }

  constructor(private o: PhotoNightOptions) {
    this.tune = { ...NIGHT_TUNE, ...o.tune };
    this.own = o.lamps;
    if (!o.lamps && o.baked) this.setLamps(o.baked);
  }

  private service<T>(name: string) { return (this.o.ctx.services.get as (n: string) => unknown)(name) as T | undefined; }

  /** Route a ShaderMaterial's output through the receiver. */
  attach<M extends THREE.ShaderMaterial>(m: M, a: AttachOptions): M {
    const f = m.fragmentShader, main = /void\s+main\s*\(\s*\)/.exec(f), j = f.lastIndexOf(a.at);
    if (!main || j < main.index) { console.warn(`[photo-night] cannot attach to ${m.name}`); return m; }
    const s = surfaceOf(a);
    const i = main.index, n = a.normal ?? `pnFlatNormal(${a.pos})`;
    m.fragmentShader = f.slice(0, i) + PHOTO_NIGHT_GLSL + f.slice(i, j) + `${a.col} = photoNight(${a.col}, ${a.pos}, ${n}, ${s.ref.toFixed(3)}, ${s.gain.toFixed(3)});\n  ` + f.slice(j);
    Object.assign(m.uniforms, this.uniforms);
    m.needsUpdate = true;
    return m;
  }

  /**
   * The same for a built-in material (MeshBasicMaterial or MeshStandardMaterial) that shows the photograph.
   * `scale` converts its output to exposed units. Hosts with their own shader should call the GLSL directly.
   */
  attachBasic<M extends THREE.Material>(m: M, a: Pick<AttachOptions, 'ref' | 'gain' | 'kind'> & { scale?: number } = {}): M {
    const s = surfaceOf(a), k = (a.scale ?? 1).toFixed(4);
    return extendMaterial(m, {
      id: `photo-night-${s.ref}-${s.gain}-${k}`, order: 900, uniforms: this.uniforms,
      apply(sh) {
        sh.vertexShader = 'varying vec3 vPNW;\n' + inject(sh.vertexShader, 'project_vertex', 'vPNW = transpose(mat3(viewMatrix)) * (mvPosition.xyz - viewMatrix[3].xyz);');
        sh.fragmentShader = 'varying vec3 vPNW;\n' + PHOTO_NIGHT_GLSL + inject(sh.fragmentShader, 'opaque_fragment',
          `outgoingLight = photoNight(outgoingLight * ${k}, vPNW, pnFlatNormal(vPNW), ${s.ref.toFixed(3)}, ${s.gain.toFixed(3)}) / ${k};`, 'before');
      },
    });
  }

  /** Replace the baked lamps, for example once the light layer has loaded. An empty list falls back to registered lights. */
  setLamps(src: readonly BakedLightDesc[] | BakedSource | null) {
    const l = bakedLamps(src);
    this.own = l.length ? l : undefined;
    this.held.clear();
  }

  /** The lamps the live dusk stage is drawing, read back from its table. */
  private duskLamps(): readonly BakedLamp[] | null {
    if (duskLive.weight <= 0) return null;
    const b = (sharedUniforms.srCityData?.value as THREE.DataTexture | undefined)?.image.data as Float32Array | undefined;
    if (!b || b.length < (D_L0 + D_LIGHTS * 4) * 4) return null;
    const C = this.cam, key = `${duskLive.version}|${Math.round(C.x / 48)}|${Math.round(C.z / 48)}|${b[D_L0 * 4]}|${b[D_L0 * 4 + 6]}`;
    if (key === this.duskKey) return this.dusk;
    this.duskKey = key; this.dusk = [];
    for (let i = 0; i < D_LIGHTS; i++) {
      const o = (D_L0 + i * 4) * 4;
      if (!(b[o + 3]! > 0)) break;
      if (Math.abs(b[o]! - C.x) > 160 || Math.abs(b[o + 2]! - C.z) > 160) continue;
      this.dusk.push({ p: [b[o]!, b[o + 1]!, b[o + 2]!], k: 0.2126 * b[o + 4]! + 0.7152 * b[o + 5]! + 0.0722 * b[o + 6]!, range: 1 / Math.sqrt(b[o + 3]!),
        pool: { x: b[o + 8]!, z: b[o + 9]!, dx: b[o + 10]!, dz: b[o + 11]!, ia: b[o + 12]! / 0.9, ib: b[o + 13]! / 0.9, one: b[o + 14]! > 0.5 } });
    }
    return this.dusk;
  }

  private lamps(): readonly BakedLamp[] {
    if (this.own) return this.own;
    const dusk = this.duskLamps();
    if (dusk?.length) return dusk;
    const reg = registeredLights(), C = this.cam, at = this.cityAt;
    if (Math.hypot(C.x - at[0]!, C.z - at[1]!) < 40 && at[2] === reg.version) return this.city;
    this.cityAt = [C.x, C.z, reg.version];
    const out: BakedLamp[] = [];
    for (const b of reg.batches) for (const d of b) {
      const q = d.position, pre = PRESET[d.preset ?? 'street'];
      if (!pre || d.mode === 'always' || Math.abs(q.x - C.x) > 150 || Math.abs(q.z - C.z) > 150) continue;
      out.push({ p: [q.x, q.y, q.z], k: (d.intensity ?? pre[0]) * (d.gain ?? 1), range: Math.min(40, d.range ?? pre[1]), dir: d.direction ? [d.direction.x, d.direction.y, d.direction.z] : undefined, cone: d.cone });
    }
    this.city = out;
    return out;
  }

  /**
   * The two strongest directions of baked light at a point. Lamps are split along the main axis
   * they arrive on, which moves smoothly as the point does.
   */
  keyAt(x: number, y: number, z: number): KeyLight {
    const given = this.o.key?.(x, y, z);
    if (given) return given;
    const hits: number[] = [];
    let total = 0, xx = 0, xz = 0, zz = 0, ux = 0, uxz = 0, uz = 0;
    for (const l of this.lamps()) {
      const dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, r2 = l.range * l.range, F = l.pool;
      const d2 = dx * dx + dz * dz + (F ? 0 : dy * dy);
      if (dy < 0.8 || d2 > r2) continue;
      const d = Math.sqrt(d2) || 1e-3, q = F ? 1 - d2 / r2 : 1 - (d2 / r2) ** 2;
      let w = (l.k * q * q * (dy / d)) / (d2 + 6);
      if (F) {
        const rx = x - F.x, rz = z - F.z, v = (rz * F.dx - rx * F.dz) * F.ib;
        let u = (rx * F.dx + rz * F.dz) * F.ia;
        if (F.one && u < 0) u *= 4;
        const m = u * u + v * v;
        w = (l.k * q * q) / (1 + m * (1 + 0.6 * m));
      } else if (l.dir) {
        const c = Math.cos(l.cone ?? 1.2), h = Math.hypot(l.dir[0], l.dir[2]);
        w *= 0.1 + 0.9 * ss(c, c + (1 - c) * 0.5, -(dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2]) / d);
        // Aimed lamps split along the axis they are aimed on, which holds still across the whole road.
        if (h > 0.2) { const m = (l.k * q) / (h * h); ux += m * l.dir[0] ** 2; uxz += m * l.dir[0] * l.dir[2]; uz += m * l.dir[2] ** 2; }
      }
      const tx = dx / dy, tz = dz / dy, h = Math.hypot(tx, tz) || 1;
      xx += (w * tx * tx) / (h * h); xz += (w * tx * tz) / (h * h); zz += (w * tz * tz) / (h * h);
      hits.push(tx, tz, w); total += w;
    }
    if (total <= 1e-6) return NONE;
    if (ux + uz > 0) { xx = ux; xz = uxz; zz = uz; }
    const ang = 0.5 * Math.atan2(2 * xz, xx - zz), ax = Math.cos(ang), az = Math.sin(ang);
    const bank = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < hits.length; i += 3) {
      const tx = hits[i]!, tz = hits[i + 1]!, w = hits[i + 2]!;
      const side = ss(-0.3, 0.3, (tx * ax + tz * az) / (Math.hypot(tx, tz) || 1));
      bank[0]! += tx * w * side; bank[1]! += tz * w * side; bank[2]! += w * side;
      bank[3]! += tx * w * (1 - side); bank[4]! += tz * w * (1 - side); bank[5]! += w * (1 - side);
    }
    // Streets lit by registered lamps fade their shadows out between pools of light.
    let amount = 1;
    if (this.o.pooled || (!this.own && this.dusk.length && duskLive.weight > 0)) {
      // Dusk: only the share of light that comes from lamps can be thrown.
      if (this.own) { this.cityRef = Math.max(this.cityRef * 0.9995, total, 1e-3); amount = ss(0.05, 0.6, total / this.cityRef); }
      else amount = ss(0.05, 0.8, total);
    } else if (!this.own) { this.cityRef = Math.max(this.cityRef * 0.999, total, 0.2); amount = ss(0.05, 0.5, total / this.cityRef); }
    const vec = (o: number): [number, number] => {
      const w = bank[o + 2]!;
      if (w <= 1e-9) return [0, 0];
      const vx = -bank[o]! / w, vz = -bank[o + 1]! / w, k = 1 / Math.max(1, Math.hypot(vx, vz) / 1.35);
      return [vx * k, vz * k];
    };
    // The leading bank keeps a full shadow; the other fills in as it nears parity.
    const top = Math.max(bank[2]!, bank[5]!);
    const str = (o: number) => { const f = bank[o + 2]! / top; return amount * ss(0.2, 0.7, f) * (0.45 + 0.55 * ss(0.75, 1, f)); };
    const A = bank[2]! >= bank[5]! ? 0 : 3, B = 3 - A;
    return { a: vec(A), b: vec(B), wa: str(A), wb: str(B) };
  }

  /** Ease each kart's shadows toward the new estimate, keeping each bank in its slot. */
  private steady(i: number, x: number, y: number, z: number): KeyLight {
    let k = this.keyAt(x, y, z);
    const h = this.held.get(i);
    if (!h || Math.hypot(x - h.x, z - h.z) > 8) { this.held.set(i, { ...k, x, z }); return k; }
    const dot = (u: number[], v: number[]) => u[0]! * v[0]! + u[1]! * v[1]!;
    if (dot(k.b, h.a) + dot(k.a, h.b) > dot(k.a, h.a) + dot(k.b, h.b)) k = { a: k.b, b: k.a, wa: k.wb, wb: k.wa };
    const t = 0.12, mix = (u: number, v: number) => u + (v - u) * t;
    const ease = (u: [number, number], v: [number, number], w: number): [number, number] => (w <= 0.001 ? u : [mix(u[0], v[0]), mix(u[1], v[1])]);
    h.a = h.wa <= 0.001 ? k.a : ease(h.a, k.a, k.wa); h.b = h.wb <= 0.001 ? k.b : ease(h.b, k.b, k.wb);
    h.wa = mix(h.wa, k.wa); h.wb = mix(h.wb, k.wb); h.x = x; h.z = z;
    return h;
  }

  update(cam: THREE.Camera, weight = 1) {
    const d = this.data, T = this.tune, { race } = this.o;
    d[2] = this.on ? weight : 0;
    if (d[2]! <= 0) { this.extra.length = 0; this.claim(false); return; }
    cam.getWorldPosition(this.cam); cam.getWorldDirection(this.fwd);
    const C = this.cam;
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    const grow = (x: number, z: number, r: number) => { x0 = Math.min(x0, x - r); z0 = Math.min(z0, z - r); x1 = Math.max(x1, x + r); z1 = Math.max(z1, z + r); };
    const rank = (x: number, z: number) => { const dx = x - C.x, dz = z - C.z, l = Math.hypot(dx, dz) || 1; return l * (1.5 - 0.5 * ((dx * this.fwd.x + dz * this.fwd.z) / l)); };
    const c = this.cands; c.length = 0;
    const push = (x: number, y: number, z: number, range: number, col: V3, k: number, o: { kind?: number; soft?: number; dir?: V3; bias?: number } = {}) => {
      const dist = Math.hypot(x - C.x, z - C.z);
      k *= 1 - ss(50, 70, dist);
      if (k <= 1e-3 || range <= 0) return;
      const dir = o.dir ?? [0, -1, 0];
      c.push({ x, y, z, range, r: col[0] * k, g: col[1] * k, b: col[2] * k, soft: o.soft ?? 1.6, dx: dir[0], dy: dir[1], dz: dir[2], kind: o.kind ?? 0, score: rank(x, z) - (o.bias ?? 0) });
    };

    const karts: { i: number; s: number }[] = [];
    for (let i = 0; i < race.sim.karts.length; i++) { const p = race.pose(i).pos; if (Math.hypot(p.x - C.x, p.z - C.z) < 90) karts.push({ i, s: i === race.focus ? 0 : rank(p.x, p.z) }); }
    karts.sort((a, b) => a.s - b.s);
    const lead = race.pose(race.focus)?.pos;
    if (!this.blobs?.parent) this.blobs = (race.root?.getObjectByName('contactshadow') as THREE.InstancedMesh | undefined) ?? null;
    this.claim(this.o.ownDecal !== false && T.contact > 0 && !!this.blobs && !!lead && this.o.ground(lead.x, lead.y, lead.z) !== null);
    const lit = this.lit; lit.length = 0;
    const own = T.ownBeam * beamOutput(env.night, env.indoor, env.rain) * kartLamps.head;
    let n = 0;
    for (const { i } of karts) {
      if (n >= PN_KARTS) break;
      const { pos: p, heading } = race.pose(i), st = race.sim.karts[i]!, g = this.o.ground(p.x, p.y, p.z);
      if (g === null || st.mode === 'respawn' || st.mode === 'water' || st.surface === 'water') continue;
      const ramp = this.o.ramp?.(p.x, p.z), rise = ramp?.rise ?? 0;
      const air = Math.max(0, p.y - g - rise), w = airFade(air) * (1 - ss(70, 90, Math.hypot(p.x - C.x, p.z - C.z)));
      if (w <= 0) continue;
      const f = this.footprint(i, p, heading), fx = f?.fx ?? -Math.sin(heading), fz = f?.fz ?? -Math.cos(heading), size = f?.size ?? 1;
      let star = 0;
      for (const e of st.effects ?? []) if (e.kind === 'invincible') star = ss(0, 0.4, e.time);
      const k = this.steady(i, p.x, g, p.z);
      d.set([p.x, g, p.z, w, fx, fz, air, rise, k.a[0], k.a[1], k.b[0], k.b[1], k.wa, k.wb, size, ramp?.top ?? 0], (PN_HEAD + n * PN_KSTRIDE) * 4);
      grow(p.x, p.z, PN_REACH + Math.min(air, 4) * 0.3); n++;

      // Every kart lights the ground from its own state, whatever budget the effects tier has.
      const b = st.boost, bias = i === race.focus ? 20 : 8;
      if (T.boost > 0 && b && b.time > 0 && b.source !== 'coins') {
        const L = boostLook(b.source as BoostSource, b.level), age = b.duration - b.time;
        const amt = ss(0, 0.25, b.time) * (1 + 0.3 * Math.exp(-age * 6)) * (0.92 + 0.08 * Math.sin(env.time * 37 + i * 2.1));
        push(p.x - fx * 1.4, p.y + 0.4, p.z - fz * 1.4, 3.2, spill(L.sheath), T.boost * L.power * amt, { soft: 0.7, bias });
        lit.push(p.x - fx * 1.6, p.z - fz * 1.6);
      } else if (T.boost > 0 && st.drift?.active && st.drift.level > 0) {
        const lv = Math.min(3, st.drift.level);
        push(p.x - fx * 1.2, p.y + 0.35, p.z - fz * 1.2, 2.8, spill(TIERS[lv]!.color, 0.35), T.boost * (0.6 + 0.2 * lv), { soft: 0.6, bias });
        lit.push(p.x - fx * 1.5, p.z - fz * 1.5);
      }
      if (star > 0 && T.fx > 0) push(p.x, p.y + 0.6, p.z, 4, [1, 0.8, 0.55], T.boost * 0.8 * star, { soft: 1.5, bias });
      if (own > 0) push(p.x + fx, p.y + 0.6, p.z + fz, 28, BEAM_TINT, own, { kind: 1, dir: [fx, 0, fz] });
    }

    const ex = this.exposure();
    const effect = (x: number, y: number, z: number, range: number, r: number, g: number, b: number, kind: number, dir: V3) => {
      if (kind === 0) for (let j = 0; j < lit.length; j += 2) if (Math.hypot(x - lit[j]!, z - lit[j + 1]!) < 1.8) return;
      push(x, y, z, kind === 1 ? range : Math.min(range, 5), [r, g, b], 1, { kind, dir, soft: kind === 2 ? 0.5 : 1, bias: kind === 0 ? 6 : 0 });
    };
    const city = this.service<{ pipeline?: { systems?: CityLike[] } }>('render')?.pipeline?.systems?.find((s) => s.name === 'citylight');
    const buf = (sharedUniforms.srCityData?.value as THREE.DataTexture | undefined)?.image.data as Float32Array | undefined;
    const moving = city?.stats?.().movingActive ?? 0;
    if (buf) for (let i = 0; i < moving; i++) {
      const o = (MOVING_BASE + i) * STRIDE * 4, prof = buf[o + 15]!;
      const kind = prof === PROFILE.beam ? 1 : prof === PROFILE.spot ? 2 : 0;
      // The grid turns 60 units of beam intensity into unit irradiance.
      const k = kind === 1 ? (ex * T.beam) / (60 * BEAM_PEAK * 0.85) : ex * T.fx * 0.6;
      effect(buf[o]!, buf[o + 1]!, buf[o + 2]!, Math.min(kind === 1 ? 30 : 10, 1 / Math.sqrt(Math.abs(buf[o + 3]!))), buf[o + 4]! * k, buf[o + 5]! * k, buf[o + 6]! * k, kind, [buf[o + 8]!, buf[o + 9]!, buf[o + 10]!]);
    }
    const rich = sharedUniforms.uFxRich?.value as Float32Array | undefined;
    if (rich) for (let i = 0; i < rich[0]!; i++) {
      const o = (2 + i * 3) * 4, kind = rich[o + 7]!;
      const k = kind === 1 ? (ex * T.beam * rich[o + 11]!) / (BEAM_PEAK * 1.25) : ex * T.fx * 0.5;
      effect(rich[o]!, rich[o + 1]!, rich[o + 2]!, Math.min(kind === 1 ? 30 : 10, rich[o + 3]!), rich[o + 4]! * k, rich[o + 5]! * k, rich[o + 6]! * k, kind, [rich[o + 8]!, rich[o + 9]!, rich[o + 10]!]);
    }
    if (T.pickup > 0) for (const p of this.service<Pickups>('itemViews')?.pickups ?? []) {
      if (!p.active || Math.abs(p.pos.x - C.x) > 70 || Math.abs(p.pos.z - C.z) > 70) continue;
      const y = (p.groundY ?? p.pos.y - 0.5) + 0.7;
      if (p.kind === 'guli') push(p.pos.x, y, p.pos.z, 2.2, [1, 0.75, 0.45], T.pickup * 0.9, { soft: 0.8 });
      else push(p.pos.x, y, p.pos.z, 3, [0.65, 1, 0.85], T.pickup * 1.3, { soft: 1.4 });
    }
    for (const e of this.extra) push(e.p[0], e.p[1], e.p[2], e.range, e.c, 1, { bias: 10 });
    this.extra.length = 0;
    c.sort((a, b) => a.score - b.score);
    const m = Math.min(PN_LIGHTS, c.length), cut = c.length > PN_LIGHTS ? c[PN_LIGHTS]!.score : Infinity;
    for (let i = 0; i < m; i++) {
      const l = c[i]!, f = cut < Infinity ? 1 - ss(cut - 8, cut, l.score) : 1;
      d.set([l.x, l.y, l.z, 1 / (l.range * l.range), l.r * f, l.g * f, l.b * f, l.soft, l.dx, l.dy, l.dz, l.kind], (PN_LBASE + i * 3) * 4);
      grow(l.x, l.z, l.range);
    }
    d[0] = n; d[1] = m; d[3] = T.sheen;
    d.set([x0, z0, x1, z1, T.shadow, T.contact, T.live, T.ceiling, T.throw, T.soft, T.ambient, ex, T.tint[0], T.tint[1], T.tint[2], 0], 4);
  }
}

/** The part of the photographic runtime's build context the receiver needs. */
export interface StretchContext {
  race: PhotoNightOptions['race'];
  ctx: PhotoNightOptions['ctx'];
  stretch: { s0: number; s1: number; hour: number };
  light?: { extra?: Record<string, unknown>; manifest?: { extra?: Record<string, unknown>; baked?: BakedSource } } | null;
  manifest?: { baked?: BakedSource };
  locate(x: number, z: number): { s: number; y: number } | null;
}

/** A receiver for one photographic stretch, tuned for its hour. Null by day or under `?photolight=0`. */
export function photoNightFor(c: StretchContext, o: Partial<PhotoNightOptions> & { lift?: number } = {}): PhotoNight | null {
  const { s0, s1, hour } = c.stretch;
  if ((hour > 7.5 && hour < 18.5)) return null;
  const X = (c.light?.extra ?? c.light?.manifest?.extra ?? {}) as BakedSource & { baked?: BakedSource };
  const dusk = hour > 18.5 ? hour < 19.75 : hour > 6.25;
  // The lamps the photograph was made under come first, then those of the light layer.
  const lamps = [c.manifest?.baked, X.baked, X, c.light?.manifest?.baked].map(bakedLamps).find((l) => l.length);
  return new PhotoNight({
    race: c.race, ctx: c.ctx, lamps, pooled: dusk, tune: dusk ? DUSK_TUNE : undefined,
    ground: (x, _y, z) => { const l = c.locate(x, z); return l && l.s > s0 && l.s < s1 ? l.y + (o.lift ?? 0) : null; },
    ...o,
  });
}
