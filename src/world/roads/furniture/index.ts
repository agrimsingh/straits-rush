import * as THREE from 'three';
import type { ChannelMaterial, LayerHost, LayerView } from '../kit/layer';
import { sharePropProgram } from '../materials/props';
import type { KitTile } from './kit-chunks';
import { createKitMaterial, loadKitTextures } from './kit-material';
import { KitView } from './kit-view';
import { signsOf } from './plan';
import { paintAtlas } from './signs';

/** One atlas material for stop boards and back-lit posters; surf.y is the night emission. */
function createMaterial(host: LayerHost): ChannelMaterial {
  const tex = new THREE.CanvasTexture(paintAtlas(signsOf(host.city), host.quality === 'high' || host.quality === 'ultra' ? 2048 : 1024));
  tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, host.renderer?.capabilities.getMaxAnisotropy() ?? 4);
  const night = (host.shared.uniforms.rdNight as THREE.IUniform | undefined) ?? { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ color: 0xc8c8c8, roughness: 0.4, metalness: 0 });
  mat.name = 'road-furniture-signs';
  sharePropProgram(mat, 'board', host, { night, atlas: { value: tex } });
  return { material: host.shared.adopt(mat, { wettable: 0.3 }), castShadow: false, receiveShadow: true, update: (e) => { night.value = e.night; } };
}

let kit: ChannelMaterial | null = null;
let fx = 0, fz = 0;

const view: LayerView = {
  init(host) { kit = createKitMaterial(host); return loadKitTextures(host); },
  material: (_ch, host) => createMaterial(host),
  onTile(data: KitTile, _tile, group) {
    if (!kit) return;
    const v = new KitView(data, kit.material);
    v.update(fx, fz);
    group.add(v.mesh, v.near);
    return () => v.update(fx, fz);
  },
  update(env, focus) { fx = focus.x; fz = focus.z; kit?.update?.(env); },
};
export default view;
