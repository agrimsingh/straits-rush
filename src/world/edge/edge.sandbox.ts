// Preview: ?sandbox=edge&shot=closure&time=21. `&edgevis=0` hides the props.
// A small free-roam boundary built by the real edge generator: two road closures, hoarding, fencing and water.
import * as THREE from 'three';
import { disposeObject } from '../../core/materials';
import type { SandboxModule, WorldContext } from '../../core/world-types';
import { roamShape } from '../../sim/race/edge/shape';
import { rng } from '../trackside/geo';
import { viewOptions } from './host';
import { layoutEdge } from './layout';
import type { Site } from './site';
import { EDGE_VIS } from './tuning';
import { EdgeView } from './view';

const G = 4, WATER = 1, SHORE = 90;
const ROADS = [{ x: 0, w: 16 }, { x: -80, w: 7 }];
const onRoad = (x: number, m = 0) => ROADS.some((r) => Math.abs(x - r.x) < r.w / 2 + m);
const grass = (x: number) => x > 50;
const STYLES = {
  a: { kind: 'hoard', mural: 0 }, b: { kind: 'hoard', mural: 1 }, c: { kind: 'hoard' }, d: { kind: 'fence' }, e: { kind: 'hoard', mural: 2, tint: EDGE_VIS.color.navy },
};
const site: Site = {
  ground: () => G,
  water: (x) => (x > SHORE ? WATER : null),
  solid: () => false,
  surface: (x) => (x > SHORE ? 'water' : onRoad(x) ? 'road' : grass(x) ? 'grass' : 'paved'),
  roadDir: (x) => (onRoad(x, 2) ? { x: 0, z: 1, kind: 'primary', grade: 'ground' } : null),
  style: (x) => (x > 50 ? STYLES.d : x > 0 ? STYLES.a : x > -50 ? STYLES.b : x > -80 ? STYLES.c : STYLES.e),
};

export const SANDBOX_SHOTS: Record<string, number[]> = {
  closure: [3, G + 1.8, 20, 0, G + 1.4, 0, 55],
  close: [-5, G + 1.4, 6.5, 1, G + 0.9, 0, 55],
  barrier: [1.5, G + 1.5, 4.5, 3, G + 0.6, 0, 50],
  sign: [-2.9, G + 2.1, 4.5, -2.9, G + 2.1, -1.3, 50],
  minor: [-78, G + 1.7, 13, -80, G + 1.2, 0, 55],
  hoarding: [23, G + 1.7, 6, 31, G + 1.4, 0, 55],
  mural: [-24, G + 1.7, 9, -34, G + 1.3, 0, 55],
  plain: [-60, G + 1.7, 6, -54, G + 1.3, 0, 55],
  fence: [58, G + 1.7, 5, 74, G + 1.1, 0, 55],
  water: [146, WATER + 3, 14, 134, WATER + 1, 0, 55],
  buoy: [180, WATER + 2.5, 9, 175, WATER + 1.4, 0, 50],
  wide: [10, G + 22, 55, 0, G, 0, 55],
};

function ground(ctx: WorldContext) {
  const g = new THREE.Group();
  const slab = (m: THREE.Material, x0: number, z0: number, x1: number, z1: number, top = G, h = 6) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, h, z1 - z0), m);
    o.position.set((x0 + x1) / 2, top - h / 2, (z0 + z1) / 2); o.receiveShadow = true; g.add(o);
  };
  const pave = ctx.materials.get('concrete-floor', { color: 0x8c8880 }), lawn = ctx.materials.get('grass', { color: 0x5a6a3c });
  const tar = ctx.materials.get('asphalt', { color: 0x4a4a4a }), kerb = ctx.materials.get('kerb', { color: 0xa09c94 });
  const white = ctx.materials.get('road-paint', { color: 0xc8c8c0 }), yellow = ctx.materials.get('road-paint', { color: 0xc8a030 });
  slab(pave, -600, -600, 50, 600); slab(lawn, 50, -600, SHORE - 0.5, 600); slab(kerb, SHORE - 0.5, -600, SHORE, 600, G + 0.05);
  for (const r of ROADS) {
    slab(tar, r.x - r.w / 2, -600, r.x + r.w / 2, 600, G + 0.01, 0.1);
    for (const s of [-1, 1]) { slab(kerb, r.x + s * r.w / 2 - 0.1, -300, r.x + s * r.w / 2 + 0.1, 300, G + 0.12, 0.2); slab(yellow, r.x + s * (r.w / 2 - 0.4) - 0.06, -300, r.x + s * (r.w / 2 - 0.4) + 0.06, 300, G + 0.02, 0.02); }
    for (let z = -200; z < 200; z += 9) slab(white, r.x - 0.06, z, r.x + 0.06, z + 3, G + 0.02, 0.02);
  }
  const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), ctx.materials.get('water', { color: 0x2c4a48, metalness: 0, roughness: 0.3 }));
  water.position.set(SHORE + 1500, WATER, 0); g.add(water);
  // Distant massing for scale.
  const r = rng(5), n = 60, m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), ctx.materials.get('concrete', { color: 0xffffff }), n);
  const M = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = -500 + r() * 560, z = -120 - r() * 400, w = 18 + r() * 25;
    if (onRoad(x, w)) { i--; continue; }
    m.setMatrixAt(i, M.makeScale(w, 12 + r() * r() * 90, w).setPosition(x, G, z));
    m.setColorAt(i, c.setHSL(0.08 + r() * 0.5, 0.08, 0.3 + r() * 0.25));
  }
  g.add(m);
  return g;
}

const sb: SandboxModule = {
  id: 'edge', name: 'Playable edge', kind: 'other', radius: 60, ground: false,
  build(ctx, args) {
    const shape = roamShape({ minX: -160, maxX: 260, minZ: 0, maxZ: 400 }, {
      ground: () => G, water: (x) => x > SHORE, waterY: () => WATER,
      roads: () => ROADS.map((r, id) => ({ id, width: r.w, pts: [r.x, G, -100, r.x, G, 500] })),
    });
    const layout = layoutEdge(shape, site);
    const view = new EdgeView(layout, viewOptions(ctx));
    const root = new THREE.Group(), bg = ground(ctx);
    root.add(bg, view.group);
    view.group.visible = args.get('edgevis') !== '0';
    const c = SANDBOX_SHOTS[args.get('shot') ?? 'closure'] ?? SANDBOX_SHOTS.closure;
    sb.view = { pos: { x: c[0], y: c[1], z: c[2] }, target: { x: c[3], y: c[4], z: c[5] }, fov: c[6] };
    view.update(sb.view.pos, 0);
    const w = window as any;
    w.__edge = { view, bg, shots: SANDBOX_SHOTS };
    return { object: root, update(f) { view.update(ctx.camera.position, f.time); }, dispose() { view.dispose(); disposeObject(bg); delete w.__edge; } };
  },
};
export default sb;
