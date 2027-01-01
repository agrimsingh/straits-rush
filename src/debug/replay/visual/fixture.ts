import * as THREE from 'three';
import type { ModuleInstance, WorldContext } from '../../../core/world-types';
import type { Pose, ProbePresets } from './types';

export const FAULTS = ['hole', 'backface', 'zfight', 'pop', 'black'] as const;
const SPACING = 60;

const pose = (i: number): Pose => ({ pos: { x: 0, y: 5, z: -i * SPACING }, target: { x: 0, y: 1.5, z: -i * SPACING - 16 }, fov: 60 });

/** Ground slab per station, optionally with a rectangular hole. */
function slab(z0: number, hole: boolean): THREE.BufferGeometry {
  const x0 = -40, x1 = 40, a = z0 - 45, b = z0 + 15;
  const quads = hole
    ? [[x0, -6, a, b], [2, x1, a, b], [-6, 2, a, z0 - 18], [-6, 2, z0 - 10, b]]
    : [[x0, x1, a, b]];
  const pos: number[] = [];
  for (const [l, r, n, s] of quads) pos.push(l, 0, n, l, 0, s, r, 0, s, l, 0, n, r, 0, s, r, 0, n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function buildFixture(ctx: WorldContext, args: URLSearchParams): ModuleInstance {
  const arg = args.get('faults') ?? 'all';
  const on = new Set(arg === 'all' ? FAULTS : arg.split(','));
  const root = new THREE.Group(); root.name = 'vprobe-fixture';
  const mat = (name: string, color: number) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8 }); m.name = name; return m;
  };
  const ground = mat('fixture-ground', 0x8a877f), wall = mat('fixture-wall', 0xb8a88f), block = mat('fixture-block', 0x6f8597), red = mat('fixture-red', 0xc0402c), blue = mat('fixture-blue', 0x2f62b8);
  const add = (parent: THREE.Object3D, name: string, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m); o.name = name; o.position.set(x, y, z); o.receiveShadow = true; parent.add(o); return o;
  };

  let popper: THREE.Mesh | null = null;
  const views: ProbePresets['views'] = [];
  FAULTS.forEach((f, i) => {
    const z = -i * SPACING, bad = on.has(f);
    const st = new THREE.Group(); st.name = `station-${f}`; root.add(st);
    add(st, 'ground', slab(z, bad && f === 'hole'), ground);
    // Side walls and a cross wall hide neighbouring stations.
    for (const sx of [-1, 1]) add(st, 'wall', new THREE.BoxGeometry(1, 3, SPACING), wall, sx * 16, 1.5, z - 15);
    add(st, 'divider', new THREE.BoxGeometry(32, 1.2, 1), wall, 0, 0.6, z - 40);
    add(st, 'block', new THREE.BoxGeometry(3, 4, 3), block, 8, 2, z - 24).castShadow = true;
    add(st, 'block', new THREE.BoxGeometry(2.5, 2.5, 2.5), block, 5, 1.25, z - 14).castShadow = true;
    // Decal with a proper polygon offset: must stay quiet.
    const decal = mat('fixture-decal', 0xd9b840);
    decal.polygonOffset = true; decal.polygonOffsetFactor = -2; decal.polygonOffsetUnits = -4;
    add(st, 'decal', new THREE.PlaneGeometry(1.5, 6).rotateX(-Math.PI / 2), decal, -10, 0, z - 14);

    if (f === 'backface') add(st, 'shed', new THREE.BoxGeometry(6, 6, 6), bad ? Object.assign(wall.clone(), { side: THREE.BackSide, name: 'fixture-inverted' }) : wall, -1, 2, z - 20);
    if (f === 'zfight') {
      add(st, 'pad-a', new THREE.PlaneGeometry(8, 6).rotateX(-Math.PI / 2), blue, -1, 0.08, z - 13);
      if (bad) add(st, 'pad-b', new THREE.PlaneGeometry(6, 5, 24, 20).rotateX(-Math.PI / 2).rotateY(0.3), red, 0.5, 0.08, z - 12.7);
      else add(st, 'pad-b', new THREE.PlaneGeometry(6, 5).rotateX(-Math.PI / 2), red, -1, 0.2, z - 22);
    }
    if (f === 'pop') { popper = add(st, 'popper', new THREE.BoxGeometry(5, 5, 3), red, -2, 2.5, z - 18); popper.castShadow = true; if (bad) popper.visible = false; }
    if (f === 'hole' || f === 'black') add(st, 'block', new THREE.BoxGeometry(3, 3, 3), wall, -1, 1.5, z - 26).castShadow = true;
    views.push({ name: f, pose: pose(i) });
  });
  // Surround the lane with ground so only injected holes show void.
  const surround = (w: number, d: number, x: number, z: number) => add(root, 'surround', new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), ground, x, 0, z);
  const len = SPACING * FAULTS.length, mid = 15 - len / 2;
  surround(1500, 3000, -790, mid); surround(1500, 3000, 790, mid); surround(80, 1500, 0, 15 + 750); surround(80, 1500, 0, 15 - len - 750);

  const blackZ = -FAULTS.indexOf('black') * SPACING, popZ = -FAULTS.indexOf('pop') * SPACING;
  const pipeline = ctx.services.get('pipeline')!;
  const render = pipeline.render;
  if (on.has('black')) pipeline.render = (dt, v, t) => {
    const c = ctx.camera.position;
    render.call(pipeline, dt, v, t);
    if (Math.abs(c.z - blackZ) < 6 && Math.abs(c.x) < 10) {
      const r = ctx.renderer, prev = r.getClearColor(new THREE.Color()), a = r.getClearAlpha();
      r.setRenderTarget(null); r.setClearColor(0x000000, 1); r.clear(); r.setClearColor(prev, a);
    }
  };

  const keys: Pose[] = [30, -(FAULTS.length - 1) * SPACING - 4].map((z) => ({ pos: { x: 0, y: 5, z }, target: { x: 0, y: 1.5, z: z - 16 }, fov: 60 }));
  ctx.services.provide('vprobeViews', { views, path: { keys }, ground: true });
  return {
    object: root,
    update() { if (popper && on.has('pop')) popper.visible = ctx.camera.position.z < popZ + 3; },
    dispose() { pipeline.render = render; },
  };
}
