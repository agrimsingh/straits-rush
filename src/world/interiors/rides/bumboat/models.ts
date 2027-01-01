import * as THREE from 'three';
import { addWake, type WakeEmitter } from '../../../../render/lighting/shared';
import { yieldFrame } from '../../kit/atlas';
import { BOARDING, buildBoatGeometry, DIM, seats } from './boat';
import { boatLook, type BoatLook } from './material';
import type { BoatData, TrafficLike } from './types';

export interface Model {
  root: THREE.Group;
  /** The part that bobs; passengers and the camera attach here. */
  hull: THREE.Object3D;
  data: BoatData;
  shared: boolean;
  update(t: number, speed: number, night: number, calm: boolean): void;
  dispose(): void;
}

/** Supplies boats from traffic when it can, otherwise from the built-in model. */
export class Models {
  private look: BoatLook | null = null;
  private geo: Promise<THREE.BufferGeometry> | null = null;
  constructor(private traffic: TrafficLike | undefined) {}

  get material() { return (this.look ??= boatLook()); }

  async create(): Promise<Model> {
    if (this.traffic?.createBoat) {
      try { return wrap(await this.traffic.createBoat({ detail: 'hero' })); } catch (e) { console.warn('[bumboat] traffic boat unavailable, using the built-in one', e); }
    }
    const geo = await (this.geo ??= buildBoatGeometry(true, yieldFrame)), look = this.material;
    const root = new THREE.Group(), mesh = new THREE.Mesh(geo, look.mat);
    root.name = 'bumboat'; mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.reflection = true;
    root.add(mesh);
    let wake: WakeEmitter | null = null;
    return {
      root, hull: mesh, shared: false, data: { ...DIM, seats: seats(), boarding: { ...BOARDING } },
      update(t, speed, night, calm) {
        look.setNight(night);
        const k = calm ? 0 : 1;
        mesh.position.y = k * (0.035 * Math.sin(t * 1.2) + 0.015 * Math.sin(t * 2.1 + 1));
        mesh.rotation.set(k * (0.006 * Math.sin(t * 0.95) + 0.0015 * speed), 0, k * 0.014 * Math.sin(t * 1.1 + 2));
        wake ??= addWake(root.position, 3.5);
        Object.assign(wake.position, { x: root.position.x, y: root.position.y, z: root.position.z });
        wake.strength = 0.6 * Math.min(1, speed / 4); wake.enabled = root.visible;
      },
      dispose() { wake?.release(); root.removeFromParent(); },
    };
  }

  dispose() {
    void this.geo?.then((x) => x.dispose()); this.geo = null; this.look?.mat.dispose(); this.look = null;
  }
}

function wrap(obj: THREE.Object3D): Model {
  const root = new THREE.Group(), data = obj.userData as BoatData;
  root.name = 'bumboat'; root.add(obj);
  const hull = obj.children.find((c) => (c as THREE.Mesh).isMesh && c.castShadow) ?? obj;
  return {
    root, hull, data, shared: true,
    update(t, speed, _night, calm) {
      // Traffic's pitch grows with speed; cap it so faster cruising stays level.
      data.update?.(t, Math.min(speed, 4));
      if (calm && hull !== obj) { hull.position.y = 0; hull.rotation.set(0, 0, 0); }
      else if (hull !== obj) { hull.rotation.x *= 0.6; hull.rotation.z *= 0.6; hull.position.y *= 0.7; }
    },
    dispose() { root.removeFromParent(); data.dispose?.(); },
  };
}
