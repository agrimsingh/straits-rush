/**
 * Item, guli and tingkat models. Synchronous, generated in code and cached.
 * Models are centred on the origin, front toward -Z, longest side = sizeM.
 */
import * as THREE from 'three';
import { ITEMS, itemFamily } from '../core/catalog';
import type { VehicleEnv } from '../core/types';
import type { ItemPhase } from '../core/items';
import { bakedGeometry } from './baked';
import { ItemBatch, instState, type InstState } from './batch';
import { Kit, RIG, type KitResult } from './kit';
import { syncItemLook } from './material';
import { build } from './models/pickups';
import { durian, takraw } from './models/sport';
import { buildCarrier, guli, tingkat } from './models/carriers';
import { chope, festoons, kite, kopi, kopiCarrier, showtime, skyToll } from './models/core';
import { fender, guliTin, iceKacang, rope, towLine } from './models/extra';

export { loadBakedPickups as preloadItemModels } from './baked';

export type ItemEnv = Partial<Pick<VehicleEnv, 'materials' | 'env' | 'quality' | 'renderer'>>;
export interface ItemModelOpts { charges?: number; lod?: 0 | 1; double?: boolean; colors?: [THREE.ColorRepresentation, THREE.ColorRepresentation]; shadow?: boolean; icon?: boolean }
export interface ItemModelState { open?: number; phase?: ItemPhase; phaseT?: number; motion?: number; glow?: number; off?: number; break?: number }
export interface ItemModel {
  object: THREE.Object3D;
  known: boolean;
  /** Extent in metres at rest. */
  size: THREE.Vector3;
  update(dt: number, t: number, state?: ItemModelState): void;
  dispose(): void;
}

export const ITEM_MODEL_IDS = ['guli', 'tingkat', 'kopi_boost', 'takraw_ball', 'homing_kite', 'durian_trap', 'sky_toll', 'showtime', 'chope_lane', 'guli_tin', 'ice_kacang', 'tow_line'] as const;
export type ItemModelId = (typeof ITEM_MODEL_IDS)[number];
export interface ItemModelInfo { id: ItemModelId; name: string; sizeM: number; color: string; set: 'pickup' | 'core' | 'extra' }

const INFO: Record<string, ItemModelInfo> = {
  guli: { id: 'guli', name: 'Guli', sizeM: 0.6, color: '#35D0C0', set: 'pickup' },
  tingkat: { id: 'tingkat', name: 'Tingkat', sizeM: 1.2, color: '#2BB58F', set: 'pickup' },
};
for (const i of ITEMS) INFO[i.id] = { id: i.id as ItemModelId, name: i.name, sizeM: i.sizeM, color: i.iconColor ?? i.color ?? '#ffffff', set: i.set === 'extra' ? 'extra' : 'core' };

const ALIAS: Record<string, string> = { coin: 'guli', itemBox: 'tingkat', tingkat_double: 'tingkat', tingkat_x2: 'tingkat' };
const GROUPS = new Set(['kopi_boost', 'takraw_ball', 'homing_kite', 'durian_trap']);

export const itemModelInfo = (id: string): ItemModelInfo | undefined => INFO[ALIAS[id] ?? itemFamily(id)];

/** Canonical cache key: `<id>`, `<id>#<charges>` or `tingkat3`. */
export function modelKey(id: string, o: ItemModelOpts = {}): string | null {
  const fam = ALIAS[id] ?? itemFamily(id);
  if (!INFO[fam]) return null;
  if (fam === 'tingkat') return o.double || id.startsWith('tingkat_') || (o.charges ?? 1) >= 2 ? 'tingkat3' : 'tingkat';
  const n = Math.max(1, Math.min(3, Math.round(o.charges ?? (fam !== id ? 3 : 1))));
  return n > 1 && GROUPS.has(fam) ? `${fam}#${n}` : fam;
}

const cache = new Map<string, KitResult>();
const notTail = (i: number, b: { rig: number[] }) => b.rig[i * 4] !== RIG.tail;

function generate(key: string, lod: 0 | 1, rich: boolean): KitResult {
  const [id, ns] = key.split('#'), n = Number(ns ?? 1), S = INFO[id]?.sizeM ?? 1;
  if (n > 1) {
    if (id === 'kopi_boost') return build(lod, S * 1.3, (k) => kopiCarrier(k, n), {}, 0.5);
    const one = id === 'takraw_ball' ? takraw : id === 'homing_kite' ? (k: Kit) => kite(k, 0.6) : (k: Kit) => durian(k);
    return build(id === 'durian_trap' ? 1 : lod, S * 1.3, (k) => {
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1) - 0.5;
        if (id === 'homing_kite') k.at([f * 1.4, -Math.abs(f) * 0.6, Math.abs(f) * 0.5], [0, -f * 0.5, -f * 1.1], 1, () => one(k));
        else k.at([f * (n === 2 ? 0.9 : 1.3) * S, (n === 3 && i === 1 ? 0.62 : 0) * S, (i === 1 && n === 3 ? 0.25 : 0)], [0, id === 'takraw_ball' ? 0 : i * 2, 0], 1, () => one(k));
      }
    }, { measure: notTail }, 0.6);
  }
  switch (id) {
    case 'guli': return buildCarrier(lod, S, guli, rich);
    case 'tingkat': return buildCarrier(lod, S, (k) => tingkat(k, 2), rich, 2);
    case 'tingkat3': return buildCarrier(lod, 1.45, (k) => tingkat(k, 3), rich, 2.4);
    case 'kopi_boost': return build(lod, S, (k) => kopi(k));
    case 'takraw_ball': return build(lod, S, takraw, {}, rich ? 2 : 1);
    case 'homing_kite': return build(lod, S, (k) => kite(k), { measure: notTail });
    case 'durian_trap': return build(lod, S, (k) => durian(k), { padRadius: 1.3 }, rich ? 2 : 1);
    case 'sky_toll': return build(lod, S, skyToll, { padRadius: 3.4 });
    case 'showtime': return build(lod, S, showtime);
    case 'chope_lane': return build(lod, S, chope);
    case 'guli_tin': return build(lod, S, guliTin, { padRadius: 0.9 });
    case 'ice_kacang': return build(lod, S, iceKacang);
    case 'tow_line': return build(lod, S, towLine);
    case '@festoons': return build(lod, 1, festoons, { keep: true });
    case '@fender': return build(lod, 0.75, fender);
    case '@rope': return build(lod, 1, rope, { keep: true });
  }
  throw new Error(`unknown item model ${key}`);
}

/** Cached geometry for a key from `modelKey`. `rich` selects the denser models of high and ultra. */
export function itemGeometry(key: string, lod: 0 | 1 = 0, rich = false): KitResult {
  const baked = bakedGeometry(key, lod, rich);
  if (baked) return baked;
  rich = rich && lod === 0 && (key === 'guli' || key.startsWith('tingkat') || key === 'takraw_ball' || key === 'durian_trap');
  const ck = `${key}@${lod}${rich ? '+' : ''}`;
  let g = cache.get(ck);
  if (!g) cache.set(ck, (g = generate(key, lod, rich)));
  return g;
}
export const ALL_MODEL_KEYS = [...ITEM_MODEL_IDS, 'tingkat3', '@festoons', '@fender', '@rope'];

const DEFAULT_TINT: [THREE.Color, THREE.Color] = [new THREE.Color(0xd0342c), new THREE.Color(0xe8a520)];
const IDENT = new THREE.Matrix4();

export function applyState(s: InstState, t: number, st?: ItemModelState) {
  if (st) {
    const ph = st.phase;
    s.open = st.open ?? (ph === 'windup' || ph === 'strike' ? 1 : ph === 'fade' ? 1 - (st.phaseT ?? 0) : 0);
    s.motion = st.motion ?? (ph === 'fly' || ph === 'track' || ph === 'chase' ? 1 : 0.35);
    s.glow = st.glow ?? 1; s.off = st.off ?? 0; s.brk = st.break ?? 0;
  }
  s.chase = t * 0.8;
}

export function createItemModel(id: string, env: ItemEnv = {}, opts: ItemModelOpts = {}): ItemModel {
  const object = new THREE.Group();
  object.name = `item:${id}`;
  object.userData.perfLayer = 'vehicles';
  const key = modelKey(id, opts);
  if (!key) return { object, known: false, size: new THREE.Vector3(), update() {}, dispose() { object.removeFromParent(); } };
  const lod = opts.lod ?? 0, g = itemGeometry(key, lod, (env.quality?.level ?? 1) >= 2);
  const b = new ItemBatch(g, 1, { svc: env.materials, shadow: opts.shadow ?? lod === 0, cull: true, rich: (env.quality?.level ?? 1) >= 2 });
  const s = instState();
  s.tintA = opts.colors ? new THREE.Color(opts.colors[0]) : DEFAULT_TINT[0];
  s.tintB = opts.colors ? new THREE.Color(opts.colors[1]) : DEFAULT_TINT[1];
  if (opts.icon && g.solid.userData.pickup === 3) s.motion = 2;
  const write = () => { b.count = 0; b.add(IDENT, s); b.flush(); };
  write();
  syncItemLook(0, env.env);
  object.add(b.mesh);
  return {
    object, known: true, size: g.size.clone(),
    update(_dt, t, st) { syncItemLook(t, env.env); applyState(s, t, st); if (opts.icon && g.solid.userData.pickup === 3) s.motion = 2; write(); },
    dispose() { b.dispose(); object.removeFromParent(); },
  };
}

const VIEWS: Record<string, [number, number]> = {
  guli: [20, 12], tingkat: [30, 24], kopi_boost: [15, 8], takraw_ball: [25, 15], homing_kite: [18, 8], durian_trap: [20, 10],
  sky_toll: [28, 14], showtime: [15, 22], chope_lane: [22, 40], guli_tin: [20, 42], ice_kacang: [20, 14], tow_line: [25, 28],
};
/** Suggested framing for UI icons. Azimuth 0 faces the -Z side; degrees. */
export function itemIconView(id: string, opts: ItemModelOpts = {}) {
  const fam = itemModelInfo(id)?.id ?? 'guli', fov = 28;
  const [azimuth, elevation] = VIEWS[fam];
  const g = itemGeometry(modelKey(id, opts) ?? 'guli', opts.lod ?? 0);
  const bb = g.solid.boundingBox!, c = bb.getCenter(new THREE.Vector3()), e = bb.getSize(new THREE.Vector3());
  const r = Math.max(e.x, e.y, e.z) * 0.56;
  return { azimuth, elevation, distance: r / Math.tan((fov * Math.PI) / 360), fov, target: c };
}
