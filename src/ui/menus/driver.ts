import { art, icon, livePreview, modelledRacers } from '../brand';
import { STATS, type StatLine } from '../core/catalog';
import { cap, h, text, toggle } from '../core/dom';
import { navItem } from '../core/nav';
import { load, save } from '../core/storage';
import type { Hint, Screen, ScreenHandle, Ui } from '../core/types';
import { backer, btn, goBack, page, replace, steps } from './kit';

/** How each kart feels from the seat. */
export const DRIVE: Record<string, string> = {
  quayside: 'Forgiving on any course, so you can learn the line before you chase the clock.',
  breezeblock: 'Leaps off the line and out of every corner, but a nudge from heavier traffic will move you.',
  'channel-gt': 'Slow to wake up, then nobody catches you on the straights. Brake early for the tight stuff.',
  tongkang: 'Keep it rolling and it holds its pace. Lifting off costs you, so plan a smooth line.',
  louvre: 'Darts through narrow lanes and hairpins. Give a little away on the long straights.',
  hauler: 'Takes a moment to get going, then holds its line through any crowd.',
};

const num = (n: number) => String(Math.round(n * 10) / 10);

export function statBars() {
  const rows = STATS.map((s) => {
    const base = h('i.mn-bar-base'), diff = h('i.mn-bar-diff'), val = h('span.mn-stat-val.sr-mono'), d = h('span.mn-stat-d.sr-mono');
    return { id: s.id, base, diff, val, d, el: h('div.mn-stat', null, h('span.mn-stat-label', null, s.label), h('span.mn-bar', null, base, diff), d, val) };
  });
  return {
    el: h('div.mn-stats', null, rows.map((r) => r.el)),
    set(now: StatLine, was: StatLine) {
      for (const r of rows) {
        const a = Math.max(0, Math.min(10, now[r.id] ?? 0)), b = Math.max(0, Math.min(10, was[r.id] ?? 0)), d = Math.round((a - b) * 10) / 10;
        r.base.style.width = `${Math.min(a, b) * 10}%`;
        r.diff.style.left = `${Math.min(a, b) * 10}%`; r.diff.style.width = `${Math.abs(a - b) * 10}%`;
        r.el.dataset.d = d > 0 ? 'up' : d < 0 ? 'down' : '';
        text(r.val, num(a)); text(r.d, d ? `${d > 0 ? '▲ +' : '▼ −'}${num(Math.abs(d))}` : '');
      }
    },
  };
}

/** One garage screen serves both ids: `driver` starts on the racer grid, `kart` on the kart list. */
export function driverScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle, from: 'driver' | 'kart'): Screen {
  const f = ui.flow, c = ui.catalog;
  const racers = c.selectableRacers.length ? c.selectableRacers : c.racers;
  // While only part of the roster has 3D models, list those first.
  let models = new Set<string>(), mixed = false;
  const standIn = (id: string) => mixed && !models.has(id);
  if (typeof p.racer === 'string' && c.hasRacer(p.racer)) f.setSel({ racerId: p.racer });
  if (typeof p.kart === 'string' && c.karts.some((k) => k.id === p.kart)) f.setSel({ kartId: p.kart });
  let kept = { r: f.sel.racerId, k: f.sel.kartId }, look = { ...kept };
  let zone: 'r' | 'k' = from === 'kart' ? 'k' : 'r';
  const peek = ui.demo && typeof p.peek === 'string' ? p.peek : '';

  const live = livePreview(ui), bars = statBars();
  const number = h('div.mn-bignum.sr-display', { 'aria-hidden': 'true' }), info = h('div.mn-info'), versus = h('span.mn-versus');

  const done = () => {
    keep();
    if (p.garage) { save('garage', { ...kept, after: JSON.stringify(load('last', null)) }); goBack(ui); return; }
    live.suspend();
    ui.open('event');
  };
  const keep = () => { kept = { ...look }; f.setSel({ racerId: kept.r, kartId: kept.k }); marks(); };

  const draw = () => {
    const r = c.racer(look.r), k = c.kart(look.k);
    root.style.setProperty('--c', r.color);
    text(number, r.number ? String(r.number).padStart(2, '0') : '');
    live.show(r.id, k.id);
    bars.set(c.stats(look.r, look.k), c.stats(kept.r, kept.k));
    const was = [look.r !== kept.r && c.racer(kept.r).name, look.k !== kept.k && c.kart(kept.k).name].filter(Boolean).join(' + ');
    text(versus, was ? `Compared with ${was}` : 'Current setup');
    const fav = r.favoredKarts?.[0] === k.id;
    replace(info, ...(zone === 'k'
      ? [h('div.mn-tags', null, h('span.sr-tag.mn-tag-c', null, cap(k.role || 'Kart')), fav && h('span.sr-tag', null, `${r.name}’s pick`)), h('h2', null, k.name), h('p.mn-quote', null, k.blurb), DRIVE[k.id] && h('p.mn-bio', null, DRIVE[k.id])]
      : [h('div.mn-tags', null, h('span.sr-tag.mn-tag-c', null, `${cap(r.weightClass || 'medium')} class`), r.role && h('span.sr-tag', null, r.role)), h('h2', null, r.name), r.tagline && h('p.mn-quote', null, `“${r.tagline}”`), h('p.mn-bio', null, r.bio), r.home && h('p.mn-home-ground', null, icon('pin'), r.home), standIn(r.id) && h('p.mn-standin', null, icon('info'), 'Stand-in model in races')]));
    text(blurb, zone === 'k' ? `${r.name} + ${k.name}` : r.blurb || r.name);
  };

  const tile = (kind: 'r' | 'k', id: string, name: string, sub: string, artEl: Node, color: string) =>
    navItem(h(`button.mn-pick.mn-pick--${kind}`, { type: 'button', style: `--c:${color}`, 'aria-label': name }, artEl, h('span.mn-pick-name', null, name), sub && h('span.mn-pick-sub', null, sub), h('span.mn-picked', null, icon('check'))), {
      id: kind + id, group: kind, primary: kind === zone && (peek || kept[kind]) === id,
      onFocus: () => { zone = kind; look = { ...kept, [kind]: id }; draw(); hd.refresh(); },
      onConfirm: () => (kind === 'r' ? toKarts() : done()),
    });
  const rT = new Map(racers.map((r) => [r.id, tile('r', r.id, r.name, '', art(ui, 'racer', r.id), r.color)] as const));
  const grid = h(`div.mn-racers.sr-scroll${racers.length > 10 ? '.is-many' : ''}`, null, [...rT.values()]);
  let modelKey = '';
  const sortModels = () => {
    const ids = modelledRacers(ui, racers.map((r) => r.id)), key = ids.join();
    if (key === modelKey) return false;
    modelKey = key; models = new Set(ids);
    mixed = racers.some((r) => models.has(r.id)) && racers.some((r) => !models.has(r.id));
    for (const r of racers) {
      const t = rT.get(r.id)!; t.querySelector('.mn-standin-mark')?.remove(); t.removeAttribute('title'); t.setAttribute('aria-label', r.name);
      if (standIn(r.id)) { t.title = 'Stand-in model in races'; t.setAttribute('aria-label', `${r.name}, stand-in model in races`); t.appendChild(h('span.mn-standin-mark', { 'aria-hidden': 'true' }, icon('swap'))); }
    }
    const held = document.activeElement;
    grid.append(...[...racers.filter((r) => !standIn(r.id)), ...racers.filter((r) => standIn(r.id))].map((r) => rT.get(r.id)!));
    if (held instanceof HTMLElement && grid.contains(held)) held.focus({ preventScroll: true });
    return true;
  };
  sortModels();
  const kT = new Map(c.karts.map((k) => [k.id, tile('k', k.id, k.name, cap(k.role), h('span.mn-pick-art'), '')] as const));
  let painted = '';
  function marks() {
    for (const [id, t] of rT) toggle(t, 'is-kept', id === kept.r);
    for (const [id, t] of kT) toggle(t, 'is-kept', id === kept.k);
    if (painted !== kept.r) {
      painted = kept.r; const r = c.racer(kept.r);
      for (const [id, t] of kT) { t.style.setProperty('--c', r.color); t.firstElementChild!.replaceChildren(art(ui, 'kart', id, { racerId: r.id })); }
    }
  }

  let stepped = false;
  const toKarts = () => {
    keep(); live.emote('select');
    if (!kT.size) return done();
    stepped = true; hd.focus.focus(kT.get(kept.k) ?? [...kT.values()][0]);
  };
  const random = () => {
    const any = <T,>(a: T[], cur: string, key: (x: T) => string) => { const o = a.length > 1 ? a.filter((x) => key(x) !== cur) : a; return o[Math.floor(Math.random() * o.length)]; };
    if (zone === 'r' || !kT.size) { const r = any(racers, kept.r, (x) => x.id); look = { ...kept, r: r.id }; keep(); hd.focus.focus(rT.get(r.id)!); }
    else { const k = any(c.karts, kept.k, (x) => x.id); look = { ...kept, k: k.id }; keep(); hd.focus.focus(kT.get(k.id)!); }
    draw();
  };
  const blurb = h('p.mn-blurb');
  const dice = (z: 'r' | 'k') => navItem(h('button.mn-dice', { type: 'button' }, icon('dice'), 'Random'), { id: 'rnd' + z, onFocus: () => { zone = z; look = { ...kept }; draw(); hd.refresh(); }, onConfirm: random });
  const go = btn(p.garage ? 'Done' : 'Continue', 'next', done, { kind: 'primary', cls: 'mn-go', onFocus: () => { look = { ...kept }; draw(); hd.refresh(); } });

  const quick = btn(p.garage ? 'Done' : 'Continue', 'next', done, { kind: 'primary', cls: 'mn-quick', id: 'quick', onFocus: () => { look = { ...kept }; draw(); hd.refresh(); } });
  const body = h('div.mn-driver-body', null,
    h('div.mn-picker', null,
      h('section', null, h('div.mn-sec', null, h('h3', null, 'Driver'), dice('r')), grid),
      h('section', null, h('div.mn-sec', null, h('h3', null, 'Kart'), dice('k')), h('div.mn-karts.sr-scroll', null, [...kT.values()]))),
    h('div.mn-showcase', null, h('div.mn-stage', null, number, h('div.mn-floor'), live.el, h('div.mn-stage-cap', null, quick)), h('div.mn-side', null, info, h('div.mn-statbox', null, h('div.mn-stat-head', null, blurb, versus), bars.el, go))));
  const root = page(ui, 'driver', from === 'kart' ? 'Choose your kart' : p.garage ? 'Garage' : 'Choose your driver', p.garage ? 'Your setup' : c.mode(f.sel.mode).name, body, p.garage ? null : steps(1));
  marks(); draw();
  const back = backer(ui);
  let poll = 0;

  return {
    el: root,
    hints: () => {
      if (ui.input.device === 'touch') return [];
      const cur = hd.focus.current?.dataset.nav ?? '', inGrid = cur[0] === 'r' && rT.has(cur.slice(1));
      const out: Hint[] = [{ action: 'confirm', label: cur === 'Continue' || cur === 'Done' || cur === 'quick' ? 'Select' : inGrid ? 'Choose driver' : cur.startsWith('rnd') ? 'Random' : 'Choose kart' }, { action: 'alt', label: 'Random' }];
      if (inGrid) out.push({ action: 'alt2', label: p.garage ? 'Done' : 'Skip to event' });
      return [...out, { action: 'tabNext', label: zone === 'r' ? 'Karts' : 'Drivers' }, { action: 'back', label: 'Back' }];
    },
    onNav: (e) => {
      if (e.action === 'alt') { random(); ui.sfx('unlock'); return true; }
      if (e.action === 'alt2' || (e.action === 'pause' && e.device === 'gamepad')) { ui.sfx('select'); done(); return true; }
      if (e.action === 'tabNext' || e.action === 'tabPrev') { const t = zone === 'r' ? kT.get(kept.k) : rT.get(kept.r); if (t) { ui.sfx('tab'); hd.focus.focus(t); } return true; }
      if (e.action === 'back' && stepped && zone === 'k') { stepped = false; ui.sfx('back'); hd.focus.focus(rT.get(kept.r) ?? null); return true; }
      return back(e);
    },
    update: (dt) => { if ((poll -= dt) < 0) { poll = 0.5; if (sortModels()) draw(); } if (ui.input.axes.rx) live.rotate(ui.input.axes.rx * dt * 3); },
    onResume: () => { stepped = false; kept = { r: f.sel.racerId, k: f.sel.kartId }; look = { ...kept }; marks(); draw(); },
    dispose: () => live.dispose(),
  };
}
