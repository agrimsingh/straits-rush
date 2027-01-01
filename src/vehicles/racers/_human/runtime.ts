import * as THREE from 'three';
import { forgetFailure, retryImport } from '../../../core/loadGuard';
import { capLights } from '../../core/renderBridge';
import { bindSkin, createRig, type ExtraBone } from '../../core/rig';
import type { Lod, RacerInstance, VehicleEnv } from '../../core/types';
import type { RigStyle } from '../../rig/animator';
import type { HumanOpts } from './index';
import { HAND_FRAME, WRISTS } from './hands';
import { humanMaterial, type Maps } from './material';
import { assetPath, decodePack, quantize, specHash, toGeometry, type BoneOpts, type PackedMesh } from './pack';
import type { HumanSpec } from './spec';

interface Shared { geo: (THREE.BufferGeometry | null)[]; packed: PackedMesh[]; bones: ExtraBone[]; boneOpts: BoneOpts; maps: Maps | null; hero?: THREE.Material; far?: THREE.Material;
  /** Encoded full-size maps, kept while only half-size ones are loaded. */
  pending?: Uint8Array[] }
const cache = new Map<string, Promise<Shared>>();

function prep(t: THREE.Texture, srgb: boolean) {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = false; t.anisotropy = 8; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true; t.userData.shared = true;
  return t;
}

const RIVAL_TEXTURE = 512;
async function decodeImage(b: Uint8Array, max = Infinity) {
  const type = b[0] === 0x52 ? 'image/webp' : b[0] === 0x89 ? 'image/png' : 'image/jpeg';
  let bmp = await createImageBitmap(new Blob([b as BlobPart], { type }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  if (bmp.width > max) {
    const small = await createImageBitmap(bmp, { resizeWidth: max, resizeHeight: max, resizeQuality: 'high', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    bmp.close(); bmp = small;
  }
  return new THREE.Texture(bmp);
}
async function decodeMaps(images: Uint8Array[], max?: number): Promise<Maps> {
  const [a, n, o] = await Promise.all(images.map((b) => decodeImage(b, max)));
  return { albedo: prep(a, true), normal: prep(n, false), orm: prep(o, false) };
}
function upgrade(sh: Shared) {
  const images = sh.pending, old = sh.maps;
  if (!images || !old) return;
  sh.pending = undefined;
  decodeMaps(images).then((m) => {
    sh.maps = m;
    for (const mat of [sh.hero, sh.far] as (THREE.MeshStandardMaterial | undefined)[]) {
      if (!mat) continue;
      mat.map = m.albedo; mat.normalMap = m.normal; mat.roughnessMap = mat.metalnessMap = mat.aoMap = m.orm;
    }
    for (const t of Object.values(old) as THREE.Texture[]) { t.dispose(); (t.image as ImageBitmap).close(); }
  }).catch((e) => console.warn(`human textures: ${(e as Error).message}`));
}

function dataTex(rgb: Uint8Array, n: number) {
  const d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { d[i * 4] = rgb[i * 3]; d[i * 4 + 1] = rgb[i * 3 + 1]; d[i * 4 + 2] = rgb[i * 3 + 2]; d[i * 4 + 3] = 255; }
  return new THREE.DataTexture(d, n, n);
}

async function load(spec: HumanSpec, env: VehicleEnv, rival: boolean): Promise<Shared> {
  const gfx = !!env.renderer;
  const live = env.studio && typeof location !== 'undefined' && /[?&]live=1/.test(location.search);
  const buf = live || !gfx ? null : await env.assets.tryLoad(env.assets.binary(assetPath(spec.id)));
  const pk = buf && decodePack(buf);
  let sh: Shared;
  if (pk && pk.hash === specHash(spec)) {
    sh = { geo: [null, null, null], packed: pk.lods, bones: pk.bones, boneOpts: pk.boneOpts, maps: await decodeMaps(pk.images, rival ? RIVAL_TEXTURE : Infinity) };
    if (rival) sh.pending = pk.images.map((b) => b.slice());
  } else {
    if (gfx && !live) console.warn(`human ${spec.id}: no current bake at ${assetPath(spec.id)}, generating at runtime`);
    const g = (await retryImport('gen', () => import('./gen'), (m) => !!m.generate, 1)).generate(spec);
    let maps: Maps | null = null;
    if (gfx) { const A = g.atlas(); maps = { albedo: prep(dataTex(A.albedo, A.size), true), normal: prep(dataTex(A.normal, A.size), false), orm: prep(dataTex(A.orm, A.size), false) }; }
    sh = { geo: [null, null, null], packed: g.lods.map(quantize), bones: g.bones, boneOpts: g.boneOpts, maps };
  }
  return sh;
}

export async function buildHuman(spec: HumanSpec, o: HumanOpts, env: VehicleEnv, rival = false): Promise<RacerInstance> {
  const key = spec.id + (env.renderer ? "" : ":cpu");
  let p = cache.get(key);
  if (!p) cache.set(key, (p = forgetFailure(cache, key, load(spec, env, rival))));
  const sh = await p;
  if (!rival) upgrade(sh);
  const rig = createRig([...sh.bones, ...(o.bones ?? [])], WRISTS);
  for (const k in sh.boneOpts) rig.extra[k].userData.rig = sh.boneOpts[k];
  sh.far ??= capLights(humanMaterial(sh.maps, false, env.materials));
  const mesh = bindSkin(geoFor(sh, 2), sh.far, rig);
  mesh.name = `human-${spec.id}`;
  const g = new THREE.Group();
  g.add(rig.root, mesh);
  const style: RigStyle = { handForward: HAND_FRAME.fwd, handThumb: HAND_FRAME.thumb, recline: 0.1, fist: 0.5, ...o.style };
  const inst: RacerInstance = {
    object: g, rig, style, portrait: { target: [0, 0.87, 0.1], distance: 2.2 },
    setLod(l: Lod) {
      mesh.geometry = geoFor(sh, l);
      mesh.material = l === 0 && !rival ? (sh.hero ??= humanMaterial(sh.maps, true, env.materials)) : sh.far!;
      mesh.castShadow = l === 0; mesh.receiveShadow = l < 2;
    },
    dispose() { g.removeFromParent(); rig.skeleton.dispose(); },
  };
  o.setup?.(inst, env);
  return inst;
}

function geoFor(sh: Shared, l: number) { return (sh.geo[l] ??= toGeometry(sh.packed[l])); }
