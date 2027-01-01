// Skill 0..100 to behaviour knobs, tier bands and pacing.
import { clamp } from './handling';
import { forkRng, shuffle } from '../race/rng';
import type { Entrant, TierId } from '../race/types';
import { AI_TUNING } from './tuning';
import type { SkillProfile } from './types';

type Knob = Exclude<keyof SkillProfile, 'skill' | 'maxDrift'>;

/** Anchor points. Columns: skill 0, 25, 50, 75, 100. */
export const SKILL_TABLE: Record<Knob, [number, number, number, number, number]> = {
  lineBlend: [0.0, 0.3, 0.6, 0.9, 1],
  noise: [2.0, 1.5, 0.9, 0.45, 0],
  launch: [0.1, 0.2, 0.55, 0.85, 1],
  drift: [0.3, 0.5, 0.82, 0.95, 1],
  jitter: [0.28, 0.2, 0.12, 0.05, 0],
  trick: [0.15, 0.3, 0.65, 0.9, 1],
  slipstream: [0.05, 0.15, 0.45, 0.75, 1],
  awareness: [0.5, 0.65, 0.82, 0.93, 1],
  reaction: [0.8, 0.6, 0.4, 0.25, 0.15],
  mistakes: [1.6, 1.2, 0.7, 0.3, 0],
  shortcut: [0.05, 0.15, 0.45, 0.8, 1],
  boostShortcut: [0.15, 0.3, 0.65, 0.9, 1],
  traversal: [0.05, 0.15, 0.45, 0.75, 1],
  minSuccess: [0.97, 0.95, 0.9, 0.85, 0.75],
  accuracy: [0.2, 0.3, 0.5, 0.7, 0.85],
  counter: [0.15, 0.25, 0.5, 0.8, 0.95],
  itemSense: [0.35, 0.5, 0.75, 0.92, 1],
  maxHold: [6, 8, 12, 18, 20],
  grace: [7, 6, 4, 2.5, 2],
  pace: [0.91, 0.94, 0.965, 0.99, 1],
};
/** Skill at which drift levels 2 and 3 become available. */
export const DRIFT_CAP_AT = [42, 65];
const KNOBS = Object.keys(SKILL_TABLE) as Knob[];

/** Skill band [lowest, highest] per tier. Bands overlap so that each field spans a few percent of pace. */
export const TIER_BANDS: Record<TierId, [number, number]> = {
  relaxed: [8, 46],
  casual: [25, 62],
  standard: [46, 80],
  expert: [66, 98],
};

export const ROLES = { contender: 'contender', chaser: 'chaser', midfield: 'midfield', tail: 'tail' } as const;
export type Role = keyof typeof ROLES;
const ORDER: Role[] = ['contender', 'chaser', 'midfield', 'tail'];
/** Slice of the tier band each role occupies. */
export const ROLE_BANDS: Record<Role, [number, number]> = { contender: [0.98, 1], chaser: [0.86, 0.95], midfield: [0.45, 0.78], tail: [0, 0.22] };
/**
 * Extra deficit for a composed field, by tier: `front` for every racer with a role, plus up to
 * `tail` for the slowest. Racers given a bare skill follow the shared curve alone.
 */
export const TIER_TAIL: Record<TierId, { front: number; tail: number }> = {
  relaxed: { front: 0.025, tail: 0.08 }, casual: { front: 0.02, tail: 0.055 }, standard: { front: 0.014, tail: 0.05 }, expert: { front: 0, tail: 0.03 },
};
/** Share of the tail deficit at the lower end of each role's slice. */
const ROLE_TAIL: Record<Role, [number, number]> = { contender: [0, 0], chaser: [0, 0], midfield: [0.45, 0.1], tail: [1, 0.65] };

export function tailDeficit(skill: number, tier: TierId, role: string | undefined): number {
  if (!isRole(role)) return 0;
  const b = TIER_BANDS[tier] ?? TIER_BANDS.standard, [lo, hi] = ROLE_BANDS[role], [a, z] = ROLE_TAIL[role];
  const u = clamp(((skill - b[0]) / (b[1] - b[0]) - lo) / (hi - lo), 0, 1);
  const t = TIER_TAIL[tier] ?? TIER_TAIL.standard;
  return t.front + t.tail * (a + (z - a) * u);
}

const isRole = (r: string | undefined): r is Role => !!r && (ORDER as string[]).includes(r);

export function skillProfile(skill: number, out: SkillProfile = {} as SkillProfile): SkillProfile {
  const s = clamp(Number.isFinite(skill) ? skill : 50, 0, 100);
  const f = s / 25;
  const i = Math.min(3, Math.floor(f));
  const u = f - i;
  out.skill = s;
  for (let k = 0; k < KNOBS.length; k++) {
    const key = KNOBS[k], row = SKILL_TABLE[key];
    out[key] = row[i] + (row[i + 1] - row[i]) * u;
  }
  out.maxDrift = s >= DRIFT_CAP_AT[1] ? 3 : s >= DRIFT_CAP_AT[0] ? 2 : 1;
  out.pace = Math.min(1, out.pace);
  return out;
}

export const tierSkill = (tier: TierId, u = 0.5) => {
  const b = TIER_BANDS[tier] ?? TIER_BANDS.standard;
  return b[0] + (b[1] - b[0]) * u;
};

/** Fill in missing skills and roles. Given values are kept; a given role picks the matching slice of the tier band. */
export function assignSkills(entrants: Entrant[], tier: TierId, seed: number): void {
  // Order by stable identity so a reshuffled grid gets the same draw.
  const ai = entrants.map((e, i) => ({ e, key: e.member ?? e.character, i })).filter(({ e }) => e.controller === 'ai' && !e.proxyHuman)
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.i - b.i)).map(({ e }) => e);
  const rng = forkRng(seed, 'ai-skill');
  const free = shuffle(ai.filter((e) => !isRole(e.role)), rng);
  if (free.some((e) => e.skill !== undefined)) free.sort((a, b) => (b.skill ?? 50) - (a.skill ?? 50));
  const count = (r: Role) => ai.filter((e) => e.role === r).length;
  let need = Math.max(0, 2 - count(ROLES.contender));
  for (const e of free) if (need-- > 0) e.role = ROLES.contender;
  const rest = free.filter((e) => !isRole(e.role));
  const total = ai.length - count(ROLES.contender);
  let chasers = Math.round(total * 0.3) - count(ROLES.chaser), tails = Math.round(total * 0.2) - count(ROLES.tail);
  const picks: Role[] = rest.map(() => ROLES.midfield);
  for (let i = 0; i < picks.length && chasers > 0; i++, chasers--) picks[i] = ROLES.chaser;
  for (let i = picks.length - 1; i >= 0 && tails > 0 && picks[i] === ROLES.midfield; i--, tails--) picks[i] = ROLES.tail;
  rest.forEach((e, i) => { e.role = picks[i]; });
  for (const role of ORDER) {
    const group = ai.filter((e) => e.role === role);
    const [lo, hi] = ROLE_BANDS[role];
    group.forEach((e, i) => {
      const u = group.length > 1 ? hi - ((hi - lo) * i) / (group.length - 1) : role === 'contender' ? hi : (lo + hi) / 2;
      e.skill ??= Math.round(tierSkill(tier, u) * 10) / 10;
    });
  }
  for (const e of entrants) if (e.controller === 'ai') e.skill ??= tierSkill(tier, 0.5);
}

/** Apply a pace change in percent. Most goes through skill; the rest through the pace cap. */
export function pacedProfile(base: number, adjust: number, out: SkillProfile): SkillProfile {
  const P = AI_TUNING.pace;
  const adj = Number.isFinite(adjust) ? clamp(adjust, P.maxAdjustDown, P.maxAdjustUp) : 0;
  if (adj === 0) return skillProfile(base, out);
  const basePace = skillProfile(base, out).pace;
  const used = clamp(base + (adj * P.skillShare) / P.perPoint, 0, 100);
  skillProfile(used, out);
  const left = adj - (used - base) * P.perPoint;
  out.pace = clamp(out.pace + left / 100, Math.min(basePace, 0.8), 1);
  return out;
}

/**
 * Fraction slower than a full-skill driver that `skill` should lap. One smooth curve for every
 * tier; tiers differ only in which part of it their field is drawn from.
 */
export function paceDeficit(skill: number, _tier?: TierId): number {
  const P = AI_TUNING.pace, x = 1 - clamp(Number.isFinite(skill) ? skill : 50, 0, 100) / 100;
  return P.curve * Math.pow(x, P.curveShape);
}

/** Target deficits of a tier's field, read off the shared curve. */
export const TIER_PACE = Object.fromEntries((Object.keys(TIER_BANDS) as TierId[]).map((t) => {
  const [lo, hi] = TIER_BANDS[t];
  return [t, { best: paceDeficit(hi), spread: paceDeficit(lo) - paceDeficit(hi) }];
})) as Record<TierId, { best: number; spread: number }>;

export interface PaceModel { drift: number; trick: number; line: number; open: number }

/** Time this skill's own driving habits cost on a course, as a fraction. */
export function habitLoss(p: SkillProfile, m: PaceModel): number {
  const P = AI_TUNING.pace;
  // Smooth stand-in for the drift level cap, so the estimate has no steps.
  const lvl = 0.6 + 0.4 * clamp((p.skill - 30) / 45, 0, 1);
  return P.driftWeight * m.drift * (1 - p.drift * lvl) + P.trickWeight * m.trick * (1 - p.trick) + P.lineWeight * m.line * (1 - p.lineBlend) + P.noiseWeight * p.noise;
}

/** Cap that sheds `owed` time overall while acting for `open` of the race. */
export function capFor(owed: number, open: number, kart = 1): number {
  const P = AI_TUNING.pace;
  return clamp(1 / ((1 + owed / (Math.max(P.minOpen, open) * P.capEffect)) * kart), P.floor, 1);
}

/** Pace cap that realises `deficit` after the time this skill's driving already costs here. */
export const calibratedPace = (p: SkillProfile, deficit: number, m: PaceModel, kart = 1): number => capFor(Math.max(0, deficit - habitLoss(p, m)), m.open, kart);
