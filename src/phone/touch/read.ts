/** Reads what the touch controls show from the simulation. Never writes to it. */
import { ITEM_BY_ID } from '../../sim/items/catalog';
import type { ItemDef, ItemId } from '../../sim/items/types';
import { tuning } from '../../sim/kart/tuning';
import type { KartState as Handling } from '../../sim/kart/types';
import type { RaceSim } from '../../sim/sim';
import type { KartState } from '../../sim/types';
import type { Aim, DriveView } from './model';

interface RacerLike { finished?: boolean; out?: boolean; wrongWay?: boolean; dist?: number }
interface SlotLike { id: string | null; charges: number; roll: number }
interface RaceLike { racers?: RacerLike[]; items?: { enabled?: boolean; racers?: { slots?: SlotLike[] }[] } }

const AIMED = new Set(['straight_projectile', 'homing_projectile', 'trap', 'area_blast']);
export const itemInfo = (id: string): ItemDef | undefined => ITEM_BY_ID[id as ItemId];
export function aimOf(id: string): Aim {
  const d = itemInfo(id);
  return d && AIMED.has(d.role) ? (d.aim < 0 ? -1 : 1) : 0;
}

export const isRoam = (mode: string) => mode === 'freeroam' || mode === 'lepak_cruise';

/** Display state beside the drive view. */
export interface KartRead {
  item: string; count: number; rolling: boolean; itemsOn: boolean;
  spare: string; spareCount: number; spareRolling: boolean;
  level: number; charge: number; done: boolean;
}
export const kartRead = (): KartRead => ({ item: '', count: 0, rolling: false, itemsOn: true, spare: '', spareCount: 0, spareRolling: false, level: 0, charge: 0, done: false });

export function playerOf(sim: RaceSim): KartState | undefined {
  const ks = sim.karts;
  for (let i = 0; i < ks.length; i++) if (ks[i].kind === 'player') return ks[i];
  return undefined;
}

export function readKart(sim: RaceSim, k: KartState, v: DriveView, r: KartRead) {
  const st = sim.status, t = tuning;
  const n = k.ext.handling as Partial<Handling> | undefined;
  const race = sim.services.race as RaceLike | undefined;
  const g = race?.racers?.[k.id];
  const roam = isRoam(sim.config.mode);

  v.tick = sim.tick; v.phase = st.phase; v.countdown = st.countdown; v.clock = st.clock;
  v.speed = k.speed; v.assist = !!k.assist; v.intent = t.hop.intentThreshold;
  if (n && n.mode) {
    v.mode = n.mode === 'countdown' ? 'ground' : n.mode;
    const min = n.cls?.driftMinFrac ?? 0;
    v.driftSpeed = (min > 0 ? min + (t.hop.minDriftSpeedFrac - t.drift.minSpeedFrac) : t.hop.minDriftSpeedFrac) * t.speed.topSpeed * (n.speedScale ?? 1);
    v.driftDir = n.driftDir ?? 0; v.hopping = !!n.hopping; v.armed = !!n.driftArmed;
    v.charging = v.mode === 'ground' && n.ext?.tvChargeT !== undefined;
    v.onRamp = v.mode === 'ground' && (n.rampLaunch ?? -1) >= 0;
    v.canTrick = !n.trickActive && ((v.mode === 'air' && (!!n.trickFlight || (n.trickWindow ?? 0) > 0)) || (v.mode === 'glide' && (n.trickWindow ?? 0) > 0));
    v.stalled = (n.stallTime ?? 0) > 0; v.ghost = (n.ghostTime ?? 0) > 0;
    if (v.driftDir) { r.level = n.driftLevel ?? 0; r.charge = n.chargeFrac ?? 0; }
    else { r.level = n.ext?.moveLevel ?? 0; r.charge = n.ext?.moveCharge ?? 0; }
  } else {
    v.mode = k.mode === 'respawn' ? 'recover' : k.mode === 'water' ? 'ground' : k.mode;
    v.driftSpeed = t.hop.minDriftSpeedFrac * t.speed.topSpeed;
    v.driftDir = k.drift.active ? k.drift.dir : 0; v.hopping = k.drift.hopping; v.armed = v.charging = v.onRamp = v.stalled = v.ghost = false;
    v.canTrick = v.mode === 'air' && !k.trick && k.airTime < t.trick.window;
    r.level = k.drift.level; r.charge = 0;
  }
  v.charged = !!v.driftDir && r.level > 0;
  v.wrongWay = !!(g?.wrongWay ?? k.progress.wrongWay);
  v.progress = roam ? NaN : (g?.dist ?? k.progress.distance);
  r.done = !roam && (!!(g?.finished ?? k.progress.finished) || !!g?.out || st.phase === 'finished');

  const items = race?.items ?? (sim.services.items as RaceLike['items']);
  r.itemsOn = items && typeof items.enabled === 'boolean' ? items.enabled : sim.config.items;
  const s = items?.racers?.[k.id]?.slots?.[0];
  if (s) { r.rolling = s.roll > 0; r.item = s.id ?? (r.rolling ? 'rolling' : ''); r.count = s.charges; }
  else { const q = k.items[0]; r.item = q?.id ?? ''; r.count = q?.count ?? 0; r.rolling = !!q && q.rolling > 0; }
  const s2 = items?.racers?.[k.id]?.slots?.[1];
  if (s2) { r.spareRolling = s2.roll > 0; r.spare = s2.id ?? (r.spareRolling ? 'rolling' : ''); r.spareCount = s2.charges; }
  else { const q = k.items[1]; r.spare = q?.id ?? ''; r.spareCount = q?.count ?? 0; r.spareRolling = !!q && q.rolling > 0; }
  v.aimable = r.item && !r.rolling ? aimOf(r.item) : 0;
}

/** Radians the road turns over the stretch the kart reaches in the next second or two. */
export function bendAhead(sim: RaceSim, k: KartState): number {
  const t = sim.track;
  if (!t?.sampleAt || isRoam(sim.config.mode)) return 0;
  const from = k.s + Math.max(8, k.speed * 0.4), len = Math.max(40, k.speed * 1.8);
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += (t.sampleAt(from + (len * i) / 8).curvature || 0) * (len / 8);
  return sum;
}
