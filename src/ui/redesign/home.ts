import './home.css';
import { isPhone } from '../../phone/mode';
import { art, icon } from '../brand';
import type { ModeInfo } from '../core/catalog';
import { fmtTime, h, toggle } from '../core/dom';
import type { Screen, Selection, Ui } from '../core/types';
import { cupProgress, start, trialClass } from '../menus/kit';
import { fig, headline, HUES, kit, mark, MODE_HUE, mv, step, swap, timedCaption } from './kit';
import { clock, courseFrame, courseShot, frameOf, plate, preload, url, type Move } from './plates';

export function titleScreen(ui: Ui): Screen {
  const K = kit(ui, 'title');
  void K.st.show(frameOf('title') ?? courseFrame(ui, ui.catalog.tracks[0]?.id ?? ''), 'out');
  if (!isPhone()) for (const m of ui.catalog.modes) { const p = plate('mode-' + m.mode); if (p) void preload(url(p.file)); }
  const press = h('span', null, 'Press any key');
  const say = () => { const d = ui.input.device; press.textContent = d === 'touch' ? 'Tap to start' : d === 'gamepad' ? 'Press any button' : 'Press any key'; };
  say();
  const off = ui.on('device', say);
  K.el.append(K.mast('Singapore', h('div', null, '1.28° N  103.86° E')),
    h('div.im-cover', null, h('p.im-kick', null, 'The harbour city’s racing league'), mark(), h('div.im-press', null, press)),
    timedCaption('title'));
  return { el: K.el, onAnyKey: () => { ui.sfx('select'); ui.reset('home'); }, dispose: () => { off(); K.dispose(); } };
}

const GO: Record<string, string> = { race: 'Race', gp: 'Start', timetrial: 'Start', freeroam: 'Explore', knockout: 'Race' };
const IN_PROGRESS: Record<string, string> = { knockout: 'Last Train is still in the workshop. It will open in a later update.' };
const count = (n: number, w: string): [string, string] => [String(n), n === 1 ? w : w + 's'];

function modeFact(ui: Ui, m: ModeInfo): [string, string] | null {
  const c = ui.catalog;
  switch (m.mode) {
    case 'race': return count(c.tracks.length, 'Track');
    case 'gp': {
      if (ui.flow.savedCup?.()) return ['Live', 'Cup in progress'];
      const won = c.cups.filter((k) => c.speedClasses.some((s) => (ui.records.trophy(k.id, s.id)?.place ?? 99) <= 3)).length;
      return won ? [`${won}/${c.cups.length}`, 'Cups won'] : count(c.cups.length, 'Cup');
    }
    case 'timetrial': {
      const best = (id: string) => ui.records.best(id, trialClass(ui.flow.sel.speedClass), ui.settings.assisted);
      const set = c.tracks.filter((t) => best(t.id)).length;
      return c.tracks.length === 1 && set ? [fmtTime(best(c.tracks[0].id)!.time), 'Best time'] : [`${set}/${c.tracks.length}`, 'Times set'];
    }
    case 'freeroam': return ['3', 'Kart, foot or MRT'];
    case 'knockout': return ['12', 'Start, one wins'];
    default: return m.kind ? [m.kind, 'Mode'] : null;
  }
}

interface Entry { id: string; name: string; kind: string; hue: string; mode?: ModeInfo; time?: string }

export function homeScreen(ui: Ui, p: Record<string, any> = {}): Screen {
  const K = kit(ui, 'home'), c = ui.catalog, f = ui.flow;
  if (typeof p.track === 'string' && c.track(p.track)) f.setSel({ trackId: p.track });
  if (typeof p.racer === 'string' && c.hasRacer(p.racer)) f.setSel({ racerId: p.racer });
  if (typeof p.kart === 'string' && c.karts.some((k) => k.id === p.kart)) f.setSel({ kartId: p.kart });
  const returning = ui.records.flag('menus.played', false) || c.cups.some((k) => c.speedClasses.some((s) => ui.records.trophy(k.id, s.id)));
  const cup = f.savedCup?.() ?? null, last: Selection | null = !cup && f.hasLast ? { ...f.sel } : null;
  const canMap = ui.has('map') && c.mode('freeroam').available;
  const explain = (m: ModeInfo) => IN_PROGRESS[m.mode] && /soon/i.test(m.unavailableReason ?? 'soon') && c.tracks.length ? IN_PROGRESS[m.mode] : `${m.name} isn’t available right now${m.unavailableReason ? `: ${m.unavailableReason.toLowerCase()}` : ''}.`;

  const entries: Entry[] = c.modes.map((m) => { const p = plate('mode-' + m.mode); return { id: m.mode, name: m.name, kind: m.available ? m.kind : m.unavailableReason ?? 'Unavailable', hue: MODE_HUE[m.mode] ?? HUES[0], mode: m, time: p ? clock(p.time) : undefined }; });
  if (cup || last) entries.unshift({ id: 'continue', name: 'Continue', kind: cup ? cup.cup.name : c.mode(last!.mode).name, hue: '#F4F0E6' });
  const first = c.modes.find((m) => m.available && m.mode === f.sel.mode) ?? c.modes.find((m) => m.available);
  let cur = cup || last ? 0 : Math.max(0, entries.findIndex((e) => e.mode === first));
  let zone: 'main' | 'side' | 'top' = 'main', li = 0, busy = false;

  const body = h('div.im-body'), capHost = h('div.im-caphost');
  const again = () => {
    if (busy) return; busy = true; ui.sfx('start');
    void Promise.resolve(cup ? f.resumeCup?.() : start(ui, { ...last! })).finally(() => { busy = false; });
  };
  const go = () => {
    const e = entries[cur]; if (!e || busy) return;
    const m = e.mode; if (!m) return again();
    if (!m.available) { ui.sfx('error'); ui.toast({ text: `${m.name}: ${m.unavailableReason ?? 'unavailable'}`, sub: explain(m), icon: 'lock' }); return; }
    ui.sfx('select'); f.setSel({ mode: m.mode }); ui.open('driver');
  };
  const tabs = entries.map((e, i) => {
    const locked = !!e.mode && !e.mode.available;
    const b = K.btn(`im-tab${locked ? '.is-locked' : ''}${e.mode ? '' : '.is-cont'}`, () => { focus('main'); if (i === cur) go(); else pick(i); },
      h('small', null, locked ? icon('lock') : e.time ?? '▶'), h('span', null, e.name), h('i', null, e.kind));
    b.setAttribute('role', 'tab'); b.setAttribute('aria-label', locked ? `${e.name}, unavailable` : `${e.name}, ${e.kind}`);
    b.style.setProperty('--c', e.hue); return b;
  });

  function draw(move: Move) {
    const e = entries[cur]; if (!e) return;
    K.el.style.setProperty('--c', e.hue);
    tabs.forEach((t, i) => { toggle(t, 'is-on', i === cur); t.setAttribute('aria-selected', String(i === cur)); });
    body.dataset.move = move;
    if (move !== 'in' && innerWidth < innerHeight) tabs[cur].scrollIntoView({ block: 'nearest', inline: 'center' });
    const m = e.mode;
    if (m) {
      const id = 'mode-' + m.mode, fr = frameOf(id), alt = () => courseFrame(ui, c.tracks[cur % Math.max(1, c.tracks.length)]?.id ?? '');
      void K.st.show(fr ? { ...fr, fallback: alt } : alt(), move);
      const fact = m.available ? modeFact(ui, m) : null;
      const btn = K.go(m.available ? GO[m.mode] ?? 'Select' : 'Locked', go);
      if (!m.available) { btn.classList.add('is-locked'); btn.setAttribute('aria-disabled', 'true'); }
      swap(body, h('p.im-kick', null, e.kind), headline('h1', m.name), m.tagline && h('p.im-lede', null, m.tagline),
        h('p.im-copy', null, m.available ? m.description : explain(m)), h('div.im-row', null, btn, fact && fig(...fact)));
      swap(capHost, timedCaption(id));
      return;
    }
    if (cup) {
      const g = cupProgress(ui, cup);
      void K.st.show(courseShot(ui, cup.trackId, cup.grid.find((x) => x.isPlayer) ?? f.sel), move);
      swap(body, h('p.im-kick', null, h('b', null, 'Continue cup'), g.cls), headline('h1', cup.cup.name), h('p.im-lede', null, [g.race, g.track].filter(Boolean).join(' · ')),
        g.standing && h('p.im-copy', null, `You’re ${g.standing}`),
        h('div.im-legs', { role: 'img', 'aria-label': `${cup.round} of ${cup.rounds} races done` }, cup.cup.trackIds.map((_, i) => h('i', { class: i < cup.round ? 'on' : '' }))),
        h('div.im-row', null, K.go('Resume', go)));
      swap(capHost);
    } else if (last) {
      const lm = c.mode(last.mode), t = last.mode === 'freeroam' ? undefined : c.track(last.trackId), r = c.racer(last.racerId);
      void K.st.show(t ? courseShot(ui, t.id, last) : frameOf('mode-' + lm.mode), move);
      const cls = last.mode !== 'freeroam' && c.speedClass(last.mode === 'timetrial' ? trialClass(last.speedClass) : last.speedClass).name;
      const btn = K.go(last.mode === 'freeroam' ? 'Drive again' : 'Race again', go); btn.prepend(h('span.im-face', null, art(ui, 'racer', r.id))); btn.style.setProperty('--c', r.color);
      swap(body, h('p.im-kick', null, h('b', null, 'Continue'), lm.kind || lm.name), headline('h1', t?.name ?? lm.name), h('p.im-lede', null, [lm.name, cls, r.name].filter(Boolean).join(' · ')), h('div.im-row', null, btn));
      swap(capHost);
    }
  }
  function pick(i: number) { if (!entries.length) return; const d = i - cur; cur = (i + entries.length) % entries.length; ui.sfx('move'); draw(mv(d)); }

  const open = (id: string, p: Record<string, any> = {}) => { ui.sfx('select'); ui.open(id, p); };
  const links = ([['records', 'Records'], ['map', 'City map'], ['settings', 'Settings'], ['credits', 'Credits']] as const)
    .filter(([id]) => ui.has(id) && (id !== 'map' || canMap))
    .map(([id, l], i) => { const run = () => open(id, id === 'map' ? { from: 'home' } : {}); return { run, el: K.btn('im-link', () => { li = i; focus('top'); run(); }, l) }; });
  const toGarage = () => open('driver', { garage: true });
  const garage = K.btn('im-garage', () => { focus('side'); toGarage(); });
  const fill = () => {
    const r = c.racer(f.sel.racerId), k = c.kart(f.sel.kartId);
    garage.style.setProperty('--c', r.color); garage.setAttribute('aria-label', `Garage: ${r.name}, ${k.name}`);
    garage.replaceChildren(h('span.im-face', null, art(ui, 'racer', r.id)), h('span', null, h('small', null, 'Garage'), h('b', null, r.name), h('em', null, k.name)), K.key('alt'));
  };
  function focus(z: typeof zone) {
    zone = z; K.el.dataset.zone = z;
    toggle(garage, 'is-focus', z === 'side');
    links.forEach((l, i) => toggle(l.el, 'is-focus', z === 'top' && i === li));
  }
  const shift = (z: typeof zone) => { if (z !== zone) { ui.sfx('move'); focus(z); } };

  K.el.append(K.mast(mark(), h('nav.im-links', { 'aria-label': 'More' }, links.map((l) => l.el))),
    !cup && !last && h('p.im-hello', null, h('b', null, returning ? 'Welcome back' : 'Welcome to the grid'), returning ? 'Where to next?' : 'Pick your first outing') || '',
    body, capHost, h('div.im-side', null, garage), h('nav.im-index', { role: 'tablist', 'aria-label': 'Modes' }, tabs));
  fill(); focus('main'); draw('in');
  return {
    el: K.el,
    hints: () => (ui.input.device === 'touch' ? [] : [{ action: 'move', label: 'Move' }, { action: 'confirm', label: 'Select' }, { action: 'back', label: 'Title' }]),
    onNav(e) {
      const a = e.action, d = step(a);
      if (d) {
        if (zone === 'main') pick(cur + d);
        else if (zone === 'top') { li = (li + d + links.length) % links.length; ui.sfx('move'); focus('top'); }
        else if (d < 0) shift('main');
        return true;
      }
      if (a === 'up') { shift(zone === 'main' ? 'side' : links.length ? 'top' : zone); return true; }
      if (a === 'down') { shift(zone === 'top' ? 'side' : 'main'); return true; }
      if (a === 'confirm') { if (zone === 'main') go(); else if (zone === 'side') toGarage(); else links[li]?.run(); return true; }
      if (a === 'back') { if (zone !== 'main') { ui.sfx('back'); focus('main'); } else if (ui.has('title') && !ui.race) { ui.sfx('back'); ui.reset('title'); } return true; }
      if (a === 'alt') { toGarage(); return true; }
      if (a === 'alt2' && (cup || last)) { again(); return true; }
      if (a === 'pause' && ui.has('settings')) { open('settings'); return true; }
      if (a === 'map' && canMap) { open('map', { from: 'home' }); return true; }
    },
    onResume: () => { if (cup && !f.savedCup?.()) { ui.reset('home'); return; } fill(); draw('out'); },
    dispose: K.dispose,
  };
}
