/** Glue between SimEntity pickups and the ItemWorld of the running race. */
import * as THREE from 'three';
import type { SimEntity } from '../../sim/types';
import type { ItemWorld } from './world';

export const PICKUP_TYPES = ['coin', 'guli', 'itemBox', 'tingkat'];

export const session: { world: ItemWorld | null; ents: Set<SimEntity>; collectors: Map<number, number> } = { world: null, ents: new Set(), collectors: new Map() };

export const kindOf = (t: string) => (t === 'coin' || t === 'guli' ? 'guli' : 'tingkat');

export function trackPickup(e: SimEntity) {
  session.ents.add(e);
  add(e);
}
function add(e: SimEntity) {
  const d = e.data ?? {};
  session.world?.addPickup(e.id, kindOf(e.type), e.pos, e.active, kindOf(e.type) === 'tingkat' && !!(d.double ?? d.isDouble ?? (d.value === 2 || d.count === 2)));
}

export function syncPickups() {
  const w = session.world;
  if (!w) return;
  for (const e of session.ents) {
    if (!e.alive) { w.removePickup(e.id); session.ents.delete(e); continue; }
    if (!w.hasPickup(e.id)) add(e);
    w.setPickup(e.id, e.active, session.collectors.get(e.id) ?? -1);
  }
  session.collectors.clear();
}

export const placeholder = () => { const o = new THREE.Object3D(); o.visible = false; o.matrixAutoUpdate = false; return o; };
