import type { GameParams } from '../../core/params';
import type { QualityTier } from '../../core/quality';
import { classifyDevice, classifyGpu, type DeviceClass, type DeviceInfo } from './classify';
import { applyRecovery } from '../../safeguards/recovery';
import { wantsCinematic } from '../cinematic';
import { createProbeContext, readDevice, releaseContext, runGpuProbe } from './probe';
import { CACHE_VERSION, cacheKey, evaluationGate, featureGate, loadCache, loadPrefs, savedChoice, resolveQuality, saveCache, type CachedAuto, type KeyValueStore, type ResolvedQuality } from './settings';

export interface Selection extends ResolvedQuality {
  /** False in capture/evaluation sessions: nothing is read from or written to storage. */
  active: boolean;
  gate: string | null;
  device?: DeviceClass;
  cache?: CachedAuto;
  probeMs?: number;
  /** The opt-in 30 fps preset was asked for. */
  cinematic?: boolean;
}

export function browserStorage(): KeyValueStore | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}
export const isAutomated = () => typeof navigator !== 'undefined' && (navigator.webdriver === true || /HeadlessChrome/.test(navigator.userAgent ?? ''));

export interface SelectEnv {
  store?: KeyValueStore | null;
  webdriver?: boolean;
  now?: () => number;
  /** Existing context to read the renderer string from. */
  gl?: WebGL2RenderingContext | WebGLRenderingContext | null;
}

/** Detect (or recall) the automatic tier. */
export function detectTier(params: Pick<GameParams, 'raw'>, env: SelectEnv = {}): Pick<Selection, 'device' | 'cache' | 'probeMs'> & { tier: QualityTier; cached: boolean } {
  const store = env.store === undefined ? browserStorage() : env.store;
  const now = (env.now ?? Date.now)();
  let own: WebGL2RenderingContext | null = null;
  const ctx = () => (own ??= createProbeContext());
  try {
    const gl = env.gl ?? ctx();
    if (!gl) return { tier: 'medium', cached: false };
    const info: DeviceInfo = readDevice(gl);
    const key = cacheKey(info);
    const probeFlag = params.raw.get('gpuprobe');
    const hit = probeFlag === '1' ? null : loadCache(store, key, now);
    if (hit) return { tier: hit.tier, cached: true, cache: hit };
    let probeMs: number | undefined;
    if (probeFlag !== '0' && classifyGpu(info.renderer, info.vendor).kind !== 'software') {
      const pgl = ctx();
      const p = pgl && runGpuProbe(pgl);
      if (p) { info.probeScore = p.score; probeMs = p.tookMs; }
    }
    const device = classifyDevice(info);
    const cache: CachedAuto = { v: CACHE_VERSION, key, at: now, tier: device.tier, detected: device.tier, score: device.score, probeScore: info.probeScore, gpu: device.gpu, cap: device.cap };
    saveCache(store, cache);
    return { tier: device.tier, cached: false, device, cache, probeMs };
  } finally { if (own) releaseContext(own); }
}

let early: Selection | null = null;

/**
 * Engine hook, called before the WebGLRenderer exists: `params.quality ?? preselectQuality(params) ?? 'medium'`.
 * Returns undefined when selection is off so the engine keeps its own default.
 */
export function preselectQuality(params: GameParams): QualityTier | undefined {
  early = null;
  if (params.quality || params.without.has('perf-adaptive') || (params.only && !params.only.has('perf-adaptive'))) return undefined;
  try { early = selectStartupQuality(params); } catch (err) { console.warn('[perf] quality selection failed', err); return undefined; }
  return early.source === 'default' ? undefined : early.tier;
}
export function takePreselection(): Selection | null { const s = early; early = null; return s; }

export function selectStartupQuality(params: GameParams, fallback: QualityTier = 'medium', env: SelectEnv = {}): Selection {
  const sel = chooseQuality(params, fallback, env);
  return sel.active ? applyRecovery(sel, env.store === undefined ? browserStorage() : env.store, (env.now ?? Date.now)()) : sel;
}

function chooseQuality(params: GameParams, fallback: QualityTier, env: SelectEnv): Selection {
  const store = env.store === undefined ? browserStorage() : env.store;
  const wd = env.webdriver ?? isAutomated();
  const auto = featureGate(params, 'autoq', wd);
  // `autoq=0` turns off detection but a player's saved choice still applies.
  const active = auto.on || (auto.reason === 'autoq=0' && !evaluationGate(params) && !wd);
  // The UI treats direct and demo routes as test routes and ignores saved settings there.
  const ui = (params.menu && !params.raw.has('demo') && !params.raw.has('screen')) || params.raw.has('persist');
  // Cinematic is only ever chosen by the player and outranks automatic selection.
  const urlCine = wantsCinematic(params.raw);
  const savedCine = active && !params.quality && params.raw.get('cinematic') !== '0' && loadPrefs(store).cinematic === true;
  if (urlCine || savedCine) return { tier: 'ultra', source: urlCine ? 'url' : 'saved', mode: 'manual', active, gate: auto.reason, cinematic: true };
  const saved = active ? savedChoice(store, ui) : undefined;
  let found: Partial<Selection> = {};
  const r = resolveQuality({
    url: params.quality, saved, auto: auto.on, fallback,
    detect: () => { const { tier, cached, ...rest } = detectTier(params, { ...env, store }); found = rest; return { tier, cached }; },
  });
  return { ...r, ...found, active, gate: auto.reason };
}
