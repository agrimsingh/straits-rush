import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../core/math';
import { disposeObject } from '../core/materials';
import type { WorldContext } from '../core/world-types';
import type { ExploreService, Release, WalkPose } from './api';
import { blockSpace, Frame, type Block } from './blocks';

type B = Block & { m?: string; hidden?: boolean };
const COLORS: Record<string, [string, number]> = {
  floor: ['pavement', 0xa8a093], tile: ['pavement', 0x8e877b], step: ['concrete', 0xc9c0ae], wall: ['plaster', 0xd9cdb8],
  post: ['brick', 0x9c5a44], wood: ['wood', 0x8a6240], steel: ['metal', 0x8f979c], accent: ['paint', 0xd2692e],
  teal: ['paint', 0x2f7f7a], grass: ['grass', 0x5d7a3a], roof: ['plaster', 0xcfc8bb],
};

function build(ctx: WorldContext, blocks: B[]): THREE.Group {
  const g = new THREE.Group(), by = new Map<string, THREE.BufferGeometry[]>();
  for (const b of blocks) {
    if (b.hidden) continue;
    const add = (geo: THREE.BufferGeometry) => {
      geo.rotateY(b.rot ?? 0).translate(b.x, 0, b.z);
      geo.deleteAttribute('uv');
      const k = b.m ?? 'step', n = geo.index ? geo.toNonIndexed() : geo;
      (by.get(k) ?? by.set(k, []).get(k)!).push(n);
    };
    const box = (y0: number, y1: number, z: number, d: number) => add(new THREE.BoxGeometry(b.hw * 2, Math.max(0.01, y1 - y0), d).translate(0, (y0 + y1) / 2, z));
    if (!b.rise) box(b.y0, b.y1, 0, b.hd * 2);
    else if (b.treads) for (let i = 0; i < b.treads; i++) { const d = (2 * b.hd) / b.treads; box(b.y0, b.y1 + (b.rise * (i + 1)) / b.treads, b.hd - d * (i + 0.5), d); }
    else {
      const geo = new THREE.BoxGeometry(b.hw * 2, 1, b.hd * 2), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) < 0 ? b.y0 : p.getZ(i) > 0 ? b.y1 : b.y1 + b.rise);
      geo.computeVertexNormals(); add(geo);
    }
  }
  for (const [k, list] of by) {
    const [name, color] = COLORS[k];
    const mesh = new THREE.Mesh(mergeGeometries(list)!, ctx.materials.get(name, { color }));
    mesh.castShadow = k !== 'floor' && k !== 'tile'; mesh.receiveShadow = true; g.add(mesh);
    list.forEach((q) => q.dispose());
  }
  return g;
}

/** Developer course for exercising stairs, ramps, escalators, doorways and moving platforms: ?mode=freeroam&walk=course. */
export function buildCourse(ctx: WorldContext, ex: ExploreService, origin: Vec3) {
  const offs: Release[] = [], root = new THREE.Group();
  root.position.set(origin.x, origin.y, origin.z);
  const f = new Frame('course', origin);
  const W = (x: number, y: number, z: number) => f.toWorld({ x, y, z }, { x: 0, y: 0, z: 0 });
  const blocks: B[] = [];
  const bx = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, o: Partial<B> = {}) =>
    blocks.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, y0, y1, ...o });

  for (let i = -8; i < 8; i++) for (let j = -18; j < 0; j++) if ((i + j) & 1 && j > -12) bx(i * 4, i * 4 + 4, j * 4, j * 4 + 4, -0.2, 0.02, { m: 'tile', surface: 'tile', solid: false });
  bx(-34, 34, -74, 18, -0.3, 0.006, { m: 'floor', solid: false });
  for (let i = 0; i < 5; i++) bx((i & 1 ? 6 : -6.6), (i & 1 ? 6.6 : -6), -i * 3, -i * 3 + 0.6, 0, i & 2 ? 1 : 2.4, { m: 'post' });
  // Kerb, then staircase to the terrace.
  bx(-3, 3, -12, -8, 0, 0.15, { m: 'wood', surface: 'wood' });
  bx(-2, 2, -24, -18, 0, 0, { rise: 3.6, treads: 20 });
  bx(-2.2, -2, -24, -18, 0, 0.9, { rise: 3.6, m: 'accent', walkable: false });
  bx(2, 2.2, -24, -18, 0, 0.9, { rise: 3.6, m: 'accent', walkable: false });
  bx(-12, 12, -38, -24, 0, 3.6, { surface: 'tile' });
  bx(-12, -9, -24, -13, 0, 0, { rise: 3.6, m: 'wood', surface: 'wood' });
  bx(3.5, 5, -24, -17.5, 0, 0.02, { rise: 3.58, flow: 1.6, m: 'steel', surface: 'metal' });
  bx(6, 7.5, -24, -17.5, 0, 0.02, { rise: 3.58, flow: -1.6, m: 'steel', surface: 'metal' });
  for (const x of [3.4, 5, 5.9, 7.5]) bx(x, x + 0.1, -24, -17.5, 0, 0.95, { rise: 3.58, m: 'teal', walkable: false });
  // Hall on the terrace.
  const H = 3.6, T = 7.4;
  bx(-8, -0.6, -28.2, -28, H, T, { m: 'wall' }); bx(0.6, 8, -28.2, -28, H, T, { m: 'wall' });
  bx(-0.6, 0.6, -28.2, -28, H + 2.3, T, { m: 'accent', walkable: false });
  bx(-8, 8, -36, -35.8, H, T, { m: 'wall' });
  bx(-8, -7.8, -33, -28, H, T, { m: 'wall' });
  bx(7.8, 8, -36, -31, H, T, { m: 'wall' });
  bx(-8.6, 8.6, -36.6, -35, T, T + 0.3, { m: 'roof', walkable: false }); bx(-8.6, 8.6, -30, -27.4, T, T + 0.3, { m: 'roof', walkable: false });
  for (let x = -8; x <= 8; x += 2) bx(x - 0.15, x + 0.15, -35, -30, T, T + 0.3, { m: 'wood', walkable: false });
  for (let x = -6; x <= 6; x += 3) bx(x - 0.7, x + 0.7, -35.8, -35.72, H + 1.2, H + 2.8, { m: x % 2 ? 'accent' : 'teal', walkable: false });
  for (let x = -28; x <= 32; x += 6) bx(x, x + 0.4, -61, -60.6, 0, 4.5, { m: 'post' });
  bx(-4, -3.4, -31, -30.4, H, T, { m: 'teal' }); bx(3.4, 4, -31, -30.4, H, T, { m: 'teal' });
  bx(-2, 2, -32.6, -32.1, H, H + 0.8, { m: 'wood' });
  // Garden walls and planters give the aerial view some structure.
  for (const [x, z] of [[-24, -6], [22, -10], [-24, -30], [24, -32], [-22, 8], [20, 6]]) { bx(x - 4, x + 4, z - 3, z + 3, 0, 0.4, { m: 'step' }); bx(x - 3.6, x + 3.6, z - 2.6, z + 2.6, 0.4, 0.45, { m: 'grass', solid: false, surface: 'grass' }); bx(x - 0.8, x + 0.8, z - 0.8, z + 0.8, 0, 3 + ((x + 40) % 5), { m: x < 0 ? 'post' : 'teal', rot: x * 0.1 }); }
  // North ramp down to the platform.
  bx(-11, -8.5, -48, -38, 0, 0.6, { rise: 3, rot: Math.PI, m: 'wood', surface: 'wood' });

  // Platforms and track.
  bx(-16, 10, -54, -48, 0, 0.6, { m: 'step' });
  bx(-3, 3, -48, -46.5, 0, 0, { rise: 0.6, treads: 4 });
  bx(14, 30, -54, -48, 0, 0.6, { m: 'step' });
  bx(-30, 34, -59, -54, 0, 0.02, { m: 'steel', solid: false, surface: 'metal' });
  bx(-34, 34, -74, -64, 0, 0.03, { m: 'grass', solid: false, surface: 'grass' });
  let gate = false;
  const gateBlock: B = { x: 0, z: -48, hw: 3, hd: 0.08, y0: 0.6, y1: 1.6, m: 'accent', walkable: false, enabled: () => !gate, hidden: true };
  blocks.push(gateBlock);
  root.add(build(ctx, blocks));
  const gateMesh = build(ctx, [{ ...gateBlock, x: 0, z: 0, hidden: false }]);
  gateMesh.position.z = -48; root.add(gateMesh);

  // Tram.
  const tf = new Frame('course-tram', W(-8, 0.6, -56.2));
  const tb: B[] = [
    { x: 0, z: 0, hw: 6, hd: 2.25, y0: -0.5, y1: 0, m: 'wood', surface: 'wood' },
    { x: 0, z: -2.15, hw: 6, hd: 0.1, y0: 0, y1: 1.05, m: 'teal', walkable: false },
    { x: -6, z: 0, hw: 0.1, hd: 2.25, y0: 0, y1: 2.6, m: 'wall', walkable: false },
    { x: 6, z: 0, hw: 0.1, hd: 2.25, y0: 0, y1: 2.6, m: 'wall', walkable: false },
    { x: -4, z: 2.15, hw: 2, hd: 0.1, y0: 0, y1: 1.05, m: 'teal', walkable: false },
    { x: 4, z: 2.15, hw: 2, hd: 0.1, y0: 0, y1: 1.05, m: 'teal', walkable: false },
    { x: 0, z: 0, hw: 6.2, hd: 2.3, y0: 2.6, y1: 2.7, m: 'roof', walkable: false },
    { x: 0, z: -1.7, hw: 4, hd: 0.3, y0: 0, y1: 0.45, m: 'accent', walkable: false },
  ];
  const tram = build(ctx, tb); root.add(tram);
  offs.push(ex.addSpace(blockSpace({ id: 'course', frame: f, hw: 40, hd: 60, cz: -28, minY: -1, maxY: 12, blocks,
    indoor: (p) => (Math.abs(p.x - origin.x) < 8 && p.z - origin.z < -28 && p.z - origin.z > -36 && p.y > origin.y + 3 ? 0.35 : 0) })));
  offs.push(ex.addSpace(blockSpace({ id: 'course-tram', frame: tf, hw: 6.2, hd: 2.4, blocks: tb, moving: true, roam: 9, minY: -1, maxY: 4, priority: 1, indoor: 0.2, ring: [] })));
  offs.push(ex.addInteraction({ id: 'course-gate', pos: W(0, 0.3, -47.5), radius: 4, label: () => (gate ? 'Close gate' : 'Open gate'), activate: () => { gate = !gate; } }));

  // Dwell, travel, dwell, return.
  const at = (t: number) => {
    const u = ((t % 20) + 20) % 20, e = (v: number) => v * v * (3 - 2 * v);
    return u < 5 ? 0 : u < 10 ? e((u - 5) / 5) : u < 15 ? 1 : 1 - e((u - 15) / 5);
  };
  const update = (t: number) => {
    const x = -8 + 30 * at(t);
    tf.x = origin.x + x; tram.position.set(x, 0.6, -56.2);
    gateMesh.visible = !gate;
  };
  update(0);
  ctx.scene.add(root);
  return {
    start: { pos: W(0, 0, 8), heading: 0 } as WalkPose,
    update,
    dispose() { offs.forEach((o) => o()); disposeObject(root); },
  };
}
export type Course = ReturnType<typeof buildCourse>;
