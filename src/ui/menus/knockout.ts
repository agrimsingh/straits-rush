import { icon } from '../brand';
import { h, ordinal } from '../core/dom';
import type { Screen, Ui } from '../core/types';
import { btn } from './kit';

/** Offered when the player is cut from Last Train. */
export function knockedOutScreen(ui: Ui, p: Record<string, any>): Screen {
  const f = ui.flow, v = ui.view, K = v?.knockout;
  const leg = Number(p.leg ?? K?.leg ?? 1), legs = Number(p.legs ?? K?.legs ?? 4), place = Number(p.place ?? v?.place ?? 10), left = Number(p.left ?? K?.alive ?? 9);
  return {
    el: h('div.sr-modal.mn-out', null, h('div.sr-panel.sr-dialog.mn-out-card', null,
      h('div.mn-eyebrow', null, icon('train'), `Out on leg ${leg} of ${legs}`),
      h('h2', null, 'Left behind'),
      h('p.sr-muted', null, `You finish ${ordinal(place)}. ${left} racers are still aboard.`),
      h('div.mn-out-acts', null,
        btn('Restart', 'restart', () => void f.restart(), { primary: true, kind: 'primary' }),
        btn('Watch', 'eye', () => f.watch?.(), { sub: 'Follow the survivors' }),
        btn('Results', 'list', () => f.showResults?.())))),
    hints: () => (ui.input.device === 'touch' ? [] : [{ action: 'confirm', label: 'Select' }]),
    onNav: (e) => e.action === 'back' || e.action === 'pause',
  };
}
