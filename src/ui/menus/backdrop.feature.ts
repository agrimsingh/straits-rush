import { stillBackdrop } from '../../phone/menus/backdrop';
import { isPhone } from '../../phone/mode';
import { createBackdrop, type Backdrop } from '../brand';
import { load } from '../core/storage';
import type { FeatureDef } from '../core/types';

/** The backdrop sits behind every front-end screen and sleeps during play. */
export default { id: 'backdrop', order: -100, create(ui) {
  // Restore a garage choice made since the last launch.
  const g = load<{ r: string; k: string; after: string } | null>('garage', null);
  if (g && g.after === JSON.stringify(load('last', null)) && ui.catalog.hasRacer(g.r) && ui.catalog.karts.some((k) => k.id === g.k)) ui.flow.setSel({ racerId: g.r, kartId: g.k });
  const b: Backdrop = isPhone() ? stillBackdrop() : createBackdrop(() => ui.settings.value.reducedMotion || b.el.dataset.mood === 'menu');
  b.el.dataset.layer = 'back';
  b.el.style.display = 'none';
  let on = false;
  const sync = () => {
    let base = ui.top;
    for (const s of ui.root.querySelectorAll<HTMLElement>('.sr-screen[data-layer="screen"]')) base = s.dataset.screen ?? base;
    const cover = !!ui.top && base !== 'brand' && (!ui.race || base === 'loading');
    const staged = !!ui.ext('impact') && (base === 'loading' || (!ui.race && ['title', 'home', 'driver', 'kart', 'event', 'records', 'results', 'standings'].includes(base ?? '')));
    on = cover && !staged;
    if (on && base) b.el.dataset.mood = base === 'title' || base === 'home' ? base : 'menu';
    b.setActive(on);
    // World streaming warms up behind the menus only while this layer is displayed; the opaque stage sits above it.
    b.el.style.display = cover ? '' : 'none';
  };
  const off = ui.on('screen', sync);
  const later = () => queueMicrotask(sync);
  sync();
  return { el: b.el, update: (dt) => { if (on) b.update(dt); }, onRaceEnd: later, onRaceStart: later, dispose: () => { off(); b.dispose(); } };
} } satisfies FeatureDef;
