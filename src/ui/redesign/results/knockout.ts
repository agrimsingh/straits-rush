import { append, h, ordinal } from '../../core/dom';
import type { Screen, Ui } from '../../core/types';
import { headline, HUES } from '../kit';
import { frameOf } from '../plates';
import { firstFrame, kick, page } from './parts';

/** Offered when the player is cut from Last Train. */
export function knockedOutScreen(ui: Ui, p: Record<string, any>): Screen {
  const f = ui.flow, v = ui.view, K = v?.knockout;
  const leg = Number(p.leg ?? K?.leg ?? 1), legs = Number(p.legs ?? K?.legs ?? 4), place = Number(p.place ?? v?.place ?? 10), left = Number(p.left ?? K?.alive ?? 9);
  const P = page(ui, 'out', HUES[0], false);
  // Over a race the frozen frame stays visible behind the shade.
  if (ui.race) P.el.classList.add('is-live'); else void P.show(firstFrame(frameOf('mode-knockout'), frameOf('title')));
  P.top(ui.catalog.mode('knockout').name);
  const n = Math.max(1, Math.min(12, Math.round(legs) || 1));
  append(P.hero, [
    kick(null, `Out on leg ${leg} of ${legs}`),
    headline('h1', 'Left behind'),
    h('p.im-lede', null, `You finish ${ordinal(place)}. ${left} ${left === 1 ? 'racer is' : 'racers are'} still aboard.`),
    h('ol.rs-line', { 'aria-label': `Out on leg ${leg} of ${legs}` }, Array.from({ length: n }, (_, i) => h('li', { class: i + 1 < leg ? 'done' : i + 1 === leg ? 'cut' : '' }, h('i', null, i + 1 === leg ? '✕' : ''), h('span', null, i + 1 === n ? 'Final' : `Leg ${i + 1}`)))),
  ]);
  P.actions([{ label: 'Restart', run: () => f.restart() }, { label: 'Watch', sub: 'Follow the survivors', run: () => f.watch?.() }, { label: 'Results', run: () => f.showResults?.() }]);
  return { el: P.mount(), onNav: (e) => e.action === 'back' || e.action === 'pause', dispose: P.dispose };
}
