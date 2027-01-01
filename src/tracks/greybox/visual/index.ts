import * as THREE from 'three';
import type { GreyboxLayout } from '../layout/types';
import { overlayBatch, overlayMaterial } from './features';
import { buildBackdrop, buildFixtures } from './fixtures';
import { Batch } from './geom';
import { backdropMaterial, canalMaterial, LightRig, makeSunDir, waterMaterial } from './lighting';
import { fenceMaterial, makeNoise, MAX_GRID, structureMaterial, surfaceMaterial, type SurfaceUniforms } from './materials';
import { buildProps, InstancedProps } from './props';
import { buildRoads, surfBatch } from './road';
import { Signs } from './signs';
import { buildOccupancy, headingAt, Track } from './track';
import type { GreyboxVisual } from './types';

export * from './types';

const NAME = ['road', 'shoulder', 'road-side', 'shoulder-side'];

/** Start line sits on the loop seam when the grid is just behind it, else just ahead of pole position. */
function startLine(main: Track, layout: GreyboxLayout): number {
  if (!layout.spawns.length) return 0;
  const s = main.project(layout.spawns[0]).s;
  const toSeam = main.delta(s, 0);
  if (main.ribbon.closed && toSeam > 0.5 && toSeam < 40) return 0;
  return main.sWrap(s + 5);
}

export function buildGreyboxVisual(layout: GreyboxLayout): GreyboxVisual {
  const root = new THREE.Group();
  root.name = 'greybox-visual';
  const tracks = layout.ribbons.filter((r) => r.samples.length > 1).map((r, i) => new Track(r, i));
  const main = tracks[0];
  const occ = buildOccupancy(layout, tracks);
  const startS = main ? startLine(main, layout) : 0;

  const grid = Array.from({ length: MAX_GRID }, () => new THREE.Vector4());
  let lo = 6, hi = -6;
  const spawns = main ? layout.spawns.slice(0, MAX_GRID) : [];
  spawns.forEach((p, i) => {
    const q = main.project(p);
    const d = main.delta(startS, q.s);
    grid[i].set(d, q.off, 0, 0);
    lo = Math.min(lo, d - 5);
    hi = Math.max(hi, d + 5);
  });
  const uniforms: SurfaceUniforms = {
    uNoise: { value: makeNoise() },
    uTime: { value: 0 },
    uStart: { value: new THREE.Vector4(startS, 0, main ? (main.ribbon.closed ? main.L : main.L * 4 + 1000) : 1000, 0) },
    uGrid: { value: grid },
    uGridN: { value: spawns.length },
    uGridBox: { value: new THREE.Vector4(Math.min(lo, -6), hi, 0, 0) },
  };

  const start = main ? main.sample(startS) : null;
  const sunDir = makeSunDir(start ? headingAt(start) : 0);
  const focus0 = start ? new THREE.Vector3(start.pos.x, start.pos.y, start.pos.z) : new THREE.Vector3();

  const mesh = (name: string, src: Batch | THREE.BufferGeometry, mat: THREE.Material, cast: boolean, recv = true) => {
    if (src instanceof Batch && !src.count) return null;
    const m = new THREE.Mesh(src instanceof Batch ? src.build() : src, mat);
    m.name = name;
    m.castShadow = cast;
    m.receiveShadow = recv;
    root.add(m);
    return m;
  };
  const offset = (mat: THREE.Material, k: number) => {
    if (k) {
      mat.polygonOffset = true;
      mat.polygonOffsetFactor = k * 0.5;
      mat.polygonOffsetUnits = k * 2;
    }
    return mat;
  };

  const road = buildRoads(layout, tracks, occ);
  road.layers.forEach((b, i) => mesh(NAME[i], b, offset(surfaceMaterial(uniforms), 1 + i * 2), i === 0 || i === 2));

  const solid = new Batch(['aA']);
  solid.cur.aA = [0, 0.7, 0, 0];
  const over = overlayBatch();
  const ramps = buildFixtures(layout, tracks, occ, solid, road.water, road.fence, surfBatch(), over);
  ramps.append(road.marks);
  mesh('ramps', ramps, surfaceMaterial(uniforms), true);
  const struct = structureMaterial(uniforms);
  const fence = mesh('fence', road.fence, fenceMaterial(), false);
  if (fence) fence.renderOrder = 1;

  const atlas = new Signs();
  const signB = new Batch();
  const inst = buildProps({ layout, tracks, occ, road, solid, signs: signB, atlas, startS, over }, struct, uniforms.uTime);
  const om = mesh('markings', over, overlayMaterial(uniforms), false);
  if (om) om.renderOrder = -1;
  solid.append(road.deck);
  solid.append(road.walls);
  mesh('structures', solid, struct, true);
  const props = inst.filter((i) => i.list.length).map((i) => new InstancedProps(i));
  for (const p of props) root.add(p.mesh);
  mesh('signs', signB, new THREE.MeshStandardMaterial({ map: atlas.texture, roughness: 0.55, color: new THREE.Color(0.9, 0.9, 0.9) }), false);

  mesh('backdrop', buildBackdrop(layout), backdropMaterial(sunDir, layout.baseY), false, false);
  mesh('water', road.water, canalMaterial(uniforms.uNoise.value, uniforms.uTime), false, true);

  // Sea follows the camera in plan.
  const sea = new THREE.RingGeometry(0, 12000, 48, 6);
  sea.rotateX(-Math.PI / 2);
  const bb = layout.bounds;
  const seaMesh = mesh('sea', sea, waterMaterial(sunDir, uniforms.uNoise.value, uniforms.uTime), false, false)!;
  seaMesh.position.set((bb.minX + bb.maxX) / 2, layout.baseY, (bb.minZ + bb.maxZ) / 2);
  seaMesh.frustumCulled = false;

  const rig = new LightRig(sunDir, uniforms.uNoise.value, uniforms.uTime, focus0);

  return {
    root,
    sunDir,
    update(dt, camera, focus) {
      uniforms.uTime.value += Math.max(0, dt);
      seaMesh.position.x = camera.position.x;
      seaMesh.position.z = camera.position.z;
      for (const p of props) p.cull(camera.position, camera.position.y - focus.y);
      rig.update(camera, focus);
    },
    installLighting(scene, renderer) {
      rig.install(scene, renderer);
    },
    dispose() {
      rig.dispose();
      const mats = new Set<THREE.Material>(inst.map((i) => i.mat));
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        mats.add(m.material as THREE.Material);
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
      mats.forEach((m) => m.dispose());
      atlas.texture.dispose();
      uniforms.uNoise.value.dispose();
      root.removeFromParent();
    },
  };
}
