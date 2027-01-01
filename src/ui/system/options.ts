/** What each settings tab offers. Rows nothing honours are dropped. */
import { isPhone } from '../../phone/mode';
import { phoneHud } from '../../phone/hud/hooks';
import { feelAny, feelForced } from '../../core/feel';
import { QUALITY_PRESETS, QUALITY_TIERS, type QualitySettings, type QualityTier } from '../../core/quality';
import { DEFAULT_SETTINGS } from '../core/settings';
import type { Ui } from '../core/types';
import { pct, sliderRow, stepRow, toggleRow, type Choice, type Row } from './kit';
import { assistCap, assistLock, assistOn, assistsDeferred, autoTier, hasCinematic, honours, isRaceAssist, qualityChoice, qualityLabel, setAssist, setQuality, tierName } from './support';

export type Val<T> = T | (() => T);
export const val = <T>(v: Val<T> | undefined): T | undefined => (typeof v === 'function' ? (v as () => T)() : v);

interface Common { key: string; label: string; desc: Val<string>; icon?: string; section?: string; note?: Val<string>; lock?: () => string }
export type OptDef = Common & (
  | { kind: 'toggle'; get?: () => boolean; set?: (v: boolean) => void }
  | { kind: 'slider'; min: number; max: number; step: number; fmt?: (v: number) => string; live?: boolean }
  | { kind: 'step'; choices: () => Choice<any>[]; get?: () => any; set?: (v: any) => void }
);
export interface TabDef { id: string; label: string; icon: string; intro: string; opts: () => OptDef[] }

export const defaultOf = (key: string) => { const [a, b] = key.split('.'); return b ? DEFAULT_SETTINGS[a]?.[b] : DEFAULT_SETTINGS[a]; };

const TIER_TEXT: Record<string, string> = {
  low: 'Smoothest on modest hardware. Shorter draw distance and lighter streets.',
  medium: 'A balanced city with shadows and reflections.',
  high: 'Busier streets, sharper shadows and longer views.',
  ultra: 'Everything the city has. Best on a strong graphics card.',
  cinematic: 'Beyond Ultra: longer views and a fuller city, held at 30 frames a second. For strong graphics cards.',
};

function qualityDesc(ui: Ui) {
  const a = ui.svc('perfAdaptive')?.getState?.();
  if (a?.reloading) return ui.race ? 'Reloading the game to apply this. The current race ends.' : 'Reloading the game to apply this.';
  return tierDesc(ui) + (a?.reloads ? ' A new tier reloads the game.' : '');
}
function tierDesc(ui: Ui) {
  const q = qualityChoice(ui);
  if (q === 'cinematic') return TIER_TEXT.cinematic;
  if (q !== 'auto') return `${TIER_TEXT[q] ?? ''} Higher tiers cost more frame rate.`.trim();
  const t = tierName(autoTier(ui));
  if (!ui.svc('perfAdaptive')) return t ? `Uses the default for this device: ${t}.` : 'Uses the default for this device.';
  return t ? `Matched to your graphics hardware. It picked ${t}, and may lower quality if the frame rate struggles.` : 'Matched to your graphics hardware when you next start the game.';
}

const tg = (key: string, label: string, desc: string, section?: string, icon?: string): OptDef => ({ kind: 'toggle', key, label, desc, section, icon });
const sl = (key: string, label: string, desc: Val<string>, min: number, max: number, step: number, section?: string, extra: Partial<Extract<OptDef, { kind: 'slider' }>> = {}): OptDef => ({ kind: 'slider', key, label, desc, min, max, step, section, ...extra });

export function assistOpts(ui: Ui): OptDef[] {
  const later = (key: string) => assistsDeferred(ui) && !isRaceAssist(key);
  const a = (key: string, label: string, icon: string, desc: string): OptDef => ({
    kind: 'toggle', key, label, icon, desc: later(key) ? `${desc} Changes apply when you retry this run.` : desc,
    get: () => assistOn(ui, key), set: (v) => setAssist(ui, key, v), lock: () => assistLock(ui, key),
    note: later(key) ? 'Applies on retry' : undefined,
  });
  return [
    a('steerAssist', 'Steering assist', 'route', `A gentle nudge guides you through corners and keeps you away from drops.${assistCap()}`),
    a('cruiseThrottle', 'Cruise throttle', 'speed', 'Holds the accelerator for you. Brake whenever you need to slow down.'),
    a('autoItems', 'Auto item use', 'item', 'Uses items on simple rules. You can still use them yourself. Off in Clock Runs.'),
    a('wideStart', 'Forgiving Jump Start', 'bolt', 'Widens the Jump Start window and removes the stall for starting early. Off in Clock Runs.'),
  ].filter((o) => honours(ui, o.key)).map((o) => (isPhone() && phoneHud.assist ? phoneHud.assist(o) : o));
}

export function tabs(ui: Ui): TabDef[] {
  const S = ui.settings.value;
  const vol = (b: string, label: string, icon: string, desc: string) => sl(`volume.${b}`, label, desc, 0, 1, 0.05, b === 'master' ? 'Output' : 'Mix', { icon });
  return [
    { id: 'graphics', label: 'Graphics', icon: 'display', intro: 'Trade detail for frame rate.', opts: () => [
      { kind: 'step', key: 'quality', label: 'Quality', section: 'Picture', desc: () => qualityDesc(ui), choices: () => ['auto', ...QUALITY_TIERS, ...(hasCinematic(ui) ? ['cinematic'] : [])].map((v) => ({ v, label: qualityLabel(ui, v) })), get: () => qualityChoice(ui), set: (v) => setQuality(ui, v) },
      sl('renderScale', 'Render scale', () => 'Sharpness of the 3D view. 100% follows the quality tier. Lower it for a smoother frame rate.' + (honours(ui, 'dynamicResolution') && S.dynamicResolution ? ' With dynamic resolution on, this is the ceiling.' : ''), 0.5, 1.5, 0.05, 'Picture', { live: false }),
      tg('dynamicResolution', 'Dynamic resolution', 'Automatically lowers render scale in heavy scenes to hold a steady frame rate, and raises it again when there is room.', 'Picture'),
      { ...tg('motionBlur', 'Motion blur', 'Blurs fast movement for a sense of speed.', 'Picture'), lock: () => (S.reducedMotion ? 'Off while motion is reduced' : '') },
      sl('cameraShake', 'Camera shake', 'Strength of camera shake from boosts, landings and knocks.', 0, 1, 0.1, 'Picture'),
      tg('showFps', 'Performance stats', 'Shows frame rate and timing in the corner of the screen.', 'Diagnostics'),
    ] },
    { id: 'audio', label: 'Audio', icon: 'volume', intro: 'Set how loud the race gets.', opts: () => [
      tg('muted', 'Mute all', 'Silences the game and keeps your mix for later.', 'Output', 'mute'),
      vol('master', 'Master', 'volume', 'Overall loudness of the game.'),
      vol('music', 'Music', 'music', 'The soundtrack on each track and in the menus.'),
      vol('engine', 'Engines', 'kart', 'Your kart and the rivals around you.'),
      vol('sfx', 'Effects', 'bolt', 'Drifts, boosts, items and collisions.'),
      vol('ambience', 'City ambience', 'building', 'Traffic, crossings, hawker centres, rain and the bay.'),
      vol('ui', 'Interface', 'menu', 'Menu sounds and race signals.'),
    ] },
    { id: 'controls', label: 'Controls', icon: 'gamepad', intro: 'How the kart answers.', opts: () => [
      sl('steerSensitivity', 'Steering sensitivity', 'How quickly the left stick reaches full steering. Lower is calmer near the centre. Gamepad only.', 0.5, 1.5, 0.05, 'Feel', { fmt: (v) => `${v.toFixed(2)}×` }),
      sl('deadzone', 'Stick deadzone', 'How far the stick moves before it counts. Raise it if your kart drifts on its own.', 0, 0.3, 0.01, 'Feel'),
      tg('invertPitch', 'Invert glide pitch', 'Push forward to climb while gliding, and pull back to dive.', 'Feel'),
      { kind: 'toggle', key: 'rumble', label: 'Vibration', section: 'Feel', desc: 'Gamepad vibration for drifts, boosts and knocks.', set: (v) => { ui.settings.set('rumble', v); if (v) ui.svc('kartInput')?.rumble?.(0.3, 0.4, 160); } },
    ] },
    { id: 'assists', label: 'Assists', icon: 'assist', intro: 'Set the drive up your way.', opts: () => assistOpts(ui) },
    { id: 'interface', label: 'Interface', icon: 'layers', intro: 'What you see while driving.', opts: () => [
      { kind: 'toggle', key: 'streetFeel', label: 'Street-racing style', section: 'Display',
        desc: 'A livelier camera, speed and impact effects, cinematic shots and the matching race display. Turn it off for the classic camera and display. Handling stays the same. Changes apply from your next race.',
        get: () => (feelForced(ui.ctx.params.raw) ? feelAny(ui.ctx.params.raw) : S.streetFeel),
        lock: () => (feelForced(ui.ctx.params.raw) ? 'Set by the page address' : ''),
        note: () => (ui.race ? 'Applies next race' : '') },
      sl('hudScale', 'HUD scale', 'Size of the race display, the cruise map and notifications.', 0.8, 1.3, 0.05, 'Display'),
      tg('showTimer', 'Race timer', 'Shows elapsed time in races. Clock Runs always show it.', 'Display'),
      tg('showSpeed', 'Speedometer', 'Shows your current speed while driving.', 'Display'),
      tg('showCallouts', 'Race callouts', 'Shows short callouts for hits, blocks and big passes.', 'Display'),
      tg('showMinimap', 'Minimap', 'Shows the track or city map while you drive.', 'Display'),
      tg('reducedMotion', 'Reduce motion', 'Cuts interface animation and calms head movement on foot.', 'Accessibility'),
      tg('colorSafe', 'Colour-safe palette', 'Swaps green and red status colours for blue and orange.', 'Accessibility'),
      tg('highContrast', 'High contrast', 'Solid panels, brighter text and stronger focus outlines.', 'Accessibility'),
    ] },
  ];
}

export function optRow(ui: Ui, d: OptDef, onFocus: () => void, o: { icon?: boolean } = {}): Row {
  const S = ui.settings;
  const base = { id: d.key, label: d.label, icon: o.icon ? d.icon : undefined, lock: d.lock, note: d.note ? () => val(d.note) ?? '' : undefined, onFocus };
  switch (d.kind) {
    case 'toggle': return toggleRow(ui, { ...base, get: d.get ?? (() => !!S.get(d.key)), set: d.set ?? ((v) => S.set(d.key, v)) });
    case 'slider': return sliderRow(ui, { ...base, min: d.min, max: d.max, step: d.step, fmt: d.fmt, live: d.live, mark: d.min > 0 || d.key === 'cameraShake' ? defaultOf(d.key) : undefined, get: () => S.get(d.key), set: (v) => S.set(d.key, v) });
    case 'step': return stepRow(ui, { ...base, choices: d.choices, get: d.get ?? (() => S.get(d.key)), set: d.set ?? ((v) => S.set(d.key, v)) });
  }
}

export function describeDefault(d: OptDef) {
  const v = defaultOf(d.key);
  if (d.kind === 'toggle') return v ? 'On' : 'Off';
  if (d.kind === 'slider') return (d.fmt ?? pct)(v);
  return v === 'auto' ? 'Auto' : String(v);
}

/** A few facts about a tier for the description panel. */
export function tierFacts(q: string, live?: QualitySettings): [string, string][] {
  const p = q === 'cinematic' ? live : QUALITY_PRESETS[q as QualityTier];
  if (!p) return [];
  return [['Draw distance', pct(p.distanceScale)], ['Street life', pct(p.density.traffic)], ['Shadows', p.shadows ? 'On' : 'Off'], ['Reflections', p.reflections ? 'On' : 'Off'], ...(q === 'cinematic' ? [['Frame rate', `${p.targetFps} fps`] as [string, string]] : [])];
}
