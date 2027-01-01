// Independent boost timers. `k.boost*` mirror the strongest one.
import type { BoostSource, BoostTimer, DriftLevel, KartState } from '../types';

/** Sources that ignore off-road. The rest only slow its decay. */
export const ignoresOffroad = (s: BoostSource) => s === 'item' || s === 'pad' || s === 'glide';

/** Strongest first; coin kicks always lose to real boosts. On equal strength the longer one leads. */
function order(a: BoostTimer, b: BoostTimer): number {
  const ca = a.source === 'coin' ? 1 : 0;
  const cb = b.source === 'coin' ? 1 : 0;
  return ca - cb || b.mult - a.mult || b.time - a.time;
}

export function showLead(k: KartState): void {
  const list = k.boosts;
  const b = list?.[0];
  if (!b) return;
  k.boostTime = b.time;
  k.boostTotal = b.total;
  k.boostMult = b.mult;
  k.boostSource = b.source;
  k.boostLevel = b.level;
}

/**
 * Fold direct writes to `k.boostTime`, `k.boostMult`, `k.boostSource` or `k.boostTotal`
 * (move modules, bridges) back into the leading timer.
 */
export function syncBoosts(k: KartState): BoostTimer[] {
  const list = (k.boosts ??= []);
  if (!(k.boostTime > 0)) {
    if (list.length) list.length = 0;
    return list;
  }
  const b = list[0];
  if (!b) {
    list.push({ source: k.boostSource, level: k.boostLevel, mult: k.boostMult, time: k.boostTime, total: Math.max(k.boostTotal, k.boostTime) });
  } else if (b.time !== k.boostTime || b.mult !== k.boostMult || b.source !== k.boostSource || b.total !== k.boostTotal || b.level !== k.boostLevel) {
    b.time = k.boostTime;
    b.total = k.boostTotal;
    b.mult = k.boostMult;
    b.source = k.boostSource;
    b.level = k.boostLevel;
    if (list.length > 1) list.sort(order);
    showLead(k);
  }
  return list;
}

/** Add a timer. Returns true when it raised the effective strength. */
export function addBoost(k: KartState, duration: number, source: BoostSource, level: DriftLevel, mult: number): boolean {
  const list = syncBoosts(k);
  const lead = list[0];
  const raised = !lead || mult > lead.mult + 1e-9 || (lead.source === 'coin' && source !== 'coin');
  const same = list.find((b) => b.source === source && Math.abs(b.mult - mult) < 1e-9);
  if (same) {
    if (duration > same.time) {
      same.time = same.total = duration;
      same.level = level;
    }
  } else list.push({ source, level, mult, time: duration, total: duration });
  // Drop timers that can never lead.
  list.sort(order);
  let reach = -1;
  for (let i = 0; i < list.length; ) {
    if (list[i].time <= reach + 1e-9 && !ignoresOffroad(list[i].source)) list.splice(i, 1);
    else reach = Math.max(reach, list[i++].time);
  }
  showLead(k);
  return raised;
}

/** Count every timer down. Returns 1 when a weaker boost took over, -1 when the last expired. */
export function tickBoosts(k: KartState, dt: number): -1 | 0 | 1 {
  const list = syncBoosts(k);
  if (!list.length) return 0;
  const lead = list[0];
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].time -= dt;
    if (list[i].time <= 1e-9) list.splice(i, 1);
  }
  if (!list.length) return -1;
  showLead(k);
  return list[0] !== lead ? 1 : 0;
}

/** Top up the pad timer, or reset it outright when a pad has authored values. */
export function setPadBoost(k: KartState, duration: number, mult: number, reset: boolean): void {
  const list = syncBoosts(k);
  const b = list.find((x) => x.source === 'pad');
  if (!b) return;
  if (reset) {
    b.mult = mult;
    b.time = b.total = duration;
  } else if (b.time < duration) {
    b.time = duration;
    b.total = Math.max(b.total, duration);
  }
  list.sort(order);
  showLead(k);
}
