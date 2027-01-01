import * as THREE from 'three';
import { forgetFailure } from '../../../core/loadGuard';
import { capLights } from '../../core/renderBridge';
import { bindSkin, createRig } from '../../core/rig';
import type { BuildOpts, Lod, RacerInstance, VehicleEnv } from '../../core/types';
import type { HumanOpts } from '../../racers/_human';
import { HAND_FRAME } from '../../racers/_human/hands';
import { farDriverGeometry } from '../../racers/_human/material';
import { decodeLod, parseDriver, span, type DriverFile } from './format';
import { driverMaterial, type DriverMaps, type DriverTier } from './material';

interface Shared { file: DriverFile; geo: Map<number, Promise<THREE.BufferGeometry>>; sets: Map<number, Promise<{ maps: DriverMaps | null; mats: Partial<Record<DriverTier, THREE.Material>> }>> }
const cache = new Map<string, Promise<Shared | null>>();

async function image(b: Uint8Array, max: number, srgb: boolean, tile = false) {
  let bmp = await createImageBitmap(new Blob([b as BlobPart], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  if (bmp.width > max) {
    const small = await createImageBitmap(bmp, { resizeWidth: max, resizeHeight: max, resizeQuality: 'high', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    bmp.close(); bmp = small;
  }
  const t = new THREE.Texture(bmp);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = false; t.anisotropy = 8; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true; t.userData.shared = true;
  return t;
}

function load(path: string, env: VehicleEnv) {
  let p = cache.get(path);
  if (!p) {
    p = env.assets.tryLoad(env.assets.binary(path)).then((buf) => {
      const file = buf && parseDriver(buf);
      return file ? { file, geo: new Map(), sets: new Map() } : null;
    });
    cache.set(path, forgetFailure(cache, path, p));
  }
  return p;
}

/** Returns null when the baked driver is unavailable. */
export async function buildDriver(path: string, o: HumanOpts, env: VehicleEnv, b: BuildOpts): Promise<RacerInstance | null> {
  const sh = await load(path, env);
  if (!sh) return null;
  const H = sh.file.header, level = env.quality.level;
  const focused = b.hero ?? (env.studio && !b.seed);
  const hero = level >= 2 && b.minLod === 0 && !b.rival && focused;
  const size = !env.renderer ? 0 : hero ? 4096 : b.rival || b.minLod > 0 ? 512 : 1024;
  let set = sh.sets.get(size);
  if (!set) {
    set = (async () => {
      if (!size) return { maps: null, mats: {} };
      const [albedo, normal, orm, detail] = await Promise.all(H.images.map((s, i) => image(span(sh.file, s), size, i === 0, i === 3)));
      return { maps: { albedo, normal, orm, detail }, mats: {} };
    })();
    sh.sets.set(size, set);
  }
  const geo = (i: number) => { let g = sh.geo.get(i); if (!g) sh.geo.set(i, (g = decodeLod(sh.file, i))); return g; };
  const [S, geos] = await Promise.all([set, Promise.all([geo(hero ? 0 : b.minLod > 0 ? 2 : 1), geo(2), geo(3)])]);
  const mat = (t: DriverTier) => (S.mats[t] ??= t === 'far' ? capLights(driverMaterial(S.maps, t, H, env.materials)) : driverMaterial(S.maps, t, H, env.materials));

  const rig = createRig([...H.bones, ...(o.bones ?? [])], H.overrides);
  for (const k in H.boneOpts) rig.extra[k].userData.rig = H.boneOpts[k];
  const mesh = bindSkin(S.maps ? farDriverGeometry(geos[2]) : geos[2], mat('far'), rig);
  mesh.name = `herodriver-${H.id}`;
  const g = new THREE.Group();
  g.add(rig.root, mesh);
  const inst: RacerInstance = {
    object: g, rig, portrait: { target: [0, 0.87, 0.12], distance: 2.2 },
    // The seated lean is modelled into the bind pose.
    style: { handForward: HAND_FRAME.fwd, handThumb: HAND_FRAME.thumb, recline: 0.03, fist: 0.5, ...o.style },
    setLod(l: Lod) {
      const t = l === 0 && !b.rival ? (hero ? 'hero' : 'near') : 'far';
      mesh.geometry = t === 'far' && S.maps ? farDriverGeometry(geos[l]) : geos[l];
      mesh.material = mat(t);
      mesh.castShadow = l === 0; mesh.receiveShadow = l < 2;
    },
    dispose() { g.removeFromParent(); rig.skeleton.dispose(); },
  };
  o.setup?.(inst, env);
  return inst;
}
