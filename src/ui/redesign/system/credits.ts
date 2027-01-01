/** Credits rolling over a late-evening drive. */
import { h } from '../../core/dom';
import type { Screen, ScreenHandle, Ui } from '../../core/types';
import { creditsScreen as baseCredits } from '../../system/credits';
import { mark, two } from '../kit';
import { backdrop, dress, tint, treated } from './frame';

export async function creditsScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Promise<Screen> {
  const base = await baseCredits(ui, p, hd), el = dress(ui, base.el, 'credits');
  tint(el, '#F2B705');
  if (ui.race) el.prepend(treated());
  else { const b = backdrop(); void b.show('title'); el.prepend(b.el); }
  el.querySelector('.sy-roll-logo')?.replaceChildren(mark());
  el.querySelector('.sy-roll-end > div')?.replaceChildren(mark());
  el.querySelectorAll('.sy-idx').forEach((b, i) => b.prepend(h('small.sx-n', { 'aria-hidden': 'true' }, two(i + 1))));
  el.append(h('div.sx-road.sx-road--thin'));
  return base;
}
