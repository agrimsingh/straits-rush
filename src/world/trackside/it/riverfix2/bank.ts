// Shows the quay dressing, its moored bumboats and the people on it.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { buildBoats } from '../../../../tracks/river-run/boats';
import { detailFor } from '../../../../tracks/river-run/tier';
import type { CrowdHandle, CrowdsService } from '../../../crowds/api';
import type { Trackside } from '../../types';
import { Footprint, built } from '../rivercombo/ground';
import { carried } from '../stunts/flag';
import { Batch } from '../stunts/batch';
import { SYSTEM, type Look } from './flag';
import { WATER, buildQuay } from './quay';

interface Live { root: THREE.Group; batches: { b: Batch; src: THREE.Mesh }[]; fleet: ReturnType<typeof buildBoats> | null; spots: ReturnType<typeof buildQuay>['people']; people: CrowdHandle | null; tris: number }

export function bankLayer(ctx: WorldContext, race: RaceSession) {
  const kit = ctx.services.get('trackside') as Trackside | undefined;
  const host = carried.on ? (kit?.group.getObjectByName('stunts-feature') as THREE.Mesh | undefined) : undefined;
  if (!kit || !host) return null;
  const find = (pre: string) => { for (const l of Object.values(kit.layers)) for (const o of l) if (o.name.startsWith(pre)) return o as THREE.Mesh; return null; };
  const crowds = ctx.services.get('crowds') as CrowdsService | undefined;
  const hi = budgetTier(ctx.quality) !== 'medium';
  const made = new Map<Look, Live>();
  let cur: Live | null = null;

  const make = (look: Look): Live => {
    const Q = buildQuay(look), tris = Q.near.triangles, root = new THREE.Group(), batches: Live['batches'] = [];
    built.steps = new Footprint().add(Q.near.pos.a, Q.near.idx);
    root.name = SYSTEM; root.userData.perfLayer = 'tracks';
    const add = (b: Batch, src: THREE.Mesh, name: string) => {
      const m = b.mesh;
      m.name = `${SYSTEM}-${name}`; m.matrixAutoUpdate = false; m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder;
      m.userData.bake = { exclude: true };
      root.add(m); batches.push({ b, src });
      return m;
    };
    const body = add(new Batch([{ near: Q.near, far: Q.far }], host.material as THREE.Material, hi ? 200 : 140, 700), host, 'quay');
    body.castShadow = hi && !!ctx.quality.shadows;
    const decal = find('trackside-decal'), shade = find('trackside-shade');
    if (decal) add(new Batch([{ near: Q.decal }], decal.material as THREE.Material, 160, 160), decal, 'decal');
    if (shade && Q.shade.idx.length) add(new Batch([{ near: Q.shade }], shade.material as THREE.Material, 120, 120), shade, 'shade');
    const fleet = Q.boats.length ? buildBoats(ctx, Q.boats, WATER, detailFor(ctx.quality)) : null;
    if (fleet) root.add(fleet.group);
    const L = { root, batches, fleet, spots: Q.people, people: null, tris: tris + (fleet?.triangles ?? 0) };
    made.set(look, L);
    return L;
  };
  const update = (t: number) => {
    if (!cur) return;
    cur.root.visible = kit.isLayerVisible('feature');
    for (const { b, src } of cur.batches) { b.mesh.material = src.material; b.update(ctx.camera.position); }
    cur.fleet?.update(t, ctx.camera.position);
  };
  const show = (look: Look | null) => {
    if (cur) { cur.root.removeFromParent(); cur.people?.release(); cur.people = null; cur = null; }
    if (!look) return { tris: 0, people: 0 };
    cur = made.get(look) ?? make(look);
    race.root.add(cur.root);
    if (crowds && cur.spots.length) cur.people = crowds.place({ id: `${SYSTEM}:${look}`, owner: 'riverfix', count: cur.spots.length, style: 'spectator', spots: cur.spots, inRaces: true, radius: 220, seed: 9 }) ?? null;
    update(0);
    return { tris: cur.tris, people: cur.spots.length };
  };
  return {
    show, update,
    dispose() {
      show(null);
      built.steps = null;
      for (const L of made.values()) { L.fleet?.dispose(); for (const { b } of L.batches) b.mesh.geometry.dispose(); }
      made.clear();
    },
  };
}
