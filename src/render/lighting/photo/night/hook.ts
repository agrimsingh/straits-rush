// Attaches the dusk and night receiver to the materials of a photographic stretch.
import * as THREE from 'three';
import { rampHeight } from '../../../../sim/track/ramp';
import type { MaterialOpts, PhotoContext } from '../../../../world/lookdev/photo/core/api';
import { filmicCurve } from '../../../post/tonemap';
import type { Pipeline } from '../../pipeline';
import { MOVING_BASE, MOVING_SLOTS, STRIDE } from '../../city/layout';
import { extendMaterial, inject, type RenderSystem } from '../../shared';
import { PHOTO_NIGHT_GLSL, PN_REACH } from './glsl';
import { photoNightFor, surfaceOf, type PhotoNight, type SURFACES } from './index';
import { bakedLamps } from './lamps';

export interface NightHookOptions {
  ref?: number; gain?: number; kind?: keyof typeof SURFACES;
  /** 0..1 strength of kart shadows on this material. */
  shadows?: number;
  /** True when the host's light layer replaces the engine's static light on an `albedo` surface. */
  replaced?: boolean;
}

const KIND: Record<string, keyof typeof SURFACES> = { road: 'road', verge: 'road', light: 'road', edge: 'wall', fronts: 'wall', crowd: 'figure', trees: 'figure' };
const TYPICAL = { road: 0.11, wall: 0.3, figure: 0.2 };
/** The core lays road strips this far above the route. */
const ROAD_LIFT = 0.08;

interface Stage { night: PhotoNight; users: Set<PhotoContext>; road: Set<PhotoContext>; sys: RenderSystem; pipe?: Pipeline; root: THREE.Object3D | null; lamps: boolean; lift: number }
const stages = new WeakMap<object, Map<string, Stage>>();

/** Ramps on the main route of a stretch, which road strips follow. */
function rampsOf(c: PhotoContext) {
  const near = PN_REACH + 1.5;
  const list = (c.track?.data.ramps ?? []).filter((r) => r.path === 0 && r.height > 0 && r.s > c.stretch.s0 - near && r.s - r.length < c.stretch.s1 + near);
  if (!list.length) return undefined;
  return (x: number, z: number) => {
    const l = c.locate(x, z);
    if (!l) return null;
    let rise = 0, top = 0;
    for (const r of list) {
      const foot = r.s - r.length;
      if (l.s < foot - near || l.s > r.s + near) continue;
      top = Math.max(top, r.height);
      if (l.s > foot && l.s <= r.s) rise = Math.max(rise, rampHeight(r, (l.s - foot) / r.length, l.lateral - r.offset));
    }
    return top > 0 ? { rise, top } : null;
  };
}

/** Distance from a point to the stretch's bounds, sampled once. */
function boundsOf(c: PhotoContext) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let s = c.stretch.s0; s <= c.stretch.s1 + 9; s += 10) {
    const p = c.point(Math.min(s, c.stretch.s1), 0, 0);
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]);
  }
  return (x: number, z: number) => Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1));
}

function stageFor(o: MaterialOpts, c: PhotoContext): Stage | null {
  let all = stages.get(c.race);
  if (!all) stages.set(c.race, (all = new Map()));
  let st = all.get(c.stretch.id);
  if (!st) {
    const night = photoNightFor(c, { ownDecal: false, ramp: rampsOf(c), ground: (x, _y, z) => { const l = c.locate(x, z); return l && l.s > c.stretch.s0 && l.s < c.stretch.s1 ? l.y + S.lift : null; } });
    if (!night) return null;
    const pipe = c.ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
    const name = `lookdev-photo:${c.stretch.id}`, away = boundsOf(c);
    const S: Stage = { night, users: new Set(), road: new Set(), pipe, root: null, lamps: false, lift: ROAD_LIFT, sys: { name: 'photo-night', init() {}, update() {}, preRender(r) {
      // Karts and lights are gathered within 90 m of the camera.
      if (away(r.camera.position.x, r.camera.position.z) > 150) { night.update(r.camera, 0); return; }
      if (!S.root?.parent) S.root = c.race.root.getObjectByName(name) ?? null;
      // Stand down while every layer that casts onto the ground is switched off.
      let shown = !S.root;
      for (const u of S.road.size ? S.road : S.users) shown ||= !!S.root?.getObjectByName(`photo-${u.manifest.layer}-${u.manifest.name}`)?.visible;
      night.update(r.camera, shown ? 1 : 0);
    } } };
    st = S; all.set(c.stretch.id, S);
    pipe?.systems.push(S.sys);
    (globalThis as { __photoNight?: unknown }).__photoNight = night;
  }
  const S = st, map = all;
  const own = bakedLamps(o.baked ?? c.manifest.baked);
  if (own.length && !S.lamps) { S.lamps = true; S.night.setLamps(own); }
  if (o.layer === 'road' && !o.figure) { S.lift = o.surface?.offset ?? ROAD_LIFT; S.road.add(c); S.night.ownDecal = true; }
  if (!S.users.has(c)) {
    S.users.add(c);
    c.onDispose(() => {
      S.users.delete(c); S.road.delete(c);
      S.night.ownDecal = S.road.size > 0;
      if (S.users.size) return;
      S.night.dispose();
      const i = S.pipe?.systems.indexOf(S.sys) ?? -1;
      if (i >= 0) S.pipe!.systems.splice(i, 1);
      if (map.get(c.stretch.id) === S) map.delete(c.stretch.id);
    });
  }
  return S;
}

const medians = new WeakMap<THREE.Texture, number>();
/** Median exposed radiance of a `lit` photograph, or 0 when its pixels can't be read. */
export function litLevel(t: THREE.Texture): number {
  const had = medians.get(t);
  if (had !== undefined) return had;
  let out = 0;
  const img = t.image as (CanvasImageSource & { width?: number; data?: ArrayLike<number> }) | undefined;
  if (img?.width && !img.data && typeof OffscreenCanvas !== 'undefined') {
    try {
      const N = 32, g = new OffscreenCanvas(N, N).getContext('2d', { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, N, N);
      const px = g.getImageData(0, 0, N, N).data, lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), ys: number[] = [];
      for (let i = 0; i < px.length; i += 4) if (px[i + 3]! > 128) ys.push(0.2126 * lin(px[i]!) + 0.7152 * lin(px[i + 1]!) + 0.0722 * lin(px[i + 2]!));
      ys.sort((a, b) => a - b);
      const y = ys[ys.length >> 1] ?? 0;
      if (y > 0) {
        const f = filmicCurve(1);
        let lo = -10, hi = 2;
        for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (f(2 ** m) < y) lo = m; else hi = m; }
        out = 2 ** ((lo + hi) / 2);
      }
    } catch { /* keep the default */ }
  }
  medians.set(t, out);
  return out;
}

const chunk = (n: string) => (THREE.ShaderChunk as unknown as Record<string, string>)[n]!;
const MOVING_END = (MOVING_BASE + MOVING_SLOTS) * STRIDE;

/** Switch off the engine's own moving lights and kart shadows in a lit shader, since the receiver draws both. */
export function dropEngineLive(f: string): string {
  for (const n of ['lights_fragment_begin', 'lights_fragment_end', 'opaque_fragment']) f = f.replace(`#include <${n}>`, () => chunk(n));
  return f
    .replace('if (q >= 1.0) continue;', `if (q >= 1.0 || (id < ${MOVING_END} && uPN[0].z > 0.0)) continue;`)
    .replace('fVis = srFieldKarts(srWorld, fD);', 'fVis = uPN[0].z > 0.0 ? 1.0 : srFieldKarts(srWorld, fD);')
    .replace('fxRichNear(srWorld) &&', 'uPN[0].z <= 0.0 && fxRichNear(srWorld) &&')
    .replace('float dShade = dGnd > 0.5 ? Q_kartShade : 0.0;', 'float dShade = dGnd > 0.5 && uPN[0].z <= 0.0 ? Q_kartShade : 0.0;');
}

/**
 * GLSL that applies the receiver to `col`, an lvalue in scene units. `pos` and `normal` are world space.
 * For `albedo`, `albedo` names the linear reflectance.
 */
export function photoNightCall(a: { col: string; pos?: string; normal?: string; albedo?: string; ref?: string; gain?: string; shadows?: string; typical?: string }) {
  const p = a.pos ?? 'srWorld', n = a.normal ?? 'normalize(srWorldN)', ref = a.ref ?? 'uPNS.x', gain = a.gain ?? 'uPNS.y', k = a.shadows ?? 'uPNS.z';
  const call = a.albedo ? `photoNightAlbedo(pnC, ${a.albedo}, ${p}, ${n}, ${ref}, ${a.typical ?? 'uPNS.w'}, ${gain}, pnS, pnA)` : `photoNightParts(pnC, ${p}, ${n}, ${ref}, ${gain}, -1.0, pnS, pnA)`;
  return `if (uPN[0].z > 0.0) {
  vec3 pnC = ${a.col} * uPN[3].w, pnS, pnA;
  if (${call}) ${a.col} = (pnC * mix(vec3(1.0), pnS, ${k}) + pnA) / uPN[3].w;
}`;
}

/**
 * Add kart shadows and live light to a MeshStandardMaterial that already holds the surface's final
 * static light in `outgoingLight`. Returns the material unchanged by day.
 */
export function photoNightHook<M extends THREE.Material>(m: M, o: MaterialOpts, c: PhotoContext, h: NightHookOptions = {}): M {
  if (!(m as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
  const st = stageFor(o, c);
  if (!st) return m;
  const lit = o.encoding === 'lit', kind = h.kind ?? KIND[o.layer] ?? 'wall';
  const X = c.light?.extra ?? c.light?.manifest?.extra;
  const replaced = !lit && (h.replaced ?? (!!c.light && !o.figure && (X?.mode ?? 'replace') === 'replace'));
  const measured = lit ? litLevel(o.map) * (o.scale ?? 1) : 0;
  const base = surfaceOf({ kind, gain: h.gain });
  // Engine-lit dusk ground sits near 0.1 exposed.
  const ref = h.ref ?? (measured > 0 ? THREE.MathUtils.clamp(measured, 0.03, 1) : lit ? base.ref : TYPICAL[kind] * 0.9);
  const shadows = h.shadows ?? (kind === 'figure' ? 0 : Number(c.manifest.extra?.shadows ?? 1));
  const U = { ...st.night.uniforms, uPNS: { value: new THREE.Vector4(ref, base.gain, shadows, TYPICAL[kind]) } };
  // Surfaces that carry their static light must not take the dusk lamps again.
  const own = lit || replaced;
  return extendMaterial(m, {
    id: `photo-night:${lit ? 'l' : replaced ? 'r' : 'a'}${o.surface?.kind === 'strip' ? 's' : ''}`, order: 2000, uniforms: U,
    apply(sh) {
      let f = inject(sh.fragmentShader, 'common', `${PHOTO_NIGHT_GLSL}\nuniform vec4 uPNS;`);
      if (own) f = `#define SRD_OFF\n${f}`;
      if (!lit) f = dropEngineLive(f);
      // Strips face up whichever way they were wound.
      const call = photoNightCall({ col: 'outgoingLight', normal: o.surface?.kind === 'strip' ? 'normalize(srWorldN) * (srWorldN.y < 0.0 ? -1.0 : 1.0)' : undefined, albedo: lit ? undefined : 'material.diffuseContribution' });
      const write = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );';
      const body = `#ifdef SR_LIT\n${call}\n#endif\n${write}`;
      sh.fragmentShader = f.includes(write) ? f.replace(write, () => body) : f.replace('#include <opaque_fragment>', () => chunk('opaque_fragment').replace(write, () => body));
    },
  });
}
