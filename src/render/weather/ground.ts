import * as THREE from 'three';
import { DEFAULT_WATER_Y } from '../../core/geo';
import type { WorldContext } from '../../core/world-types';
import type { TrackRuntime } from '../../sim/trackTypes';
import type { GroundSampler } from './shelter';

/** Coarse raycast probe of wide, static-looking floors, for scenes that publish no ground data. */
export class SceneGround {
  private floors: { mesh: THREE.Mesh; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  private cache = new Map<number, number | null>();
  private ray = new THREE.Raycaster();
  private hits: THREE.Intersection[] = [];
  private box = new THREE.Box3();
  private level = NaN;
  scanned = -1;
  version = 0;
  get empty(): boolean { return !this.floors.length; }

  constructor(private scene: THREE.Scene) { this.ray.ray.direction.set(0, -1, 0); this.ray.far = 200; }

  scan(): boolean {
    const found: typeof this.floors = [];
    let sig = 0;
    this.scene.updateMatrixWorld();
    this.scene.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || !m.frustumCulled) return;
      const g = m.geometry, p = g?.attributes.position;
      if (!p || (g.index ? g.index.count : p.count) > 60000) return;
      const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
      if (!mat || mat.transparent || mat.type === 'ShaderMaterial' || mat.type === 'RawShaderMaterial') return;
      if (!g.boundingBox) g.computeBoundingBox();
      const b = this.box.copy(g.boundingBox!).applyMatrix4(m.matrixWorld);
      if (b.max.x - b.min.x < 5 || b.max.z - b.min.z < 5) return;
      found.push({ mesh: m, minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z });
      sig += m.id;
    });
    if (found.length === this.floors.length && sig === this.scanned) return false;
    this.floors = found; this.scanned = sig;
    this.cache.clear(); this.version++;
    return true;
  }

  readonly sample: GroundSampler = (x, z, y) => {
    if (!(Math.abs(y - this.level) < 3)) { this.level = y; this.cache.clear(); }
    const i = Math.floor(x / 4), j = Math.floor(z / 4), k = (i + 8192) * 16384 + j + 8192;
    const c = this.cache.get(k);
    if (c !== undefined) return c;
    const px = i * 4 + 2, pz = j * 4 + 2;
    this.ray.ray.origin.set(px, y + 1, pz);
    let best: number | null = null;
    for (const f of this.floors) {
      if (px < f.minX || px > f.maxX || pz < f.minZ || pz > f.maxZ) continue;
      this.hits.length = 0;
      f.mesh.raycast(this.ray, this.hits);
      for (const h of this.hits) if (best === null || h.point.y > best) best = h.point.y;
    }
    this.cache.set(k, best);
    return best;
  };
}

/** Compiled track exposed by the spec runtime. */
interface SolidTrack {
  info: { carrier: boolean; floor: boolean };
  ground(x: number, y: number, z: number, maxUp: number, out: object, o: object): { y: number } | null;
}

export function hostGround(game: WorldContext): { fn: GroundSampler; id: () => unknown; available: () => boolean } {
  const p = { x: 0, y: 0, z: 0 };
  const bare = { floor: false };
  const probe = { y: 0, normal: { x: 0, y: 1, z: 0 }, surface: 'road', ramp: false, launch: 0 };
  return {
    available: () => !!game.race?.track || (!game.sandbox && !!game.inCity),
    id: () => game.race?.track ?? game.world.terrain,
    fn: (x, z, y) => {
      p.x = x; p.y = y; p.z = z;
      const rt = game.race?.track as (TrackRuntime & { track?: SolidTrack }) | undefined;
      const ground = rt?.groundAt(p, 0.5);
      let hit = ground;
      // Glide and rail spans report invisible carriers; keep only real surfaces there.
      if (ground && rt?.track?.ground && (rt.track.info.carrier || rt.track.info.floor)) {
        const solid = rt.track.ground(x, y, z, 0.5, probe, bare);
        hit = solid ? { ...ground, y: solid.y } : null;
      }
      if (hit) return hit.y;
      if (!game.inCity) return null;
      return Math.max(game.world.groundHeight(x, z), DEFAULT_WATER_Y);
    },
  };
}
