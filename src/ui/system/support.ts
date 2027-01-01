/** Which player settings something in this build actually honours. */
import { isPhone } from '../../phone/mode';
import { phoneHud } from '../../phone/hud/hooks';
import { QUALITY_TIERS, type QualityTier } from '../../core/quality';
import { cap } from '../core/dom';
import { gameplayOf } from '../core/raceView';
import type { Ui } from '../core/types';

const post = Object.values(import.meta.glob<Record<string, unknown>>('../../render/post/index.ts', { eager: true, import: 'DEFAULT_POST_OPTIONS' }))[0];
const hud = Object.values(import.meta.glob<any>('../hud/*.feature.ts', { eager: true, import: 'default' })).flat();
const hasHud = hud.length > 0;
const raceAssists = Object.values(import.meta.glob<any>('../../sim/race/race.ts', { eager: true }))[0];
/** Assists owned by race flow, which switches them off in Clock Runs. */
const RACE_ASSISTS = new Set(['autoItems', 'wideStart']);
export const isRaceAssist = (key: string) => RACE_ASSISTS.has(key);
function liveAssists(ui: Ui) {
  const r = ui.race, race = r && raceAssists?.setAssists ? safe(() => gameplayOf(r.sim)) : null;
  if (!r || !race) return null;
  const i = race.racers.findIndex((x: any) => x.entrant?.controller === 'human');
  return i < 0 ? null : { race, id: race.racers[i].id ?? i };
}
let hudSource: string | null = null;
/** Property names survive minification, so the HUD's own code tells whether it reads a key. */
const hudReads = (ui: Ui, key: string) => {
  hudSource ??= hud.map((d) => String(d?.create ?? '')).join('\n');
  return hudSource.includes(key) || (key === 'showSpeed' && !!ui.hudRoot?.querySelector('.hd-speed'));
};

export const safe = <T>(fn: () => T, d?: T): T | undefined => { try { return fn() ?? d; } catch { return d; } };

type Declared = readonly string[] | Set<string> | Record<string, boolean> | ((key: string) => boolean) | undefined;
export function declares(d: Declared, key: string): boolean {
  if (!d) return false;
  if (typeof d === 'function') return !!d(key);
  if (d instanceof Set) return d.has(key);
  if (Array.isArray(d)) return d.includes(key);
  return !!(d as Record<string, boolean>)[key];
}

/** Honoured by the UI core itself. */
const CORE = new Set(['quality', 'showFps', 'steerSensitivity', 'invertPitch', 'steerAssist', 'cruiseThrottle', 'showSpeed', 'hudScale', 'reducedMotion', 'colorSafe', 'highContrast']);

/**
 * Settings nobody reads yet (autoItems, wideStart) appear once a consumer lists them in
 * `ui.provide('honouredSettings', [...keys])` or `settingsTarget.supports`.
 */
export function honours(ui: Ui, key: string): boolean {
  if (CORE.has(key)) return true;
  if (isPhone() && phoneHud.honours?.(ui, key)) return true;
  if (safe(() => declares(ui.ext('honouredSettings'), key) || declares(ui.svc('settingsTarget')?.supports, key))) return true;
  if (ui.demo && ui.ctx.params.raw.has('allsettings')) return true;
  const ki = ui.svc('kartInput');
  const postOpts = () => safe<Record<string, unknown>>(() => ui.svc('render')?.pipeline?.post?.getOptions?.());
  if (key.startsWith('volume') || key === 'muted') return !!ui.svc('audio');
  switch (key) {
    case 'renderScale': return !!safe(() => (postOpts() && 'renderScale' in postOpts()!) || typeof ui.svc('pipeline')?.setRenderScale === 'function');
    case 'dynamicResolution': return !!ui.svc('perfAdaptive');
    case 'motionBlur': return !!post && 'motionBlur' in post && !!postOpts();
    case 'cameraShake': return !!ki?.applySettings && typeof ui.svc('cameraFx')?.setComfort === 'function';
    case 'deadzone': return typeof ki?.applySettings === 'function';
    case 'rumble': return typeof ki?.rumble === 'function';
    case 'autoItems': case 'wideStart': return typeof raceAssists?.setAssists === 'function';
    case 'showTimer': return hasHud;
    case 'showSpeed': return hudReads(ui, key);
    case 'showMinimap': return hasHud || !!ui.ext('cityMap');
    default: return false;
  }
}

// ---------- graphics quality ----------
interface AdaptiveLike { autoTier?: QualityTier | null; tier?: QualityTier; mode?: string; source?: string; choice?: string; autoBlocked?: string | null; cinematic?: boolean }
const tierName = (t: unknown) => (typeof t === 'string' && t ? (Object.hasOwn(NAMES, t) ? NAMES[t] : cap(t)) : '');
const NAMES: Record<string, string> = { low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra', cinematic: 'Cinematic' };
export { tierName };

export function autoTier(ui: Ui): string {
  const s = safe<AdaptiveLike>(() => ui.svc('perfAdaptive')?.getState());
  if (s?.autoTier) return s.autoTier;
  const staged = ui.demo ? ui.ext<string>('stagedAutoTier') : undefined;
  if (staged) return staged;
  // Automation and forced URLs skip detection; show what the default resolves to.
  if (s && (s.mode === 'auto' || s.source === 'default' || s.autoBlocked === 'webdriver')) return s.tier ?? '';
  if (!ui.svc('perfAdaptive') && ui.settings.value.quality === 'auto') return ui.ctx.quality?.tier ?? '';
  return '';
}
export const qualityLabel = (ui: Ui, q: string) => { if (q !== 'auto') return tierName(q); const t = tierName(autoTier(ui)); return t ? `Auto · ${t}` : 'Auto'; };

/** Gates under which the controller refuses the cinematic preset. */
const FIXED = new Set(['capture', 'cam', 'view', 'sandbox', 'bench']);
/** The cinematic preset lives in the adaptive controller, which also remembers it. */
export function hasCinematic(ui: Ui): boolean {
  const a = ui.svc('perfAdaptive'), s = safe<AdaptiveLike>(() => a?.getState?.());
  return typeof a?.setCinematic === 'function' && !!s && !FIXED.has(s.autoBlocked ?? '');
}
const cineOn = (ui: Ui) => !!safe<AdaptiveLike>(() => ui.svc('perfAdaptive')?.getState?.())?.cinematic;
/** The quality choice as the settings row shows it. */
export const qualityChoice = (ui: Ui): string => (cineOn(ui) ? 'cinematic' : ui.settings.value.quality);

/** Without an adaptive controller the chosen tier only reaches the engine through here in some sessions. */
export function setQuality(ui: Ui, q: QualityTier | 'auto' | 'cinematic') {
  if (q === 'cinematic') { safe(() => ui.svc('perfAdaptive')?.setCinematic?.(true)); return; }
  const was = cineOn(ui);
  ui.settings.set('quality', q);
  if (was) leaveCinematic(ui, q);
  followQuality(ui, q);
}
/** Sessions that ignore the settings event still have to leave cinematic. */
function leaveCinematic(ui: Ui, q: QualityTier | 'auto') {
  if (!cineOn(ui)) return;
  const a = ui.svc('perfAdaptive');
  safe(() => { a.setQuality(q, false); a.setCinematic(false); });
}
function followQuality(ui: Ui, q: QualityTier | 'auto') {
  if (q === 'auto' || !QUALITY_TIERS.includes(q) || ui.ctx.quality?.tier === q) return;
  const a = ui.svc('perfAdaptive'), s = safe<AdaptiveLike>(() => a?.getState?.());
  // Automated browsers gate the controller off, so it ignores the event. Real sessions handle it themselves.
  if (a && s?.autoBlocked === 'webdriver') safe(() => a.setQuality?.(q, false));
}

export function resetSettings(ui: Ui, keys: string[]) {
  const top = [...new Set(keys.map((k) => k.split('.')[0]))];
  const ki = ui.race ? ui.svc('kartInput') : null, was = ki?.autoAccel;
  const keep = guardDeferred(ui), wasCine = top.includes('quality') && cineOn(ui);
  ui.settings.reset(top);
  keep();
  // A reset re-applies every key; leave a hotkey-toggled cruise alone.
  if (ki && !top.includes('cruiseThrottle')) ki.autoAccel = was;
  if (top.includes('steerAssist')) applyAssist(ui, ui.settings.value.steerAssist);
  for (const k of top) if (isRaceAssist(k)) applyRaceAssist(ui, k, !!ui.settings.get(k));
  if (wasCine) leaveCinematic(ui, ui.settings.value.quality);
  if (top.includes('quality')) followQuality(ui, ui.settings.value.quality);
}

const tune = Object.values(import.meta.glob<any>('../../sim/kart/tuning.ts', { eager: true, import: 'tuning' }))[0];
export function assistCap() { const n = tune?.drift?.assistMaxLevel; return typeof n === 'number' && n < 3 ? ` Drift Boost stops at level ${n}.` : ''; }

// ---------- live assists ----------
const playerKart = (ui: Ui) => { const k = ui.race?.sim.karts[ui.race.focus]; return k?.kind === 'player' ? k : ui.race?.sim.karts.find((x) => x.kind === 'player'); };
/** A Clock Run files its record as assisted or not at the start, so mid-run changes wait for the restart. */
export const assistsDeferred = (ui: Ui) => !!ui.race && ui.view?.mode === 'timetrial';
function applyAssist(ui: Ui, on: boolean) { const k = playerKart(ui); if (k && !assistsDeferred(ui)) k.assist = on; }

function applyRaceAssist(ui: Ui, key: string, on: boolean) {
  const l = assistsDeferred(ui) ? null : liveAssists(ui);
  if (l) safe(() => raceAssists.setAssists(l.race, l.id, { [key]: on }));
}

/** Remember live cruise so a mid-run edit does not leak into the current Clock Run. */
export function guardDeferred(ui: Ui): () => void {
  const ki = assistsDeferred(ui) ? ui.svc('kartInput') : null;
  if (!ki) return () => {};
  const was = ki.autoAccel;
  return () => { ki.autoAccel = was; };
}

/** Assists read live state during a race, since hotkeys can change them. */
export function assistOn(ui: Ui, key: string): boolean {
  if (ui.race && !assistsDeferred(ui)) {
    if (key === 'steerAssist') { const k = playerKart(ui); if (k && typeof k.assist === 'boolean') return k.assist; }
    if (isRaceAssist(key)) { const l = liveAssists(ui), v = l && safe<boolean>(() => raceAssists.assistsOf(l.race, l.id)[key]); if (typeof v === 'boolean') return v; }
    if (key === 'cruiseThrottle') { const ki = ui.svc('kartInput'); if (ki && typeof ki.autoAccel === 'boolean') return ki.autoAccel; }
  }
  return !!ui.settings.get(key);
}
export function setAssist(ui: Ui, key: string, on: boolean) {
  const keep = guardDeferred(ui);
  ui.settings.set(key, on);
  keep();
  if (isRaceAssist(key)) applyRaceAssist(ui, key, on);
  if (key === 'steerAssist') { applyAssist(ui, on); if (!ui.settings.value.assistOffered) ui.settings.set('assistOffered', true); }
}
/** Why an assist cannot change right now. */
export function assistLock(ui: Ui, key: string): string {
  if (!ui.race) return '';
  if (isRaceAssist(key) && assistsDeferred(ui)) return 'Off during Clock Runs.';
  const k = playerKart(ui);
  if (key === 'steerAssist' && k && (k.mode === 'air' || k.mode === 'glide' || k.mode === 'respawn')) return 'Available once your wheels are down.';
  return '';
}
