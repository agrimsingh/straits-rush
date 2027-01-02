/** Which modes, screens and settings the phone version offers. */
import type { Ui } from '../../ui/core/types';
import type { OptDef, TabDef } from '../../ui/system/options';

/** Modes that run on a course. Everything else needs the desktop city. */
export const PHONE_MODES = ['race', 'gp', 'timetrial', 'knockout'];
const CITY_SCREENS = new Set(['map', 'rewards']);
const CITY_FEATURES = new Set(['map']);

export const phoneMode = (m: string) => PHONE_MODES.includes(m);
export const phoneScreen = (id: string) => !CITY_SCREENS.has(id);
export const phoneFeature = (id: string) => !CITY_FEATURES.has(id);

interface ModeLike { mode: string; available: boolean; unavailableReason?: string }
interface CatalogLike { modes: ModeLike[]; mode(m: string): ModeLike }

/** Drop city modes from the list and report them unavailable, so a saved one falls back to a race. */
export function trimCatalog(c: CatalogLike) {
  c.modes = c.modes.filter((m) => phoneMode(m.mode));
  const find = c.mode.bind(c);
  c.mode = (m: string) => {
    const x = find(m);
    return phoneMode(x.mode) ? x : { ...x, available: false, unavailableReason: 'Desktop only' };
  };
}

/** Desktop choices that do nothing on phones. */
/** hudScale too: the phone HUD is already sized to the room the controls leave. */
const DESKTOP_ONLY = new Set(['hudScale', 'quality', 'motionBlur', 'streetFeel', 'volume.ambience']);
/** Kept only when a phone system says it honours them. */
const OPT_IN = new Set(['renderScale', 'dynamicResolution']);
const PAD_ONLY = new Set(['deadzone']);

const COPY: Record<string, string> = {
  showMinimap: 'Shows the track map while you drive.',
  reducedMotion: 'Cuts interface animation and calms the camera.',
  renderScale: 'Sharpness of the 3D view. Lower it for a smoother frame rate.',
  dynamicResolution: 'Lowers sharpness in heavy scenes to hold a steady frame rate.',
  steerSensitivity: 'How quickly the touch stick reaches full steering. Lower is calmer near the centre.',
  rumble: 'A short buzz for taps, drifts, boosts and knocks.',
  invertPitch: 'Swaps up and down while gliding.',
};

export interface TouchControl { label: string; how: string; desc: string }
export const TOUCH_CONTROLS: TouchControl[] = [
  { label: 'Steer', how: 'Drag left side', desc: 'Drag left and right anywhere in the lower left of the screen.' },
  { label: 'Accelerate', how: 'Automatic', desc: 'Your kart drives forward on its own. Turn off auto-accelerate for a Go pedal.' },
  { label: 'Jump Start', how: 'Hold Launch', desc: 'Hold Launch when the 2 appears in the countdown for a flying start.' },
  { label: 'Drift', how: 'Hold Drift', desc: 'Hold Drift and steer into a corner. Let go for a boost.' },
  { label: 'Trick', how: 'Tap Trick', desc: 'Tap Trick off a ramp to land with a boost.' },
  { label: 'Use item', how: 'Tap item', desc: 'Tap the item button to use it. Swipe on it to throw the other way.' },
  { label: 'Glide', how: 'Drag up or down', desc: 'Drag up to dive and down to climb.' },
  { label: 'Brake', how: 'Hold Brake', desc: 'Hold Brake to slow down or reverse.' },
  { label: 'Recover', how: 'Tap Recover', desc: 'Appears when you are stuck or facing the wrong way.' },
  { label: 'Pause', how: 'Top right', desc: 'Tap the pause button in the top right corner.' },
];

export interface SettingsEnv {
  pad: boolean;
  /** Whether the device can vibrate. */
  buzz?: boolean;
  /** Whether a phone system declares support for a key. */
  declared(key: string): boolean;
}

export function offered(key: string, e: SettingsEnv): boolean {
  if (DESKTOP_ONLY.has(key)) return false;
  if (OPT_IN.has(key)) return e.declared(key);
  if (PAD_ONLY.has(key)) return e.pad;
  if (key === 'rumble') return e.pad || !!e.buzz;
  return true;
}

export function phoneAssist(o: OptDef): OptDef {
  if (o.key !== 'cruiseThrottle') return o;
  const later = typeof o.desc === 'string' && o.desc.includes('retry') ? ' Changes apply when you retry this run.' : '';
  return { ...o, label: 'Auto-accelerate', desc: `Drives forward for you. Turn it off for a Go pedal.${later}` };
}

export function phoneTabs(tabs: TabDef[], e: SettingsEnv): TabDef[] {
  const keep = (o: OptDef): OptDef => (COPY[o.key] && !(e.pad && o.key === 'steerSensitivity') ? { ...o, desc: COPY[o.key] } : o);
  const gfx = tabs.find((t) => t.id === 'graphics');
  // Graphics keeps its own tab only when the phone renderer offers resolution choices.
  if ([...OPT_IN].some((k) => e.declared(k))) return tabs.map((t) => ({ ...t, ...(t.id === 'controls' ? { intro: 'How to drive with touch.' } : {}), opts: () => t.opts().filter((o) => offered(o.key, e)).map(keep) }));
  const moved = () => (gfx?.opts() ?? []).filter((o) => offered(o.key, e)).map((o) => keep({ ...o, section: o.key === 'cameraShake' ? 'Camera' : 'Picture' }));
  return tabs.filter((t) => t.id !== 'graphics').map((t) => {
    const own = () => t.opts().filter((o) => offered(o.key, e)).map(keep);
    if (t.id === 'interface') return { ...t, opts: () => [...own(), ...moved()] };
    if (t.id === 'controls') return { ...t, intro: 'How to drive with touch.', opts: own };
    return { ...t, opts: own };
  });
}

export function hasPad(ui: Ui): boolean {
  if (ui.input.device === 'gamepad') return true;
  try { return [...(navigator.getGamepads?.() ?? [])].some((g) => g?.connected); } catch { return false; }
}
