import { art, crests, trophy } from '../../brand';
import { append, fmtTime, h, ordinal, text, toggle } from '../../core/dom';
import { navItem } from '../../core/nav';
import type { Screen, ScreenHandle, Ui } from '../../core/types';
import { backer, goBack, startTrial, trialClass } from '../../menus/kit';
import { headline, mv, route, swap, two } from '../kit';
import { frameOf, type Move } from '../plates';
import { boardHead, classMark, fast, fig, figs, firstFrame, kick, lane, laneHead, num, page, pos, targets, trackShot, trackView, who, type Kid } from './parts';

const set = (el: HTMLElement, ...kids: Kid[]) => { el.replaceChildren(); append(el, kids); };
const replay = (el: HTMLElement, cls: string) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
const date = (d: number) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export function recordsScreen(ui: Ui, _p: Record<string, any>, hd: ScreenHandle): Screen {
  const c = ui.catalog, canRun = c.mode('timetrial').available;
  const classes = c.speedClasses.filter((k) => k.id === 'standard' || k.id === 'expert').map((k) => k.id);
  if (!classes.length) classes.push('standard');
  let cls = trialClass(ui.flow.sel.speedClass), assisted = ui.settings.assisted;
  // Open on a table that has something in it.
  const any = (k: string, a: boolean) => c.tracks.some((t) => ui.records.list(t.id, k, a).length);
  if (!any(cls, assisted)) { const hit = classes.flatMap((k) => [false, true].map((a) => [k, a] as const)).find(([k, a]) => any(k, a)); if (hit) [cls, assisted] = hit; }
  let cur = c.tracks.find((t) => ui.records.list(t.id, cls, assisted).length)?.id ?? c.tracks[0]?.id ?? '';
  let busy = false;
  const run = () => { if (!canRun || !cur || busy) return; busy = true; void startTrial(ui, cur, cls).finally(() => { busy = false; }); };

  const P = page(ui, 'records', '#3D9BFF');
  const back = P.btn('rs-backbtn', () => { ui.sfx('back'); goBack(ui); }, h('i', { 'aria-hidden': 'true' }, '‹'), P.key('back'), h('span', null, 'Back'));
  back.setAttribute('aria-label', 'Back');
  P.top([back, `Records  /  ${c.mode('timetrial').name}`]);

  const tab = (id: string, label: string, on: () => void) => {
    const b = navItem(h('button.rs-filter', { type: 'button', role: 'tab', 'data-tab': id, 'data-sfx': 'tab' }, label), { id, group: 'filters', onConfirm: () => { on(); draw(); } });
    return b;
  };
  const group = (label: string, k: HTMLElement[], ...kids: HTMLElement[]) => h('div.rs-fgroup', null, h('small', null, label), k, h('div', { role: 'tablist', 'aria-label': label }, kids));
  const filters = h('div.rs-filters', null,
    group('Pace', classes.length > 1 ? [P.key('tabPrev'), P.key('tabNext')] : [], ...classes.map((k) => tab(k, c.speedClass(k).name, () => (cls = k)))),
    group('Assists', [P.key('alt')], tab('plain', 'Unassisted', () => (assisted = false)), tab('assist', 'Assisted', () => (assisted = true))));

  const go = P.act({ label: 'Start a run', id: 'go', key: 'alt2', run }, false);
  go.classList.add('is-main', 'rs-go');
  const goLabel = go.querySelector('.rs-act-l')!;
  const info = h('div.rs-info');
  const shelfHost = h('div.rs-shelf');
  P.body.prepend(filters); P.hero.append(info, ...(canRun && c.tracks.length ? [h('div.im-row', null, go)] : []), shelfHost);
  const list = h('div.rs-lanes.rs-recs', { role: 'table', 'aria-label': 'Top times' });
  const listHead = h('div.rs-bhhost');
  P.board.append(listHead, list);

  const items = c.tracks.map((t, i) => {
    const best = h('em');
    const el = navItem(h('button.rs-track', { type: 'button' }, h('span.rs-thumb', null, art(ui, 'track', t.id, { bare: true })), h('span.rs-track-t', null, h('small', null, t.area), h('b', null, t.name), best)),
      { id: t.id, group: 'picks', primary: t.id === cur, onFocus: () => { if (cur !== t.id) { const d = i - c.tracks.findIndex((x) => x.id === cur); cur = t.id; draw(mv(d)); } }, onConfirm: () => { if (canRun) hd.focus.focus(go); } });
    return { t, el, best };
  });
  P.road.setAttribute('aria-label', 'Tracks');
  P.road.classList.add('rs-tracks');
  P.road.append(...items.map((i) => i.el));
  if (!items.length) P.actions([{ label: 'Back', run: () => goBack(ui) }]);

  function draw(move?: Move) {
    for (const i of items) { toggle(i.el, 'is-on', i.t.id === cur); const b = ui.records.best(i.t.id, cls, assisted); text(i.best, b ? fmtTime(b.time) : 'No time set'); }
    for (const b of filters.querySelectorAll<HTMLElement>('[data-tab]')) { const on = b.dataset.tab === cls || b.dataset.tab === (assisted ? 'assist' : 'plain'); toggle(b, 'is-on', on); b.setAttribute('aria-selected', String(on)); }
    const t = c.track(cur);
    if (!t) {
      set(info, headline('h1', 'No tracks open yet'), h('p.im-copy', null, 'Records will appear here once the first course opens.'));
      P.board.style.display = 'none';
      void P.show(firstFrame(frameOf('mode-timetrial')));
      return;
    }
    // Prefer a view with no kart, which would sit behind the stats.
    if (move) void P.show(firstFrame(frameOf('road-' + t.id), trackView(ui, t.id), trackShot(ui, t.id), frameOf('mode-timetrial')), move);
    const recs = ui.records.list(t.id, cls, assisted), lap = ui.records.bestLap(t.id, cls, assisted), goals = ui.records.goals(t.id, cls);
    text(goLabel, recs.length ? 'Chase this time' : 'Start a run');
    info.dataset.move = move ?? 'swap';
    swap(info, kick(two(c.tracks.indexOf(t) + 1), t.area), headline('h1', t.name),
      figs(fig(recs[0] ? fmtTime(recs[0].time) : '—', 'Personal best'), !!lap && fig(fmtTime(lap), `Best ${t.layout === 'sprint' ? 'section' : 'lap'}`)),
      goals && targets(goals, recs[0]?.time));
    set(listHead, boardHead('Top times', h('span.rs-bh-r', null, assisted && h('span.rs-tag', null, 'Assisted'), classMark(ui, cls))));
    if (!recs.length) set(list, h('div.rs-none', null, h('div.rs-none-map', null, route(t, 260, 160)), h('h3', null, 'No times yet. Set the first one.'), h('p', null, 'Your five fastest runs on this track are kept here.')));
    else set(list, laneHead('Pos', num('Time', 'rs-left'), 'Driver', num('Splits', 'rs-splits4')), recs.slice(0, 5).map((r, i) => lane(i, i === 0 ? 'is-me' : '', c.racer(r.racerId).color,
      pos(i + 1), h('span.rs-rectime', null, h('b', null, fmtTime(r.time)), h('span.rs-recsub', null, i > 0 && h('small', null, `+${(r.time - recs[0].time).toFixed(3)}`), num(date(r.date), 'rs-date.rs-dim'))),
      who(ui, r),
      h('span.rs-splits4', null, (r.lapTimes ?? []).slice(0, 4).map((l) => h('span', { class: l === lap ? 'is-best' : '' }, l === lap && fast(), fmtTime(l, 2)))))));
    replay(list, 'rs-tick');
  }

  function shelf() {
    const won = c.cups.map((k) => {
      const top = [...c.speedClasses].reverse().find((s) => ui.records.trophy(k.id, s.id));
      const r = top && ui.records.trophy(k.id, top.id);
      return top && r ? h('div.rs-won', null, h('span.rs-cup', null, r.place <= 3 ? trophy(r.place, k.id) : art(ui, 'cup', k.id, { size: 'hero' })),
        h('div', null, h('b', null, k.name), h('small', null, `${top.name} · ${r.points} ${r.points === 1 ? 'pt' : 'pts'}`), r.place === 1 ? crests(r.crests) : h('small', null, `Best: ${ordinal(r.place)}`))) : null;
    }).filter(Boolean);
    set(shelfHost, won.length > 0 && [h('small.rs-label', null, 'Trophies'), h('div.rs-wons', null, won)]);
  }

  const cycle = (d: number) => { cls = classes[(classes.indexOf(cls) + d + classes.length) % classes.length]; ui.sfx('tab'); draw(); };
  shelf(); draw('in');
  const leave = backer(ui), off = ui.on('records', () => { shelf(); draw(); });
  return {
    el: P.mount(),
    update: (dt) => { const y = ui.input.axes.ry; if (y) (P.body.scrollHeight > P.body.clientHeight + 2 ? P.body : list).scrollTop += y * dt * 900; },
    onNav: (e) => {
      if (e.action === 'alt') { assisted = !assisted; ui.sfx('toggle'); draw(); return true; }
      if (e.action === 'alt2') { run(); return true; }
      if (e.action === 'tabNext' || e.action === 'tabPrev') { cycle(e.action === 'tabNext' ? 1 : -1); return true; }
      return leave(e);
    },
    onResume: () => { shelf(); draw(); },
    dispose: () => { off(); P.dispose(); },
  };
}
