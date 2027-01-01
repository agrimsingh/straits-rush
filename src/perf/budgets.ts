import type { QualitySettings, QualityTier } from '../core/quality';
import data from './budgets.json';

export interface SubsystemBudget {
  id: string;
  /** Owning team. */
  team: string;
  scope: string;
  /** Thousands of triangles in the main colour pass. */
  trisK: number;
  /** Draw calls in the main colour pass. */
  draws: number;
  /** Added GPU ms per frame on the reference device of the tier, at 1080p. */
  gpuMs: number;
  /** Main-thread ms per frame. */
  cpuMs: number;
  /** Resident texture memory. Included in gpuMB. */
  texMB: number;
  /** All resident GPU memory: textures, geometry, render targets. */
  gpuMB: number;
  /** Distinct shader programs. */
  programs: number;
  /** Own texture fetches per fragment, excluding the shared lighting. */
  taps: number;
  /** Bytes (MB) fetched before the first playable frame. */
  downloadMB: number;
  /** Further bytes (MB) streamed after play starts, over one session. */
  streamMB: number;
  /** Total published asset size. */
  assetsMB: number;
  /** Gzipped size in the repository. */
  repoKB: number;
}

export const BUDGETS = data;

/** A quality tier, or the opt-in 30 fps preset that runs on top of `ultra`. */
export type BudgetTier = QualityTier | 'cinematic';
export type TierBudget = (typeof data.tiers)[QualityTier];
export const tierBudget = (tier: BudgetTier): TierBudget => (tier === 'cinematic' ? data.cinematic : data.tiers[tier]);
export const isCinematic = (q: Pick<QualitySettings, 'custom'> | undefined): boolean => q?.custom?.cinematic === true;
/** Budget tier for the running quality settings. */
export const budgetTier = (q: Pick<QualitySettings, 'tier' | 'custom'>): BudgetTier => (isCinematic(q) ? 'cinematic' : q.tier);

/** Frame-time limits in the tier's own device time. */
export function frameTarget(tier: BudgetTier = 'medium') {
  const k = 60 / tierBudget(tier).fps, t = data.target;
  if (k === 1) return t;
  const r = (v: number) => Math.round(v * k * 10) / 10;
  return { ...t, frameMs: r(t.frameMs), p95Ms: r(t.p95Ms), p99Ms: r(t.p99Ms), hitchMs: r(t.hitchMs), gpuMs: r(t.gpuMs), cpuMs: r(t.cpuMs) };
}

/** Extra GPU work granted above `medium` for one feature group, in VM ms at 1080p. */
export function extraVmMs(feature: string, tier: BudgetTier): number {
  const f = data.extraGpu.find((x) => x.id === feature);
  return f && (tier === 'high' || tier === 'ultra' || tier === 'cinematic') ? f[tier] / data.conversion.vmGpu : 0;
}

/** Medium-tier numbers scaled to `tier`. Frame-time columns are in that tier's own device time. */
export function subsystemBudget(id: string, tier: BudgetTier = 'medium'): SubsystemBudget | undefined {
  const b = data.subsystems.find((s) => s.id === id);
  if (!b) return undefined;
  const t = tierBudget(tier), m = data.tiers.medium;
  const geo = (v: number) => Math.round(v * t.scale);
  const extra = tier === 'high' || tier === 'ultra' || tier === 'cinematic' ? data.extraGpu.reduce((n, f) => n + (f.row === id ? f[tier] : 0), 0) : 0;
  const k = 60 / t.fps;
  return {
    ...b,
    gpuMs: t.work === 1 ? b.gpuMs : Math.round(((b.gpuMs + extra) / t.work) * k * 100) / 100,
    cpuMs: Math.round(b.cpuMs * k * 100) / 100,
    taps: Math.round(b.taps * t.tapScale),
    trisK: geo(b.trisK),
    draws: Math.round((b.draws * t.draws) / m.draws),
    texMB: Math.round((b.texMB * t.texMB) / m.texMB),
    gpuMB: Math.round((b.gpuMB * t.gpuMB) / m.gpuMB),
    programs: Math.round((b.programs * t.programs) / m.programs),
    streamMB: Math.round((b.streamMB * t.streamMB) / m.streamMB),
    downloadMB: Math.round((b.downloadMB * t.downloadMB * 10) / m.downloadMB) / 10,
  };
}

export interface LodAllowance {
  id: string;
  team: string;
  /** Triangles drawn per object at each LOD, instances included. */
  tris: number[];
  /** Metres from the camera to the nearest surface at which each LOD ends. One fewer than `tris` means the last LOD never ends. */
  dist: number[];
  /** Draw calls at LOD0. */
  draws: number;
  /** Triangles of the shadow caster. */
  shadowTris: number;
}

/** Allowance for one authored object at `tier`. `low` skips LOD0, so its first entry repeats LOD1. */
export function lodAllowance(id: string, tier: BudgetTier = 'medium'): LodAllowance | undefined {
  const a = data.lod.assets.find((x) => x.id === id);
  if (!a) return undefined;
  const t = tierBudget(tier), up = (v: number) => Math.round(v * t.lodTris);
  return { ...a, tris: tier === 'low' ? [a.tris[1], ...a.tris.slice(1)] : a.tris.map(up), dist: a.dist.map((d) => Math.round(d * t.lodReach)), shadowTris: up(a.shadowTris) };
}

/** Thousands of LOD0 triangles a team may have in view at once. */
export const lod0PoolK = (team: keyof typeof data.lod.poolK, tier: BudgetTier = 'medium'): number => Math.round(data.lod.poolK[team] * tierBudget(tier).scale);
