import './driver.css';
import { phoneThumb } from '../../phone/menus/art';
import { isPhone } from '../../phone/mode';
import { art, icon, modelledRacers } from '../brand';
import { STATS } from '../core/catalog';
import { cap, h, text, toggle } from '../core/dom';
import { load, save } from '../core/storage';
import type { Hint, Screen, ScreenHandle, Ui } from '../core/types';
import { DRIVE } from '../menus/driver';
import { goBack } from '../menus/kit';
import { headline, kit, mv, step, swap } from './kit';
import { comboFrame, frameOf, hasCombo, preload, url, type Move } from './plates';

type Zone = 'r' | 'k';
const num = (n: number) => String(Math.round(n * 10) / 10);

/** One garage screen serves both ids: `driver` starts on racers, `kart` on karts. */
export function driverScreen(ui: Ui, p: Record<string, any>, from: 'driver' | 'kart' = 'driver', hd?: ScreenHandle): Screen {
  const K = kit(ui, 'driver'), c = ui.catalog, f = ui.flow;
  const racers = c.selectableRacers.length ? c.selectableRacers : c.racers;
  if (typeof p.racer === 'string' && c.hasRacer(p.racer)) f.setSel({ racerId: p.racer });
  if (typeof p.kart === 'string' && c.karts.some((k) => k.id === p.kart)) f.setSel({ kartId: p.kart });
  let kept = { r: f.sel.racerId, k: f.sel.kartId }, look = { ...kept };
  let zone: Zone = from === 'kart' && c.karts.length ? 'k' : 'r', stepped = false, busy = false, dead = false;
  const peek = ui.demo && typeof p.peek === 'string' ? p.peek : '';
  if (peek && (zone === 'r' ? racers.some((r) => r.id === peek) : c.karts.some((k) => k.id === peek))) look[zone] = peek;

  let models = new Set<string>(), mixed = false, modelKey = '-';
  let order = racers.map((r) => r.id);
  const standIn = (id: string) => mixed && !models.has(id);
  const ids = () => (zone === 'r' ? order : c.karts.map((k) => k.id));

  const body = h('div.im-body'), fallback = h('div.im-fallback');
  const tile = (z: Zone, id: string, name: string, color: string) => {
    const b = K.btn(`im-pick.im-pick--${z}`, () => (look[z] === id ? choose() : browse(id, ids().indexOf(id) - ids().indexOf(look[z]))),
      h('span.im-face'), h('small', null, name), h('span.im-kept', { 'aria-hidden': 'true' }, icon('check')));
    b.setAttribute('role', 'tab'); b.setAttribute('aria-label', name); b.style.setProperty('--c', color);
    return b;
  };
  const rT = new Map(racers.map((r) => { const b = tile('r', r.id, r.name, r.color); b.firstElementChild!.appendChild(art(ui, 'racer', r.id)); return [r.id, b] as const; }));
  const kT = new Map(c.karts.map((k) => [k.id, tile('k', k.id, k.name, '')] as const));
  const rRow = h(`nav.im-roster${racers.length > 10 ? '.is-many' : ''}`, { role: 'tablist', 'aria-label': 'Drivers' }, [...rT.values()]);
  const kRow = h(`nav.im-roster.im-roster--k${c.karts.length > 8 ? '.is-many' : ''}`, { role: 'tablist', 'aria-label': 'Karts' }, [...kT.values()]);

  const sortModels = () => {
    const have = modelledRacers(ui, racers.map((r) => r.id)), key = have.join();
    if (key === modelKey) return false;
    modelKey = key; models = new Set(have);
    mixed = racers.some((r) => models.has(r.id)) && racers.some((r) => !models.has(r.id));
    for (const r of racers) {
      const t = rT.get(r.id)!; t.querySelector('.im-standin')?.remove(); t.removeAttribute('title'); t.setAttribute('aria-label', r.name);
      if (standIn(r.id)) { t.title = 'Stand-in model in races'; t.setAttribute('aria-label', `${r.name}, stand-in model in races`); t.appendChild(h('span.im-standin', { 'aria-hidden': 'true' }, icon('swap'))); }
    }
    order = [...racers.filter((r) => !standIn(r.id)), ...racers.filter((r) => standIn(r.id))].map((r) => r.id);
    rRow.append(...order.map((id) => rT.get(id)!));
    return true;
  };

  const versus = h('small.im-versus'), blurb = h('b.im-blurb');
  const bars = STATS.map((s) => {
    const base = h('i'), diff = h('i.im-diff'), v = h('b'), d = h('em');
    return { id: s.id, base, diff, v, d, row: h('div.im-srow', null, h('span', null, s.label), h('div', null, base, diff), d, v) };
  });
  const stats = h('aside.im-stats', { 'aria-label': 'Stats' }, h('div.im-stats-h', null, blurb, versus), bars.map((b) => b.row));

  const stepR = K.btn('im-step', () => toZone('r'), h('b', null, '1'), h('span')), stepK = K.btn('im-step', () => toZone('k'), h('b', null, '2'), h('span'));
  const steps = h('nav.im-steps', { 'aria-label': 'Garage steps' }, h('span.im-crumb', null, p.garage ? 'Garage' : c.mode(f.sel.mode).name), K.key('tabPrev'), stepR, c.karts.length > 0 && stepK, K.key('tabNext'));

  let painted = '';
  function marks() {
    for (const [z, T] of [['r', rT], ['k', kT]] as const) for (const [id, t] of T) {
      toggle(t, 'is-kept', id === kept[z]); toggle(t, 'is-on', id === look[z]); t.setAttribute('aria-selected', String(id === look[z]));
    }
    if (painted !== kept.r) {
      painted = kept.r; const r = c.racer(kept.r);
      for (const [id, t] of kT) {
        t.style.setProperty('--c', r.color);
        const drawn = () => art(ui, 'kart', id, { racerId: r.id });
        t.firstElementChild!.replaceChildren(hasCombo(r.id, id) ? h('img', { src: isPhone() ? phoneThumb(url(`${r.id}.${id}.webp`)) : url(`${r.id}.${id}.webp`), alt: '', loading: 'lazy', onerror: (e: Event) => (e.target as HTMLElement).replaceWith(drawn()) }) : drawn());
      }
    }
  }
  const warm = (r: string, k: string, react = false) => { if (isPhone()) return; const fr = comboFrame(r, k, react); if (fr?.patch) void preload(fr.patch); };
  let shown = 0;
  function stage(move: Move, react = false) {
    const n = ++shown, { r, k } = look, fr = comboFrame(r, k, react);
    const spare = () => { if (n === shown && !dead && !fallback.firstChild) fallback.replaceChildren(art(ui, 'kart', k, { size: 'hero', racerId: r, anyCombo: true })); };
    if (!fr) { fallback.replaceChildren(); spare(); void K.st.show(frameOf('garage') ?? frameOf('title'), move === 'in' ? 'in' : 'fade'); return Promise.resolve(false); }
    fallback.replaceChildren();
    return K.st.show(fr, move).then((ok) => { if (!ok) spare(); return ok; });
  }

  function draw(move: Move) {
    const r = c.racer(look.r), k = c.kart(look.k);
    K.el.style.setProperty('--c', r.color); K.el.dataset.zone = zone;
    toggle(stepR, 'is-on', zone === 'r'); toggle(stepK, 'is-on', zone === 'k');
    text(stepR.lastElementChild!, zone === 'r' ? 'Driver' : r.name); text(stepK.lastElementChild!, zone === 'k' ? 'Kart' : k.name);
    marks(); void stage(move);
    body.dataset.move = move;
    const end = p.garage ? 'Done' : 'Choose kart';
    const extra = [K.act('alt', 'Random', random), zone === 'r' && c.karts.length > 0 && K.act('alt2', p.garage ? 'Done' : 'Skip', finish)];
    if (zone === 'k') {
      const fav = r.favoredKarts?.[0] === k.id;
      swap(body, h('p.im-kick', null, h('b', null, cap(k.role || 'Kart')), fav ? `${r.name}’s pick` : `${r.name} driving`), headline('h1', k.name),
        k.blurb && h('p.im-lede', null, k.blurb), DRIVE[k.id] && h('p.im-copy', null, DRIVE[k.id]), h('div.im-row', null, K.go(end, choose), ...extra));
    } else {
      swap(body, h('p.im-kick', null, r.number ? h('b', null, `#${r.number}`) : null, [r.role, `${cap(r.weightClass || 'medium')} class`].filter(Boolean).join(' · ')), headline('h1', r.name),
        r.tagline && h('p.im-lede', null, `“${r.tagline}”`), r.bio && h('p.im-copy', null, r.bio),
        (r.home || standIn(r.id)) && h('p.im-ground', null, r.home && [icon('pin'), r.home], standIn(r.id) && h('span', null, icon('swap'), 'Stand-in model in races')),
        h('div.im-row', null, K.go('Choose driver', choose), ...extra));
    }
    const now = c.stats(look.r, look.k), was = c.stats(kept.r, kept.k);
    for (const b of bars) {
      const x = Math.max(0, Math.min(10, now[b.id] ?? 0)), y = Math.max(0, Math.min(10, was[b.id] ?? 0)), d = Math.round((x - y) * 10) / 10;
      b.base.style.width = `${Math.min(x, y) * 10}%`; b.diff.style.left = `${Math.min(x, y) * 10}%`; b.diff.style.width = `${Math.abs(x - y) * 10}%`;
      b.row.dataset.d = d > 0 ? 'up' : d < 0 ? 'down' : '';
      text(b.v, num(x)); text(b.d, d ? `${d > 0 ? '▲+' : '▼−'}${num(Math.abs(d))}` : '');
    }
    const diff = [look.r !== kept.r && c.racer(kept.r).name, look.k !== kept.k && c.kart(kept.k).name].filter(Boolean).join(' + ');
    text(versus, diff ? `vs ${diff}` : 'Current setup');
    text(blurb, zone === 'k' ? `${r.name} + ${k.name}` : r.blurb || r.name);
    const L = ids(), i = L.indexOf(look[zone]);
    for (const d of [1, -1]) { const o = L[(i + d + L.length) % L.length]; if (o) zone === 'r' ? warm(o, look.k) : warm(look.r, o); }
    warm(look.r, look.k, true);
    const t = (zone === 'r' ? rT : kT).get(look[zone]);
    if (t?.parentElement?.classList.contains('is-many')) requestAnimationFrame(() => t.scrollIntoView({ block: 'nearest', inline: 'center' }));
  }

  const keep = () => { kept = { ...look }; f.setSel({ racerId: kept.r, kartId: kept.k }); };
  function browse(id: string, d: number) { if (busy) return; K.cancel(); look = { ...look, [zone]: id }; ui.sfx('move'); draw(zone === 'k' ? 'swap' : mv(d)); }
  function toZone(z: Zone, move: Move = 'fade') {
    if (busy || z === zone || (z === 'k' && !c.karts.length)) return;
    K.cancel(); zone = z; look = { ...kept }; ui.sfx('tab'); draw(move); hd?.refresh();
  }
  function leave() {
    busy = false; K.el.classList.remove('is-chosen');
    if (p.garage) { save('garage', { ...kept, after: JSON.stringify(load('last', null)) }); goBack(ui); } else ui.open('event');
  }
  function finish() {
    if (busy) return; keep(); marks(); busy = true; K.cancel(); ui.sfx('select');
    K.el.classList.add('is-chosen'); K.stamp(p.garage ? 'Saved' : 'Ready');
    void stage('react', true).then(() => K.st.bump());
    K.later(leave, 360);
  }
  function choose() {
    if (busy) return;
    if (zone === 'k' || !c.karts.length) return finish();
    keep(); ui.sfx('select'); K.cancel();
    zone = 'k'; stepped = true; draw('react'); hd?.refresh();
    K.stamp(`${c.racer(kept.r).name}’s in`);
    void stage('react', true).then(() => K.st.bump());
    K.later(() => void stage('react'), 1100);
  }
  function random() {
    if (busy) return;
    const L = ids(), o = L.length > 1 ? L.filter((x) => x !== kept[zone] && x !== look[zone]) : L, pool = o.length ? o : L.filter((x) => x !== kept[zone]);
    if (!pool.length) return;
    K.cancel(); look = { ...kept, [zone]: pool[Math.floor(Math.random() * pool.length)] }; keep(); ui.sfx('unlock'); draw(zone === 'k' ? 'swap' : 'right');
  }

  K.el.prepend(h('i.im-tint'));
  K.el.append(fallback, K.mast(steps), h('div.im-col', null, body, stats), h('div.im-strip', null, rRow, kRow));
  sortModels(); draw('in');
  let poll = 0.5;
  return {
    el: K.el,
    onNav(e) {
      const a = e.action, d = step(a);
      if (busy) { if (a === 'confirm' && !e.repeat) { K.cancel(); leave(); } return true; }
      if (d) { const L = ids(); if (L.length) browse(L[(Math.max(0, L.indexOf(look[zone])) + d + L.length) % L.length], d); return true; }
      if (a === 'up' || a === 'down') return true;
      if (a === 'tabNext' || a === 'tabPrev') { toZone(zone === 'r' ? 'k' : 'r'); return true; }
      if (a === 'confirm') { choose(); return true; }
      if (a === 'alt') { random(); return true; }
      if (a === 'alt2' || (a === 'pause' && e.device === 'gamepad')) { finish(); return true; }
      if (a === 'back') { ui.sfx('back'); if (stepped && zone === 'k') { stepped = false; toZone('r'); } else goBack(ui); return true; }
    },
    hints: (): Hint[] => (ui.input.device === 'touch' ? [{ action: 'back', label: 'Back' }] : [{ action: 'move', label: 'Browse' }, { action: 'confirm', label: zone === 'r' ? 'Choose driver' : 'Choose kart' }, { action: 'back', label: 'Back' }]),
    update: (dt) => { if ((poll -= dt) < 0) { poll = 0.5; if (sortModels() && !busy) draw('fade'); } },
    onResume: () => { stepped = false; kept = { r: f.sel.racerId, k: f.sel.kartId }; look = { ...kept }; draw('out'); },
    dispose: () => { dead = true; K.dispose(); },
  };
}
