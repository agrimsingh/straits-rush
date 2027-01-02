/** Gating, precedence and persistence for adaptive quality. Pure apart from the injected storage. */
import { QUALITY_TIERS, type QualityTier } from '../../core/quality';
import type { GameParams } from '../../core/params';
import { higherTier, minTier, tierIndex, type GpuClass } from './classify';

export interface KeyValueStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

export const CACHE_KEY = 'straits-rush.perf.auto';
export const PREFS_KEY = 'straits-rush.perf.prefs';
/** Settings blob owned by the UI; its `quality` field wins when it names a tier. */
export const UI_SETTINGS_KEY = 'straits-rush.settings';
export const CACHE_VERSION = 6;
/** How long a step-down learned in play holds before the earlier tier is tried again. */
export const DROP_TTL_MS = 3 * 24 * 3600 * 1000;
export const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;

export type QualityChoice = 'auto' | QualityTier;
export interface PlayerPrefs { quality?: QualityChoice; dynres?: boolean; cinematic?: boolean }

export const isTier = (v: unknown): v is QualityTier => typeof v === 'string' && (QUALITY_TIERS as string[]).includes(v);

const flagOf = (v: string | null): boolean | undefined => (v === null ? undefined : !['0', 'false', 'off', 'no'].includes(v.toLowerCase()));

type GateParams = Pick<GameParams, 'raw' | 'manual' | 'cam' | 'view' | 'sandbox'>;

/** Why automatic behaviour must stay off in this session, or null. */
export function evaluationGate(p: GateParams): string | null {
  const q = p.raw;
  if (p.manual || flagOf(q.get('manual')) || flagOf(q.get('capture'))) return 'capture';
  if (p.cam || q.has('cam')) return 'cam';
  if (p.view || q.has('view')) return 'view';
  if (p.sandbox !== undefined || q.has('sandbox') || q.has('scene')) return 'sandbox';
  if (q.get('perf') === 'bench') return 'bench';
  return null;
}

export interface Gate { on: boolean; reason: string | null; forced: boolean }

/**
 * `key` is 'autoq' or 'dynres'. `=0` always disables; `=1` overrides the automated-browser check only,
 * so capture and evaluation sessions stay deterministic.
 */
export function featureGate(p: GateParams, key: 'autoq' | 'dynres', webdriver: boolean): Gate {
  const f = flagOf(p.raw.get(key));
  if (f === false) return { on: false, reason: `${key}=0`, forced: false };
  const e = evaluationGate(p);
  if (e) return { on: false, reason: e, forced: false };
  if (webdriver && f !== true) return { on: false, reason: 'webdriver', forced: false };
  return { on: true, reason: null, forced: f === true };
}

function read(store: KeyValueStore | null | undefined, k: string): Record<string, unknown> | null {
  try { const v = store?.getItem(k); const o = v ? JSON.parse(v) : null; return o && typeof o === 'object' ? o : null; } catch { return null; }
}
function write(store: KeyValueStore | null | undefined, k: string, v: unknown) {
  try { if (v === null) store?.removeItem(k); else store?.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ }
}

export function loadPrefs(store: KeyValueStore | null | undefined): PlayerPrefs {
  const o = read(store, PREFS_KEY) ?? {};
  const out: PlayerPrefs = {};
  if (o.quality === 'auto' || isTier(o.quality)) out.quality = o.quality;
  if (typeof o.dynres === 'boolean') out.dynres = o.dynres;
  if (typeof o.cinematic === 'boolean') out.cinematic = o.cinematic;
  return out;
}
/** `s` as stored by the UI. Extra keys `dynres`/`dynamicResolution` are honoured if a settings screen adds them. */
export function prefsFromUi(s: Record<string, unknown> | null | undefined): PlayerPrefs {
  const out: PlayerPrefs = {};
  if (!s) return out;
  if (s.quality === 'auto' || isTier(s.quality)) out.quality = s.quality;
  const d = s.dynres ?? s.dynamicResolution;
  if (typeof d === 'boolean') out.dynres = d;
  return out;
}
export function savedChoice(store: KeyValueStore | null | undefined, useUi: boolean): QualityChoice | undefined {
  const ui = useUi ? prefsFromUi(read(store, UI_SETTINGS_KEY)).quality : undefined;
  return isTier(ui) ? ui : loadPrefs(store).quality;
}

export function savePrefs(store: KeyValueStore | null | undefined, patch: PlayerPrefs): PlayerPrefs {
  const next = { ...loadPrefs(store), ...patch };
  write(store, PREFS_KEY, next);
  return next;
}

export interface CachedAuto {
  v: number;
  key: string;
  at: number;
  tier: QualityTier;
  /** Tier before any correction learned in play. */
  detected: QualityTier;
  score: number;
  probeScore?: number;
  gpu?: GpuClass;
  /** Highest tier the device allows. */
  cap?: QualityTier;
  /** When live play last lowered the tier. */
  droppedAt?: number;
  /** When live play last raised the tier. */
  raisedAt?: number;
}
/** Identity of the device the cache entry belongs to. */
export const cacheKey = (d: { renderer: string; cores?: number; memoryGB?: number }) => `${d.renderer}|${d.cores ?? 0}|${d.memoryGB ?? 0}`;

export function loadCache(store: KeyValueStore | null | undefined, key: string, now: number): CachedAuto | null {
  const o = read(store, CACHE_KEY) as unknown as CachedAuto | null;
  if (!o || o.v !== CACHE_VERSION || o.key !== key || !isTier(o.tier) || !isTier(o.detected)) return null;
  if (!(now - o.at >= 0 && now - o.at < CACHE_TTL_MS)) return null;
  if (tierIndex(o.tier) > tierIndex(o.detected) && !o.raisedAt) o.tier = o.detected;
  if (o.droppedAt !== undefined && !(now - o.droppedAt < DROP_TTL_MS)) {
    delete o.droppedAt;
    if (tierIndex(o.tier) < tierIndex(o.detected)) o.tier = o.detected;
  }
  if (isTier(o.cap)) o.tier = minTier(o.tier, o.cap);
  return o;
}
export function lowered(c: CachedAuto, to: QualityTier, now: number): CachedAuto {
  const { raisedAt: _, ...rest } = c;
  return { ...rest, tier: to, droppedAt: now };
}
/** The entry with the next tier up, or null when none is allowed or a recent step-down still holds. */
export function raised(c: CachedAuto, now: number): CachedAuto | null {
  const up = higherTier(c.tier);
  if (!up || (c.droppedAt !== undefined && now - c.droppedAt < DROP_TTL_MS)) return null;
  if (tierIndex(up) > tierIndex(c.cap ?? c.detected)) return null;
  const { droppedAt: _, ...rest } = c;
  return { ...rest, tier: up, raisedAt: now };
}
export function saveCache(store: KeyValueStore | null | undefined, c: Omit<CachedAuto, 'v'> | null) { write(store, CACHE_KEY, c && { v: CACHE_VERSION, ...c }); }

export type QualitySource = 'url' | 'saved' | 'cache' | 'detected' | 'external' | 'default';
export interface ResolvedQuality { tier: QualityTier; source: QualitySource; mode: 'auto' | 'manual' }

/** Precedence: `?quality=` > saved player choice > automatic selection > fallback. `detect` runs only when needed. */
export function resolveQuality(o: { url?: QualityTier; saved?: QualityChoice; auto: boolean; fallback?: QualityTier; detect: () => { tier: QualityTier; cached: boolean } }): ResolvedQuality {
  if (o.url) return { tier: o.url, source: 'url', mode: 'manual' };
  if (isTier(o.saved)) return { tier: o.saved, source: 'saved', mode: 'manual' };
  if (!o.auto) return { tier: o.fallback ?? 'medium', source: 'default', mode: 'manual' };
  const d = o.detect();
  return { tier: d.tier, source: d.cached ? 'cache' : 'detected', mode: 'auto' };
}

export const LEARNED_KEY = 'straits-rush.perf.scale';
export const LEARNED_TTL_MS = 7 * 24 * 3600 * 1000;
export interface Learned { scale: number; shed: number }

/** Scale and shed level the last race settled at on this tier. */
export function loadLearned(store: KeyValueStore | null | undefined, tier: QualityTier, now: number): Learned | null {
  const o = read(store, LEARNED_KEY);
  if (!o || o.tier !== tier || typeof o.scale !== 'number' || !(o.scale > 0.2 && o.scale <= 1)) return null;
  const age = now - Number(o.at);
  if (!(age >= 0 && age < LEARNED_TTL_MS)) return null;
  return { scale: o.scale, shed: typeof o.shed === 'number' && o.shed > 0 ? Math.min(2, Math.round(o.shed)) : 0 };
}
export function saveLearned(store: KeyValueStore | null | undefined, tier: QualityTier, l: Learned, now: number) { write(store, LEARNED_KEY, { tier, at: now, ...l }); }
