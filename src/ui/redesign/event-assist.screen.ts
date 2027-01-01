import './event.css';
import { isPhone } from '../../phone/mode';
import { icon } from '../brand';
import { h } from '../core/dom';
import { navItem } from '../core/nav';
import type { ScreenDef } from '../core/types';
import { headline, kit } from './kit';

const lane = (assist: boolean) => `<svg viewBox="0 0 320 110" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
<path class="ea-road" d="M-20 92C80 92 90 24 170 30S250 84 340 40"/>
<path class="ea-mid" d="M-20 92C80 92 90 24 170 30S250 84 340 40"/>
<path class="ea-drive" pathLength="1" d="${assist ? 'M-20 90C80 90 92 28 170 33S250 80 340 42' : 'M-20 104C70 104 80 10 160 14S240 100 340 52'}"/>
</svg>`;

/** One-time offer of steering assist. */
export default { id: 'assist', layer: 'overlay', wrap: true, create(ui, p, hd) {
  const K = kit(ui, 'assist');
  let answer: boolean | null = null;
  const phone = isPhone();
  const opt = (v: boolean, ic: string, t: string, d: string) => navItem(
    h('button.ea-opt', { type: 'button' }, h('span.ea-lane', { html: lane(v) }), h('span.ea-txt', null, h('b', null, icon(ic), t), h('span', null, d)), h('span.ea-pick', null, K.key('confirm'), 'Choose')),
    { id: String(v), primary: phone ? v : !v, onConfirm: () => { answer = v; hd.close(); } });
  K.el.setAttribute('aria-label', 'Use steering assist?');
  hd.focus.root.setAttribute('aria-label', 'Use steering assist?');
  hd.focus.root.setAttribute('aria-modal', 'true');
  K.el.append(h('div.ea-band', null, h('div.ea-in', null,
    h('div.ea-head', null, h('p.im-kick', null, h('b', null, '!'), 'Before your first drive'), headline('h2', 'Use steering assist?'),
      h('p.ev-copy', null, 'You can change this any time before a race or in Settings.'),
      K.btn('ev-back.ea-back', () => { ui.sfx('back'); hd.close(); }, icon('back'), h('span', null, 'Back'))),
    h('div.ea-opts', null, phone ? [
      opt(true, 'route', 'Steering assist', 'Recommended for touch. Keeps you on the road and away from drops.'),
      opt(false, 'assist', 'Full control', 'Standard steering. Where the kart goes is all yours.')] : [
      opt(false, 'assist', 'Full control', 'Standard steering. Where the kart goes is all yours.'),
      opt(true, 'route', 'Steering assist', 'A gentle nudge keeps you near the racing line and away from drops.')]))));
  return {
    el: K.el,
    hints: () => (ui.input.device === 'touch' ? [] : [{ action: 'confirm', label: 'Select' }, { action: 'back', label: 'Back' }]),
    dispose: () => { K.dispose(); if (answer !== null) p.done?.(answer); },
  };
} } satisfies ScreenDef;
