/** Settings: categories on the road, options painted as lanes, the chosen one called out over a plate. */
import { h } from '../../core/dom';
import type { Screen, ScreenHandle, Ui } from '../../core/types';
import { settingsScreen as baseSettings } from '../../system/settings';
import { two } from '../kit';
import { frameOf, preload } from '../plates';
import { backdrop, dress, punch, tint, treated } from './frame';

const LOOK: Record<string, [string, string]> = {
  graphics: ['#F2B705', 'mode-race'], audio: ['#E8432A', 'mode-gp'], controls: ['#2E93F0', 'mode-timetrial'],
  assists: ['#1FA36A', 'mode-freeroam'], interface: ['#E8E4DA', 'mode-knockout'],
};

export function settingsScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Screen {
  const base = baseSettings(ui, p, hd), el = dress(ui, base.el, 'settings');
  const q = (s: string) => el.querySelector<HTMLElement>(s)!;
  const tabs = q('.sy-tabs'), list = q('.sy-list'), info = q('.sy-info');
  tabs.querySelectorAll<HTMLElement>('.sy-tab').forEach((t, i) => {
    tint(t, (LOOK[t.dataset.tab!] ?? LOOK.graphics)[0]);
    t.prepend(h('small.sx-n', { 'aria-hidden': 'true' }, two(i + 1)));
  });
  const back = ui.race ? null : backdrop();
  el.prepend(back?.el ?? treated());
  el.append(h('div.sx-road', null, tabs));

  const look = () => { const [c, id] = LOOK[el.dataset.tab!] ?? LOOK.graphics; tint(el, c); void back?.show(id); };
  const lanes = () => {
    let n = 0;
    for (const r of list.children as HTMLCollectionOf<HTMLElement>) {
      if (r.matches('.sy-row') && !r.dataset.n) { r.dataset.n = two(++n); r.style.setProperty('--i', String(Math.min(n, 8))); punch(ui, r); }
    }
  };
  look(); lanes();
  let said = '';
  const call = () => {
    const bg = info.querySelector('.sy-hp-bg'), f = frameOf('mode-race');
    if (bg && f) void preload(f.src).then((ok) => { if (ok) bg.replaceChildren(h('img', { src: f.src, alt: '' })); });
    const t = info.querySelector('h2')?.textContent ?? '';
    if (t === said) return;
    if (!said) { said = t; return; }
    said = t;
    if (!ui.settings.value.reducedMotion) info.animate([{ opacity: 0, translate: '40px 0' }, { opacity: 1, translate: '0 0' }], { duration: 220, easing: 'cubic-bezier(.1,.9,.2,1)' });
  };
  call();
  const mo = new MutationObserver(() => { look(); lanes(); call(); });
  mo.observe(list, { childList: true }); mo.observe(info, { childList: true });

  return {
    ...base,
    // The tab keys already sit beside the tabs.
    hints: () => (base.hints?.() ?? []).filter((x) => x.action !== 'tabNext'),
    onNav(e) {
      const a = e.action;
      if (a !== 'up' && a !== 'down') return base.onNav?.(e);
      // The tabs sit below the list here, so mirror the way in and out.
      const items = hd.focus.items().filter((x) => x.dataset.navGroup === 'rows'), cur = hd.focus.current;
      const tab = tabs.querySelector<HTMLElement>('.sy-tab.is-on');
      const go = (x: HTMLElement | null | undefined) => { if (x) { hd.focus.focus(x); ui.sfx('move'); } return true; };
      if (cur?.dataset.navGroup === 'tabs') return a === 'up' ? go(items[items.length - 1]) : true;
      const i = cur ? items.indexOf(cur) : -1;
      if (i < 0) return base.onNav?.(e);
      if (a === 'up' && i === 0) return true;
      if (a === 'down' && i === items.length - 1) return go(tab);
      return base.onNav?.(e);
    },
    dispose() { mo.disconnect(); base.dispose?.(); },
  };
}
