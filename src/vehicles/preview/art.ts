/** Renders transparent UI art in the studio: ?standalone=garage&art=1 */
import * as THREE from 'three';
import { ITEMS } from '../core/catalog';
import { createStage, frameBox, visibleBounds } from '../core/stage';
import type { VehicleEnv } from '../core/types';
import { createVehicle, kartModels, racerModels } from '../core/vehicle';
import type { ArtKind } from '../ui';

const itemMods = import.meta.glob<any>('../items/index.ts');
const extraMods = import.meta.glob<any>('../recovery/index.ts');

const SIZES: Record<ArtKind, [number, number]> = { racer: [512, 512], kart: [768, 512], combo: [768, 512], item: [256, 256] };

export async function installArt(renderer: THREE.WebGLRenderer, env: VehicleEnv) {
  const stage = createStage(renderer);
  const cam = new THREE.PerspectiveCamera(26, 1, 0.05, 100);
  const load = async (m: Record<string, () => Promise<any>>) => { const f = Object.values(m)[0]; return f ? f() : null; };
  const items = await load(itemMods), extra = await load(extraMods);
  await items?.preloadItemModels?.(env.assets);

  const list = () => {
    const itemIds: string[] = items?.createItemModel ? [...ITEMS.flatMap((i) => [i.id, ...(i.variants ?? []).map((v) => v.id)]), 'guli', 'tingkat'] : [];
    return { racer: [...racerModels.keys()], kart: [...kartModels.keys()], combo: [...racerModels.keys()], item: [...itemIds, ...(extra?.createRecoveryModel ? ['skip'] : [])] };
  };

  async function shoot(kind: ArtKind, id: string): Promise<string> {
    const [w, h] = SIZES[kind];
    renderer.setSize(w * 2, h * 2, false);
    cam.aspect = w / h;
    let obj: THREE.Object3D, done = () => {};
    cam.fov = kind === 'racer' ? 22 : 26;
    if (kind === 'item') {
      const m = await (id === 'skip' ? extra.createRecoveryModel(env) : items.createItemModel(id, env, { lod: 0, icon: true }));
      m.update?.(1 / 60, 1.0);
      obj = m.object; done = () => m.dispose?.();
      stage.pivot.add(obj);
      const iv = id !== 'skip' ? items.itemIconView?.(id) : null;
      const half = m.size ? new THREE.Vector3(m.size.x, m.size.y, m.size.z).multiplyScalar(0.5) : null;
      const box = half ? new THREE.Box3(half.clone().negate(), half) : visibleBounds(obj);
      frameBox(cam, box, iv?.azimuth ?? -35, iv?.elevation ?? 14, 1.6);
    } else {
      const v = await createVehicle(env, kind === 'kart' ? { racerId: null, kartId: id, stockPaint: true } : kind === 'racer' ? { racerId: id, kartId: 'proxy' } : { racerId: id });
      v.setLod(0);
      v.state.time = 0.7;
      for (let i = 0; i < 40; i++) v.step(1 / 60);
      obj = v.root; done = () => v.dispose();
      stage.pivot.add(obj);
      if (kind === 'racer') {
        v.kart.object.traverse((o: any) => { if (o.isMesh && isUnder(o, v.kart.object, v.racer!.object)) o.visible = false; });
        // Frame head and shoulders from the posed geometry; the hint only sets depth.
        const pr = v.racer!.portrait, head = v.racer!.rig.bones.head.getWorldPosition(new THREE.Vector3());
        const top = visibleBounds(v.racer!.object).max.y;
        const wide = v.racer!.style?.kind === 'wide';
        const half = wide ? 0.42 : THREE.MathUtils.clamp((top - 0.7) * 0.56, 0.3, 0.42);
        const t = new THREE.Vector3(0, top - half * 0.8, pr ? pr.target[2] : head.z - 0.05);
        const az = THREE.MathUtils.degToRad(-28), d = half / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
        cam.position.set(Math.sin(az) * d, d * 0.08, -Math.cos(az) * d).add(t);
        cam.lookAt(t); cam.updateProjectionMatrix();
      } else frameBox(cam, visibleBounds(obj), -38, 14, 1.3);
    }
    // Key light from the camera side.
    cam.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const back = cam.getWorldDirection(new THREE.Vector3()).negate();
    stage.key.position.copy(back).multiplyScalar(4).addScaledVector(right, -3).setY(5);
    stage.rim.position.copy(back).multiplyScalar(-4).addScaledVector(right, 3).setY(2.5);
    stage.fill.position.copy(back).multiplyScalar(3).addScaledVector(right, 4).setY(1);
    renderer.setClearColor(0, 0);
    renderer.render(stage.scene, cam);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high';
    if (kind === 'racer') g.drawImage(renderer.domElement, 0, 0, w, h);
    else {
      const full = document.createElement('canvas'); full.width = w * 2; full.height = h * 2;
      const fg = full.getContext('2d', { willReadFrequently: true })!; fg.drawImage(renderer.domElement, 0, 0);
      const r = alphaBounds(fg.getImageData(0, 0, full.width, full.height));
      const k = Math.min(w / r.w, h / r.h) * 0.86;
      g.drawImage(full, r.x, r.y, r.w, r.h, (w - r.w * k) / 2, (h - r.h * k) / 2, r.w * k, r.h * k);
    }
    obj.removeFromParent(); done();
    return c.toDataURL('image/webp', 0.9);
  }
  (window as any).garageArt = { list, shoot };
}

function isUnder(o: THREE.Object3D, root: THREE.Object3D, except: THREE.Object3D) {
  for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (p === except) return false;
  return true;
}

function alphaBounds(d: ImageData) {
  let x0 = d.width, y0 = d.height, x1 = 0, y1 = 0;
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) if (d.data[(y * d.width + x) * 4 + 3] > 8) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < x0 ? { x: 0, y: 0, w: d.width, h: d.height } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
