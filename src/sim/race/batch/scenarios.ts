// Field plans for batch scenarios. Follows the protocols in the AI and item design notes.
import { tierSkill } from '../../ai/skill';
import type { TierId } from '../types';
import type { BatchJob } from './runner';

export const SCENARIOS = ['default', 'spread', 'equal', 'proxy', 'delay'] as const;
export type Scenario = (typeof SCENARIOS)[number];

/** Proxy presets as a position in the tier's skill band (may exceed 0..1). */
export const PROXIES: Record<string, number> = { novice: 0.55, mid: 0.75, ace: 1.6 };

export interface Plan { subject: number; equalStats: boolean; slots: { member: string; skill?: number; proxy?: boolean }[] }

export function proxySkill(p: string, tier: string): number {
  const v = p in PROXIES ? tierSkill(tier as TierId, PROXIES[p]) : Number(p);
  if (!Number.isFinite(v)) throw new Error(`--proxy must be a number or one of ${Object.keys(PROXIES).join(', ')}`);
  return Math.max(0, Math.min(100, v));
}

export function planField(job: BatchJob): Plan {
  const n = job.karts ?? 12, tier = job.classId as TierId;
  const member = Array.from({ length: n }, (_, i) => (i + (job.index % n)) % n);
  const sc = (job.scenario ?? (job.spread ? 'spread' : 'default')) as Scenario;
  const base = member.map((m) => ({ member: `m${m}` }));
  switch (sc) {
    case 'default': return { subject: -1, equalStats: false, slots: base };
    case 'spread': return { subject: -1, equalStats: true, slots: base.map((b, i) => ({ ...b, skill: Math.round(100 - (member[i] * 60) / Math.max(1, n - 1)) })) };
    case 'equal': case 'delay': {
      const skill = tierSkill(tier);
      return { subject: sc === 'delay' ? member.indexOf(Math.floor(n / 2)) : -1, equalStats: true, slots: base.map((b) => ({ ...b, skill })) };
    }
    case 'proxy':
      // Like a real player, the proxy starts at the back.
      return { subject: n - 1, equalStats: true, slots: base.map((_, i) => (i === n - 1 ? { member: 'proxy', skill: proxySkill(job.proxy ?? 'mid', tier), proxy: true } : { member: `m${i}` })) };
    default: { const never: never = sc; throw new Error(`Unknown scenario ${never}`); }
  }
}
