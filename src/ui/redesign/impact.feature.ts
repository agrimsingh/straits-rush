import './impact.css';
import { onMenuRelease } from '../../phone/menus/release';
import { isPhone } from '../../phone/mode';
import { loadCourses } from '../brand/courseArt';
import { loadArt } from '../brand/vehicleArt';
import type { FeatureDef } from '../core/types';
import { installGrit } from './grit';
import { Stage } from './plates';

const own = (w: Element | null | undefined) => (w?.querySelector<HTMLElement>('.im') ?? null);

/**
 * `im-on` shows the stage behind any full screen built with the kit. During a race only screens
 * marked `data-stage` (loading is one) cover the world. `im-foot` styles the footer whenever the
 * topmost screen, overlay or not, is built with the kit.
 */
export default { id: 'impact', order: -90, create(ui) {
  const st = new Stage(ui);
  ui.provide('impact', st);
  st.el.dataset.layer = 'back';
  let grit = false;
  const dress = () => { if (!grit) { grit = true; installGrit(ui.root); } };
  if (ui.menus) { dress(); void loadArt(ui); void loadCourses(ui); }
  const sync = () => {
    const all = ui.root.querySelectorAll<HTMLElement>('.sr-screen');
    let base: HTMLElement | null = null;
    for (const e of all) if (e.dataset.layer === 'screen') base = e;
    const im = own(base), top = own(all[all.length - 1]);
    if (im || top) dress();
    const on = !!im && (!ui.race || im.hasAttribute('data-stage') || base?.dataset.screen === 'loading');
    ui.root.classList.toggle('im-on', on);
    ui.root.classList.toggle('im-foot', !!top);
    if (on) st.el.dataset.for = base?.dataset.screen ?? ''; else delete st.el.dataset.for;
  };
  const off = ui.on('screen', sync), later = () => queueMicrotask(sync);
  const offRelease = isPhone() ? onMenuRelease((when) => { if (when === 'closed') { st.clear(); held = undefined; } }) : null;
  // `reset` onto the same id and late mounts emit no screen event.
  let seen = '';
  const update = () => {
    const all = ui.root.querySelectorAll('.sr-screen'), last = all[all.length - 1];
    const k = `${all.length}:${ui.top}:${last?.childElementCount}:${!!ui.race}`;
    if (k !== seen || (last && last !== held)) { seen = k; held = last; sync(); }
  };
  let held: Element | undefined;
  return { el: st.el, update, onRaceStart: later, onRaceEnd: later, dispose: offRelease ? () => { off(); offRelease(); } : off };
} } satisfies FeatureDef;
