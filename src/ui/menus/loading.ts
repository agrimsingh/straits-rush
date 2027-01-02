import { phoneHud } from '../../phone/hud/hooks';
import { art, icon } from '../brand';
import { cityScene } from '../brand/scenes';
import type { ModeInfo, TrackInfo } from '../core/catalog';
import { h, text } from '../core/dom';
import { knockoutCuts } from '../core/knockout';
import type { Series } from '../core/series';
import type { Screen, Ui } from '../core/types';
import { classChip, fact, plural, trackFacts } from './kit';

export const TIPS: [string, string][] = [
  ['drift', 'Hold a drift longer to charge a stronger boost.'],
  ['drift', 'Spark, Flare, then Surge. Each drift level gives a longer push.'],
  ['bolt', 'Press the throttle just as the 2 appears for a Jump Start.'],
  ['speed', 'Every guli adds a little top speed. You can carry ten.'],
  ['wind', 'Tuck in behind a rival to catch their slipstream.'],
  ['up', 'Press the drift button off a ramp to pull a trick and land with a boost.'],
  ['shield', 'Keep an item behind you. It can take a hit so you don’t have to.'],
  ['warn', 'Save a Chope Packet for when a Chaser Kite is closing in.'],
  ['wave', 'On the water your kart rides on hydrofoils. Steer a touch earlier.'],
  ['route', 'Watch for gaps in the barriers. Some of them lead to shortcuts.'],
  ['boat', 'Fallen off? Skip’s got you, and the whole grid pretends not to notice.'],
  ['next', 'Surge Strips glow in the road. Line them up for free speed.'],
  ['info', 'Smooth-coated otters are back in Singapore’s waterways and live in family groups.'],
  ['info', 'A Sunda colugo can glide more than 100 metres between trees.'],
  ['info', 'Sunda pangolins roll into a ball when startled. Boro says that’s unrelated to his cornering.'],
  ['info', 'Oriental pied hornbills mostly eat fruit, especially figs.'],
];
export const ROAM_TIPS: [string, string][] = [
  ['map', 'Open the city map to set a waypoint or travel straight to a place.'],
  ['flag', 'Pull into a track entrance to start a race from the city.'],
  ['ticket', 'Look for lit markers around town. Each one starts an Errand.'],
  ['compass', 'No clock, no rivals. Take the scenic way along the bay.'],
];
export const TRIAL_TIPS: [string, string][] = [
  ['bolt', 'You have three boosts. Save one for the slowest corner exit.'],
  ['echo', 'Your best run returns as an Echo, so you can see exactly where you lost time.'],
  TIPS[0], TIPS[1], TIPS[2], TIPS[5],
];
phoneHud.tips?.(TIPS);

export function loadingScreen(ui: Ui, p: Record<string, any>): Screen {
  const c = ui.catalog;
  const mode: ModeInfo = p.mode && typeof p.mode === 'object' ? p.mode : c.mode(p.mode ?? ui.flow.sel.mode);
  const roam = mode.mode === 'freeroam';
  const asked = ui.demo ? c.track(ui.ctx.params.raw.get('track') ?? '') : undefined;
  const t: TrackInfo | undefined = roam ? undefined : asked ?? (p.track && typeof p.track === 'object' ? p.track : c.track(p.track ?? ui.flow.sel.trackId));
  const o = p.opts ?? {}, series: Series | null = p.series ?? null;
  const given = p.progress !== undefined && Number.isFinite(Number(p.progress)) ? Number(p.progress) : null;
  const tips = roam ? ROAM_TIPS : mode.mode === 'timetrial' ? TRIAL_TIPS : TIPS;
  const [ic, tip] = tips[(p.tip !== undefined ? Number(p.tip) : Math.floor(Math.random() * tips.length)) % tips.length] ?? tips[0];

  const bar = h('i'), pct = h('span.sr-mono');
  let shown = given ?? 0;
  // 100% shows only when loading is done.
  const draw = () => { bar.style.transform = `scaleX(${shown.toFixed(4)})`; text(pct, `${shown < 1 ? Math.min(99, Math.round(shown * 100)) : 100}%`); };
  draw();
  const n = Array.isArray(o.racers) ? o.racers.length : 0;
  const cls = o.speedClass ?? (mode.mode === 'timetrial' ? 'standard' : ui.flow.sel.speedClass);
  return {
    el: h('div.mn-loading', null,
      h('div.mn-loading-art', null, t ? art(ui, 'track', t.id, { size: 'hero', timeOfDay: o.timeOfDay, weather: o.weather }) : h('div.sr-art', { html: cityScene(o.timeOfDay ?? 18.2, o.weather) })),
      h('div.mn-loading-card', null,
        series && h('div.mn-loading-cup', null, h('div', null, art(ui, 'cup', series.cup.id, { size: 'hero', color: series.cup.color })), h('span.mn-eyebrow', null, `${series.cup.name} · Race ${series.round + 1} of ${series.rounds}`)),
        h('div.mn-eyebrow', null, icon('pin'), t?.area ?? 'Singapore'),
        h('h1', null, t?.name ?? mode.name),
        h('p.mn-quote', null, t ? t.tagline || t.description : mode.tagline),
        h('div.mn-facts', null, t && fact('flag', mode.name), !roam && classChip(ui, cls), n > 1 && fact('users', plural(n, 'racer')), o.items === false && fact('close', 'No items')),
        t && (mode.mode === 'knockout' ? h('div.mn-facts', null, fact('train', `${knockoutCuts(t).length + 1} legs`), fact('route', `Top ${knockoutCuts(t).join(' → ')}`)) : trackFacts(t, { laps: o.laps, time: o.timeOfDay, weather: o.weather }))),
      h('div.mn-loading-foot', null,
        h('div.mn-tip', null, h('span.mn-tip-ic', null, icon(ic)), h('div', null, h('div.mn-eyebrow', null, ic === 'info' ? 'Local knowledge' : 'Tip'), h('p', null, tip))),
        h('div.mn-progress-label', null, h('span', null, roam ? 'Opening the city' : 'Clearing the track'), pct),
        h('div.mn-progress', { role: 'progressbar', 'aria-label': 'Loading' }, bar))),
    update: (dt) => {
      const target = given ?? ui.flow.loading;
      if (shown === target) return;
      shown += (target - shown) * Math.min(1, dt * 6);
      if (Math.abs(target - shown) < 0.002) shown = target;
      draw();
    },
    onNav: () => true,
  };
}
