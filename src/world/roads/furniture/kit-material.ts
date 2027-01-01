import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { assetIO } from '../../../core/assets-io';
import { guardedRead } from '../../../core/guardedAsset';
import type { ChannelMaterial, LayerHost } from '../kit/layer';
import { kitTextures, sharePropProgram } from '../materials/props';

export const KIT_ASSETS = ['roads/furniture/kit-detail.ktx2', 'roads/furniture/kit-normal.ktx2'];

/** Loads the scanned atlases. The material renders flat until they arrive, or for good when they are missing. */
export async function loadKitTextures(host: LayerHost) {
  if (!host.renderer) return;
  let loader: KTX2Loader | null = null;
  try {
    const bufs = await Promise.all(KIT_ASSETS.map((a) => guardedRead(a, () => assetIO.read(a))));
    if (bufs.some((b) => b.byteLength < 64 || new DataView(b).getUint8(1) !== 0x4b)) return;
    const L = (loader = new KTX2Loader().detectSupport(host.renderer));
    const tex = await Promise.all(bufs.map((b) => new Promise<THREE.CompressedTexture>((ok, no) => L.parse(b, ok, no))));
    tex.forEach((t, i) => {
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = Math.min(host.quality === 'low' ? 2 : 4, host.renderer!.capabilities.getMaxAnisotropy());
      t.needsUpdate = true;
      kitTextures[i ? 'fkNormal' : 'fkDetail'].value = t;
    });
  } catch { /* keep the flat fallback */ } finally { loader?.dispose(); }
}

/** One PBR material for the prop kit: scanned detail at real scale, edge wear, splash grime and baked self-occlusion. */
export function createKitMaterial(host: LayerHost): ChannelMaterial {
  const night = (host.shared.uniforms.rdNight as THREE.IUniform | undefined) ?? { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  mat.name = 'road-furniture-kit';
  sharePropProgram(mat, 'kit', host, { night });
  return { material: host.shared.adopt(mat, { wettable: 0.5 }), castShadow: true, receiveShadow: true, update: (e) => { night.value = e.night; } };
}
