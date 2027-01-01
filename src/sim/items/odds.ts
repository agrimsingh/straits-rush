// Position-weighted odds with gap shifting, time gates, live caps, cooldowns and pair rules.
import type { Rng } from '../race/rng';
import { ITEMS, itemDef } from './catalog';
import { clamp } from './ctx';
import { ODDS, type ItemTuning, type RollLimit } from './tuning';
import type { ItemId, ItemRules } from './types';

export interface RollQuery {
  /** 1-based place and number of racers. */
  place: number;
  field: number;
  /** Seconds behind the leader. */
  gap: number;
  time: number;
  held: ItemId | null;
  opening: boolean;
  camping: boolean;
  coinsFull: boolean;
  weakStreak: number;
  /** Seconds the leader is clear of second. */
  lead?: number;
}

export const place12 = (place: number, field: number) => (field <= 1 ? 1 : 1 + Math.round((11 * (place - 1)) / (field - 1)));

export function rollColumn(T: ItemTuning, gain: number, q: Pick<RollQuery, 'place' | 'field' | 'gap' | 'opening' | 'camping'>): number {
  const O = T.odds;
  const base = place12(q.place, q.field);
  if (q.opening && q.field > 1) return clamp(base, O.openingFrom, O.openingTo);
  let col = base;
  if (base > 1 && gain > 0) {
    // Expected gaps are stated for a 12-kart field; small fields spread over the same range.
    const d = q.gap - O.expectedPerPlace * (base - 1);
    let shift = O.gapShiftMax;
    for (const [lim, sh] of O.gapSteps) if (d < lim) { shift = sh; break; }
    col = clamp(base + Math.round(shift * gain), 2, 12);
  }
  return q.camping && base > 1 ? Math.min(col, O.campCap) : col;
}

const ZERO: RollLimit = {};

export class Roller {
  readonly ids: ItemId[];
  private table: Float64Array; // ids * 12
  private lim: RollLimit[];
  private cool: Float64Array;
  private rolled: Int32Array;
  private w: Float64Array;
  private hunter: number;
  private flat: boolean;
  fallbacks = 0;
  readonly index = new Map<ItemId, number>();

  constructor(private T: ItemTuning, private rules: ItemRules, private live: (id: ItemId) => number, field = 12) {
    this.flat = rules.movementOnly || field <= 1;
    const inSet = ITEMS.filter((d) => rules.extras || d.set === 'core');
    const custom = rules.allow.length !== inSet.length || rules.allow.some((id) => !itemDef(id) || (!rules.extras && itemDef(id).set !== 'core'));
    const src = rules.extras || custom ? ODDS.full : ODDS.core;
    let ids = [...new Set(rules.allow)].filter((id) => ODDS.full[id] && itemDef(id));
    if (this.flat) {
      const m = ids.filter((id) => ODDS.movement[id]);
      if (m.length) ids = m;
    }
    this.ids = ids;
    ids.forEach((id, i) => this.index.set(id, i));
    const n = ids.length;
    this.table = new Float64Array(n * 12);
    ids.forEach((id, i) => {
      for (let c = 0; c < 12; c++) this.table[c * n + i] = this.flat && ODDS.movement[id] ? ODDS.movement[id]! : (src[id] ?? ODDS.full[id]!)[c];
    });
    // A restricted list with nothing in some column borrows from the nearest column that has any.
    for (let c = 0; c < 12 && n; c++) {
      if (this.sum(c) > 0) continue;
      for (let d = 1; d < 12; d++) {
        const o = [c + d, c - d].find((k) => k >= 0 && k < 12 && this.sum(k) > 0);
        if (o !== undefined) { this.table.copyWithin(c * n, o * n, o * n + n); break; }
      }
    }
    this.lim = ids.map((id) => {
      const l = ODDS.limits[id] ?? ZERO;
      return !rules.extras && l.coreMaxLive !== undefined ? { ...l, maxLive: l.coreMaxLive } : l;
    });
    this.cool = new Float64Array(n).fill(-1e9);
    this.rolled = new Int32Array(n);
    this.w = new Float64Array(n);
    this.hunter = this.index.get('sky_toll') ?? -1;
  }

  private sum(c: number) {
    const n = this.ids.length;
    let s = 0;
    for (let i = 0; i < n; i++) s += this.table[c * n + i];
    return s;
  }

  private toTable(w: ArrayLike<number>, off = 0): Partial<Record<ItemId, number>> {
    const n = this.ids.length;
    let s = 0;
    for (let i = 0; i < n; i++) s += w[off + i];
    const out: Partial<Record<ItemId, number>> = {};
    for (let i = 0; i < n; i++) if (w[off + i] > 0) out[this.ids[i]] = w[off + i] / s;
    return out;
  }

  column(col: number) {
    return this.ids.length ? this.toTable(this.table, (clamp(Math.round(col), 1, 12) - 1) * this.ids.length) : {};
  }

  spent(id: ItemId, time: number) {
    const i = this.index.get(id);
    if (i !== undefined && this.lim[i].cooldown) this.cool[i] = time + this.lim[i].cooldown!;
  }

  private allowed(i: number, q: RollQuery, base: number, strict: boolean): boolean {
    const id = this.ids[i], l = this.lim[i];
    if (l.cooldown && q.time < this.cool[i]) return false;
    if (l.maxLive && this.live(id) >= l.maxLive) return false;
    if (this.flat || !strict) return true;
    if (l.from && q.time < l.from) return false;
    if (l.perRace && this.rolled[i] >= l.perRace) return false;
    if (l.placeFrom && (base < l.placeFrom || base > (l.placeTo ?? 12))) return false;
    if (q.held) {
      if (q.held === id && !ODDS.doubles.includes(id)) return false;
      if (ODDS.attackTrios.includes(q.held) && ODDS.attackTrios.includes(id)) return false;
    }
    if (id === 'guli_tin' && q.coinsFull && base > 1) return false;
    return true;
  }

  private fill(q: RollQuery): number {
    const n = this.ids.length, O = this.T.odds, w = this.w;
    const base = place12(q.place, q.field);
    const col = rollColumn(this.T, this.rules.gapGain, q) - 1;
    const fill = (c: number, refine: boolean, strict: boolean) => {
      let s = 0;
      for (let i = 0; i < n; i++) {
        let v = this.table[(i === this.hunter ? base - 1 : c) * n + i];
        const id = this.ids[i];
        if (v > 0 && !this.allowed(i, q, base, strict)) v = 0;
        if (v > 0 && !this.flat) {
          if (i === this.hunter) {
            if (q.time >= O.pityAfter && this.rolled[i] === 0) v *= O.pityGain;
            // A runaway leader is hunted more often.
            v *= q.lead === undefined ? 1 : clamp(1 + (q.lead - O.huntGap) * O.huntGain, O.huntMin, O.huntMax);
          }
          if (refine) {
            if (q.held === 'guli_tin' && col === 0 && !ODDS.defensive.includes(id)) v = 0;
            if (base <= O.weakMaxColumn && q.weakStreak >= O.weakStreak && ODDS.weak.includes(id)) v = 0;
            if (id === 'guli_tin' && q.coinsFull) v *= O.fullCoinsLeaderScale;
          }
        }
        w[i] = v;
        s += v;
      }
      return s;
    };
    let s = fill(col, true, true) || fill(col, false, true);
    // Borrow from nearby columns before breaking limits.
    for (let d = 1; !s && d < 12; d++) {
      if (col - d >= 0) s = fill(col - d, false, true);
      if (!s && col + d < 12) s = fill(col + d, false, true);
    }
    return s || fill(col, false, false);
  }

  oddsFor(q: RollQuery) {
    return this.ids.length && this.fill(q) ? this.toTable(this.w) : {};
  }

  roll(q: RollQuery, rng: Rng): ItemId | null {
    const n = this.ids.length;
    if (!n) return null;
    const s = this.fill(q);
    let pick = -1;
    if (s > 0) {
      let u = rng.next() * s;
      for (let i = 0; i < n; i++) {
        if (this.w[i] <= 0) continue;
        pick = i;
        if ((u -= this.w[i]) < 0) break;
      }
    } else {
      // Every allowed item is capped or cooling: give nothing rather than break a hard limit.
      this.fallbacks++;
      return null;
    }
    this.rolled[pick]++;
    return this.ids[pick];
  }
}
