// Swaps the earlier dressing of Eu Tong Sen Street for the fitted one in a running race.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import type { CrowdsService } from '../../../crowds/api';
import { G, type V } from '../../../lookdev/stretch/dress/geo';
import { SYSTEM as STRETCH } from '../../../lookdev/stretches/merchant/plan';
import { plant, type PlantSpec } from '../../../vegetation/core/api';
import type { Trackside } from '../../types';
import { handover } from '../street-b/plan';
import { out } from '../stunts-d/kit';
import { drawBridge } from './bridge';
import { layEdges, takes, type Site } from './edges';
import { LEFT, SYSTEM, type HeldRail, type HeldStreet } from './flag';
import { drawRail } from './rail';

/** The crowd simulation's record of each spectator group. */
interface Group { n: number; x: Float32Array; y: Float32Array; z: Float32Array }
interface Fans { waiting?: Map<string, { s: Group | null }> }
const FANS = `${STRETCH}:fans`;

/** Takes triangles out of a mesh; returns the switch. */
function cutter(m: THREE.Mesh, drop: (i: number, idx: ArrayLike<number>) => boolean) {
  const g = m.geometry, full = g.index;
  if (!full) return () => {};
  const src = full.array as Uint32Array | Uint16Array, keep = src.slice();
  let n = 0;
  for (let i = 0; i < src.length; i += 3) if (!drop(i, src)) { keep[n++] = src[i]!; keep[n++] = src[i + 1]!; keep[n++] = src[i + 2]!; }
  const cut = new THREE.BufferAttribute(keep.slice(0, n), 1);
  return (on: boolean) => g.setIndex(on ? cut : full);
}

export function build(ctx: WorldContext, kit: Trackside, H: HeldStreet, rail: HeldRail | null) {
  const { run, span } = H;
  const loc = (x: number, y: number, z: number, hint = 610) => {
    const l = run.track.locateOn(0, x, y, z, hint), side = l.offset > 0 ? 1 : -1, q = run.at(l.s);
    return { s: l.s, side, e: Math.abs(l.offset) - (side > 0 ? q.l : q.r), h: y - q.y };
  };
  const box = new THREE.Box3();
  for (let s = LEFT[0] - 4; s <= LEFT[1] + 4; s += 6) for (const sd of [1, -1]) box.expandByPoint(new THREE.Vector3(...run.out(s, sd, 8)));
  box.expandByScalar(4);
  const near = (x: number, z: number) => x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z;

  // What gives way.
  const noSpan = cutter(H.mesh, (i) => i >= span.range[0] && i < span.range[1]);
  const noFence = H.edges.map((m) => {
    const kind = m.geometry.attributes.aKind, P = m.geometry.attributes.position!;
    return cutter(m, (i, idx) => {
      const v = idx[i]!;
      if (!kind || kind.getX(v) !== 7 || !near(P.getX(v), P.getZ(v))) return false;
      const l = loc(P.getX(v), P.getY(v), P.getZ(v), 585);
      return l.side < 0 && takes(l.s, -1);
    });
  });
  const lamps = (kit.footprints ?? []).filter((f) => f.kind === 'lamp' && near(f.x, f.z));
  const site: Site = {
    run, rich: H.rich,
    blocked: (p) => !!kit.site?.inBuilding?.(p[0], p[2], 0.2),
  };
  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks';
  (H.mesh.parent ?? kit.group).add(root);
  const meshes: { m: THREE.Mesh; src: THREE.Mesh; far: number }[] = [];
  const mesh = (g: THREE.BufferGeometry, src: THREE.Mesh, parent: THREE.Object3D, name: string, far: number) => {
    const m = new THREE.Mesh(g, src.material);
    m.name = `${SYSTEM}-${name}`; m.matrixAutoUpdate = false; m.receiveShadow = src.receiveShadow; m.castShadow = src.castShadow; m.renderOrder = src.renderOrder;
    m.userData = { ...src.userData }; m.visible = false; parent.add(m); meshes.push({ m, src, far });
  };
  const g = new G(), plants: PlantSpec[] = []; g.q = H.rich ? 1 : 0.6;
  drawBridge(g, span, H.rich, plants);
  const laid = layEdges(g, site);
  plants.push(...laid.plants);
  let tris = g.b.tris;
  mesh(g.b.geometry(), H.mesh, root, 'street', 450);
  if (rail) {
    const o = out();
    for (const [a, z] of rail.parts) drawRail(rail.R, a, z, o);
    rail.light(o.near); tris += o.near.triangles;
    mesh(o.near.build(), rail.solid, rail.root, 'rail', 300);
    if (rail.shade && o.shade.idx.length) mesh(o.shade.build(), rail.shade, rail.root, 'shade', 300);
  }

  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  const C = (window as unknown as { __crowds?: { service: CrowdsService; sim?: { fans?: Fans } } }).__crowds;
  const F = crowds && C?.service === crowds && C.sim?.fans?.waiting ? C.sim.fans : null;
  /** Where a spectator of the stretch stands once the bed and wall are in, or null when they stay. */
  const stepBack = (x: number, y: number, z: number): V | null => {
    if (!near(x, z)) return null;
    const l = loc(x, y, z, 625), want = laid.back(l.s, l.side);
    if (!want || l.e >= want) return null;
    // Keep the order of the rows.
    const from = l.side > 0 ? 1.5 : 1.0, p: V = run.out(l.s, l.side, want + Math.max(0, Math.min(0.9, (l.e - from) * 0.9)));
    return site.blocked(p) ? null : p;
  };
  // People move where they stand in the laid-out group, so the other groups are left alone.
  let group: Group | null = null, moves: [number, number, number, number, number][] = [];
  const rehouse = (on: boolean) => {
    const g = F?.waiting?.get(FANS)?.s ?? null;
    if (g !== group) {
      group = g; moves = [];
      if (g) for (let i = 0; i < g.n; i++) {
        const x = g.x[i]!, z = g.z[i]!, p = stepBack(x, g.y[i]!, z);
        if (p) moves.push([i, x, z, p[0], p[2]]);
      }
    }
    if (group) for (const [i, x0, z0, x1, z1] of moves) { group.x[i] = on ? x1 : x0; group.z[i] = on ? z1 : z0; }
  };

  let undo: (() => void)[] = [], shown = false;
  const set = (on: boolean) => {
    for (const u of undo.splice(0).reverse()) u();
    shown = on;
    if (!on) return { on };
    for (const c of [noSpan, ...noFence]) { c(true); undo.push(() => c(false)); }
    H.hedges(false); undo.push(() => H.hedges(true));
    // Studs and stray rails the kit left along these kerbs.
    if (kit.cut) undo.push(kit.cut({
      layers: ['detail', 'fx'], box,
      hit: (x, y, z) => { const l = loc(x, y, z); return l.h > 0.7 && l.h < 1.6 && l.e > 0 && l.e < 2.2 && takes(l.s, l.side) && !lamps.some((f) => Math.hypot(f.x - x, f.z - z) < 1); },
    }));
    if (handover.hide) undo.push(handover.hide((it) => it.at > LEFT[0] - 2 && it.at < LEFT[1] + 2 && it.m.startsWith('sf') && !it.m.startsWith('sfchev') && takes(it.at, loc(it.x, it.y, it.z, it.at).side)));
    if (rail) { rail.hide(true); undo.push(() => rail.hide(false)); }
    for (const { m } of meshes) { m.visible = true; undo.push(() => { m.visible = false; }); }
    const h = plant(plants); undo.push(() => h.remove());
    rehouse(true); undo.push(() => rehouse(false));
    return { on, tris, plants: plants.length, moved: moves.length, rail: !!rail };
  };
  const stats = set(true), centre = box.getCenter(new THREE.Vector3());
  return {
    stats, set,
    update(cam: THREE.Camera) {
      if (!shown) return;
      if ((F?.waiting?.get(FANS)?.s ?? null) !== group) rehouse(true);
      const d = centre.distanceTo(cam.position);
      for (const q of meshes) { q.m.visible = d < q.far; q.m.material = q.src.material; }
    },
    dispose() { set(false); undo = []; for (const { m } of meshes) { m.geometry.dispose(); m.removeFromParent(); } root.removeFromParent(); },
  };
}
export type Live = ReturnType<typeof build>;
