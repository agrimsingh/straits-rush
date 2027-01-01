import { art, icon } from '../brand';
import { fmtTime, h, toggle } from '../core/dom';
import { navItem } from '../core/nav';
import type { Screen, ScreenHandle, Ui } from '../core/types';
import { backer, btn, classChip, goalRow, page, startTrial, trialClass, trophyLine } from './kit';

export function recordsScreen(ui: Ui, _p: Record<string, any>, hd: ScreenHandle): Screen {
  const c = ui.catalog, canRun = c.mode('timetrial').available;
  const classes = c.speedClasses.filter((k) => k.id === 'standard' || k.id === 'expert').map((k) => k.id);
  if (!classes.length) classes.push('standard');
  let cls = trialClass(ui.flow.sel.speedClass), assisted = ui.settings.assisted;
  // Open on a table that has something in it.
  const any = (k: string, a: boolean) => c.tracks.some((t) => ui.records.list(t.id, k, a).length);
  if (!any(cls, assisted)) { const hit = classes.flatMap((k) => [false, true].map((a) => [k, a] as const)).find(([k, a]) => any(k, a)); if (hit) [cls, assisted] = hit; }
  let cur = c.tracks.find((t) => ui.records.list(t.id, cls, assisted).length)?.id ?? c.tracks[0]?.id ?? '';

  const run = () => { if (canRun && cur) void startTrial(ui, cur, cls); };
  const body = h('div.mn-rec-detail'), tabs = h('div.mn-tabs');
  const date = (d: number) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

  const items = c.tracks.map((t) => {
    const best = h('span.mn-item-extra.sr-mono');
    const el = navItem(h('button.mn-item', { type: 'button' }, h('span.mn-item-art', null, art(ui, 'track', t.id)), h('span.mn-item-text', null, h('b', null, t.name), h('small', null, t.area), best)),
      { id: t.id, group: 'picks', primary: t.id === cur, onFocus: () => { if (cur !== t.id) { cur = t.id; draw(); } }, onConfirm: () => { const b = body.querySelector<HTMLElement>('.mn-go'); if (b) hd.focus.focus(b); else run(); } });
    return { t, el, best };
  });

  let shown: { id: string; el: HTMLElement } | null = null;
  const pic = (id: string) => (shown?.id === id ? shown.el : (shown = { id, el: h('div.mn-rec-art', null, art(ui, 'track', id, { size: 'hero' })) }).el);

  function draw() {
    for (const i of items) { toggle(i.el, 'is-kept', i.t.id === cur); const b = ui.records.best(i.t.id, cls, assisted); i.best.textContent = b ? fmtTime(b.time) : 'No time set'; }
    for (const b of tabs.querySelectorAll<HTMLElement>('[data-tab]')) { const on = b.dataset.tab === cls || b.dataset.tab === (assisted ? 'assist' : 'plain'); toggle(b, 'is-kept', on); b.setAttribute('aria-selected', String(on)); }
    const t = c.track(cur);
    if (!t) { body.replaceChildren(h('div.mn-empty', null, icon('clock'), h('h2', null, 'No tracks open yet'), h('p.sr-muted', null, 'Records will appear here once the first course opens.'))); return; }
    const list = ui.records.list(t.id, cls, assisted), lap = ui.records.bestLap(t.id, cls, assisted), goals = ui.records.goals(t.id, cls);
    const go = canRun && btn(list.length ? 'Chase this time' : 'Start a run', 'play', run, { kind: 'primary', cls: 'mn-go', id: 'go' });
    const head = h('div.mn-rec-head', null, pic(t.id), h('div.mn-detail-text', null, h('div.mn-eyebrow', null, icon('pin'), t.area), h('h2', null, t.name),
      h('div.mn-facts', null, classChip(ui, cls), assisted && h('span.mn-fact', null, icon('assist'), 'Assisted'), !!lap && h('span.mn-fact', null, icon('bolt'), `Best ${t.layout === 'sprint' ? 'section' : 'lap'} ${fmtTime(lap)}`)), goals && goalRow(goals, list[0]?.time)));
    if (!list.length) { body.replaceChildren(head, h('div.mn-empty', null, icon('clock'), h('h3', null, 'No times yet. Set the first one.'), h('p.sr-muted', null, 'Your five fastest runs on this track are kept here.'), go)); return; }
    body.replaceChildren(head, h('div.mn-rec-list', null, list.map((r, i) => h('div.mn-rec', null,
      h('b.mn-pos.sr-display', { 'data-place': i + 1 }, i + 1), h('span.sr-mono.mn-rec-time', null, fmtTime(r.time), i > 0 && h('small.mn-rec-gap', null, `+${(r.time - list[0].time).toFixed(3)}`)),
      h('div.mn-who', null, h('div.mn-avatar', null, art(ui, 'racer', r.racerId)), h('span.mn-item-text', null, h('b', null, c.racer(r.racerId).name), h('small', null, c.kart(r.kartId).name))),
      h('span.mn-rec-laps.sr-mono', null, (r.lapTimes ?? []).slice(0, 4).map((l) => h('span', { class: l === lap ? 'is-best' : '' }, fmtTime(l, 2)))),
      h('span.mn-rec-date.sr-muted', null, date(r.date))))), ...(go ? [go] : []));
  }

  const tab = (id: string, label: string, on: () => void) => { const b = btn(label, id === 'assist' ? 'assist' : id === 'plain' ? 'kart' : 'speed', () => { on(); draw(); }, { cls: 'mn-tab', id }); b.dataset.tab = id; b.setAttribute('role', 'tab'); return b; };
  const group = (label: string, ...kids: HTMLElement[]) => h('div.mn-tabgroup', { role: 'tablist', 'aria-label': label }, kids);
  tabs.append(group('Speed class', ...classes.map((k) => tab(k, c.speedClass(k).name, () => (cls = k)))), group('Assists', tab('plain', 'Unassisted', () => (assisted = false)), tab('assist', 'Assisted', () => (assisted = true))));
  const cycle = () => { cls = classes[(classes.indexOf(cls) + 1) % classes.length]; ui.sfx('tab'); draw(); };

  const shelf = c.cups.map((k) => {
    const top = [...c.speedClasses].reverse().find((s) => ui.records.trophy(k.id, s.id));
    return top && h('div.mn-shelf-item', null, h('div.mn-shelf-art', null, art(ui, 'cup', k.id, { size: 'hero' })), h('div.mn-item-text', null, h('b', null, k.name), h('small', null, `${top.name} · ${ui.records.trophy(k.id, top.id)!.points} pts`)), trophyLine(ui, k.id, top.id));
  }).filter(Boolean) as HTMLElement[];
  draw();
  const back = backer(ui);
  return {
    el: page(ui, 'records', 'Records', c.mode('timetrial').name, h('div.mn-rec-body', null,
      h('div.mn-rec-left', null, h('div.mn-list.sr-scroll', null, items.map((i) => i.el)), shelf.length > 0 && h('div.mn-shelf', null, h('div.mn-eyebrow', null, 'Trophies'), shelf)), body), tabs),
    hints: () => ui.input.device === 'touch' ? [] : [{ action: 'confirm', label: 'Select' }, ...(canRun ? [{ action: 'alt2' as const, label: 'Start run' }] : []), ...(classes.length > 1 ? [{ action: 'tabNext' as const, label: 'Class' }] : []), { action: 'alt', label: 'Assist filter' }, { action: 'back', label: 'Back' }],
    onNav: (e) => {
      if (e.action === 'alt') { assisted = !assisted; ui.sfx('toggle'); draw(); return true; }
      if (e.action === 'alt2') { run(); return true; }
      if (e.action === 'tabNext' || e.action === 'tabPrev') { cycle(); return true; }
      return back(e);
    },
  };
}
