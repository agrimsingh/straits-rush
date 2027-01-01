/** Shared dressing for the system screens: treated live frames, plates and snap feedback. */
import '../../system/system.css';
import '../impact.css';
import './system.css';
import { h } from '../../core/dom';
import { navHandlers, navItem } from '../../core/nav';
import type { Ui } from '../../core/types';
import { installGrit } from '../grit';
import { frameOf, preload } from '../plates';

/** Dark ink or chalk, whichever reads on the given fill. */
export function inkOn(hex: string) {
  const n = parseInt(hex.slice(1), 16), l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return l > 105 ? '#1C1C1E' : '#FFFFFF';
}
export function tint(el: HTMLElement, hex: string) { el.style.setProperty('--c', hex); el.style.setProperty('--on', inkOn(hex)); }

/** The frozen race seen through a grade and an edge blur. */
export const treated = () => h('div.sx-live', { 'aria-hidden': 'true' }, h('i.sx-grade'), h('i.sx-blur'), h('i.sx-shade'));

/** A plate of our own, so the screen stands alone over any menu. */
export function backdrop() {
  const el = h('div.sx-back', { 'aria-hidden': 'true' }, h('i.sx-shade'));
  let want = '';
  const show = async (id: string) => {
    const f = frameOf(id) ?? frameOf('title');
    if (!f || f.src === want) return;
    want = f.src;
    if (!(await preload(f.src)) || want !== f.src) return;
    const img = h('img', { src: f.src, alt: '' });
    const old = [...el.querySelectorAll('img')];
    el.insertBefore(img, el.lastElementChild);
    setTimeout(() => old.forEach((o) => o.remove()), 400);
  };
  return { el, show };
}

export function dress(ui: Ui, el: HTMLElement, kind: string) {
  if (!ui.root.style.getPropertyValue('--asphalt')) installGrit(ui.root);
  el.classList.add('sx', `sx-${kind}`);
  return el;
}

/** Replay a short confirm punch whenever a control is activated. */
export function punch(ui: Ui, el: HTMLElement) {
  const hd = navHandlers(el);
  if (!hd) return;
  const hit = () => { if (!ui.settings.value.reducedMotion) el.animate([{ scale: '0.95' }, { scale: '1.03', offset: 0.55 }, { scale: '1' }], { duration: 200, easing: 'ease-out' }); };
  const { onConfirm, onAdjust } = hd;
  navItem(el, { ...hd, id: el.dataset.nav, group: el.dataset.navGroup, primary: !!el.dataset.navPrimary, disabled: el.getAttribute('aria-disabled') === 'true',
    onConfirm: onConfirm && (() => { hit(); onConfirm(); }), onAdjust: onAdjust && ((d) => { hit(); onAdjust(d); }) });
  el.addEventListener('click', hit);
}
