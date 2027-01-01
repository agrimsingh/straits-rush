import './loading.css';
import { art, icon } from '../brand';
import { cityScene, hasWater, trackScene } from '../brand/scenes';
import type { ModeInfo, TrackInfo } from '../core/catalog';
import { cap, fmtDist, h, text, timeLabel } from '../core/dom';
import { knockoutCuts } from '../core/knockout';
import type { Series } from '../core/series';
import type { Screen, Ui } from '../core/types';
import { ROAM_TIPS, TIPS, TRIAL_TIPS } from '../menus/loading';
import { fig, headline, HUES, kit, mark, MODE_HUE, route } from './kit';
import { courseShot, frameOf } from './plates';

export function loadingScreen(ui: Ui, p: Record<string, any>): Screen {
  const K = kit(ui, 'loading', { stage: true }), c = ui.catalog;
  const mode: ModeInfo = p.mode && typeof p.mode === 'object' ? p.mode : c.mode(p.mode ?? ui.flow.sel.mode);
  const roam = mode.mode === 'freeroam';
  const asked = ui.demo ? c.track(ui.ctx.params.raw.get('track') ?? '') : undefined;
  const t: TrackInfo | undefined = roam ? undefined : asked ?? (p.track && typeof p.track === 'object' ? p.track : c.track(p.track ?? ui.flow.sel.trackId));
  const o = p.opts ?? {}, series: Series | null = p.series ?? null;
  const given = p.progress !== undefined && Number.isFinite(Number(p.progress)) ? Number(p.progress) : null;
  const tips = roam ? ROAM_TIPS : mode.mode === 'timetrial' ? TRIAL_TIPS : TIPS;
  const [ic, tip] = tips[(p.tip !== undefined ? Number(p.tip) : Math.floor(Math.random() * tips.length)) % tips.length] ?? tips[0];
  K.el.style.setProperty('--c', MODE_HUE[mode.mode] ?? HUES[0]);

  const spare = h('div.im-loadart');
  let dead = false;
  const own = t && frameOf('load-' + t.id);
  void K.st.show(own ? { ...own, fallback: () => courseShot(ui, t!.id) } : t ? courseShot(ui, t.id) : frameOf('mode-' + mode.mode), 'cut').then((ok) => {
    if (ok || dead) return;
    // The small map already draws the route.
    spare.appendChild(h('div.sr-art', { html: t ? trackScene({ ...t, outline: [] }, true, { timeOfDay: o.timeOfDay, weather: o.weather }) : cityScene(o.timeOfDay ?? 18.2, o.weather) }));
  });

  const bar = h('i'), pct = h('b'), track = h('div.im-prog', { role: 'progressbar', 'aria-label': 'Loading', 'aria-valuemin': 0, 'aria-valuemax': 100 }, bar);
  let shown = given ?? 0;
  // 100% shows only when loading is done.
  const draw = () => { const n = shown < 1 ? Math.min(99, Math.round(shown * 100)) : 100; bar.style.transform = `scaleX(${shown.toFixed(4)})`; text(pct, `${n}%`); track.setAttribute('aria-valuenow', String(n)); };
  draw();
  const n = Array.isArray(o.racers) ? o.racers.length : 0;
  const cls = o.speedClass ?? (mode.mode === 'timetrial' ? 'standard' : ui.flow.sel.speedClass);
  const figs: HTMLElement[] = [];
  if (t) {
    if (mode.mode === 'knockout') { const cuts = knockoutCuts(t); figs.push(fig(String(cuts.length + 1), 'Legs'), fig(cuts.join(' → '), 'Top through each gate')); }
    else {
      const laps = o.laps ?? t.laps, time = o.timeOfDay ?? t.timeOfDay, w = o.weather ?? t.weather;
      figs.push(t.layout === 'sprint' ? fig('A–B', 'Point to point') : fig(String(laps), laps === 1 ? 'Lap' : 'Laps'));
      if (t.length > 0) figs.push(fig(fmtDist(t.length), 'Distance'));
      if (time !== undefined) figs.push(fig(timeLabel(time), 'Time of day'));
      if (w && w !== 'clear') figs.push(fig(cap(w), 'Weather'));
      if (hasWater(t)) figs.push(fig('Water', 'On the route'));
    }
  }
  const tags = [t && mode.name, !roam && c.speedClass(cls).name, n > 1 && `${n} racers`, o.items === false && 'No items'].filter(Boolean) as string[];
  const line = t ? t.tagline || t.description : mode.tagline;
  K.el.prepend(spare);
  K.el.append(K.mast(mark()),
    h('div.im-body', null,
      series && h('div.im-cupline', null, h('span', null, art(ui, 'cup', series.cup.id, { size: 'hero', color: series.cup.color })), `${series.cup.name} · Race ${series.round + 1} of ${series.rounds}`),
      h('p.im-kick', null, t?.area ?? 'Singapore'), headline('h1', t?.name ?? mode.name), line && h('p.im-lede', null, line),
      tags.length > 0 && h('p.im-tags', null, tags.map((x) => h('span', null, x))),
      figs.length > 0 && h('div.im-figs', null, figs)),
    h('div.im-map', null, t && route(t, 300, 230, true)),
    h('footer.im-index.im-loadbar', null, track,
      h('div.im-tip', null, icon(ic), h('div', null, h('small', null, ic === 'info' ? 'Local knowledge' : 'Tip'), h('p', null, tip))),
      h('div.im-pct', null, h('small', null, roam ? 'Opening the city' : 'Clearing the track'), pct)));
  return {
    el: K.el,
    update: (dt) => {
      const target = given ?? ui.flow.loading;
      if (shown === target) return;
      shown += (target - shown) * Math.min(1, dt * 6);
      if (Math.abs(target - shown) < 0.002) shown = target;
      draw();
    },
    onNav: () => true,
    dispose: () => { dead = true; K.dispose(); },
  };
}
