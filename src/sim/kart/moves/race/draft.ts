import { DEG, applyBoost, emit, isBoosting, type KartMove } from '../../kart';
import type { FieldMove } from '../../session';
import type { Tuning } from '../../tuning';
import { SIM_DT, wrapAngle, type KartState } from '../../types';
import { raceOn } from './pad';

const draftOn = (t: Tuning) => raceOn(t) && t.race.draft.enabled !== 0;

function eligible(k: KartState, t: Tuning): boolean {
  if ((k.mode !== 'ground' && k.mode !== 'air') || k.ghostTime > 0) return false;
  return k.speed >= t.race.draft.minSpeedFrac * t.speed.topSpeed * k.speedScale;
}

/** Distance to `lead` when `k` sits in the box behind it, else -1. */
export function draftDistance(k: KartState, lead: KartState, t: Tuning): number {
  const d = t.race.draft;
  const range = d.range;
  const dx = k.pos.x - lead.pos.x;
  const dz = k.pos.z - lead.pos.z;
  if (dx * dx + dz * dz > range * range || Math.abs(k.pos.y - lead.pos.y) > d.maxHeightDiff) return -1;
  const turn = wrapAngle(lead.heading - k.heading);
  if (Math.abs(turn) > d.maxAngleDeg * DEG) return -1;
  // On a bend the chord between two karts lies halfway between their headings.
  const axis = k.heading + turn * 0.5;
  const behind = dx * Math.sin(axis) + dz * Math.cos(axis);
  if (behind < d.minRange) return -1;
  const side = Math.abs(-dx * Math.cos(axis) + dz * Math.sin(axis));
  return side <= d.halfWidth ? behind : -1;
}

function idle(k: KartState): boolean {
  return k.draftCharge === 0 && !k.drafting && k.ext.draftLead === undefined && k.ext.draftCooldown === undefined;
}

function clearWake(k: KartState): void {
  k.drafting = false;
  delete k.ext.draftLead;
  delete k.ext.draftGrace;
}

function reset(k: KartState): void {
  clearWake(k);
  k.draftCharge = 0;
  delete k.ext.draftCooldown;
}

export const draftFieldMove: FieldMove = {
  name: 'race.draft',
  step(s) {
    const { t, karts } = s;
    const d = t.race.draft;
    const dt = SIM_DT;
    for (const k of karts) {
      const resting = idle(k);
      if (!draftOn(t) || k.mode === 'knocked' || k.mode === 'recover' || k.mode === 'countdown') {
        if (!resting) reset(k);
        continue;
      }
      if (k.ext.draftCooldown !== undefined) {
        const left = k.ext.draftCooldown - dt;
        if (left > 1e-9) {
          k.ext.draftCooldown = left;
          continue;
        }
        delete k.ext.draftCooldown;
      }

      let lead: KartState | null = null;
      let dist = Infinity;
      if (karts.length > 1 && eligible(k, t)) {
        for (const o of karts) {
          if (o === k || !eligible(o, t)) continue;
          const b = draftDistance(k, o, t);
          if (b >= 0 && b < dist) {
            dist = b;
            lead = o;
          }
        }
      }

      if (lead) {
        if (!k.drafting) {
          k.drafting = true;
          emit(k, s.events, 'draftStart', dist, lead.id, 'draft');
        }
        k.ext.draftLead = lead.id;
        k.ext.draftGrace = d.grace;
        k.draftCharge = Math.min(1, k.draftCharge + dt / Math.max(dt, d.chargeTime));
        if (k.draftCharge >= 1 - 1e-9) {
          reset(k);
          applyBoost(k, d.boostDuration, 'draft', s.events, 0, t, d.boostMult);
          if (d.cooldown > 0) k.ext.draftCooldown = d.cooldown;
        }
      } else if (!resting) {
        if (k.drafting) {
          // A short grace rides out flicker at the edge of the box.
          const g = (k.ext.draftGrace ?? 0) - dt;
          if (g > 1e-9) k.ext.draftGrace = g;
          else clearWake(k);
        }
        if (!k.drafting) k.draftCharge = Math.max(0, k.draftCharge - dt / Math.max(dt, d.decayTime));
        if (k.draftCharge < 1e-9) k.draftCharge = 0;
      }
    }
  },
};

/** Steadies steering during the burst. Optional `pull` adds speed inside a wake (off by default). */
export const draftMove: KartMove = {
  name: 'race.draft',
  steerScale(k, { t }) {
    return k.boostSource === 'draft' && isBoosting(k) && draftOn(t) ? t.race.draft.steerScale : 1;
  },
  speedScale(k, { t }) {
    if (!k.drafting || !draftOn(t) || isBoosting(k)) return 1;
    return 1 + t.race.draft.pull;
  },
};
