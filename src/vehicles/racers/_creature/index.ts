/**
 * Runtime for creatures baked by tools/vehicles/creatures. A racer entry is one line:
 *   export default creatureRacer('mika', { portrait: { target: [0, 1, 0.1] } });
 */
import * as THREE from 'three';
import { forgetFailure } from '../../../core/loadGuard';
import { vehiclesSave } from '../../../perf/mem/vehicles/gate';
import { fixed } from '../../../perf/mem/vehicles/fixed';
import { LazyLods, levelOr, refetcher } from '../../../perf/mem/vehicles/lazyLods';
import type { V3 } from '../../core/fit';
import { proxyRacer } from '../../core/proxies';
import { capLights, makeLightInfo, readLightInfo } from '../../core/renderBridge';
import { bindSkin, createRig } from '../../core/rig';
import type { BuildOpts, DriveState, Lod, RacerInstance, RacerModelDef, Rig, VehicleEnv } from '../../core/types';
import { configureBone, motionSignals, type BoneOptions, type MotionSignals, type RigStyle } from '../../rig';
import { coatMaterial, coatPath, trackCoat } from '../../coat';
import { decodeHalf } from './downscale';
import { decodeLods, parseCreature, span, type CreatureFile, type CreatureHeader } from './format';
import { createCreatureMaterial, setNightFill } from './material';
import { createCreatureMotion, type CreatureMotionOpts } from './motion';

export type { CreatureMotionOpts };

export interface CreatureAsset { header: CreatureHeader; lods: THREE.BufferGeometry[]; material: THREE.Material }

export interface CreatureOpts {
  /** Asset path. Defaults to vehicles/racers/<id>/<id>.bin */
  asset?: string;
  style?: RigStyle;
  portrait?: { target: V3; distance?: number };
  /** Overrides for the tail limits and softened celebrations; false turns them off. */
  motion?: CreatureMotionOpts | false;
  /** Extra per-frame motion, after the shared animator. */
  animate?(dt: number, s: DriveState, rig: Rig, signals: MotionSignals | undefined): void;
  onBuild?(racer: RacerInstance, opts: BuildOpts): void;
}

/** Rivals share textures no larger than this. */
const RIVAL_TEXTURE = 512;

interface Entry { asset: CreatureAsset; full: boolean; upgrade(): void; lazy?: LazyLods<THREE.BufferGeometry> }

type Reread = ReturnType<typeof refetcher<CreatureFile>>;
/** Rivals held to LOD 1 or coarser never show the dense meshes. */
const dense = (i: number) => i === 0 || i === 3;
function deferDense(reread: Reread, lods: THREE.BufferGeometry[]) {
  const lazy = new LazyLods(lods);
  for (let i = 0; i < lods.length; i++) if (dense(i)) lazy.defer(i, () => reread(async (f) => (await decodeLods(f, (n) => n !== i))[i]));
  return lazy;
}
const mapsOf = (f: CreatureFile) => [span(f, f.header.tex[0]).slice(), span(f, f.header.tex[1]).slice()];
const cache = new Map<string, Promise<Entry>>();
const light = makeLightInfo(), lightIn = { night: 0, sunDir: { x: 0, y: 1, z: 0 } };

async function decode(bytes: Uint8Array, srgb: boolean, half: number, env: VehicleEnv, rows = half): Promise<THREE.Texture> {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/webp' });
  const t = half ? await decodeHalf(blob, half, env.renderer ?? null, rows)
    : new THREE.Texture(await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));
  t.flipY = false;
  t.premultiplyAlpha = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.userData.shared = true;
  t.needsUpdate = true;
  return fixed(t, 'creature');
}

function load(env: VehicleEnv, path: string, half: boolean, exact = false, coarse = false): Promise<Entry> {
  const own = exact ? null : coatPath(path);
  if (own) return load(env, own, half, true, coarse).catch(() => load(env, path, half, true, coarse));
  const e = loadOne(env, path, half, coarse && !env.studio && vehiclesSave());
  return coarse ? e : e.then(async (x) => { if (x.lazy) await Promise.all([x.lazy.need(0), x.lazy.need(3)]); return x; });
}

function loadOne(env: VehicleEnv, path: string, half: boolean, coarse: boolean): Promise<Entry> {
  let p = cache.get(path);
  if (!p) {
    p = (async () => {
      const f = parseCreature(await env.assets.binary(path));
      const h = f.header;
      const maps = [span(f, h.tex[0]).slice(), span(f, h.tex[1]).slice()];
      half &&= (h.res ?? 1024) > RIVAL_TEXTURE;
      const read = (size: number) => Promise.all([decode(maps[0], true, size, env), decode(maps[1], false, size, env, h.coat ? size * 9 / 8 : size)]);
      const [lods, [color, data]] = await Promise.all([decodeLods(f, coarse && h.lods.length > 1 ? dense : undefined), read(half ? h.res ?? 1024 : 0)]);
      env.assets.release(path);
      const material = h.coat ? coatMaterial(color, data, h, env) : createCreatureMaterial(color, data, h.material, env.materials);
      // Only a rival that later becomes the followed racer needs these again.
      const reread = lods[0] ? null : refetcher(env.assets, path, parseCreature);
      if (!half || reread) maps.length = 0;
      const e: Entry = {
        lazy: reread ? deferDense(reread, lods) : undefined,
        asset: { header: h, lods, material }, full: !half,
        upgrade() {
          if (e.full) return;
          e.full = true;
          (reread ? reread(mapsOf).then((m) => { maps.push(...m); return read(0); }) : read(0)).then(([c, d]) => {
            const u = material.userData.creature;
            for (const [k, t] of [['uCrColor', c], ['uCrData', d]] as const) {
              const old = u[k].value as THREE.Texture;
              u[k].value = t;
              old.dispose(); (old.image as ImageBitmap).close?.();
            }
            maps.length = 0;
          }).catch((err) => console.warn(`creature ${h.id}: ${(err as Error).message}`));
        },
      };
      return e;
    })();
    cache.set(path, forgetFailure(cache, path, p));
  } else if (!half) p.then((e) => e.upgrade(), () => {});
  return p;
}

/** Load (once) and share geometry and material for a creature. `half` allows rival-size textures. */
export async function loadCreature(env: VehicleEnv, path: string, half = false, coarse = false): Promise<CreatureAsset> {
  return (await load(env, path, half, false, coarse)).asset;
}

/** Night fill for a coated creature that has its own runtime. */
export function coatFill(a: CreatureAsset): RacerInstance['update'] {
  if (!a.header.coat) return undefined;
  return (_dt, s) => {
    lightIn.night = s.night ?? 0;
    readLightInfo(lightIn, light);
    setNightFill(a.material, a.header.material, light.night, light.exposureComp);
  };
}

export function trackCreature(env: VehicleEnv, mesh: THREE.SkinnedMesh, path: string, a: CreatureAsset) {
  trackCoat(mesh, path, a, async (p) => { cache.delete(p); env.assets.release(p); return (await load(env, p, false, true)).asset; });
}

/**
 * Whether to start with half-size textures. The build call does not say who is a rival, so on low
 * and medium quality every in-game creature starts small and the followed one upgrades on its first frame.
 */
export function startsHalf(env: Pick<VehicleEnv, 'studio' | 'quality'>, minLod: Lod): boolean {
  return minLod > 0 || (!env.studio && (env.quality?.level ?? 2) <= 1);
}

export function instantiateCreature(a: CreatureAsset, o: CreatureOpts, minLod: Lod): RacerInstance {
  const rig = createRig(a.header.bones, a.header.overrides);
  for (const [n, opts] of Object.entries(a.header.rig)) configureBone(rig, n, opts as BoneOptions);
  const object = new THREE.Group();
  object.name = `creature-${a.header.id}`;
  object.add(rig.root);
  // One skinned mesh; changing LOD swaps its geometry.
  const mesh = bindSkin(a.lods[minLod], a.material, rig);
  mesh.name = a.header.id;
  object.add(mesh);
  const animate = o.animate;
  const motion = o.motion === false ? null : createCreatureMotion(rig, o.style, o.motion ?? {}, a.header.rig);
  return {
    object, rig,
    style: o.style,
    portrait: o.portrait,
    setLod(l) {
      mesh.geometry = levelOr(a.lods, l);
      mesh.castShadow = l === 0;
      mesh.receiveShadow = l < 2;
    },
    update(_dt, s) {
      lightIn.night = s.night ?? 0;
      readLightInfo(lightIn, light);
      setNightFill(a.material, a.header.material, light.night, light.exposureComp);
    },
    postAnimate(dt, s) {
      const sig = motionSignals(rig);
      if (motion && sig) motion(dt, s, sig);
      animate?.(dt, s, rig, sig);
    },
    dispose() { rig.skeleton.dispose(); },
  };
}

export function creatureRacer(id: string, o: CreatureOpts = {}): RacerModelDef {
  return {
    id,
    async build(env, opts) {
      let e: Entry;
      const path = o.asset ?? `vehicles/racers/${id}/${id}.bin`;
      try {
        e = await load(env, path, !!opts.rival || startsHalf(env, opts.minLod), false, opts.minLod > 0);
      } catch (err) {
        if (env.studio) throw err;
        console.warn(`creature ${id}: ${(err as Error).message}; using proxy`);
        return proxyRacer.build(env, opts);
      }
      if (opts.rival) capLights(e.asset.material);
      const r = instantiateCreature(e.asset, o, opts.minLod);
      if (!e.full && opts.minLod === 0) {
        const base = r.update!;
        r.update = (dt, s) => { if (s.focus && !e.full) e.upgrade(); base(dt, s); };
      }
      trackCreature(env, r.object.children[1] as THREE.SkinnedMesh, path, e.asset);
      o.onBuild?.(r, opts);
      return r;
    },
  };
}
