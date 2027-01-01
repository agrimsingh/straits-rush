import { recordContact } from '../contact';
import type { Race } from '../race/types';
import { contactPush } from './contact';
import { controllerKey, makeBench, riding, softStrike, strike } from './kart-link';
import { DT, clamp, emit, endEffect, setEffect, type Ctx, type RS } from './ctx';
import { stripTrail } from './inventory';
import { shoveHit } from './shove';
import { TIERS, type ItemTuning } from './tuning';
import type { HitTier, ItemFamily } from './types';

export interface HitPlan { stun: number; frac: number; loss: number; measured: number }
export type HitTable = Record<HitTier, HitPlan>;

const cache = new Map<string, HitTable>();

/** Secant search for f(x) = want between lo and hi, whose values are known. */
function solve(f: (x: number) => number, want: number, lo: number, hi: number, flo: number, fhi: number): [number, number] {
  let x = lo, fx = flo;
  for (let i = 0; i < 6; i++) {
    const u = Math.min(0.9, Math.max(0.1, (want - flo) / (fhi - flo || 1)));
    x = i < 4 ? lo + (hi - lo) * u : (lo + hi) / 2;
    fx = f(x);
    if (Math.abs(fx - want) < 0.015) break;
    if ((fx < want) === (flo < fhi)) { lo = x; flo = fx; } else { hi = x; fhi = fx; }
  }
  return [x, fx];
}

/** Fit stun length and retained speed to each tier's target loss on the linked controller. Cached. */
export function calibrateHits(T: ItemTuning, race: Race, hitScale: number, live = true): HitTable {
  const H = T.hits;
  const key = JSON.stringify([H, race.speedClass.id, race.topSpeed, hitScale, live, race.session.t.speed, live ? controllerKey(race) : '']);
  const hit = cache.get(key);
  if (hit) return hit;
  const table = {} as HitTable;
  let bench = null;
  try { bench = live && H.calibrate ? makeBench(race, H.measureWindow) : null; } catch { bench = null; }
  const flexible = !!bench && bench.loss(1, 0.8) < bench.loss(1, 0) - 0.05;
  for (const tier of TIERS) {
    const P = H.tiers[tier];
    const want = P.loss * hitScale;
    let stun = P.stun * clamp(hitScale, 0.3, 2), frac = P.frac, measured = NaN;
    if (bench && want > 0) {
      const b = bench;
      if (flexible) {
        // Keep the tier's retained speed and fit the stun; fit retained speed only if that stun gets extreme.
        frac = P.frac;
        const f = (t: number) => b.loss(t, frac);
        let lo = stun * 0.6, hi = Math.min(stun * 1.5, H.maxStun * Math.max(1, hitScale));
        const a0 = f(lo), a1 = f(hi);
        if (a0 <= want && a1 >= want) [stun, measured] = solve(f, want, lo, hi, a0, a1);
        else {
          stun = a1 < want ? hi : lo; lo = 0; hi = 1;
          const g = (q: number) => b.loss(stun, q);
          const g0 = g(lo), g1 = g(hi);
          if (g0 < want) {
            frac = 0;
            const top = Math.min(H.measureWindow * 0.8, stun + 2 * (want - g0) + 0.3);
            [stun, measured] = solve(f, want, stun, top, g0, f(top));
          }
          else [frac, measured] = solve(g, want, lo, hi, g0, g1);
        }
      } else {
        const f = (t: number) => b.loss(t, 0);
        const lo = 0.1, hi = H.measureWindow * 0.8;
        frac = 0;
        [stun, measured] = solve(f, want, lo, hi, f(lo), f(hi));
      }
    }
    table[tier] = { stun, frac, loss: want, measured };
  }
  bench?.dispose();
  cache.set(key, table);
  return table;
}

/** Apply a graded hit. Defences were checked by the caller. */
export function applyHit(c: Ctx, s: RS, tier: HitTier, item: ItemFamily, from: number, entity: number): boolean {
  const plan = c.hits[tier];
  if (plan.loss <= 0) return false;
  const k = s.r.kart, P = c.T.hits.tiers[tier];
  // Knocking a glider or rail rider out of its move usually means a fall, so slow it instead.
  const soft = riding(k), coins = k.coins, kind = P.kind as 'spinout' | 'tumble';
  let len = soft ? Math.min(3, (0.8 * plan.loss) / (1 - c.T.hits.softCap)) : plan.stun;
  const push = contactPush(c, s, from, entity);
  const hit = recordContact(c.race.sim, k.id, k.heading, push.x, push.z, { level: TIERS.indexOf(tier), item, seconds: len, soft });
  const onGround = k.mode === 'ground';
  if (soft) softStrike(c, c.race, k, P.coins, kind, item, from);
  else if (!strike(c, k, len, plan.frac, P.coins, kind, item, from)) return false;
  else if (onGround) shoveHit(c, s, tier, item, hit, len);
  recordHit(c, s, tier, item, from, entity, len, Math.max(0, coins - k.coins), soft);
  return true;
}

/** Book-keeping for a hit that has landed, whether we or the controller applied it. */
export function recordHit(c: Ctx, s: RS, tier: HitTier, item: ItemFamily, from: number, entity: number, len: number, lost: number, soft = false): void {
  const k = s.r.kart, P = c.T.hits.tiers[tier];
  if (c.race.sim.services.hitContacts?.[k.id]?.tick !== c.race.sim.tick) {
    const push = contactPush(c, s, from, entity);
    recordContact(c.race.sim, k.id, k.heading, push.x, push.z, { level: TIERS.indexOf(tier), item, seconds: len, soft });
  }
  endEffect(c, s, 'protected');
  s.stun = Math.max(DT, len);
  s.soft = soft;
  s.buffered = false;
  s.protect = P.protect * (c.T.hits.protectByClass[c.race.speedClass.id] ?? 1);
  endEffect(c, s, 'boost');
  setEffect(c, s, 'stunned', item, s.stun, { tier, other: from, mult: soft ? c.T.hits.softCap : 1 });
  emit(c, 'hit', s.id, item, k.pos, lost, from, entity).tier = tier;
  if (P.stripsTrail) stripTrail(c, s, from);
}

/** Returns true on the tick a stun ends. */
export function stepStun(c: Ctx, s: RS): boolean {
  if (s.stun > 0) {
    s.stun -= DT;
    if (s.stun > 1e-9 && s.r.kart.mode !== 'recover') return false;
    const f = s.fx.stunned;
    s.stun = 0; s.soft = false;
    endEffect(c, s, 'stunned');
    setEffect(c, s, 'protected', f?.item ?? null, s.protect, { tier: f?.tier ?? undefined });
    return true;
  }
  if (s.protect > 0 && (s.protect -= DT) <= 1e-9) { s.protect = 0; endEffect(c, s, 'protected'); }
  return false;
}
