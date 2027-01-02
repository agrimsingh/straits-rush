/** Persistent player settings. Other modules read them from service 'uiSettings' and the 'ui:settings' event. */
import type { QualityTier } from '../../core/quality';
import { isPhone } from '../../phone/mode';
import { phoneDefaults, trialAssisted } from '../../phone/touch/defaults';
import { load, save, type KV } from './storage';

export interface Settings {
  /** 'auto' leaves the engine default. */
  quality: QualityTier | 'auto';
  /** Resolution multiplier applied on top of the tier. */
  renderScale: number;
  dynamicResolution: boolean;
  motionBlur: boolean;
  /** 0..1 */
  cameraShake: number;
  showFps: boolean;

  volume: { master: number; music: number; sfx: number; engine: number; ambience: number; ui: number };
  muted: boolean;

  /** 0.5..1.5 */
  steerSensitivity: number;
  deadzone: number;
  rumble: boolean;
  invertPitch: boolean;
  /** Overrides keyed by action id -> KeyboardEvent.code. */
  bindings: Record<string, string>;

  steerAssist: boolean;
  cruiseThrottle: boolean;
  autoItems: boolean;
  wideStart: boolean;
  assistOffered: boolean;

  /** 0.8..1.3 */
  /** Street-racing camera, effects and HUD. Off restores the classic presentation. */
  streetFeel: boolean;
  hudScale: number;
  showTimer: boolean;
  showSpeed: boolean;
  showCallouts: boolean;
  showMinimap: boolean;
  reducedMotion: boolean;
  colorSafe: boolean;
  highContrast: boolean;
  [extra: string]: any;
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'auto', renderScale: 1, dynamicResolution: true, motionBlur: true, cameraShake: 1, showFps: false,
  volume: { master: 0.8, music: 0.7, sfx: 1, engine: 0.8, ambience: 0.8, ui: 0.8 }, muted: false,
  steerSensitivity: 1, deadzone: 0.12, rumble: true, invertPitch: false, bindings: {},
  steerAssist: false, cruiseThrottle: false, autoItems: false, wideStart: false, assistOffered: false,
  streetFeel: true, hudScale: 1, showTimer: true, showSpeed: false, showCallouts: true, showMinimap: true, reducedMotion: false, colorSafe: false, highContrast: false,
};

export class SettingsStore {
  readonly value: Settings;
  private subs = new Set<(key: string, s: Settings) => void>();
  private variants = new Map<string, { slot: string; kept: unknown; def: unknown }>();
  constructor(private kv?: KV, private persist = true) {
    const d = structuredClone(DEFAULT_SETTINGS);
    if (!kv && typeof matchMedia === 'function') d.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const saved = load<Partial<Settings>>('settings', {}, kv);
    for (const k of Object.keys(saved ?? {})) {
      if (k in d && typeof saved[k] !== typeof d[k]) continue;
      d[k] = k === 'volume' ? { ...d.volume, ...saved.volume } : saved[k];
    }
    this.value = d;
    if (isPhone()) phoneDefaults(this, kv);
  }
  /** `key` may be dotted, e.g. 'volume.music'. */
  set(key: string, v: unknown) {
    const [a, b] = key.split('.');
    if (b) this.value[a] = { ...this.value[a], [b]: v }; else this.value[key] = v;
    this.commit(key);
  }
  get(key: string): any { const [a, b] = key.split('.'); return b ? this.value[a]?.[b] : this.value[a]; }
  /**
   * Give one key its own default and saved value while a variant of the game is active.
   * The usual saved value is kept untouched and returns when `variant` is null.
   */
  useVariant(key: string, variant: { name: string; def: unknown } | null) {
    const cur = this.variants.get(key), slot = variant && `settings.${variant.name}.${key}`;
    if ((cur?.slot ?? null) === slot) return;
    if (cur) { this.value[key] = cur.kept; DEFAULT_SETTINGS[key] = cur.def; this.variants.delete(key); }
    if (!variant || !slot) return;
    this.variants.set(key, { slot, kept: this.value[key], def: DEFAULT_SETTINGS[key] });
    DEFAULT_SETTINGS[key] = variant.def;
    const saved = load<unknown>(slot, variant.def, this.kv);
    this.value[key] = typeof saved === typeof variant.def ? saved : variant.def;
  }
  reset(keys?: string[]) {
    const d = structuredClone(DEFAULT_SETTINGS);
    for (const k of keys ?? Object.keys(d)) if (k !== 'assistOffered') this.value[k] = d[k];
    this.commit('*');
  }
  on(fn: (key: string, s: Settings) => void) { this.subs.add(fn); return () => void this.subs.delete(fn); }
  private commit(key: string) {
    if (this.persist && !this.variants.size) save('settings', this.value, this.kv);
    else if (this.persist) {
      const out = { ...this.value };
      for (const [k, v] of this.variants) { save(v.slot, out[k], this.kv); out[k] = v.kept; }
      save('settings', out, this.kv);
    } for (const f of [...this.subs]) f(key, this.value); }
  get assisted() { if (isPhone()) return trialAssisted(this); return this.value.steerAssist || this.value.cruiseThrottle; }
}
