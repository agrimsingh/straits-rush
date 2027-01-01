/** Plain glide reserve meter for the classic HUD. Shown whether or not the speedometer is on. */
import type { SimApi } from '../../sim/sim';
import { attr, h, show, text, toggle } from '../core/dom';
import { GlideMeter, glideMeterEnabled, readGlide } from './glide';
import './glide.css';

const OPEN = 0.3, ALERT = 0.9;

export function createGlideMeter(q: URLSearchParams | undefined) {
  if (!glideMeterEnabled(q)) return null;
  const m = new GlideMeter();
  const label = h('span'), hint = h('span.hd-glide-h'), bar = h('i');
  const el = h('div.hd-plate.hd-glide', null, h('span.hd-label.hd-glide-l', null, h('i.hd-tri'), label, hint), h('span.hd-glide-bar', null, bar));
  show(el, false);
  let q200 = -1, open = 0, room = 0, drawn = -1;

  /** Grow the slot the plate takes, so the minimap above glides up with it. */
  function ease() {
    if (open === drawn) return;
    drawn = open;
    const e = open * open * (3 - 2 * open);
    el.style.marginTop = open >= 1 || !room ? '' : `${(-room * (1 - e)).toFixed(1)}px`;
    el.style.opacity = open >= 1 ? '' : Math.max(0, Math.min(1, (open - 0.25) / 0.6)).toFixed(2);
  }

  return {
    el,
    reset() { m.reset(); q200 = drawn = -1; open = 0; show(el, false); },
    update(sim: SimApi, kart: number, dt: number, off: boolean, still: boolean) {
      if (off) { if (m.on || open > 0) this.reset(); return; }
      if (m.step(readGlide(sim, kart), dt)) { attr(el, 'data-g', m.state); text(label, m.label); }
      if (!m.on && open <= 0) return;
      if (m.on && open <= 0) {
        show(el, true); el.style.marginTop = '';
        const stack = el.parentElement && getComputedStyle(el.parentElement);
        room = stack && stack.display === 'flex' ? el.offsetHeight + (parseFloat(stack.rowGap) || 0) : 0;
      }
      open = still ? (m.on ? 1 : 0) : Math.max(0, Math.min(1, open + (m.on ? dt : -dt) / OPEN));
      if (!m.on && open <= 0) { this.reset(); return; }
      ease();
      if (!m.on) return;
      text(hint, m.hint);
      toggle(el, 'is-locked', m.locked);
      toggle(el, 'is-alert', m.locked && m.lockAge < ALERT);
      const f = Math.round(m.fill * 200);
      if (f !== q200) { q200 = f; bar.style.transform = `scaleX(${f / 200})`; }
    },
  };
}
